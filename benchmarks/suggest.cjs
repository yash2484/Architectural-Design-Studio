// Suggested layouts, from the questions to a home that can be edited, with every kind of answer. Called by workspace.cjs.
const assert=require('node:assert/strict');
const {opened,planMenu,sheet}=require('./visitor.cjs');

module.exports=async(browser,url)=>{
  await Promise.all([['laptop',{viewport:{width:1280,height:800}}],['phone',{viewport:{width:390,height:844},hasTouch:true,isMobile:true}]].map(async([name,options])=>{
    const errors=[],context=await browser.stranger(options),p=await context.newPage(),at=id=>p.locator(`#${id}`),press=options.hasTouch?'tap':'click';p.setDefaultTimeout(15000);p.on('pageerror',e=>errors.push(e.message));
    const form=at('suggest'),title=()=>form.locator('h1').textContent(),next=form.locator('.next'),field=(name,value)=>form.locator(`[name=${name}]${value?`[value="${value}"]`:''}`),step=()=>form.locator('.step').textContent();
    const saved=()=>p.getByText('Saved locally',{exact:true}).waitFor(),names=()=>p.locator('#project option').allTextContents(),problem=()=>form.locator('.problem').textContent(),focus=()=>p.evaluate(()=>document.activeElement.name||document.activeElement.id);
    /** From the first question with these numbers to the answer. */
    const ask=async(width,depth,change=async()=>{})=>{await field('width').fill(width);await field('depth').fill(depth);await next[press]();await change();for(let i=0;i<3;i++)await next[press]();await p.locator('#suggest.answered').waitFor();};
    const drawings=()=>form.locator('.drawn svg').evaluateAll(all=>all.map(one=>one.innerHTML)),further=async()=>{await form.locator('.more')[press]();await p.waitForFunction(()=>!document.querySelector('#suggest .more').disabled);};
    const again=async()=>{await form.locator('.back')[press]();while(await form.locator('.back').isVisible())await form.locator('.back')[press]();};
    try{
      // The first screen leads to the questions. Answers that do not work are told beside them.
      await p.goto(url);await opened(p);await p.locator('[data-start=suggest]')[press]();assert.equal(await title(),'How large is the home?');assert.match(await step(),/1 of 4/);assert.equal(await focus(),'suggest-title');
      assert.ok(await form.evaluate(node=>node.scrollWidth<=node.clientWidth),'nothing is cut off');assert.ok(!await form.locator('.more').isVisible());
      await field('width').fill('110');await next[press]();assert.equal(await problem(),'The width has to be between 4 and 30 m.');assert.equal(await focus(),'width');
      await field('width').fill('11');await field('width').press('Enter');assert.equal(await title(),'Which rooms do you need?','Enter goes on');
      await next[press]();for(const side of ['north','east','south','west'])await field('neighbours',side).check();await next[press]();assert.match(await problem(),/Leave at least one side free/);
      for(const side of ['north','east','south'])await field('neighbours',side).uncheck();assert.match(await form.locator('.outline svg').getAttribute('aria-label'),/11 by 8 metres, front door in the south, another home in the west/);
      await next[press]();assert.ok(!await field('door').isVisible(),'an open kitchen has no door');await field('outlook').selectOption('west');await next[press]();assert.match(await problem(),/cannot look west/);await field('outlook').selectOption('');await field('bath').check();
      const started=Date.now();await next[press]();await p.locator('#suggest.answered').waitFor();const took=Date.now()-started;assert.ok(took<4000,`${took} ms`);

      // Up to three layouts with a picture, their consequences and their areas.
      const cards=form.locator('.option'),count=await cards.count();assert.ok(count>=2&&count<=3);assert.match(await title(),new RegExp(`^${count} layouts that fit$`));assert.equal(await focus(),'suggest-title');
      for(const card of await cards.all()){assert.ok(await card.locator('.drawn .walls').count());assert.ok(await card.locator('.tradeoffs li').count());assert.match(await card.innerText(),/Main bedroom\s+\d+\.\d m²/);}
      assert.ok(!await next.isVisible());assert.match(await form.innerText(),/verify dimensions and consult a qualified professional/);assert.ok(await form.evaluate(node=>node.scrollWidth<=node.clientWidth),'nothing is cut off');
      // The example that nobody touched gives way to the chosen layout, which behaves like any plan.
      const living=/Living room\s+(\d+\.\d) m²/.exec(await cards.first().innerText())[1];await cards.first().getByRole('button',{name:'Open this layout'})[press]();await saved();
      assert.deepEqual(await names(),['Suggested home']);assert.ok(await form.isHidden());await sheet(p);assert.equal(Number(/Living room\s+(\d+\.\d+) m²/.exec(await at('areas').innerText())[1]).toFixed(1),living);
      const sofa=await at('element').locator('option',{hasText:/^Sofa/}).first().getAttribute('value');await at('element').selectOption(sofa);await p.locator('[data-remove]')[press]();await saved();assert.equal(await at('element').locator(`option[value="${sofa}"]`).count(),0);await at('undo')[press]();await saved();await sheet(p,false);

      // The layouts are still there under New plan, and another one becomes a plan beside the first.
      await at('new')[press]();await at('ask')[press]();assert.equal(await cards.count(),count);
      // More layouts come below the ones that are there, and none of them comes twice.
      const before=await drawings();await further();const grown=await drawings();assert.ok(grown.length>count);assert.deepEqual(grown.slice(0,count),before);assert.equal(new Set(grown).size,grown.length);assert.match(await title(),new RegExp(`^${grown.length} layouts`));assert.equal(await p.evaluate(()=>document.activeElement.dataset.option),String(count),'the first new one has the focus');
      await cards.nth(1).getByRole('button')[press]();await saved();assert.deepEqual(await names(),['Suggested home','Suggested home 2']);
      await p.reload();await opened(p);assert.deepEqual(await names(),['Suggested home','Suggested home 2'],'both are kept');

      // An empty plan is filled in place, as one step.
      await at('new')[press]();await at('confirm')[press]();await saved();await at('begin-suggest')[press]();
      // Impossible comes with the numbers.
      await ask('7','8.5',()=>field('bedrooms','3').check());assert.equal(await title(),'This cannot fit');assert.match(await form.locator('.found').innerText(),/at least 62\.5 m².*53\.5 m²/s);
      // Nothing found is no proof, and one change that helps can be taken over.
      await again();assert.equal(await field('width').inputValue(),'7','the answers stay');
      await ask('5.5','12',async()=>{await field('bedrooms','2').check();await next[press]();for(const side of ['east','west'])await field('neighbours',side).check();await form.locator('.back')[press]();});
      assert.equal(await title(),'No layout found');assert.match(await form.locator('.found').innerText(),/There can still be one/);await form.locator('.easier')[press]();await cards.first().waitFor();assert.doesNotMatch(await form.locator('.about').textContent(),/^5\.5 × 12 m/);
      // In the end the search says that it has no more.
      const first=await drawings();let all=first;
      for(let i=0;i<12&&await form.locator('.more').isVisible();i++){await further();all=await drawings();}
      assert.ok(await form.locator('.more').isHidden());assert.match(await form.locator('.busy').textContent(),/no further layouts/);assert.deepEqual(all.slice(0,first.length),first);assert.equal(new Set(all).size,all.length,'none comes twice');assert.match(await title(),all.length===1?/^One layout/:new RegExp(`^${all.length} layouts`));
      await cards.first().getByRole('button')[press]();await saved();assert.deepEqual(await names(),['Suggested home','Suggested home 2','Blank plan'],'the plan keeps its name');
      await at('undo')[press]();await saved();assert.ok(await at('begin').isVisible(),'one step back is the empty plan');await at('redo')[press]();await saved();

      // Closing in the middle of a search stops it, and nothing opens by itself.
      await at('new')[press]();await at('ask')[press]();await again();await field('width').fill('16');for(let i=0;i<3;i++)await next[press]();await p.evaluate(()=>{document.querySelector('#suggest .next').click();document.querySelector('#suggest .close').click();});
      await p.waitForTimeout(1500);assert.ok(await form.isHidden());await planMenu(p,'again');await p.locator('[data-start=suggest]')[press]();assert.equal(await title(),'Anything else you would like?','the question is where it was');
      await p.keyboard.press('Escape');assert.ok(await form.isHidden());assert.equal((await names()).length,3);
      // A browser that starts no worker gets an answer as well.
      await p.evaluate(()=>{window.Worker=class{constructor(){throw new Error('no worker');}};});await at('new')[press]();await at('ask')[press]();await next[press]();assert.match(await problem(),/stopped because of an error/);assert.ok(await next.isEnabled());await form.locator('.close')[press]();
      // The suggested home can be seen in 3D.
      await at('model')[press]();await p.locator('#scene canvas').waitFor();
      assert.deepEqual(errors,[]);console.log('suggest',name,`${took} ms`,'passed',browser.version());
    }catch(error){console.error('suggest',name,errors,await title().catch(()=>''),await problem().catch(()=>''));await p.screenshot({path:`${require('node:os').tmpdir()}/ads-ux/fail-suggest-${name}.png`}).catch(()=>{});throw error;}finally{await context.close();}
  }));
};
