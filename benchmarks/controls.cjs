const assert=require('node:assert/strict');
const {opened,sheet}=require('./visitor.cjs');

module.exports=async(browser,url)=>{
  for(const width of [1280,390]){
    const phone=width===390,context=await browser.newContext({viewport:{width,height:phone?844:800},hasTouch:phone,isMobile:phone});
    try{
      const p=await context.newPage(),at=id=>p.locator(`#${id}`);
      p.setDefaultTimeout(6000);
      await p.goto(url);await opened(p);
      const project=await at('project').boundingBox(),undo=await at('undo').boundingBox();
      assert.ok(undo.x>=project.x+project.width&&undo.y<project.y+project.height);
      await sheet(p);await at('element').selectOption('door-1');await sheet(p,false);
      const label=p.locator('[data-field="width"]'),size=at('inline-size');
      if(phone)await label.tap();else await label.dblclick();
      assert.equal(await size.evaluate(e=>e.value.slice(e.selectionStart,e.selectionEnd)),'900');
      await size.fill('800');await size.press('Escape');assert.equal(await at('width').inputValue(),'900');
      await label.click();await size.fill('800');await size.press('Enter');
      assert.equal(await at('width').inputValue(),'800');await p.keyboard.press('Control+z');
      assert.equal(await at('width').inputValue(),'900');await at('redo').click();
      assert.equal(await at('width').inputValue(),'800');
      await at('Colours').click();await sheet(p);await at('element').selectOption('living');
      const finish=p.locator('#finishes input:not(:checked)').first(),value=await finish.inputValue();
      await finish.click();assert.ok(await p.locator(`#finishes input[value="${value}"]:checked`).count());
      if(phone){const canvas=await at('drawing').boundingBox(),panel=await p.locator('aside').boundingBox();assert.ok(canvas.height>160&&canvas.y+canvas.height<=panel.y+1);}
      if(process.env.SHOTS)await p.screenshot({path:`${process.env.SHOTS}/controls-${width}.png`});
    }finally{await context.close();}
  }
};
