// Finishes in one fresh project per viewport: by mouse and keyboard, in Plan and in 3D, and what keeps them.
const assert=require('node:assert/strict'),{readFile}=require('node:fs/promises');
const {opened,planMenu}=require('./visitor.cjs');

module.exports=async function finishes(browser,url,width,height){
  const context=await browser.newContext({viewport:{width,height}}),p=await context.newPage(),errors=[];
  // Several browsers draw in software at once on GitHub, so the first 3D view can take more than 5 seconds there.
  p.setDefaultTimeout(15000);
  p.on('pageerror',e=>errors.push(e.message));
  p.on('console',m=>{if(m.text().includes('INVALID_'))errors.push(m.text());});
  const at=id=>p.locator(`#${id}`),click=id=>at(id).click(),select=id=>at('element').selectOption(id);
  const saved=()=>p.getByText('Saved locally',{exact:true}).waitFor();
  const radio=(use,name)=>p.locator(`#finishes input[name=finish-${use}][value=${name}]`);
  const swatch=(use,name)=>p.locator(`#finishes label:has([name=finish-${use}][value=${name}])`);
  const choose=async(use,name)=>{await swatch(use,name).click();await saved();};
  const press=async(...keys)=>{for(const key of keys)await p.keyboard.press(key);await saved();};
  /** The checked swatch of each group. */
  const chosen=()=>p.locator('#finishes input:checked').evaluateAll(all=>Object.fromEntries(all.map(({name,value})=>[name.replace('finish-',''),value])));
  const focused=()=>p.evaluate(()=>`${document.activeElement.name} ${document.activeElement.value}`);
  const floors=()=>p.locator('#floors polygon[data-face]').evaluateAll(all=>all.map(face=>face.getAttribute('fill')));
  const symbol=id=>p.locator(`#drawing [data-furniture="${id}"]`).evaluate(piece=>piece.innerHTML);
  const picture=async()=>{await p.waitForTimeout(400);return (await at('canvas').screenshot()).toString('base64');};
  const point=(x,y)=>at('drawing').evaluate((svg,[x,y])=>{const q=new DOMPoint(x,y).matrixTransform(svg.getScreenCTM());return [q.x,q.y];},[x,y]);
  try{
    await p.goto(url);await opened(p);
    assert.ok(await at('finishes').isHidden(),'a wall has no finishes of its own');

    // Plan, with the mouse. A room without a choice follows its name.
    const plain=await floors();
    await p.mouse.click(...await point(7000,5900));
    assert.deepEqual(await chosen(),{floor:'boards',walls:'white'});
    assert.match(await at('finishes').innerText(),/Follows the room name/);
    assert.ok(await at('undo').isDisabled());
    await choose('floor','walnut-boards');
    assert.deepEqual(await chosen(),{floor:'walnut-boards',walls:'white'});
    assert.deepEqual((await floors()).filter((fill,i)=>fill!==plain[i]),['url(#art-walnut-boards)']);
    assert.match(await at('hint').innerText(),/Living · Walnut boards floor saved/);
    assert.doesNotMatch(await at('finishes').innerText(),/Follows the room name/);
    const small=await p.locator('#finishes label').evaluateAll(all=>all.filter(node=>node.getBoundingClientRect().height<32).length);
    assert.equal(small,0,'every swatch is at least 32 px high');

    // With the keyboard. Each group is one stop for Tab, arrows choose, and focus stays through every save.
    await press('Tab');assert.equal(await focused(),'finish-walls white');
    await press('ArrowRight');assert.equal(await focused(),'finish-walls warm-white');
    await press('ArrowDown');assert.equal(await focused(),'finish-walls sage');
    await press('Shift+Tab','ArrowDown');assert.equal(await focused(),'finish-floor stone');
    assert.deepEqual(await chosen(),{floor:'stone',walls:'sage'});

    // Undo by keyboard works on a swatch, and the focus follows what is chosen, also at the first step.
    await press('Control+z');assert.equal(await focused(),'finish-floor walnut-boards');
    await press('Control+z','Control+z');assert.deepEqual(await chosen(),{floor:'walnut-boards',walls:'white'});
    assert.equal(await focused(),'finish-floor walnut-boards');
    await press('Control+z');assert.equal(await focused(),'finish-floor boards');assert.ok(await at('undo').isDisabled());
    await press('Control+Shift+z','Control+Shift+z','Control+Shift+z','Control+Shift+z');assert.equal(await focused(),'finish-floor stone');

    // Every choice is one step back and one forward.
    await click('undo');assert.deepEqual(await chosen(),{floor:'walnut-boards',walls:'sage'});
    await click('undo');await click('undo');await click('undo');
    assert.deepEqual(await chosen(),{floor:'boards',walls:'white'});assert.ok(await at('undo').isDisabled());
    await click('redo');await click('redo');await click('redo');await click('redo');await saved();
    assert.deepEqual(await chosen(),{floor:'stone',walls:'sage'});assert.ok(await at('redo').isDisabled());
    await swatch('walls','clay').click();await saved();assert.equal(await focused(),'finish-walls clay');
    await press('Control+z');assert.deepEqual(await chosen(),{floor:'stone',walls:'sage'});

    // Clicking the floor that a name gave keeps it when the name changes.
    await select('bath');await choose('floor','tile');
    await at('roomName').fill('Study');await click('apply');await saved();
    assert.equal((await chosen()).floor,'tile');

    // 3D, with the mouse and the keyboard. The view stays.
    await select('living');await click('model');await p.locator('#scene canvas').waitFor();
    const before=await picture();
    await choose('walls','clay');
    assert.ok(await p.locator('#scene canvas').isVisible());
    const clay=await picture();assert.notEqual(clay,before);
    await press('Shift+Tab','ArrowLeft');assert.deepEqual(await chosen(),{floor:'walnut-boards',walls:'clay'});
    assert.notEqual(await picture(),clay);
    await select('item-8');assert.deepEqual(await chosen(),{fabric:'linen'});
    const linen=await symbol('item-8');
    await choose('fabric','charcoal');await press('ArrowRight');assert.equal(await focused(),'finish-fabric blue');
    assert.ok(await p.locator('#scene canvas').isVisible());
    await click('undo');assert.deepEqual(await chosen(),{fabric:'charcoal'});await click('redo');await saved();

    // A lost graphics context comes back with the finishes, also when they changed meanwhile.
    const canvas=p.locator('#scene canvas'),blue=await picture();
    const loss=await canvas.evaluateHandle(c=>c.getContext('webgl2').getExtension('WEBGL_lose_context'));
    await loss.evaluate(ext=>ext.loseContext());await p.locator('[data-scene-state="lost"]').waitFor({state:'attached'});
    await choose('fabric','sage');await choose('fabric','blue');
    await loss.evaluate(ext=>ext.restoreContext());await p.locator('[data-scene-state="ready"]').waitFor({state:'attached'});
    await click('model');await canvas.waitFor();assert.equal(await picture(),blue);
    await click('plan');assert.notEqual(await symbol('item-8'),linen);
    assert.match(await symbol('item-8'),/art-twill-blue/);

    // A change that waits for Apply is neither lost nor saved by a click on a swatch.
    for(const [value,open] of [['2000',true],['20x',false]]){
      await at('itemWidth').fill(value);
      await swatch('fabric','clay').click();
      assert.match(await at('finishes').locator('[role=alert]').innerText(),open?/ is not saved yet\. Choose Apply change or Cancel first\. The finish stays/:/ has a number that cannot be used\. Correct it, or choose Cancel\. The finish stays/);
      assert.deepEqual(await chosen(),{fabric:'blue'});
      assert.equal(await at('itemWidth').inputValue(),value);assert.equal(await at('apply').isEnabled(),open);
      await click('cancel');assert.equal(await at('itemWidth').inputValue(),'2180');
      assert.equal(await at('finishes').locator('[role=alert]').innerText(),'');
    }
    await click('lock');await saved();assert.ok(await radio('fabric','clay').isDisabled());
    assert.match(await at('finishes').innerText(),/Locked/);await click('lock');await saved();

    // Cupboards call their wood what it is, and keep their sage.
    await select('item-6');assert.match(await at('finishes').innerText(),/Cupboard fronts.*Painted sage.*Worktop/s);
    await choose('wood','walnut');await choose('worktop','dark-stone');

    // Reload, duplicate, download and import.
    const all=async()=>{const found={};for(const id of ['living','bath','item-6','item-8']){await select(id);found[id]=await chosen();}return found;};
    const kept={living:{floor:'walnut-boards',walls:'clay'},bath:{floor:'tile',walls:'white'},'item-6':{wood:'walnut',worktop:'dark-stone'},'item-8':{fabric:'blue'}};
    assert.deepEqual(await all(),kept);
    await p.reload();await opened(p);assert.deepEqual(await all(),kept);
    await planMenu(p,'copy');await at('name').fill('Second look');await click('confirm');await saved();assert.deepEqual(await all(),kept);
    await choose('fabric','sage');await at('project').selectOption('0');await saved();assert.deepEqual(await all(),kept);
    await click('files');const download=p.waitForEvent('download');await click('download');
    const file=await (await download).path(),text=await readFile(file,'utf8');
    await at('upload').setInputFiles({name:'wrong.json',mimeType:'application/json',buffer:Buffer.from(text.replaceAll('"walnut-boards"','"marble"'))});
    await p.getByText(/unknown floor finish: “marble”/).waitFor();
    await at('upload').setInputFiles(file);await at('dialog').waitFor({state:'hidden'});await saved();
    assert.equal(await p.locator('#project option').count(),4);
    await at('project').selectOption('2');await saved();assert.deepEqual(await all(),kept);

    // A space without a name has no finishes, and Properties says what to do.
    await select('hall');await p.locator('[data-remove]').click();await click('apply');await saved();
    await p.mouse.click(...await point(5000,4050));assert.ok(await at('finishes').isHidden());
    assert.match(await at('fields').innerText(),/Choose Room, click inside the space and name it/);
    await click('Room');await p.mouse.click(...await point(5000,4050));assert.ok(await at('finishes').isHidden());
    await at('roomName').fill('Hall');await click('apply');await saved();
    assert.deepEqual(await chosen(),{floor:'boards',walls:'white'});await choose('floor','dark-tile');

    // Below the furniture list the warning, Apply and the swatches all stay on screen.
    await click('Furnish');await select('item-0');await choose('fabric','clay');
    const inside=async id=>{
      const box=await at(id).boundingBox(),aside=await p.locator('aside').boundingBox();
      assert.ok(box&&box.height>0&&box.y>=aside.y&&box.y+box.height<=aside.y+aside.height+.5,`${id} is on screen: ${JSON.stringify([box,aside])}`);
    };
    await inside('finishes');await inside('furniture-search');
    await at('itemWidth').fill('4200');await inside('apply');await inside('warnings');assert.match(await at('warnings').innerText(),/overlaps/);
    await click('apply');await saved();await inside('warnings');await inside('finishes');
    await choose('wood','black');assert.deepEqual(await chosen(),{fabric:'clay',wood:'black'});await inside('itemWidth');
    assert.ok(await p.locator('aside').evaluate(aside=>aside.scrollHeight<=aside.clientHeight+1),'the panel itself does not scroll');
    assert.deepEqual(errors,[]);console.log(width,'finishes passed',browser.version());
  }catch(e){
    console.error('finishes',width,errors,await at('error').textContent({timeout:500}).catch(()=>''));
    if(process.env.SHOTS)await p.screenshot({path:`${process.env.SHOTS}/finishes-failed-${width}.png`}).catch(()=>{});
    throw e;
  }
  finally{await context.close();}
};
