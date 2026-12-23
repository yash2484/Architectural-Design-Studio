// Isolated browser profile. Times a complete save and a reload to interactive controls.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const url=new URL('/workspace.html',process.argv[2]||'http://127.0.0.1:5199').href;
const p95=values=>values.sort((a,b)=>a-b)[Math.ceil(.95*values.length)-1];
(async()=>{
  const browser=await chromium.launch({executablePath:chromium.executablePath()});
  try{
    const page=await browser.newPage({viewport:{width:1440,height:900}});
    await page.goto(url);
    const input=page.locator('#delta');
    const saves=[],reopens=[];
    for(let i=0;i<35;i++){
      await input.fill(i%2?'-10':'10');
      const ms=await page.evaluate(async()=>{
        const saved=document.getElementById('saved');
        const start=performance.now();
        document.getElementById('apply').click();
        if(saved.textContent!=='Saving…')throw new Error('Save did not start');
        while(saved.textContent==='Saving…'&&performance.now()-start<5000)await new Promise(resolve=>requestAnimationFrame(resolve));
        if(saved.textContent!=='Saved locally')throw new Error('Save not acknowledged');
        return performance.now()-start;
      });
      const start=performance.now();
      await page.reload();await input.waitFor();
      const elapsed=performance.now()-start;
      assert.ok(await page.locator('#undo').isEnabled());
      if(i>=5){saves.push(ms);reopens.push(elapsed);}
    }
    console.log(browser.version(),saves.length,'saves p95 ms',p95(saves).toFixed(1),'reload p95 ms',p95(reopens).toFixed(1));
  }finally{await browser.close();}
})();
