import {FINISHES,type FinishUse,finishLabel,floorFinish,isCupboard,ITEM_USES,itemFinishNames,presentFinishes,ROOM_USES,wallFinish} from '../../packages/plan/finishes.ts';
import {furnitureKind} from '../../packages/plan/furniture.ts';
import type {Item,Room} from '../../packages/plan/model.ts';
import {floorFill} from './floors.ts';

export type Subject={readonly room:Room}|{readonly item:Item};
export interface FinishControls {
  /** Shows the finishes of a room or an object. Nothing hides them. */
  show(subject?:Subject):void;
}
interface Group {readonly use:FinishUse;readonly title:string;readonly names:readonly string[];readonly chosen:string;readonly note:string}

const PAINT:Readonly<Record<string,string>>={white:'#fcfbf8','warm-white':'#f3eadb',sage:'#bac6b1',clay:'#d8baa8',grey:'#c6cacd',tile:'url(#art-wall-tile)'};
const FILL:Readonly<Record<Exclude<FinishUse,'floor'>,(name:string)=>string>>={
  walls:name=>PAINT[name]??'none',
  fabric:name=>`url(#art-weave-${name})`,
  wood:name=>name==='sage'?'#d9e0d3':name==='oak'||name==='oak-white'?'url(#art-grain)':`url(#art-grain-${name})`,
  worktop:name=>name==='oak'?'url(#art-grain)':`url(#art-${name})`,
};
/** Millimetres of the material that a swatch shows, so that its pattern reads. */
const SPAN:Readonly<Record<FinishUse,number>>={floor:760,walls:420,fabric:300,wood:300,worktop:900};

function swatch(use:FinishUse,name:string):string{
  const size=SPAN[use],fill=use==='floor'?floorFill(name as keyof typeof FINISHES.floor):FILL[use](name);
  const front=name==='oak-white'?`<path fill="#faf7f1" d="M0 ${size}L${size} 0V${size}Z"/>`:'';
  return `<svg aria-hidden="true" viewBox="0 0 ${size} ${size}"><rect width="${size}" height="${size}" fill="${fill}"/>${front}</svg>`;
}

/** The uses of a room or an object with what each shows now. */
export function finishGroups(subject:Subject):Group[]{
  if('room' in subject){
    const {room}=subject,shown={floor:floorFinish(room),walls:wallFinish(room)};
    return ROOM_USES.map(use=>({use,title:use==='floor'?'Floor':'Walls',names:Object.keys(FINISHES[use]),chosen:shown[use],note:use==='floor'&&!room.floor?'Follows the room name':''}));
  }
  const {item}=subject,kind=furnitureKind(item);
  return ITEM_USES.flatMap(use=>{
    const names=itemFinishNames(kind,use),chosen=item[use]??presentFinishes(kind)[use];
    const title={fabric:'Fabric',wood:isCupboard(kind)?'Cupboard fronts':'Wood',worktop:'Worktop'}[use];
    return chosen?[{use,title,names,chosen,note:''}]:[];
  });
}

/**
 * Swatches for the selected room or object. `choose` applies one at once, or returns why it cannot. Nothing means that it did.
 * The radio buttons stay in place while the same thing is selected, so keyboard focus survives each change. It follows the choice through Undo.
 */
export function mountFinishes(host:HTMLElement,choose:(id:string,use:FinishUse,name:string)=>string):FinishControls{
  let shown:Subject|undefined,key='';
  const alert=document.createElement('p');
  alert.setAttribute('role','alert');
  const radio=(use:FinishUse,name:string)=>host.querySelector<HTMLInputElement>(`input[name="finish-${use}"][value="${name}"]`);
  const entity=(subject:Subject)=>'room' in subject?subject.room:subject.item;

  function build(groups:readonly Group[]){
    host.replaceChildren(...groups.map(({use,title,names})=>{
      const group=document.createElement('fieldset');
      group.dataset.use=use;
      group.innerHTML=`<legend>${title}<small></small></legend><div>${names.map(name=>
        `<label><input type="radio" name="finish-${use}" value="${name}"><span class="swatch">${swatch(use,name)}</span><span>${finishLabel(use,name)}</span></label>`).join('')}</div>`;
      return group;
    }),alert);
  }
  function refresh(groups:readonly Group[],locked:boolean){
    for(const {use,chosen,note} of groups){
      const group=host.querySelector<HTMLFieldSetElement>(`fieldset[data-use=${use}]`),input=radio(use,chosen);
      if(!group||!input)continue;
      const focused=group.contains(document.activeElement);
      group.disabled=locked;
      input.checked=true;
      if(focused&&!locked)input.focus();
      const small=group.querySelector('small');
      if(small)small.textContent=locked?'Locked':note;
    }
  }
  function apply(use:FinishUse,name:string){
    if(!shown)return;
    const refusal=choose(entity(shown).id,use,name);
    if(!refusal)return;
    refresh(finishGroups(shown),!!entity(shown).locked);
    alert.textContent=refusal;
  }
  host.onchange=event=>{
    const input=event.target as HTMLInputElement;
    apply(input.name.replace('finish-','') as FinishUse,input.value);
  };
  // A floor that follows the room name is already checked, and choosing it makes it stay.
  host.onclick=event=>{
    const input=event.target as HTMLInputElement;
    if(input.name==='finish-floor'&&shown&&'room' in shown&&!shown.room.floor&&input.value===floorFinish(shown.room))apply('floor',input.value);
  };

  return {show(subject){
    shown=subject;
    alert.textContent='';
    const groups=subject?finishGroups(subject):[],next=subject?`${entity(subject).id} ${groups.map(({use,names})=>`${use} ${names}`)}`:'';
    if(next!==key){key=next;build(groups);}
    host.hidden=!groups.length;
    if(subject)refresh(groups,!!entity(subject).locked);
  }};
}
