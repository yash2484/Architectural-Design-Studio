// What the app says while someone edits: previews, open changes, deleting, blocked walls and overlaps, with real input. Called by workspace.cjs.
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
  const apply=async()=>{await click('apply');await saved();},buttons=async()=>[await at('apply').innerText(),await at('cancel').innerText()];
  try{
    // A preview names the rooms that change and the keys. The screen reader hears it once, after the drag.
    await select('partition');
    await p.evaluate(()=>{window.said=[];new MutationObserver(()=>window.said.push(document.querySelector('#said').textContent)).observe(document.querySelector('#said'),{childList:true,characterData:true,subtree:true});});
    await p.waitForTimeout(700);await p.evaluate(()=>{window.said.length=0;});
    await drag([3850,1500],[4050,1500]);await p.waitForTimeout(700);
    assert.equal(await hint(),'Bedroom 1 +0.68 m², Bedroom 2 −0.68 m² · Enter keeps it · Esc drops it');
    assert.deepEqual(await p.evaluate(()=>window.said),[],'nothing is announced in the middle of a drag');
    await p.mouse.up();await p.waitForFunction(()=>window.said.length===1);
    assert.deepEqual(await p.evaluate(()=>window.said),[await hint()]);
    assert.ok(!await at('change').isVisible(),'the status line is enough until someone goes on');await shot('preview');

    // Anything else has to wait, and the answer is beside the buttons, for the mouse and for the list alike.
    const waiting='The change to Inner wall is not saved yet. Choose Apply change or Cancel first.';
    for(const elsewhere of [async()=>p.mouse.click(...await point(9000,700)),()=>select('item-8'),()=>click('Door'),()=>click('Furnish'),()=>click('lock')]){
      await press('Shift+Tab');await at('delta').fill('100');await at('delta').fill('200');assert.ok(!await at('change').isVisible());
      await elsewhere();assert.equal(await at('change').innerText(),waiting);assert.equal(await hint(),waiting);
      assert.ok(await seen('change'));assert.ok(await seen('apply'));assert.equal(await at('element').inputValue(),'partition');
      assert.equal(await at('delta').inputValue(),'200','the open change stays');
    }
    const [note,commit]=await Promise.all(['change','commit'].map(id=>at(id).boundingBox()));
    assert.ok(commit.y-note.y-note.height<30,'the message stands right above the buttons');
    // The emphasis is one short fade, and none at all for someone who asked for less motion.
    // It counts what begins, because a busy machine may look only when the fade is over.
    await at('change').evaluate(node=>{const animate=node.animate;window.fades=0;node.animate=function(...how){window.fades++;return animate.apply(this,how);};});
    const moving=()=>p.evaluate(()=>{const {fades}=window;window.fades=0;return fades;});
    await p.waitForTimeout(800);await p.mouse.click(...await point(9000,700));assert.equal(await moving(),1);await shot('waiting');
    await p.emulateMedia({reducedMotion:'reduce'});await p.waitForTimeout(800);await p.mouse.click(...await point(9000,700));assert.equal(await moving(),0);
    await p.emulateMedia({reducedMotion:'no-preference'});
    await apply();assert.equal(await hint(),'Kept: Bedroom 1 +0.68 m², Bedroom 2 −0.68 m² · Undo takes it back');assert.ok(!await at('change').isVisible());
    await click('undo');await saved();

    // A change without a change of area names the object.
    await select('door-1');await at('width').fill('800');assert.match(await hint(),/^Door 2, now 800 mm wide · Enter keeps it/);
    assert.equal(await heading(),'Door 2 · 800 mm');await click('cancel');assert.equal(await heading(),'Door 2 · 900 mm');
    await select('bath');await at('roomName').fill('Spa');assert.match(await hint(),/^Bath, now called Spa · /);await click('cancel');

    // Deleting asks for the object by name, by mouse and by key, and the buttons say what they do.
    for(const [id,name,word] of [['item-8','Sofa','sofa'],['door-1','Door 2','door'],['north-1','Window 1','window'],['living-entry','Passage 1','passage']])for(const byKey of [false,true]){
      await select(id);
      if(byKey){await at('drawing').focus();await press('Delete');}else await p.locator('[data-remove]').click();
      assert.equal(await at('fields').innerText(),`Delete ${name}?`);assert.equal((await heading()).split(' · ')[0],name);assert.deepEqual(await buttons(),[`Delete ${word}`,'Keep it']);
      assert.equal(await hint(),`Delete ${name}? · Enter deletes it · Esc keeps it`);
      if(!byKey)assert.equal(await p.evaluate(()=>document.activeElement.id),'apply');
      await p.mouse.click(...await point(9600,2400));assert.equal(await at('change').innerText(),`${name} is not deleted yet. Choose Delete ${word} or Keep it first.`);
      if(id==='item-8'&&!byKey)await shot('delete');
      if(byKey)await press('Escape');else await click('cancel');
      assert.deepEqual(await buttons(),['Apply change','Cancel'],'the buttons go back to their own words');assert.equal(await at('element').inputValue(),id);
      if(byKey){await at('drawing').focus();await press('Backspace','Enter');}else{await p.locator('[data-remove]').click();await click('apply');}
      await saved();assert.equal(await hint(),`${name} deleted · Undo brings it back`);assert.deepEqual(await buttons(),['Apply change','Cancel']);
      assert.equal(await p.locator(`#element option[value="${id}"]`).count(),0);await click('undo');await saved();
    }
    // A walk has to wait too. Before deleting, keeping means that the sofa stays.
    const ask=p.locator('[data-topic=walk]'),offers=()=>ask.getByRole('button').allInnerTexts();
    await select('item-8');await at('itemWidth').fill('20x');await click('walk');
    assert.equal(await ask.locator('p').innerText(),'Sofa has a number that cannot be used. Correct it, or drop the change, before you walk.');assert.deepEqual(await offers(),['Drop the change and walk']);
    await click('cancel');await ask.waitFor({state:'detached'});
    // The question is about the change as it was. Whoever goes on editing has not answered it, so it goes away.
    await p.locator('[data-rotate]').click();await click('walk');assert.deepEqual(await offers(),['Keep it and walk','Drop it and walk']);
    await at('itemWidth').fill('abc');await ask.waitFor({state:'detached'});await click('walk');assert.deepEqual(await offers(),['Drop the change and walk']);
    await at('itemWidth').fill('1000');await ask.waitFor({state:'detached'});await click('cancel');
    await p.locator('[data-remove]').click();await click('walk');
    assert.equal(await ask.locator('p').innerText(),'Sofa is not deleted yet. Choose what to do before you walk.');assert.deepEqual(await offers(),['Delete sofa and walk','Keep it and walk']);
    await ask.getByRole('button',{name:'Keep it and walk'}).click();await at('walk-bar').waitFor();await click('walk-end');await at('walk-bar').waitFor({state:'hidden'});
    assert.ok(await at('drawing').isVisible());assert.equal(await heading(),'Sofa · 2180 × 900 mm','the sofa is still there');
    // A room keeps its walls and loses its name. Then the wall beside it can go.
    await select('partition');await p.locator('[data-remove]').click();
    assert.equal(await at('error').innerText(),'Two rooms with names would become one. Select one of them and choose Remove name first, or keep this wall.');
    await select('bedroom-2');assert.equal(await p.locator('[data-remove]').innerText(),'Remove name');await p.locator('[data-remove]').click();
    assert.match(await at('fields').innerText(),/^Remove the name Bedroom 2\?\s+The walls and furniture stay\.$/);assert.deepEqual(await buttons(),['Remove name','Keep it']);
    await apply();assert.equal(await hint(),'Name Bedroom 2 removed · Undo brings it back');
    await select('partition');await p.locator('[data-remove]').click();assert.deepEqual(await buttons(),['Delete wall','Keep it']);
    await apply();assert.equal(await hint(),'Inner wall deleted · Undo brings it back');await click('undo');await click('undo');await saved();
    // A wall with doors says which ones go first, and shows them.
    await select('hall-top');await at('drawing').focus();await press('Delete');
    assert.equal(await at('error').innerText(),'Hall top wall has 3 doors in it. Delete them first, then the wall.');
    assert.equal(await p.locator('.in-the-way').count(),3);assert.deepEqual(await buttons(),['Apply change','Cancel']);
    await select('');assert.equal(await p.locator('.in-the-way').count(),0);

    // A blocked wall names the door and marks it with words. The advice fits a drag, a typed distance, a length and a room.
    const blocked=async(way,shown=true)=>{
      assert.equal(await at('error').innerText(),`The front door is in the way${way}`);
      assert.equal(await p.locator('.in-the-way').count(),1);if(shown)assert.equal(await p.locator('.in-the-way text').textContent(),'In the way');
      assert.ok(await at('apply').isDisabled());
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
    await p.mouse.up();await press('Escape');
    await at('delta').fill('300');await blocked(' of this move. Move the door first, or enter a smaller distance.');await press('Escape');
    await select('partition');await at('length').fill('3750');await blocked('. Move the door first, change the length less, or keep the other end fixed.');await press('Escape');
    await select('bedroom-1');await at('clearDepth').fill('3700');await blocked('. Move the door first, change the size less, or keep the other side fixed.');
    await press('Escape');assert.equal(await p.locator('.in-the-way').count(),0);

    // A counter that loses its wall is told in the preview, and nothing moves by itself.
    await select('south');const counter=()=>p.locator('[data-furniture=item-5]').getAttribute('transform'),stood=await counter();
    await at('delta').fill('300');const lost='Hob counter no longer touches the wall';
    assert.match(await at('warnings').innerText(),new RegExp(`^${lost}\\.`));assert.match(await hint(),new RegExp(`^Living \\+3\\.36 m² · ${lost} · Enter keeps it`));await shot('counter');
    await at('delta').fill('10');assert.doesNotMatch(await at('warnings').innerText(),/no longer/);
    await at('delta').fill('300');await apply();assert.equal(await counter(),stood);assert.equal(await at('warnings').innerText(),'');await click('undo');await saved();

    // One line for the sofa on the dining set, which selects it. Without a selection it waits as a quiet line.
    await select('item-8');await drag([9280,6950],[5600,6050]);await p.mouse.up();
    const line=await at('warnings').locator('p').innerText();
    assert.match(line,/^Sofa overlaps (.+, )+.+ and .+\.$/);assert.equal(await at('warnings').locator('p').count(),1);
    assert.match(await hint(),/^Sofa, moved · Sofa overlaps .+ · Enter keeps it/);await apply();await shot('overlap');
    await select('');assert.equal(await at('warnings').locator('p').count(),0,'nothing is loud without a selection');
    const quiet=at('warnings').getByRole('button',{name:/^Sofa overlaps/});
    if(await at('warnings').locator('summary').count()){assert.ok(!await quiet.isVisible());await at('warnings').locator('summary').click();}
    assert.equal(await at('warnings').getByRole('button').count(),1);await shot('overlap-quiet');
    await quiet.click();assert.equal(await at('element').inputValue(),'item-8');assert.equal(await p.evaluate(()=>document.activeElement.id),'drawing');
    await select('item-0');await quiet.focus();await press('Enter');assert.equal(await at('element').inputValue(),'item-8','by keyboard too');
    await click('undo');await saved();

    // A turned piece shows its size as it stands, in the heading and in the list.
    await select('item-8');assert.equal(await heading(),'Sofa · 2180 × 900 mm');await at('drawing').focus();await press('r');
    assert.equal(await heading(),'Sofa · 900 × 2180 mm');await press('Escape');assert.equal(await heading(),'Sofa · 2180 × 900 mm');
    await at('drawing').focus();await press('r','Enter');await saved();await select('');
    assert.equal(await p.locator('#element option[value=item-8]').textContent(),'Sofa · 900 × 2180 mm');await click('undo');await saved();

    // The tools that draw say why the view changes, and the wall tool keeps saying it until the first click.
    for(const [tool,words] of [['Door','Doors are placed in Plan · Click a wall to place a door'],['Window','Windows are placed in Plan · '],['Passage','Passages are placed in Plan · '],['Room','Rooms are named in Plan · Click inside a room'],['Wall','Walls are drawn in Plan · Click where the wall starts']]){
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

/** A phone has no status line, so every message stands beside the buttons. */
async function phone(browser,url,errors){
  const {context,p,at,point,select,saved,shot,seen}=await open(browser,url,{viewport:{width:390,height:844},hasTouch:true,isMobile:true},errors);
  try{
    // The properties are in a sheet over the plan, which is put away before the next tap on the plan.
    await sheet(p);await select('partition');await at('delta').fill('200');
    assert.equal(await at('change').innerText(),'Bedroom 1 +0.68 m², Bedroom 2 −0.68 m²');await sheet(p,false);
    await p.touchscreen.tap(...await point(9600,2400));
    assert.equal(await at('change').innerText(),'The change to Inner wall is not saved yet. Choose Apply change or Cancel first.');
    for(const id of ['change','apply','cancel'])assert.ok(await seen(id),`${id} is on the screen after the tap`);await shot('phone-waiting');
    await at('walk').tap();const answers=await p.locator('#notices button').evaluateAll(all=>all.map(one=>one.getBoundingClientRect().height));
    assert.ok(answers.length===2&&answers.every(height=>height>=44),`large enough to tap: ${answers}`);
    await at('apply').tap();await saved();assert.equal(await at('change').innerText(),'Kept: Bedroom 1 +0.68 m², Bedroom 2 −0.68 m² · Undo takes it back');
    await sheet(p);await select('item-8');assert.equal(await at('change').innerText(),'');
    await p.locator('[data-remove]').tap();assert.equal(await at('apply').innerText(),'Delete sofa');await shot('phone-delete');
    await sheet(p,false);await p.touchscreen.tap(...await point(9600,2400));
    assert.equal(await at('change').innerText(),'Sofa is not deleted yet. Choose Delete sofa or Keep it first.');assert.ok(await seen('change'));assert.ok(await seen('cancel'));
    await at('cancel').tap();assert.equal(await at('change').innerText(),'');
    assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'no sideways page scroll');
    assert.deepEqual(errors,[]);
  }catch(e){console.error('messages on a phone',errors,await at('change').textContent().catch(()=>''));await shot('phone-failed').catch(()=>{});throw e;}
  finally{await context.close();}
}

module.exports=async function messages(browser,url){
  const errors=[];
  await desktop(browser,url,errors);await phone(browser,url,errors);
  console.log('messages passed',browser.version());
};
