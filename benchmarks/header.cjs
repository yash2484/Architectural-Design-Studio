// The top bar. The view switch is in the middle of the window whatever the plan is called, nothing overlaps, and Files works with the keyboard.
const assert=require('node:assert/strict');
const {filesMenu,opened}=require('./visitor.cjs');

module.exports=async(browser,url)=>{
  for(const hasTouch of [false,true]){
    const context=await browser.newContext({viewport:{width:1440,height:800},hasTouch}),p=await context.newPage(),errors=[];
    p.on('pageerror',e=>errors.push(e.message));p.setDefaultTimeout(10000);
    try{
      await p.goto(url);await opened(p);
      // Letters are wider on some computers.
      for(const spacing of ['normal','.06em'])for(const name of ['Hut','A very long name for the second plan of our summer home'])for(const width of [1920,1440,1280,1181,1180,1051,1050,901,900,820,768,741,740,430,390,360]){
        await p.setViewportSize({width,height:800});
        const {middle,boxes,wide}=await p.evaluate(([name,spacing])=>{
          document.querySelector('#project').selectedOptions[0].textContent=name;
          document.querySelector('header').style.letterSpacing=spacing;
          for(const one of document.querySelectorAll('header button,header select'))one.style.letterSpacing=spacing;
          const {left,right}=document.querySelector('.modes').getBoundingClientRect();
          return {middle:(left+right)/2,wide:document.documentElement.scrollWidth,boxes:[...document.querySelectorAll('header :is(select,button,small)')].filter(one=>one.offsetParent).map(one=>{const {left,right,top,bottom}=one.getBoundingClientRect();return {id:one.id,left,right,top,bottom};})};
        },[name,spacing]);
        const where=`at ${width} px${hasTouch?' with touch':''}, letters ${spacing}, “${name.slice(0,9)}”`;
        assert.ok(Math.abs(middle-width/2)<=1,`the switch is ${middle-width/2} px off the middle ${where}`);
        assert.ok(boxes.some(one=>one.id==='take-out')&&boxes.some(one=>one.id==='files'),`Files and Export are in sight ${where}`);
        assert.equal(boxes.some(one=>one.id==='help'),width>900,`Help is in sight above 900 px only, ${where}`);
        assert.ok(wide<=width,`no sideways scroll ${where}`);
        for(const [i,a] of boxes.entries()){
          assert.ok(a.left>=0&&a.right<=width,`${a.id} is in the window ${where}`);
          if(a.id==='project')assert.ok(a.right-a.left>=40,`the name has ${a.right-a.left} px ${where}`);
          for(const b of boxes.slice(i+1))assert.ok(a.right<=b.left+.5||b.right<=a.left+.5||a.bottom<=b.top+.5||b.bottom<=a.top+.5,`${a.id} and ${b.id} are apart ${where}`);
        }
      }
      // The menu is whole and nothing lies over it, in a wide window and on a phone.
      for(const width of [1440,901,390,360]){
        await p.setViewportSize({width,height:800});await p.locator('#files').click();
        assert.deepEqual(await p.locator('#files-menu').evaluate(menu=>[...menu.querySelectorAll('button')].filter(one=>{const r=one.getBoundingClientRect();return r.left<0||r.right>innerWidth||r.bottom>innerHeight||[r.left+3,r.right-3].some(x=>document.elementFromPoint(x,r.y+r.height/2)!==one);}).map(one=>one.id)),[],`the menu is whole at ${width} px`);
        await p.keyboard.press('Escape');
      }
      if(hasTouch)continue;
      await p.reload();await opened(p);await p.setViewportSize({width:1280,height:800});
      // The arrows say what they do and with which keys, to the mouse and to the keyboard, also before there is anything to undo.
      const tip=p.locator('#undo .tip');
      assert.ok(await tip.isHidden());await p.mouse.move(...await p.locator('#undo').evaluate(b=>{const r=b.getBoundingClientRect();return [r.x+9,r.y+9];}));
      assert.ok(await tip.isVisible());assert.equal(await tip.innerText().then(t=>t.replace(/\s+/g,' ')),'Undo Ctrl + Z');
      assert.ok(await tip.evaluate(t=>{const r=t.getBoundingClientRect();t.style.pointerEvents='auto';const on=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);t.style.pointerEvents='';return t.contains(on);}),'nothing covers the words');
      await p.mouse.move(640,500);assert.ok(await tip.isHidden());
      await p.locator('#element').selectOption('partition');await p.locator('#delta').fill('100');await p.keyboard.press('Enter');await p.getByText('Saved locally',{exact:true}).waitFor();
      await p.locator('#plan-options').focus();await p.keyboard.press('Tab');
      assert.equal(await p.evaluate(()=>document.activeElement.id),'undo');assert.ok(await tip.isVisible());
      // A press takes the words off the drawing. They come back with the pointer.
      await p.locator('#undo').click();assert.ok(await tip.isHidden());await p.mouse.move(640,500);await p.locator('#undo').hover({force:true});assert.ok(await tip.isVisible());await p.mouse.move(640,500);
      // Pressed with the keyboard until nothing is left to undo, the first visit of the pointer shows them again.
      await p.locator('#redo').click();await p.mouse.move(640,500);await p.locator('#undo').focus();await p.keyboard.press('Enter');assert.ok(await p.locator('#undo').isDisabled());
      await p.locator('#undo').hover({force:true});assert.ok(await tip.isVisible(),'the words are back at once');await p.mouse.move(640,500);
      // Files opens, moves on and closes with the keyboard, and gives the focus back.
      const files=p.getByRole('button',{name:'Files',exact:true}),menu=p.locator('#files-menu'),focused=()=>p.evaluate(()=>document.activeElement.id);
      await files.focus();await p.keyboard.press('Enter');assert.ok(await menu.isVisible());
      assert.deepEqual(await menu.getByRole('button').allInnerTexts(),['Import floor plan…','Open Studio backup…','Download project','Recover saved copies…']);
      await p.keyboard.press('Tab');assert.equal(await focused(),'import-plan');
      await p.keyboard.press('Escape');assert.ok(await menu.isHidden());assert.equal(await focused(),'files');
      await p.keyboard.press('Enter');await p.keyboard.press('Tab');await p.keyboard.press('Enter');
      await p.getByRole('dialog',{name:'Import a floor plan'}).waitFor();await p.keyboard.press('Escape');assert.equal(await focused(),'files');
      await filesMenu(p,'backup');assert.ok(await p.locator('#upload').isVisible());await p.locator('#close').click();
      await filesMenu(p,'recover');await p.getByText('There are none.').waitFor();assert.ok(await p.locator('#upload').isHidden());await p.locator('#close').click();
      const [file]=await Promise.all([p.waitForEvent('download'),filesMenu(p,'download')]);assert.equal(file.suggestedFilename(),'plan-studio.json');
      assert.ok(await p.locator('#take-out').isVisible());
      assert.deepEqual(errors,[]);
    }finally{await context.close();}
  }
};
