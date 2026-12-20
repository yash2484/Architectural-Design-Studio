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

    await select('item-0');
    assert.equal(await at('itemWidth').inputValue(),'1600');
    await p.mouse.click(...await point(1350,1350));
    await p.keyboard.press('r');
    assert.equal(await at('itemWidth').inputValue(),'2000');
    assert.equal(await p.locator('[data-id="item-0"]').getAttribute('transform'),'translate(1350 1350) rotate(90)');
    await p.locator('#fields [data-rotate]').click();
    assert.equal(await at('itemWidth').inputValue(),'1600');
    await at('itemWidth').fill('1800');await at('itemHeight').fill('2200');
    assert.ok(await at('apply').isEnabled());

    await click('model');const canvas=p.locator('#scene canvas');await canvas.waitFor();
    const preview=await canvas.screenshot();await apply();
    assert.deepEqual(await canvas.screenshot(),preview,'3D preview differs from the applied furniture');
    await click('undo');await saved();assert.equal(await at('itemWidth').inputValue(),'1600');
    await click('redo');await saved();assert.equal(await at('itemWidth').inputValue(),'1800');
    await click('plan');

    // Place a desk beside the legacy bed, where the two outlines only touch.
    await p.locator('#catalog button[data-kind="desk"]').click();
    await p.keyboard.press('Escape');assert.ok(await at('apply').isDisabled());
    await p.locator('#catalog button[data-kind="desk"]').click();await p.mouse.click(...await point(2600,2800));
    assert.equal(await furniture().count(),11);
    assert.equal(await at('warnings').innerText(),'');
    const deskId=await p.locator('.furniture.selected').getAttribute('data-id');
    assert.match(deskId,/^item-/);
    await apply();await saved();
    await at('drawing').focus();
    const beforeMove=await p.locator(`[data-id="${deskId}"]`).getAttribute('transform');
    await p.keyboard.press('Shift+ArrowRight');
    const afterMove=await p.locator(`[data-id="${deskId}"]`).getAttribute('transform');
    assert.notEqual(afterMove,beforeMove);assert.ok(await at('apply').isEnabled());
    await p.keyboard.press('Enter');await saved();await click('undo');await saved();await click('redo');await saved();

    // Preview a bed over the existing bed: report the fit issue, but allow Apply.
    await p.locator('#catalog button[data-kind="bed"]').click();
    await p.mouse.click(...await point(1300,1300));
    assert.match(await at('warnings').innerText(),/overlaps furniture/i);
    assert.equal(await p.locator('.furniture.selected').getAttribute('class').then(value=>value.includes('colliding')),true);
    assert.ok(await at('apply').isEnabled());
    await click('cancel');assert.ok(await at('apply').isDisabled());
    assert.equal(await furniture().count(),11);

    await p.reload();await at('delta').waitFor();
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
