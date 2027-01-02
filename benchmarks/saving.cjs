// Every finished edit saves itself and Undo takes it back. Walls that stay, rooms drawn with Room, and furniture that lands where its outline was. Called by workspace.cjs.
const assert=require('node:assert/strict');
const {filesMenu,opened,sheet}=require('./visitor.cjs');

async function visit(browser,url,options,errors){
  const context=await browser.newContext(options),p=await context.newPage(),at=id=>p.locator(`#${id}`);
  p.setDefaultTimeout(15000);p.on('pageerror',e=>errors.push(e.message));
  await p.goto(url);await opened(p);
  const point=(x,y)=>at('drawing').evaluate((svg,[x,y])=>{const q=new DOMPoint(x,y).matrixTransform(svg.getScreenCTM());return [q.x,q.y];},[x,y]),
    saved=()=>p.getByText('Saved locally',{exact:true}).waitFor(),hint=()=>at('hint').textContent();
  const go=async(x,y,steps=4)=>p.mouse.move(...await point(x,y),{steps});
  return {context,p,at,point,saved,hint,go,
    select:id=>at('element').selectOption(id),focus:()=>p.evaluate(()=>document.activeElement.id),
    click:async(x,y)=>p.mouse.click(...await point(x,y)),
    /** Holds the mouse at the end, while `held` looks. */
    drag:async([x,y],[u,v],held=async()=>{})=>{await go(x,y,1);await p.mouse.down();await go((x+u)/2,(y+v)/2);await go(u,v);await held();await p.mouse.up();},
    shot:async name=>{if(process.env.SHOTS)await p.screenshot({path:`${process.env.SHOTS}/saving-${name}-${options.viewport.width}.png`});},
    /** What is really in storage. */
    plan:()=>p.evaluate(()=>new Promise((done,fail)=>{
      const open=indexedDB.open('plan-studio-local');open.onerror=()=>fail(open.error);
      open.onsuccess=()=>{const got=open.result.transaction('projects').objectStore('projects').get('workspace');
        got.onsuccess=()=>{open.result.close();const {branches,active}=got.result.project??got.result,{steps,cursor}=branches[active];done(steps[cursor]);};};
    })),
    /** The floor around a point, from its smallest to its largest corner. */
    floor:(x,y)=>p.evaluate(([x,y])=>{
      const face=[...document.querySelectorAll('#floors polygon')].find(one=>one.isPointInFill(new DOMPoint(x,y)));
      if(!face)return undefined;
      const all=[...face.points],xs=all.map(one=>one.x),ys=all.map(one=>one.y);
      return {left:Math.min(...xs),right:Math.max(...xs),top:Math.min(...ys),bottom:Math.max(...ys)};
    },[x,y]),
  };
}
const byId=(all,id)=>all.find(one=>one.id===id);

/** No finished edit waits for an answer, and the keys take each one back wherever the focus is. */
async function atOnce(browser,url,errors){
  const app=await visit(browser,url,{viewport:{width:1280,height:800}},errors),{context,p,at,saved,hint,select,focus,click,drag,plan}=app;
  const offset=async()=>byId((await plan()).openings,'door-1').offset,moved=async()=>byId((await plan()).walls,'partition').start.x;
  try{
    assert.equal(await p.getByRole('button',{name:/^(Apply|Cancel)/}).count(),0);
    // A drop is a step. Undo works right after it, with the keys of every system, and a reload at once shows what was there.
    await drag([3850,1500],[4150,1500],async()=>{assert.match(await hint(),/^Bedroom 1 \+/);assert.equal(await at('saved').textContent(),'Editing…');for(const id of ['new','compare-with','files','take-out','plan-options','project','undo'])assert.ok(await at(id).isEnabled(),id);});
    await saved();assert.equal(await moved(),4150);assert.match(await hint(),/^Bedroom 1 \+.* · Undo takes it back$/);
    await p.keyboard.press('Control+z');await saved();assert.equal(await moved(),3850);assert.match(await hint(),/^Undone · Bedroom 1 \+/);
    await p.keyboard.press('Control+y');await saved();assert.equal(await moved(),4150);await p.keyboard.press('Meta+z');await saved();assert.equal(await moved(),3850);
    await p.keyboard.press('Control+Shift+z');await saved();assert.equal(await at('element').inputValue(),'partition','the selection stays');
    await p.reload();await opened(p);assert.equal(await moved(),4150);await p.keyboard.press('Control+z');await saved();assert.equal(await moved(),3850,'with its undo step');

    // A value is saved by Enter and by leaving the field. In the middle of typing the field undoes its own typing.
    await select('door-1');await at('offset').fill('2600');assert.equal(await at('saved').textContent(),'Editing…');await p.keyboard.press('Enter');await saved();assert.equal(await offset(),2600);
    assert.equal(await focus(),'offset');await p.keyboard.press('Control+z');await saved();assert.equal(await at('offset').inputValue(),'2700','after Enter the keys belong to the plan again');
    await at('offset').fill('2650');await p.keyboard.press('Tab');await saved();assert.equal(await offset(),2650);
    await at('width').click();await p.keyboard.press('Control+a');await p.keyboard.type('80');await p.keyboard.press('Control+z');assert.notEqual(await at('width').inputValue(),'80');assert.equal(await at('offset').inputValue(),'2650','the door is not moved back');
    await p.keyboard.press('Escape');assert.equal(await at('width').inputValue(),'900');
    // A choice from a list is made at once, and undone from there as well.
    await at('hinge').selectOption('max');await saved();assert.equal(byId((await plan()).openings,'door-1').hinge,'max');await at('hinge').focus();await p.keyboard.press('Control+z');await saved();assert.equal(await at('hinge').inputValue(),'min');
    // What is typed goes first when something else begins. What cannot be goes back, and the reason stays to be read.
    await at('offset').fill('2600');await filesMenu(p,'backup');await saved();assert.equal(await offset(),2600);await at('close').click();
    await at('offset').fill('99999');await click(1500,2800);assert.match(await at('error').textContent(),/^Door 2 stays as it was\. Another wall meets this one on the way\./);assert.equal(await at('element').inputValue(),'bedroom-1');assert.equal(await offset(),2600);
    await click(1500,2700);assert.equal(await at('error').textContent(),'','until the next click');
    const sofa=async()=>byId((await plan()).items,'item-8').footprint,original=await sofa();
    await select('partition');await at('delta').fill('9999');await drag([9280,6950],[9280,6900]);await saved();assert.equal(await moved(),3850);
    assert.notDeepEqual(await sofa(),original);await p.keyboard.press('Control+z');await saved();assert.deepEqual(await sofa(),original);

    // Arrow keys in one go are one step. After a pause they are the next one.
    await select('door-1');await at('drawing').focus();for(let i=0;i<4;i++)await p.keyboard.press('ArrowLeft');await saved();assert.equal(await offset(),2560);
    await p.waitForTimeout(1200);await p.keyboard.press('Shift+ArrowLeft');await saved();assert.equal(await offset(),2460);
    await p.keyboard.press('Control+z');await saved();assert.equal(await offset(),2560);await p.keyboard.press('Control+z');await saved();assert.equal(await offset(),2600);
    // Back where it began there is nothing to undo.
    await p.keyboard.press('ArrowLeft');await p.keyboard.press('ArrowRight');await saved();assert.match(await hint(),/is back where it was$/);await p.keyboard.press('Control+z');await saved();assert.equal(await offset(),2650);
    // Undo by key from the button that was just pressed, and in 3D.
    await at('in').focus();await p.keyboard.press('Control+z');await saved();assert.equal(await offset(),2700);
    await select('item-8');await at('model').click();await p.locator('#scene canvas').waitFor();const angle=async()=>byId((await plan()).items,'item-8').rotation??0,was=await angle();await p.locator('[data-rotate]').click();await saved();assert.equal(await angle(),(was+90)%360);await p.keyboard.press('Control+z');await saved();assert.equal(await angle(),was);
    assert.ok(await p.locator('#scene canvas').isVisible());assert.equal(await at('element').inputValue(),'item-8');
    await p.locator('[data-remove]').click();await saved();assert.equal(await hint(),'Sofa deleted · Undo brings it back');assert.equal(byId((await plan()).items,'item-8'),undefined);
    await p.keyboard.press('Control+z');await saved();assert.ok(byId((await plan()).items,'item-8'));
  }catch(e){console.error('saving at once',await hint().catch(()=>''),'|',await at('error').textContent().catch(()=>''));await app.shot('failed').catch(()=>{});throw e;}finally{await context.close();}
}

/** Walls stay when Escape ends the row, and each has its own step. */
async function walls(browser,url,errors){
  const app=await visit(browser,url,{viewport:{width:1280,height:800}},errors),{context,p,at,saved,hint,click,plan}=app,count=async()=>(await plan()).walls.length;
  try{
    for(let i=0;i<3;i++)await at('out').click();
    await at('Wall').click();assert.equal(await at('panel-title').textContent(),'Wall');await at('next-thickness').fill('150');
    await click(12500,0);await click(15000,0);await saved();const [first]=(await plan()).walls.slice(-1);assert.equal(first.thickness,150);const had=await count()-1;
    await click(15000,3000);await click(12500,3000);await saved();assert.equal(await count(),had+3);
    // The keys take back the last wall and drawing goes on from the corner before, by Undo as by Backspace.
    await p.keyboard.press('Control+z');await saved();assert.equal(await count(),had+2);assert.match(await hint(),/Click the next corner$/);await app.shot('walls');
    await p.keyboard.press('Backspace');await saved();assert.equal(await count(),had+1);await click(15000,2500);await saved();
    const last=(await plan()).walls.at(-1);assert.deepEqual(first.end,{x:15000,y:-100},'the first wall lines up with the north wall');assert.deepEqual([last.start,last.end],[first.end,{x:15000,y:2500}]);
    await p.keyboard.press('Escape');assert.match(await hint(),/^The walls stay/);assert.equal(await at('Wall').getAttribute('aria-pressed'),'true');assert.equal(await count(),had+2);
    await p.reload();await opened(p);assert.equal(await count(),had+2);assert.equal(await at('element').locator(`option[value="${last.id}"]`).count(),1);
  }catch(e){console.error('saving walls',await hint().catch(()=>''),'|',await at('error').textContent().catch(()=>''));throw e;}finally{await context.close();}
}

/** A second room beside the home, its door, and furniture against its walls. */
async function rooms(browser,url,errors){
  const app=await visit(browser,url,{viewport:{width:1280,height:800}},errors),{context,p,at,saved,hint,select,focus,click,drag,go,plan,floor,shot}=app;
  const ghost=()=>p.locator('#guide .coming').count(),box=async()=>{const {footprint:[x,y,w,h],rotation=0}=(await plan()).items.at(-1);return rotation%180?{left:x+(w-h)/2,right:x+(w+h)/2,top:y+(h-w)/2,bottom:y+(h+w)/2}:{left:x,right:x+w,top:y,bottom:y+h};};
  try{
    const before=await (async()=>{await select('partition');await p.locator('#lock').click();await saved();await p.keyboard.press('Control+z');await saved();return plan();})();
    await at('out').click();await at('out').click();await at('Room').click();
    // Dragging shows the size inside, and letting go makes walls and name in one step. The wall of the home is shared.
    let said='';await drag([-60,7760],[4000,11000],async()=>{said=await hint();assert.match(await p.locator('#guide').textContent(),/mm/);await shot('room');});await saved();
    const size=await floor(2000,9500);assert.ok(said.includes(`${size.right-size.left} × ${size.bottom-size.top} mm inside`),`${said}: ${JSON.stringify(size)}`);
    const made=await plan(),room=made.rooms.at(-1);assert.equal(made.rooms.length,before.rooms.length+1);assert.equal(await at('element').inputValue(),room.id);assert.equal(await focus(),'roomName');
    assert.equal(made.walls.length,before.walls.length+3,'three new walls and one that was there');
    const outer=byId(made.walls,'west').thickness,beside=made.walls.find(one=>!byId(before.walls,one.id)&&one.start.x===one.end.x&&one.start.x===byId(before.walls,'west').start.x);assert.equal(beside?.thickness,outer,'an outer wall goes on without a step');
    assert.deepEqual(made.rooms.slice(0,-1),before.rooms);assert.deepEqual(made.openings,before.openings);assert.deepEqual(made.items,before.items);
    await p.keyboard.type('Workshop');await p.keyboard.press('Enter');await saved();assert.equal((await plan()).rooms.at(-1).name,'Workshop');await shot('room-made');
    await p.keyboard.press('Control+z');await p.keyboard.press('Control+z');await saved();assert.deepEqual({...await plan(),revision:0},{...before,revision:0},'one step takes the walls and the name');
    await p.keyboard.press('Control+y');await saved();
    // A drag inside a room divides it. What cannot be says why, and a click asks for a drag, or selects what is there.
    await at('Room').click();const {left,right,top,bottom}=size;await drag([left+20,top+20],[(left+right)/2,bottom-20]);await saved();assert.equal((await plan()).walls.length,made.walls.length+1);assert.equal((await plan()).rooms.length,made.rooms.length+1);
    await p.keyboard.press('Escape');await p.keyboard.press('Control+z');await saved();const now=JSON.stringify(await plan());
    await at('Room').click();await drag([6000,9000],[6150,9150]);assert.match(await at('error').textContent(),/^The room is too small/);
    await click(9000,10500);assert.match(await at('error').textContent(),/^Drag from one corner/);
    await drag([3000,1000],[5000,2000]);assert.match(await at('error').textContent(),/runs through it/);assert.equal(JSON.stringify(await plan()),now);
    await click(1500,2800);assert.equal(await at('element').inputValue(),'bedroom-1');
    // A space without a name offers a field for one.
    await select('bath');await p.locator('[data-remove]').click();await saved();await click(9600,2300);assert.equal(await at('roomName').inputValue(),'');await at('roomName').fill('Spa');await click(1500,2800);await saved();assert.equal((await plan()).rooms.at(-1).name,'Spa');

    // The panel follows the tool, and what it says goes for the next one. The tool stays.
    await at('Door').click();assert.equal(await at('panel-title').textContent(),'Door');await at('next-width').fill('800');await at('next-hinge').selectOption('max');
    const doors=async()=>(await plan()).openings.filter(({kind})=>kind==='door').length,had=await doors();
    await click(right+50,9000);await saved();await click(left-100,9000);await saved();assert.equal(await doors(),had+2);assert.deepEqual((await plan()).openings.slice(-2).map(({width,hinge})=>[width,hinge]),[[800,'max'],[800,'max']]);
    await shot('door');await p.keyboard.press('Escape');assert.equal(await at('Select').getAttribute('aria-pressed'),'true');
    // A click inside the swing of a door selects it.
    const swing=await p.locator(`[data-id="${(await plan()).openings.at(-1).id}"] .arc`).first().evaluate(arc=>{const {x,y,width,height}=arc.getBBox();return [x+width/2,y+height/2];});
    await select('');await click(...swing);assert.equal(await at('element').inputValue(),(await plan()).openings.at(-1).id);

    // The outline of a piece follows the mouse before the click, and it lands there: flush with the wall it nearly touches.
    await at('Furnish').click();await p.locator('#catalog button[data-kind=wardrobe]').first().click();assert.equal(await ghost(),0);
    const middle=(left+right)/2;await go(middle,top+330);assert.equal(await ghost(),1);await shot('ghost');await click(middle,top+330);await saved();
    let piece=await box();assert.equal(piece.top,top);assert.equal(await at('warnings').innerText(),'');assert.equal(await ghost(),0,'the same piece is not placed again');
    // Its copy finds free floor in the same room.
    await p.keyboard.press('Control+d');await saved();const copy=await box();assert.ok(copy.left>=left&&copy.right<=right&&copy.top>=top&&copy.bottom<=bottom,JSON.stringify(copy));
    assert.ok(copy.left>=piece.right||copy.right<=piece.left||copy.top>=piece.bottom||copy.bottom<=piece.top);assert.equal(await at('warnings').innerText(),'');
    await p.keyboard.press('Delete');await saved();
    // A drag into the corner ends flush with both walls, and Alt puts it anywhere.
    const wide=piece.right-piece.left,deep=piece.bottom-piece.top,centre=[middle,top+deep/2];
    await drag(centre,[left+wide/2+30,bottom-deep/2-30]);await saved();piece=await box();assert.deepEqual([piece.left,piece.bottom],[left,bottom]);await shot('flush');
    await p.keyboard.down('Alt');await drag([left+wide/2,bottom-deep/2],[left+wide/2+33,bottom-deep/2-27]);await p.keyboard.up('Alt');await saved();piece=await box();assert.ok(piece.left>left&&piece.left<left+60&&piece.bottom<bottom,JSON.stringify(piece));
    // At the threshold it does not flicker: a hand that trembles there moves it at most once.
    await go((piece.left+piece.right)/2,(piece.top+piece.bottom)/2,1);await p.mouse.down();const positions=[],id=(await plan()).items.at(-1).id;
    for(let i=0;i<24;i++){await go((piece.left+piece.right)/2+20+(i%2?6:-6),(piece.top+piece.bottom)/2-300,1);const now=await p.locator(`#drawing [data-id="${id}"]`).getAttribute('transform');if(now!==positions.at(-1))positions.push(now);}
    await p.keyboard.press('Escape');await p.mouse.up();assert.ok(positions.length<=3,`it jumped ${positions.length-1} times from a gap of ${piece.left-left} mm: ${[...new Set(positions)].join(', ')}`);
    // In 3D the outline follows as well, and the click puts the piece on that floor.
    const many=(await plan()).items.length;await at('model').click();const canvas=p.locator('#scene canvas');await canvas.waitFor();await p.locator('#catalog button[data-kind=plant]').first().click();
    const view=await canvas.boundingBox();for(const [x,y] of [[.45,.45],[.5,.5]])await p.mouse.move(view.x+view.width*x,view.y+view.height*y);await p.waitForTimeout(500);await shot('ghost-3d');
    await p.mouse.click(view.x+view.width*.5,view.y+view.height*.5);await saved();assert.equal((await plan()).items.length,many+1);assert.ok(await canvas.isVisible());
  }catch(e){console.error('saving rooms',await hint().catch(()=>''),'|',await at('error').textContent().catch(()=>''));await shot('failed').catch(()=>{});throw e;}finally{await context.close();}
}

/** The same with a finger on a phone. */
async function phone(browser,url,errors){
  const app=await visit(browser,url,{viewport:{width:390,height:844},hasTouch:true,isMobile:true,reducedMotion:'reduce'},errors),{context,p,at,point,saved,focus,plan,shot}=app;
  const cdp=await context.newCDPSession(p),finger=(type,...points)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:points.map(([x,y],id)=>({x,y,id}))});
  const draw=async(a,b,end=()=>finger('touchEnd'))=>{const [x,y]=await point(...a),[u,v]=await point(...b);await finger('touchStart',[x,y]);for(let i=1;i<=6;i++)await finger('touchMove',[x+(u-x)*i/6,y+(v-y)*i/6]);await end([x,y],[u,v]);await p.waitForTimeout(500);};
  try{
    await at('out').tap();await at('Room').tap();const had=await p.locator('#floors polygon').count(),count=()=>p.locator('#floors polygon').count();
    // A second finger takes the room back and moves the plan instead.
    await draw([0,7760],[4000,11000],async(a,b)=>{await finger('touchStart',a,b);await finger('touchEnd');});assert.equal(await count(),had);assert.ok(await at('undo').isDisabled());
    await draw([-60,7760],[4000,11000]);await saved();assert.equal(await count(),had+1);assert.notEqual(await focus(),'roomName','the keyboard stays away');assert.equal(await at('sheet').getAttribute('aria-expanded'),'true');assert.ok(await at('roomName').isVisible());await shot('room-made');
    await at('roomName').fill('Workshop');await p.keyboard.press('Enter');await saved();assert.equal((await plan()).rooms.at(-1).name,'Workshop');await sheet(p,false);
    await at('undo').tap();await at('undo').tap();await saved();assert.equal(await count(),had);
    // Wall, wall, and the button for Undo between them.
    await at('Wall').tap();for(const [x,y] of [[1000,9000],[3000,9000],[3000,10500]])await p.touchscreen.tap(...await point(x,y));await saved();const drawn=(await plan()).walls.length;await shot('walls');
    await at('undo').tap();await saved();assert.equal((await plan()).walls.length,drawn-1);assert.match(await at('change').textContent(),/^Undone/);
    await p.touchscreen.tap(...await point(3000,10000));await saved();assert.equal((await plan()).walls.length,drawn);
    assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  }catch(e){console.error('saving on a phone',await at('change').textContent().catch(()=>''),'|',await at('error').textContent().catch(()=>''));await shot('failed').catch(()=>{});throw e;}finally{await context.close();}
}

module.exports=async function saving(browser,url,only=''){
  const errors=[];
  // Each has a window of its own, so two can run at a time.
  await Promise.all([[atOnce,walls],[phone,rooms]].map(async parts=>{for(const part of parts)if(part.name.includes(only))await part(browser,url,errors);}));
  assert.deepEqual(errors,[]);console.log('saving passed',browser.version());
};
