// Selecting and editing in the 3D view with real mouse and keyboard input. Each action has to save the same plan as in Plan.
const assert=require('node:assert/strict'),{mkdirSync,writeFileSync}=require('node:fs'),{join}=require('node:path');
const {opened,planMenu}=require('./visitor.cjs'),{difference,same}=require('./pictures.cjs');
const {viewOf}=require('./view3d.cjs'),{willowPlan}=require('../fixtures/willow.ts'),{banyanPlan}=require('../fixtures/banyan.ts');
const {furnitureBounds}=require('../packages/plan/furniture.ts');
const KEPT=join(__dirname,'../test-results');

/** Counts what the page draws and what it holds on the graphics card. */
function count(){
  const P=WebGL2RenderingContext.prototype;window.draws=0;window.pictures=0;window.live={};
  for(const kind of ['Buffer','Texture','Program','VertexArray']){
    const make=P[`create${kind}`],drop=P[`delete${kind}`];window.live[kind]=0;
    P[`create${kind}`]=function(...args){window.live[kind]++;return make.apply(this,args);};
    P[`delete${kind}`]=function(thing){if(thing)window.live[kind]--;return drop.call(this,thing);};
  }
  let gl;const draw=P.drawElements;P.drawElements=function(...args){window.draws++;gl=this;return draw.apply(this,args);};
  // Software takes a second or more for a picture, and the page would run up to half a minute ahead of it. Reading a point makes each frame wait for its picture.
  const ask=window.requestAnimationFrame.bind(window),point=new Uint8Array(4);
  let asked=0;window.requestAnimationFrame=work=>ask(time=>{asked++;const before=window.draws;work(time);if(window.draws>before)window.pictures++;gl?.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,point);});
  /** Resolves when nothing was drawn for a time in which the browser could show pictures. While the page still asks for frames it gets five such times, because its patterns are drawn before their picture. Someone who pushes against a wall asks for ever. */
  window.rest=async wait=>{
    for(let last=-1,frames=-1,calm=0;last!==window.draws||frames!==asked&&calm<5;){
      calm=last===window.draws?calm+1:0;last=window.draws;frames=asked;await new Promise(done=>setTimeout(done,wait));
      for(let i=0;i<2;i++)await new Promise(done=>ask(done));
    }
  };
}

/** Both pictures are the same. If not, they are kept in test-results, from where GitHub offers them for download. */
function alike(one,other,message='the same picture'){
  if(same(one,other))return;
  const name=`${message.replace(/\W+/g,'-')}-${process.pid}`;mkdirSync(KEPT,{recursive:true});
  writeFileSync(join(KEPT,`${name}-1.png`),one);writeFileSync(join(KEPT,`${name}-2.png`),other);
  const {count,most}=difference(one,other);
  assert.fail(`${message}: ${count} pixels differ by up to ${most}. Compare ${name}-1.png and ${name}-2.png in test-results`);
}

/** A plan without its revision and the random part of new IDs. */
const settled=({revision:_,...plan})=>JSON.parse(JSON.stringify(plan).replace(/item-[0-9a-f]{8}/g,'item-new'));

/** The app in a project of its own. */
async function open(browser,url,home,options,errors){
  const context=await browser.newContext(options),p=await context.newPage(),at=id=>p.locator(`#${id}`);
  p.setDefaultTimeout(30000);p.on('pageerror',e=>errors.push(e.message));
  p.on('console',m=>{if(m.text().includes('INVALID_')||m.text().includes('THREE')&&!m.text().includes('Context'))errors.push(m.text());});
  await p.addInitScript(count);
  const saved=()=>p.getByText(/^(Saved locally|Example home)$/).waitFor();
  /** The control does what a click would, without waiting for a frame that software takes long to draw. */
  const push=id=>at(id).evaluate(button=>button.click());
  await p.goto(url);await opened(p);await saved();
  /** The plan as it was saved, with the IDs it has there. */
  const exact=async()=>{
    await saved();
    return p.evaluate(()=>new Promise((done,fail)=>{
      const request=indexedDB.open('plan-studio-local',1);request.onerror=()=>fail(request.error);
      request.onsuccess=()=>{
        const got=request.result.transaction('projects').objectStore('projects').get('workspace');
        got.onsuccess=()=>{request.result.close();const {branches,active}=got.result.project??got.result,{steps,cursor}=branches[active];done(steps[cursor]);};
      };
    }));
  };
  return {context,p,at,saved,push,click:id=>at(id).click(),select:id=>at('element').selectOption(id),press:async(...keys)=>{for(const key of keys)await p.keyboard.press(key);},
    drag:async([x,y],[u,v])=>{await p.mouse.move(x,y);await p.mouse.down();await p.mouse.move((x+u)/2,(y+v)/2,{steps:2});await p.mouse.move(u,v,{steps:2});},
    start:async()=>{if(home!=='banyan')return;await planMenu(p,'new');await p.locator('#starts input[value=banyan]').check();await at('confirm').click();await saved();},
    exact,
    /** The plan as it was saved, with short names for new things. */
    plan:async()=>settled(await exact())};
}

/** Selecting, dragging and the keys run at every size. The rest is shared out, because software takes a tenth of a second or more for each frame. */
const CHAPTERS={
  willow:{1280:['interruptions','camera'],1440:['actions','placing','recovery']},
  banyan:{1280:['placing','camera'],1440:['actions','recovery']},
};
module.exports=async function scene(browser,url,width,height,home,only=CHAPTERS[home][width]){
  const errors=[],chapters=new Set(only),viewport={width,height};
  // One project is edited in 3D and the other in Plan, step by step the same.
  const [three,flat]=await Promise.all([{viewport,reducedMotion:'reduce'},{viewport}].map(options=>open(browser,url,home,options,errors)));
  const {p,at,click,push,press,drag,saved,select,plan}=three;
  const canvas=p.locator('#scene canvas'),hint=()=>at('hint').innerText();
  const chosen=()=>at('element').inputValue(),cursor=()=>canvas.evaluate(node=>node.style.cursor),opened=async()=>await at('saved').textContent()==='Editing…';
  /** The view stopped turning and nothing draws any more. */
  const still=()=>p.evaluate(()=>window.rest(150));
  const source={willow:willowPlan,banyan:banyanPlan}[home];
  let turned=0,box;
  /** Plan stays on screen until 3D is ready, which takes a moment on a slow machine. A click before that would land in Plan. */
  const to3dView=async()=>{await click('model');await canvas.waitFor();};
  const show3d=async()=>{await to3dView();await still();box=await canvas.boundingBox();};
  const to3d=(x,y,high=0)=>viewOf(source,box,turned)(x,y,high);
  const toPlan=(x,y)=>flat.at('drawing').evaluate((svg,[px,py])=>{const q=new DOMPoint(px,py).matrixTransform(svg.getScreenCTM());return [q.x,q.y];},[x,y]);
  const fit=async()=>{await click('fit');turned=0;await still();};
  const turn=async part=>{
    const dx=Math.round(box.height*part),x=dx>0?box.x+8:box.x+box.width-8,y=box.y+8;
    await p.mouse.move(x,y);await p.mouse.down();await p.mouse.move(x+dx,y,{steps:6});await p.mouse.up();turned+=dx;await still();
  };
  const item=id=>source.items.find(other=>other.id===id),middle=id=>{const [x,y,w,h]=furnitureBounds(item(id));return [x+w/2,y+h/2];};
  // The seat of the sofa, and a move over free floor, over other furniture and back into the room.
  const sofa=home==='willow'?'item-8':source.items.find(({kind})=>kind==='sofa').id,[sx,sy]=middle(sofa),SEAT=420;
  /** What an action saves, and one undo that takes it back. */
  const outcome=async(app,run)=>{await run(app);const now=await app.plan();await app.push('undo');assert.deepEqual(await app.plan(),untouched,'one undo takes it back');return now;};
  const untouched=settled(source);
  const both=async(name,in3d,inPlan=in3d)=>{
    const [seen,drawn]=await Promise.all([outcome(three,in3d),outcome(flat,inPlan)]);
    assert.deepEqual(seen,drawn,name);assert.notDeepEqual(seen,untouched,name);return seen;
  };
  /** The arrow key that shows a plan direction in Plan, for a key that points to it on screen. */
  const planKey=key=>{
    const aim={ArrowRight:[1,0],ArrowLeft:[-1,0],ArrowUp:[0,-1],ArrowDown:[0,1]},[x,y]=to3d(sx,sy),[kx,ky]=aim[key];
    return Object.entries(aim).map(([name,[dx,dy]])=>{const [u,v]=to3d(sx+dx*100,sy+dy*100);return [name,((u-x)*kx+(v-y)*ky)/Math.hypot(u-x,v-y)];}).sort((a,b)=>b[1]-a[1])[0][0];
  };
  try{
    await flat.start();
    // The view stands on Willow first, so the apartment is only complete if it is framed anew.
    if(home==='banyan'){await show3d();await three.start();}
    await show3d();

    // A click selects what is under the pointer, and Properties shows it.
    await p.mouse.click(...to3d(sx,sy,SEAT));assert.equal(await chosen(),sofa);assert.ok(await at('itemWidth').isVisible());
    assert.match(await hint(),/^Drag the selected furniture to move it/);assert.equal(await at('error').innerText(),'');
    await p.mouse.move(...to3d(sx,sy,SEAT));await p.mouse.move(...to3d(sx+40,sy,SEAT));await still();assert.equal(await cursor(),'move');
    await click('plan');assert.equal(await p.locator('#drawing .selected').first().getAttribute('data-id'),sofa,'both views share the selection');await to3dView();
    await p.mouse.click(box.x+6,box.y+box.height-6);assert.equal(await chosen(),'','a click beside the home clears the selection');
    await p.mouse.click(...to3d(sx,sy,SEAT));await press('Escape');assert.equal(await chosen(),'','Escape clears the selection');
    if(home==='willow'){
      for(const [id,x,y,high] of [['partition',3850,1500,2700],['north-2',5900,0,1600],['hall',6000,3900,0],['south',2000,7700,500]]){
        const [u,v]=to3d(x,y,high);await p.mouse.move(u,v);await still();
        await p.mouse.click(u,v);assert.equal(await chosen(),id,`${id} answers a click`);
      }
      // Above the lowered south wall there is nothing to hit any more.
      await p.mouse.click(...to3d(7600,7700,2400));assert.notEqual(await chosen(),'south');
      // Walls keep their numbers in 3D but are not dragged there.
      await select('partition');await drag(to3d(3850,1500,2700),to3d(4350,1500,2700));await p.mouse.up();
      assert.ok(!await opened(),'dragging a wall turns the view');await still();await fit();
      await both('a wall by its number',async app=>{await app.select('partition');await app.at('delta').fill('100');await app.press('Enter');});
    }

    // Dragging furniture that is not selected turns the view.
    await select('');await drag(to3d(sx,sy,SEAT),[to3d(sx,sy,SEAT)[0]+40,to3d(sx,sy,SEAT)[1]]);await p.mouse.up();
    assert.equal(await chosen(),'');assert.ok(!await opened());await still();await fit();

    // The same actions in both views, first as framed and then from other sides.
    const moves=home==='willow'?[[-1000,-300],[-2600,-800]]:[[-600,300]];
    for(const part of home==='willow'?[0,.31,-.55]:[0,.31]){
      // One turn runs on after the mouse lets go, as it does without the setting for less motion. Software takes long for each frame of that.
      if(home==='willow'&&part===.31)await p.emulateMedia({reducedMotion:'no-preference'});
      if(part)await turn(part);
      await p.emulateMedia({reducedMotion:'reduce'});
      const here=`after turning by ${part}`;
      for(const [dx,dy] of part?moves.slice(-1):moves)await both(`the drag ${here}`,async()=>{
        await p.mouse.click(...to3d(sx,sy,SEAT));assert.equal(await chosen(),sofa,here);
        await drag(to3d(sx,sy,SEAT),to3d(sx+dx,sy+dy,SEAT));assert.ok(await opened());await p.mouse.up();assert.ok(!await opened());
      },async()=>{await flat.select(sofa);await flat.drag(await toPlan(sx,sy),await toPlan(sx+dx,sy+dy));await flat.p.mouse.up();});
      const keys=['ArrowRight','Shift+ArrowUp','ArrowUp'],turnedKeys=keys.map(key=>key.replace(/Arrow\w+/,planKey));
      for(const [name,orbit,plan] of [...keys.map((key,i)=>[key,[key],[turnedKeys[i]]]),['rotation',['r'],['r']]]){
        await both(`${name} ${here}`,async()=>{await p.mouse.click(...to3d(sx,sy,SEAT));await press(...orbit);},
          async()=>{await flat.select(sofa);await flat.at('drawing').focus();await flat.press(...plan);});
      }
      // The real keys above may be separated by seconds of software rendering.
      // Test one rapid, undoable burst in a single browser task in each view.
      const burst=(page,sequence)=>page.evaluate(values=>{
        for(const value of values){
          const key=value.replace('Shift+',''),shiftKey=value.startsWith('Shift+');
          for(const type of ['keydown','keyup'])document.activeElement.dispatchEvent(new KeyboardEvent(type,{key,code:key,shiftKey,bubbles:true,cancelable:true}));
        }
      },sequence);
      await both(`rapid arrows ${here}`,async()=>{await p.mouse.click(...to3d(sx,sy,SEAT));await burst(p,keys);},
        async()=>{await flat.select(sofa);await flat.at('drawing').focus();await burst(flat.p,turnedKeys);});
    }
    await fit();

    if(chapters.has('actions')){
      const actions={
        Delete:app=>app.press('Delete'),
        Backspace:app=>app.press('Backspace'),
        'Control+d':async app=>{await app.press('Control+d');assert.notEqual(await app.at('element').inputValue(),sofa,'the copy is selected');},
        'the Duplicate button':app=>app.click('duplicate'),
      };
      const made={};
      for(const [name,act] of Object.entries(actions))made[name]=await both(name,async()=>{await p.mouse.click(...to3d(sx,sy,SEAT));await act(three);},
        async()=>{await flat.select(sofa);await flat.at('drawing').focus();await act(flat);});
      assert.equal(made.Delete.items.length,source.items.length-1);assert.deepEqual(made.Delete,made.Backspace);
      assert.equal(made['Control+d'].items.length,source.items.length+1);assert.deepEqual(made['Control+d'],made['the Duplicate button']);

    }
    if(chapters.has('placing')){
      // Placing stays in 3D. A drag still turns the view, and a click on a floor or a rug puts the object there.
      const [px,py]=home==='willow'?[7000,5000]:[1500,6300];
      const place=position=>async app=>{
        await app.click('Furnish');await app.p.locator('#catalog button[data-kind="plant"]').click();
        await app.p.mouse.click(...await position(px,py));await app.click('furniture-close');
      };
      const [seen,drawn]=await Promise.all([outcome(three,place(to3d)),outcome(flat,place(toPlan))]);
      assert.ok(await canvas.isVisible(),'placing keeps the 3D view');assert.equal(seen.items.length,source.items.length+1);
      // A pixel is a few millimetres of floor, so the two clicks agree to the pixel and not to the millimetre.
      const [a,b]=[seen,drawn].map(({items})=>items.at(-1));
      assert.ok(Math.hypot(a.footprint[0]-b.footprint[0],a.footprint[1]-b.footprint[1])<60,`${a.footprint} and ${b.footprint}`);
      assert.deepEqual({...seen,items:[...seen.items.slice(0,-1),{...a,footprint:b.footprint}]},drawn);
      if(home==='willow'){
        // A click on a wall hangs a mirror flat on it, and a drag takes it to the next one.
        await click('Furnish');await p.locator('#catalog button[data-kind="mirror"]').click();assert.match(await hint(),/^Click a wall for Mirror/);
        await p.mouse.click(...to3d(3350,0,1500));assert.equal(await at('error').innerText(),'');
        const fresh=await chosen(),where=async()=>(await plan()).items.at(-1),first=await where();
        assert.deepEqual([first.kind,first.rotation,first.footprint[1]],['mirror',0,0]);assert.equal(await chosen(),fresh);
        const x=first.footprint[0]+350;await drag(to3d(x,40,1500),to3d(40,2600,1500));await p.mouse.up();
        const next=await where();assert.equal(next.rotation,270);assert.equal(next.footprint[0]+330,0);
        await push('undo');await push('undo');await click('furniture-close');assert.deepEqual(await plan(),untouched);
      }
      // By keyboard both choose the same spot.
      await both('placing by keyboard',async app=>{await app.click('Furnish');await app.p.keyboard.type('plant');await app.press('Enter','ArrowRight','Enter');await app.click('furniture-close');});
      assert.ok(await canvas.isVisible());

    }
    /** Holds the sofa in the middle of a drag. */
    const lift=async(dx=-700,dy=-300)=>{if(await chosen()!==sofa)await select(sofa);await drag(to3d(sx,sy,SEAT),to3d(sx+dx,sy+dy,SEAT));assert.ok(await opened(),'a drag shows a preview');};
    if(chapters.has('interruptions')){
      // What ends a drag early keeps the plan as it was.
      await lift();await press('Escape');assert.ok(!await opened());await p.mouse.move(...to3d(sx+300,sy,SEAT));assert.ok(!await opened(),'nothing moves after Escape');await p.mouse.up();
      await lift();await canvas.evaluate(node=>node.releasePointerCapture(1));await p.mouse.move(...to3d(sx-100,sy,SEAT));assert.ok(!await opened(),'a lost pointer cancels');await p.mouse.up();
      await lift();
      const under=await at('warnings').innerText();
      await canvas.evaluate((node,[x,y])=>{for(const [type,dx] of [['pointerdown',0],['pointermove',90],['pointerup',90]])node.dispatchEvent(new PointerEvent(type,{pointerId:9,pointerType:'touch',button:type==='pointermove'?-1:0,buttons:1,clientX:x+dx,clientY:y,bubbles:true}));},[box.x+40,box.y+40]);
      assert.ok(await opened());assert.equal(await at('warnings').innerText(),under);await p.mouse.up();await still();
      await click('undo');await saved();await p.mouse.click(...to3d(sx,sy,SEAT));assert.equal(await chosen(),sofa,'a second pointer did not turn the view');
      // The right button does not open the browser's menu over a drag, which would end it.
      await lift();assert.ok(await canvas.evaluate(node=>!node.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true}))),'the menu stays closed');
      assert.ok(await opened());await p.mouse.up();await click('undo');await still();
      // A switch of view saves a held drag, and further movement does nothing.
      await lift();await p.evaluate(()=>document.querySelector('#plan').click());
      const left=await p.locator(`#drawing [data-id="${sofa}"]`).getAttribute('transform');await p.mouse.move(...to3d(sx,sy,SEAT));await p.mouse.up();
      assert.notDeepEqual(await plan(),untouched);assert.equal(await p.locator(`#drawing [data-id="${sofa}"]`).getAttribute('transform'),left);await click('undo');assert.deepEqual(await plan(),untouched);await to3dView();await still();
      // Releasing snap allows off-grid moves. The next click clears the selection.
      await select(sofa);await p.keyboard.down('Alt');await drag(to3d(sx,sy,SEAT),to3d(sx-333,sy-222,SEAT));await p.mouse.up();await p.keyboard.up('Alt');
      await p.mouse.click(box.x+6,box.y+box.height-6);assert.equal(await chosen(),'');
      const free=(await plan()).items.find(({id})=>id===sofa).footprint;assert.ok(free[0]%50||free[1]%50,`${free} is off the grid`);
      await click('undo');await saved();await select(sofa);
      // Locked furniture says so and stays.
      await click('lock');await saved();await drag(to3d(sx,sy,SEAT),[to3d(sx,sy,SEAT)[0]+30,to3d(sx,sy,SEAT)[1]]);await p.mouse.up();
      assert.match(await hint(),/locked/);assert.ok(!await opened());await still();await fit();
      await canvas.focus();await press('r');assert.match(await hint(),/locked/);await press('Delete');assert.match(await hint(),/locked/);assert.ok(!await opened());
      const locked=await plan();assert.deepEqual(locked.items.find(item=>item.id===sofa).footprint,item(sofa).footprint);
      await press('Control+d');assert.equal((await plan()).items.length,source.items.length+1,'a locked piece can be copied');assert.ok(await at('itemWidth').isEnabled(),'the copy is not locked');
      await click('undo');assert.deepEqual(await plan(),locked);await click('undo');assert.deepEqual(await plan(),untouched);

    }
    if(chapters.has('camera')){
      // The keyboard shows where it is, and with nothing to move the arrows move the camera.
      await select('');await canvas.focus();const calm=await p.evaluate(()=>window.draws);await press('ArrowLeft');
      assert.equal(await canvas.evaluate(node=>getComputedStyle(node).outlineStyle),'solid');await still();assert.ok(await p.evaluate(()=>window.draws)>calm);await fit();

      // Pan stays in 3D. A drag slides the floor along with the pointer, also from the selected sofa, and neither a click nor a drag changes the plan.
      await select(sofa);const before=await plan();await click('Pan');assert.ok(await canvas.isVisible(),'Pan keeps the 3D view');assert.match(await hint(),/^Drag to pan/);
      await drag(to3d(sx,sy,0),[to3d(sx,sy,0)[0]-70,to3d(sx,sy,0)[1]]);await p.mouse.up();await still();assert.ok(!await opened());
      // The middle of the home follows the pointer exactly, and what is further away a little less.
      const [px,py]=to3d(sx,sy,0);await p.mouse.click(px-65,py);assert.equal(await chosen(),'','a click with Pan selects nothing');
      await click('Select');assert.ok(await canvas.isVisible());await p.mouse.click(px-65,py);assert.equal(await chosen(),sofa,'the sofa moved with the pointer');
      assert.deepEqual(await plan(),before);
      await click('Pan');await click('plan');assert.match(await hint(),/^Drag to pan/,'Plan tells what Pan does');await click('Select');await to3dView();await still();
      await select('');await fit();

      // Another alternative with the same outline keeps the camera.
      await turn(.25);await planMenu(p,'copy');await at('name').fill('Same walls');await click('confirm');await saved();await show3d();
      await p.mouse.click(...to3d(sx,sy,SEAT));assert.equal(await chosen(),sofa,'the camera stayed for a copy');
      await at('project').selectOption(home==='willow'?'0':'1');await still();await p.mouse.click(...to3d(sx,sy,SEAT));assert.equal(await chosen(),sofa,'and for switching back');
      // Every side of the home is in the picture after Fit.
      await fit();
      for(let side=0;side<4;side++){
        for(const {start:{x,y}} of source.walls){const [u,v]=to3d(x,y);assert.ok(u>box.x&&v>box.y&&u<box.x+box.width&&v<box.y+box.height,`a corner is outside from side ${side}`);}
        await turn(.25);
    }
    await fit();

    }
    if(chapters.has('resources')){
      // Selecting and dragging through 20 switches leaves nothing behind, and nothing draws at rest.
      const live=()=>p.evaluate(()=>JSON.stringify(window.live)),cycle=async()=>{
        await p.mouse.click(...to3d(sx,sy,SEAT));await p.mouse.down();await p.mouse.move(...to3d(sx-500,sy-200,SEAT));assert.ok(await opened());await press('Escape');await p.mouse.up();
        await select(source.openings[0].id);await push('plan');await push('model');await canvas.waitFor();
      };
      // The outline under the pointer gets its buffers when it is first drawn, which a slow machine may skip in the first round.
      await cycle();await p.mouse.move(...to3d(sx,sy,SEAT));await still();await cycle();await still();const start=await live();
      for(let i=0;i<20;i++)await cycle();
      await still();assert.equal(await live(),start);
      const rest=await p.evaluate(()=>window.draws);await p.waitForTimeout(500);assert.equal(await p.evaluate(()=>window.draws),rest,'nothing draws at rest');
    }
    if(chapters.has('recovery')){
      // Neither the hover cue nor the focus ring belongs in the comparison.
      const bare=async()=>{await canvas.evaluate(node=>node.blur());await p.mouse.move(box.x+4,box.y+4);await still();};
      // Losing the context saves the move in Plan. Undo restores the selected piece.
      await select(sofa);await bare();const marked=await canvas.screenshot();
      await lift();const loss=await canvas.evaluateHandle(node=>node.getContext('webgl2').getExtension('WEBGL_lose_context'));
      await loss.evaluate(ext=>ext.loseContext());await p.locator('[data-scene-state="lost"]').waitFor({state:'attached'});await p.mouse.up();
      assert.ok(await at('drawing').isVisible());assert.notDeepEqual(await plan(),untouched);await click('undo');assert.deepEqual(await plan(),untouched);assert.equal(await chosen(),sofa);
      await loss.evaluate(ext=>ext.restoreContext());await p.locator('[data-scene-state="ready"]').waitFor({state:'attached'});
      await to3dView();await bare();alike(marked,await canvas.screenshot(),'the picture came back with its selection');
      await p.mouse.click(...to3d(sx,sy,SEAT));assert.equal(await chosen(),sofa);
    }
    assert.deepEqual(errors,[]);console.log(width,home,...chapters,'in 3D passed',browser.version());
  }catch(error){console.error(width,home,errors,await at('error').textContent().catch(()=>''),await hint().catch(()=>''));throw error;}
  finally{await Promise.all([three,flat].map(({context})=>context.close()));}
};
module.exports.open=open;
module.exports.alike=alike;
