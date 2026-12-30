import type {Opening} from '../../packages/plan/model.ts';
import {length,typed} from '../units.ts';
import {choice,lengthField} from './inspector.ts';
import {showFields} from './fields.ts';

export type DrawingTool='Wall'|'Door'|'Window'|'Passage'|'Room';
/** What a click does while a tool is active, in one sentence. */
const SAYS:Readonly<Record<DrawingTool,string>>={
  Wall:'Click where a wall starts, then click each next corner.',
  Door:'Click a wall to place a door.',
  Window:'Click a wall to place a window.',
  Passage:'Click a wall to open a passage without a door.',
  Room:'Drag from corner to corner to draw a room. Click a closed space to name it.',
};
export const isDrawing=(tool:string):tool is DrawingTool=>Object.hasOwn(SAYS,tool);
export const sentence=(tool:string)=>isDrawing(tool)?SAYS[tool]:'';

/**
 * The options for the next wall, door, window or passage. They last until the page is closed. `refuse` tells why an entry
 * cannot be used, and `change` goes on with what was placed last.
 */
export function mountToolOptions(host:HTMLElement,refuse:(why:string)=>void,change:()=>void){
  const widths:Record<Opening['kind'],number>={door:900,window:1200,passage:900};
  let thickness=100,hinge:'min'|'max'='min',shown:readonly [tool:string,last:string]=['',''];
  const kindOf=(tool:string)=>tool.toLowerCase() as Opening['kind'];
  function show(tool:string,last=''){
    shown=[tool,last];host.hidden=!isDrawing(tool);
    if(!isDrawing(tool)){host.replaceChildren();return;}
    const field=tool==='Wall'?lengthField('next-thickness','Thickness',thickness):tool==='Room'?'':lengthField('next-width','Width',widths[kindOf(tool)]);
    const side=tool==='Door'?choice('next-hinge','Hinge',{min:'Left or top',max:'Right or bottom'},hinge):'';
    showFields(host,`<p>${SAYS[tool]}</p>${field}${side}${last?`<button type="button" id="change-last">Change ${last}</button>`:''}`,tool);
    const button=host.querySelector<HTMLButtonElement>('#change-last');
    if(button)button.onclick=change;
  }
  host.onchange=({target})=>{
    if(target instanceof HTMLSelectElement){hinge=target.value==='max'?'max':'min';return;}
    if(!(target instanceof HTMLInputElement))return;
    const wide=target.id==='next-width',was=wide?widths[kindOf(shown[0])]:thickness;
    // While its text is the one that was filled in, that is the exact length and not the rounded one shown.
    const mm=target.value===target.defaultValue?was:typed(target.value);
    if(mm!==undefined&&mm>0){if(wide)widths[kindOf(shown[0])]=mm;else thickness=mm;}
    else refuse(`Enter a ${wide?'width':'thickness'} above zero, for example ${length(wide?900:100)}. It stays ${length(was)}.`);
    show(...shown);
  };
  return {show,get thickness(){return thickness;},get hinge(){return hinge;},width:(kind:Opening['kind'])=>widths[kind]};
}
