import {compare,type Change,type Comparison,read,type Side} from '../../packages/compare/index.ts';
import {sameHome} from '../../packages/compare/home.ts';
import type {Plan} from '../../packages/plan/model.ts';
import {escapeText} from '../plan/drawing.ts';
import type {PairHandle} from '../scene/pair.ts';
import {area,signed} from '../units.ts';
import {idsOf,isQuiet,placesOf} from './places.ts';
import {mountTwins} from './twins.ts';
import {areaRows,insteadOfList,lineOf} from './words.ts';

export type Mode='plan'|'3d';
export interface Version {readonly name:string;readonly plan:Plan}
export interface CompareHost {
  /** Every plan of the project as it is now. Compare only looks at them. */
  readonly versions:readonly Version[];
  /** The one that is open. */
  readonly active:number;
  readonly mode:Mode;
  /** Someone goes on with this plan, by its place among the versions, in the view that was shown. */
  work(index:number,mode:Mode):void;
  /** Someone with only one plan wants a second one. */
  copy():void;
}

/** More differences than this would cover the plans with marks, so there they start with the chosen one alone. */
const MANY=12;
const SIDES=['First','Second'] as const;
const icon=(d:string)=>`<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
const markup=(mode:Mode)=>`<header>
  <div class="own"><svg aria-hidden="true" class="mark" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M2 21V8L12 2l10 6v13H2Zm7 0V10h13M15 10v6h7"/></svg><h1 id="compare-title">Compare</h1></div>
  <div class="modes"><button type="button" data-mode="plan" aria-pressed="${mode==='plan'}">${icon('M4 4h16v16H4zM4 11h8V4M12 20v-5')}Plan</button><button type="button" data-mode="3d" aria-pressed="${mode==='3d'}">${icon('M12 3l8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9')}3D</button></div>
  <div class="actions"><button type="button" data-close>Close compare</button></div>
</header>`;
const body=(versions:readonly Version[])=>`<div class="both">
  <div class="stage" tabindex="0" role="group" aria-label="Both plans. Use the arrow keys to move them together, and plus and minus to zoom.">
    ${SIDES.map(side=>`<section class="pane" aria-label="${side} plan"><div class="bar"><select aria-label="${side} plan">${versions.map(({name},i)=>`<option value="${i}">${escapeText(name)}</option>`).join('')}</select><button type="button" data-work>Work on this one</button></div><div class="view"></div></section>`).join('')}
    <div class="linked"><button type="button" data-zoom="0.8" aria-label="Zoom out of both">−</button><span data-percent></span><button type="button" data-zoom="1.25" aria-label="Zoom into both">+</button><button type="button" data-fit>Fit</button></div>
  </div>
  <div class="told"><p class="problem" role="alert" hidden></p><section><h2>Rooms</h2><div class="areas"></div></section><section><h2>What is different</h2><div class="list"></div><label class="tick"><input type="checkbox" checked>Mark them in the plans</label></section><p class="sr-only" role="status"></p></div>
</div>`;
const lonely='<div class="lonely"><h2>There is only one plan in this project</h2><p>Make a copy of it and change the copy. Then you can look at both next to each other.</p><button type="button" class="primary" data-copy>Make a copy</button></div>';

/** The plan that is open and the one it was most likely made from or into, in the order of the project. */
function firstPair(versions:readonly Version[],active:number):[number,number]{
  const open=versions[active],others=versions.map((_,i)=>i).filter(i=>i!==active).reverse();
  const here=open&&read(open.plan),partner=others.find(i=>{const other=versions[i];return here&&other&&sameHome(here,read(other.plan));})??others[0]??active;
  return active<partner?[active,partner]:[partner,active];
}

/**
 * Shows two plans of a project next to each other in a window of its own. The editor under it stays as it is, and the
 * window leaves nothing behind when it closes.
 */
export function open({versions,active,mode:opened,work,copy}:CompareHost):void{
  const dialog=document.createElement('dialog');
  dialog.id='compare';dialog.setAttribute('aria-labelledby','compare-title');
  dialog.innerHTML=markup(opened)+(versions.length>1?body(versions):lonely);
  document.body.append(dialog);
  const all=<T extends HTMLElement=HTMLElement>(what:string)=>[...dialog.querySelectorAll<T>(what)];
  const one=<T extends HTMLElement=HTMLElement>(what:string)=>dialog.querySelector<T>(what) as T;
  let end=()=>{};
  dialog.addEventListener('close',()=>{end();dialog.remove();});
  one('[data-close]').onclick=()=>dialog.close();
  if(versions.length<2){
    one('.modes').remove();
    one('[data-copy]').onclick=()=>{dialog.close();copy();};
    dialog.showModal();return;
  }

  const narrow=matchMedia('(max-width:740px)'),stage=one('.stage'),panes=all('.view') as [HTMLElement,HTMLElement],selects=all<HTMLSelectElement>('select') as [HTMLSelectElement,HTMLSelectElement];
  const list=one('.list'),tick=one<HTMLInputElement>('.tick input'),problem=one('.problem'),says=one('[role=status]');
  let pair=firstPair(versions,active),mode:Mode='plan',told:Comparison,chosen:number|undefined,scene:PairHandle|undefined,asked=0;
  const twins=mountTwins(panes,{still:()=>narrow.matches,zoomed:percent=>{one('[data-percent]').textContent=`${percent}%`;}});

  const marks=(which:'a'|'b')=>told.changes.flatMap((change,row)=>{
    const shown=row===chosen||tick.checked&&!isQuiet(change);
    if(!shown)return [];
    return [{row,...placesOf(told,change,which)}];
  });
  const mark=()=>twins.mark([marks('a'),marks('b')],chosen);
  const point=()=>{
    const change:Change|undefined=chosen===undefined?undefined:told.changes[chosen];
    for(const [i,row] of all('.list button').entries())row.setAttribute('aria-pressed',String(i===chosen));
    mark();
    if(scene)scene.choose(change?[idsOf(told,change,'a'),idsOf(told,change,'b')]:[[],[]]);
    else if(change)twins.reveal([placesOf(told,change,'a').shapes.flat(),[...placesOf(told,change,'b').shapes.flat(),...placesOf(told,change,'b').was.flat()]]);
  };

  /** The panel beside the plans. It says everything that the marks say, in words. */
  const tell=()=>{
    const row=(name:string,a:number|undefined,b:number|undefined)=>{
      const size=(mm2:number|undefined)=>mm2===undefined?'None':area(mm2),by=a===undefined||b===undefined?0:b-a;
      // A difference that is too small for the last digit would read as no difference with a sign.
      const seen=area(Math.abs(by))!==area(0);
      return `<tr><th scope="row">${name}</th><td>${size(a)}</td><td>${size(b)}${seen?`<small class="${by>0?'up':'down'}">${signed(by)}${area(Math.abs(by))}</small>`:''}</td></tr>`;
    };
    const rows=areaRows(told);
    one('.areas').innerHTML=rows.length?`<table><thead><tr><th scope="col">Floor area</th><th scope="col">First</th><th scope="col">Second</th></tr></thead><tbody>${rows.map(({name,other,a,b})=>row(escapeText(name)+(other?`<small>Second: ${escapeText(other)}</small>`:''),a,b)).join('')}${row('All rooms',told.a.view.netAreaMm2,told.b.view.netAreaMm2)}</tbody></table>`:'<p>There are no rooms yet.</p>';
    const sentence=insteadOfList(told);
    list.innerHTML=sentence?`<p>${sentence}</p>`:`<ol>${told.changes.map((change,i)=>{const {text,note}=lineOf(told,change);return `<li><button type="button" aria-pressed="false"><span class="num">${i+1}</span><span>${escapeText(text)}${note?`<small>${escapeText(note)}</small>`:''}</span></button></li>`;}).join('')}</ol>`;
    all('.list button').forEach((button,i)=>{button.onclick=()=>{chosen=chosen===i?undefined:i;point();};});
  };
  const sides=():[Side,Side]=>[told.a,told.b];
  /** Shows the chosen pair everywhere. */
  const show=()=>{
    const [first,second]=pair.map(i=>versions[i]) as [Version,Version];
    told=compare(first.plan,second.plan);chosen=undefined;
    selects.forEach((select,i)=>{
      select.value=String(pair[i]);
      // One plan next to itself has nothing to tell.
      [...select.options].forEach((option,k)=>{option.disabled=k===pair[1-i];});
    });
    tick.checked=told.changes.length<=MANY;
    tell();look();
    twins.show(sides(),[first.name,second.name],told.same);mark();
    scene?.show([first.plan,second.plan],told.same);
    says.textContent=`${first.name} and ${second.name}. ${insteadOfList(told)||`${told.changes.length} ${told.changes.length>1?'differences':'difference'}.`}`;
  };
  /** What only belongs to one of the two views. */
  const look=()=>{
    for(const button of all('[data-mode]'))button.setAttribute('aria-pressed',String(button.dataset.mode===mode));
    dialog.classList.toggle('deep',mode==='3d');
    one('.tick').hidden=mode==='3d'||!told.changes.length;
    // In 3D the canvas hears the keys.
    stage.tabIndex=mode==='3d'?-1:0;
  };
  const complain=(text:string)=>{problem.textContent=text;problem.hidden=!text;};
  const flat=()=>{asked++;mode='plan';stage.removeAttribute('aria-busy');scene?.dispose();scene=undefined;twins.turn(true);look();point();};
  const deep=async()=>{
    if(mode==='3d')return;
    const request=++asked;
    complain('');mode='3d';look();stage.setAttribute('aria-busy','true');
    const mountPair=await import('../scene/pair.ts').then(({mountPair})=>mountPair,()=>undefined);
    // Plan was chosen, or compare was closed, while the 3D code was loading.
    if(request!==asked)return;
    stage.removeAttribute('aria-busy');
    if(!mountPair){flat();complain('The 3D view could not be loaded. Close compare and reload the page to try again. Your plans are saved.');return;}
    try{
      twins.turn(false);
      scene=mountPair(stage,panes,pair.map(i=>versions[i]?.plan) as [Plan,Plan],told.same,()=>{scene=undefined;flat();complain('The graphics card stopped the 3D view, so this is Plan again. Choose 3D to try again.');});
      if(chosen!==undefined)point();
    }catch(e){flat();complain(e instanceof Error&&e.name==='SceneUnavailableError'?'3D is not available here now. Plan still works.':'These plans could not be shown in 3D. Plan still works.');}
  };
  end=()=>{asked++;scene?.dispose();scene=undefined;twins.dispose();};

  selects.forEach((select,i)=>{select.onchange=()=>{pair=i?[pair[0],select.selectedIndex]:[select.selectedIndex,pair[1]];show();};});
  all('[data-work]').forEach((button,i)=>{button.onclick=()=>{const index=pair[i] as number,shown=mode;dialog.close();work(index,shown);};});
  for(const button of all('[data-mode]'))button.onclick=()=>{if(button.dataset.mode==='3d')void deep();else if(mode==='3d')flat();};
  for(const button of all('[data-zoom]'))button.onclick=()=>twins.zoom(Number(button.dataset.zoom));
  one('[data-fit]').onclick=()=>{if(scene)scene.fit();else twins.fit();};
  tick.onchange=mark;
  stage.addEventListener('keydown',e=>{
    if(mode==='3d'||narrow.matches||e.target instanceof HTMLSelectElement||e.ctrlKey||e.metaKey||e.altKey)return;
    const steps:Readonly<Record<string,readonly [number,number]>>={ArrowLeft:[-60,0],ArrowRight:[60,0],ArrowUp:[0,-60],ArrowDown:[0,60]},step=steps[e.key];
    if(step)twins.slide(...step);else if(e.key==='+'||e.key==='=')twins.zoom(1.25);else if(e.key==='-')twins.zoom(.8);else return;
    e.preventDefault();
  });
  dialog.showModal();
  show();
  if(opened==='3d')void deep();
}
