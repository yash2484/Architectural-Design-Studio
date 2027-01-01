// Feet and inches, the printed sheet, the picture and the CAD drawing, in the built studio.
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {filesMenu,opened,planMenu,sheet}=require('./visitor.cjs');

/** A backup of Willow House with all the switches and sockets that the studio suggests. */
async function wiredHome(){
  const [{willowPlan},{suggestPlates,WISHES},{applyProposal},{begin}]=await Promise.all(['../fixtures/willow.ts','../packages/layout/sockets.ts','../packages/plan/engine.ts','../packages/document/history.ts'].map(path=>import(path)));
  let id=0;
  const plan=applyProposal(willowPlan,suggestPlates(willowPlan,WISHES,kind=>`${kind}-new-${++id}`),willowPlan.revision);
  return {count:plan.plates.length,file:{name:'wired.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(begin('Wired House',plan)))}};
}

module.exports=async(browser,url)=>{
  const wired=await wiredHome();
  for(const options of [{viewport:{width:1280,height:800}},{viewport:{width:390,height:844},hasTouch:true,isMobile:true}]){
    const context=await browser.newContext(options),p=await context.newPage(),errors=[],touch=!!options.hasTouch,press=touch?'tap':'click';
    p.setDefaultTimeout(15000);p.on('pageerror',e=>errors.push(e.message));
    const at=id=>p.locator(`#${id}`),saved=()=>p.getByText('Saved locally',{exact:true}).waitFor(),out=p.locator('#export-sheet');
    const pick=async id=>{await at('element').selectOption(id);},value=id=>at(id).inputValue();
    const units=async kind=>{await sheet(p);await p.locator(`[name=units][value=${kind}]`)[press]();};
    try{
      await p.goto(url);await opened(p);await sheet(p);
      await pick('door-2');assert.equal(await value('width'),'900');
      const drawn=await at('lines').innerHTML();
      // Another way to show the same plan, so nothing is saved and nothing waits to be applied.
      await units('feet');
      assert.equal(await value('width'),`2' 11 7/16"`);assert.equal(await at('undo').isDisabled(),true);
      assert.equal(await at('saved').textContent(),'Example home');
      assert.doesNotMatch(await p.evaluate(()=>['areas','lines','warnings','fields','catalog'].map(id=>document.getElementById(id).textContent).join(' ')),/\d (?:mm|m²)/);
      // Its 6700 mm would come back as 6699. Typing what stands there already is still no change.
      const shown=await value('offset');
      await at('offset').fill(`${shown} `);await at('offset').fill(shown);assert.ok(await at('undo').isDisabled(),'the rounded text does not move the door');
      await at('offset').fill(shown.replace(' ','').replace("'",'’').replace('"','”'));assert.ok(await at('undo').isDisabled(),'nor does the same length as a phone writes it');
      await at('offset').fill('6699 mm');assert.equal(await at('saved').textContent(),'Editing…','millimetres mean what they say');await at('offset').fill(shown);
      await at('width').fill('36');assert.match(await at('error').textContent(),/Enter feet and inches, such as 11' 6" or 9"/);assert.ok(await at('undo').isDisabled());
      await at('width').fill(touch?'3’ 0”':`3'`);assert.match(await at('change').textContent(),/^Door 3, now 3' 0" wide$/);
      // Leaving the field saves the length in the units used to type it.
      await units('metric');await saved();assert.ok(await p.locator('[name=units][value=metric]').isChecked());assert.equal(await value('width'),'914');await units('feet');
      if(!touch){
        await pick('partition');const wall=()=>p.locator('[data-id=partition] polyline').getAttribute('points');await at('drawing').focus();
        for(let i=0;i<3;i++)await p.keyboard.press('ArrowRight');assert.match(await wall(),/^3926,/);await p.keyboard.press('Shift+ArrowLeft');assert.match(await wall(),/^3672,/);await at('undo').click();await saved();assert.match(await wall(),/^3850,/);
      }
      // The choice stays in this browser and not in the plan.
      await p.reload();await opened(p);await sheet(p);await pick('door-2');assert.equal(await value('width'),`3' 0"`);
      await units('metric');assert.equal(await value('width'),'914');await at('width').fill('900');await p.keyboard.press('Enter');await saved();
      await pick('door-2');assert.equal(await at('lines').innerHTML(),drawn,'back in metric the plan is drawn as it was');
      await sheet(p,false);

      const open=async()=>{if(touch)await planMenu(p,'menu-export');else await at('take-out').click();const image=out.locator('.preview img');await image.evaluate(one=>one.decode());return image;};
      let image=await open();assert.match(await image.getAttribute('alt'),/^The sheet for Willow House, at scale 1:75$/);
      assert.ok(await out.locator('[name=pages]').isHidden()&&await out.locator('.pager').isHidden(),'no choice of pages without switches and sockets');assert.doesNotMatch(await out.locator('.layers').textContent(),/sockets/);
      const box=await out.boundingBox();assert.ok(box.x>=0&&box.x+box.width<=options.viewport.width&&await out.evaluate(one=>one.scrollWidth<=one.clientWidth),'the dialog fits');
      const take=async name=>{const waiting=p.waitForEvent('download');await out.locator(`.${name}`)[press]();const file=await waiting;return {name:file.suggestedFilename(),bytes:readFileSync(await file.path())};};
      const png=await take('png');assert.equal(png.name,'Willow House.png');assert.equal(png.bytes.toString('latin1',1,4),'PNG');
      assert.deepEqual([png.bytes.readUInt32BE(16),png.bytes.readUInt32BE(20)],[3507,2480]);assert.ok(png.bytes.length>200_000,'something is drawn on it');
      const dxf=async()=>{const {name,bytes}=await take('dxf'),text=bytes.toString('latin1');assert.equal(name,'Willow House.dxf');return {unit:/\$INSUNITS\r\n\s*70\r\n\s*(\d)/.exec(text)?.[1],radius:/ARC\r\n[\s\S]*?\r\n\s*40\r\n([\d.]+)/.exec(text)?.[1]};};
      assert.deepEqual(await dxf(),{unit:'4',radius:'900'});
      /** What the printer gets: one page of the paper that was chosen, with the bar as long as the sheet says. */
      const printed=async(wide,high,bar)=>{
        const pdf=(await p.pdf({preferCSSPageSize:true})).toString('latin1'),[,w,h]=/\/MediaBox ?\[0 0 ([\d.]+) ([\d.]+)\]/.exec(pdf);
        assert.equal(/\/Count (\d+)/.exec(pdf)?.[1],'1','one page');
        assert.ok(Math.abs(w/72*25.4-wide)<.3&&Math.abs(h/72*25.4-high)<.3,`${w} × ${h} points`);
        await p.emulateMedia({media:'print'});
        const found=await p.evaluate(()=>{const boxes=[...document.querySelectorAll('#paper [data-bar] rect')].map(one=>one.getBoundingClientRect());return {bar:(Math.max(...boxes.map(one=>one.right))-Math.min(...boxes.map(one=>one.left)))/96*25.4,shown:[...document.body.children].filter(one=>one.getClientRects().length).map(one=>one.id)};});
        await p.emulateMedia({media:null});
        assert.deepEqual(found.shown,['paper'],'nothing else is printed');assert.ok(Math.abs(found.bar-bar)<.3,`the bar is ${found.bar} mm long`);
      };
      if(!touch)await printed(297,210,4000/75);
      await out.locator('[name=paper]').selectOption('a3');await out.locator('[name=furniture]').uncheck();
      image=out.locator('.preview img');await image.evaluate(one=>one.decode());assert.match(await image.getAttribute('alt'),/1:50$/);
      if(!touch)await printed(420,297,2000/50);
      await out.locator('.close')[press]();assert.ok(await out.isHidden());
      if(process.env.SHOTS){await units('feet');await sheet(p,false);await open();await p.screenshot({path:`${process.env.SHOTS}/export-${options.viewport.width}.png`});await out.locator('.close')[press]();await units('metric');await sheet(p,false);}
      if(!touch){
        // In feet the paper follows, until someone has chosen one. That was A3 here, so a new visit begins with Letter.
        await at('units').click();await p.reload();await opened(p);await open();assert.equal(await out.locator('[name=paper]').inputValue(),'letter');assert.equal((await dxf()).unit,'1');
        await printed(279.4,215.9,8*304.8/96);await p.keyboard.press('Escape');
        await pick('door-2');await at('width').fill(`3'`);await open();await saved();await p.keyboard.press('Escape');assert.equal(await value('width'),`3' 0"`);await at('undo').click();await saved();
        // Names in wide letters stay on the paper, within their room and clear of other texts. Only a browser knows how wide they are.
        await planMenu(p,'rename');await at('name').fill('我们在上海的新家平面图第二版');await at('confirm').click();await saved();
        for(const [id,name] of [['bedroom-1','MASTER BEDROOM WWWWWWWWW'],['bath','客厅和餐厅还有厨房']]){await pick(id);await at('roomName').fill(name);await p.keyboard.press('Enter');await saved();}
        await open();await p.evaluate(()=>dispatchEvent(new Event('beforeprint')));await p.emulateMedia({media:'print'});
        const amiss=await p.evaluate(()=>{
          const at=node=>node.getBoundingClientRect(),paper=at(document.querySelector('#paper svg')),mm=paper.width/279.4,found=[];
          const texts=[...document.querySelectorAll('#paper text')].map(node=>({text:node.textContent,box:at(node),level:!node.hasAttribute('transform')})),walls=document.querySelector('#paper [data-home] path[fill="#282d30"]');
          for(const [i,{text,box,level}] of texts.entries()){
            if(box.left<paper.left+9*mm||box.right>paper.right-9*mm)found.push(`${text} leaves the page`);
            if(level)for(let part=0;part<=40;part++){const q=new DOMPoint(box.left+box.width*part/40,(box.top+box.bottom)/2).matrixTransform(walls.getScreenCTM().inverse());if(walls.isPointInFill(q)){found.push(`${text} is on a wall`);break;}}
            for(const other of texts.slice(i+1))if(level&&other.level&&Math.min(box.right,other.box.right)-Math.max(box.left,other.box.left)>.2*mm&&Math.min(box.bottom,other.box.bottom)-Math.max(box.top,other.box.top)>.45*Math.min(box.height,other.box.height))found.push(`${text} and ${other.text}`);
          }
          return {found,count:texts.length};
        });
        await p.emulateMedia({media:null});assert.ok(amiss.count>30);assert.deepEqual(amiss.found,[]);await p.keyboard.press('Escape');
        await at('new').click();await at('confirm').click();await saved();await at('take-out').click();
        assert.match(await out.locator('.preview').textContent(),/nothing to print yet/);for(const name of ['print','png','dxf'])assert.ok(await out.locator(`.${name}`).isDisabled(),name);
      }
      // A home with switches and sockets has more pages.
      if(await out.isVisible())await out.locator('.close')[press]();
      await filesMenu(p,'backup');await at('upload').setInputFiles(wired.file);await at('dialog').waitFor({state:'hidden'});await saved();
      image=await open();await out.locator('[name=paper]').selectOption('a4');
      const page=out.locator('.page'),alt=()=>out.locator('.preview img').getAttribute('alt');
      assert.match(await page.textContent(),/^Page 1 of 3$/);assert.match(await alt(),/^The sheet for Wired House/);assert.match(await out.locator('.layers').textContent(),/switches and sockets/);
      assert.ok(await out.evaluate(one=>one.scrollWidth<=one.clientWidth),'the dialog fits with the pages');
      const next=out.locator('.next');
      if(touch)await next.tap();else{await next.focus();await p.keyboard.press('Enter');}
      assert.match(await page.textContent(),/^Page 2 of 3$/);assert.match(await alt(),/^Switches and sockets of Wired House, page 1 of 2, at scale 1(?::75|\/8" = 1' 0")$/);
      const second=await take('png');assert.equal(second.name,'Wired House, switches and sockets.png');assert.deepEqual([second.bytes.readUInt32BE(16),second.bytes.readUInt32BE(20)],[3507,2480]);
      await next[press]();assert.match(await page.textContent(),/^Page 3 of 3$/);assert.equal(await next.getAttribute('aria-disabled'),'true');await next.dispatchEvent('click');assert.match(await page.textContent(),/^Page 3 of 3$/);
      if(!touch){
        /** What the browser's own Print command gives: every page on a paper of its own, and every plate on the plan and in the list. */
        const leaves=async(count,high,wide)=>{
          const pdf=(await p.pdf({preferCSSPageSize:true})).toString('latin1'),sizes=[...pdf.matchAll(/\/MediaBox ?\[0 0 ([\d.]+) ([\d.]+)\]/g)];
          assert.equal(sizes.length,count);for(const [,w,h] of sizes)assert.ok(Math.abs(w/72*25.4-wide)<.3&&Math.abs(h/72*25.4-high)<.3,`${w} × ${h} points`);
          return p.evaluate(()=>[document.querySelectorAll('#paper [data-mark]').length,document.querySelectorAll('#paper [data-entry]').length]);
        };
        assert.deepEqual(await leaves(3,210,297),[wired.count,wired.count]);
        await out.locator('[name=pages]').selectOption('wiring');assert.ok(await out.locator('[name=measures]').isDisabled());assert.deepEqual(await leaves(2,210,297),[wired.count,wired.count]);
        await out.locator('[name=pages]').selectOption('plan');assert.ok(await out.locator('.pager').isHidden());assert.deepEqual(await leaves(1,210,297),[0,0]);
        assert.match((await take('dxf')).bytes.toString('latin1'),/ELECTRICAL/);
      }
      await out.locator('.close')[press]();
      assert.deepEqual(errors,[]);
    }catch(e){console.error('units',options.viewport.width,await at('error').textContent().catch(()=>''));throw e;}finally{await context.close();}
  }
  console.log('units passed',browser.version());
};
