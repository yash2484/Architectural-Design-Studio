import {planDxf} from '../../packages/plan/cad.ts';
import type {Plan} from '../../packages/plan/model.ts';
import type {View} from '../plan/drawing.ts';
import {kindTitle} from '../plan/names.ts';
import {inFeet} from '../units.ts';
import {deliver,fileName,picture} from './files.ts';
import {type Page,PAPERS,type PaperId,sheet} from './sheet.ts';
import {wiring} from './wiring.ts';

/** What is taken out of the studio: the plan as it is saved, with its name. */
export interface Source {readonly plan:Plan;readonly view:View;readonly name:string}

/** A page with what it is called here and as a file. */
interface Made extends Page {readonly alt:string;readonly about:string;readonly file:string}

/**
 * The plan on paper, as a picture or as a drawing for CAD programs. `paper` is a part of the page that only shows in
 * print, so that the browser's own Print command gives the sheet too, and not a picture of the buttons.
 */
export function mountExport(dialog:HTMLDialogElement,paper:HTMLElement,source:()=>Source){
  dialog.innerHTML=`<form method="dialog"><div class="top"><h1 id="export-title" tabindex="-1">Print or export</h1><button type="submit" class="close">Close</button></div>
    <div class="export"><div class="shown"><div class="preview"></div><div class="pager" hidden><button type="button" class="back">Previous</button><p class="page" role="status"></p><button type="button" class="next">Next</button></div></div><div class="choices">
      <label>Paper<select name="paper">${Object.entries(PAPERS).map(([id,{name}])=>`<option value="${id}">${name}</option>`).join('')}</select></label>
      <label class="pages" hidden>Pages<select name="pages"><option value="both">Floor plan, switches and sockets</option><option value="plan">Floor plan only</option><option value="wiring">Switches and sockets only</option></select></label>
      <label class="check"><input type="checkbox" name="furniture" checked> Furniture</label><label class="check"><input type="checkbox" name="measures" checked> Measurements</label>
      <p class="scale"></p>
      <button type="button" class="primary print">Print or save as PDF</button><button type="button" class="png">Save as picture (PNG)</button>
      <h2>For an architect</h2><p class="layers">A drawing at 1:1 for AutoCAD and other CAD programs, with walls, doors, windows and measurements on layers of their own.</p>
      <button type="button" class="dxf">Save as DXF</button><p class="told" role="status"></p>
    </div></div></form>`;
  const part=<T extends HTMLElement=HTMLElement>(name:string)=>dialog.querySelector(`.${name}`) as T,box=(name:string)=>dialog.querySelector(`[name=${name}]`) as HTMLInputElement;
  const size=document.createElement('style'),select=dialog.querySelector('[name=paper]') as HTMLSelectElement,which=dialog.querySelector('[name=pages]') as HTMLSelectElement;
  document.head.append(size);
  // Until somebody chooses, the paper goes with the units.
  let chosen=false,made:readonly Made[]=[],at=0,shown='';
  /** All pages that are chosen, in the order in which they are printed. */
  function make({plan,view,name}:Source){
    if(!chosen)select.value=inFeet()?'letter':'a4';
    const date=new Date().toLocaleDateString(inFeet()?'en-US':'en-GB',{day:'numeric',month:'long',year:'numeric'}),wired=!!plan.plates?.length,pages=wired?which.value:'plan';
    const options={paper:select.value as PaperId,furniture:box('furniture').checked,name,date},first=pages==='wiring'?undefined:sheet(plan,view,{...options,measures:box('measures').checked}),
      // Browsers print one size of page at a time, so in one print all pages lie or all stand.
      rest=pages==='plan'?undefined:wiring(plan,view,{...options,upright:first&&first.height>first.width});
    made=[...first?[{...first,alt:`The sheet for ${name}, at scale ${first.scaleName}`,about:`Scale ${first.scaleName}.`,file:name}]:[],...rest?rest.pages.map((page,i)=>{
      const more=rest.pages.length>1?`, page ${i+1} of ${rest.pages.length}`:'';
      return {...page,alt:`Switches and sockets of ${name}${more}${i?'':`, at scale ${rest.scaleName}`}`,about:i?'':`Scale ${rest.scaleName}.`,file:`${name}, switches and sockets${i?` ${i+1}`:''}`};
    }):[]];
    at=Math.max(0,Math.min(at,made.length-1));
    return made;
  }
  /** Puts the pages where the printer finds them. The page of the paper has no margin, because the sheet has its own. */
  function lay(){
    const [now,...rest]=make(source());
    document.documentElement.classList.toggle('on-paper',!!now);
    paper.innerHTML=now?rest.length?made.map(({svg})=>`<div class="leaf">${svg}</div>`).join(''):now.svg:'';
    size.textContent=now?`@page{size:${now.width}mm ${now.height}mm;margin:0}@media print{#paper${rest.length?' .leaf':''}{width:${now.width}mm;height:${now.height-.2}mm}}`:'';
  }
  /** Shows one of the pages that are made. */
  function turn(to:number){
    at=to;
    const now=made[at],preview=part('preview'),many=made.length>1;
    URL.revokeObjectURL(shown);shown='';preview.replaceChildren();
    part('pager').hidden=!many;part('page').textContent=many?`Page ${at+1} of ${made.length}`:'';
    // Not disabled, because the keyboard would lose its place at the last page.
    for(const [name,last] of [['back',at===0],['next',at===made.length-1]] as const)part(name).setAttribute('aria-disabled',String(last));
    part('png').textContent=many?'Save this page as picture (PNG)':'Save as picture (PNG)';
    part('scale').textContent=now?now.about?`${now.about} Print at 100 %, and check the bar on the sheet with a ruler.`:'This page goes on with the list.':'';
    if(!now){const p=document.createElement('p');p.textContent='There is nothing to print yet. Draw a room first.';preview.append(p);return;}
    const image=new Image();shown=URL.createObjectURL(new Blob([now.svg],{type:'image/svg+xml'}));
    image.src=shown;image.width=Math.round(now.width*4);image.height=Math.round(now.height*4);image.alt=now.alt;
    preview.append(image);
  }
  function draw(){
    const now=source(),wired=!!now.plan.plates?.length;
    make(now);
    part('pages').hidden=!wired;box('measures').disabled=wired&&which.value==='wiring';
    part('layers').textContent=`A drawing at 1:1 for AutoCAD and other CAD programs, with walls, doors, windows${wired?', switches and sockets, and':' and'} measurements on layers of their own.`;
    for(const name of ['print','png','dxf'])part<HTMLButtonElement>(name).disabled=!made.length;
    turn(at);
  }
  const tell=(text:string)=>{part('told').textContent=text;};
  select.onchange=()=>{chosen=true;tell('');draw();};
  which.onchange=()=>{at=0;tell('');draw();};
  part('back').onclick=()=>{tell('');if(at>0)turn(at-1);};
  part('next').onclick=()=>{tell('');if(at<made.length-1)turn(at+1);};
  box('furniture').onchange=box('measures').onchange=()=>{tell('');draw();};
  part('print').onclick=()=>{tell('');lay();print();};
  addEventListener('beforeprint',lay);
  part('png').onclick=async()=>{
    const button=part<HTMLButtonElement>('png'),now=made[at],name=fileName(now?.file??'','png');
    if(!now||button.getAttribute('aria-disabled'))return;
    button.setAttribute('aria-disabled','true');tell('Drawing the picture …');
    try{deliver(await picture(now.svg,now.width,now.height),name);tell(`${name} is saved.`);}
    catch{tell('This browser could not draw the picture. Save the sheet as PDF instead.');}
    finally{button.removeAttribute('aria-disabled');}
  };
  part('dxf').onclick=()=>{
    const {plan,view,name}=source(),file=fileName(name,'dxf');
    deliver(planDxf(plan,view,{unit:inFeet()?'in':'mm',name:kindTitle}),file,'application/dxf');
    tell(`${file} is saved, in ${inFeet()?'inches':'millimetres'}.`);
  };
  dialog.addEventListener('close',()=>{URL.revokeObjectURL(shown);shown='';part('preview').replaceChildren();});
  return {show(){at=0;tell('');draw();dialog.showModal();dialog.querySelector('h1')?.focus();dialog.scrollTop=0;}};
}
