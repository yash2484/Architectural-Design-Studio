// An apartment in its building: the choice under Properties, the floors below in 3D, and the street in a walk. Where the walls, the landing and the railing go is in tests/apartment.test.ts.
const assert=require('node:assert/strict');
const {open,alike}=require('./scene.cjs'),{sheet}=require('./visitor.cjs'),{difference,pixels}=require('./pictures.cjs');

module.exports=async(browser,url)=>{
  await Promise.all([{viewport:{width:1280,height:800},reducedMotion:'reduce'},{viewport:{width:390,height:844},reducedMotion:'reduce',hasTouch:true}].map(options=>one(browser,url,options)));
};
/** How much of a picture is black or nearly. */
const dark=picture=>{const {width,height,channels,data}=pixels(picture);let count=0;for(let i=0;i<data.length;i+=channels)if(data[i]+data[i+1]+data[i+2]<36)count++;return count/(width*height);};
async function one(browser,url,options){
  let seen=0;const errors=[],it=await open(browser,url,'willow',options,errors),{p,at,push,exact,context}=it,narrow=options.viewport.width<900;
  const canvas=p.locator('#scene canvas'),still=()=>p.evaluate(()=>window.rest(200)),shot=()=>canvas.screenshot({style:'#walk-bar,#walk-map,#zoom,#touch-guide,#walk-stick{visibility:hidden!important}'});
  const differs=(a,b,message,least=2000)=>{const {count}=difference(a,b,6);assert.ok(count>least,`${message}: only ${count} pixels differ`);};
  /** Every picture of the street that the page has asked for, by its time of day. */
  const asked=[];p.on('request',request=>{const hour=/\/(day|evening)-[np][xyz]/.exec(request.url())?.[1];if(hour)asked.push(hour);});
  const count=hour=>asked.filter(one=>one===hour).length,home=name=>p.getByRole('radio',{name,exact:true});
  const arrived=async hour=>{for(let i=0;i<120&&count(hour)<6;i++)await p.waitForTimeout(250);assert.equal(count(hour),6,`six pictures for the ${hour}`);await p.waitForLoadState('networkidle');await still();};
  const walk=async()=>{await push('walk');await at('walk-bar').waitFor();await still();},leave=async()=>{await push('walk-end');await still();};
  /** Out of the front door, and turned away from the home by the same drags every time. */
  const outside=async()=>{
    await at('walk-room').selectOption({label:'Outside'});await still();
    const box=await canvas.boundingBox(),y=box.y+box.height/2;
    for(let i=0;i<(narrow?4:2);i++){await p.mouse.move(box.x+box.width-20,y);await p.mouse.down();await p.mouse.move(box.x+20,y,{steps:3});await p.mouse.up();}
    await still();if(process.env.SHOTS)await p.screenshot({path:`${process.env.SHOTS}/apartment-${options.viewport.width}-${++seen}.png`});return shot();
  };
  try{
    // A house stands on level ground, and nothing of the street is loaded for it.
    await sheet(p);assert.ok(await home('A house').isChecked());await sheet(p,false);
    await push('model');await canvas.waitFor();await still();const house=await shot();
    await walk();const plain=await outside();assert.deepEqual(asked,[],'a house loads no street');await leave();

    // The pictures of bricks, stone and paving do not arrive until later.
    await p.route(/\/(brick|stone|paving)-/,route=>route.abort());

    // One click makes it an apartment. It is saved with the plan, and one Undo takes it back.
    await sheet(p);const label=p.locator('label',{has:home('An apartment')});
    if(narrow){const box=await label.boundingBox();assert.ok(box.height>=44,`the choice is ${box.height} high`);}
    await label.scrollIntoViewIfNeeded();await label.click();assert.equal((await exact()).home,'apartment');assert.ok(await home('An apartment').isChecked());
    await sheet(p,false);await still();const building=await shot();differs(house,building,'the floors below');
    await push('undo');assert.equal((await exact()).home,undefined);assert.ok(await p.locator('input[name=home][value=house]').isChecked(),'the choice follows Undo');await still();const again=await shot();
    // On a phone the line that tells what was undone takes some of the picture, so there only pictures with that line are compared.
    if(!narrow)alike(house,again,'a house again');
    await push('redo');assert.equal((await exact()).home,'apartment');await still();const second=await shot();if(!narrow)alike(building,second,'an apartment again');
    await push('undo');await still();alike(again,await shot(),'a house after a second Undo');await push('redo');await still();alike(second,await shot(),'an apartment after a second Redo');assert.deepEqual(asked,[],'the street waits for a walk');const chosen=await exact();

    // Without its pictures the walk goes on under a plain sky, and the next one has the street.
    await p.route(/\/day-[np][xyz]/,route=>route.abort());await walk();
    await at('walk-room').selectOption({label:'Outside'});await still();const unbuilt=await shot(),black=dark(unbuilt);assert.ok(black<0.05,`without their pictures ${Math.round(black*100)}% of the walls are black`);
    const bare=await outside();await p.waitForTimeout(500);await leave();
    await p.unroute(/\/day-[np][xyz]/);await p.unroute(/\/(brick|stone|paving)-/);asked.length=0;await walk();await arrived('day');
    await at('walk-room').selectOption({label:'Outside'});await still();differs(unbuilt,await shot(),'the bricks are asked for again');const street=await outside();
    differs(bare,street,'the street');differs(plain,street,'the landing');assert.equal(count('evening'),0,'the evening waits until somebody asks for it');

    // Nobody walks off the landing: whoever keeps walking at the street ends up at the railing or in a corner, and stays there.
    await canvas.focus();const ahead=async time=>{await p.keyboard.down('w');await p.waitForTimeout(time);await p.keyboard.up('w');await still();return shot();};
    let railing=await ahead(3000),stands=false;
    for(let i=0;i<20&&!stands;i++){const next=await ahead(2000);stands=difference(railing,next,6).count===0;railing=next;}
    assert.ok(stands,'the walk comes to a stop');assert.equal(await at('walk-room').inputValue(),'','still outside');alike(railing,await ahead(500),'the railing holds');

    // The evening has pictures of its own, and the day comes back as it was without loading anything.
    await push('walk-evening');await arrived('evening');const evening=await shot();differs(railing,evening,'the evening');
    await push('walk-evening');await still();alike(railing,await shot(),'the day again');assert.equal(asked.length,12,'nothing is loaded twice');

    // What was on the graphics card when its context is lost comes back.
    await canvas.evaluate(node=>{const gl=node.getContext('webgl2').getExtension('WEBGL_lose_context');window.lose=gl;gl.loseContext();});
    await p.waitForFunction(()=>document.querySelector('#scene canvas').dataset.sceneState==='lost');await p.evaluate(()=>window.lose.restoreContext());
    await p.waitForFunction(()=>document.querySelector('#scene canvas').dataset.sceneState==='ready');
    if(await at('walk-bar').isHidden()){await push('model');await still();await walk();}
    await still();differs(plain,await outside(),'the street after a lost context');

    // Walking in and out keeps nothing more on the graphics card.
    await leave();await walk();await leave();const held=await p.evaluate(()=>({...window.live}));for(let i=0;i<3;i++){await walk();await leave();}
    assert.deepEqual(await p.evaluate(()=>({...window.live})),held,'walks leave nothing behind');
    assert.deepEqual(await exact(),chosen,'a walk changes nothing');
    assert.deepEqual(errors,[]);console.log(options.viewport.width,'apartment passed',browser.version());
  }finally{await context.close();}
}
