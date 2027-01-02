// Switches and sockets in Plan: the suggestion, placing one, its wall, its height and its lamps, in the built studio.
const assert=require('node:assert/strict');
const {opened,sheet}=require('./visitor.cjs');

module.exports=async(browser,url)=>{
  for(const options of [{viewport:{width:1280,height:800}},{viewport:{width:390,height:844},hasTouch:true,isMobile:true}]){
    const context=await browser.newContext(options),p=await context.newPage(),errors=[],touch=!!options.hasTouch,press=touch?'tap':'click';
    p.setDefaultTimeout(15000);p.on('pageerror',e=>errors.push(e.message));
    const at=id=>p.locator(`#${id}`),saved=()=>p.getByText('Saved locally',{exact:true}).waitFor(),marks=p.locator('#sockets .mark'),title=()=>at('sockets-title').textContent();
    const says=async(id,what)=>p.waitForFunction(([id,source])=>new RegExp(source).test(document.getElementById(id).textContent),[id,what.source]).catch(async()=>assert.match(await at(id).textContent(),what));
    const panel=async selector=>{await sheet(p);await p.locator(`#sockets-panel ${selector}`).first()[press]();};
    /** Opens a room in the list, which may be open already. */
    const unfold=async room=>{const details=`details[data-room=${room}]`;await sheet(p);if(!await p.locator(`${details}[open]`).count())await panel(`${details} summary`);};
    const screen=(x,y)=>at('drawing').evaluate((svg,[x,y])=>{const q=new DOMPoint(x,y).matrixTransform(svg.getScreenCTM());return [q.x,q.y];},[x,y]);
    const middle=async part=>{await part.waitFor();const box=await part.boundingBox();return [box.x+box.width/2,box.y+box.height/2];};
    const tap=([x,y])=>touch?p.touchscreen.tap(x,y):p.mouse.click(x,y);
    const cdp=touch?await context.newCDPSession(p):undefined;
    /** One drag with a finger or the mouse. */
    const drag=async([x,y],dx,dy)=>{
      if(!touch){await p.mouse.move(x,y);await p.mouse.down();await p.mouse.move(x+dx,y+dy,{steps:8});await p.mouse.up();return;}
      const send=(type,x,y)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{x,y}]});
      await send('touchStart',x,y);for(let i=1;i<=8;i++)await send('touchMove',x+dx*i/8,y+dy*i/8);
      // A finger that lifts in full swing is a fling, and Chromium then ignores the next tap, on any page.
      await p.waitForTimeout(200);await send('touchEnd');
    };
    const height=async()=>{await sheet(p);return Number(await at('plate-height').inputValue());};
    try{
      await p.goto(url);await opened(p);
      // The suggestion may add machines, and nothing else changes in the drawing.
      const building=()=>at('lines').evaluate(lines=>[...lines.children].filter(one=>!one.matches('.furniture')).map(one=>one.outerHTML).join('')),drawn=await building();assert.ok(drawn.length>1000);
      assert.equal(await marks.count(),0);await at('Sockets')[press]();assert.equal(await title(),'Switches and sockets');
      await sheet(p);await says('sockets-body',/Hob and oven, washing machine, fridge, 2 beds, sofa and 12 lamps/);
      // What the home needs, in one step that Undo takes back.
      await panel('[data-do=suggest]');await saved();
      const count=await marks.count();assert.ok(count>20,`${count} marks`);
      await at('undo')[press]();await saved();assert.equal(await marks.count(),0);await at('redo')[press]();await saved();assert.equal(await marks.count(),count);

      // What someone changed stays, and the next suggestion does not bring it a second time.
      await unfold('living');await panel('details[data-room=living] .line');const changed=await at('element').inputValue();
      await sheet(p);await at('plate-height').fill('1100');await p.keyboard.press('Enter');await saved();
      await panel('#sockets-back');await unfold('again');await panel('[data-do=suggest]');await saved();assert.equal(await marks.count(),count,'nothing twice');assert.equal(await p.locator(`#sockets [data-id="${changed}"]`).count(),1);
      await at('undo')[press]();await saved();await at('undo')[press]();await saved();assert.equal(await marks.count(),count);

      // A plate from the list, and its wall seen straight on.
      await unfold('living');await panel('.line:has-text("TV")');
      assert.equal(await title(),'TV');await sheet(p,false);await at('wall-view').waitFor();
      assert.equal(await at('wall-title').textContent(),'Living, seen straight on');assert.equal(await p.locator('#sockets .mark.here').count(),1);
      const seen=await p.evaluate(()=>{const outer=document.getElementById('canvas').getBoundingClientRect(),wall=document.getElementById('wall-view').getBoundingClientRect();return {inside:wall.left>=outer.left-1&&wall.right<=outer.right+1&&wall.bottom<=outer.bottom+1,wide:document.documentElement.scrollWidth<=innerWidth};});
      assert.deepEqual(seen,{inside:true,wide:true});
      await panel('#sockets-back');assert.equal(await title(),'Switches and sockets');

      // Someone's own socket behind a wardrobe: the studio says so, and finds a free place.
      await panel('[data-place=socket]');await sheet(p,false);await tap(await screen(7700,1500));await saved();
      assert.equal(await marks.count(),count+1);await sheet(p);await says('sockets-body',/Wardrobe stands in front of it/);assert.equal(await p.locator('#sockets .mark.wrong').count(),1);
      await panel('[data-do=move]');await saved();assert.equal(await p.locator('#sockets .mark.wrong').count(),0);assert.doesNotMatch(await at('sockets-body').textContent(),/stands in front/);

      // Its height, typed and dragged on the wall.
      const mine=await at('element').inputValue();
      await at('plate-height').fill('1');await says('error',/./);await at('plate-height').fill('1000');await p.keyboard.press('Enter');await saved();assert.equal(await height(),1000);
      await sheet(p,false);const plate=p.locator(`#elevation [data-id="${mine}"] .edge`);
      await drag(await middle(plate),0,-40);await saved();const higher=await height();assert.ok(higher>1000&&higher%50===0,`${higher} mm`);
      await at('undo')[press]();await saved();assert.equal(await height(),1000);await sheet(p,false);
      // Along the plan. It stays on a wall.
      const disc=p.locator(`#sockets [data-id="${mine}"] .disc`),before=await disc.boundingBox();
      await drag(await middle(disc),touch?-90:-160,touch?-60:-30);await saved();const later=await disc.boundingBox();assert.ok(Math.hypot(later.x-before.x,later.y-before.y)>10,'the mark moved');
      if(!touch){await at('elevation').focus();await p.keyboard.press('ArrowUp');await saved();assert.ok(await height()>1000);}

      // A part more and a part less, and what a switch turns on.
      await panel('[data-more=usb]');await saved();assert.equal(await p.locator('#sockets-body .uses li').count(),2);
      await panel('[data-less="0"]');await saved();assert.match(await p.locator('#sockets-body .uses').textContent(),/USB/);
      await panel('#sockets-back');await panel('[data-place=board]');await sheet(p,false);await tap(await screen(1500,300));await saved();
      await sheet(p);assert.equal(await title(),'Switchboard');const lamps=p.locator('#sockets-body [data-runs="0"]'),wires=p.locator('#sockets .wire');
      await lamps.waitFor();const names=await lamps.locator('option').allTextContents();assert.ok(names.length>2,names.join());
      const other=await lamps.evaluate(list=>[...list.options].findIndex((one,i)=>i!==list.selectedIndex&&/^All|Ceiling|Lamp|light/i.test(one.textContent)));
      await lamps.selectOption({index:other});await saved();assert.equal(await lamps.evaluate(list=>list.selectedIndex),other);assert.ok(await wires.count()>0,'lines lead to its lamps');

      // Saved work comes back, and the plan itself was never touched.
      const all=await marks.count();await p.reload();await opened(p);await at('Sockets')[press]();assert.equal(await marks.count(),all);
      assert.ok(await building()===drawn,'walls, doors and windows are as they were');
      if(!touch){
        // Without a mouse: choose what to place, find a wall with the arrows, and put it there.
        await p.locator('[data-place=power]').focus();await p.keyboard.press('Enter');await p.keyboard.press('ArrowRight');await p.keyboard.press('Enter');await saved();
        assert.equal(await marks.count(),all+1);await at('drawing').focus();await p.keyboard.press('Delete');await saved();assert.equal(await marks.count(),all);
        await at('units').click();await p.locator('details[data-room=living] summary').click();await p.locator('.line:has-text("TV")').click();assert.match(await at('plate-height').inputValue(),/"$/);await at('units').click();
        await at('wall-close').click();assert.ok(await at('wall-view').isHidden());await p.locator('[data-do=wall]').click();assert.ok(await at('wall-view').isVisible());await at('sockets-back').click();
      }
      if(process.env.SHOTS){await sheet(p,false);await p.screenshot({path:`${process.env.SHOTS}/sockets-${options.viewport.width}.png`});}
      await panel('[data-do=clear]');await saved();assert.equal(await marks.count(),0);await at('undo')[press]();await saved();assert.equal(await marks.count(),all);
      assert.deepEqual(errors,[]);
    }catch(e){console.error('sockets',options.viewport.width,await at('error').textContent().catch(()=>''),await title().catch(()=>''));throw e;}finally{await context.close();}
  }
  console.log('sockets passed',browser.version());
};
