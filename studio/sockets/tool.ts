import {openWishes,plugFor,suggestPlates,type Wish,WISHES} from '../../packages/layout/sockets.ts';
import type {Edit} from '../../packages/plan/engine.ts';
import {CEILING_MM} from '../../packages/plan/furniture.ts';
import type {Module,ModuleKind,Plan,Plate,Point} from '../../packages/plan/model.ts';
import {clearSpot,keptHeight,plateFace,plateFits,plateNear,type PlateProblem,plateSpot,roomAt,slidePlate} from '../../packages/plan/plates.ts';
import {length,onGrid} from '../units.ts';
import type {State} from '../plan/against.ts';
import {mm} from '../plan/entries.ts';
import {showFields,typingIn} from '../plan/fields.ts';
import {FieldError} from '../plan/messages.ts';
import {objectName,plateCount} from '../plan/names.ts';
import {partsIn} from '../plan/parts.ts';
import {comingMark,marks} from './marks.ts';
import {boardFor,details,type Kind,KINDS,overview,placingNow,type Section} from './panel.ts';
import {drawWall,type Elevation,elevation,layWall} from './wall.ts';
import {about,chosen,choices} from './words.ts';

/** What the tool needs from the page. All changes to the home go through it, so each is one step to undo. */
export interface SocketsApp {
  /** The home as it was saved, and as it is shown with what is dragged or typed. */
  saved():State;
  current():State;
  selected():string;
  /** Plan is shown, and not the 3D view. */
  inPlan():boolean;
  problems():readonly PlateProblem[];
  id(kind:string):string;
  choose(id:string):void;
  change(edits:Edit[],id:string,text?:string,next?:string):boolean;
  /** Shows what the edits would do, or why they do not work. */
  reading(edits:()=>Edit[]):void;
  refuse(why:string):void;
  remove():void;
  /** Gives the keys to the picture. */
  focus():void;
  /** The next click on the plan places this. */
  place(kind:Kind|undefined):void;
  /** A drag on the wall. It ends as every other drag does. */
  hold(pointer:number,plate:Plate):void;
  held():{readonly pointer:number;readonly plate?:Plate}|undefined;
  drop():void;
  cancel():void;
  push(event:KeyboardEvent,onWall:boolean):void;
  /** Shows this part of the plan, or what was there before. */
  look(at:readonly Point[]|undefined):void;
  snaps():boolean;
}
/** What someone changes or places is theirs, and a new suggestion leaves it alone. */
export const own=({suggested:_,...plate}:Plate):Plate=>plate;
const LEAST_CANVAS=420;

export function mountSockets(app:SocketsApp){
  const el=<T extends Element=HTMLElement>(id:string)=>document.getElementById(id) as unknown as T;
  const panel=el('sockets-panel'),body=el('sockets-body'),strip=el('wall-view'),svg=el<SVGSVGElement>('elevation'),canvas=el('canvas'),showMarks=partsIn(el('sockets'));
  let on=false,adding:Kind|undefined,wallWanted=true,wall:Elevation|undefined,looksAt='';
  const wishes=new Set<Wish>(WISHES),rooms=new Set<string>();
  let missed:readonly Wish[]=[];
  const plate=()=>app.current().plan.plates?.find(({id})=>id===app.selected());
  const mine=()=>app.saved().plan.plates?.find(({id})=>id===app.selected());

  /** Replaces only the parts that changed. The part with the focus gives it back to the same button or list. */
  function fill(sections:readonly Section[],typed:boolean){
    const names=sections.map(({part})=>part),held=body.contains(document.activeElement);
    for(const old of [...body.children])if(!names.includes((old as HTMLElement).dataset.part??''))old.remove();
    sections.forEach(({part,html},i)=>{
      let box=body.querySelector<HTMLElement>(`:scope>[data-part=${part}]`);
      if(!box){box=document.createElement('div');box.className='part';box.dataset.part=part;}
      if(body.children[i]!==box)body.insertBefore(box,body.children[i]??null);
      if(part==='height'){if(!typed)showFields(box,html,app.selected());return;}
      if(SHOWN.get(box)===html)return;
      const at=box.contains(document.activeElement)?document.activeElement as HTMLElement:undefined,key=at&&Object.entries(at.dataset)[0];
      box.innerHTML=html;SHOWN.set(box,html);
      if(at){const name=key?.[0].replace(/[A-Z]/g,big=>`-${big.toLowerCase()}`),again=name&&box.querySelector<HTMLElement>(`[data-${name}="${CSS.escape(key?.[1]??'')}"]:not(:disabled)`);(again||box.querySelector<HTMLElement>('button:not(:disabled),select')||back).focus({preventScroll:true});}
    });
    // What had the focus is gone, so the keys go on at the top.
    if(held&&document.activeElement===document.body)(back.hidden?body.querySelector<HTMLElement>('summary,button'):back)?.focus({preventScroll:true});
  }
  const SHOWN=new WeakMap<Element,string>(),back=el<HTMLButtonElement>('sockets-back');

  /** The height field is left alone while someone types in it. */
  function showPanel(typing:boolean){
    const {plan,view}=app.current(),now=plate(),field=document.getElementById('plate-height');
    el('sockets-title').textContent=title();
    back.hidden=!now&&!adding;
    fill(adding?placingNow(adding):now?details(plan,view,now,!app.inPlan()||!fits()?'none':wallWanted?'open':'closed'):overview(plan,view,app.problems(),{wishes,missed,open:rooms}),typing&&typingIn(field));
  }
  function title(){
    const {plan,view}=app.current(),now=plate();
    return adding?KINDS[adding].name:now?about(plan,view,now).title:'Switches and sockets';
  }

  // The wall ------------------------------------------------------------------------------------

  /** A low window has no room for a second picture. */
  const fits=()=>canvas.clientHeight>=LEAST_CANVAS;
  function showWall(){
    const {plan,view}=app.current(),now=on&&app.inPlan()&&wallWanted&&!adding&&fits()?plate():undefined;
    wall=now&&elevation(plan,view,now);
    const open=!!wall;
    canvas.classList.toggle('walled',open);strip.hidden=!open;
    if(wall&&now){
      const {clientWidth:w,clientHeight:h}=svg,{viewBox,pixel}=layWall(wall,w,h),name=wall.room.room?.name??'This space';
      el('wall-title').textContent=`${name}, seen straight on`;
      svg.setAttribute('viewBox',viewBox);svg.setAttribute('aria-label',`${name}, seen straight on. ${title()} is ${length(now.height)} high. Left and right slide it, up and down change its height.`);
      svg.innerHTML=drawWall(plan,view,wall,now.id,app.problems(),pixel);
    }
    // The plan stays where it is under a pointer that holds something.
    if(app.held())return;
    const key=wall?wall.room.room?.id??JSON.stringify(wall.room.outline[0]):'';
    if(key!==looksAt){looksAt=key;app.look(wall?.room.outline);}
  }
  new ResizeObserver(()=>{if(on)paint();}).observe(canvas);
  const pointOf=(e:PointerEvent)=>new DOMPoint(e.clientX,e.clientY).matrixTransform(svg.getScreenCTM()?.inverse());
  /** Between the pointer and the middle of the plate when it was taken. */
  let grip={x:0,y:0},moved=false,from={x:0,y:0};
  svg.onpointerdown=e=>{
    if(e.button!==0||app.held())return;
    e.preventDefault();svg.focus({preventScroll:true});
    const id=(e.target as Element).closest('[data-id]')?.getAttribute('data-id');
    if(!id)return;
    if(id!==app.selected())app.choose(id);
    const taken=mine(),at=wall?.plates.find(one=>one.plate.id===id)?.at;
    if(!taken||at===undefined)return;
    const p=pointOf(e);
    grip={x:p.x-at,y:p.y+taken.height};from={x:e.clientX,y:e.clientY};moved=false;
    app.hold(e.pointerId,taken);
    try{svg.setPointerCapture(e.pointerId);}catch{/* A tap is over before it acts. */}
  };
  svg.onpointermove=e=>{
    const held=app.held();
    if(!held?.plate||held.pointer!==e.pointerId||!wall)return;
    if(!moved&&Math.hypot(e.clientX-from.x,e.clientY-from.y)<4)return;
    moved=true;
    const p=pointOf(e),free=e.altKey||!app.snaps(),{plan,view}=app.saved(),taken=held.plate;
    const next=slidePlate(plan,view,{...own(taken),height:keptHeight(taken,free?grip.y-p.y:onGrid(grip.y-p.y))},wall.along(p.x-grip.x),free?1:50);
    if(next)app.reading(()=>next.offset===taken.offset&&next.height===taken.height?[]:[{type:'updatePlate',plate:next}]);
  };
  svg.onpointerup=e=>{if(app.held()?.pointer===e.pointerId)app.drop();};
  svg.onpointercancel=svg.onlostpointercapture=e=>{if(app.held()?.pointer===e.pointerId)app.cancel();};
  svg.addEventListener('keydown',e=>{if(e.key.startsWith('Arrow')&&!e.ctrlKey&&!e.metaKey){e.stopPropagation();app.push(e,true);}});
  el('wall-close').onclick=()=>{wallWanted=false;paint();el('drawing').focus();};

  // The panel ------------------------------------------------------------------------------------

  function edit(next:Plate,text='',more=''){app.change([{type:'updatePlate',plate:own(next)}],next.id,text,more);}
  /** Another width needs another place where a door or corner is near. */
  function rebuild(modules:readonly Module[],why:string){
    const now=mine(),{plan,view}=app.saved();
    if(!now)return;
    const next={...now,modules},height=keptHeight(next,now.height),placed=plateFits(plan,view,{...next,height})||!plateFits(plan,view,now)?{...next,height}:slidePlate(plan,view,{...next,height},plateSpot(plan,now).along,10);
    if(placed)edit(placed);else app.refuse(why);
  }
  function suggest(){
    const {plan,view}=app.saved(),open=openWishes(plan,view),wanted=open.filter(wish=>wishes.has(wish)),again=!!plan.plates?.length;
    const edits=suggestPlates(plan,wanted,app.id),count=edits.filter(({type})=>type==='createPlate').length;
    if(!count&&!edits.length){app.refuse('No place was found. Switches and sockets need a room with a free piece of wall.');return;}
    rooms.clear();missed=[];
    if(!app.change(edits,'',`${again?'New suggestion: ':''}${plateCount(count)} placed`,'Click one to change it'))return;
    const after=app.saved(),left=openWishes(after.plan,after.view);
    missed=wanted.filter(wish=>wish==='wifi'?!after.plan.plates?.some(({modules})=>modules.some(({kind})=>kind==='network')):left.includes(wish));
    paint();body.scrollTop=0;panel.closest('aside')?.scrollTo(0,0);
    el('sockets').classList.add('pop');window.setTimeout(()=>el('sockets').classList.remove('pop'),300);
  }
  const ACTIONS:Readonly<Record<string,()=>void>>={
    suggest,
    stop(){app.place(undefined);},
    clear(){const all=app.saved().plan.plates??[];missed=[];app.change(all.map(({id}):Edit=>({type:'deletePlate',id})),'',`${plateCount(all.length)} removed`);},
    delete(){app.remove();},
    wall(){wallWanted=true;paint();svg.focus({preventScroll:true});},
    move(){
      const now=mine(),{plan,view}=app.saved(),next=now&&clearSpot(plan,view,now);
      if(next)edit(next);else app.refuse('This room has no free piece of wall at this height. Change the height, or move the furniture.');
    },
    usual(){
      const now=mine(),{plan,view}=app.saved(),height=Number(body.querySelector<HTMLElement>('[data-do=usual]')?.dataset.mm);
      if(!now||!height)return;
      try{app.change(raised(plan,view,now,height),now.id);}catch(e){app.refuse((e as Error).message);}
    },
  };
  panel.addEventListener('click',e=>{
    const hit=(e.target as Element).closest<HTMLElement>('button');
    if(!hit||hit.matches(':disabled'))return;
    const {do:act,open,feed,place,less,more}=hit.dataset,now=mine(),{plan}=app.saved();
    if(act)ACTIONS[act]?.();
    else if(hit===back){const id=app.selected();if(adding)app.place(undefined);else app.choose('');if(e.detail)app.focus();else body.querySelector<HTMLElement>(`[data-open="${CSS.escape(id)}"]`)?.focus();}
    else if(open){app.choose(open);if(e.detail)app.focus();else back.focus();}
    else if(place)app.place(place as Kind);
    else if(feed){
      const item=plan.items.find(({id})=>id===feed),edits=item?plugFor(plan,item,app.id):[],[made]=edits.flatMap(one=>one.type==='createPlate'?[one.plate]:[]);
      if(made)app.change(edits,made.id);else app.refuse(`There is no free wall for a socket near ${objectName(plan,feed)}. Move it along the wall, or place a socket yourself.`);
    }
    else if(less&&now)rebuild(now.modules.filter((_,i)=>i!==Number(less)),'');
    else if(more&&now){
      const sockets=now.modules.findIndex(({kind})=>kind!=='switch'&&kind!=='fan'),added:Module={kind:more as ModuleKind},first=(more==='switch'||more==='fan')&&sockets>=0?sockets:now.modules.length;
      rebuild([...now.modules.slice(0,first),added,...now.modules.slice(first)],'The plate would be too wide for this place. Move it away from the door, window or corner first.');
    }
  });
  panel.addEventListener('change',e=>{
    const field=e.target as HTMLElement,now=mine(),{plan,view}=app.saved();
    if(field instanceof HTMLInputElement&&field.dataset.wish){if(field.checked)wishes.add(field.dataset.wish as Wish);else wishes.delete(field.dataset.wish as Wish);}
    if(!(field instanceof HTMLSelectElement)||!now)return;
    const at=Number(field.dataset.runs),module=now.modules[at];
    if(!module)return;
    const all=choices(plan,view,now,module),runs=all[Number(field.value)]?.runs??[];
    if(all.indexOf(all[Number(field.value)] as (typeof all)[number])===chosen(all,module.runs))return;
    edit({...now,modules:now.modules.map((one,i)=>i===at?{kind:one.kind,...runs.length?{runs}:{}}:one)});
  });
  // Details keep what someone opened when their part is drawn again.
  panel.addEventListener('toggle',e=>{const box=e.target as HTMLDetailsElement,key=box.dataset.room;if(key&&box.isConnected){if(box.open)rooms.add(key);else rooms.delete(key);}},true);
  panel.addEventListener('input',e=>{
    if((e.target as Element).id!=='plate-height')return;
    const now=mine(),{plan,view}=app.saved();
    if(now)app.reading(()=>raised(plan,view,now,mm('plate-height')));
  });

  function paint(typing=false){
    if(!on)return;
    const {plan,view}=app.current();
    if(app.inPlan())showMarks(marks(plan,view,app.selected(),app.problems()));
    showPanel(typing);showWall();
  }
  return {
    get open(){return on;},get adding(){return adding;},title,paint,
    /** Opens or closes the tool. Closing it puts the plan back as it was seen before. */
    show(next:boolean){
      if(next===on)return;
      on=next;adding=undefined;panel.hidden=!on;
      document.querySelector('aside')?.classList.toggle('wiring',on);canvas.classList.toggle('wiring',on);
      if(!on){showMarks([]);showWall();}
    },
    /** Marks keep their size on the screen. In a small picture of a whole home they are a little smaller. */
    scale(pixel:number){
      for(const id of ['sockets','guide']){const {style}=el(id);style.setProperty('--px',pixel.toFixed(3));style.setProperty('--mark',Math.max(.62,Math.min(1,20/pixel)).toFixed(2));}
    },
    arm(kind?:Kind){adding=kind;if(on)paint();},
    /** The room of the selected plate stays open in the list. */
    chose(){
      const now=plate(),{plan,view}=app.current(),face=now&&roomAt(view,plateSpot(plan,now));
      if(face)rooms.add(face.room?.id??`face:${view.faces.indexOf(face)}`);
    },
    /** Where the plate that is being placed would go from this point. */
    landing(at:Point,free:boolean):Plate|undefined{
      if(!adding)return undefined;
      const {plan,view}=app.saved(),{modules,height}=KINDS[adding],near=plateNear(plan,view,{id:'coming',host:'',side:'positive',offset:0,height,modules},at,free?1:50);
      if(!near||adding!=='board')return near;
      const board={...near,modules:boardFor(plan,view,near)};
      return slidePlate(plan,view,board,plateSpot(plan,near).along,free?1:50)??near;
    },
    ghost:(coming:Plate)=>comingMark(app.saved().plan,coming,adding?KINDS[adding].sign:'socket'),
    /** Where a dragged plate goes in the plan. */
    drag(taken:Plate,to:Point,free:boolean){
      const {plan,view}=app.saved(),next=plateNear(plan,view,own(taken),to,free?1:50);
      if(next)app.reading(()=>next.host===taken.host&&next.side===taken.side&&next.offset===taken.offset?[]:[{type:'updatePlate',plate:next}]);
    },
    /** One step with an arrow key: `right` along the wall as seen from the room, or `up`. */
    step(now:Plate,right:number,up:number):Plate|undefined{
      const {plan,view}=app.saved();
      if(up){const next={...own(now),height:keptHeight(now,now.height+up)};return next.height!==now.height&&plateFits(plan,view,next)?next:undefined;}
      const {along,nx,ny,horizontal}=plateSpot(plan,now),way=right*(horizontal?ny:-nx),host=plan.walls.find(({id})=>id===now.host);
      if(!host)return undefined;
      // Behind a door or window it goes on at the other side.
      for(let to=along+way;Math.abs(to-along)<20_000;to+=Math.sign(way)*50){
        const next=slidePlate(plan,view,own(now),to);
        if(!next)return undefined;
        if((plateSpot(plan,next).along-along)*Math.sign(way)>0)return next;
      }
      return undefined;
    },
  };
}

/** The edits for another height, or why it does not work there. */
function raised(plan:Plan,view:State['view'],now:Plate,height:number):Edit[]{
  if(height===now.height)return [];
  const next={...own(now),height},half=Math.ceil(plateFace(now).height/2);
  if(keptHeight(now,height)!==height)throw new FieldError(`Enter a height between ${length(half)} and ${length(CEILING_MM-half)}.`);
  if(plateFits(plan,view,now)&&!plateFits(plan,view,next))throw new FieldError('A door or window is in the way at this height. Slide it along the wall first.');
  return [{type:'updatePlate',plate:next}];
}
