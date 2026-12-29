// Called by workspace.cjs in a fresh context for each viewport.
const assert=require('node:assert/strict');
const {filesMenu}=require('./visitor.cjs');

module.exports=async function editing({p,width,at,click,select,type,saved,point,place}){
  const value=id=>at(id).inputValue();
  const shot=async name=>{
    if(process.env.SHOTS)await p.screenshot({path:`${process.env.SHOTS}/${name}-${width}.png`});
  };
  const badge=async(id,mm)=>{
    const label=p.locator(`.measure[data-field="${id}"]`);
    assert.equal(await label.textContent().then(s=>s.trim()),`${mm} mm`);
    await label.click();
    assert.equal(await value('inline-size'),String(mm));
    assert.deepEqual(await at('inline-size').evaluate(f=>[document.activeElement===f,f.selectionStart,f.selectionEnd]),[true,0,String(mm).length]);
  };
  const wall=id=>p.locator(`[data-id="${id}"] polyline`).getAttribute('points');
  const leaf=id=>p.locator(`[data-id="${id}"] path:has(+ .arc)`).getAttribute('d');
  const baseline=await at('areas').innerText();
  await badge('length',3550);await p.keyboard.type('3350');
  assert.equal(await wall('hall-top'),'-100,3250 11300,3250');
  assert.ok(await p.locator('.ghost').count()>=3);
  await p.keyboard.press('Escape');await at('length').fill('3750');assert.match(await at('error').innerText(),/front door is in the way/);
  assert.ok(await at('undo').isDisabled());
  assert.equal(await at('areas').innerText(),baseline);assert.equal(await p.locator('.ghost').count(),0);
  await p.keyboard.press('Escape');await at('fixed').selectOption('end');await at('length').fill('3350');
  assert.match(await at('error').innerText(),/front door is in the way/);
  await at('length').fill('3500');assert.equal(await wall('partition'),'3850,-50 3850,3450');
  await p.keyboard.press('Escape');assert.equal(await value('length'),'3550');
  await type('thickness','101');await place(1500,2800);
  await badge('clearWidth',3799.5);await p.keyboard.type('3900');
  assert.match(await at('error').innerText(),/whole millimetres/);await p.keyboard.press('Escape');
  await at('fixedX').selectOption('max');await at('clearWidth').fill('3899.5');
  assert.equal(await wall('west'),'-200,-100 -200,7700');
  await p.keyboard.press('Escape');await click('undo');await saved();await select('bedroom-1');
  await badge('clearDepth',3400);await p.keyboard.type('3200');await p.keyboard.press('Enter');await saved();
  await at('roomName').fill('Guest room');await shot('room');await p.keyboard.press('Enter');await saved();
  assert.equal(await value('clearDepth'),'3200');assert.match(await at('areas').innerText(),/Guest room/);
  await select('hall');assert.equal(await value('clearDepth'),'1300');
  await click('undo');await saved();assert.doesNotMatch(await at('areas').innerText(),/Guest room/);
  await click('undo');await saved();assert.equal(await at('areas').innerText(),baseline);
  await click('redo');await click('redo');await saved();await p.reload();await select('bedroom-1');
  assert.equal(await value('roomName'),'Guest room');await click('undo');await click('undo');await saved();

  assert.equal(await leaf('entry'),'M0 3550L900 3550');
  const ids=await p.locator('#element option').evaluateAll(options=>options.map(o=>o.value).filter(Boolean));
  const architecturalIds=ids.filter(id=>!/^item-\d+$/.test(id));
  assert.equal(architecturalIds.length,24);
  for(const id of architecturalIds){
    await select(id);
    if(id==='entry')await shot('entry');
    assert.ok(await p.locator('.measure').count(),`No dimension for ${id}`);
    const obscured=await p.locator('.measure').evaluateAll(badges=>badges.flatMap(badge=>{
      const a=badge.getBoundingClientRect();
      return [...document.querySelectorAll('.dimensions text,.labels text,[data-id] .arc,.measure')].filter(el=>{
        const b=el.getBoundingClientRect();
        return el!==badge&&b.left<a.right&&b.right>a.left&&b.top<a.bottom&&b.bottom>a.top;
      }).map(el=>el.textContent||el.parentNode.dataset.id);
    }));
    assert.deepEqual(obscured,[],`Badge on ${id} covers ${obscured}`);
  }
  await place(3000,3450);await badge('width',900);await p.keyboard.type('650');
  assert.match(await at('warnings').innerText(),/Door \d+ is narrow at/);
  assert.ok(await at('warnings').evaluate(e=>e.getBoundingClientRect().bottom<=e.closest('aside').getBoundingClientRect().bottom));
  await p.keyboard.press('Enter');await saved();await type('offset','1100');await type('width','1300');assert.match(await at('warnings').innerText(),/cannot open fully, because furniture is in the way/);
  const overlap=await p.locator('.measure').evaluateAll(badges=>badges.flatMap(badge=>{
    const a=badge.getBoundingClientRect();
    return [...document.querySelectorAll('.labels text')].filter(label=>{
      const b=label.getBoundingClientRect();return b.left<a.right&&b.right>a.left&&b.top<a.bottom&&b.bottom>a.top;
    }).map(label=>label.textContent);
  }));
  assert.deepEqual(overlap,[]);await shot('door-warning');
  await type('width','900');await type('offset','2700');await at('hinge').selectOption('max');await at('swing').selectOption('positive');await saved();
  assert.equal(await at('warnings').innerText(),'');
  assert.equal(await leaf('door-1'),'M3500 3500L3500 4400');await shot('handing');
  await click('model');const canvas=p.locator('#scene canvas');await canvas.waitFor();
  const changed=await canvas.screenshot();await click('undo');await saved();assert.ok(!changed.equals(await canvas.screenshot()));
  await click('redo');await saved();assert.ok(changed.equals(await canvas.screenshot()));await click('plan');
  await type('offset','2500');await type('width','800');await at('hinge').selectOption('min');await saved();
  await p.reload();await select('door-1');assert.equal(await leaf('door-1'),'M2400 3500L2400 4300');
  await click('lock');await saved();assert.ok(await at('hinge').isDisabled());assert.equal(await p.locator('.measure').count(),0);
  const download=p.waitForEvent('download');await filesMenu(p,'download');
  const copy=await (await download).path();await filesMenu(p,'backup');
  await at('upload').setInputFiles(copy);await at('dialog').waitFor({state:'hidden'});await saved();
  await select('door-1');assert.ok(await at('swing').isDisabled());assert.equal(await value('swing'),'positive');
  await click('undo');await saved();assert.ok(await at('hinge').isEnabled());

  await click('Wall');const [x,y]=await point(-100,-100);
  await p.mouse.move(x+35,y+1);assert.match(await at('hint').innerText(),/^Middle of a wall/);
  await p.mouse.move(x+5,y+1);assert.match(await at('hint').innerText(),/^End of a wall · -100, -100 mm/);
  await p.keyboard.down('Alt');assert.match(await at('hint').innerText(),/^Placed freely/);
  await p.keyboard.up('Alt');assert.match(await at('hint').innerText(),/^End of a wall/);
  await p.mouse.move(...await point(3850,6000));assert.match(await at('hint').innerText(),/^In line/);
  assert.equal(await p.locator('#guide [stroke-dasharray]').count(),1);
  await place(3850,6000);await p.mouse.move(...await point(5100,6000));
  const anchor=await point(5100,6000);await p.mouse.wheel(0,-100);await p.getByText('111%',{exact:true}).waitFor();
  const after=await point(5100,6000);assert.ok(after.every((v,i)=>Math.abs(v-anchor[i])<1));
  await p.keyboard.down('Space');await p.mouse.down();await p.mouse.move(after[0]+50,after[1]+30);await p.mouse.up();await p.keyboard.up('Space');
  assert.ok(Math.abs((await point(5100,6000))[0]-after[0]-50)<1);
  const walls=()=>p.locator('#lines polyline').count(),had=await walls();await place(5100,6000);assert.equal(await walls(),had);
  assert.match(await at('error').innerText(),/connect/i);
  await p.keyboard.press('Escape');assert.equal(await p.locator('#guide *').count(),0);
  await click('fit');await click('Wall');await place(2000,4650);await place(2000,4650);
  assert.match(await at('error').innerText(),/needs a length/);
  await place(2000,7700);await saved();assert.equal(await walls(),had+1);const added=await value('element');
  await p.keyboard.press('Escape');assert.equal(await walls(),had+1);assert.equal(await value('element'),added);
  await click('Select');await select(added);assert.equal(await value('length'),'3050');
  await click('undo');await saved();assert.equal(await walls(),had);
};
