// A phone and a tablet with real touches. Looking comes first: a swipe moves the plan, and only what a tap has selected can be dragged.
const assert=require('node:assert/strict');
const {opened,planMenu,sheet}=require('./visitor.cjs');

module.exports=async(browser,url)=>{
  for(const [name,viewport] of [['phone',{width:390,height:844}],['tablet',{width:820,height:1180}]]){
    const errors=[],context=await browser.newContext({viewport,hasTouch:true,isMobile:true,reducedMotion:'reduce'}),p=await context.newPage(),at=id=>p.locator(`#${id}`);p.setDefaultTimeout(15000);p.on('pageerror',e=>errors.push(e.message));
    try{
      await p.goto(url);await opened(p);
      const cdp=await context.newCDPSession(p),finger=(type,...points)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:points.map(([x,y],id)=>({x,y,id}))}),
        // The browser hands a finger's movement on with the next frame.
        drawn=()=>p.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
      const point=(x,y)=>p.evaluate(([x,y])=>{const q=new DOMPoint(x,y).matrixTransform(document.getElementById('drawing').getScreenCTM());return [q.x,q.y];},[x,y]),view=()=>at('drawing').getAttribute('viewBox');
      // Chrome drops a tap that follows a quick swipe within a fraction of a second. A person's next tap comes later.
      const swipe=async([x,y],dx,dy)=>{await finger('touchStart',[x,y]);for(let i=1;i<=6;i++)await finger('touchMove',[x+dx*i/6,y+dy*i/6]);await finger('touchEnd');await p.waitForTimeout(500);},tap=async(x,y)=>p.touchscreen.tap(...await point(x,y));
      const phone=name==='phone',open=on=>sheet(p,on),saved=()=>p.getByText('Saved locally',{exact:true}).waitFor(),chosen=()=>at('element').inputValue();

      // The plan fills the window, and the page itself never scrolls.
      const box=await at('drawing').boundingBox();assert.ok(box.height>viewport.height*.6,`${box.height} px of plan`);
      assert.ok(await p.evaluate(()=>document.documentElement.scrollHeight<=innerHeight&&document.documentElement.scrollWidth<=innerWidth));
      if(phone){assert.ok(await at('element').isHidden());assert.equal(await at('sheet-name').textContent(),'Properties and areas');}
      // Names can be read.
      const letters=await p.locator('#drawing .label text:first-child').evaluateAll(all=>all.map(text=>text.getBoundingClientRect().height));assert.ok(letters.length>=5&&letters.every(height=>height>=11),letters.join());

      // A swipe that begins on a wall moves the plan and nothing else.
      const before=await view(),wall=await point(3850,1800);await swipe(wall,40,60);assert.notEqual(await view(),before);assert.ok(await at('apply').isDisabled());assert.equal(await chosen(),'','a swipe selects nothing');
      const [x,y]=await point(3850,1800);assert.ok(Math.abs(x-wall[0]-40)<3&&Math.abs(y-wall[1]-60)<3,'the plan follows the finger');
      // Two fingers zoom around the spot between them, also when the second one comes later.
      const mid=[box.x+box.width*.4,box.y+box.height*.6],under=await p.evaluate(([x,y])=>{const q=new DOMPoint(x,y).matrixTransform(document.getElementById('drawing').getScreenCTM().inverse());return [q.x,q.y];},mid);
      await finger('touchStart',[mid[0]-40,mid[1]]);await finger('touchStart',[mid[0]-40,mid[1]],[mid[0]+40,mid[1]]);for(const by of [60,80])await finger('touchMove',[mid[0]-by,mid[1]],[mid[0]+by,mid[1]]);
      await drawn();assert.equal(await at('scale').textContent(),'200%');const now=await point(...under);assert.ok(Math.hypot(now[0]-mid[0],now[1]-mid[1])<2,'the same spot stays between the fingers');
      // One finger leaves first, and the other one moves a little before it follows. The view stays as it is.
      const pinched=await view();await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[{x:mid[0]+80,y:mid[1],id:1}]});await finger('touchMove',[mid[0]-84,mid[1]+3]);await drawn();assert.equal(await view(),pinched,'one finger does not zoom');
      await finger('touchEnd');await drawn();assert.equal(await view(),pinched);assert.equal(await chosen(),'','a pinch selects nothing');await at('fit').tap();assert.equal(await at('scale').textContent(),'100%');

      // A tap selects. Then a drag moves it, as a change that can be dropped or kept.
      await tap(3850,1800);assert.equal(await chosen(),'partition');if(phone){assert.match(await at('sheet-name').textContent(),/^Inner wall/);assert.ok(await at('commit').isHidden());}
      // A second tap that shakes a little moves nothing.
      const [sx,sy]=await point(3850,1800);await finger('touchStart',[sx,sy]);await finger('touchMove',[sx+5,sy+4]);await finger('touchEnd');await p.waitForTimeout(300);assert.ok(await at('apply').isDisabled(),'a shaky tap is a tap');
      await swipe(await point(3850,1800),30,0);assert.ok(await at('apply').isEnabled());assert.ok(await at('apply').isVisible(),'the answer is in sight');
      const answer=await at('apply').boundingBox();assert.ok(answer.y+answer.height<=viewport.height&&answer.height>=44,JSON.stringify(answer));
      await at('cancel').tap();assert.ok(await at('apply').isDisabled());
      await open(true);await at('delta').fill('100');
      // The answer is in sight below the fields too, whatever is chosen and however low the window is.
      const inSight=async what=>{const size=p.viewportSize();for(const id of phone?['change','apply','cancel']:['apply','cancel']){const {y,height}=await at(id).boundingBox();assert.ok(y>=0&&y+height<=size.height,`${id} of ${what} ends at ${y+height} of ${size.height}`);}};
      await inSight('a wall');if(phone)for(const size of [{width:360,height:740},{width:844,height:390},viewport]){await p.setViewportSize(size);await open(true);await at('delta').fill('120');await at('answer').scrollIntoViewIfNeeded();await p.locator('aside').evaluate(node=>node.scrollTo(0,0));if(size.width<740)await inSight(`a wall at ${size.width}`);else{const {y,height}=await at('apply').boundingBox();assert.ok(y+height<=size.height,`${y+height} of ${size.height}`);}}
      // The field stays in sight above the answer while someone types, and Escape leaves the focus in the panel.
      if(phone)for(const size of [{width:390,height:520},{width:844,height:390},viewport]){
        await open(true);await at('delta').focus();await p.keyboard.press('Escape');assert.ok(await at('apply').isDisabled());assert.equal(await p.evaluate(()=>document.activeElement.id),'drawing','the keys go to the drawing');await p.setViewportSize(size);await open(true);await p.locator('aside').evaluate(node=>node.scrollTo(0,0));await at('delta').tap();await p.keyboard.press('Control+a');await p.keyboard.type('100');await drawn();
        const field=await at('delta').boundingBox(),bar=await at('answer').boundingBox();assert.ok(field.y>=0&&field.y+field.height<=bar.y,`the field ends at ${field.y+field.height}, the answer begins at ${bar.y} in ${size.width} × ${size.height}`);
      }
      await open(false);if(phone)assert.match(await at('change').innerText(),/m²/);await at('apply').tap();await saved();if(phone){const kept=at('change');assert.ok(await kept.isVisible());assert.match(await kept.innerText(),/^Kept: .*Undo takes it back$/);assert.ok(await at('commit').isHidden());}await at('undo').tap();await saved();
      // What the fields need is large enough for a finger.
      await tap(3850,1800);await open(true);
      for(const control of await p.locator('#fields :is(input:not([type=checkbox]),select,button)').all()){const size=await control.boundingBox();if(size)assert.ok(size.height>=43.5,`${await control.getAttribute('id')} is ${size.height} px high`);}
      await open(false);

      // Furniture: the list is in the sheet, which gives way to the plan once something is picked.
      await at('Furnish').tap();await p.locator('#catalog button').first().waitFor();const pick=p.locator('#catalog button',{hasText:'Armchair'}).first();await pick.scrollIntoViewIfNeeded();await pick.tap();if(phone)assert.equal(await at('sheet').getAttribute('aria-expanded'),'false');
      const count=()=>p.locator('#drawing [data-furniture]').count(),had=await count();await swipe(await point(6000,3000),0,30);assert.equal(await count(),had,'a swipe places nothing');await tap(6000,2600);assert.equal(await count(),had+1);
      await at('cancel').tap();assert.equal(await count(),had);
      if(phone){await open(true);await at('furniture-close').tap();}else await at('furniture-close').tap();
      // 3D and back, with the sheet closed over the picture.
      await at('model').tap();await p.locator('#scene canvas').waitFor();const scene=await p.locator('#scene canvas').boundingBox();assert.ok(scene.height>viewport.height*.6);await at('plan').tap();
      await planMenu(p,'menu-help');assert.ok(await at('guide-help').isVisible());await p.locator('#guide-help .close').tap();
      // Banyan has rooms that are too small for a readable name. Such a name waits until someone zooms in.
      await at('new').tap();await p.getByRole('radio',{name:/Banyan/}).check();await at('confirm').tap();await saved();
      const shown=()=>p.locator('#drawing .label').evaluateAll(all=>all.filter(one=>Number(getComputedStyle(one).opacity)>.5).map(one=>one.querySelector('text').getBoundingClientRect().height)),few=await shown();
      assert.ok(few.length>=3&&few.every(height=>height>=8.5),few.join());for(let i=0;i<8;i++)await at('in').tap();await drawn();assert.ok((await shown()).length===await p.locator('#drawing .label').count(),'zoomed in, every name is there');
      assert.deepEqual(errors,[]);console.log(name,'passed',browser.version());
    }catch(error){console.error(name,await at('hint').textContent().catch(()=>''),await at('error').textContent().catch(()=>''));await p.screenshot({path:`${require('node:os').tmpdir()}/ads-ux/fail-${name}.png`}).catch(()=>{});throw error;}finally{await context.close();}
  }
};
