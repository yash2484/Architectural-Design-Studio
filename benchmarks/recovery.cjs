// Losing work: each check uses its own browser profile, so four run at a time. Called by workspace.cjs.
const assert=require('node:assert/strict');
const {readFile,stat}=require('node:fs/promises');
const {filesMenu}=require('./visitor.cjs');
const scenePath=u=>/\/(scene\/index|assets\/scene-)/.test(u.pathname);
const read=key=>new Promise((resolve,reject)=>{
  const open=indexedDB.open('plan-studio-local');
  open.onerror=()=>reject(open.error);
  open.onsuccess=()=>{
    const db=open.result,store=db.transaction('projects').objectStore('projects'),keys=store.getAllKeys(),values=store.getAll();
    values.onsuccess=()=>{db.close();const all=Object.fromEntries(keys.result.map((k,i)=>[k,values.result[i]]));resolve(key?all[key]:all);};
  };
});
const corrupt=()=>new Promise((resolve,reject)=>{
  const open=indexedDB.open('plan-studio-local');
  open.onsuccess=()=>{
    const db=open.result,tx=db.transaction('projects','readwrite'),store=tx.objectStore('projects'),get=store.get('workspace');
    get.onsuccess=()=>store.put({...get.result,branches:get.result.branches.map(b=>({...b,steps:b.steps.map(s=>({...s,walls:'damaged'}))})),note:'保存 £'},'workspace');
    tx.oncomplete=()=>{db.close();resolve();};tx.onabort=()=>reject(tx.error);
  };
});
// Every write is really aborted by IndexedDB until the page calls allowWrites.
const abortWrites=()=>{
  const names=['put','add'],kept=names.map(n=>IDBObjectStore.prototype[n]);
  names.forEach((n,i)=>{IDBObjectStore.prototype[n]=function(...args){const request=kept[i].apply(this,args);this.transaction.abort();return request;};});
  window.allowWrites=()=>names.forEach((n,i)=>{IDBObjectStore.prototype[n]=kept[i];});
};
module.exports=async(browser,url,only='')=>{
  const shots=process.env.SHOTS;
  async function tab(context,errors=[]){
    const p=await context.newPage();p.setDefaultTimeout(15000);p.on('pageerror',e=>errors.push(e.message));
    const at=id=>p.locator(`#${id}`),dialogs=[];
    p.on('dialog',d=>{dialogs.push(d.type());void d.dismiss();});
    const t={p,at,errors,
      open:async()=>{await p.goto(url);await p.locator('body:not([inert]) #element option').first().waitFor({state:'attached'});},
      notice:text=>p.locator('#notices').getByText(text),
      action:name=>p.locator('#notices').getByRole('button',{name,exact:true}),
      saved:()=>p.getByText('Saved locally',{exact:true}).waitFor(),
      edit:async mm=>{await at('element').selectOption('partition');await at('delta').fill(String(mm));await p.keyboard.press('Enter');},
      point:(x,y)=>at('drawing').evaluate((svg,[x,y])=>{const q=new DOMPoint(x,y).matrixTransform(svg.getScreenCTM());return [q.x,q.y];},[x,y]),
      download:async click=>{const [file]=await Promise.all([p.waitForEvent('download'),click()]);return file.path();},
      json:async click=>JSON.parse(await readFile(await t.download(click),'utf8')),
      // Stays on the page when asked, and reports whether it was asked.
      warned:async()=>{
        dialogs.length=0;const asked=p.waitForEvent('dialog').then(()=>true),left=p.waitForEvent('framenavigated').then(()=>false);
        asked.catch(()=>{});left.catch(()=>{});
        await p.evaluate(()=>{setTimeout(()=>location.reload(),0);});
        const result=await Promise.race([asked,left]);
        if(!result)await p.locator('body:not([inert]) #element option').first().waitFor({state:'attached'});
        return result;
      }};
    return t;
  }
  const checks={
    async 'an unreadable project is explained, downloadable and set aside'(context,errors){
      const a=await tab(context,errors);await a.open();await a.edit(100);await a.saved();
      await a.p.evaluate(corrupt);const damaged=await a.p.evaluate(read,'workspace');
      await a.open();await a.notice(/could not be opened/).waitFor();
      assert.match(await a.at('notices').innerText(),/not been changed[\s\S]*not being saved/);
      assert.equal(await a.at('saved').textContent(),'Not saved');
      assert.equal(await a.warned(),false,'nothing applied, nothing to lose');
      const b=await tab(context,errors);await b.open();
      if(shots)for(const [width,height] of [[1280,800],[1440,900],[390,844]]){await a.p.setViewportSize({width,height});await a.p.screenshot({path:`${shots}/notice-unreadable-${width}.png`});}
      await a.p.setViewportSize({width:1280,height:800});
      assert.deepEqual(await a.json(()=>a.action('Download stored copy').click()),damaged);
      await a.edit(200);assert.equal(await a.warned(),true,'applied work is not stored');
      assert.deepEqual(await a.p.evaluate(read),{workspace:damaged});
      await a.p.evaluate(abortWrites);await a.action('Set it aside and save here').click();
      await a.notice(/could not be set aside/).waitFor();
      assert.deepEqual(await a.p.evaluate(read),{workspace:damaged},'an aborted move changes nothing');
      await a.p.evaluate(()=>window.allowWrites());
      await a.action('Set it aside and save here').focus();await a.p.keyboard.press('Enter');await a.saved();
      assert.equal(await a.at('notices').textContent(),'');
      const stored=await a.p.evaluate(read),[key]=Object.keys(stored).filter(k=>k!=='workspace');
      assert.deepEqual(stored[key],damaged);assert.equal(stored.workspace.plan.revision,1);
      // The other tab still shows the unreadable notice. It must not move the project saved since.
      await b.action('Set it aside and save here').click();await b.notice(/Another tab/).waitFor();
      assert.deepEqual(await b.p.evaluate(read),stored);
      assert.equal(await a.warned(),false);assert.ok(await a.at('undo').isEnabled());
      await filesMenu(a.p,'recover');
      assert.deepEqual(await a.json(()=>a.p.getByRole('button',{name:/Download project set aside/}).click()),damaged);
    },
    async 'storage that cannot be opened is explained'(context,errors){
      const a=await tab(context,errors);await a.p.goto(new URL('/study.html',url).href);
      // A newer database version makes the real open request fail.
      await a.p.evaluate(()=>new Promise(resolve=>{const open=indexedDB.open('plan-studio-local',2);open.onupgradeneeded=()=>open.result.createObjectStore('projects');open.onsuccess=()=>{open.result.close();resolve();};}));
      await a.open();await a.notice(/storage could not be opened/).waitFor();
      assert.match(await a.at('notices').innerText(),/not being saved/);
      assert.equal(await a.warned(),false);
      await a.edit(100);assert.equal(await a.warned(),true);
      assert.equal((await a.json(()=>a.action('Download a copy').click())).plan.revision,1);
    },
    async 'leaving warns only while an applied change is not stored'(context,errors){
      const a=await tab(context,errors);await a.open();
      await a.at('element').selectOption('partition');await a.at('delta').fill('100');assert.equal(await a.at('saved').textContent(),'Editing…');
      assert.equal(await a.warned(),true,'leaving commits a valid field and warns while saving');
      await a.saved();assert.equal((await a.p.evaluate(read,'workspace')).plan.revision,1);assert.equal(await a.warned(),false);
      // Another connection holds the store, so the next save really waits.
      const b=await tab(context,errors);await b.p.goto(new URL('/study.html',url).href);
      await b.p.evaluate(()=>new Promise(resolve=>{
        const open=indexedDB.open('plan-studio-local');
        open.onsuccess=()=>{const store=open.result.transaction('projects','readwrite').objectStore('projects');
          const hold=()=>{resolve();if(!window.release)store.get('workspace').onsuccess=hold;};hold();};
      }));
      await a.edit(50);assert.equal(await a.at('saved').textContent(),'Saving…');
      assert.equal(await a.warned(),true,'a save in flight');
      await b.p.evaluate(()=>{window.release=true;});await a.saved();assert.equal(await a.warned(),false);
      await a.p.evaluate(abortWrites);await a.edit(50);await a.p.getByText('Unsaved',{exact:true}).waitFor();
      assert.equal(await a.warned(),true,'a failed save');
    },
    async 'a failed save stays explained until a save succeeds'(context,errors){
      const a=await tab(context,errors);await a.open();await a.edit(100);await a.saved();
      await a.p.evaluate(abortWrites);await a.edit(50);
      const notice=a.notice(/could not be saved/);await notice.waitFor();
      if(shots)for(const [width,height] of [[1440,900],[390,844],[1280,800]]){await a.p.setViewportSize({width,height});await a.p.screenshot({path:`${shots}/notice-failed-${width}.png`});}
      await a.p.setViewportSize({width:1280,height:800});
      await a.at('element').selectOption('north-1');assert.ok(await notice.isVisible(),'after selecting');
      await a.at('width').fill('1500');await a.p.keyboard.press('Escape');assert.ok(await notice.isVisible(),'after a preview');
      await a.at('model').click();await a.p.locator('#scene canvas').waitFor();assert.ok(await notice.isVisible(),'in 3D');
      if(shots)await a.p.screenshot({path:`${shots}/notice-failed-3d.png`});
      await a.at('plan').click();assert.ok(await notice.isVisible(),'back in Plan');
      assert.equal((await a.json(()=>a.action('Download a copy').click())).plan.revision,2);
      await a.action('Try again').click();await a.p.getByText('Unsaved',{exact:true}).waitFor();assert.ok(await notice.isVisible());
      await a.p.evaluate(()=>window.allowWrites());
      await a.action('Try again').focus();await a.p.keyboard.press('Enter');await a.saved();
      assert.equal(await a.at('notices').textContent(),'');
      assert.notEqual(await a.p.evaluate(()=>document.activeElement.tagName),'BODY','focus is not lost with the notice');
      assert.equal((await a.p.evaluate(read,'workspace')).plan.revision,2);
    },
    async 'retry never overwrites another tab'(context,errors){
      const a=await tab(context,errors);await a.open();await a.edit(100);await a.saved();
      const b=await tab(context,errors);await b.open();
      await a.p.evaluate(abortWrites);await a.edit(50);await a.action('Try again').waitFor();
      await b.edit(-100);await b.saved();const theirs=await b.p.evaluate(read);
      await a.p.evaluate(()=>window.allowWrites());await a.action('Try again').click();
      await a.notice(/Another tab saved this project first/).waitFor();
      assert.equal(await a.action('Try again').count(),0);
      await a.edit(10);await a.p.getByText('Unsaved',{exact:true}).waitFor();
      assert.ok(await a.notice(/Another tab saved this project first/).isVisible());
      assert.deepEqual(await b.p.evaluate(read),theirs);
      assert.equal(await a.warned(),true);
    },
    async 'saving works again after the browser closes the connection'(context,errors){
      const a=await tab(context,errors);await a.open();await a.edit(100);await a.saved();
      // Clearing this site's data in another tab closes the connection this page holds.
      const b=await tab(context,errors);await b.p.goto(new URL('/study.html',url).href);
      await b.p.evaluate(()=>new Promise(resolve=>{indexedDB.deleteDatabase('plan-studio-local').onsuccess=resolve;}));
      await a.edit(50);await a.saved();assert.equal((await a.p.evaluate(read,'workspace')).plan.revision,2);
    },
    async 'a project saved after site data was cleared is not overwritten'(context,errors){
      const a=await tab(context,errors);await a.open();await a.edit(100);await a.saved();
      const b=await tab(context,errors);await b.p.goto(new URL('/study.html',url).href);
      await b.p.evaluate(()=>new Promise(resolve=>{indexedDB.deleteDatabase('plan-studio-local').onsuccess=resolve;}));
      // A new project reaches the same revision number as the one the first tab saved.
      await b.open();await b.edit(-100);await b.saved();const theirs=await b.p.evaluate(read);
      assert.equal(theirs.workspace.plan.revision,1);
      await a.edit(50);await a.notice(/Another tab saved this project first/).waitFor();
      assert.deepEqual(await b.p.evaluate(read),theirs);
      // Losing the connection alone is not a conflict.
      await b.p.evaluate(()=>new Promise(resolve=>{const open=indexedDB.open('plan-studio-local',2);open.onupgradeneeded=()=>open.transaction.abort();open.onerror=resolve;}));
      await b.edit(-50);await b.saved();
    },
    async 'a project saved after another tab set one aside is not overwritten'(context,errors){
      const a=await tab(context,errors);await a.open();await a.edit(100);await a.saved();
      await a.p.evaluate(corrupt);
      const b=await tab(context,errors);await b.open();
      // A second press during the first save sets nothing aside and reports no conflict.
      await b.p.evaluate(()=>{
        const add=IDBObjectStore.prototype.add;
        IDBObjectStore.prototype.add=function(...args){
          IDBObjectStore.prototype.add=add;const request=add.apply(this,args);
          window.pressed=[...document.querySelectorAll('#notices button')].filter(button=>button.textContent==='Set it aside and save here').map(button=>button.click()).length;
          return request;
        };
      });
      await b.action('Set it aside and save here').click();
      await b.saved();await b.p.waitForTimeout(100);
      assert.equal(await b.p.evaluate(()=>window.pressed),1);assert.equal(await b.at('notices').textContent(),'');
      await b.edit(-100);await b.saved();const theirs=await b.p.evaluate(read);
      assert.equal(theirs.workspace.plan.revision,1);assert.equal(Object.keys(theirs).length,2);
      await a.edit(50);await a.notice(/Another tab saved this project first/).waitFor();
      assert.deepEqual(await b.p.evaluate(read),theirs);
    },
    async 'adding and saving work on a plain http address'(context,errors){
      // Browsers provide randomUUID only on https and localhost.
      await context.addInitScript(()=>{delete Crypto.prototype.randomUUID;});
      const a=await tab(context,errors);await a.open();assert.equal(await a.p.evaluate(()=>typeof crypto.randomUUID),'undefined');
      await a.edit(100);await a.saved();
      await a.at('Furnish').click();await a.p.locator('#catalog button').first().click();await a.p.keyboard.press('Enter');await a.saved();
      assert.equal((await a.p.evaluate(read,'workspace')).plan.revision,2);
    },
    async 'a project saved by an earlier version opens and keeps saving'(context,errors){
      const a=await tab(context,errors);await a.open();await a.edit(100);await a.saved();
      await a.p.evaluate(()=>new Promise(resolve=>{
        const open=indexedDB.open('plan-studio-local');
        open.onsuccess=()=>{const db=open.result,tx=db.transaction('projects','readwrite'),store=tx.objectStore('projects'),get=store.get('workspace');
          get.onsuccess=()=>{const {saved,...old}=get.result;if(!saved)throw new Error('no mark');store.put(old,'workspace');};
          tx.oncomplete=()=>{db.close();resolve();};};
      }));
      await a.open();assert.ok(await a.at('undo').isEnabled());await a.edit(50);await a.saved();
      assert.equal(await a.at('notices').textContent(),'');
    },
    async '3D can be tried again after its code fails to download'(context,errors){
      const a=await tab(context,errors);await a.open();await a.edit(100);await a.saved();
      await a.p.route(scenePath,route=>route.abort());
      await a.at('model').click();await a.notice(/3D view could not be loaded/).waitFor();
      await a.at('walk').click();await a.p.waitForFunction(()=>document.getElementById('hint').textContent==='The 3D view could not be loaded.');
      await a.at('element').selectOption('north-1');assert.ok(await a.action('Reload to try again').isVisible());
      assert.ok(await a.at('drawing').isVisible());
      await a.p.unroute(scenePath);await Promise.all([a.p.waitForEvent('load'),a.action('Reload to try again').click()]);
      await a.p.locator('body:not([inert]) #element option').first().waitFor({state:'attached'});
      assert.ok(await a.at('undo').isEnabled(),'the saved edit survives');
      await a.at('model').click();await a.p.locator('#scene canvas').waitFor();
      assert.equal(await a.at('notices').textContent(),'');
    },
    async 'Escape ends a held drag'(context,errors){
      const a=await tab(context,errors);await a.open();
      const [item]=await a.at('drawing').evaluate(svg=>[...svg.querySelectorAll('.furniture[data-id]')].map(n=>{const b=n.getBoundingClientRect();return {id:n.dataset.id,x:b.x+b.width/2,y:b.y+b.height/2};}));
      const [wx,wy]=await a.point(3850,1500);
      for(const {x,y} of [item,{x:wx,y:wy}]){
        await a.p.mouse.move(x,y);await a.p.mouse.down();await a.p.mouse.move(x+40,y,{steps:3});
        assert.equal(await a.at('saved').textContent(),'Editing…');
        await a.p.keyboard.press('Escape');assert.ok(await a.at('undo').isDisabled());
        await a.p.mouse.move(x+80,y,{steps:3});assert.ok(await a.at('undo').isDisabled(),'the preview does not come back');
        await a.p.mouse.up();assert.equal(await a.at('saved').textContent(),'Example home');
      }
    },
    async 'a backup of a long history can be imported again'(context,errors){
      const a=await tab(context,errors);await a.open();await a.edit(100);await a.saved();
      // Ten steps of about 2.4 MB each, written in characters that take three bytes.
      await a.p.evaluate(()=>new Promise((resolve,reject)=>{
        const open=indexedDB.open('plan-studio-local');
        open.onsuccess=()=>{const db=open.result,tx=db.transaction('projects','readwrite'),store=tx.objectStore('projects'),get=store.get('workspace');
          get.onsuccess=()=>{const doc=get.result,step={...doc.plan,note:'史'.repeat(8e5)};
            store.put({...doc,branches:[{...doc.branches[0],steps:Array.from({length:10},()=>step),cursor:9}],plan:step},'workspace');};
          tx.oncomplete=()=>{db.close();resolve();};tx.onabort=()=>reject(tx.error);};
      }));
      await a.open();
      const file=await a.download(()=>filesMenu(a.p,'download'));
      const {size}=await stat(file);assert.ok(size<=16*1024*1024,`backup is ${size} bytes`);
      assert.match(await a.at('notices').textContent(),/leaves out the oldest undo steps/);
      await filesMenu(a.p,'backup');await a.at('upload').setInputFiles(file);
      await a.at('dialog').waitFor({state:'hidden'});await a.saved();
      assert.equal(await a.p.locator('#project option').count(),2);
    },
  };
  // The first load after a change can be slow, so it happens before four pages share the machine.
  const warm=await browser.newPage();await warm.goto(url);await warm.close();
  const queue=Object.entries(checks).filter(([name])=>name.includes(only)),total=queue.length,failed=[];
  await Promise.all(Array.from({length:4},async()=>{
    for(let next=queue.shift();next;next=queue.shift()){
      const [name,check]=next,context=await browser.newContext({viewport:{width:1280,height:800}}),errors=[];
      try{await check(context,errors);assert.deepEqual(errors,[]);}
      catch(e){failed.push(`${name}: ${String(e.stack).split('\n').slice(0,process.env.TRACE?12:3).join(' ')}`);}
      finally{await context.close();}
    }
  }));
  if(failed.length)throw new Error(`${failed.length} of ${total} recovery checks failed\n${failed.join('\n')}`);
  console.log(total,'recovery checks passed');
};
if(require.main===module)(async()=>{
  const {chromium}=require('playwright'),browser=await chromium.launch({executablePath:chromium.executablePath()});
  try{await module.exports(browser,new URL('/',process.argv[2]||'http://127.0.0.1:5199').href,process.argv[3]);}
  catch(e){console.error(e.message);process.exitCode=1;}
  finally{await browser.close();}
})();
