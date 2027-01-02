// Run with Playwright on NODE_PATH and the studio dev server running.
// An optional second argument runs one part: view, header, starts, plans, begin, saving, suggest, sockets, units, phone, recovery, messages, compare, 1280, 1440, finishes, willow3d, banyan3d, switches3d, compare3d, walk, walkedit or apartment.
// It can also name a group of parts, as GitHub does: in-plan, in-3d or in-walk. Without it, every part runs.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const {availableParallelism}=require('node:os');
const {acquaint,filesMenu,opened,planMenu,sheet}=require('./visitor.cjs');
const url=new URL('/',process.argv[2]||'http://127.0.0.1:5199').href;
/** In a narrow window everything in the header is whole and apart, whatever it says about saving and also in a font with wider letters. */
async function header(p,touch){
  await fits(p,touch);
  const wide=await p.addStyleTag({content:'header *{letter-spacing:.08em}'});
  await fits(p,touch);
  await wide.evaluate(style=>style.remove());
}
async function fits(p,touch){
  for(const width of [360,390,430]){
    await p.setViewportSize({width,height:844});
    for(const words of ['Example home','Saved locally','Not saved','Unsaved','Saving…','Editing…']){
      const boxes=await p.evaluate(words=>{
        const saved=document.querySelector('#saved'),said=saved.textContent;saved.textContent=words;
        const boxes=[...document.querySelectorAll('header :is(select,button,small)')].filter(one=>one.offsetParent).map(one=>{const {left,right,top,bottom}=one.getBoundingClientRect();return {id:one.id,left,right,top,bottom,cut:one.scrollWidth>one.clientWidth+1||one.scrollHeight>one.clientHeight+1};});
        saved.textContent=said;return boxes;
      },words);
      assert.equal(boxes.length,11);
      for(const [i,a] of boxes.entries()){
        assert.ok(a.left>=0&&a.right<=width&&a.top>=0&&!a.cut,`${a.id} is whole at ${width} px with "${words}"`);
        if(touch&&a.id!=='saved')assert.ok(a.right-a.left>=44&&a.bottom-a.top>=44,`${a.id} is large enough to tap at ${width} px`);
        for(const b of boxes.slice(i+1))assert.ok(a.right<=b.left||b.right<=a.left||a.bottom<=b.top||b.bottom<=a.top,`${a.id} and ${b.id} are apart at ${width} px`);
      }
    }
  }
}
async function run(browser,width,height,editing){
  const context=await browser.newContext({viewport:{width,height}});
  const p=await context.newPage(),errors=[];
  // Several browsers draw in software at once on GitHub, so the first 3D view can take more than 5 seconds there.
  p.setDefaultTimeout(15000);
  p.on('pageerror',e=>errors.push(e.message));
  p.on('console',m=>{if(m.text().includes('INVALID_'))errors.push(m.text());});
  const at=id=>p.locator(`#${id}`);
  const click=id=>at(id).click();
  const select=id=>at('element').selectOption(id);
  const saved=()=>p.getByText('Saved locally',{exact:true}).waitFor();
  /** Types a value and keeps it with Enter, which saves it. */
  const type=async(id,value)=>{await at(id).fill(value);await p.keyboard.press('Enter');assert.equal(await at('error').innerText(),'');await saved();};
  const wall=id=>p.locator(`#lines [data-id="${id}"] polyline`).first().getAttribute('points');
  const point=(x,y)=>at('drawing').evaluate((svg,[x,y])=>{
    const q=new DOMPoint(x,y).matrixTransform(svg.getScreenCTM());return [q.x,q.y];
  },[x,y]);
  const place=async(x,y)=>p.mouse.click(...await point(x,y));
  // The drawing replaces only what changed. It must end up the same as one drawn from scratch.
  const markup=page=>page.evaluate(()=>['floors','lines'].map(id=>document.getElementById(id).innerHTML));
  try{
    await p.goto(url);await opened(p);assert.equal(await at('element').inputValue(),'','nothing is selected at first');await select('partition');
    if(editing){
      await require('./editing.cjs')({p,width,at,click,select,type,saved,point,place});
      await require('./furniture.cjs')({p,width,errors,url,browserVersion:browser.version()});
      assert.deepEqual(errors,[]);console.log(width,'editing passed',browser.version());return;
    }
    if(process.env.SHOTS)await p.screenshot({path:`${process.env.SHOTS}/workspace-${width}.png`});
    // While a wall moves, the furniture keeps its elements. Drawing them again at every step makes the drag slow in a large home.
    await p.evaluate(()=>{window.furniture=[...document.querySelectorAll('#lines [data-furniture]')];});
    await p.mouse.move(...await point(3850,1500));await p.mouse.down();await p.mouse.move(...await point(4050,1500),{steps:4});
    assert.equal(await at('delta').inputValue(),'200');assert.ok(await p.locator('#lines .ghost').count(),'the old place of the wall is drawn too');
    assert.deepEqual(await p.evaluate(()=>window.furniture.filter(node=>!node.isConnected).map(node=>node.dataset.furniture)),[]);
    await p.keyboard.press('Escape');await p.mouse.up();
    assert.equal(await at('delta').inputValue(),'0');assert.equal(await wall('partition'),'3850,-100 3850,3450');assert.ok(await at('undo').isDisabled(),'a drag that was dropped is no step');
    // Every step saves itself, by key and by mouse, and Undo takes it back.
    await place(3850,1500);await p.keyboard.press('Shift+ArrowRight');await saved();assert.equal(await wall('partition'),'3950,-100 3950,3450');
    await place(1700,-100);await p.keyboard.press('ArrowRight');await saved();assert.equal(await at('offset').inputValue(),'810');
    await p.keyboard.press('Control+z');assert.equal(await at('offset').inputValue(),'800','what was selected stays selected');
    await place(1500,2800);await p.keyboard.press('Control+z');assert.equal(await wall('partition'),'3850,-100 3850,3450');
    assert.ok(await at('redo').isEnabled());await p.keyboard.press('Control+Shift+z');assert.equal(await wall('partition'),'3950,-100 3950,3450');
    await p.mouse.move(...await point(3950,1500));await p.mouse.down();
    await p.mouse.move(...await point(4050,1500));await p.mouse.up();await saved();
    assert.equal(await wall('partition'),'4050,-100 4050,3450');assert.equal(await at('delta').inputValue(),'0','the next distance counts from here');
    await p.keyboard.press('Control+z');await saved();assert.equal(await wall('partition'),'3950,-100 3950,3450');
    await select('bath-wall');await type('delta','100');
    await select('north-1');await at('width').fill('9000');await p.keyboard.press('Enter');assert.notEqual(await at('error').innerText(),'');assert.equal(await at('width').inputValue(),'9000','it stays there to be corrected');
    await p.keyboard.press('Escape');assert.equal(await at('width').inputValue(),'2000');assert.equal(await at('error').innerText(),'');
    await type('offset','1000');await type('width','1500');
    await click('undo');assert.equal(await at('width').inputValue(),'2000');await click('redo');await saved();
    const patched=await markup(p);
    await p.reload();await select('north-1');assert.equal(await at('width').inputValue(),'1500');assert.deepEqual(await markup(p),patched);
    await planMenu(p,'copy');await at('name').fill('Garden');await click('confirm');await saved();
    await select('door-1');await type('width','800');
    await click('model');await p.locator('#scene canvas').waitFor();
    await type('offset','2450');
    if(process.env.SHOTS)await p.screenshot({path:`${process.env.SHOTS}/scene-${width}.png`});
    const canvas=p.locator('#scene canvas');
    const loss=await canvas.evaluateHandle(c=>c.getContext('webgl2').getExtension('WEBGL_lose_context'));
    await loss.evaluate(ext=>ext.loseContext());
    await p.locator('[data-scene-state="lost"]').waitFor({state:'attached'});
    const blocked=await at('model').isDisabled();
    await type('offset','2400');await click('undo');await saved();
    await loss.evaluate(ext=>ext.restoreContext());
    await p.locator('[data-scene-state="ready"]').waitFor({state:'attached'});
    assert.ok(await at('model').isEnabled());await click('model');await canvas.waitFor();
    await click('plan');await at('project').selectOption('0');await select('door-1');assert.equal(await at('width').inputValue(),'900');
    await planMenu(p,'new');await at('name').fill('Blank');await click('confirm');await saved();
    for(const [x,y,u,v] of [[0,0,8000,0],[8000,0,8000,6000],[8000,6000,0,6000],[0,6000,0,0],[4000,0,4000,6000]]){
      await click('Wall');await place(x,y);await place(u,v);await saved();
    }
    assert.equal(await p.locator('#floors polygon').count(),2);
    await click('Room');await place(2000,3000);assert.equal(await p.evaluate(()=>document.activeElement.id),'roomName','the name can be typed at once');await type('roomName','Study');
    await click('Window');await place(2000,0);await saved();
    await click('Door');await place(4000,3000);await saved();assert.equal(await at('Door').getAttribute('aria-pressed'),'true','more doors can follow');
    await click('change-last');assert.equal(await at('Select').getAttribute('aria-pressed'),'true');
    await click('lock');await saved();assert.ok(await at('offset').isDisabled());
    const lockFocus=await p.evaluate(()=>document.activeElement.id);
    await click('lock');await p.locator('[data-remove]').click();
    const removeFocus=await p.evaluate(()=>document.activeElement.id);
    assert.deepEqual({blocked,lockFocus,removeFocus},{blocked:true,lockFocus:'lock',removeFocus:'drawing'});
    await saved();assert.match(await at('hint').innerText(),/^Door 1 deleted · Undo brings it back$/);
    await place(4000,1500);await p.locator('[data-remove]').click();await saved();
    assert.equal(await p.locator('#floors polygon').count(),1);
    assert.match(await at('areas').innerText(),/Study/);
    const download=p.waitForEvent('download');await filesMenu(p,'download');
    const path=await (await download).path();await filesMenu(p,'backup');
    await at('upload').setInputFiles({name:'invalid.json',mimeType:'application/json',buffer:Buffer.from('{"branches":[]}')});
    await p.getByText(/Could not import/).waitFor();
    await at('upload').setInputFiles(path);await at('dialog').waitFor({state:'hidden'});await saved();
    assert.equal(await p.locator('#project option').count(),6);
    await click('undo');await saved();assert.equal(await p.locator('#floors polygon').count(),2);
    await click('redo');await saved();
    const second=await context.newPage();await second.goto(url);await second.locator('#project option').first().waitFor({state:'attached'});
    await select('');assert.deepEqual(await markup(p),await markup(second));
    await click('undo');await saved();await second.locator('#undo').click();await second.getByText('Unsaved',{exact:true}).waitFor();
    await second.close();
    await p.evaluate(()=>{
      const put=IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put=function(...args){const request=put.apply(this,args);this.transaction.abort();return request;};
    });
    await click('redo');await p.getByText('Unsaved',{exact:true}).waitFor();
    await p.reload();await p.locator('#floors polygon').first().waitFor();
    assert.equal(await p.locator('#floors polygon').count(),2);
    await p.evaluate(()=>{const get=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(type,...args){return type==='webgl2'?null:get.call(this,type,...args);};});
    await click('model');await p.getByText(/3D unavailable/).waitFor();
    assert.ok(await at('drawing').isVisible());
    assert.deepEqual(errors,[]);console.log(width,'passed',browser.version());
  }catch(e){console.error(errors,await at('error').textContent({timeout:500}).catch(()=>''));throw e;}
  finally{await context.close();}
}
// Behaviours that need a fresh page: a slow 3D download, a transient save failure and a narrow window.
async function recovery(browser){
  const context=await browser.newContext({viewport:{width:1280,height:800}}),errors=[];
  try{
    const p=await context.newPage(),at=id=>p.locator(`#${id}`);p.on('pageerror',e=>errors.push(e.message));
    let release;const gate=new Promise(r=>{release=r;});
    await p.route(u=>/\/(scene\/index|assets\/scene-)/.test(u.pathname),async route=>{await gate;await route.continue();});
    await p.goto(url);await opened(p);assert.equal(await at('saved').textContent(),'Example home');
    const requested=p.waitForRequest(r=>/\/(scene\/index|assets\/scene-)/.test(r.url()));
    await at('model').click();await requested;await at('Wall').click();
    const loaded=p.waitForResponse(r=>/\/(scene\/index|assets\/scene-)/.test(r.url()));
    release();await loaded;await p.waitForTimeout(1500);
    assert.ok(await at('drawing').isVisible(),'choosing a tool cancels a pending 3D view');
    assert.equal(await at('scene').isHidden(),true);
    assert.equal(await at('Wall').getAttribute('aria-pressed'),'true');
    await at('model').click();await p.locator('#scene canvas').waitFor();await at('plan').click();

    // The first of two queued saves fails and the second succeeds, so no failure may remain on screen.
    await planMenu(p,'copy');await at('name').fill('Queue');await at('confirm').click();await p.getByText('Saved locally',{exact:true}).waitFor();
    await at('element').selectOption('partition');await at('delta').fill('100');await p.keyboard.press('Enter');await p.getByText('Saved locally',{exact:true}).waitFor();
    await p.evaluate(()=>{
      const put=IDBObjectStore.prototype.put;let failed=false;
      IDBObjectStore.prototype.put=function(...args){const request=put.apply(this,args);if(!failed){failed=true;this.transaction.abort();}return request;};
      document.querySelector('#undo').click();document.querySelector('#redo').click();
    });
    await p.getByText('Saved locally',{exact:true}).waitFor();
    assert.equal(await at('error').textContent(),'');

    await p.setViewportSize({width:390,height:844});
    const canvas=await at('canvas').boundingBox();
    assert.ok(canvas.width>=360,`drawing is ${canvas.width}px wide in a 390px window`);
    assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'no sideways page scroll');
    await header(p,false);
    const phone=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
    try{const q=await phone.newPage();await q.goto(url);await opened(q);await header(q,true);}finally{await phone.close();}

    await p.setViewportSize({width:1280,height:800});
    // The address from before the first release still leads to the studio.
    await p.goto(new URL('/workspace.html',url).href);await p.waitForURL(url);await opened(p);
    await p.goto(new URL('/study.html',url).href);await at('draft').click();await at('plan').click();
    await p.getByRole('link',{name:'Open workspace'}).waitFor();
    assert.deepEqual(errors,[]);console.log('view passed',browser.version());
  }finally{await context.close();}
}
// A new plan can start from an example home. It is an alternative beside the open one, which stays as it was.
async function starts(browser,width,height){
  const context=await browser.newContext({viewport:{width,height}}),errors=[];
  try{
    const p=await context.newPage(),at=id=>p.locator(`#${id}`);p.setDefaultTimeout(15000);p.on('pageerror',e=>errors.push(e.message));
    const saved=()=>p.getByText('Saved locally',{exact:true}).waitFor();
    const names=()=>p.locator('#project option').allTextContents();
    const drawn=async()=>{await at('element').selectOption('');return p.evaluate(()=>['floors','lines','areas'].map(id=>document.getElementById(id).innerHTML));};
    const start=()=>p.locator('#starts input:checked').getAttribute('value'),name=()=>at('name').inputValue();
    await p.goto(url);await opened(p);
    assert.deepEqual(await names(),['Willow House'],'a new visitor sees Willow House');
    await at('element').selectOption('partition');await at('delta').fill('100');await p.keyboard.press('Enter');await saved();
    const willow=await drawn();

    await planMenu(p,'new');
    await p.getByRole('group',{name:'Start from'}).waitFor();
    assert.equal(await p.getByRole('group',{name:'Start from'}).getByRole('radio').count(),3);
    assert.deepEqual([await start(),await name()],['blank','Blank plan']);
    assert.equal(await p.evaluate(()=>document.activeElement.value),'blank','the keyboard starts at the choice');
    await p.keyboard.press('ArrowDown');assert.deepEqual([await start(),await name()],['willow','Willow House 2']);
    await p.keyboard.press('ArrowDown');assert.deepEqual([await start(),await name()],['banyan','Banyan Apartment']);
    await at('name').fill('Our flat');
    await p.getByRole('radio',{name:/Willow House/}).check();assert.equal(await name(),'Our flat','a typed name stays');
    if(process.env.SHOTS)await p.screenshot({path:`${process.env.SHOTS}/starts-${width}.png`});
    await at('dialog').getByRole('button',{name:'Cancel'}).click();
    assert.deepEqual(await names(),['Willow House'],'closing adds nothing');
    await planMenu(p,'copy');assert.ok(await at('start').isHidden());assert.equal(await name(),'Willow House copy');await p.keyboard.press('Escape');

    await planMenu(p,'new');assert.deepEqual([await start(),await name()],['blank','Blank plan'],'each new plan begins afresh');
    await p.keyboard.press('ArrowUp');assert.equal(await start(),'banyan');
    await p.keyboard.press('Enter');await saved();
    assert.deepEqual(await names(),['Willow House','Banyan Apartment']);
    assert.equal(await at('project').inputValue(),'1');
    assert.equal(await p.locator('#floors polygon').count(),18);
    assert.equal(await p.locator('#lines .colliding').count(),0);assert.equal(await at('warnings').innerText(),'');
    for(const room of ['Master bedroom','Bedroom 2','Bedroom 3','Bedroom 4','Bedroom 5 (study)','Kitchen'])assert.ok((await at('areas').innerText()).includes(room),room);
    const banyan=await drawn();
    await at('element').selectOption('living-dining');await at('delta').fill('150');await p.keyboard.press('Enter');await saved();
    const moved=await drawn();assert.notDeepEqual(moved,banyan);
    await at('undo').click();await saved();await at('redo').click();await saved();
    await p.reload();await at('element').waitFor();await p.locator('#floors polygon').nth(17).waitFor();
    assert.deepEqual(await drawn(),moved,'the apartment is saved');
    await at('model').click();await p.locator('[data-scene-state="ready"]').waitFor({state:'attached'});await p.locator('#scene canvas').waitFor();
    await at('plan').click();
    await at('project').selectOption('0');assert.deepEqual(await drawn(),willow,'Willow House is unchanged');
    assert.deepEqual(errors,[]);console.log(width,'starts passed',browser.version());
  }finally{await context.close();}
}
/** Opens the studio in a window of its own and collects what goes wrong there. */
const visitor=errors=>async(open,options={viewport:{width:1280,height:800}})=>{
  const context=await open(options),p=await context.newPage(),at=id=>p.locator(`#${id}`);p.setDefaultTimeout(15000);p.on('pageerror',e=>errors.push(e.message));
  await p.goto(url);await opened(p);
  return {context,p,at,names:()=>p.locator('#project option').allTextContents(),saved:()=>p.getByText('Saved locally',{exact:true}).waitFor(),greeted:()=>at('welcome').evaluate(node=>node.open),again:async()=>{await p.reload();await opened(p);}};
};
// The first screen greets someone new, once. The menu beside the plan's name renames, copies and deletes it.
async function plans(browser){
  const errors=[],visit=visitor(errors);
  for(const options of [{viewport:{width:1280,height:800}},{viewport:{width:390,height:844},hasTouch:true,isMobile:true}]){
    const {context,p,at,greeted,again,names}=await visit(browser.stranger,options);
    try{
      await at('welcome-title').waitFor();assert.equal(await p.evaluate(()=>document.activeElement.id),'welcome-title','no home looks chosen');
      if(process.env.SHOTS)await p.screenshot({path:`${process.env.SHOTS}/welcome-${options.viewport.width}.png`});
      const buttons=await p.locator('#welcome button').evaluateAll(all=>all.map(one=>{const {left,right,width,height}=one.getBoundingClientRect();return {left,right,width,height};}));
      assert.equal(buttons.length,5,'Skip and four ways to start');for(const {left,right,width,height} of buttons)assert.ok(left>=0&&right<=options.viewport.width&&width>=44&&height>=(options.hasTouch?44:24));
      assert.ok(await p.locator('#welcome img').evaluateAll(all=>all.length===2&&all.every(one=>one.complete&&one.naturalWidth>0)),'the pictures are there');
      assert.ok(await at('welcome').evaluate(node=>node.scrollWidth<=node.clientWidth));
      await at('skip').click();assert.ok(!await greeted());assert.deepEqual(await names(),['Willow House']);
      await again();assert.ok(!await greeted(),'who skipped it is not asked again');
    }finally{await context.close();}
  }
  const someone=await visit(browser.stranger);
  try{
    const {p,at,names,saved,greeted,again}=someone;
    for(const start of ['suggest','willow']){await p.keyboard.press('Tab');assert.equal(await p.evaluate(()=>document.activeElement.dataset.start),start);}
    await p.keyboard.press('Tab');await p.keyboard.press('Enter');await saved();
    assert.deepEqual(await names(),['Banyan Apartment'],'the example that nobody touched gives way');assert.match(await at('hint').textContent(),/3D and Walk are at the top/);
    await p.evaluate(()=>localStorage.clear());await again();assert.ok(!await greeted(),'a saved plan is greeting enough');assert.deepEqual(await names(),['Banyan Apartment']);
    // The house in the corner opens it again. What is there stays.
    await at('home').click();assert.ok(await greeted());await p.keyboard.press('Escape');assert.ok(!await greeted());assert.deepEqual(await names(),['Banyan Apartment']);
    await at('home').click();await p.locator('[data-start=blank]').click();await saved();assert.deepEqual(await names(),['Banyan Apartment','Blank plan']);assert.match(await at('hint').textContent(),/first room/);
  }finally{await someone.context.close();}
  // Whoever changed the example has work of their own, also before the first reload.
  const editor=await visit(browser.stranger);
  try{
    const {p,at,names,saved}=editor;
    await at('skip').click();await at('element').selectOption('partition');await at('delta').fill('200');await p.keyboard.press('Enter');await saved();const mine=await at('areas').innerText();
    for(const [id,count] of [['banyan',2],['blank',3],['willow',4]]){await at('home').click();await p.locator(`[data-start=${id}]`).click();await saved();assert.equal((await names()).length,count,'a start adds a plan and replaces none');}
    await at('project').selectOption('0');assert.equal(await at('areas').innerText(),mine);await saved();
  }finally{await editor.context.close();}

  const {context,p,at,names,saved,again}=await visit(browser.newContext);
  try{
    const select=id=>at('element').selectOption(id),shown=()=>p.locator('#plan-menu').evaluate(node=>node.matches(':popover-open')),focus=()=>p.evaluate(()=>document.activeElement.id);
    // Help says that Escape clears a selection.
    await select('partition');await at('drawing').focus();await p.keyboard.press('Escape');assert.equal(await at('element').inputValue(),'');
    await select('partition');await at('plan-options').click();assert.ok(await at('remove').isDisabled());assert.ok(await at('only').isVisible());
    await p.keyboard.press('Escape');assert.ok(!await shown());assert.equal(await at('element').inputValue(),'partition','Escape closes only the menu');
    await at('plan-options').focus();await p.keyboard.press('Enter');await p.keyboard.press('Tab');assert.equal(await focus(),'new');await p.keyboard.press('Tab');assert.equal(await focus(),'rename');await p.keyboard.press('Enter');
    assert.equal(await at('name').inputValue(),'Willow House');await p.keyboard.type('Our house');await p.keyboard.press('Enter');await saved();assert.equal(await focus(),'plan-options','the keyboard goes on where it was');assert.deepEqual(await names(),['Our house']);
    assert.equal(await at('element').inputValue(),'partition','a new name changes nothing else');
    await planMenu(p,'copy');await p.keyboard.press('Enter');await saved();assert.deepEqual(await names(),['Our house','Our house copy']);
    await planMenu(p,'rename');await at('name').fill('Our house');await at('confirm').click();assert.match(await at('problem').textContent(),/already has this name/);await p.keyboard.press('Escape');
    await select('partition');await at('delta').fill('100');await at('plan-options').click();await saved();assert.ok(await shown(),'what was typed is saved and in nobody’s way');await p.keyboard.press('Escape');const changed=await at('areas').innerText();

    await planMenu(p,'remove');await saved();assert.deepEqual(await names(),['Our house']);assert.notEqual(await at('areas').innerText(),changed);
    const notice=p.locator('[data-topic=deleted]');assert.match(await notice.innerText(),/Our house copy is deleted/);
    await notice.getByRole('button',{name:'Bring it back'}).click();await saved();assert.deepEqual(await names(),['Our house','Our house copy']);assert.equal(await at('areas').innerText(),changed);assert.ok(await notice.isHidden());
    await at('undo').click();await saved();assert.notEqual(await at('areas').innerText(),changed,'its undo steps came back too');
    // Every deleted plan keeps its way back, also one with the name of another and after the notice was closed.
    const make=async(name,...widths)=>{await planMenu(p,'copy');await at('name').fill(name);await p.keyboard.press('Enter');await saved();for(const mm of widths){await select('partition');await at('delta').fill(mm);await p.keyboard.press('Enter');await saved();}const text=await at('areas').innerText();await planMenu(p,'remove');await saved();return text;};
    const start=await names(),plain=await make('Idea'),edited=await make('Idea','50','50');await make('Other');assert.notEqual(plain,edited);assert.deepEqual(await names(),start);
    assert.match(await notice.innerText(),/^Idea, Idea and Other are deleted, with their undo steps\. You can bring them back/);
    await notice.getByRole('button',{name:'Close'}).click();assert.ok(await notice.isHidden());await planMenu(p,'deleted');
    assert.equal(await p.evaluate(()=>document.activeElement.textContent),'Bring back Other');
    await notice.getByRole('button',{name:'Bring back Idea (2 changes)'}).click();await saved();assert.equal(await at('areas').innerText(),edited);
    // What is being typed is saved in its own plan first.
    await select('partition');await at('delta').fill('100');await notice.getByRole('button',{name:'Bring back Idea'}).click();await saved();assert.equal(await at('hint').textContent(),'Idea is back as Idea (2).');assert.equal(await at('areas').innerText(),plain);assert.deepEqual((await names()).filter(name=>name.startsWith('Idea')).sort(),['Idea','Idea (2)']);
    await at('project').selectOption({label:'Idea'});assert.notEqual(await at('areas').innerText(),edited);await at('undo').click();await saved();assert.equal(await at('areas').innerText(),edited);
    await notice.getByRole('button',{name:'Bring it back'}).click();await saved();assert.ok(await notice.isHidden());
    await at('plan-options').click();assert.ok(await at('deleted').isHidden(),'nothing is left to bring back');await p.keyboard.press('Escape');
    for(const label of ['Idea','Idea (2)','Other']){await at('project').selectOption({label});await planMenu(p,'remove');await saved();}assert.deepEqual(await names(),start);await at('project').selectOption('1');await saved();

    // In 3D the view stays open.
    await at('model').click();await p.locator('#scene canvas').waitFor();await planMenu(p,'remove');await saved();assert.ok(await p.locator('#scene canvas').isVisible());
    await again();assert.deepEqual(await names(),['Our house'],'deleted is deleted after a reload');
    // The menu stays inside a narrow window.
    await p.setViewportSize({width:360,height:740});await at('plan-options').click();const box=await at('plan-menu').boundingBox();assert.ok(box.x>=0&&box.x+box.width<=360,JSON.stringify(box));
    // A long name stays inside its button.
    await p.keyboard.press('Escape');await make('The house of my grandparents near the lake, second version');await make('Other');
    for(const button of await notice.getByRole('button').all())assert.ok(await button.evaluate(node=>node.scrollWidth<=node.clientWidth&&node.scrollHeight<=node.clientHeight),await button.innerText());
    assert.deepEqual(errors,[]);console.log('plans passed',browser.version());
  }finally{await context.close();}
}
/** From an empty plan to rooms: one by its size, and others by walls that go on from corner to corner. */
async function begin(browser){
  for(const options of [{viewport:{width:1280,height:800}},{viewport:{width:390,height:844},hasTouch:true,isMobile:true}]){
    const errors=[],{context,p,at,saved}=await visitor(errors)(browser.newContext,options),press=options.hasTouch?'tap':'click';
    try{
      if(options.hasTouch)await planMenu(p,'again');else await at('home').click();await p.locator('[data-start=blank]')[press]();await saved();
      const card=at('begin'),box=await card.boundingBox(),count=()=>p.locator('#floors polygon').count(),walls=()=>at('element').locator('option',{hasText:/wall/i}).count(),hint=()=>at('hint').textContent();
      assert.ok(box.x>=0&&box.x+box.width<=options.viewport.width,JSON.stringify(box));assert.equal(await p.locator('.dimensions').count(),0,'nothing to measure yet');
      await at('begin-depth').fill('450');await card.getByRole('button',{name:'Draw this room'})[press]();assert.match(await at('begin-problem').textContent(),/between 1 and 30 m/);assert.equal(await p.evaluate(()=>document.activeElement.id),'begin-depth');
      await at('begin-width').fill('4,5');await at('begin-depth').fill('3.2');await at('begin-name').fill('Study');await p.keyboard.press('Enter');await saved();
      assert.ok(await card.isHidden());await sheet(p);assert.match(await at('areas').innerText(),/Study\s+14\.40 m²/);await sheet(p,false);
      await at('undo')[press]();await saved();assert.ok(await card.isVisible(),'one step back is the empty plan');await at('redo')[press]();await saved();
      // Walls go on from the last corner until they meet a wall. Each of them is saved as it is drawn, and is one step.
      for(let i=0;i<3;i++)await at('out')[press]();await at('Wall')[press]();
      const point=(x,y)=>p.evaluate(([x,y])=>{const q=new DOMPoint(x,y).matrixTransform(document.getElementById('drawing').getScreenCTM());return [q.x,q.y];},[x,y]);
      const corner=async(x,y)=>{const q=await point(x,y);if(options.hasTouch)await p.touchscreen.tap(...q);else await p.mouse.click(...q);};
      await corner(-100,3300);await corner(-100,5500);await corner(3000,5500);await saved();assert.match(await at('change').textContent(),/^New wall · Undo takes it back$/);assert.equal(await walls(),6);
      await at('drawing').focus();await p.keyboard.press('Backspace');await saved();assert.equal(await walls(),5);assert.match(await hint(),/^Undone · .* · Click the next corner$/);
      await sheet(p);await at('length').fill('2000');await p.keyboard.press('Enter');await saved();await sheet(p,false);await corner(3000,5300);await corner(3000,3300);await saved();assert.match(await at('change').textContent(),/^New wall · A room closed/);
      assert.equal(await count(),2);const before=await p.locator('#guide *').count();assert.equal(before,0,'nothing is left to continue');
      assert.equal(await at('Wall').getAttribute('aria-pressed'),'true','and more walls can follow');
      await at('undo')[press]();await saved();assert.equal(await count(),1);assert.equal(await walls(),6,'one step takes back one wall');
      // Drawing goes on from the corner before, also after a step back.
      await corner(1000,5300);assert.match(await at('error').textContent(),/lie on top of/);await corner(3000,3300);await saved();assert.equal(await count(),2);
      while(await walls()>4){await at('undo')[press]();await saved();}
      // A row that comes back to its own beginning is closed, and the next click begins another one.
      await at('Wall')[press]();for(const [x,y] of [[-100,3300],[-100,5300],[2500,5300],[2500,4000],[1000,4000],[1000,5300]])await corner(x,y);await saved();assert.equal(await walls(),9);assert.equal(await p.locator('#guide *').count(),0,'closed');
      // A wall that does not work leaves the ones before it, and Escape ends the row and keeps them all.
      await at('Wall')[press]();await corner(4600,1000);await corner(6000,1000);await corner(6000,1000);assert.match(await at('error').textContent(),/needs a length/);assert.equal(await walls(),10);
      await at('drawing').focus();await p.keyboard.press('Escape');assert.equal(await walls(),10);assert.equal(await p.locator('#guide *').count(),0);assert.match(await hint(),/^The walls stay/);
      await p.reload();await opened(p);assert.equal(await walls(),10,'they are there after a reload');
      assert.deepEqual(errors,[]);
    }catch(e){console.error('begin',options.viewport.width,await at('hint').textContent().catch(()=>''));throw e;}finally{await context.close();}
  }
  console.log('begin passed',browser.version());
}
// Each part has its own browser, so parts can run at the same time. Name one to run it alone.
const sized=(width,height)=>async browser=>{
  await run(browser,width,height,true);
  await run(browser,width,height,false);
};
const edited=home=>async browser=>{for(const [w,h] of [[1280,800],[1440,900]])await require('./scene.cjs')(browser,url,w,h,home);};
const parts={
  view:recovery,plans,begin,saving:browser=>require('./saving.cjs')(browser,url),recovery:browser=>require('./recovery.cjs')(browser,url),
  header:browser=>require('./header.cjs')(browser,url),
  trace:browser=>require('./trace.cjs')(browser,url),controls:browser=>require('./controls.cjs')(browser,url),
  messages:browser=>require('./messages.cjs')(browser,url),
  phone:browser=>require('./phone.cjs')(browser,url),
  suggest:browser=>require('./suggest.cjs')(browser,url),
  sockets:browser=>require('./sockets.cjs')(browser,url),
  units:browser=>require('./units.cjs')(browser,url),
  starts:async browser=>{for(const [w,h] of [[1280,800],[1440,900]])await starts(browser,w,h);},
  1280:sized(1280,800),1440:sized(1440,900),
  compare:browser=>require('./compare.cjs').plan(browser,url),compare3d:browser=>require('./compare.cjs').deep(browser,url),
  finishes:async browser=>{for(const [w,h] of [[1280,800],[1440,900]])await require('./finishes.cjs')(browser,url,w,h);},
  willow3d:edited('willow'),banyan3d:edited('banyan'),switches3d:browser=>require('./scene.cjs')(browser,url,1280,800,'willow',['resources']),
  walk:browser=>require('./walk.cjs')(browser,url,['moving','map','touch']),walkedit:browser=>require('./walk.cjs')(browser,url,['steady','evening','switches','real','mirror']),
  apartment:browser=>require('./apartment.cjs')(browser,url),
};
/** GitHub gives each group a machine of its own. */
const groups={
  'in-plan':['view','header','recovery','starts','plans','begin','saving','trace','controls','suggest','sockets','units','phone','messages','compare','1280','1440','finishes'],
  'in-3d':['willow3d','banyan3d','switches3d','compare3d'],
  'in-walk':['walk','walkedit','apartment'],
};
assert.deepEqual(Object.values(groups).flat().sort(),Object.keys(parts).sort(),'every part is in one group');
const wanted=process.argv[3],names=wanted?groups[wanted]??[wanted]:Object.keys(parts);
assert.ok(names.every(name=>Object.hasOwn(parts,name)),`unknown part ${wanted}`);
// Drawing in software keeps more than one core busy. With too many browsers at once each of them is so slow that waiting runs out.
// Some parts open several tabs of their own. Nine concurrent browsers on a
// 12-thread laptop starved the recovery checks even with no other tests running.
const waiting=names.map(name=>parts[name]),together=Math.min(3,Math.max(2,Math.floor(availableParallelism()*3/4)));
void Promise.all(Array.from({length:together},async()=>{
  for(let work=waiting.shift();work;work=waiting.shift()){
    const browser=acquaint(await chromium.launch({executablePath:chromium.executablePath()}));
    try{await work(browser);}finally{await browser.close();}
  }
}));
