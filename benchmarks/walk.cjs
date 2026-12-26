// Walking through the home at eye level with real keys, mouse and touch. Which way each key goes, and how far, is in tests/walk-keys.test.ts, where the clock is under control. A walk never changes the plan, and the view of the whole home comes back as it was.
const assert=require('node:assert/strict');
const {open,alike}=require('./scene.cjs'),{eyeAt}=require('./view3d.cjs'),{willowPlan}=require('../fixtures/willow.ts'),{planMenu}=require('./visitor.cjs');
const {analyze}=require('../packages/plan/engine.ts'),{walkable}=require('../packages/plan/walk.ts');
const floor=walkable(willowPlan,analyze(willowPlan)),EAST=0,NORTH=-Math.PI/2;
/** A walk through Willow starts at the front door, looks along the hall and a little down. */
const door=floor.start(''),TILT=Math.atan2(door.height-1600,door.towards.x-door.at.x);assert.equal(door.towards.y,door.at.y);

/** The app with its 3D view open and nothing selected. */
async function enter(browser,url,options,errors){
  const app=await open(browser,url,'willow',options,errors),{p,at}=app,canvas=p.locator('#scene canvas');
  /** Nothing draws any more. */
  const still=()=>p.evaluate(()=>window.rest(200));
  /** The view alone. The round corners of what lies over it are not always drawn in exactly the same shade. */
  const shot=()=>canvas.screenshot({style:'#walk-bar,#zoom{visibility:hidden}'});
  /** Keys walk wherever the focus is, so the pictures to compare can do without a ring. */
  const hint=()=>at('hint').textContent(),picture=async()=>{await p.evaluate(()=>document.activeElement.blur());await still();return shot();};
  /** The status line names the room, which a slow machine may take a while to get to. */
  const inRoom=name=>p.waitForFunction(text=>document.querySelector('#hint').textContent===text,`You are in ${name}`);
  const show=async()=>{await at('model').click();await canvas.waitFor();await still();};
  /** Which of the three views the switch in the header shows. */
  const view=()=>p.locator('.modes [aria-pressed=true]').evaluateAll(all=>all.map(one=>one.id).join());
  const start=async()=>{await at('walk').click();await at('walk-bar').waitFor();assert.equal(await view(),'walk');await still();};
  const ring=()=>canvas.evaluate(node=>getComputedStyle(node).outlineStyle!=='none');
  /** Presses a button that changes the size of the picture, and looks at the canvas before the browser can show anything. */
  const atOnce=async id=>assert.deepEqual(await p.evaluate(id=>{
    document.getElementById(id).click();
    const node=document.querySelector('#scene canvas'),dot=new OffscreenCanvas(1,1).getContext('2d'),ratio=Math.min(devicePixelRatio,2);
    dot.drawImage(node,node.width/2,node.height/2,1,1,0,0,1,1);
    return {fits:node.width===Math.floor(node.clientWidth*ratio)&&node.height===Math.floor(node.clientHeight*ratio),drawn:dot.getImageData(0,0,1,1).data.slice(0,3).some(value=>value>0)};
  },id),{fits:true,drawn:true},`${id} shows no empty or stretched picture`);
  const go=room=>at('walk-room').selectOption(room);
  // One change and its undo, so that there is a saved plan to compare with.
  await app.select('partition');await at('delta').fill('100');await app.push('apply');await app.push('undo');await p.getByText('Saved locally',{exact:true}).waitFor();
  await app.select('');await show();
  return {...app,canvas,still,hint,picture,inRoom,show,start,view,go,ring,atOnce,draws:()=>p.evaluate(()=>window.draws)};
}
/** The picture takes everything between the header and the status line. The bar lies in it and covers little. */
async function layout(p,touch){
  const boxes=await p.evaluate(()=>['header','nav','#walk-bar','#zoom','aside','footer'].map(name=>{const {x,y,width,height}=document.querySelector(name).getBoundingClientRect();return {name,x,y,width,height};}).filter(({width})=>width));
  for(const [i,a] of boxes.entries())for(const b of boxes.slice(i+1))
    assert.ok(a.x+a.width<=b.x+.5||b.x+b.width<=a.x+.5||a.y+a.height<=b.y+.5||b.y+b.height<=a.y+.5,`${a.name} and ${b.name} overlap`);
  const bar=boxes.find(({name})=>name==='#walk-bar'),scene=await p.locator('#scene').boundingBox();
  assert.deepEqual(boxes.map(({name})=>name).filter(name=>name!=='footer'),['header','#walk-bar'],'the tools and Properties are away');
  const {width,height}=p.viewportSize(),header=boxes[0],footer=boxes.find(({name})=>name==='footer')?.height??0;
  assert.deepEqual([scene.x,scene.y,scene.width,scene.y+scene.height],[0,header.height,width,height-footer],'the picture fills the window');
  assert.ok(bar.x>=0&&bar.x+bar.width<=width&&bar.y>=scene.y&&bar.y+bar.height<scene.y+scene.height/6,'the bar stays at the top of the picture');
  const parts=await p.locator('#walk-room, #walk-end').evaluateAll(all=>all.map(one=>{const {width,height}=one.getBoundingClientRect();return {id:one.id,width,height,cut:one.scrollWidth>one.clientWidth+1};}));
  for(const {id,width,height,cut} of parts){assert.ok(!cut,`${id} shows its whole text`);if(touch)assert.ok(width>=44&&height>=44,`${id} is ${width} by ${height}`);}
}

/** With normal motion: keys, a click, the list of rooms and the ways to leave. */
async function moving(browser,url,errors){
  const app=await enter(browser,url,{viewport:{width:1280,height:720}},errors),{p,at,canvas,still,hint,picture,inRoom,start,go,ring,atOnce,draws,press,plan,click,select,push,saved}=app;
  const focus=()=>p.evaluate(()=>document.activeElement.id);
  try{
    const before=await plan(),orbit=await picture();
    // Neither the smaller nor the larger picture may flash by empty or stretched.
    await atOnce('walk');await atOnce('walk-end');alike(orbit,await picture());
    await start();assert.equal(await hint(),'You are in Entry');await layout(p);
    assert.ok(!await ring(),'no ring after a click');assert.ok(!orbit.equals(await picture()));await canvas.focus();
    const rest=await draws();await p.waitForTimeout(500);assert.equal(await draws(),rest,'nothing draws while standing still');

    // A click walks past the console to the first bedroom door. From there keys go aside from it, back and in, which takes the same way at any speed.
    const area=await canvas.boundingBox(),{pixels}=eyeAt(willowPlan,area,door.at,EAST),down=-.5,u=area.x+area.width/2,v=area.y+area.height/2;
    await p.mouse.move(u,v);await p.mouse.down();await p.mouse.move(u,v+pixels(down-TILT),{steps:4});await p.mouse.up();
    await p.mouse.click(...eyeAt(willowPlan,area,door.at,EAST,down).to(3050,4250));await still();assert.equal(await hint(),'You are in Entry');
    await p.keyboard.down('d');await p.waitForTimeout(350);await p.keyboard.up('d');assert.ok(await ring(),'the ring shows while keys walk');
    await p.keyboard.down('a');await inRoom('Bedroom 1');
    assert.equal(await at('walk-room').inputValue(),'bedroom-1','the list follows');
    // The walls stop the walk in a corner, although the keys are still down.
    await p.keyboard.down('w');await still();const stuck=await draws();await p.waitForTimeout(400);
    assert.equal(await draws(),stuck,'a wall stops the walk, and pushing against it draws nothing');assert.equal(await hint(),'You are in Bedroom 1');
    const against=await picture();await p.keyboard.up('w');await p.keyboard.up('a');alike(against,await picture());
    // Keys go by their place, whatever letter the layout gives them.
    const key=(type,key,code)=>p.evaluate(([type,key,code])=>document.querySelector('#scene canvas').dispatchEvent(new KeyboardEvent(type,{key,code,bubbles:true,cancelable:true})),[type,key,code]);
    await key('keydown','o','KeyS');await p.waitForTimeout(400);await key('keyup','o','KeyS');assert.ok(!against.equals(await picture()),'back from the wall');
    const ahead=await picture();await p.keyboard.down('q');await p.waitForTimeout(300);await p.keyboard.up('q');assert.ok(!ahead.equals(await picture()),'Q turns');assert.equal(await hint(),'You are in Bedroom 1');

    // The list stands someone in a room at once, with one picture and no way there.
    await go('living');assert.equal(await hint(),'You are in Living');await p.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
    const once=await draws();await p.waitForTimeout(400);assert.equal(await draws(),once,'no walk through the home');const chosen=await picture();await go('bedroom-2');await go('living');alike(chosen,await picture(),'always the same view of a room');

    // Escape gives back the same picture, and nothing was saved.
    await canvas.focus();await press('Escape');assert.ok(await at('walk-bar').isHidden());assert.equal(await focus(),'walk','the focus goes back to the button');
    await p.mouse.move(5,300);alike(orbit,await picture(),'the view of the home is as it was');assert.deepEqual(await plan(),before);

    // A click on the floor walks there. The start is known, so the spot on the page is too.
    await at('walk').focus();await press('Enter');assert.ok(await ring(),'the ring shows after a start by key');await p.mouse.click(640,650);assert.ok(!await ring(),'a click takes the ring away');await press('Escape');
    await start();const box=await canvas.boundingBox(),seen=eyeAt(willowPlan,box,door.at,EAST,TILT);
    const pictures=()=>p.evaluate(()=>window.pictures),hall=await picture(),first=await pictures();await p.mouse.click(...seen.to(4300,4200));await still();assert.ok(await pictures()-first>3,'a walk shows the way');
    const there=await picture();assert.ok(!hall.equals(there));await p.waitForTimeout(300);alike(there,await picture());assert.equal(await hint(),'You are in Entry');
    // A key takes over on the way back, before the place where the way ends.
    await press('Escape');await start();
    await p.mouse.click(...seen.to(4300,4200));await p.waitForTimeout(200);await press('ArrowDown');await still();assert.ok(!there.equals(await picture()),'a key ends the way');
    await press('Escape');await start();await p.mouse.click(...seen.to(4300,4200));await still();const again=await picture();
    // Another size of window. Leaving there gives the same view as a home that was only turned to that size.
    await p.setViewportSize({width:1440,height:900});await still();await layout(p);await p.setViewportSize({width:1280,height:720});await still();alike(again,await picture());
    await p.setViewportSize({width:1440,height:900});await click('walk-end');assert.ok(await at('walk-bar').isHidden());assert.equal(await focus(),'walk');
    await p.mouse.move(5,300);const larger=await picture();await p.setViewportSize({width:1280,height:720});await p.mouse.move(5,300);alike(orbit,await picture());
    await p.setViewportSize({width:1440,height:900});alike(larger,await picture());await p.setViewportSize({width:1280,height:720});
    assert.deepEqual(await plan(),before);
    // A room without a door is seen from the list only.
    await select('door-bath');await p.locator('[data-remove]').click();await push('apply');await select('');await saved();await start();
    await go('bath');assert.equal(await hint(),'You are in Bath');await press('Escape');
  }catch(error){console.error('walk, moving',await hint().catch(()=>''));throw error;}finally{await app.context.close();}
}

/** With less motion every click moves at once, which also makes every place exact. */
async function steady(browser,url,errors){
  const app=await enter(browser,url,{viewport:{width:1440,height:900},reducedMotion:'reduce'},errors),{p,at,canvas,still,hint,picture,inRoom,show,start,view,go,draws,press,plan,click,select,saved}=app;
  const drag=async(dx,dy)=>{const {x,y,width,height}=await canvas.boundingBox(),u=x+width/2,v=y+height/2;await p.mouse.move(u,v);await p.mouse.down();await p.mouse.move(u+dx/2,v+dy/2,{steps:2});await p.mouse.move(u+dx,v+dy,{steps:2});await p.mouse.up();await still();};
  try{
    const before=await plan(),orbit=await picture();
    await start();await layout(p);const box=await canvas.boundingBox(),entry=await picture();
    // Two clicks from the entry into a bedroom, with a look to the left in between.
    const {pixels}=eyeAt(willowPlan,box,door.at,EAST),down=-.5,spot={x:3050,y:4250};
    await drag(0,pixels(down-TILT));let seen=eyeAt(willowPlan,box,door.at,EAST,down);const drawn=await draws();
    await p.mouse.click(...seen.to(spot.x,spot.y));await still();const moved=await draws()-drawn;
    for(let i=0;i<4;i++)await drag(pixels(-NORTH/4),0);
    seen=eyeAt(willowPlan,box,spot,NORTH,down);await p.mouse.click(...seen.to(3050,2700));await inRoom('Bedroom 1');
    const once=await draws();await go('bath');await still();assert.ok(await draws()-once<=moved+1&&moved>0,'one picture for each choice');
    await inRoom('Bath');
    // Someone who looks at the home without touching the keys finds each room in the list.
    assert.deepEqual(await at('walk-room').locator('option').allTextContents(),['Outside','Bedroom 1','Bedroom 2','Bath','Entry','Living']);
    // The view turns only so far up and down.
    for(const way of [300,-300]){for(let i=0;i<9;i++)await drag(0,way);const most=await picture();await drag(0,way);alike(most,await picture(),'the view stops before it tips over');}

    // Keys that edit do nothing, and the selection waits unmarked until the walk ends.
    await go('living');const plain=await picture();await canvas.focus();await press('Escape');
    await select('item-8');await start();assert.equal(await hint(),'You are in Living','a walk starts beside the selected sofa');
    await go('living');alike(plain,await picture(),'nothing marks the selection');
    for(const key of ['r','Delete','Backspace','Control+d','Enter','f','g'])await press(key);
    alike(plain,await picture());assert.ok(await at('apply').isDisabled());assert.equal(await at('element').inputValue(),'item-8');assert.ok(await at('furniture-panel').isHidden());
    assert.deepEqual(await plan(),before);
    await press('Escape');assert.equal(await at('element').inputValue(),'item-8','the selection is still there');assert.match(await hint(),/^Drag the selected furniture/);

    // An open preview has to be settled first. Undo and redo keep the place.
    await select('item-9');await canvas.focus();await press('r');assert.ok(await at('apply').isEnabled());const ask=p.locator('[data-topic=walk]'),answer=name=>ask.getByRole('button',{name}).click();
    await click('walk');assert.match(await ask.innerText(),/^The change to .+ is not saved yet\. Keep it or drop it before you walk\./);assert.ok(await at('walk-bar').isHidden());
    await click('cancel');await ask.waitFor({state:'detached'});assert.ok(await at('apply').isDisabled());
    await canvas.focus();await press('r');await click('walk');await answer('Drop it and walk');await at('walk-bar').waitFor();assert.deepEqual(await plan(),before);await press('Escape');
    await canvas.focus();await press('r');await click('walk');await answer('Keep it and walk');await at('walk-bar').waitFor();await saved();assert.notDeepEqual(await plan(),before);assert.ok(await ask.isHidden());await still();await go('bedroom-2');const kept=await picture();
    await click('undo');await saved();await still();assert.ok(await at('walk-bar').isVisible());assert.equal(await hint(),'You are in Bedroom 2');
    alike(kept,await picture(),'undo changes another room and keeps the place');
    await canvas.focus();await press('Control+Shift+z');await saved();alike(kept,await picture());await press('Control+z');await saved();await still();
    assert.deepEqual(await plan(),before);

    // Another alternative, then Plan and a new plan, which end the walk. The tools are back after it.
    await press('Escape');await planMenu(p,'copy');await at('name').fill('Copy');await click('confirm');await saved();await show();await start();await go('bedroom-2');
    await at('project').selectOption('0');await still();assert.ok(await at('walk-bar').isVisible());alike(kept,await picture(),'the other alternative from the same place');
    await click('plan');assert.ok(await at('drawing').isVisible());assert.equal(await view(),'plan');assert.equal(await p.evaluate(()=>document.activeElement.id),'plan','Plan keeps the focus');
    // A walk that begins in Plan leads back there. From a walk, 3D shows the whole home.
    await start();assert.ok(await at('drawing').isHidden());await press('Escape');assert.equal(await view(),'plan');assert.ok(await at('drawing').isVisible());assert.equal(await p.evaluate(()=>document.activeElement.id),'walk');
    await select('bedroom-2');await click('walk-here');await inRoom('Bedroom 2');await click('walk-end');assert.equal(await view(),'plan');assert.equal(await at('element').inputValue(),'bedroom-2');assert.equal(await p.evaluate(()=>document.activeElement.id),'walk-here','the button in the room has the focus back');
    await start();await click('model');assert.equal(await view(),'model');assert.ok(await canvas.isVisible());assert.ok(await at('walk-bar').isHidden());await press('Escape');await click('plan');
    await show();await click('Furnish');await start();await press('Escape');assert.ok(await at('furniture-panel').isHidden(),'a walk closes the furniture list');assert.ok(await p.locator('nav').isVisible());
    await start();await click('new');await p.keyboard.press('w');await at('confirm').click();await saved();assert.ok(await at('walk-bar').isHidden());assert.ok(await at('drawing').isVisible());
    await show();await click('walk');assert.match(await hint(),/^Draw walls around a room first/,'an empty plan has nowhere to walk');assert.ok(await at('walk-bar').isHidden());
    await at('project').selectOption('0');await still();await click('fit');await select('');await start();alike(entry,await picture());await click('plan');assert.ok(await at('drawing').isVisible());assert.ok(await p.locator('aside').isVisible());

    // A lost graphics context ends the walk, and the next one works.
    await show();await start();const loss=await canvas.evaluateHandle(node=>node.getContext('webgl2').getExtension('WEBGL_lose_context'));
    await loss.evaluate(ext=>ext.loseContext());await p.locator('[data-scene-state="lost"]').waitFor({state:'attached'});assert.ok(await at('drawing').isVisible());assert.ok(await at('walk-bar').isHidden());
    await loss.evaluate(ext=>ext.restoreContext());await p.locator('[data-scene-state="ready"]').waitFor({state:'attached'});
    await show();await p.mouse.move(5,300);alike(orbit,await picture(),'the view came back');await start();alike(entry,await picture());

    // Twenty walks leave nothing behind.
    const round=async()=>{await click('walk-end');await start();await go('bedroom-1');await still();},live=()=>p.evaluate(()=>JSON.stringify(window.live));
    await round();await round();const first=await live();for(let i=0;i<20;i++)await round();assert.equal(await live(),first,'no more graphics objects than before');
    await press('Escape');assert.deepEqual(await plan(),before);
  }catch(error){console.error('walk, steady',await hint().catch(()=>''));throw error;}finally{await app.context.close();}
}

/** On a phone: a finger looks around, a tap walks and two fingers do neither. */
async function touch(browser,url,errors){
  const app=await enter(browser,url,{viewport:{width:390,height:844},hasTouch:true,isMobile:true,reducedMotion:'reduce'},errors),{p,at,canvas,still,picture,ring,plan}=app;
  try{
    // Further down the page than the header is a room's own button. The page is there again after the walk.
    const before=await plan();await app.select('hall');await p.evaluate(()=>scrollTo(0,70));const orbit=await picture();
    await at('walk-here').tap();assert.ok(!await ring(),'no ring after a tap');await p.locator('.by-touch').waitFor();await still();await layout(p,true);assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    const box=await canvas.boundingBox(),x=box.x+box.width*.3,y=box.y+box.height*.7,cdp=await app.context.newCDPSession(p);
    const finger=async(type,...points)=>{await cdp.send('Input.dispatchTouchEvent',{type,touchPoints:points.map(([x,y],id)=>({x,y,id}))});};
    // The bar lies over the picture, so the pictures to compare come after it has become smaller.
    await finger('touchStart',[x,y]);await finger('touchMove',[x+30,y]);await finger('touchMove',[x,y]);await finger('touchEnd');assert.ok(await p.locator('.by-touch').isHidden(),'the hint has done its work');await layout(p,true);
    const entry=await picture();
    await finger('touchStart',[x,y]);await finger('touchMove',[x+30,y]);await finger('touchMove',[x+80,y]);await finger('touchEnd');const turned=await picture();assert.ok(!entry.equals(turned),'one finger looks around');
    await finger('touchStart',[x+80,y]);await finger('touchMove',[x+50,y]);await finger('touchMove',[x,y]);await finger('touchEnd');alike(entry,await picture(),'and back, from the same place');
    // Two fingers tap or pinch without walking, and the next tap works.
    await finger('touchStart',[x,y],[x+60,y]);await finger('touchEnd');alike(entry,await picture(),'two fingers do not walk');
    await finger('touchStart',[x,y],[x+60,y]);await finger('touchMove',[x-30,y],[x+90,y]);await finger('touchMove',[x-60,y],[x+120,y]);await finger('touchEnd');alike(entry,await picture(),'a pinch does not look around');
    await p.touchscreen.tap(...eyeAt(willowPlan,box,door.at,EAST,TILT).to(4300,4200));assert.ok(!entry.equals(await picture()),'a tap walks');
    await at('walk-room').selectOption('bath');await still();assert.equal(await at('walk-room').inputValue(),'bath');
    assert.equal(await p.evaluate(()=>scrollY),0,'the page stays where it is');
    await at('walk-end').tap();assert.ok(await at('walk-bar').isHidden());assert.equal(await p.evaluate(()=>scrollY),70,'the page is where it was');assert.ok(!await at('walk-here').evaluate(node=>node.matches(':focus-visible')));alike(orbit,await picture());assert.deepEqual(await plan(),before);
  }catch(error){console.error('walk, touch');throw error;}finally{await app.context.close();}
}

const chapters={moving,steady,touch};
module.exports=async(browser,url,only)=>{
  const errors=[];
  for(const name of only)await chapters[name](browser,url,errors);
  assert.deepEqual(errors,[]);console.log('walk',...only,'passed',browser.version());
};
