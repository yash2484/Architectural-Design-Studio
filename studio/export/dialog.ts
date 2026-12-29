import {planDxf} from '../../packages/plan/cad.ts';
import type {Plan} from '../../packages/plan/model.ts';
import type {View} from '../plan/drawing.ts';
import {kindTitle} from '../plan/names.ts';
import {inFeet} from '../units.ts';
import {deliver,fileName,picture} from './files.ts';
import {PAPERS,type PaperId,type Sheet,sheet} from './sheet.ts';

/** What is taken out of the studio: the plan as it is saved, with its name. */
export interface Source {readonly plan:Plan;readonly view:View;readonly name:string}

/**
 * The plan on paper, as a picture or as a drawing for CAD programs. `paper` is a part of the page that only shows in
 * print, so that the browser's own Print command gives the sheet too, and not a picture of the buttons.
 */
export function mountExport(dialog:HTMLDialogElement,paper:HTMLElement,source:()=>Source){
  dialog.innerHTML=`<form method="dialog"><div class="top"><h1 id="export-title" tabindex="-1">Print or export</h1><button type="submit" class="close">Close</button></div>
    <div class="export"><div class="preview"></div><div class="choices">
      <label>Paper<select name="paper">${Object.entries(PAPERS).map(([id,{name}])=>`<option value="${id}">${name}</option>`).join('')}</select></label>
      <label class="check"><input type="checkbox" name="furniture" checked> Furniture</label><label class="check"><input type="checkbox" name="measures" checked> Measurements</label>
      <p class="scale"></p>
      <button type="button" class="primary print">Print or save as PDF</button><button type="button" class="png">Save as picture (PNG)</button>
      <h2>For an architect</h2><p>A drawing at 1:1 for AutoCAD and other CAD programs, with walls, doors, windows and measurements on layers of their own.</p>
      <button type="button" class="dxf">Save as DXF</button><p class="told" role="status"></p>
    </div></div></form>`;
  const part=<T extends HTMLElement=HTMLElement>(name:string)=>dialog.querySelector(`.${name}`) as T,box=(name:string)=>dialog.querySelector(`[name=${name}]`) as HTMLInputElement;
  const size=document.createElement('style'),select=dialog.querySelector('select') as HTMLSelectElement;
  document.head.append(size);
  // Until somebody chooses, the paper goes with the units.
  let chosen=false,made:Sheet|undefined,shown='';
  function make({plan,view,name}:Source){
    if(!chosen)select.value=inFeet()?'letter':'a4';
    const date=new Date().toLocaleDateString(inFeet()?'en-US':'en-GB',{day:'numeric',month:'long',year:'numeric'});
    made=sheet(plan,view,{paper:select.value as PaperId,furniture:box('furniture').checked,measures:box('measures').checked,name,date});
    return made;
  }
  /** Puts the sheet where the printer finds it. The page of the paper has no margin, because the sheet has its own. */
  function lay(){
    const now=make(source());
    document.documentElement.classList.toggle('on-paper',!!now);
    paper.innerHTML=now?.svg??'';
    size.textContent=now?`@page{size:${now.width}mm ${now.height}mm;margin:0}@media print{#paper{width:${now.width}mm;height:${now.height-.2}mm}}`:'';
  }
  function draw(){
    const now=make(source()),preview=part('preview');
    URL.revokeObjectURL(shown);shown='';preview.replaceChildren();
    for(const name of ['print','png','dxf'])part<HTMLButtonElement>(name).disabled=!now;
    part('scale').textContent=now?`Scale ${now.scaleName}. Print at 100 %, and check the bar on the sheet with a ruler.`:'';
    if(!now){const p=document.createElement('p');p.textContent='There is nothing to print yet. Draw a room first.';preview.append(p);return;}
    const image=new Image();shown=URL.createObjectURL(new Blob([now.svg],{type:'image/svg+xml'}));
    image.src=shown;image.width=Math.round(now.width*4);image.height=Math.round(now.height*4);image.alt=`The sheet for ${source().name}, at scale ${now.scaleName}`;
    preview.append(image);
  }
  const tell=(text:string)=>{part('told').textContent=text;};
  select.onchange=()=>{chosen=true;tell('');draw();};
  box('furniture').onchange=box('measures').onchange=()=>{tell('');draw();};
  part('print').onclick=()=>{tell('');lay();print();};
  addEventListener('beforeprint',lay);
  part('png').onclick=async()=>{
    const button=part<HTMLButtonElement>('png'),now=made,name=fileName(source().name,'png');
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
  return {show(){tell('');draw();dialog.showModal();dialog.querySelector('h1')?.focus();dialog.scrollTop=0;}};
}
