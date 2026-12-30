import {clearSizeEdits,wallLengthEdits} from '../../packages/plan/dimensions.ts';
import {handing} from '../../packages/plan/door.ts';
import type {Edit} from '../../packages/plan/engine.ts';
import {furnitureBounds,resizeFurniture} from '../../packages/plan/furniture.ts';
import {axis} from '../../packages/plan/geometry.ts';
import type {Item} from '../../packages/plan/model.ts';
import {inFeet,plain,typed} from '../units.ts';
import type {State} from './against.ts';
import {clearSize} from './drawing.ts';
import {FieldError,type How} from './messages.ts';

const input=(id:string)=>document.getElementById(id) as HTMLInputElement;

/** The length in a field. While its text is the one that was filled in, that is the exact length and not the rounded one shown. */
export function mm(id:string){
  const {value:text,defaultValue,dataset}=input(id),exact=Number(dataset.mm);
  if(text===defaultValue)return exact;
  const length=typed(text,exact);
  // The same feet and inches with other marks or spaces, as a phone may write them, are still the exact length. Millimetres mean what they say.
  if(!/m\s*$/i.test(text)&&length!==undefined&&typed(plain(exact),exact)===length)return exact;
  if(length!==undefined)return length;
  if(inFeet())throw new FieldError(`Enter feet and inches, such as 11' 6" or 9".`);
  const value=text.trim();
  if(id==='clearWidth'||id==='clearDepth'){
    if(!/^\d+(?:\.[05])?$/.test(value)||!Number.isSafeInteger(Number(value)*2))throw new FieldError('Enter the size in whole or half millimetres, such as 3800 or 3799.5.');
    return Number(value);
  }
  throw new FieldError('Enter a whole number of millimetres.');
}
export const nameTyped=()=>input('roomName').value.trim();

/**
 * What the fields of an object ask for, as edits of the saved plan. `about` hears what was typed before anything can fail,
 * because the advice of a refusal depends on it. `place` puts an item of another size back on its wall.
 */
export function entries({plan,view}:State,id:string,about:(how:How)=>void,place:(resized:Item,was:Item)=>Item):Edit[]{
  const edits:Edit[]=[],wall=plan.walls.find(one=>one.id===id),o=plan.openings.find(one=>one.id===id),room=plan.rooms.find(one=>one.id===id),item=plan.items.find(one=>one.id===id);
  if(wall){
    const r=axis(wall),length=mm('length'),delta=mm('delta');
    about(length!==r.max-r.min?'length':delta?'distance':'thickness');
    if(length!==r.max-r.min)edits.push(...wallLengthEdits(plan,id,length,input('fixed').value==='start'?'start':'end'));
    if(delta)edits.push({type:'moveWall',id,delta});
    if(mm('thickness')!==wall.thickness)edits.push({type:'setThickness',id,thickness:mm('thickness')});
  }else if(o){
    const offset=mm('offset'),width=mm('width'),host=plan.walls.find(one=>one.id===o.host);
    about('opening');
    if(offset!==o.offset||width!==o.width)edits.push({type:'resizeOpening',id,offset,width});
    if(o.kind==='door'&&host){
      const prior=handing(o,axis(host).horizontal),hinge=input('hinge').value==='max'?'max':'min',swing=input('swing').value==='positive'?'positive':'negative';
      if(hinge!==prior.hinge||swing!==prior.swing)edits.push({type:'setDoorSwing',id,hinge,swing});
    }
  }else if(room){
    const face=view.faces.find(one=>one.room?.id===id),size=face&&clearSize(face),name=nameTyped();
    if(size){
      const width=mm('clearWidth'),depth=mm('clearDepth');
      about('size');
      if(width!==size.width)edits.push(...clearSizeEdits(plan,id,'x',width,input('fixedX').value==='min'?'min':'max'));
      if(depth!==size.height)edits.push(...clearSizeEdits(plan,id,'y',depth,input('fixedY').value==='min'?'min':'max'));
    }
    if(name!==room.name)edits.push({type:'renameRoom',id,name});
  }else if(item){
    const width=mm('itemWidth'),depth=mm('itemHeight'),[,,w,h]=furnitureBounds(item);
    if(width<=0||depth<=0)throw new FieldError('Enter a width and a depth above zero.');
    if(width!==w||depth!==h)edits.push({type:'updateItem',item:place(resizeFurniture(item,width,depth),item)});
  }
  return edits;
}
