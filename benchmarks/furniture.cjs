// One fresh persistent project per viewport, driven through real Chromium input.
const assert=require('node:assert/strict');

module.exports=async function furniture({p,width,errors,url,browserVersion}){
  const at=id=>p.locator(`#${id}`),click=id=>at(id).click();
  const saved=()=>p.getByText('Saved locally',{exact:true}).waitFor();
  const apply=async()=>{assert.ok(await at('apply').isEnabled(),await at('error').innerText());await click('apply');await saved();};
  const select=async id=>at('element').selectOption(id);
  const point=(x,y)=>at('drawing').evaluate((svg,[px,py])=>{
    const pos=new DOMPoint(px,py).matrixTransform(svg.getScreenCTM());return [pos.x,pos.y];
  },[x,y]);
  const furniture=()=>p.locator('#drawing .furniture');
  try{
    await p.goto(url);await at('delta').waitFor();
    await p.waitForFunction(()=>['Saved locally','Local project','Session only'].includes(document.querySelector('#saved')?.textContent??''));
    assert.equal(await at('catalog').locator('button').count(),5);
    assert.equal(await at('element').locator('option').count(),35);
    assert.equal(await furniture().count(),10);

    await select('item-8');await at('drawing').focus();
    const sofa=p.locator('[data-furniture="item-8"].colliding');
    for(let i=0;i<2;i++)await p.keyboard.press('Shift+ArrowDown');
    assert.equal(await sofa.count(),0,'flush against the sill');
    for(let i=0;i<3;i++)await p.keyboard.press('Shift+ArrowDown');
    assert.match(await at('warnings').innerText(),/overlaps a wall/);
    assert.match(await at('hint').innerText(),/overlaps a wall/);
    assert.equal(await sofa.count(),1);assert.ok(await at('apply').isEnabled());
    await p.keyboard.press('Escape');assert.equal(await sofa.count(),0);
    assert.equal(await at('warnings').innerText(),'');

    const companions=await at('interior').innerHTML();
    assert.ok(companions.includes('translate(90 380)')&&companions.includes('translate(4730 5610)'));
    await select('item-9');
    assert.ok(await p.locator('.measure').evaluateAll(nodes=>nodes.every(node=>{
      const a=node.getBoundingClientRect();return [...document.querySelectorAll('.labels text')].every(label=>{
        const b=label.getBoundingClientRect();return a.right<=b.left||b.right<=a.left||a.bottom<=b.top||b.bottom<=a.top;
      });
    })),'Coffee table dimensions cover room text');
    await select('item-0');
    await click('model');const canvas=p.locator('#scene canvas');await canvas.waitFor();
    const unturned=await canvas.screenshot();await click('plan');
    assert.equal(await at('itemWidth').inputValue(),'1600');
    await p.mouse.click(...await point(1350,1350));
    await p.keyboard.press('r');
    assert.equal(await at('itemWidth').inputValue(),'2000');
    assert.equal(await p.locator('[data-id="item-0"]').getAttribute('transform'),'translate(1350 1350) rotate(90)');
    await at('itemWidth').fill('2100');await at('itemHeight').fill('1600');await at('itemWidth').fill('2000');
    assert.equal(await p.locator('.measure[data-field="itemWidth"] text').textContent(),'2000 mm');
    assert.equal(await at('interior').innerHTML(),companions);
    await click('model');assert.ok(!unturned.equals(await canvas.screenshot()));await click('plan');
    assert.equal(await p.locator('[data-id="item-0"]').getAttribute('transform'),'translate(1350 1350) rotate(90)');
    assert.ok(await at('apply').isEnabled());
    await p.locator('#fields [data-rotate]').click();
    assert.equal(await at('itemWidth').inputValue(),'1600');
    await at('itemWidth').fill('1800');await at('itemHeight').fill('2200');
    assert.ok(await at('apply').isEnabled());

    await click('model');await canvas.waitFor();
    const preview=await canvas.screenshot();await apply();
    assert.deepEqual(await canvas.screenshot(),preview,'3D preview differs from the applied furniture');
    await click('undo');await saved();assert.equal(await at('itemWidth').inputValue(),'1600');
    await click('redo');await saved();assert.equal(await at('itemWidth').inputValue(),'1800');
    await click('plan');

    // Place a desk beside the legacy bed, where the two outlines only touch.
    await p.locator('#catalog button[data-kind="desk"]').click();
    await p.keyboard.press('Escape');assert.ok(await at('apply').isDisabled());
    await p.locator('#catalog button[data-kind="desk"]').focus();await p.keyboard.press('Enter');
    await p.keyboard.press('ArrowRight');await p.keyboard.press('Enter');assert.equal(await furniture().count(),11);
    await p.keyboard.press('Escape');assert.equal(await furniture().count(),10);
    await p.locator('#catalog button[data-kind="desk"]').click();await p.mouse.click(...await point(2600,2800));
    assert.equal(await furniture().count(),11);
    assert.equal(await at('warnings').innerText(),'');
    const deskId=await p.locator('.furniture.selected').getAttribute('data-id');
    assert.match(deskId,/^item-/);
    await at('itemWidth').fill('');assert.equal(await furniture().count(),11);assert.ok(await at('apply').isDisabled());
    await p.keyboard.press('Enter');assert.ok(await at('undo').isDisabled());
    await at('itemWidth').fill('1400');assert.equal(await furniture().count(),11);
    await apply();await saved();
    await at('drawing').focus();
    const beforeMove=await p.locator(`[data-id="${deskId}"]`).getAttribute('transform');
    await p.keyboard.press('Shift+ArrowRight');
    const afterMove=await p.locator(`[data-id="${deskId}"]`).getAttribute('transform');
    assert.notEqual(afterMove,beforeMove);assert.ok(await at('apply').isEnabled());
    await at('itemWidth').fill('1450');
    assert.equal(await p.locator(`[data-id="${deskId}"]`).getAttribute('transform'),afterMove);
    await at('itemWidth').fill('1400');
    assert.equal(await p.locator(`[data-id="${deskId}"]`).getAttribute('transform'),afterMove);
    assert.ok(await at('apply').isEnabled());
    await p.keyboard.press('Enter');await saved();await click('undo');await saved();await click('redo');await saved();

    // Applying or undoing during a press ends the drag, so later movement cannot start another edit.
    const desk=()=>p.locator(`[data-id="${deskId}"]`),centre=async()=>{const b=await desk().boundingBox();return [b.x+b.width/2,b.y+b.height/2];};
    let [dx,dy]=await centre();
    await p.mouse.move(dx,dy);await p.mouse.down();await p.mouse.move(dx+30,dy,{steps:3});
    await p.keyboard.press('Enter');await saved();
    const applied=await desk().getAttribute('transform');
    await p.mouse.move(dx+60,dy,{steps:3});assert.ok(await at('apply').isDisabled(),'moving after Enter starts no new preview');
    assert.equal(await desk().getAttribute('transform'),applied);await p.mouse.up();
    await click('undo');await saved();
    [dx,dy]=await centre();
    await at('drawing').focus();await p.mouse.move(dx,dy);await p.mouse.down();
    await p.keyboard.press('Control+z');await saved();const undone=await desk().count()?await desk().getAttribute('transform'):'';
    await p.mouse.move(dx+40,dy,{steps:3});assert.ok(await at('apply').isDisabled(),'dragging after undo starts no preview');
    assert.equal(await desk().count()?await desk().getAttribute('transform'):'',undone);await p.mouse.up();
    await click('redo');await saved();await select(deskId);

    // Browser shortcuts that contain R do not rotate, and clicking the item clears an unfinished size.
    await at('drawing').focus();
    await at('drawing').evaluate(svg=>{for(const init of [{ctrlKey:true},{metaKey:true},{altKey:true}])svg.dispatchEvent(new KeyboardEvent('keydown',{key:'r',bubbles:true,cancelable:true,...init}));});
    assert.ok(await at('apply').isDisabled(),'Ctrl+R must not rotate furniture');
    await at('itemWidth').fill('1500');await at('itemWidth').fill('');
    [dx,dy]=await centre();await p.mouse.click(dx,dy);
    assert.equal(await at('itemWidth').inputValue(),'1500');assert.equal(await at('error').textContent(),'');
    assert.ok(await at('apply').isEnabled(),'a valid restored size can be applied');
    await click('cancel');

    // Preview a bed over the existing bed: report the fit issue, but allow Apply.
    await p.locator('#catalog button[data-kind="bed"]').click();
    await p.mouse.click(...await point(1300,1300));
    assert.match(await at('warnings').innerText(),/overlaps furniture/i);
    assert.equal(await p.locator('.furniture.selected').getAttribute('class').then(value=>value.includes('colliding')),true);
    assert.ok(await at('apply').isEnabled());
    await click('cancel');assert.ok(await at('apply').isDisabled());
    assert.equal(await furniture().count(),11);

    await p.reload();await at('delta').waitFor();
    assert.equal(await p.locator(`[data-id="${deskId}"]`).getAttribute('transform'),afterMove);
    await p.waitForFunction(()=>['Saved locally','Local project','Session only'].includes(document.querySelector('#saved')?.textContent??''));
    assert.equal(await furniture().count(),11);
    assert.deepEqual(errors,[]);
    if(process.env.SHOTS)await p.screenshot({path:`${process.env.SHOTS}/furniture-${width}.png`});
    console.log(width,'furniture passed',browserVersion);
  }catch(error){
    console.error(width,'furniture page errors',errors,'UI error',await at('error').textContent().catch(()=>''));
    throw error;
  }
};
