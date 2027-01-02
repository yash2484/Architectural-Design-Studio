// Two plans next to each other: what the list and the marks say, one camera for both, and a way back to exactly what was open.
const assert=require('node:assert/strict');
const {open,alike}=require('./scene.cjs'),{filesMenu,planMenu}=require('./visitor.cjs'),{difference}=require('./pictures.cjs');
const {project,changed}=require('./versions.ts'),{willowPlan}=require('../fixtures/willow.ts');
const {compare}=require('../packages/compare/index.ts'),{areaRows,lineOf}=require('../studio/compare/words.ts');

/** The studio with these plans in the project, the last one open. */
async function studio(browser,url,names,options,errors){
  const it=await open(browser,url,'willow',options,errors),{p,at}=it;
  const own=p.locator('#compare'),list=own.locator('.list'),rows=own.locator('.list button'),pick=i=>own.locator('select').nth(i);
  const fill=async(...plans)=>{
    await filesMenu(p,'backup');await at('upload').setInputFiles({name:'plans.json',mimeType:'application/json',buffer:Buffer.from(project(...plans))});
    await at('dialog').waitFor({state:'hidden'});await p.getByText('Saved locally',{exact:true}).waitFor();
  };
  if(names.length)await fill(...names);
  const begin=async()=>{await at('compare-with').click();await own.waitFor();},names2=()=>own.locator('select').evaluateAll(all=>all.map(one=>one.selectedOptions[0].text));
  const choose=async(a,b)=>{
    // A plan that is in the other pane cannot be chosen, so the order matters.
    const now=await names2();
    if(now[1]===a&&now[0]!==b){await pick(1).selectOption({label:b});await pick(0).selectOption({label:a});return;}
    if(now[1]===a){const spare=await pick(1).evaluate(select=>[...select.options].find(one=>!one.disabled&&!one.selected)?.text);assert.ok(spare);await pick(1).selectOption({label:spare});}
    await pick(0).selectOption({label:a});await pick(1).selectOption({label:b});
  };
  return {...it,own,list,rows,pick,fill,begin,shown:names2,choose};
}
/** Everything in the editor that compare has to leave alone. Playwright hides the text cursor for a picture and leaves an empty `style` on fields. */
const state=p=>p.evaluate(()=>({
  view:document.querySelector('#drawing').getAttribute('viewBox'),selected:document.querySelector('#element').value,plan:document.querySelector('#project').value,markup:['floors','lines'].map(id=>document.getElementById(id).innerHTML),
  fields:document.querySelector('#fields').innerHTML.replaceAll(' style=""',''),undo:document.querySelector('#undo').disabled,redo:document.querySelector('#redo').disabled,pressed:[...document.querySelectorAll('header .modes [aria-pressed=true]')].map(one=>one.id),scene:document.querySelector('#scene').hidden,
}));
/** Says only which part differs, because a drawing is long. */
const untouched=async(p,before)=>{const now=await state(p);for(const key of Object.keys(before))assert.ok(JSON.stringify(now[key])===JSON.stringify(before[key]),`compare left ${key} alone${String(now[key]).length<200?`: ${now[key]}, not ${before[key]}`:''}`);};
/** The pictures of both panes as their window onto the plan. */
const cameras=own=>own.locator('svg.twin').evaluateAll(all=>all.map(svg=>{const [x,y,w,h]=svg.getAttribute('viewBox').split(' ').map(Number);return {x,y,w,h,width:svg.clientWidth,height:svg.clientHeight,grow:svg.style.getPropertyValue('--grow'),far:svg.classList.contains('far')};}));
const together=([a,b],message)=>{for(const key of ['w','h','width','height','grow','far'])assert.equal(a[key],b[key],`${message}: ${key}`);};
const said=all=>all.changes.map(change=>lineOf(all,change));

exports.plan=async(browser,url)=>{
  for(const [width,height] of [[1280,800],[1440,900]])await inPlan(browser,url,width,height);
  await around(browser,url);await narrow(browser,url);
};
async function inPlan(browser,url,width,height){
  const errors=[],it=await studio(browser,url,['Banyan','Willow','Bedroom wing','Willow, changed'],{viewport:{width,height}},errors),{p,at,own,list,rows,pick,begin,shown,choose,exact,context}=it;
  try{
    // A camera and a selection that nobody would get by chance.
    await at('element').selectOption('hall-top');await at('in').click();await at('drawing').hover();await p.mouse.wheel(0,-300);
    const before=await state(p),kept=await exact();
    await begin();
    assert.deepEqual(await shown(),['Willow','Willow, changed'],'the plan that it was made from is beside it');
    const truth=compare(willowPlan,changed);assert.ok(truth.same&&truth.changes.length>=6);
    assert.deepEqual(await rows.evaluateAll(all=>all.map(({children:[number,words]})=>[number,words.firstChild,words.children[0]].flatMap(one=>one?.textContent??[]).join(' '))),said(truth).map(({text,note},i)=>`${i+1} ${text}${note?` ${note}`:''}`));
    // The table has the areas of the engine.
    const cells=await own.locator('tbody tr').evaluateAll(all=>all.map(row=>[...row.children].map(cell=>cell.firstChild.textContent)));
    const square=mm2=>mm2===undefined?'None':`${(mm2/1e6).toFixed(2)} m²`;
    assert.deepEqual(cells,[...areaRows(truth).map(({name,a,b})=>[name,square(a),square(b)]),['All rooms',square(truth.a.view.netAreaMm2),square(truth.b.view.netAreaMm2)]]);
    // Each difference is the one between the two numbers beside it.
    for(const [one,two,by] of await own.locator('tbody tr').evaluateAll(all=>all.map(({children:[,a,b]})=>[a.firstChild.textContent,b.firstChild.textContent,b.children[0]?.textContent??'+0'].map(text=>Number.parseFloat(text.replace('−','-'))))))assert.equal(by.toFixed(2),(two-one).toFixed(2));
    // Every number is at its place in the plans, and only there.
    const numbers=()=>own.locator('svg.twin').evaluateAll(all=>all.map(svg=>[...new Set([...svg.querySelectorAll('.dot')].map(dot=>Number(dot.textContent)))].sort((a,b)=>a-b)));
    const whose=side=>truth.changes.flatMap((change,i)=>{const links=change.walls??change.openings??change.items??change.rooms;return (change.about==='room'?change.rooms:links).some(link=>link[side]!==undefined)?[i+1]:[];});
    assert.deepEqual(await numbers(),[whose('a'),whose('b')]);
    assert.deepEqual(await own.locator('svg.twin').evaluateAll(all=>all.map(svg=>getComputedStyle(svg.querySelector('.marks path.was:not(.room)')??svg).strokeDasharray)),['6px, 4px','6px, 4px']);
    // Names are drawn by the rules of the editor.
    const looks=await p.evaluate(()=>{
      const names=['font-size','font-weight','font-family','fill','stroke','stroke-width','paint-order','text-anchor'],of=(root,what)=>{const one=document.querySelector(`${root} ${what}`),style=getComputedStyle(one);return names.map(name=>style.getPropertyValue(name));};
      const rule=(root,what)=>{for(const sheet of document.styleSheets)for(const {selectorText,style} of sheet.cssRules)if(selectorText===`${root} ${what}`&&style.transform)return style.cssText;};
      return [['.label text:not(.size)','.label text.size'].map(what=>[of('#drawing',what),of('.twin',what)]),[[rule('#drawing','.label'),rule('.twin','.label')]]].flat();
    });
    for(const [editor,twin] of looks)assert.deepEqual(twin,editor,'the drawing looks as in the editor');

    // One camera, whichever pane is used and however.
    const start=await cameras(own),box=i=>own.locator('.view').nth(i).boundingBox();together(start,'at first');assert.equal(start[0].x,start[1].x);
    const a=await box(0),b=await box(1);assert.ok(Math.abs(a.width-b.width)<=1,'equal panes');
    await p.mouse.move(b.x+200,b.y+200);await p.mouse.down();await p.mouse.move(b.x+260,b.y+170);await p.mouse.up();
    const dragged=await cameras(own),per=start[0].w/start[0].width;together(dragged,'dragged');
    for(const i of [0,1]){assert.ok(Math.abs(dragged[i].x-start[i].x+60*per)<2);assert.ok(Math.abs(dragged[i].y-start[i].y-30*per)<2);}
    // What is under the pointer stays there.
    const under=({x,y,w,h},u,v,{width,height})=>[x+w*u/width,y+h*v/height];
    await p.mouse.move(a.x+100,a.y+150);await p.mouse.wheel(0,-200);
    const wheeled=await cameras(own);together(wheeled,'wheel');assert.ok(wheeled[0].w<dragged[0].w);
    under(dragged[0],100,150,a).forEach((mm,i)=>{assert.ok(Math.abs(mm-under(wheeled[0],100,150,a)[i])<per*1.5,'the wheel keeps the place under the pointer');});
    await own.getByRole('button',{name:'Zoom into both'}).click();together(await cameras(own),'button');
    await own.getByRole('button',{name:'Fit',exact:true}).click();assert.deepEqual(await cameras(own),start,'Fit shows everything again');
    await own.locator('.stage').focus();for(const key of ['ArrowRight','ArrowDown','+'])await p.keyboard.press(key);
    const keyed=await cameras(own);together(keyed,'keys');assert.ok(keyed[0].x>start[0].x&&keyed[0].w<start[0].w&&keyed[1].w===keyed[0].w);

    // A row leads to its places, from far away as well, and lets go again.
    for(let i=0;i<7;i++)await p.keyboard.press('+');for(let i=0;i<30;i++)await p.keyboard.press('ArrowLeft');
    const sofa=said(truth).findIndex(({text})=>text.startsWith('Sofa'));await rows.nth(sofa).click();
    assert.equal(await rows.nth(sofa).getAttribute('aria-pressed'),'true');
    for(const i of [0,1]){
      const place=await own.locator('svg.twin').nth(i).locator('.marks path.on').last().boundingBox(),pane=await box(i);
      assert.ok(place.x>=pane.x&&place.y>=pane.y&&place.x+place.width<=pane.x+pane.width&&place.y+place.height<=pane.y+pane.height,`the sofa is in sight in pane ${i}`);
    }
    await own.getByLabel('Mark them in the plans').uncheck();assert.deepEqual(await numbers(),[[sofa+1],[sofa+1]],'without the tick only the chosen one is marked');
    await rows.nth(sofa).click();assert.deepEqual(await numbers(),[[],[]]);
    await own.getByLabel('Mark them in the plans').check();

    // Another home has no list, and no pair that is a guess.
    await choose('Willow, changed','Bedroom wing');
    assert.match(await list.innerText(),/laid out differently/);assert.equal(await rows.count(),0);assert.ok(await own.getByLabel('Mark them in the plans').isHidden());
    assert.ok(await own.getByRole('cell',{name:'None'}).count()>0);together(await cameras(own),'two homes');
    assert.ok(await pick(0).locator('option',{hasText:'Bedroom wing'}).evaluate(one=>one.disabled)&&await pick(1).locator('option',{hasText:'changed'}).evaluate(one=>one.disabled),'no plan can be beside itself');
    // Back in the editor nothing has moved, and nothing was saved.
    await p.keyboard.press('Escape');await own.waitFor({state:'detached'});
    await untouched(p,before);assert.deepEqual(await exact(),kept);assert.equal(await p.evaluate(()=>document.activeElement.id),'compare-with','the focus is back');
    await begin();await own.getByRole('button',{name:'Close compare'}).click();await untouched(p,before);

    // Going on with the other plan opens it as the list in the header does.
    await begin();await own.getByRole('button',{name:'Work on this one'}).nth(0).click();await own.waitFor({state:'detached'});
    assert.equal(await at('project').evaluate(list=>list.selectedOptions[0].text),'Willow');assert.deepEqual((await exact()).walls,willowPlan.walls);
    assert.deepEqual(errors,[]);console.log(width,'compare in Plan passed',browser.version());
  }finally{await context.close();}
}
/** Odd projects, other units, an open change and a second tab. */
async function around(browser,url){
  const errors=[],it=await studio(browser,url,[],{viewport:{width:1280,height:800}},errors),{p,at,own,list,rows,begin,fill,choose,exact,context}=it;
  try{
    // Somebody who opens another window while the code is still on its way keeps that one, and a second click opens nothing more.
    // The code waits for the other window, however long that takes, and not the other way round.
    let release;const opened=new Promise(done=>{release=done;});await p.route('**/*.js',async route=>{await opened;await route.continue();});
    const arrived=p.waitForResponse(answer=>answer.url().endsWith('.js'));await at('compare-with').click();await planMenu(p,'new');await p.locator('#dialog[open]').waitFor();
    release();await arrived;await p.waitForLoadState('networkidle');await p.waitForTimeout(700);
    assert.equal(await own.count(),0,'Compare stays away from a window that was opened since');await p.keyboard.press('Escape');await p.unroute('**/*.js');
    await at('compare-with').evaluate(button=>{button.click();button.click();});await own.first().waitFor();await p.waitForTimeout(300);
    assert.equal(await own.count(),1,'two clicks open Compare once');await p.keyboard.press('Escape');await own.waitFor({state:'detached'});
    // One plan only.
    await begin();await own.getByText('There is only one plan in this project').waitFor();await own.getByRole('button',{name:'Make a copy'}).click();
    await own.waitFor({state:'detached'});assert.ok(await at('name').isVisible());await p.keyboard.press('Enter');await p.getByText('Saved locally',{exact:true}).waitFor();
    await begin();assert.match(await list.innerText(),/Nothing is different/);await p.keyboard.press('Escape');

    // A number that is still being typed is saved first, as it is when another plan is chosen, and one Undo takes it back.
    const partition=async()=>(await exact()).walls.find(({id})=>id==='partition').thickness;
    await at('element').selectOption('partition');await at('thickness').fill('140');await begin();assert.equal(await rows.count(),1);assert.match(await list.innerText(),/now 140 mm thick instead of 100 mm/);
    await p.keyboard.press('Escape');assert.equal(await partition(),140);await at('undo').click();assert.equal(await partition(),100);
    await begin();assert.match(await list.innerText(),/Nothing is different/);await p.keyboard.press('Escape');
    await at('redo').click();

    // Feet and inches, in the table too.
    await p.getByRole('radio',{name:'Feet and inches'}).check();await begin();
    assert.match(await list.innerText(),/5 1\/2" thick instead of/);assert.match(await own.locator('.areas').innerText(),/sq ft/);assert.doesNotMatch(await own.innerText(),/ mm|m²/);
    await p.keyboard.press('Escape');await p.getByRole('radio',{name:'Metric'}).check();

    await fill('Blank','Willow','Willow again');
    await begin();await choose('Blank','Willow again');assert.match(await list.innerText(),/^The first plan has no walls yet/);assert.equal(await own.getByRole('cell',{name:'None'}).count(),willowPlan.rooms.length);
    await own.getByRole('button',{name:'Work on this one'}).nth(0).click();assert.equal((await exact()).walls.length,0);assert.ok(await at('begin').isVisible(),'an empty plan asks for its first room');

    // Somebody else saved this project in another tab. Compare still looks at this one, and opening a plan tells about it as the header does.
    const other=await context.newPage();await other.goto(url);await other.locator('#project').waitFor();await other.getByText('Saved locally',{exact:true}).waitFor();
    await other.locator('#project').selectOption({index:1});await other.getByText('Saved locally',{exact:true}).waitFor();await other.waitForTimeout(300);
    await begin();await own.getByRole('button',{name:'Work on this one'}).nth(1).click();await p.getByText(/Another tab saved this project first/).waitFor();await other.close();
    assert.deepEqual(errors,[]);console.log('odd projects in compare passed');
  }finally{await context.close();}
}
async function narrow(browser,url){
  const errors=[],{p,own,rows,begin,context}=await studio(browser,url,['Willow','Willow, changed'],{viewport:{width:390,height:844},hasTouch:true},errors);
  try{
    await begin();
    for(const width of [360,390,740]){
      await p.setViewportSize({width,height:844});
      const found=await own.evaluate(box=>({wide:box.scrollWidth-box.clientWidth,out:[...box.querySelectorAll('button,select,table,p')].filter(one=>one.offsetParent&&(one.getBoundingClientRect().right>innerWidth+.5||one.getBoundingClientRect().left<0)).map(one=>one.textContent),small:[...box.querySelectorAll('button,select')].filter(one=>one.offsetParent&&one.getBoundingClientRect().height<43.5).map(one=>one.textContent)}));
      assert.deepEqual(found,{wide:0,out:[],small:[]},`${width} px`);
    }
    await rows.last().scrollIntoViewIfNeeded();await rows.last().tap();assert.equal(await rows.last().getAttribute('aria-pressed'),'true');
    assert.deepEqual(errors,[]);console.log('compare in a narrow window passed');
  }finally{await context.close();}
}

/**
 * Counts what is on the graphics card for every context that is still there. Giving up a context frees all of it at once,
 * and three.js leaves a few textures and shaders of its own to that.
 */
function held(){
  const P=WebGL2RenderingContext.prototype,contexts=new Map(),of=gl=>{const found=contexts.get(gl)??{};contexts.set(gl,found);return found;};
  for(const kind of ['Buffer','Texture','Program','VertexArray','Framebuffer','Renderbuffer']){
    const make=P[`create${kind}`],drop=P[`delete${kind}`];
    P[`create${kind}`]=function(...args){const all=of(this);all[kind]=(all[kind]??0)+1;return make.apply(this,args);};
    P[`delete${kind}`]=function(thing){if(thing)of(this)[kind]--;return drop.call(this,thing);};
  }
  window.held=()=>JSON.stringify([...contexts].filter(([gl])=>!gl.isContextLost()).map(([,all])=>all));
}
/** The same home at another place of the canvas is rounded a little differently: one pixel in 340,000 by more than 24 steps of 255. With a camera that stands elsewhere it is 91,000 of them. */
const alikeEnough=(one,other,message)=>{const {count}=difference(one,other,24);assert.ok(count<100,`${message}: ${count} pixels differ`);};
exports.deep=async(browser,url)=>{
  const errors=[],it=await studio(browser,url,['Willow again','Banyan','Willow','Willow, changed'],{viewport:{width:1280,height:800}},errors),{p,at,own,rows,begin,choose,push,exact,context}=it;
  const canvas=own.locator('canvas'),wait=()=>p.evaluate(()=>window.rest(200)),live=()=>p.evaluate(()=>window.held());
  const mode=name=>own.getByRole('button',{name,exact:true}).evaluate(button=>button.click()),pane=i=>own.locator('.view').nth(i).screenshot();
  const differs=(one,other,message)=>assert.throws(()=>alike(one,other,`expected to differ ${message}`),message);
  try{
    await p.addInitScript(held);await p.reload();await p.getByText('Saved locally',{exact:true}).waitFor();
    await push('model');await p.locator('#scene canvas').waitFor();await wait();await at('element').selectOption('hall-top');
    const before=await state(p),picture=await p.locator('#scene canvas').screenshot(),plain=await live();
    await begin();await canvas.waitFor();await wait();
    assert.equal(JSON.parse(await live()).length,2,'one graphics context beside that of the editor');
    assert.equal(await own.locator('canvas').count(),1,'one canvas for both homes');assert.ok(await own.getByLabel('Mark them in the plans').isHidden());
    // Both homes are there, and they are not the same one.
    await own.locator('.linked').evaluate(one=>{one.style.opacity='0';});
    const first=[await pane(0),await pane(1)];differs(first[0],first[1],'the two homes');
    // Dragging in one pane turns both, and Fit brings both back.
    const turn=async()=>{const box=await own.locator('.view').nth(1).boundingBox();await p.mouse.move(box.x+200,box.y+200);await p.mouse.down();await p.mouse.move(box.x+320,box.y+210,{steps:3});await p.mouse.up();await wait();};
    await turn();
    for(const i of [0,1])differs(first[i],await pane(i),`pane ${i} turned`);
    await own.getByRole('button',{name:'Fit',exact:true}).evaluate(button=>button.click());await wait();for(const i of [0,1])alike(first[i],await pane(i),`Fit in pane ${i}`);
    // A row is outlined in both.
    await rows.first().evaluate(row=>row.click());await wait();for(const i of [0,1])differs(first[i],await pane(i),`pane ${i} marked`);
    await rows.first().evaluate(row=>row.click());await wait();for(const i of [0,1])alike(first[i],await pane(i),`pane ${i} without the mark`);
    const rest=await p.evaluate(()=>window.draws);await p.waitForTimeout(500);assert.equal(await p.evaluate(()=>window.draws),rest,'nothing draws at rest');
    // Another pair in the same picture, and back.
    await choose('Willow','Banyan');await wait();await choose('Willow','Willow, changed');await wait();for(const i of [0,1])alike(first[i],await pane(i),`pane ${i} after another home`);
    // The walls that are in the way go down in both, so a picture that changed does not prove one camera. Two equal plans do: they look the same from wherever it stands. The line between the panes is left out.
    await choose('Willow','Willow again');await wait();
    const inner=async i=>{const {x,y,width,height}=await own.locator('.view').nth(i).boundingBox();return p.screenshot({clip:{x:x+4,y:y+4,width:width-8,height:height-8}});},still=await inner(0);
    alikeEnough(still,await inner(1),'equal plans from the first place');
    await turn();await p.mouse.wheel(0,-300);await canvas.press('ArrowLeft');await wait();
    const moved=await inner(0);differs(still,moved,'equal plans after turning, zooming and moving');alikeEnough(moved,await inner(1),'equal plans after turning, zooming and moving');
    await own.getByRole('button',{name:'Fit',exact:true}).evaluate(button=>button.click());await choose('Willow','Willow, changed');await wait();

    // Leaving gives everything back, however often, and the editor has its picture still.
    await p.keyboard.press('Escape');await own.waitFor({state:'detached'});await untouched(p,before);
    await p.locator('#scene canvas').evaluate(node=>node.blur());await p.mouse.move(2,2);await wait();assert.equal(await live(),plain,'the graphics memory is free again');
    alike(picture,await p.locator('#scene canvas').screenshot(),'the editor in 3D');
    for(let i=0;i<6;i++){
      await begin();await canvas.waitFor();
      if(i%3===2){await mode('Plan');await canvas.waitFor({state:'detached'});await mode('3D');await canvas.waitFor();}
      await p.keyboard.press('Escape');await own.waitFor({state:'detached'});
    }
    await wait();assert.equal(await live(),plain,'and after six more times');assert.equal(await p.locator('#scene canvas').getAttribute('data-scene-state'),'ready','the editor kept its graphics context');

    // A lost context leads to Plan with a word about it, and 3D works again.
    await begin();await canvas.waitFor();await canvas.evaluate(node=>node.getContext('webgl2').getExtension('WEBGL_lose_context').loseContext());
    await own.getByRole('alert').getByText('this is Plan again').waitFor();assert.equal(await canvas.count(),0);assert.ok(await own.locator('svg.twin').first().isVisible());
    await mode('3D');await canvas.waitFor();assert.ok(await own.getByRole('alert').isHidden());
    // Going on from here opens the other plan in 3D.
    await own.getByRole('button',{name:'Work on this one'}).first().evaluate(button=>button.click());await own.waitFor({state:'detached'});await wait();
    assert.ok(await at('scene').isVisible());assert.equal(await at('project').evaluate(list=>list.selectedOptions[0].text),'Willow');assert.deepEqual((await exact()).walls,willowPlan.walls);
    // Who came from Plan and goes on in 3D can use the keys there at once.
    await push('plan');await begin();await mode('3D');await canvas.waitFor();await own.getByRole('button',{name:'Work on this one'}).first().evaluate(button=>button.click());
    await p.waitForFunction(()=>document.activeElement===document.querySelector('#scene canvas'));
    assert.deepEqual(errors,[]);console.log('compare in 3D passed',browser.version());
  }finally{await context.close();}
};
