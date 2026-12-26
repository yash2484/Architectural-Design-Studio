import {analyze} from '../../packages/plan/engine.ts';
import {SIDES,type Answer,type Brief,type Option,type RoomKey,type Side} from '../../packages/layout/brief.ts';
import {escapeText} from '../plan/drawing.ts';
import {frameOf,mapMarkup} from '../walk-map.ts';
import {metres} from './begin.ts';
import {briefOf,told,USUAL,wantsOf,type Field,type Wants} from './wants.ts';
import type {Search} from './suggest.worker.ts';

const SIDE:Readonly<Record<Side,string>>={north:'North, the top of the plan',east:'East, on the right',south:'South, at the bottom',west:'West, on the left'};
const ROOMS:readonly (readonly [RoomKey,string])[]=[['living','Living room'],['kitchen','Kitchen'],['bedroom-1','Main bedroom'],['bedroom-2','Bedroom 2'],['bedroom-3','Bedroom 3'],['bath','Bathroom'],['hall','Hall']];
/** The questions with the fields that each one holds, so that a wrong answer opens its own question. */
const STEPS:readonly {readonly title:string;readonly about:string;readonly fields:readonly Field[]}[]=[
  {title:'How large is the home?',about:'Measure outside, from wall to wall. North is the top of the plan.',fields:['width','depth']},
  {title:'Which rooms do you need?',about:'A living room with a dining place and one bathroom are always included.',fields:['bedrooms','kitchen']},
  {title:'Where is the front door?',about:'Say also where another home or a corridor is. There are no windows on that side.',fields:['entry','neighbours']},
  {title:'Anything else you would like?',about:'You can leave all of this empty.',fields:['outlook','together','bath','door','living','main']},
];
const choice=(name:string,value:string,text:string,type='radio')=>`<label class="pick"><input type="${type}" name="${name}" value="${value}"><span>${text}</span></label>`;
const QUESTIONS=[
  `<div class="pair"><label>Width, west to east (m)<input name="width" inputmode="decimal" autocomplete="off"></label><label>Depth, north to south (m)<input name="depth" inputmode="decimal" autocomplete="off"></label></div>`,
  `<fieldset><legend>Bedrooms</legend><div class="picks">${choice('bedrooms','2','2 bedrooms')}${choice('bedrooms','3','3 bedrooms')}</div></fieldset>
   <fieldset><legend>Kitchen</legend><div class="picks">${choice('kitchen','open','Open to the living room')}${choice('kitchen','separate','A room of its own')}</div></fieldset>`,
  `<fieldset><legend>Front door</legend><div class="picks">${SIDES.map(side=>choice('entry',side,SIDE[side])).join('')}</div></fieldset>
   <fieldset><legend>Another home or a corridor</legend><div class="picks">${SIDES.map(side=>choice('neighbours',side,SIDE[side].split(',')[0] as string,'checkbox')).join('')}</div></fieldset>`,
  `<fieldset><legend>Wishes. A layout says which ones it misses.</legend><div class="picks">${choice('together','yes','Bedrooms next to each other','checkbox')}${choice('bath','yes','Main bedroom next to the bathroom','checkbox')}${choice('door','yes','Door between kitchen and living room','checkbox')}</div>
   <label>Living room looks to the<select name="outlook"><option value="">No preference</option>${SIDES.map(side=>`<option value="${side}">${SIDE[side].split(',')[0]}</option>`).join('')}</select></label></fieldset>
   <fieldset><legend>Smallest floor area. Every layout keeps to it.</legend><div class="pair"><label>Living room (m²)<input name="living" inputmode="decimal" autocomplete="off" placeholder="Any"></label><label>Main bedroom (m²)<input name="main" inputmode="decimal" autocomplete="off" placeholder="Any"></label></div></fieldset>`,
];
const NOTE='Concept only · verify dimensions and consult a qualified professional';
const area=(mm2:number)=>`${(mm2/1e6).toFixed(1)} m²`,list=(name:string,all:readonly string[])=>all.length?`<ul class="${name}">${all.map(one=>`<li>${escapeText(one)}</li>`).join('')}</ul>`:'';

/** The outline with its front door and neighbours, drawn while someone answers. */
export function outline({width,depth,entry,neighbours}:Wants){
  const w=metres(width),d=metres(depth);
  if(!w||!d||Math.max(w,d)>30_000||Math.max(w/d,d/w)>8)return '';
  const scale=Math.min(190/w,96/d),W=w*scale,D=d*scale,x=(260-W)/2,y=(150-D)/2;
  const band:Readonly<Record<Side,string>>={north:`M${x} ${y-13}h${W}v10h${-W}z`,south:`M${x} ${y+D+3}h${W}v10h${-W}z`,west:`M${x-13} ${y}h10v${D}h-10z`,east:`M${x+W+3} ${y}h10v${D}h-10z`};
  const door:Readonly<Record<Side,string>>={north:`M${x+W/2-9} ${y}h18`,south:`M${x+W/2-9} ${y+D}h18`,west:`M${x} ${y+D/2-9}v18`,east:`M${x+W} ${y+D/2-9}v18`};
  return `<svg viewBox="0 0 260 150" role="img" aria-label="Outline of ${w/1000} by ${d/1000} metres, front door in the ${entry}${neighbours.length?`, another home in the ${neighbours.join(' and ')}`:''}"><path class="beside" d="${neighbours.map(side=>band[side]).join('')}"/><path class="shell" d="M${x} ${y}h${W}v${D}h${-W}z"/><path class="door" d="${door[entry]}"/><text x="130" y="${y+D/2+4}">${(w*d/1e6).toFixed(0)} m²</text><g class="north"><path d="M18 34V14M13 20l5-6 5 6"/><text x="18" y="46">N</text></g></svg>`;
}

function card({plan,family,areas,tradeoffs,missed}:Option,i:number){
  const view=analyze(plan),frame=frameOf(view),name=escapeText(family.charAt(0).toUpperCase()+family.slice(1));
  const rooms=ROOMS.flatMap(([key,room])=>areas[key]===undefined?[]:[`<div><dt>${room}</dt><dd>${area(areas[key])}</dd></div>`]).join('');
  return `<li class="option"><div class="drawn">${frame?`<svg viewBox="${frame.left} ${frame.top} ${frame.width} ${frame.height}" role="img" aria-label="Furnished plan ${i+1}: ${name}">${mapMarkup(plan,view)}</svg>`:''}</div>
    <h2>Layout ${i+1}<small>${name}</small></h2>${list('tradeoffs',tradeoffs)}${missed.length?`<h3>Not as you wished</h3>${list('missed',missed)}`:''}<dl>${rooms}</dl><button type="button" class="primary" data-option="${i}">Open this layout</button></li>`;
}

/**
 * Asks for a home in four short questions and shows what the search answers. `open` gets the layout that someone picks. The
 * answers and layouts stay until the page is closed, so that somebody can come back for another one.
 */
export function mountSuggest(dialog:HTMLDialogElement,open:(option:Option)=>void){
  dialog.innerHTML=`<form novalidate><div class="top"><small class="step"></small><button type="button" class="close">Close</button></div>
    <h1 id="suggest-title" tabindex="-1"></h1><p class="about"></p>
    <div class="asked"><div class="outline"></div>${QUESTIONS.map(one=>`<div class="question">${one}</div>`).join('')}</div>
    <div class="found"></div><p class="problem" role="alert"></p><p class="busy" role="status"></p>
    <div class="steps"><button type="button" class="back">Back</button><button type="button" class="more">Other layouts</button><button type="submit" class="primary next">Next</button></div><small class="note">${NOTE}</small></form>`;
  const part=<T extends HTMLElement=HTMLElement>(name:string)=>dialog.querySelector(`.${name}`) as T;
  const form=dialog.querySelector('form') as HTMLFormElement,title=dialog.querySelector('h1') as HTMLElement,questions=[...dialog.querySelectorAll<HTMLElement>('.question')];
  const back=part<HTMLButtonElement>('back'),more=part<HTMLButtonElement>('more'),next=part<HTMLButtonElement>('next');
  const last=STEPS.length-1;
  let step=0,seed=1,answer:Answer|undefined,asked:Brief|undefined,worker:Worker|undefined;
  const all=(name:string)=>[...form.querySelectorAll<HTMLInputElement>(`[name="${name}"]`)];
  const chosen=(name:string)=>all(name).filter(one=>one.checked).map(one=>one.value),text=(name:string)=>all(name)[0]?.value??'';
  const wants=():Wants=>({
    width:text('width'),depth:text('depth'),bedrooms:chosen('bedrooms')[0]==='3'?3:2,kitchen:chosen('kitchen')[0]==='separate'?'separate':'open',
    entry:chosen('entry')[0] as Side,neighbours:chosen('neighbours') as Side[],outlook:text('outlook') as Side|'',
    together:chosen('together').length>0,bath:chosen('bath').length>0,door:chosen('door').length>0,living:text('living'),main:text('main'),
  });
  const fill=(from:Wants)=>{for(const [name,value] of Object.entries(from))for(const one of all(name)){
    if(one.type==='radio'||one.type==='checkbox')one.checked=Array.isArray(value)?value.includes(one.value):value===true||String(value)===one.value;
    else one.value=String(value);
  }};
  const stop=()=>{worker?.terminate();worker=undefined;part('busy').textContent='';next.disabled=more.disabled=false;};
  const draw=()=>{
    const now=wants();part('outline').innerHTML=outline(now);
    // Only a kitchen with its own walls has a door to the living room.
    (all('door')[0]?.closest('label') as HTMLElement).hidden=now.kitchen==='open';
  };
  /** Shows a question, or the answer once there is one. `focus` puts the reader at its title. */
  function show(focus=true){
    const found=answer;
    dialog.classList.toggle('answered',!!found);
    questions.forEach((one,i)=>{one.hidden=!!found||i!==step;});
    part('asked').hidden=!!found;part('found').hidden=!found;part('problem').textContent='';
    back.textContent=found?'Change the answers':'Back';back.hidden=!found&&!step;more.hidden=found?.kind!=='options';next.hidden=!!found;
    next.textContent=step===last?'Find layouts':'Next';
    if(found)tell(found);
    else{const {title:heading,about}=STEPS[step] as typeof STEPS[number];title.textContent=heading;part('about').textContent=about;part('step').textContent=`Suggest a layout · ${step+1} of ${STEPS.length}`;draw();}
    if(focus){title.focus();dialog.scrollTop=0;}
  }
  function tell(found:Answer){
    const box=part('found');box.innerHTML='';part('step').textContent='Suggest a layout';part('about').textContent=asked?told(asked):'';
    if(found.kind==='options'){
      const {length}=found.options;title.textContent=length===1?'One layout that fits':`${length} layouts that fit`;
      box.innerHTML=`<ol class="options">${found.options.map(card).join('')}</ol>`;
    }else if(found.kind==='impossible'){title.textContent='This cannot fit';box.innerHTML=`<p>${escapeText(found.because)}</p>`;}
    else if(found.kind==='none'){
      title.textContent='No layout found';
      box.innerHTML=`<p>None of the ${found.tried.toLocaleString('en')} arrangements that were tried keeps to every rule. There can still be one that the search does not know.</p>${found.easier?`<p>One change does have a layout: <b>${escapeText(found.easier.change)}</b></p><button type="button" class="primary easier">Use this change</button>`:''}`;
    }else{title.textContent='The search cannot use this yet';box.innerHTML=list('problems',found.problems.map(({message})=>message));}
  }
  function search(brief:Brief){
    stop();asked=brief;part('problem').textContent='';part('busy').textContent='Looking for layouts …';next.disabled=more.disabled=true;
    const mine=new Worker(new URL('./suggest.worker.ts',import.meta.url),{type:'module'});worker=mine;
    const failed=()=>{if(worker!==mine)return;stop();part('problem').textContent='The search stopped because of an error. Please try again.';};
    mine.onerror=failed;
    mine.onmessage=({data}:MessageEvent<Answer>)=>{if(worker!==mine)return;stop();answer=data;try{show();}catch{answer=undefined;show();failed();}};
    mine.postMessage({brief,seed} satisfies Search);
  }
  form.onsubmit=e=>{
    e.preventDefault();
    if(worker||answer)return;
    const brief=briefOf(wants());
    if('problem' in brief){
      const at=STEPS.findIndex(({fields})=>fields.includes(brief.field));
      // A question further on can wait until someone gets there.
      if(at<=step){step=at;show(false);part('problem').textContent=brief.problem;all(brief.field)[0]?.focus();return;}
    }
    if(step<last){step++;show();return;}
    if(!('problem' in brief)){seed=1;search(brief);}
  };
  form.oninput=draw;
  back.onclick=()=>{stop();if(answer)answer=undefined;else step--;show();};
  more.onclick=()=>{if(asked){seed++;search(asked);}};
  part('close').onclick=()=>dialog.close();
  dialog.addEventListener('close',stop);
  dialog.addEventListener('click',e=>{
    const target=e.target as Element,index=target.closest('[data-option]')?.getAttribute('data-option');
    if(answer?.kind==='none'&&answer.easier&&target.closest('.easier')){const {brief}=answer.easier;fill(wantsOf(brief));answer=undefined;show(false);search(brief);return;}
    const option=index&&answer?.kind==='options'?answer.options[Number(index)]:undefined;
    if(option){dialog.close();open(option);}
  });
  fill(USUAL);show(false);
  return {show(){dialog.showModal();title.focus();dialog.scrollTop=0;}};
}
