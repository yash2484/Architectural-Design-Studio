import { area, change, drawing, preview, signed } from './study-plan.ts';
import { catalog, furnishings } from './furnishings.ts';

const paths = {
  select:'M5 3l15 9-7 1-3 7z', pan:'M7 12V5a1.5 1.5 0 0 1 3 0v5-7a1.5 1.5 0 0 1 3 0v7-6a1.5 1.5 0 0 1 3 0v7-4a1.5 1.5 0 0 1 3 0v8a7 7 0 0 1-12 5l-5-8q1-3 5 0z',
  library:'M3 4h7v7H3zM14 4h7v7h-7zM3 15h7v6H3zM14 15h7v6h-7z',
  layers:'M2 8l10-5 10 5-10 5zM2 12l10 5 10-5M2 16l10 5 10-5',
  history:'M3 11a9 9 0 1 1 2 7M3 5v6h6M12 7v6l4 2',
  suggest:'M10 4Q9 13 2 14q7 1 8 8 1-7 8-8-7-1-8-10ZM19 2v7m-3.5-3.5h7',
  wall:'M3 20V4h18v5H8v11zM3 9l5-5M3 15l5-5m4-1 5-5',
  fit:'M3 9V4h5m8 0h5v5M3 15v5h5m8 0h5v-5',
  minus:'M5 12h14',plus:'M5 12h14M12 5v14',close:'M5 5l14 14M5 19 19 5',
  reset:'M4 10a8 8 0 1 1 2 8M4 4v6h6',
  ruler:'M2 16 16 2l6 6L8 22zM6 12l3 3m0-6 2 2m1-5 3 3',
  export:'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',
};
type Icon = keyof typeof paths;
function icon(name:Icon) {
  return `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="${paths[name]}"/></svg>`;
}
function tool(name:Icon,label:string,id:string=name) {
  return `<button id="${id}" aria-label="${label}" title="${label}">${icon(name)}</button>`;
}

document.title='Plan studio · Willow House';
document.body.innerHTML=`
<header>
  <svg class="mark" viewBox="0 0 32 32" aria-label="Plan studio"><path fill="currentColor" d="M1 1h30v30H20v-5h6V6H6v20h6V14h10v5h-5v12H1z"/></svg>
  <select id="project" aria-label="Example project"><option>Willow House</option><option>Studio Office</option></select>
  <span class="sub">Ground floor</span>
  <div class="modes"><button id="furnished">Furnished</button><button id="draft">Linework</button></div>
  <div class="actions"><span class="sub">Session only</span>${tool('history','Version history')}<button id="export">${icon('export')} Print plan</button></div>
</header>
<main>
  <nav aria-label="Tools">${tool('select','Select wall (V)')}${tool('pan','Pan (H)')}<hr>${tool('ruler','Dimensions')}${tool('layers','Layers')}${tool('library','Asset library')}<hr>${tool('suggest','Design suggestion')}</nav>
  <section id="canvas" aria-label="Plan workspace">
    <svg id="drawing" aria-label="Dimensioned floor plan" xmlns="http://www.w3.org/2000/svg">
      <g id="interior"></g><g id="geometry"></g>
      <g id="handle" tabindex="0" role="slider" aria-label="Shared wall offset in millimetres" aria-valuemin="-200" aria-valuemax="300">
        <rect id="hit" x="-220" width="440" fill="transparent"/>
        <g id="grip"><circle r="222"/><path d="M-122 0H122m-70-70 70 70-70 70M-52-70l-70 70 70 70"/></g>
      </g>
    </svg>
    <div id="north" aria-label="North">N<svg viewBox="0 0 24 32"><path d="M12 2 2 29l10-6 10 6z" fill="white" stroke="currentColor"/><path d="M12 2 2 29l10-6Z"/></svg></div>
    <div id="zoom">${tool('minus','Zoom out')}<output id="scale"></output>${tool('plus','Zoom in')}${tool('fit','Fit plan')}</div>
    <div id="key"><i></i>1 m</div>
  </section>
  <aside id="properties">
    <div class="heading">Properties ${tool('reset','Restore original')}</div>
    <div class="block">
      <h1>${icon('wall')} Shared wall</h1><p id="description"></p>
      <label for="offset">Offset from original</label>
      <div class="stepper">${tool('minus','Move left 50 mm','left')}<input type="text" inputmode="text" aria-describedby="limits error" id="offset" required><span>mm</span>${tool('plus','Move right 50 mm','right')}</div>
      <input type="range" aria-label="Adjust wall offset" min="-200" max="300" step="1" id="range">
      <div id="limits"><span>−200</span><span>+300</span></div><p role="alert" id="error"></p>
    </div>
    <div class="block" aria-live="polite"><h2>Floor area</h2><p id="baseline"></p><div id="areas"></div><div id="feedback"></div></div>
    <div id="commit"><button id="cancel">Cancel</button><button id="apply">Apply change</button></div>
    <button id="ask">${icon('suggest')} Preview suggestion</button>
  </aside>
  <section id="panel" aria-label="Tool options" hidden><div class="heading"><h2 id="panelTitle"></h2>${tool('close','Close panel')}</div><div id="panelBody"></div></section>
</main>
<footer><span id="hint"></span><span>Millimetres</span><a href="/study.html">DXF study ↗</a></footer>`;

function el<T extends Element=HTMLElement>(id:string):T {
  const node=document.getElementById(id);
  if(!node) throw Error(`Missing ${id}`);
  return node as unknown as T;
}
const svg=el<SVGSVGElement>('drawing'), handle=el<SVGGElement>('handle');
const input=el<HTMLInputElement>('offset'), range=el<HTMLInputElement>('range');
const project=el<HTMLSelectElement>('project');
const panel=el('panel'), body=el('panelBody');
// Offsets are absolute from the fixture. Only Apply changes the cancel target.
const newSession=()=>({saved:0,offset:0,versions:[0]});
const views=[newSession(),newSession()] as const;
let office=false, session=views[0];
let applied=preview(false,0);
let typingBase=0;
let zoom=1, panX=0, panY=0, panning=false;
let drag:{id:number;startX:number;startY:number;initial:number;x:number;y:number;pan:boolean}|undefined;
const pressed=(id:string,on:boolean)=>el(id).setAttribute('aria-pressed', String(on));
const clamp=(v:number)=>Math.max(-200,Math.min(300,v));
const units=(n:number)=>`${signed(n)}${Math.abs(n)} mm`;
function validate(message='') {
  el('error').textContent=message;
  input.setAttribute('aria-invalid',String(Boolean(message)));
  el<HTMLButtonElement>('apply').disabled=Boolean(message)||session.offset===session.saved;
}
function render(offset:number,typing=false) {
  const state=preview(office,offset);
  session.offset=offset;
  if(!typing) {
    input.value=String(offset);
    typingBase=offset;
  }
  range.value=String(offset);
  validate();
  el('geometry').innerHTML=drawing(state,applied);
  el('baseline').textContent=`Compared with ${session.saved===0?'original':`applied ${units(session.saved)}`}`;
  handle.setAttribute('transform',`translate(${state.divider[0]+50} 0)`);
  handle.setAttribute('aria-valuenow',String(offset));
  el('hit').setAttribute('height',office?'5950':'3400');
  el('grip').setAttribute('transform',`translate(0 ${office?1650:1700})`);
  const rows=state.rooms.slice(0,2).map(({name,area:value},i)=>{
    const delta=value-(applied.rooms[i]?.area??value);
    return `<div>${name}<strong>${area(value)}</strong></div><small class="${delta>0?'gain':delta<0?'loss':''}">${delta?change(delta):'No change'}</small>`;
  }).join('');
  el('areas').innerHTML=`${rows}<div>Net floor area<strong>${area(state.view.netAreaMm2)}</strong></div>`;
  const warning=state.shortfall>0||state.gap<0;
  el('feedback').classList.toggle('warning',warning);
  const message=state.shortfall>0 ? `Door clearance short by ${state.shortfall} mm` : state.gap<0 ? `Bed overlap: ${-state.gap} mm` :
    `${office?'Desk':'Bed'} gap: ${state.gap} mm${state.gap===0?' (touching)':''}`;
  el('feedback').textContent=message;
  handle.setAttribute('aria-valuetext',`${units(offset)}, ${message}`);
  el('hint').textContent=panning?'Drag to pan · V to edit':session.saved!==offset?'Preview · Enter to apply · Esc to cancel':'Drag the blue wall or use ← → to move it';
  el('cancel').title=`Return to ${units(session.saved)}`;
  el<HTMLButtonElement>('left').disabled=offset<=-200;
  el<HTMLButtonElement>('right').disabled=offset>=300;
}
function commit() {
  if(el<HTMLButtonElement>('apply').disabled) return;
  session.saved=session.offset;
  session.versions.push(session.saved);
  applied=preview(office,session.saved);
  render(session.saved);
  handle.focus();
}
function camera() {
  const w=(office?12600:14000)/zoom, h=(office?8500:10200)/zoom;
  svg.setAttribute('viewBox',`${(office?5000:5600)-w/2+panX} ${(office?3000:3800)-h/2+panY} ${w} ${h}`);
  el('scale').textContent=`${Math.round(zoom*100)}%`;
  const matrix=svg.getScreenCTM();
  if(matrix) el('key').style.setProperty('--meter',`${1000*matrix.a}px`);
  el<HTMLButtonElement>('minus').disabled=zoom<=.75;
  el<HTMLButtonElement>('plus').disabled=zoom>=2;
}
function fit() {zoom=1;panX=panY=0;camera();}
function setMode(pan:boolean) {
  panning=pan;
  pressed('select',!pan); pressed('pan',pan);
  svg.classList.toggle('pan',pan);
  render(session.offset);
}
function load() {
  stopDrag(true);
  office=project.selectedIndex===1;
  session=views[office?1:0];
  applied=preview(office,session.saved);
  document.title=`${office?'Studio Office':'Willow House'} · Plan studio`;
  el('interior').innerHTML=furnishings(office);
  el('description').textContent=office?'Meeting / Studio · 12 desks in 2 groups':'Bedroom 1 / Bedroom 2 · 100 mm thick';
  hidePanel(); fit(); setMode(false);
}
function stopDrag(cancel:boolean) {
  const d=drag;
  if(!d) return;
  drag=undefined;
  if(svg.hasPointerCapture(d.id)) svg.releasePointerCapture(d.id);
  if(cancel) {
    if(d.pan){panX=d.x;panY=d.y;camera();}
    else render(d.initial);
  }
}
svg.onpointerdown=e=>{
  if(drag||e.button!==0||(!panning&&!handle.contains(e.target as Node))) return;
  if(owner) hidePanel();
  if(!panning) handle.focus();
  drag={id:e.pointerId,startX:e.clientX,startY:e.clientY,initial:session.offset,x:panX,y:panY,pan:panning};
  svg.setPointerCapture(e.pointerId);
};
svg.onpointermove=e=>{
  if(!drag||drag.id!==e.pointerId) return;
  const scale=svg.getScreenCTM()?.a;
  if(!scale) return;
  const dx=(e.clientX-drag.startX)/scale;
  if(drag.pan){panX=drag.x-dx;panY=drag.y-(e.clientY-drag.startY)/scale;camera();}
  else render(clamp(drag.initial+Math.round(dx/10)*10));
};
svg.onpointerup=e=>{if(drag?.id===e.pointerId) stopDrag(false);};
svg.onlostpointercapture=svg.onpointercancel=e=>{if(drag?.id===e.pointerId) stopDrag(true);};
window.onblur=()=>stopDrag(true);
input.onfocus=()=>{typingBase=session.offset;input.select();};
input.onbeforeinput=()=>{
  // Replacing a complete draft starts a new edit, even without a blur.
  if(input.value && input.selectionStart===0 && input.selectionEnd===input.value.length) typingBase=session.offset;
};
input.oninput=()=>{
  const n=Number(input.value);
  if(!/^[+-]?\d+$/.test(input.value)||clamp(n)!==n) {
    render(typingBase,true);
    return validate(`Showing ${units(typingBase)}. Enter −200 to +300.`);
  }
  render(n,true);
};
range.oninput=()=>render(range.valueAsNumber);
el('apply').onclick=commit;
el('cancel').onclick=()=>{hidePanel();render(session.saved);};
el('reset').onclick=()=>{hidePanel();render(0);};
el('left').onclick=()=>render(clamp(session.offset-50));
el('right').onclick=()=>render(clamp(session.offset+50));
el('fit').onclick=fit;
el('minus').onclick=()=>{zoom=Math.max(.75,zoom-.25);camera();};
el('plus').onclick=()=>{zoom=Math.min(2,zoom+.25);camera();};
window.onresize=camera;
let printCamera:{zoom:number;x:number;y:number}|undefined;
window.onbeforeprint=()=>{printCamera={zoom,x:panX,y:panY};fit();};
window.onafterprint=()=>{
  if(!printCamera) return;
  zoom=printCamera.zoom;panX=printCamera.x;panY=printCamera.y;
  printCamera=undefined;camera();
};
el('export').onclick=()=>window.print();
project.onchange=load;
el('select').onclick=()=>{hidePanel();setMode(false);handle.focus();};
el('pan').onclick=()=>{hidePanel();setMode(true);};
function style(draft:boolean) {
  svg.classList.toggle('draft',draft);
  pressed('furnished',!draft);pressed('draft',draft);
}
el('draft').onclick=()=>style(true);
el('furnished').onclick=()=>style(false);
function dimensions(on:boolean){svg.classList.toggle('no-dims',!on);pressed('ruler',on);}
el('ruler').onclick=()=>{dimensions(svg.classList.contains('no-dims'));hidePanel();};

let owner='';
function hidePanel() {
  if(owner) pressed(owner,false);
  owner='';panel.hidden=true;
  el('properties').hidden=false;
}
function openPanel(id:string) {
  if(owner===id){hidePanel();return;}
  hidePanel();owner=id;pressed(id,true);
  el('panelTitle').textContent=el(id).title;
  body.replaceChildren();
  el('properties').hidden=true;panel.hidden=false;
  if(id==='layers') {
    for(const [label,cls] of [['Dimensions','no-dims'],['Room names and areas','no-labels'],['Furniture and finishes','no-art']] as const) {
      const row=document.createElement('label');
      const checkbox=document.createElement('input');checkbox.type='checkbox';checkbox.checked=!svg.classList.contains(cls);
      checkbox.onchange=()=>{if(cls==='no-dims') dimensions(checkbox.checked);else svg.classList.toggle(cls,!checkbox.checked);};
      row.append(checkbox,label);body.append(row);
    }
  } else if(id==='library') {
    body.innerHTML=`<p>Sample catalog · sizes in mm</p>${catalog(office)}`;
    if(office) body.insertAdjacentHTML('beforeend','<h3>Two teams, one studio</h3><p>Group desks within the studio to label each team. A second room name needs a separate enclosure. Draw a partition to create one in the full editor.</p>');
  } else if(id==='history') {
    body.innerHTML='<p>Preview a version, then apply it to restore. Changes last until reload.</p>';
    session.versions.forEach((v,i)=>{option(i?`Revision ${i}`:'Original',v,i===session.versions.length-1);});
    body.insertAdjacentHTML('beforeend','<h3>Example alternative</h3>');
    option(office?'Larger meeting room':'Wider first bedroom',200);
  } else {
    body.innerHTML=`<p>Example suggestion · no AI request</p><h3>${office?'Larger meeting room':'Wider first bedroom'}</h3><p>Compared with the original plan, ${office?'gain 1.18 m² and leave 250 mm between the wall and the nearest desk.':'gain 0.68 m² and keep the other bed 50 mm from the wall.'}</p>`;
    option('Preview offset',200);
  }
  el('close').focus();
}
function option(label:string,value:number,current=false) {
  const button=document.createElement('button');button.textContent=`${label} · ${units(value)}${current?' · Current':''}`;
  if(current) button.setAttribute('aria-current','true');
  button.onclick=()=>{hidePanel();fit();setMode(false);render(value);handle.focus();};
  body.append(button);
}
for(const id of ['history','library','suggest','layers']) el(id).onclick=()=>openPanel(id);
el('ask').onclick=()=>openPanel('suggest');
function closePanel(){el(owner).focus();hidePanel();}
el('close').onclick=closePanel;
document.onkeydown=e=>{
  if(e.key==='Escape') {
    if(drag) stopDrag(true);
    else if(owner) closePanel();
    else render(session.saved);
    return;
  }
  if(drag||e.altKey||e.ctrlKey||e.metaKey) return;
  if(e.key==='Enter'&&[handle,input,range].some(node=>node===e.target)){e.preventDefault();hidePanel();commit();return;}
  if(e.target instanceof HTMLInputElement||e.target instanceof HTMLSelectElement) return;
  if(e.key==='h'||e.key==='v') el(e.key==='h'?'pan':'select').click();
  if(e.target!==handle) return;
  if(owner) hidePanel();
  const step=e.shiftKey?1:10;
  const offsets:Record<string,number>={ArrowLeft:-step,ArrowDown:-step,ArrowRight:step,ArrowUp:step,Home:-200-session.offset,End:300-session.offset};
  const delta=offsets[e.key];
  if(typeof delta==='number'){e.preventDefault();render(clamp(session.offset+delta));}
};
project.selectedIndex=0;
style(false);dimensions(true);load();
