// A reference is temporary drawing paper, never a change to the saved plan.
const assert=require('node:assert/strict');
const {opened,planMenu}=require('./visitor.cjs');

module.exports=async(browser,url)=>{
  for(const viewport of [{width:1280,height:800},{width:390,height:844}]){
    const context=await browser.newContext({viewport}),p=await context.newPage(),errors=[];
    p.on('pageerror',e=>errors.push(e.message));p.setDefaultTimeout(10000);
    const image=p.locator('#drawing #trace-image'),dialog=p.getByRole('dialog',{name:'Import a floor plan'});
    const open=()=>p.getByRole('button',{name:'Import',exact:true}).click();
    const act=name=>dialog.getByRole('button',{name,exact:true}).click();
    const upload=(type,buffer)=>dialog.getByLabel('Floor plan image').setInputFiles({name:`test.${type}`,mimeType:`image/${type}`,buffer});
    try{
      await p.goto(url);await opened(p);
      const clip={x:0,y:0,width:300,height:200},png=await p.screenshot({clip}),jpeg=await p.screenshot({clip,type:'jpeg'});
      const before=await p.locator('#lines').innerHTML();
      await open();assert.ok(await dialog.evaluate(d=>d.scrollWidth<=d.clientWidth));
      const width=dialog.getByLabel(/Real width/);
      await upload('png',png);await width.fill('0');await act('Place image');
      assert.ok(await width.evaluate(input=>!input.validity.valid));assert.equal(await image.count(),0);
      await width.fill('12000');await act('Place image');await image.waitFor();
      assert.deepEqual(await image.evaluate(el=>[el.width.baseVal.value,el.height.baseVal.value,el.nextElementSibling.id,getComputedStyle(el).pointerEvents]),[12000,8000,'floors','none']);
      const original=await image.getAttribute('href'),pixelWidth=await image.evaluate(el=>el.getBoundingClientRect().width);
      await p.locator('#in').click();assert.ok(await image.evaluate(el=>el.getBoundingClientRect().width)>pixelWidth);
      await open();await upload('png',Buffer.from('not a PNG'));await act('Replace image');
      await dialog.getByText(/readable PNG/).waitFor();
      assert.equal(await image.getAttribute('href'),original);
      await act('Hide image');assert.equal(await image.count(),0);
      await open();await act('Show image');assert.equal(await image.getAttribute('href'),original);
      await open();await act('Remove image');assert.equal(await image.count(),0);
      assert.equal(await p.locator('#lines').innerHTML(),before);assert.ok(await p.locator('#undo').isDisabled());
      await open();await upload('jpeg',jpeg);await width.fill('9000');await act('Place image');await image.waitFor();
      assert.equal(await image.getAttribute('height'),'6000');
      if(viewport.width===1280){
        await planMenu(p,'copy');await p.locator('#confirm').click();await p.locator('#dialog').waitFor({state:'hidden'});
      }else{await p.reload();await opened(p);}
      assert.equal(await image.count(),0);await open();
      assert.ok(await dialog.getByText('Remove image').isHidden());assert.deepEqual(errors,[]);
    }finally{await context.close();}
  }
};
