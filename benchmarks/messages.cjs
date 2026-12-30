// What the app says during and after edits, including deletion, blocked walls and overlaps.
const assert=require('node:assert/strict');
const {sheet}=require('./visitor.cjs');

async function open(browser,url,options,errors){
  const context=await browser.newContext(options),p=await context.newPage(),at=id=>p.locator(`#${id}`);
  p.setDefaultTimeout(15000);p.on('pageerror',e=>errors.push(e.message));
  await p.goto(url);await p.locator('body:not([inert]) #element option[value=partition]').waitFor({state:'attached'});
  const point=(x,y)=>at('drawing').evaluate((svg,[x,y])=>{const q=new DOMPoint(x,y).matrixTransform(svg.getScreenCTM());return [q.x,q.y];},[x,y]);
  return {context,p,at,point,
    click:id=>at(id).click(),select:id=>at('element').selectOption(id),hint:()=>at('hint').textContent(),heading:()=>at('element').evaluate(list=>list.selectedOptions[0].text),
    saved:()=>p.getByText('Saved locally',{exact:true}).waitFor(),
    press:async(...keys)=>{for(const key of keys)await p.keyboard.press(key);},
    /** Moves the mouse without letting go. */
    drag:async([x,y],[u,v])=>{await p.mouse.move(...await point(x,y));await p.mouse.down();await p.mouse.move(...await point(u,v),{steps:4});},
    shot:async name=>{if(process.env.SHOTS)await p.screenshot({path:`${process.env.SHOTS}/messages-${name}.png`});},
    /** Whether something is whole on the screen. */
    seen:id=>at(id).evaluate(node=>{
      const box=node.getBoundingClientRect(),hit=document.elementFromPoint(box.x+box.width/2,box.y+box.height/2);
      return box.width>0&&box.height>0&&box.top>=0&&box.bottom<=innerHeight+.5&&node.contains(hit);
    }),
  };
}

async function desktop(browser,url,errors){
  const app=await open(browser,url,{viewport:{width:1280,height:800}},errors),{context,p,at,point,click,select,hint,heading,saved,press,drag,shot,seen}=app;
  try{
    // A preview names the rooms that change and the keys. The screen reader hears it once, after the drag.
    await select('partition');
    await p.evaluate(()=>{window.said=[];new MutationObserver(()=>window.said.push(document.querySelector('#said').textContent)).observe(document.querySelector('#said'),{childList:true,characterData:true,subtree:true});});
    await p.waitForTimeout(700);await p.evaluate(()=>{window.said.length=0;});
    await drag([3850,1500],[4050,1500]);await p.waitForTimeout(700);
    const change='Bedroom 1 +0.68 m², Bedroom 2 −0.68 m²';
    assert.equal(await hint(),`${change} · Esc puts it back`);await shot('preview');
    assert.deepEqual(await p.evaluate(()=>window.said),[],'nothing is announced in the middle of a drag');
    await p.mouse.up();await p.waitForFunction(()=>window.said.length===1);
    assert.deepEqual(await p.evaluate(()=>window.said),[await hint()]);
    await saved();assert.equal(await hint(),`${change} · Undo takes it back`);assert.ok(await seen('undo'));
    await click('undo');await saved();
    // The next action both saves the typed distance and goes ahead.
    const wall=()=>p.locator('[data-id=partition] polyline').getAttribute('points');
    const pointOnPlan=await point(9600,2400);
    for(const [action,elsewhere] of [['bath',()=>p.mouse.click(...pointOnPlan)],['item-8',()=>select('item-8')],['Door',()=>click('Door')],['Furnish',()=>click('Furnish')],['lock',()=>click('lock')]]){
      await select('partition');await at('delta').fill('100');await at('delta').fill('200');
      await elsewhere();await saved();assert.match(await wall(),/^4050,/);
      if(action==='Furnish'){assert.ok(await at('furniture-close').isVisible());await click('furniture-close');}
      else if(action==='lock'){assert.equal(await at('lock').innerText(),'Unlock');await click('undo');}
      else if(action==='Door')assert.equal(await at('Door').getAttribute('aria-pressed'),'true');
      else assert.equal(await at('element').inputValue(),action);
      await click('Select');await click('undo');await saved();assert.match(await wall(),/^3850,/);
    }

    // A change without a change of area names the object.
    await select('door-1');await at('width').fill('800');assert.match(await hint(),/^Door 2, now 800 mm wide · Enter saves it/);
    assert.equal(await heading(),'Door 2 · 800 mm');await press('Escape');assert.equal(await heading(),'Door 2 · 900 mm');
    await select('bath');await at('roomName').fill('Spa');assert.match(await hint(),/^Bath, now called Spa · /);await press('Escape');

    // The message names what went away. One Undo restores it.
    for(const [id,name] of [['item-8','Sofa'],['door-1','Door 2'],['north-1','Window 1'],['living-entry','Passage 1']])for(const key of ['','Delete','Backspace']){
      await select(id);
      if(key){await at('drawing').focus();await press(key);}else await p.locator('[data-remove]').click();
      await saved();assert.equal(await hint(),`${name} deleted · Undo brings it back`);assert.equal(await p.evaluate(()=>document.activeElement.id),'drawing');
      if(id==='item-8'&&!key)await shot('delete');
      assert.equal(await p.locator(`#element option[value="${id}"]`).count(),0);await click('undo');await saved();
      assert.equal(await p.locator(`#element option[value="${id}"]`).count(),1);
    }
    // Walking drops invalid text and keeps the original sofa.
    await select('item-8');await at('itemWidth').fill('20x');await click('walk');
    await at('walk-bar').waitFor();await click('walk-end');await at('walk-bar').waitFor({state:'hidden'});
    assert.ok(await at('drawing').isVisible());assert.equal(await heading(),'Sofa · 2180 × 900 mm','the sofa is still there');
    // A room keeps its walls and loses its name. Then the wall beside it can go.
    await select('partition');await p.locator('[data-remove]').click();
    assert.equal(await at('error').innerText(),'Two rooms with names would become one. Select one of them and choose Remove name first, or keep this wall.');
    await select('bedroom-2');assert.equal(await p.locator('[data-remove]').innerText(),'Remove name');await p.locator('[data-remove]').click();
    await saved();assert.equal(await hint(),'Name Bedroom 2 removed · Undo brings it back');assert.match(await wall(),/^3850,/);
    await select('partition');await p.locator('[data-remove]').click();
    await saved();assert.equal(await hint(),'Inner wall deleted · Undo brings it back');await click('undo');await click('undo');await saved();
    // A wall with doors says which ones go first, and shows them.
    await select('hall-top');await at('drawing').focus();await press('Delete');
    assert.equal(await at('error').innerText(),'Hall top wall has 3 doors in it. Delete them first, then the wall.');
    assert.equal(await p.locator('.in-the-way').count(),3);assert.equal(await at('element').inputValue(),'hall-top');
    await select('');assert.equal(await p.locator('.in-the-way').count(),0);

    // A blocked wall names the door and marks it with words. The advice fits a drag, a typed distance, a length and a room.
    const blocked=async(way,shown=true)=>{
      assert.equal(await at('error').innerText(),`The front door is in the way${way}`);
      assert.equal(await p.locator('.in-the-way').count(),1);if(shown)assert.equal(await p.locator('.in-the-way text').textContent(),'In the way');
      assert.equal(await p.locator('.ghost').count(),0);
    };
    await select('hall-top');
    await p.evaluate(()=>{window.alerts=0;new MutationObserver(()=>{window.alerts++;}).observe(document.querySelector('#error'),{childList:true,characterData:true,subtree:true});});
    await drag([5000,3450],[5000,3750]);await blocked(' of this move. Move the door first, or move the wall less.');
    await p.mouse.move(...await point(5000,3900),{steps:5});assert.equal(await p.evaluate(()=>window.alerts),1,'the same obstacle is told once');
    assert.equal(await hint(),'Hall top wall stays as it was · Properties tells why');await shot('blocked');
    const [mark,entry,label]=await Promise.all([p.locator('.in-the-way>rect'),p.locator('#lines [data-id=entry]').first(),p.locator('.in-the-way g')].map(one=>one.boundingBox()));
    assert.ok(mark.x<=entry.x&&mark.y<=entry.y&&mark.x+mark.width>=entry.x+entry.width&&mark.y+mark.height>=entry.y+entry.height,'the frame is around the door');
    const canvas=await at('canvas').boundingBox();assert.ok(label.x>=canvas.x&&label.y>=canvas.y,'the words are on the drawing');
    await p.mouse.move(...await point(5000,3350),{steps:4});assert.equal(await at('error').innerText(),'');assert.equal(await p.locator('.in-the-way').count(),0,'the mark goes with the message');
    await press('Escape');await p.mouse.up();
    await at('delta').fill('300');await blocked(' of this move. Move the door first, or enter a smaller distance.');await press('Escape');
    await select('partition');await at('length').fill('3750');await blocked('. Move the door first, change the length less, or keep the other end fixed.');await press('Escape');
    await select('bedroom-1');await at('clearDepth').fill('3700');await blocked('. Move the door first, change the size less, or keep the other side fixed.');
    await press('Escape');assert.equal(await p.locator('.in-the-way').count(),0);

    // A counter that loses its wall is told in the preview, and nothing moves by itself.
    await select('south');const counter=()=>p.locator('[data-furniture=item-5]').getAttribute('transform'),stood=await counter();
    await at('delta').fill('300');const lost='Hob counter no longer touches the wall';
    assert.match(await at('warnings').innerText(),new RegExp(`^${lost}\\.`));assert.match(await hint(),new RegExp(`^Living \\+3\\.36 m² · ${lost} · Enter saves it`));await shot('counter');
    await at('delta').fill('10');assert.doesNotMatch(await at('warnings').innerText(),/no longer/);
    await at('delta').fill('300');await press('Enter');await saved();assert.equal(await counter(),stood);assert.match(await at('warnings').innerText(),new RegExp(lost));await click('undo');await saved();assert.equal(await at('warnings').innerText(),'');

    // One line for the sofa on the dining set, which selects it. Without a selection it waits as a quiet line.
    await select('item-8');await drag([9280,6950],[5600,6050]);await p.mouse.up();
    const line=await at('warnings').locator('p').innerText();
    assert.match(line,/^Sofa overlaps (.+, )+.+ and .+\.$/);assert.equal(await at('warnings').locator('p').count(),1);
    assert.match(await hint(),/^Sofa, moved · Sofa overlaps .+ · Undo takes it back/);await saved();await shot('overlap');
    await select('');assert.equal(await at('warnings').locator('p').count(),0,'nothing is loud without a selection');
    const quiet=at('warnings').getByRole('button',{name:/^Sofa overlaps/});
    if(await at('warnings').locator('summary').count()){assert.ok(!await quiet.isVisible());await at('warnings').locator('summary').click();}
    assert.equal(await at('warnings').getByRole('button').count(),1);await shot('overlap-quiet');
    await quiet.click();assert.equal(await at('element').inputValue(),'item-8');assert.equal(await p.evaluate(()=>document.activeElement.id),'drawing');
    await select('item-0');await quiet.focus();await press('Enter');assert.equal(await at('element').inputValue(),'item-8','by keyboard too');
    await click('undo');await saved();

    // A turned piece shows its size as it stands, in the heading and in the list.
    await select('item-8');assert.equal(await heading(),'Sofa · 2180 × 900 mm');await at('drawing').focus();await press('r');
    assert.equal(await heading(),'Sofa · 900 × 2180 mm');await saved();await press('Escape');assert.equal(await at('element').inputValue(),'');
    assert.equal(await p.locator('#element option[value=item-8]').textContent(),'Sofa · 900 × 2180 mm');await click('undo');await saved();

    // The tools that draw say why the view changes, and the wall tool keeps saying it until the first click.
    for(const [tool,words] of [['Door','Doors are placed in Plan · Click a wall to place a door'],['Window','Windows are placed in Plan · '],['Passage','Passages are placed in Plan · '],['Room','Rooms are drawn in Plan · Drag'],['Wall','Walls are drawn in Plan · Click where a wall starts']]){
      await click('model');await p.locator('#scene canvas').waitFor();await click(tool);
      assert.ok(await at('drawing').isVisible());assert.ok((await hint()).startsWith(words),`${tool}: ${await hint()}`);
    }
    await p.mouse.move(...await point(1200,5200));await p.mouse.move(...await point(1300,5200));assert.match(await hint(),/^Walls are drawn in Plan · .*Click where the wall starts/);
    await p.mouse.click(...await point(1300,4650));assert.doesNotMatch(await hint(),/drawn in Plan/);
    await press('Escape');await click('Door');assert.doesNotMatch(await hint(),/in Plan/,'in Plan there is nothing to explain');await click('Select');

    // None of the drafting words is left on the page.
    for(const id of ['partition','north','bedroom-1','door-1','north-1','item-8','']){
      await select(id);assert.doesNotMatch(await p.locator('main').innerText(),/partition|\baxes\b|release name|linework|orthogonal|endpoint|\belement\b|vertical|horizontal|clear size|finished faces/i,id);
    }
    assert.deepEqual(errors,[]);
  }catch(e){console.error('messages',errors,await hint().catch(()=>''),'|',await at('error').textContent().catch(()=>''));await shot('failed').catch(()=>{});throw e;}
  finally{await context.close();}
}

/** A phone has no status line, so check the message with the sheet closed. */
async function phone(browser,url,errors){
  const {context,p,at,point,select,saved,shot,seen}=await open(browser,url,{viewport:{width:390,height:844},hasTouch:true,isMobile:true},errors);
  try{
    // The properties are in a sheet over the plan, which is put away before the next tap on the plan.
    await sheet(p);await select('partition');await at('delta').fill('200');
    assert.equal(await at('change').innerText(),'Bedroom 1 +0.68 m², Bedroom 2 −0.68 m²');await sheet(p,false);
    await saved();assert.equal(await at('change').innerText(),'Bedroom 1 +0.68 m², Bedroom 2 −0.68 m² · Undo takes it back');
    for(const id of ['change','undo'])assert.ok(await seen(id),`${id} is on the screen after the tap`);await shot('phone-saved');
    await p.touchscreen.tap(...await point(9600,2400));assert.equal(await at('element').inputValue(),'bath');
    await sheet(p);await select('item-8');assert.equal(await at('change').innerText(),'');
    await p.locator('[data-remove]').tap();await saved();await sheet(p,false);await shot('phone-delete');
    assert.equal(await at('change').innerText(),'Sofa deleted · Undo brings it back');assert.ok(await seen('change'));assert.ok(await seen('undo'));
    await at('undo').tap();await saved();assert.equal(await p.locator('[data-furniture=item-8]').count(),1);
    assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'no sideways page scroll');
    assert.deepEqual(errors,[]);
  }catch(e){console.error('messages on a phone',errors,await at('change').textContent().catch(()=>''),await at('change').boundingBox().catch(()=>null));await shot('phone-failed').catch(()=>{});throw e;}
  finally{await context.close();}
}

module.exports=async function messages(browser,url){
  const errors=[];
  await desktop(browser,url,errors);await phone(browser,url,errors);
  console.log('messages passed',browser.version());
};
