// Walking through the home at eye level with real keys, mouse and touch. Which way each key goes, and how far, is in tests/walk-keys.test.ts, where the clock is under control. A walk never changes the plan, and the view of the whole home comes back as it was.
const assert=require('node:assert/strict');
const {open,alike}=require('./scene.cjs'),{eyeAt,viewOf}=require('./view3d.cjs'),{willowPlan}=require('../fixtures/willow.ts'),{planMenu,sheet}=require('./visitor.cjs'),{difference,pixels}=require('./pictures.cjs');
const {analyze}=require('../packages/plan/engine.ts'),{walkable}=require('../packages/plan/walk.ts'),{banyanPlan}=require('../fixtures/banyan.ts'),{frameOf,markerAt}=require('../studio/walk-map.ts'),{plateFace,plateSpot}=require('../packages/plan/plates.ts');
const floor=walkable(willowPlan,analyze(willowPlan)),EAST=0,NORTH=-Math.PI/2;
/** A walk through Willow starts at the front door, looks along the hall and a little down. */
const door=floor.start(''),TILT=Math.atan2(door.height-1600,door.towards.x-door.at.x);assert.equal(door.towards.y,door.at.y);

/** The app with its 3D view open and nothing selected. */
async function enter(browser,url,options,errors){
  const app=await open(browser,url,'willow',options,errors),{p,at}=app,canvas=p.locator('#scene canvas');
  /** Nothing draws any more. */
  const still=()=>p.evaluate(()=>window.rest(200));
  /** The view alone. The round corners of what lies over it are not always drawn in exactly the same shade. */
  const shot=()=>canvas.screenshot({style:'#walk-bar,#walk-map,#zoom{visibility:hidden}'});
  /** Keys walk wherever the focus is, so the pictures to compare can do without a ring. */
  const hint=()=>at('hint').textContent(),picture=async()=>{await p.evaluate(()=>document.activeElement.blur());await still();return shot();};
  /** The status line names the room, which a slow machine may take a while to get to. */
  const inRoom=(name,timeout=30000)=>p.waitForFunction(text=>document.querySelector('#hint').textContent===text,`You are in ${name}`,{timeout});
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
  await sheet(p);await app.select('partition');await at('delta').fill('100');await app.press('Enter');await app.push('undo');await p.getByText('Saved locally',{exact:true}).waitFor();
  await app.select('');await sheet(p,false);await show();
  // Without a graphics card a picture takes a second or more, so the patterns that are drawn after the first one share the next.
  const opening=await p.evaluate(()=>window.pictures);assert.ok(opening<=4,`the 3D view opened with ${opening} pictures`);
  return {...app,canvas,still,hint,picture,inRoom,show,start,view,go,ring,atOnce,draws:()=>p.evaluate(()=>window.draws)};
}
/** Nothing that lies over the picture covers anything else. */
async function apart(p,...names){
  const boxes=await p.evaluate(names=>names.map(name=>{const {x,y,width,height}=document.querySelector(name).getBoundingClientRect();return {name,x,y,width,height};}).filter(({width,height})=>width&&height),names);
  for(const [i,a] of boxes.entries())for(const b of boxes.slice(i+1))
    assert.ok(a.x+a.width<=b.x+.5||b.x+b.width<=a.x+.5||a.y+a.height<=b.y+.5||b.y+b.height<=a.y+.5,`${a.name} and ${b.name} overlap`);
  return boxes;
}
/** The picture takes everything between the header and the status line. The bar lies in it and covers little. */
async function layout(p,touch){
  const boxes=await apart(p,'header','nav','#walk-bar','#walk-map','#notices','#zoom','aside','footer');
  const bar=boxes.find(({name})=>name==='#walk-bar'),scene=await p.locator('#scene').boundingBox();
  assert.deepEqual(boxes.map(({name})=>name).filter(name=>name!=='footer'),['header','#walk-bar','#walk-map'],'the tools and Properties are away');
  const {width,height}=p.viewportSize(),header=boxes[0],footer=boxes.find(({name})=>name==='footer')?.height??0;
  assert.deepEqual([scene.x,scene.y,scene.width,scene.y+scene.height],[0,header.height,width,height-footer],'the picture fills the window');
  assert.ok(bar.x>=0&&bar.x+bar.width<=width&&bar.y>=scene.y&&bar.y+bar.height<scene.y+scene.height/6,'the bar stays at the top of the picture');
  const parts=await p.locator('#walk-room, #walk-evening, #walk-end, #walk-map button').evaluateAll(all=>all.map(one=>{const {width,height}=one.getBoundingClientRect();return {id:one.id||one.className,width,height,cut:one.scrollWidth>one.clientWidth+1};}));
  for(const {id,width,height,cut} of parts){assert.ok(!cut,`${id} shows its whole text`);if(touch)assert.ok(width>=44&&height>=44,`${id} is ${width} by ${height}`);}
}

/** With normal motion: keys, a click, the list of rooms and the ways to leave. */
async function moving(browser,url,errors){
  const app=await enter(browser,url,{viewport:{width:1280,height:720}},errors),{p,at,canvas,still,hint,picture,inRoom,start,go,ring,atOnce,draws,press,plan,click,select,push,saved}=app;
  const focus=()=>p.evaluate(()=>document.activeElement.id);
  try{
    const before=await plan(),orbit=await picture();
    // Fit in the middle of a view that still slides on takes it back exactly.
    await p.mouse.move(640,400);await p.mouse.down({button:'right'});await p.mouse.move(760,470,{steps:4});await p.mouse.up({button:'right'});await push('fit');
    await still();await p.mouse.move(5,300);alike(orbit,await picture(),'Fit leaves nothing of a drag');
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

    // The list works with the keyboard alone, by arrow and by first letters. It says how to walk on, and Enter does it.
    const rooms=at('walk-room'),note=()=>at('walk-note').textContent(),dot=()=>p.locator('#walk-map .marker').first().evaluate(node=>node.style.transform);
    await rooms.focus();await rooms.selectOption('hall');await press('ArrowUp');assert.equal(await rooms.inputValue(),'bath');assert.equal(await focus(),'walk-room','the arrows stay with the list');assert.match(await note(),/^Press Enter to walk/);
    await press('l');assert.equal(await rooms.inputValue(),'living','so do letters');const listed=await dot();
    await press('Enter');assert.equal(await p.evaluate(()=>document.activeElement.tagName),'CANVAS');assert.equal(await note(),'');
    await p.keyboard.down('d');await p.waitForFunction(old=>document.querySelector('#walk-map .marker').style.transform!==old,listed);await p.keyboard.up('d');await still();
    // Whoever opens it with the mouse and picks nothing new walks on with the first letter.
    await rooms.click();await press('Escape');assert.ok(await at('walk-bar').isVisible(),'Escape only closes the list');const closed=await dot();
    if(await focus()==='walk-room'){await p.keyboard.down('a');await p.waitForFunction(old=>document.querySelector('#walk-map .marker').style.transform!==old,closed);await p.keyboard.up('a');assert.equal(await p.evaluate(()=>document.activeElement.tagName),'CANVAS');}await still();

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
    await select('door-bath');await p.locator('[data-remove]').click();await select('');await saved();await start();
    await go('bath');assert.equal(await hint(),'You are in Bath');await press('Escape');
    // Without a front door nobody can choose to be outside.
    assert.ok(await rooms.locator('option[value=""]').isEnabled());await select('entry');await p.locator('[data-remove]').click();await select('');await saved();await start();assert.ok(await rooms.locator('option[value=""]').isDisabled());await press('Escape');
  }catch(error){console.error('walk, moving',await hint().catch(()=>''));throw error;}finally{await app.context.close();}
}

/** With less motion every click moves at once, which also makes every place exact. */
async function steady(browser,url,errors){
  const app=await enter(browser,url,{viewport:{width:1440,height:900},reducedMotion:'reduce'},errors),{p,at,canvas,still,hint,picture,inRoom,show,start,view,go,press,plan,click,select,saved}=app;
  const drag=async(dx,dy)=>{const {x,y,width,height}=await canvas.boundingBox(),u=x+width/2,v=y+height/2;await p.mouse.move(u,v);await p.mouse.down();await p.mouse.move(u+dx/2,v+dy/2,{steps:2});await p.mouse.move(u+dx,v+dy,{steps:2});await p.mouse.up();await still();};
  try{
    const before=await plan(),orbit=await picture();
    await start();await layout(p);const box=await canvas.boundingBox(),entry=await picture();
    // Two clicks from the entry into a bedroom, with a look to the left in between.
    const {pixels}=eyeAt(willowPlan,box,door.at,EAST),down=-.5,spot={x:3050,y:4250};
    await drag(0,pixels(down-TILT));let seen=eyeAt(willowPlan,box,door.at,EAST,down);
    await p.mouse.click(...seen.to(spot.x,spot.y));await still();
    for(let i=0;i<4;i++)await drag(pixels(-NORTH/4),0);
    seen=eyeAt(willowPlan,box,spot,NORTH,down);await p.mouse.click(...seen.to(3050,2700));await inRoom('Bedroom 1');
    // The mirror in the bath is drawn within its picture, so draws would count it twice.
    const pictures=()=>p.evaluate(()=>window.pictures),once=await pictures();await go('bath');await still();assert.equal(await pictures()-once,1,'one picture for each choice');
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
    alike(plain,await picture());assert.equal(await at('saved').textContent(),'Saved locally');assert.equal(await at('element').inputValue(),'item-8');assert.ok(await at('furniture-panel').isHidden());
    assert.deepEqual(await plan(),before);
    await press('Escape');assert.equal(await at('element').inputValue(),'item-8','the selection is still there');assert.match(await hint(),/^Drag the selected furniture/);

    // Escape drops typing. A rotation persists into Walk. Undo and redo keep the place.
    await select('item-9');await at('itemWidth').fill('1000');await press('Escape');await start();assert.deepEqual(await plan(),before);await press('Escape');
    await canvas.focus();await press('r');await click('walk');await at('walk-bar').waitFor();await saved();assert.notDeepEqual(await plan(),before);assert.ok(await p.locator('[data-topic=walk]').isHidden());await still();await go('bedroom-2');const kept=await picture();
    await click('undo');await saved();await still();assert.ok(await at('walk-bar').isVisible());assert.equal(await hint(),'Undone · Coffee table, turned');assert.equal(await at('walk-room').inputValue(),'bedroom-2');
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
    await start();await planMenu(p,'new');await p.keyboard.press('w');await at('confirm').click();await saved();assert.ok(await at('walk-bar').isHidden());assert.ok(await at('drawing').isVisible());
    await show();await click('walk');assert.match(await hint(),/^Draw walls around a room first/,'an empty plan has nowhere to walk');assert.ok(await at('walk-bar').isHidden());
    await at('project').selectOption('0');await still();await click('fit');await select('');await start();alike(entry,await picture());await click('plan');assert.ok(await at('drawing').isVisible());assert.ok(await p.locator('aside').isVisible());
    // A walk that began in Plan ends there too when the list opens a plan without rooms.
    await start();await at('project').selectOption(String(await at('project').locator('option').count()-1));await saved();assert.ok(await at('walk-bar').isHidden());assert.equal(await view(),'plan');assert.ok(await at('drawing').isVisible());await at('project').selectOption('0');await saved();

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

/** Where the marker on the small plan has to be for a place in a home. The browser shortens the numbers in its own way, so it writes both. */
const marked=(p,plan,at,yaw)=>p.evaluate(style=>{const node=document.createElement('i');node.style.transform=style;return [document.querySelector('#walk-map .marker').style.transform,node.style.transform];},markerAt(frameOf(analyze(plan)),at,yaw));
/** The spot of the page that shows a place of the plan on the small plan. */
const onMap=async(p,plan,x,y)=>{const {left,top,width,height}=frameOf(analyze(plan)),box=await p.locator('#walk-map .map').boundingBox();return [box.x+(x-left)/width*box.width,box.y+(y-top)/height*box.height];};
const way=({at,towards})=>Math.atan2(towards.y-at.y,towards.x-at.x);

/** The small plan: it follows every step, a click on it goes there, and it can be put away. */
async function map(browser,url,errors){
  const app=await enter(browser,url,{viewport:{width:1280,height:800}},errors),{p,at,canvas,still,hint,picture,inRoom,show,start,go,press,plan,click,select,saved}=app;
  const card=p.locator('#walk-map'),toggle=card.locator('button'),place=()=>card.locator('.place').textContent(),lit=()=>card.locator('.here').evaluateAll(all=>all.map(one=>one.dataset.room));
  const transform=()=>card.locator('.marker').first().evaluate(node=>node.style.transform),stands=async(home,spot,yaw,about)=>{const [is,should]=await marked(p,home,spot,yaw);assert.equal(is,should,about);};
  try{
    const before=await plan();assert.ok(await card.isHidden(),'no small plan before a walk');
    await start();assert.equal(await place(),'Entry');assert.deepEqual(await lit(),['hall']);await stands(willowPlan,door.at,EAST,'the start');
    assert.equal(await card.locator('.item').count(),willowPlan.items.length);assert.match(await card.innerText(),/Click to go there/);
    assert.equal(await card.evaluate(node=>[...node.querySelectorAll('*')].filter(one=>one.tabIndex>=0).length),1,'only its button is a Tab stop');assert.ok(await card.locator('[role=img]').getAttribute('aria-label'));

    // A walk along the hall, a key and a drag move and turn the marker.
    const follow=()=>p.evaluate(()=>{const node=document.querySelector('#walk-map .marker'),seen=new Set();window.seen=seen;new MutationObserver(()=>seen.add(node.style.transform)).observe(node,{attributes:true});});
    const first=await transform();await follow();
    await p.mouse.click(...eyeAt(willowPlan,await canvas.boundingBox(),door.at,EAST,TILT).to(4300,4200));await still();
    assert.ok(await p.evaluate(()=>window.seen.size)>3,'the marker goes along with the walk');const there=await transform();assert.notEqual(there,first);
    const turn=text=>text.split('rotate')[1],spot=text=>text.split('rotate')[0];
    await p.keyboard.down('q');await p.waitForTimeout(300);await p.keyboard.up('q');await still();const turned=await transform();assert.equal(spot(turned),spot(there),'Q only turns');assert.notEqual(turn(turned),turn(there));
    await p.mouse.move(700,450);await p.mouse.down();await p.mouse.move(800,450,{steps:3});await p.mouse.up();await still();assert.equal(spot(await transform()),spot(turned));assert.notEqual(turn(await transform()),turn(turned),'a drag turns the marker too');

    // A click stands there at once and turns to the best view of that room, wherever someone looked before. On the sofa it means the place beside it.
    await press('Escape');await start();const sofa=willowPlan.items.find(({kind})=>kind==='sofa').footprint;
    for(const [x,y,room] of [[4000,5000,'Living'],[10600,3950,'Entry'],[sofa[0]+sofa[2]/2,sofa[1]+sofa[3]/2,'Living'],[1500,2700,'Bedroom 1'],[5000,3000,'Bedroom 2'],[9300,2300,'Bath'],[3000,1700,'Bedroom 1']]){
      await p.mouse.click(...await onMap(p,willowPlan,x,y));await still();assert.equal(await hint(),`You are in ${room}`);assert.equal(await place(),room);
      const id=willowPlan.rooms.find(({name})=>name===room).id;assert.equal(await at('walk-room').inputValue(),id,'the list follows');assert.deepEqual(await lit(),[id]);
      // A pixel is 40 mm, so the marker is only that close to where the place itself would be.
      const [left,top,angle]=(await transform()).match(/-?[\d.]+/g).map(Number),{left:l,top:t,width,height}=frameOf(analyze(willowPlan)),found=floor.drop({x,y}),yaw=way(found);
      assert.ok(Math.hypot(l+left/100*width-found.at.x,t+top/100*height-found.at.y)<150,`${room}: ${left}, ${top}`);assert.ok(Math.abs(Math.atan2(Math.sin(angle-yaw),Math.cos(angle-yaw)))<.3,`${room}: ${angle}, ${yaw}`);
    }
    const seen=await picture();await go('bath');await still();assert.ok(!seen.equals(await picture()));

    // The list leads outside too: a few steps before the front door, with a look at the home, and one can walk in.
    const out=floor.spot('');await go('');await still();assert.equal(await hint(),'You are outside the home');assert.equal(await place(),'Outside');assert.equal(await at('walk-note').textContent(),'');await stands(willowPlan,out.at,way(out),'before the front door');
    // One picture covers at most half a second of walking, and without a graphics card a picture of the outside can take seconds.
    await canvas.focus();await p.keyboard.down('w');await inRoom('Entry',120000);await p.keyboard.up('w');
    // From a wardrobe one sees it, and no open door.
    await press('Escape');const wardrobe=willowPlan.items.find(({kind})=>kind==='wardrobe').id,by=floor.start(wardrobe);await select(wardrobe);await start();await stands(willowPlan,by.at,way(by),'beside the wardrobe');await press('Escape');await select('');await start();

    // It goes away and stays away, also after a reload, and comes back.
    assert.equal(await toggle.getAttribute('aria-label'),'Hide the small plan');await toggle.focus();await press('Enter');assert.ok(await card.locator('.map').isHidden());
    assert.equal(await toggle.getAttribute('aria-label'),'Show the small plan');assert.ok(await toggle.evaluate(node=>node===document.activeElement&&getComputedStyle(node).outlineStyle!=='none'),'the focus stays and shows');
    await go('living');await press('Escape');await start();assert.ok(await card.locator('.map').isHidden());
    await p.reload();await at('project').locator('option').first().waitFor({state:'attached'});await saved();await select('');await show();await start();assert.ok(await card.locator('.map').isHidden(),'remembered');
    await toggle.click();assert.ok(await card.locator('.map').isVisible());assert.equal(await place(),'Entry');await stands(willowPlan,door.at,EAST,'as if it had been there');

    // The mouse marks where a click leads, with the name of another room. A click on the small plan leaves the keys with the picture.
    const bare=await canvas.screenshot(),area=await canvas.boundingBox(),aimed=async(x,y)=>{await p.mouse.move(...eyeAt(willowPlan,area,door.at,EAST,TILT).to(x,y));await still();return p.locator('#walk-aim').textContent();};
    assert.equal(await aimed(4300,4200),'');assert.ok(!bare.equals(await canvas.screenshot()),'a ring lies on the floor');assert.equal(await aimed(9000,5160),willowPlan.rooms.find(({id})=>id===floor.room({x:9000,y:5160})).name);
    await p.mouse.click(...await onMap(p,willowPlan,3000,1700));await still();assert.equal(await p.evaluate(()=>document.activeElement.tagName),'CANVAS');await go('hall');

    // At every size it lies clear of the bar and of a long notice, open and put away.
    await p.evaluate(()=>{const box=document.createElement('div');box.className='trial';box.innerHTML=`<p>${'A long notice about saving in this browser. '.repeat(12)}</p>`;document.querySelector('#notices').append(box);});
    for(const [width,height] of [[1440,900],[1280,800],[820,1180],[390,844],[844,390]])for(const open of [true,false]){
      await p.setViewportSize({width,height});if(open!==await card.locator('.map').isVisible())await toggle.click();await still();
      const boxes=await apart(p,'header','#walk-bar','#walk-map','#notices','footer'),small=boxes.find(({name})=>name==='#walk-map'),scene=await p.locator('#scene').boundingBox();
      assert.ok(small.x>=scene.x&&small.y>=scene.y&&small.y+small.height<=scene.y+scene.height,`inside the picture at ${width} x ${height}`);
      if(open)assert.ok(small.width<=(width>740&&height>500?302:132)&&small.height<=231&&small.width*small.height<scene.width*scene.height/8,`${small.width} by ${small.height} at ${width} x ${height}`);
      if(width<=740||height<=500)assert.ok(small.y+small.height<scene.y+scene.height-110,'the lower left corner is free for a thumb');
      assert.equal(await card.locator('.how').isVisible(),open&&width>740&&height>500);
    }
    await p.evaluate(()=>document.querySelector('.trial').remove());await p.setViewportSize({width:1280,height:800});await toggle.click();
    // Without a choice it starts put away in a low window. Without storage everything still works.
    await p.evaluate(()=>localStorage.removeItem('plan-studio-small-plan'));await p.setViewportSize({width:844,height:390});
    await p.addInitScript(()=>Object.defineProperty(window,'localStorage',{get(){throw new Error('no storage');}}));
    await p.reload();await saved();await select('');await show();await start();assert.ok(await card.locator('.map').isHidden(),'put away in a low window');
    await p.setViewportSize({width:1280,height:800});await card.locator('.map').waitFor();await toggle.click();assert.ok(await card.locator('.map').isHidden());await toggle.click();assert.ok(await card.locator('.map').isVisible());

    // A room without a name has one here too, and undo gives it back during the walk.
    await press('Escape');await select('bath');await p.locator('[data-remove]').click();await select('');await saved();await start();
    await p.mouse.click(...await onMap(p,willowPlan,9600,2300));await still();assert.match(await place(),/^Space \d$/);assert.equal(await hint(),`You are in ${await place()}`);assert.equal((await lit()).length,1);
    await click('undo');await saved();await still();assert.equal(await place(),'Bath');assert.deepEqual(await lit(),['bath']);assert.deepEqual(await plan(),before);

    // The larger home, chosen during a walk. Beside its two wings there is nothing to go to. Then Plan, and 3D once more.
    await press('Escape');await planMenu(p,'new');await p.locator('#starts input[value=banyan]').check();await click('confirm');await saved();await at('project').selectOption('0');await show();await start();
    await at('project').selectOption('1');await still();assert.equal(await card.locator('[data-room]').count(),18);assert.equal(await card.locator('.item').count(),banyanPlan.items.length);
    const kitchen=banyanPlan.rooms.find(({name})=>name==='Kitchen');await p.mouse.click(...await onMap(p,banyanPlan,kitchen.anchor.x,kitchen.anchor.y));await still();await inRoom('Kitchen');
    const kept=await transform();await p.mouse.click(...await onMap(p,banyanPlan,5000,13000));await still();assert.equal(await transform(),kept,'nothing happens outside the home');
    await click('plan');assert.ok(await card.isHidden());await show();await start();assert.equal(await card.locator('[data-room]').count(),18);assert.equal(await place(),'Foyer');
  }catch(error){console.error('walk, map',await hint().catch(()=>''));throw error;}finally{await app.context.close();}
}

/** On a phone: a finger looks around, a tap walks and two fingers do neither. */
async function touch(browser,url,errors){
  const app=await enter(browser,url,{viewport:{width:390,height:844},hasTouch:true,isMobile:true,reducedMotion:'reduce'},errors),{p,at,canvas,still,picture,ring,plan}=app;
  try{
    // A room's own button is in the sheet at the bottom. After the walk the sheet is as it was.
    // A long name of the plan does not make the walk wider than the phone.
    await planMenu(p,'rename');await at('name').fill('The house of my grandparents near the lake, second version');await at('confirm').tap();await app.saved();
    const before=await plan();await sheet(p);await app.select('hall');const lower=()=>p.locator('aside').evaluate(node=>node.scrollTop);await p.locator('aside').evaluate(node=>node.scrollTo(0,40));assert.equal(await lower(),40);const orbit=await picture();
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
    // The stick walks while another finger looks around, and stops when the thumb goes up.
    const pad=await at('walk-stick').boundingBox(),mid=[pad.x+pad.width/2,pad.y+pad.height/2],dot=()=>p.locator('#walk-map .marker').last().evaluate(node=>node.style.transform);assert.ok(pad.width>=88&&pad.x>=0);
    await at('walk-room').selectOption('hall');await still();const stood=await dot();await finger('touchStart',mid);await finger('touchMove',[mid[0],mid[1]-60]);await p.waitForFunction(old=>[...document.querySelectorAll('#walk-map .marker')].at(-1).style.transform!==old,stood);await finger('touchEnd');await still();const rested=await dot();await p.waitForTimeout(300);assert.equal(await dot(),rested,'it stops with the thumb');
    // A tap on the small plan goes there, and its button puts it away.
    const hall={x:10600,y:3950};await p.touchscreen.tap(...await onMap(p,willowPlan,hall.x,hall.y));await still();assert.equal(await at('walk-room').inputValue(),'hall');assert.equal(await p.locator('#walk-map .place').textContent(),'Entry');
    await p.locator('#walk-map button').tap();assert.ok(await p.locator('#walk-map .map').isHidden());await layout(p,true);await p.locator('#walk-map button').tap();assert.ok(await p.locator('#walk-map .map').isVisible());
    assert.equal(await p.evaluate(()=>scrollY),0,'the page stays where it is');
    await at('walk-end').tap();assert.ok(await at('walk-bar').isHidden());assert.equal(await lower(),40,'the sheet is where it was');assert.ok(!await at('walk-here').evaluate(node=>node.matches(':focus-visible')));alike(orbit,await picture());assert.deepEqual(await plan(),before);
  }catch(error){console.error('walk, touch');throw error;}finally{await app.context.close();}
}

/** The evening is a way to look at the home. It changes the picture and nothing else, and the day comes back as it was. */
async function evening(browser,url,errors){
  const app=await enter(browser,url,{viewport:{width:1280,height:720},reducedMotion:'reduce'},errors),{p,at,still,hint,picture,start,go,draws,press,plan,click,ring}=app;
  const lit=()=>at('walk-evening').getAttribute('aria-pressed');
  try{
    const before=await plan(),orbit=await picture();
    await start();await go('bedroom-1');const day=await picture();assert.equal(await lit(),'false');
    await click('walk-evening');assert.equal(await lit(),'true');assert.equal(await hint(),'It is evening and all lamps are on.');assert.ok(!await ring(),'a click leaves the keys with the picture');
    const dusk=await picture(),{count,most}=difference(day,dusk);assert.ok(count>5e5&&most>60,'the evening looks different');
    const rest=await draws();await p.waitForTimeout(400);assert.equal(await draws(),rest,'nothing draws while standing still');
    // Another room and back, and out of the walk and in again, it is still evening.
    await go('living');await go('bedroom-1');alike(dusk,await picture());
    await press('Escape');await still();alike(orbit,await picture());
    await start();assert.equal(await lit(),'true');await go('bedroom-1');alike(dusk,await picture());
    // With the keyboard the focus stays on the switch.
    await at('walk-evening').focus();await press('Space');assert.equal(await p.evaluate(()=>document.activeElement.id),'walk-evening');assert.equal(await lit(),'false');assert.equal(await hint(),'It is day.');
    alike(day,await picture());assert.deepEqual(await plan(),before);
  }catch(error){console.error('walk, evening',await hint().catch(()=>''));throw error;}finally{await app.context.close();}
}

/** Furniture that overlaps something has the warning colour from above and never at eye level, also in the evening. */
async function real(browser,url,errors){
  const app=await enter(browser,url,{viewport:{width:1280,height:720},reducedMotion:'reduce'},errors),{at,still,picture,show,start,go,press,click,select,saved}=app;
  /** Pixels in the red of a warning, which nothing else in Willow has. */
  const red=picture=>{const {data,channels:n}=pixels(picture);let count=0;for(let i=0;i<data.length;i+=n)if(data[i]>90&&data[i]>2.6*data[i+1]&&data[i]>3*data[i+2])count++;return count;};
  try{
    const none=red(await picture());await at('plan').click();await select('item-9');await at('drawing').focus();for(let i=0;i<8;i++)await press('Shift+ArrowDown');
    await saved();await select('');await show();const above=red(await picture());assert.ok(above>none+400,`from above the table and the sofa warn: ${above}, ${none}`);
    await start();await go('living');for(const hour of ['day','evening']){assert.ok(red(await picture())<50,`${hour}: ${red(await picture())} red pixels`);await click('walk-evening');}
    await press('Escape');await still();assert.equal(red(await picture()),above,'the warning is back');
  }catch(error){console.error('walk, real');throw error;}finally{await app.context.close();}
}

/** A mirror shows what is behind the visitor. Taking that away changes the glass and nothing around it. */
async function mirror(browser,url,errors){
  const app=await enter(browser,url,{viewport:{width:1280,height:720},reducedMotion:'reduce'},errors),{p,at,still,picture,start,draws,press,saved}=app;
  const kind=async(id,name)=>{await at('plan').click();await at('element').selectOption(id);assert.match(await at('element').locator('option:checked').textContent(),name);};
  /** How many pixels differ clearly in the part of the picture that the glass fills, and how many beside it. */
  const compare=(one,other)=>{
    const a=pixels(one),b=pixels(other),n=a.channels;let glass=0,around=0;assert.deepEqual([a.width,a.height],[b.width,b.height]);
    for(let i=0;i<a.data.length;i+=n){
      if(Math.max(...[0,1,2].map(k=>Math.abs(a.data[i+k]-b.data[i+k])))<12)continue;
      const x=i/n%a.width/a.width,y=Math.floor(i/n/a.width)/a.height;
      if(x>.31&&x<.7&&y<.93)glass++;else around++;
    }
    return {glass,around};
  };
  try{
    await kind('item-52',/^Mirror/);await start();const before=await picture(),rest=await draws();
    await p.waitForTimeout(400);assert.equal(await draws(),rest,'a mirror draws nothing while standing still');
    await press('Escape');await still();
    const toilet=await at('element').locator('option').evaluateAll(all=>all.find(one=>/^Toilet/.test(one.textContent)).value);
    await kind(toilet,/^Toilet/);await p.locator('[data-remove]').click();await saved();
    assert.equal(await at('element').locator(`option[value="${toilet}"]`).count(),0);await kind('item-52',/^Mirror/);await start();
    const {glass,around}=compare(before,await picture());assert.ok(glass>4000,`the toilet is gone from the mirror: ${glass}`);assert.ok(around<200,`and nothing else moved: ${around}`);
  }catch(error){console.error('walk, mirror');throw error;}finally{await app.context.close();}
}

/** Switches work as at home, for the mouse and for one key. The plan does not change, and a plate in 3D opens in its tool. */
async function switches(browser,url,errors){
  const app=await enter(browser,url,{viewport:{width:1280,height:720},reducedMotion:'reduce'},errors),{p,at,canvas,still,hint,picture,start,go,press,exact,click}=app;
  try{
    await at('plan').click();await at('Sockets').click();await p.locator('[data-do=suggest]').click();await p.getByText('Saved locally',{exact:true}).waitFor();
    // Two switches in the entry that share a lamp.
    await p.locator('details[data-room=hall] summary').click();await p.locator('details[data-room=hall] .line').first().click();
    await p.locator('[data-runs="0"]').selectOption({label:'Ceiling light 2'});await p.locator('[data-runs="1"]').selectOption({label:'All 3 ceiling lights'});await p.getByText('Saved locally',{exact:true}).waitFor();
    const home={...willowPlan,...await exact()},view=analyze(home),box=home.plates.filter(plate=>plate.modules[0].runs?.length===1&&plate.height<1000&&plateSpot(home,plate).x<3800).sort((a,b)=>plateSpot(home,a).x-plateSpot(home,b).x).at(-1);
    /** The middle of one part of a plate, in the plan. The right of someone who looks at the wall is a quarter turn from where it faces. */
    const part=(plate,module)=>{const {x,y,nx,ny}=plateSpot(home,plate),cell=plateFace(plate).cells.find(({index})=>index===module);return [x+ny*cell.x,y-nx*cell.x,plate.height+cell.y];};
    await at('model').click();await still();
    const area=await canvas.boundingBox();await p.mouse.click(...viewOf(home,area)(...part(box,0)));await still();
    assert.equal(await at('element').inputValue(),box.id,'a click on a plate in 3D selects it');assert.equal(await at('sockets-title').textContent(),'Beside the bed');
    await press('Escape');await press('Escape');await start();await go('bedroom-1');await click('walk-evening');
    assert.equal(await hint(),'It is evening and all lamps are on. Click a switch, or press L for the whole room.');
    const all=await picture(),stand=walkable(home,view).start('bedroom-1'),dx=stand.towards.x-stand.at.x,dy=stand.towards.y-stand.at.y;
    const seen=eyeAt(home,await canvas.boundingBox(),stand.at,Math.atan2(dy,dx),Math.atan2(stand.height-1600,Math.hypot(dx,dy))),spot=seen.to(...part(box,0));
    await p.mouse.move(...spot);await still();assert.match(await p.locator('#walk-aim').textContent(),/^Lamp on Nightstand.* · on$/);
    await p.mouse.click(...spot);await still();assert.match(await hint(),/^Lamp on Nightstand.* is off$/);assert.match(await p.locator('#walk-aim').textContent(),/ · off$/);
    await p.mouse.move(5,5);const one=difference(all,await picture());assert.ok(one.count>2e4&&one.most>40,`the lamp is dark: ${one.count}, ${one.most}`);
    await p.mouse.click(...spot);await still();assert.match(await hint(),/ is on$/);await p.mouse.move(5,5);alike(all,await picture());
    // Without a mouse, one key does the same for the room, and it stays so in the next one.
    await p.mouse.move(...spot);await still();await press('l');await still();assert.equal(await hint(),'The lamps in Bedroom 1 are off');
    await p.waitForFunction(()=>/ · off$/.test(document.getElementById('walk-aim').textContent),undefined,{timeout:5000}).catch(async()=>assert.fail(`beside the resting pointer: ${await p.locator('#walk-aim').textContent()}`));await p.mouse.move(5,5);await still();const dark=difference(all,await picture());assert.ok(dark.count>one.count,`${dark.count} pixels change`);
    await go('living');await press('l');await still();assert.equal(await hint(),'In Living, the lamps with a switch are off','the lamp on the side table has none');await press('l');await still();assert.equal(await hint(),'In Living, the lamps with a switch are on');
    await go('bedroom-1');await click('walk-evening');await click('walk-evening');assert.match(await hint(),/^It is evening\. 2 lamps are off\./);
    await press('l');await still();await p.mouse.move(5,5);alike(all,await picture());
    await go('hall');for(const now of ['off','on']){await press('l');await still();assert.match(await hint(),new RegExp(`are ${now}$`));}
    await click('walk-evening');await click('walk-evening');assert.match(await hint(),/all lamps are on/,'none stays off when switches share a lamp');
    assert.deepEqual({...willowPlan,...await exact()},home,'the plan stays as it was');
  }catch(error){console.error('walk, switches',await hint().catch(()=>''));if(process.env.SHOTS)await p.screenshot({path:`${process.env.SHOTS}/switches.png`});throw error;}finally{await app.context.close();}
}

const chapters={moving,steady,map,touch,evening,switches,real,mirror};
module.exports=async(browser,url,only)=>{
  const errors=[];
  for(const name of only)await chapters[name](browser,url,errors);
  assert.deepEqual(errors,[]);console.log('walk',...only,'passed',browser.version());
};
