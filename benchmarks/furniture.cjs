// One fresh persistent project per viewport, driven through real Chromium input.
const assert=require('node:assert/strict'),{join}=require('node:path');
const {opened:ready,planMenu}=require('./visitor.cjs');

module.exports=async function furniture({p,width,errors,url,browserVersion}){
  const at=id=>p.locator(`#${id}`),click=id=>at(id).click();
  const saved=()=>p.getByText('Saved locally',{exact:true}).waitFor();
  const opened=()=>p.waitForFunction(()=>['Saved locally','Example home','Not saved'].includes(document.querySelector('#saved')?.textContent??''));
  const apply=async()=>{assert.ok(await at('apply').isEnabled(),await at('error').innerText());await click('apply');await saved();};
  const select=async id=>at('element').selectOption(id);
  const point=(x,y)=>at('drawing').evaluate((svg,[px,py])=>{
    const pos=new DOMPoint(px,py).matrixTransform(svg.getScreenCTM());return [pos.x,pos.y];
  },[x,y]);
  const furniture=()=>p.locator('#drawing .furniture');
  /** The fixed illustrations as they show, which is not at all in a furnished plan. */
  const fixed=()=>at('interior').evaluate(layer=>getComputedStyle(layer).display==='none'?'':layer.innerHTML);
  const focused=()=>p.evaluate(()=>document.activeElement.id||document.activeElement.dataset.kind);
  const shown=()=>at('catalog').locator('button:visible');
  /** Opens the panel, searches, and places objects with the mouse and with the keyboard alone. It leaves the plan as it was. */
  async function panelJourney(){
    const search=at('furniture-search'),status=at('furniture-status'),before=await furniture().count(),size=await at('canvas').boundingBox();
    const press=(...keys)=>keys.reduce((done,key)=>done.then(()=>p.keyboard.press(key)),Promise.resolve());
    await click('Furnish');
    assert.equal(await focused(),'furniture-search');
    assert.deepEqual(await p.locator('nav [aria-pressed=true]').allInnerTexts(),['Furnish']);
    assert.ok(!await at('areas').isVisible(),'the panel takes the place of Properties');
    assert.deepEqual(await at('catalog').locator('h3').allTextContents(),['Sleeping','Living','Dining','Kitchen','Bath','Work','Lighting']);
    const small=await p.locator('nav button,#furniture-panel button:visible,#furniture-search').evaluateAll(all=>all.filter(node=>{const box=node.getBoundingClientRect();return box.width<24||box.height<24;}).length);
    assert.equal(small,0,'every control is at least 24 px');
    assert.ok(await at('catalog').evaluate(list=>list.scrollHeight>list.clientHeight&&list.getBoundingClientRect().bottom<=innerHeight),'the list scrolls inside the panel');

    // Search, find nothing, and clear.
    await search.fill('  TABLE  coffee');assert.equal(await shown().count(),1);assert.match(await status.innerText(),/^1 object\b/);
    await search.fill('grand piano');assert.equal(await shown().count(),0);assert.match(await status.innerText(),/^0 objects/);
    assert.match(await at('furniture-empty').innerText(),/Nothing matches “grand piano”/);assert.equal(await focused(),'furniture-search');
    await click('furniture-all');assert.equal(await shown().count(),42);assert.equal(await focused(),'furniture-search');
    await search.fill('rug');await press('Escape');assert.equal(await search.inputValue(),'');assert.equal(await shown().count(),42);

    // With the mouse: entry, room, Apply. The object keeps its fields while the list waits for the next one.
    await p.locator('#catalog button[data-kind="office-chair"]').click();
    assert.equal(await p.locator('#catalog [aria-current=true]').count(),1);assert.equal(await focused(),'drawing');
    await p.mouse.click(...await point(6000,4000));
    assert.equal(await furniture().count(),before+1);assert.equal(await at('itemWidth').inputValue(),'690');
    assert.equal(await p.locator('#catalog [aria-current]').count(),0);
    // Playwright waits for an entry marked as disabled, but a person can still press it and is told why nothing happens.
    await p.locator('#catalog button[data-kind="office-chair"]').click({force:true});
    assert.match(await at('hint').innerText(),/is not saved yet\. Choose Apply change or Cancel first/);assert.equal(await furniture().count(),before+1);
    assert.equal(await p.locator('#catalog [aria-disabled=true]').count(),42);
    await click('cancel');assert.equal(await focused(),'drawing');assert.equal(await p.locator('#catalog [aria-disabled]').count(),0);
    await p.locator('#catalog button[data-kind="office-chair"]').click();await p.mouse.click(...await point(6000,4000));await apply();
    assert.ok(await at('itemWidth').isVisible());assert.ok(await at('furniture-panel').isVisible());

    // A mirror goes onto the wall by itself: where the example has one, after a click on the washbasin.
    const stands=id=>p.locator(`#drawing [data-id="${id}"]`).getAttribute('transform'),hung=await stands('item-52');
    await select('item-52');await at('drawing').focus();await press('Delete');await apply();
    const mirror=async(x,y)=>{await p.locator('#catalog button[data-kind="mirror"]').click();assert.match(await at('hint').innerText(),/^Click a wall for Mirror/);await p.mouse.click(...await point(x,y));return p.locator('#drawing .furniture.selected').getAttribute('data-id');};
    let glass=await mirror(10900,2130);
    assert.equal(await stands(glass),hung,'it hangs on the wall over the washbasin');assert.equal(await at('warnings').innerText(),'');
    // Arrows slide it along, and never off the wall. A drag takes it to another wall, turned to the room.
    await press('Shift+ArrowUp');const slid=await stands(glass);assert.notEqual(slid,hung);
    await press('ArrowLeft');assert.equal(await stands(glass),slid);assert.match(await at('hint').innerText(),/^It hangs on this wall/);
    await press('Shift+ArrowDown');assert.equal(await stands(glass),hung);
    await p.mouse.move(...await point(11230,2000));await p.mouse.down();await p.mouse.move(...await point(10000,1500),{steps:4});await p.mouse.move(...await point(8500,2900),{steps:4});
    assert.match(await stands(glass),/rotate\(270\)/);assert.equal(await p.locator(`#drawing [data-id="${glass}"].colliding`).count(),0);await p.mouse.up();
    await p.mouse.move(...await point(10000,1000));await press('Escape');
    // Without snapping it goes where the pointer is.
    await at('snap').evaluate(box=>box.click());glass=await mirror(9800,2000);assert.match(await stands(glass),/^translate\(9[78]\d\d(\.5)? (19|20)\d\d(\.5)?\)/);await press('Escape');await at('snap').evaluate(box=>box.click());
    // Something narrower than one long step stops at the end of its wall, and does not go through the next one.
    await p.locator('#catalog button[data-kind="wall-light"]').click();await p.mouse.click(...await point(3200,260));
    const light=await p.locator('#drawing .furniture.selected').getAttribute('data-id'),went=[await stands(light)];
    for(let i=0;i<8;i++){await press('Shift+ArrowRight');went.push(await stands(light));}
    assert.notEqual(went[1],went[0]);assert.equal(went[8],went[7],`it stops: ${went.join(' ')}`);assert.equal(await at('warnings').innerText(),'');
    assert.ok(Number(/translate\(([\d.]+)/.exec(went[8])?.[1])<4000,`it is still in Bedroom 1: ${went[8]}`);await press('Escape');
    await click('undo');await saved();assert.equal(await stands('item-52'),hung);await at('drawing').focus();

    // With the keyboard alone, from the object just placed to the next one, and back to an unchanged plan.
    await press('f');assert.equal(await focused(),'furniture-search');
    await p.keyboard.type('lamp floor');assert.match(await status.innerText(),/Enter picks Floor lamp/);
    await press('Enter');assert.equal(await focused(),'drawing');
    await press('Escape');assert.equal(await focused(),'floor-lamp');
    await press('Enter','ArrowRight','Enter');assert.equal(await furniture().count(),before+2);
    await press('Enter');await saved();assert.equal(await focused(),'drawing');
    await press('Control+z');await saved();assert.equal(await furniture().count(),before+1);
    await press('Control+z');await saved();assert.equal(await furniture().count(),before);
    // Undo by keyboard also works from the button that was just clicked.
    await click('redo');await saved();assert.equal(await furniture().count(),before+1);
    await press('Control+z');await saved();assert.equal(await furniture().count(),before);
    await at('drawing').focus();

    // The list is one stop for Tab, and arrows move inside it.
    await press('f','Control+a','Delete','ArrowDown');assert.equal(await focused(),'floor-lamp');
    await press('Home');assert.equal(await focused(),'bed');
    await press('ArrowRight','ArrowDown');assert.equal(await focused(),'wardrobe');
    await press('Tab');assert.equal(await focused(),'element');await press('Shift+Tab');assert.equal(await focused(),'wardrobe');
    // F starts a new search instead of adding to the last one.
    await search.fill('chair');await at('drawing').focus();await press('f');await p.keyboard.type('sofa');assert.equal(await search.inputValue(),'sofa');
    await press('Escape');
    await press('Escape');assert.equal(await focused(),'Furnish');assert.ok(!await at('furniture-panel').isVisible());

    // Every other way out, also after Space on a focused button.
    await press('Space');assert.equal(await focused(),'furniture-search');await click('furniture-close');assert.equal(await focused(),'Furnish');
    await press('Enter');await click('Furnish');assert.ok(!await at('furniture-panel').isVisible());assert.equal(await focused(),'Furnish');
    for(const tool of ['Wall','Select']){
      await click('Furnish');await at(tool).focus();await press('Space');
      assert.ok(!await at('furniture-panel').isVisible());assert.equal(await at(tool).getAttribute('aria-pressed'),'true');
    }

    // The panel works in 3D too. An object chosen there stays chosen when the view is switched.
    await click('model');await p.locator('#scene canvas').waitFor();await click('Furnish');
    assert.ok(await at('scene').isVisible());assert.ok(await at('furniture-in-3d').isVisible());
    await p.keyboard.type('sofa');await press('Enter');
    assert.ok(await at('scene').isVisible());assert.match(await at('hint').innerText(),/^Click a floor for Sofa/);
    await click('plan');assert.ok(!await at('furniture-in-3d').isVisible());
    assert.match(await at('hint').innerText(),/^Click inside a room for Sofa/);await at('drawing').focus();
    await press('Escape');await click('Select');
    assert.deepEqual(await at('canvas').boundingBox(),size,'the drawing never changes size');
  }
  try{
    await p.goto(url);await ready(p);
    await opened();
    assert.equal(await at('catalog').locator('button').count(),42);
    assert.equal(await at('element').locator('option').count(),78);
    assert.equal(await furniture().count(),53);
    assert.equal(await at('art').isVisible(),false,'a furnished plan has no reference to switch');
    await panelJourney();await click('Furnish');
    // Follow every outline, because the box around a turned leaf is larger than the leaf.
    const outside=await at('catalog').locator('svg').evaluateAll(all=>all.flatMap(svg=>{
      // The preview leaves a margin of 80 mm around the footprint.
      const [,,w,h]=svg.getAttribute('viewBox').split(' ').map(size=>size-160),back=svg.getScreenCTM().inverse();
      const shapes=[...svg.querySelectorAll('path,rect,circle,ellipse,line')],out=shapes.some(shape=>{
        const turn=back.multiply(shape.getScreenCTM()),length=shape.getTotalLength();
        return Array.from({length:81},(_,i)=>shape.getPointAtLength(length*i/80).matrixTransform(turn)).some(({x,y})=>x<-1||y<-1||x>w+1||y>h+1);
      });
      return shapes.length&&!out?[]:[svg.closest('button').textContent];
    }));
    assert.deepEqual(outside,[],'every symbol is drawn inside its footprint');
    await click('Furnish');assert.ok(await at('areas').isVisible());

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

    // Its companion pieces are items now, so nothing is drawn a second time.
    assert.equal(await fixed(),'');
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
    assert.equal(await fixed(),'');
    await click('model');assert.ok(!unturned.equals(await canvas.screenshot()));await click('plan');
    assert.equal(await p.locator('[data-id="item-0"]').getAttribute('transform'),'translate(1350 1350) rotate(90)');
    assert.ok(await at('apply').isEnabled());
    await p.locator('#fields [data-rotate]').click();
    assert.equal(await at('itemWidth').inputValue(),'1600');
    await at('itemWidth').fill('1620');await at('itemHeight').fill('2200');
    assert.ok(await at('apply').isEnabled());

    await click('model');await canvas.waitFor();
    const preview=await canvas.screenshot();await apply();
    assert.deepEqual(await canvas.screenshot(),preview,'3D preview differs from the applied furniture');
    await click('undo');await saved();assert.equal(await at('itemWidth').inputValue(),'1600');
    await click('redo');await saved();assert.equal(await at('itemWidth').inputValue(),'1620');
    await click('plan');

    // Place a desk beside the bed, where the two outlines only touch.
    await click('Furnish');
    await p.locator('#catalog button[data-kind="desk"]').click();
    await p.keyboard.press('Escape');assert.ok(await at('apply').isDisabled());
    await p.locator('#catalog button[data-kind="desk"]').focus();await p.keyboard.press('Enter');
    await p.keyboard.press('ArrowRight');await p.keyboard.press('Enter');assert.equal(await furniture().count(),54);
    await p.keyboard.press('Escape');assert.equal(await furniture().count(),53);
    await p.locator('#catalog button[data-kind="desk"]').click();await p.mouse.click(...await point(2600,2800));
    assert.equal(await furniture().count(),54);
    assert.equal(await at('warnings').innerText(),'');
    const deskId=await p.locator('.furniture.selected').getAttribute('data-id');
    assert.match(deskId,/^item-/);
    await at('itemWidth').fill('');assert.equal(await furniture().count(),54);assert.ok(await at('apply').isDisabled());
    await p.keyboard.press('Enter');assert.ok(await at('undo').isDisabled());
    await at('itemWidth').fill('1400');assert.equal(await furniture().count(),54);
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
    await p.locator('#catalog button[data-kind="bed"]').first().click();
    await p.mouse.click(...await point(1300,1300));
    assert.match(await at('warnings').innerText(),/^Bed 3 overlaps Bed 1/);
    assert.equal(await p.locator('.furniture.selected').getAttribute('class').then(value=>value.includes('colliding')),true);
    assert.ok(await at('apply').isEnabled());
    await click('cancel');assert.ok(await at('apply').isDisabled());
    assert.equal(await furniture().count(),54);

    await p.reload();await ready(p);
    assert.equal(await p.locator(`[data-id="${deskId}"]`).getAttribute('transform'),afterMove);
    await opened();
    assert.equal(await furniture().count(),54);

    // The plan remembers whether its companions are items or fixed illustrations, whatever happens to the furniture.
    const illustrated=async()=>(await fixed())!=='';
    // The page's own controls, without a mouse click and a drawn frame for each of the 53 pieces.
    const empty=async()=>{
      await p.evaluate(()=>{
        const element=document.querySelector('#element');
        for(const id of [...document.querySelectorAll('#drawing .furniture')].map(node=>node.dataset.id)){
          element.value=id;element.dispatchEvent(new Event('change'));
          document.querySelector('#fields [data-remove]').click();document.querySelector('#apply').click();
        }
      });
      await saved();assert.equal(await furniture().count(),0);
    };
    await empty();assert.equal(await illustrated(),false,'nothing comes back when all furniture is gone');
    await click('undo');await saved();assert.equal(await furniture().count(),1);assert.equal(await illustrated(),false);
    await planMenu(p,'copy');await at('name').fill('Copy');await click('confirm');await saved();assert.equal(await illustrated(),false);
    await p.reload();await opened();
    assert.equal(await furniture().count(),1);
    assert.equal(await illustrated(),false);
    await click('files');await at('upload').setInputFiles(join(__dirname,'../fixtures/earlier-project.json'));
    await at('dialog').waitFor({state:'hidden'});await saved();assert.equal(await furniture().count(),11);
    const drawn=await fixed();
    if(await at('furniture-panel').isVisible())await click('furniture-close');
    assert.ok(await at('art').isVisible());await at('art').uncheck();assert.equal(await fixed(),'');await at('art').check();
    assert.ok(drawn.includes('translate(90 380)')&&drawn.includes('translate(4730 5610)'),'an earlier project keeps its illustrations');
    await empty();assert.equal(await fixed(),drawn);
    await click('undo');await saved();assert.equal(await fixed(),drawn);
    await p.reload();await opened();
    assert.equal(await fixed(),drawn);
    assert.deepEqual(errors,[]);
    if(process.env.SHOTS)await p.screenshot({path:`${process.env.SHOTS}/furniture-${width}.png`});
    console.log(width,'furniture passed',browserVersion);
  }catch(error){
    console.error(width,'furniture page errors',errors,'UI error',await at('error').textContent().catch(()=>''));
    throw error;
  }
};
