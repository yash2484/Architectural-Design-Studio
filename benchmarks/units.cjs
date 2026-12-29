// Feet and inches, the printed sheet, the picture and the CAD drawing, in the built studio.
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {opened,planMenu,sheet}=require('./visitor.cjs');

module.exports=async(browser,url)=>{
  for(const options of [{viewport:{width:1280,height:800}},{viewport:{width:390,height:844},hasTouch:true,isMobile:true}]){
    const context=await browser.newContext(options),p=await context.newPage(),errors=[],touch=!!options.hasTouch,press=touch?'tap':'click';
    p.setDefaultTimeout(15000);p.on('pageerror',e=>errors.push(e.message));
    const at=id=>p.locator(`#${id}`),saved=()=>p.getByText('Saved locally',{exact:true}).waitFor(),out=p.locator('#export-sheet');
    const pick=async id=>{await at('element').selectOption(id);},value=id=>at(id).inputValue();
    const units=async kind=>{await sheet(p);await p.locator(`[name=units][value=${kind}]`)[press]();};
    try{
      await p.goto(url);await opened(p);await sheet(p);
      await pick('door-1');assert.equal(await value('width'),'900');
      const drawn=await at('lines').innerHTML();
      // Another way to show the same plan, so nothing is saved and nothing waits to be applied.
      await units('feet');
      assert.equal(await value('width'),`2' 11 7/16"`);assert.ok(await at('apply').isDisabled());assert.equal(await at('undo').isDisabled(),true);
      assert.equal(await at('saved').textContent(),'Example home');
      assert.doesNotMatch(await p.evaluate(()=>['areas','lines','warnings','fields','catalog'].map(id=>document.getElementById(id).textContent).join(' ')),/\d (?:mm|m²)/);
      // Typing what stands there already is no change, although 900 mm are not a round number of sixteenths.
      const shown=await value('offset');
      await at('offset').fill(`${shown} `);await at('offset').fill(shown);assert.ok(await at('apply').isDisabled(),'the rounded text does not move the door');
      await at('width').fill('36');assert.match(await at('error').textContent(),/Enter feet and inches, such as 11' 6" or 9"/);assert.ok(await at('apply').isDisabled());
      await at('width').fill(touch?'3’ 0”':`3'`);assert.match(await at('change').textContent(),/^Door 2, now 3' 0" wide$/);
      // Someone who changes the units now answers the open change first.
      await p.locator('[name=units][value=metric]')[press]();assert.ok(await p.locator('[name=units][value=feet]').isChecked());assert.match(await at('change').textContent(),/not saved yet/);
      await at('apply')[press]();await saved();
      if(!touch){
        await pick('partition');await at('drawing').focus();for(let i=0;i<3;i++)await p.keyboard.press('ArrowRight');assert.equal(await value('delta'),'3"');await p.keyboard.press('Shift+ArrowLeft');assert.equal(await value('delta'),'-7"');await p.keyboard.press('Escape');
      }
      // The choice stays in this browser and not in the plan.
      await p.reload();await opened(p);await sheet(p);await pick('door-1');assert.equal(await value('width'),`3' 0"`);
      await units('metric');assert.equal(await value('width'),'914');await at('width').fill('900');await at('apply')[press]();await saved();
      await pick('door-1');assert.equal(await at('lines').innerHTML(),drawn,'back in metric the plan is drawn as it was');
      await sheet(p,false);

      const open=async()=>{if(touch)await planMenu(p,'menu-export');else await at('take-out').click();const image=out.locator('.preview img');await image.evaluate(one=>one.decode());return image;};
      let image=await open();assert.match(await image.getAttribute('alt'),/^The sheet for Willow House, at scale 1:75$/);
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
        // Only what is saved goes out.
        await pick('door-1');await at('width').fill(`3'`);assert.ok(await at('take-out').isDisabled());await p.keyboard.press('Escape');
        await at('new').click();await at('confirm').click();await saved();await at('take-out').click();
        assert.match(await out.locator('.preview').textContent(),/nothing to print yet/);for(const name of ['print','png','dxf'])assert.ok(await out.locator(`.${name}`).isDisabled(),name);
      }
      assert.deepEqual(errors,[]);
    }catch(e){console.error('units',options.viewport.width,await at('error').textContent().catch(()=>''));throw e;}finally{await context.close();}
  }
  console.log('units passed',browser.version());
};
