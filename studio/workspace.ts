import {isLamp} from '../packages/layout/sockets.ts';
import {willowPlan} from '../fixtures/willow.ts';
import {activate,amend,backup,begin,fork,importCopy,importLimit,putBack,record,remove,rename,takeBack,travel,type Branch,type Project} from '../packages/document/history.ts';
import {addRoom,RoomError} from '../packages/plan/add-room.ts';
import {analyze,applyEdit,applyProposal,previewProposal,type Edit} from '../packages/plan/engine.ts';
import {duplicateFurniture} from '../packages/plan/copy.ts';
import {wallLengthEdits} from '../packages/plan/dimensions.ts';
import {hangs,rotateFurniture} from '../packages/plan/furniture.ts';
import {type FinishUse,finishLabel} from '../packages/plan/finishes.ts';
import {axis,contains,labelPoint} from '../packages/plan/geometry.ts';
import {roomId} from '../packages/plan/walk.ts';
import {isApartment} from '../packages/plan/apartment.ts';
import {waysOut} from '../packages/plan/ways-out.ts';
import type {HomeKind,Item,Opening,Plan,Plate,Point,Wall} from '../packages/plan/model.ts';
import {plateProblems,plateSpot,type PlateProblem} from '../packages/plan/plates.ts';
import {type FurnitureCatalogEntry,furnitureArtDefinitions,isEarlierWillow,willowCompanions} from './furnishings.ts';
import {mountFurniturePanel} from './furnishings/panel.ts';
import {randomId} from './id.ts';
import {leftBehind} from './plan/against.ts';
import {clearSize,draw,extent,openingMark,type View} from './plan/drawing.ts';
import {entries,mm,nameTyped} from './plan/entries.ts';
import {onLeaving,showFields,typingIn} from './plan/fields.ts';
import {mountFinishes} from './plan/finishes.ts';
import {flush,type Sides} from './plan/flush.ts';
import {cornerGuide,floorGuide,itemGuide,roomGuide,wallGuide} from './plan/guides.ts';
import {centres,hang,hangAgain,hangOnNext,hangsOnWall,isHung,slides} from './plan/hang.ts';
import {partsIn} from './plan/parts.ts';
import {caption,furnitureFields,lengthField,openingFields,roomFields,spaceFields,wallFields} from './plan/inspector.ts';
import {changeBetween,explain,FieldError,heldBy,type How,inTheWay,noLongerTouches,removed,summary} from './plan/messages.ts';
import {kindTitle,listed,objectName,roomNames,type Warning} from './plan/names.ts';
import {nextCorner,type Row,wallsOf} from './plan/row.ts';
import {type CornerSnap,snapCorner,snapWall,type SnapResult} from './plan/snap.ts';
import {isDrawing,mountToolOptions,sentence} from './plan/tool-options.ts';
import {aboutStart,copyName,freeName,STARTS,startFrom} from './projects/starts.ts';
import {mountKeeper} from './projects/keeper.ts';
import {openStore,SaveConflict} from './projects/storage.ts';
import {mountWelcome,pictureOf} from './projects/welcome.ts';
import {type Outline,sameOutline} from './scene/framing.ts';
import type {SceneApp,Target,WalkApp} from './scene/index.ts';
import {mountExport} from './export/dialog.ts';
import {deliver} from './export/files.ts';
import {firstRoom} from './projects/begin.ts';
import {mountSuggest} from './projects/suggest.ts';
import {mountJoystick} from './joystick.ts';
import {gridName,inFeet,keepUnits,lengths,onGrid,plain,recallUnits,stepped,type Units,units,useUnits} from './units.ts';
import {mountWalkMap} from './walk-map.ts';
import {mountTrace} from './plan/trace.ts';
import {type Kind,problemText} from './sockets/panel.ts';
import {mountSockets} from './sockets/tool.ts';
import {roomLamps,runsName,switchText} from './sockets/words.ts';

const el=<T extends Element=HTMLElement>(id:string)=>document.getElementById(id) as unknown as T;
const button=(id:string)=>el<HTMLButtonElement>(id);
const input=(id:string)=>el<HTMLInputElement>(id);
const element=el<HTMLSelectElement>('element'),projects=el<HTMLSelectElement>('project');
const svg=el<SVGSVGElement>('drawing'),sceneBox=el('scene');
const trace=mountTrace(svg,()=>current().walls.length?extent(current().walls):undefined,()=>{showPlan();fit();focusDrawing();});
button('import-plan').onclick=()=>trace.show();
const message=(error:unknown)=>error instanceof Error?error.message:String(error);
const icons={Select:'M5 3l14 10-7 1-3 7z',Pan:'M12 2v20M2 12h20M9 5l3-3 3 3M9 19l3 3 3-3M5 9l-3 3 3 3M19 9l3 3-3 3',Wall:'M3 5h18v5H8v11H3z',Door:'M3 21V4a17 17 0 0 1 17 17H3',Window:'M2 6h20v12H2zM2 10h20M2 14h20M6 6v12M18 6v12',Passage:'M2 6h5v12H2zM17 6h5v12h-5zM7 12h10',Room:'M4 4h16v16H4zM8 12h8M12 8v8'};
type Tool=keyof typeof icons;
let tool:Tool='Select',selected='',start:Point|undefined;
let snapTarget:SnapResult|undefined,spacePan=false;
/** The mouse over the plan, for a tool that shows where its next click goes. */
let pointer:MouseEvent|undefined;
/** The walls that are being drawn one after another. */
let row:Row|undefined;
/** A clicked space without a name, by a point on its floor. */
let space:Point|undefined;
let doc=begin('Willow House',willowPlan),base=analyze(doc.plan);
/** What is dragged or typed at this moment, with the object it is about. It is saved when the drag ends or the field is left. */
let preview:{readonly plan:Plan;readonly view:View;readonly id:string}|undefined;
/** What is dragged or typed at this moment does not work, for the reason under Properties. */
let wrong=false;
let store:Awaited<ReturnType<typeof openStore>>|undefined,saving=false;
let scene:ReturnType<typeof import('./scene/index.ts').mountScene>|undefined;
let model=false,viewRequest=0;
/** Someone walks through the home at eye level. Nothing edits the plan until that ends. */
let walking=false;
/** The walk was started from Plan, so leaving it leads back there. */
let fromPlan=false;
let sceneBranch=-1;
/** The home that the 3D camera was last placed for. An empty plan has none. */
let framed:Outline|undefined;
/** Another alternative was opened in 3D, so Plan still has to frame it. */
let unfitted=false;
let zoom=1,center={x:5600,y:3800},span=13800;
/** A room that is being drawn, from the corner where the press was. */
interface Drawn {readonly id:string;readonly name:string;readonly from:CornerSnap;readonly x:number;readonly y:number;to?:CornerSnap;inside?:string;problem?:unknown}
/**
 * `tap` is the press of a finger that may still become a swipe. `sides` are those with which an item lies on walls, and
 * `floor` is that of the room it was in last.
 */
let drag:{pointer:number;origin:Point;center:Point;item:Item|undefined;pan:boolean;moved:boolean;tap?:PointerEvent;from?:PointerEvent|undefined;sides?:Sides;floor?:readonly Point[]|undefined;room?:Drawn;plate?:Plate}|undefined;
let placing:FurnitureCatalogEntry|undefined;
/** What the change of a wall leaves standing in the room, as one sentence. */
let left='';
const chosenWall=()=>doc.plan.walls.find(w=>w.id===selected);
const chosenOpening=()=>doc.plan.openings.find(o=>o.id===selected);
const chosenRoom=()=>doc.plan.rooms.find(r=>r.id===selected);
const chosenItem=()=>doc.plan.items.find(i=>i.id===selected);
const chosenPlate=()=>doc.plan.plates?.find(p=>p.id===selected);
const current=()=>preview?.plan??doc.plan;
const saved=()=>({plan:doc.plan,view:base});
const inPlan=({walls,openings,rooms,items,plates=[]}:Plan,id:string)=>[...walls,...openings,...rooms,...items,...plates].some(one=>one.id===id);
const nextId=(kind:string)=>`${kind}-${randomId().slice(0,8)}`;
let saying=0;
const hint=(s:string)=>{
  if(el('hint').textContent!==s)el('hint').textContent=s;
  clearTimeout(saying);saying=window.setTimeout(say,500);
};
/** The status line follows every step. A screen reader hears it once the steps stop, and never in the middle of a drag. */
function say(){
  if(drag){saying=window.setTimeout(say,500);return;}
  const text=el('hint').textContent;
  if(el('said').textContent!==text)el('said').textContent=text;
}
/** Counts what someone does. The reason why something was dropped outlasts what the same click or key goes on to do. */
let turn=0,toldAt=-1;
for(const type of ['pointerdown','keydown'])window.addEventListener(type,()=>{turn++;},true);
/** An unchanged alert is left alone, so that a drag along an obstacle tells it once. `openings` are marked while it stands. */
const error=(s:string,openings:readonly string[]=[])=>{
  if(!s&&toldAt===turn)return;
  if(el('error').textContent!==s)el('error').textContent=s;
  const marks=openings.map(id=>openingMark(doc.plan,base,id)).join('');
  if(marks||el('marks').firstChild)el('marks').innerHTML=marks;
};
/** Where the reason of a refusal stands. */
const reasons=()=>sockets.open?'The panel tells why':'Properties tells why';
/** Why a change does not work. What was there before stays. */
function refuse(e:unknown,how:How='other'){
  error(explain(doc.plan,e,how,base),inTheWay(doc.plan,e));
  note('');
  const about=how!=='room'&&how!=='draw'&&how!=='place'&&inPlan(doc.plan,selected);
  hint(`${about?`${objectName(doc.plan,selected)} stays as it was`:'Nothing was changed'} · ${reasons()}`);
}
/** One line under Properties. A narrow window has no status line, so there it tells what was done and what a tool does. */
function note(text:string){if(el('change').textContent!==text)el('change').textContent=text;}
/** Tells what was saved. */
function done(what:string,next=''){hint([what,'Undo takes it back',next].filter(Boolean).join(' · '));note(`${what} · Undo takes it back`);}
/** What is dragged or typed now would do, and which key drops it. */
function describe(){
  if(!preview)return;
  const what=summary(saved(),preview,preview.id),own=warnings.filter(({id})=>id===selected).map(({text})=>text)??[];
  hint([what,...own,left,drag?'Esc puts it back':'Enter saves it · Esc puts it back'].filter(Boolean).join(' · '));
  note(what);
}
/** Unlike an error, a notice stays until its own topic is settled, whatever is selected or shown meanwhile. */
function notify(topic:'storage'|'model'|'compare'|'backup'|'deleted',text='',actions:[label:string,run:()=>unknown][]=[]){
  const old=el('notices').querySelector(`[data-topic=${topic}]`),focused=old?.contains(document.activeElement);
  const press=(b:HTMLButtonElement,run:()=>unknown)=>{
    // A disabled button would drop the keyboard focus, so a repeated press is ignored instead.
    let busy=false;b.onclick=async()=>{if(busy)return;busy=true;try{await run();}finally{busy=false;}};
  };
  if(old&&old.querySelector('p')?.textContent===text){
    // The same words stay on the page as they are, but their buttons have to do what is meant now.
    const buttons=[...old.querySelectorAll('button')];
    if(buttons.length===actions.length&&actions.every(([label],i)=>buttons[i]?.textContent===label)){
      buttons.forEach((b,i)=>{press(b,(actions[i] as (typeof actions)[number])[1]);});return;
    }
  }
  const box=document.createElement('div'),words=document.createElement('p');
  box.dataset.topic=topic;words.textContent=text;box.append(words);
  for(const [label,run] of actions){
    const b=document.createElement('button');b.type='button';b.textContent=label;press(b,run);box.append(b);
  }
  if(!text)old?.remove();else if(old)old.replaceWith(box);else el('notices').append(box);
  if(focused)(text?box.querySelector('button'):model?button('model'):svg)?.focus();
}
const reload=()=>location.reload();
window.addEventListener('beforeunload',e=>{settle();if(!keeper.has(doc))e.preventDefault();});

function camera(){
  const width=span/zoom,height=width*svg.clientHeight/Math.max(1,svg.clientWidth);
  svg.setAttribute('viewBox',`${center.x-width/2} ${center.y-height/2} ${width} ${height}`);
  // Names on the plan grow to 11 pixels where their room has the space, and in a small picture the floor areas leave them that
  // space. A name that would still be too small to read is not drawn until someone zooms in, see `.label`.
  const grow=Math.max(1,width/Math.max(1,svg.clientWidth)*11/196);
  if(sockets.open)sockets.scale(width/Math.max(1,svg.clientWidth));
  svg.style.setProperty('--grow',grow.toFixed(2));svg.classList.toggle('far',grow>1.35);
  el('scale').textContent=`${Math.round(zoom*100)}%`;
}
function fit(){
  if(model){scene?.fit();return;}
  unfitted=false;
  const b=trace.bounds()??extent(current().walls);
  center={x:b.left+b.width/2,y:b.top+b.height/2};
  span=Math.max(b.width+2400,(b.height+2400)*svg.clientWidth/Math.max(1,svg.clientHeight));
  zoom=1;camera();
}
function zoomBy(factor:number){zoom=Math.max(.25,Math.min(8,zoom*factor));camera();}
button('out').onclick=()=>zoomBy(.8);button('in').onclick=()=>zoomBy(1.25);button('fit').onclick=fit;
svg.onwheel=e=>{
  e.preventDefault();
  if(drag)return;
  const anchor=world(e);
  zoomBy(e.deltaY>0?.9:1/.9);
  const projected=world(e);
  center={x:center.x+anchor.x-projected.x,y:center.y+anchor.y-projected.y};camera();
  if(!spacePan)aim(e);
};
new ResizeObserver(()=>{if(!model)camera();}).observe(svg);

const showFloors=partsIn(el('floors')),showLines=partsIn(el('lines'));
let drawing:ReturnType<typeof draw>|undefined;
/** What needs a look in the home that is shown, and about its switches and sockets in more detail. */
let warnings:readonly Warning[]=[],problems:readonly PlateProblem[]=[];
/** The fields show the saved home again, so nothing in them is half typed. */
let refilled=false;
/** What is wrong with switches and sockets. Whoever has moved a sofa hears it about the sofa. */
const plateWarnings=(plan:Plan,view:View)=>problems.map((problem):Warning=>{
  const item=problem.kind==='off'?undefined:problem.item,own=item&&(item.id===selected||problem.kind==='unfed');
  return {id:own?item.id:problem.kind==='unfed'?problem.item.id:problem.plate.id,text:problemText(plan,view,problem),advice:problem.kind==='unfed'?'Sockets can add one.':'Move it, or choose Sockets to move that one.'};
});
/** Puts the drawing on the page. In 3D nobody sees it, so it waits until Plan is shown again. */
function showDrawing(){if(!model&&drawing){showFloors(drawing.floors);showLines(drawing.lines);}}
function paint(){
  const plan=current(),view=preview?.view??base;
  drawing=draw(plan,view,base,selected);
  problems=plateProblems(plan,view);warnings=[...drawing.warnings,...plateWarnings(plan,view)];
  showDrawing();sockets.paint(!refilled);refilled=false;
  el('areas').innerHTML=drawing.rows;
  if(preview)left=noLongerTouches(plan,leftBehind(saved(),preview));
  warn(warnings);
  // Only an earlier Willow has pieces that are drawn but are not objects.
  const reference=isEarlierWillow(doc.plan);
  el('interior').style.display=input('art').checked&&reference?'':'none';
  input('art').closest('label')?.toggleAttribute('hidden',!reference);
  svg.classList.toggle('draft',input('draft').checked);showBegin();keepField();
  for(const one of homeKinds)one.checked=one.value===(isApartment(doc.plan)?'apartment':'house');
  // The heading follows a drag, so that a turned bed does not keep its old size there.
  const heading=element.selectedOptions[0];
  if(heading?.value&&heading.value===selected){const text=caption(plan,selected);if(heading.text!==text)heading.text=text;}
  title();
  const branch=doc.branches[doc.active];
  button('undo').disabled=!branch?.cursor&&!preview&&!start;
  button('redo').disabled=!branch||branch.cursor===branch.steps.length-1;
  markSaved();
  if(model&&scene){try{showScene();}catch(e){showPlan();error(message(e));}}
}
/** The panel is called after the tool that draws, or after what is selected. */
function title(){
  if(sockets.open){el('panel-title').textContent=el('sheet-name').textContent=sockets.title();return;}
  const name=isDrawing(tool)?tool:selected?objectName(current(),selected):space?'Space without a name':'';
  el('panel-title').textContent=name||'Properties';
  el('sheet-name').textContent=furniture.open?'Furniture':isDrawing(tool)?tool:selected?element.selectedOptions[0]?.text??name:name||'Properties and areas';
}
let warned='';
/** Overlaps and doors that stay shut: the selected object in full, and the others as quiet lines that select them. */
function warn(all:readonly Warning[]){
  const key=JSON.stringify([selected,left,all]);
  if(key===warned)return;
  warned=key;
  const box=el('warnings'),open=box.querySelector('details')?.open,focused=box.contains(document.activeElement);
  const own=[...(left?[{text:left}]:[]),...all.filter(({id})=>id===selected)],rest=all.filter(({id})=>id!==selected);
  const lines=own.map(({text,advice}:{text:string;advice?:string})=>{const p=document.createElement('p');p.className='told';p.textContent=`${text}.${advice?` ${advice}`:''}`;return p;});
  const others=rest.map(({id,text})=>{
    const b=document.createElement('button');b.type='button';b.className='other';b.textContent=text;b.title='Select it';
    b.onclick=()=>{select(id);focusDrawing();};return b;
  });
  box.replaceChildren(...lines);
  if(others.length>1){
    const more=document.createElement('details'),count=document.createElement('summary');
    count.textContent=`${others.length} ${own.length?'more ':''}things to check`;more.open=!!open;more.append(count,...others);box.append(more);
  }else box.append(...others);
  if(focused)(box.querySelector<HTMLElement>('summary,button')??el(model?'model':'drawing')).focus();
}
/** Another alternative keeps the camera when its outline is about the same, so that the two can be compared. */
function showScene(){
  // A home without rooms ends the walk, in the view that it was started from.
  if(walking){if(base.faces.length)listRooms();else{leaveWalk();if(!model)return;}}
  const {walls}=current(),outline=walls.length?extent(walls):undefined;
  scene?.update(current(),preview?.view??base);
  if(sceneBranch!==doc.active?!framed||!outline||!sameOutline(framed,outline):!framed&&outline){scene?.fit();framed=outline;}
  sceneBranch=doc.active;
  markScene();
}
const movable=()=>{const item=current().items.find(({id})=>id===selected);return !!item&&!item.locked;};
/** While an object is placed or can be moved, the arrow keys belong to it and not to the camera. */
function markScene(){
  if(!model)return;
  scene?.select(selected,!!placing||movable());
  if(space)scene?.point(`face:${base.faces.findIndex(face=>!face.room&&!!space&&contains(face.outline,space))}`);
}
/** Shows an item as it would be after a drag or with the typed size. */
function showItem(item:Item){
  const was=doc.plan.items.find(({id})=>id===item.id);
  const same=was&&(was.rotation??0)===(item.rotation??0)&&was.footprint.every((v,i)=>v===item.footprint[i]);
  propose(same?[]:[{type:'updateItem',item}]);
}
input('draft').onchange=input('art').onchange=paint;
function showPlan(){
  viewRequest++;endWalk();
  if(model){settle();model=false;scene?.release();}
  showDrawing();
  sceneBox.hidden=true;svg.style.display='';showBegin();sockets.paint();
  for(const id of ['out','in','scale'])el(id).hidden=false;
  markView();
  if(unfitted)fit();else camera();
  if(placing)hintPlacing(placing);
  else if(sockets.open)hintSockets();
  else hint(tool==='Pan'?PAN_HINT:'Click a wall, door or window to select it · Drag it or use the arrow keys');
}
button('plan').onclick=showPlan;
sceneBox.addEventListener('scene-context',e=>{
  const lost=(e as CustomEvent).detail.state==='lost';
  const notice='3D graphics interrupted. Continue editing in Plan.';
  button('model').disabled=lost;
  if(lost&&model){showPlan();error(notice);}
  if(!lost&&el('error').textContent===notice)error('');
});
/** The switch in the header shows which of the three views is open. */
function markView(){
  const now=walking?'walk':model?'model':'plan';
  for(const id of ['plan','model','walk'])button(id).setAttribute('aria-pressed',String(id===now));
}
button('model').onclick=()=>{if(walking)endWalk();else void openModel();};
/** Returns whether the 3D view is open now, and not something that was chosen meanwhile. */
async function openModel():Promise<boolean>{
  if(model)return true;
  const request=++viewRequest;
  const mountScene=await import('./scene/index.ts').then(({mountScene})=>mountScene,()=>undefined);
  // Plan or a drawing tool was chosen while the 3D code was loading.
  if(request!==viewRequest)return false;
  if(!mountScene){
    // Chromium remembers a failed module download until the page reloads, so importing again cannot work.
    notify('model','The 3D view could not be loaded. You can keep working in Plan, or reload the page to try again. Saved work is kept when you reload.',
      [['Reload to try again',reload],['Close',()=>notify('model')]]);
    hint('The 3D view could not be loaded.');
    return false;
  }
  notify('model');
  try{
    model=true;sceneBox.hidden=false;svg.style.display='none';showBegin();if(sockets.adding)addPlate();sockets.paint();
    if(tool!=='Select'&&tool!=='Pan')setTool('Select');
    scene??=mountScene(sceneBox,current(),hands);scene.pan(tool==='Pan');
    showScene();
    for(const id of ['out','in','scale'])el(id).hidden=true;
    markView();
    hintScene();
  }catch(e){if(request===viewRequest){showPlan();error(`3D unavailable. ${message(e)}`);}}
  return model;
}
/** What the mouse and the keys do in 3D with the present selection. */
function hintScene(){
  if(walking){hint(whereabouts());return;}
  if(tool==='Pan'){hint(PAN_HINT);return;}
  const item=current().items.find(({id})=>id===selected),turn='Drag to orbit · Scroll to zoom';
  if(placing)hintPlacing(placing);
  else if(sockets.open)hintSockets();
  else if(item?.locked)hint(`This furniture is locked. Unlock it to move or rotate it. · ${turn}`);
  else if(item)hint('Drag the selected furniture to move it · Drag elsewhere to orbit · R rotates · Delete removes · Esc clears');
  else if(selected)hint(`Edit the selection in Properties · Click to select · ${turn}`);
  else hint(`Click to select · ${turn} · Right-drag to pan`);
}

const walkRoom=el<HTMLSelectElement>('walk-room');
/** The room someone walks in, and the one last named in the status line. Empty means outside. */
let here='',told='',telling=0;
/** How far down the page of a narrow window was before the walk. */
let scrolled=0;
const roomName=(id:string)=>[...walkRoom.options].find(option=>option.value===id)?.text??'';
const whereabouts=()=>here?`You are in ${roomName(here)}`:'You are outside the home';
/** The status line is hidden in a narrow window, so the bar says it there. */
const tell=(text:string)=>{hint(text);el('walk-note').textContent=text;};
function listRooms(){
  const called=roomNames(base.faces),names=base.faces.map((face,i)=>[roomId(face,i),called[i]??''] as const);
  const outside=new Option('Outside','');
  // Without a way out nobody can be there. The list still needs a name for it.
  outside.hidden=outside.disabled=!waysOut(doc.plan,base).length;
  walkRoom.replaceChildren(outside,...names.map(([id,name])=>new Option(name,id)));
  walkRoom.value=here;
  walkMap.draw(doc.plan,base,new Map([['','Outside'],...names]),!walking);
}
/** A click on the small plan leaves the keys with the picture, as a choice in the list of rooms does. */
const walkMap=mountWalkMap(el('walk-map'),el('walk-bar'),to=>{if(scene?.standAt(to)){told=here;tell('');hint(whereabouts());}focusDrawing();});
const stick=mountJoystick(el('walk-stick'),(forward,right)=>scene?.push(forward,right));
const runsOf=(plate:string,module:number)=>doc.plan.plates?.find(({id})=>id===plate)?.modules[module]?.runs;
/** What the pointer means during a walk: a switch, or the room where a click leads. */
const aimed={room:'',switch:''};
function showAim(x:number,y:number){
  const label=el('walk-aim'),name=aimed.switch||aimed.room;
  label.textContent=name;
  if(name)label.style.transform=`translate(${Math.min(x+14,innerWidth-label.offsetWidth-8)}px,${y+16}px)`;
}
/** Without a mouse, one key changes all lamps of the room. */
function switchRoom(){
  const {switched,others}=roomLamps(doc.plan,base,here),off=scene?.lampsOff(),on=!switched.some(id=>!off?.has(id));
  if(!switched.length){tell(here?`No switch turns on a lamp in ${roomName(here)}. Place one with Sockets in Plan.`:'Go into a room to use its switches.');return;}
  scene?.turn(switched,on);
  tell(`${others?`In ${roomName(here)}, the lamps with a switch`:`The lamps in ${roomName(here)}`} are ${on?'on':'off'}`);
}
const walker:WalkApp={
  room(id){
    here=walkRoom.value=id;walkMap.room(id);
    el('walk-note').textContent='';
    // Someone who only cuts a corner is not told about every room on the way.
    clearTimeout(telling);
    telling=window.setTimeout(()=>{if(walking&&told!==here){told=here;hint(whereabouts());}},300);
  },
  way(end){if(end==='cut off')tell('No way leads there on foot, so this is the nearest spot. The room list goes straight to any room.');},
  stands:walkMap.stands,
  // The own room needs no name. The next one has it beside the pointer, so nobody has to guess what is behind a door.
  aims(room,x,y){aimed.room=room&&room!==here?roomName(room):'';showAim(x,y);},
  points(at,x,y){const runs=at&&runsOf(at.plate,at.module);aimed.switch=!at?'':runs?.length?`${runsName(doc.plan,runs)} · ${at.on?'on':'off'}`:'Spare switch';showAim(x,y);},
  switched(plate,module,on){tell(switchText(doc.plan,runsOf(plate,module),on));},
};
function showWalk(on:boolean){
  if(on)scrolled=scrollY;
  walking=on;
  document.body.classList.toggle('walking',on);
  if(!on)stick.end();
  el('walk-bar').hidden=!on;el('walk-bar').classList.remove('known');
  markView();
  if(!on)scrollTo(0,scrolled);
}
/** What started the walk gets the focus back after it. */
let doorway:HTMLElement|undefined;
/** Walks from the selection, or from the front door. From Plan it opens the 3D view first. */
async function startWalk(){
  if(walking)return;
  settle();
  const plan=!model;
  doorway=document.activeElement instanceof HTMLElement&&document.activeElement.id==='walk-here'?document.activeElement:button('walk');
  if(plan){
    hint('Opening the walk…');
    if(!await openModel())return;
  }
  // Something may have changed while the 3D code was loading.
  settle();
  if(!scene||walking)return;
  fromPlan=plan;
  if(furniture.open||placing){furniture.hide();setTool('Select');}
  error('');here='';el('walk-note').textContent='';listRooms();showWalk(true);
  scene.evening(evening);
  const began=scene.walk(selected,walker);
  if(!began){
    showWalk(false);if(plan)showPlan();
    hint(base.faces.length?'No room has a free spot to stand in.':'Draw walls around a room first. Then you can walk in it.');return;
  }
  told=here;
  hint(began==='instead'?`There is no free spot by the selection. ${whereabouts()}`:whereabouts());
  focusDrawing();
}
function endWalk(){
  if(!walking)return;
  const elsewhere=document.querySelector('header')?.contains(document.activeElement);
  clearTimeout(telling);showWalk(false);scene?.leave();
  if(!elsewhere)(doorway?.isConnected?doorway:button('walk')).focus({preventScroll:true});
  if(model)hintScene();
}
/** Ends the walk in the view that it was started from. */
function leaveWalk(){endWalk();if(fromPlan)showPlan();}
button('walk').onclick=()=>void startWalk();
button('walk-end').onclick=leaveWalk;
/** Evening or day. It is a way to look at the home and no part of the plan, so it lasts until the page is closed. */
let evening=false;
const hasSwitches=()=>doc.plan.plates?.some(({modules})=>modules.some(({runs})=>runs?.length));
function eveningText(){
  const off=scene?.lampsOff(),dark=doc.plan.items.filter(item=>off?.has(item.id)&&isLamp(item)).length;
  return `${dark?`It is evening. ${dark===1?'1 lamp is':`${dark} lamps are`} off.`:'It is evening and all lamps are on.'}${hasSwitches()?' Click a switch, or press L for the whole room.':''}`;
}
button('walk-evening').onclick=event=>{
  evening=!evening;
  button('walk-evening').setAttribute('aria-pressed',String(evening));
  scene?.evening(evening);
  tell(evening&&hasSwitches()&&matchMedia('(pointer:coarse)').matches?'Tap a switch to turn its lamps off or on.':'');hint(evening?eveningText():'It is day.');
  // After a click the letters walk again.
  if(event.detail)focusDrawing();
};
/** Who has looked around or walked knows how. In a small window that makes the bar smaller. */
sceneBox.addEventListener('pointerup',()=>el('walk-bar').classList.toggle('known',walking));
/** What someone last used on a list during a walk. */
let chooses:'mouse'|'keys'|undefined;
walkRoom.onchange=()=>{
  const room=walkRoom.value;
  if(scene?.goTo(room)){told=here;tell('');hint(whereabouts());el('walk-note').textContent=chooses==='keys'?'Press Enter to walk from here with W A S D.':'';return;}
  walkRoom.value=here;
  tell(`${roomName(room)} has no free spot to stand in.`);
};
/** After a choice with the mouse the letters walk again. With the keyboard they stay with the list, to choose another entry by arrow or by its first letters, until Enter. */
for(const list of [walkRoom,projects]){
  const walkOn=()=>{el('walk-note').textContent='';focusDrawing();};
  let chosen=false;
  list.addEventListener('pointerdown',()=>{chooses='mouse';});
  list.addEventListener('keydown',event=>{
    // Whoever picked the same room again, or closed the list, has the focus still in it. Then the first letter walks.
    const {key,code}=event,closed=CSS.supports('selector(:open)')&&!list.matches(':open');
    if(walking&&chooses==='mouse'&&closed&&/^Key[WASDQE]$/.test(code)&&!event.ctrlKey&&!event.metaKey&&!event.altKey){
      event.preventDefault();event.stopPropagation();focusDrawing();
      document.activeElement?.dispatchEvent(new KeyboardEvent('keydown',{key,code,bubbles:true,cancelable:true}));return;
    }
    // Enter would open the closed list. Right after a choice by arrow or letter it means that this is the one.
    if(walking&&chosen&&key==='Enter'){event.preventDefault();walkOn();return;}
    chooses='keys';
  });
  list.addEventListener('blur',()=>{chosen=false;});
  list.addEventListener('change',()=>{chosen=true;if(walking&&chooses==='mouse')focusDrawing();});
  // An open list keeps its keys to itself. Only the Enter that chose from it comes up here, after the choice.
  list.addEventListener('keyup',event=>{if(walking&&chosen&&event.key==='Enter')walkOn();});
}

/** Why the view changed from 3D to Plan. It stays in the status line until the first click. */
let moved='';
const PAN_HINT='Drag to pan · Scroll to zoom';
let colouring=false;
function setTool(value:Tool){
  colouring=false;sockets.show(false);
  el('selection').classList.remove('colouring');
  tool=value;row=undefined;start=undefined;space=undefined;moved='';snapTarget=undefined;pointer=undefined;arm();
  for(const b of document.querySelectorAll('nav button'))b.setAttribute('aria-pressed',String(b.id===(furniture.open?'Furnish':tool)));
  scene?.pan(value==='Pan');
  svg.style.cursor=value==='Pan'?'grab':value==='Select'?'default':'crosshair';
  inspect();showBegin();title();
  const says=sentence(value);note(says);
  hint(value==='Pan'?PAN_HINT:value==='Wall'?`${says.replace(/\.$/,'')} · Hold Alt to place it freely`:says||'Click a wall, room, door, window or object to select it · Drag to move it · Every change is saved at once');
}
for(const key of Object.keys(icons) as Tool[]){
  const b=document.createElement('button');b.id=key;
  b.innerHTML=`<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="${icons[key]}"/></svg>${key}`;
  b.onclick=()=>{
    settle();furniture.hide();
    const from3d=model;
    // Selecting and panning work in both views. The others draw in Plan.
    if(key!=='Select'&&key!=='Pan'||!model)showPlan();
    select('');if(!model||key==='Pan')setTool(key);
    if(from3d&&!model){moved=`${{Wall:'Walls are drawn',Room:'Rooms are drawn'}[key as string]??`${key}s are placed`} in Plan`;hint(`${moved} · ${el('hint').textContent}`);}
  };
  el(key==='Select'||key==='Pan'?'navigate':'build').append(b);
}
document.querySelector('nav')?.insertAdjacentHTML('beforeend','<button type="button" id="Furnish" aria-pressed="false" aria-controls="furniture-panel"><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 11V8a3 3 0 0 1 3-3h8a3 3 0 0 1 3 3v3M3 11h3v4h12v-4h3v7H3zM6 18v2M18 18v2"/></svg>Furnish</button>');

button('Wall').before(button('Room'));
el('interiors').append(button('Furnish'));
el('interiors').insertAdjacentHTML('beforeend','<button type="button" id="Colours" aria-pressed="false"><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 3h14v6H4zM18 6h3v6h-9v3M10 15h4v6h-4z"/></svg>Colours</button>');
el('interiors').insertAdjacentHTML('beforeend','<button type="button" id="Sockets" aria-pressed="false" aria-controls="sockets-panel"><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 4h16v16H4z"/><path stroke-width="3" d="M12 8.5h.01M8.5 14.5h.01M15.5 14.5h.01"/></svg>Sockets</button>');
button('Sockets').onclick=()=>{
  if(sockets.open){setTool('Select');return;}
  settle();
  if(model)showPlan();
  openSockets();openSheet(true);
};
/** Opens the switches and sockets, with one of them selected or none. */
function openSockets(id=''){
  furniture.hide();setTool('Select');sockets.show(true);
  button('Select').setAttribute('aria-pressed','false');button('Sockets').setAttribute('aria-pressed','true');
  camera();choose(id);hintSockets();
}
function hintSockets(){
  if(sockets.adding)hint('Click a wall to place it · Arrows choose a room · Enter places it · Hold Alt to place it freely · Esc cancels');
  else if(chosenPlate())hint(model?'Change it in the panel · Delete removes it · Esc closes it':'Drag it, or use the arrow keys · Delete removes it · Esc closes it');
  else hint(doc.plan.plates?.length?'Click a mark to change it, or drag it along its wall · Esc closes the tool':'Suggest fills the whole home at once · Every step can be undone');
}
/** The next click on the plan places a plate of this kind. Without one that ends. */
function addPlate(kind?:Kind){
  if(kind&&model)showPlan();
  if(kind)choose('');
  roomIndex=0;guide('');sockets.arm(kind);svg.style.cursor=kind?'copy':'default';title();
  if(kind){openSheet(false);focusDrawing();}
  hintSockets();note(kind?'Tap a wall to place it.':'');
}
const plateGhost=(at:Point,free:boolean)=>{const coming=sockets.landing(at,free);guide(coming?sockets.ghost(coming):'');};
function placePlate(at:Point,free=false){
  const coming=sockets.landing(at,free);
  if(!coming){error('Click a free piece of wall in a room. Doors and windows leave no space there.');return;}
  const plate={...coming,id:nextId('plate')};
  sockets.arm();guide('');svg.style.cursor='default';
  change([{type:'createPlate',plate}],'place',plate.id);
}
/** What of the plan was shown before the wall of a plate opened, with what is shown since then. */
let viewed:{readonly center:Point;readonly zoom:number;readonly span:number;now:string}|undefined;
const viewNow=()=>[center.x,center.y,zoom,span].join();
/** Brings a room into the picture while its wall is open, and afterwards what was there before, unless someone went elsewhere. */
function look(outline:readonly Point[]|undefined){
  if(!outline){
    if(viewed?.now===viewNow())({center,zoom,span}=viewed);
    viewed=undefined;
  }else{
    viewed??={center,zoom,span,now:''};
    const xs=outline.map(({x})=>x),ys=outline.map(({y})=>y),[left,right,top,bottom]=[Math.min(...xs),Math.max(...xs),Math.min(...ys),Math.max(...ys)],wide=Math.max(1,svg.clientWidth);
    center={x:(left+right)/2,y:(top+bottom)/2};
    zoom=Math.max(.25,Math.min(8,span/Math.max(right-left+1500,(bottom-top+1500)*wide/Math.max(1,svg.clientHeight),8.5*wide)));
    viewed.now=viewNow();
  }
  if(!model)camera();
}
const sockets=mountSockets({
  saved,current:()=>preview??saved(),selected:()=>selected,inPlan:()=>!model,problems:()=>problems,id:nextId,
  choose(id){settle();choose(id);if(model)markScene();hintSockets();},
  change:(edits,id,text='',next='')=>change(edits,'other',id,text,next),
  reading:edits=>reading(edits,()=>'other'),
  refuse:why=>refuse(new FieldError(why)),
  remove(){if(removeSelected())focusDrawing();},focus:focusDrawing,
  place:addPlate,
  hold(pointer,plate){drag={pointer,origin:{x:0,y:0},center,item:undefined,pan:false,moved:false,plate};},
  held:()=>drag,drop(){settle();sockets.paint();},cancel,push,look,snaps:()=>input('snap').checked,
});
button('Colours').onclick=()=>{
  settle();furniture.hide();
  const id=selected;
  select('');colouring=true;
  button('Select').setAttribute('aria-pressed','false');button('Colours').setAttribute('aria-pressed','true');
  pickColour(id);
};
function pickColour(id:string){
  choose(id);
  const available=!el('finishes').hidden;
  el('selection').classList.toggle('colouring',available);
  const text=available?'Choose a finish below, or pick another room or object.':'Choose a named room or a piece of furniture to change its colours.';
  hint(text);note(text);
  if(available){openSheet(true);side.scrollTop=0;}
  else el('fields').textContent=text;
}

/** Shows what these edits would do, or tells why they do not work. */
function propose(edits:Edit[],how:How='other',id=selected){
  preview=undefined;wrong=false;
  try{
    if(edits.length)preview={...previewProposal(doc.plan,edits,doc.plan.revision),id};
    error('');
  }catch(e){wrong=true;refuse(e,how);paint();return;}
  paint();
  if(preview)describe();
  else{note('');if(selected)hint(`${objectName(doc.plan,selected)} is as it was`);}
}
/** Saves what is shown, as one step to undo. */
function keep(text='',next=''){
  if(!preview)return;
  const before=saved(),made=preview,{id}=made,item=made.plan.items.find(one=>one.id===id),added=!!item&&!inPlan(before.plan,id);
  const what=text||(added?`${kindTitle(item)} added`:summary(before,made,id)),behind=noLongerTouches(made.plan,leftBehind(before,made));
  save(record(doc,made.plan),made.view,id);
  left=behind;
  if(left)warn(warnings);
  done([what,...warnings.filter(one=>one.id===id).map(one=>one.text)??[],left].filter(Boolean).join(' · '),next);
}
/** Makes and saves a change in one go. Returns whether it works. */
function change(edits:Edit[],how:How='other',id=selected,text='',next=''){
  try{preview={...previewProposal(doc.plan,edits,doc.plan.revision),id};}
  catch(e){refuse(e,how);return false;}
  keep(text,next);
  return true;
}
/** Nothing is dragged or typed any more, and the home is as it was saved. */
function restore(){
  preview=undefined;wrong=false;left='';note('');
  inspect();paint();
}
/**
 * Ends what is being dragged or typed, because it is finished or because something else begins. What works is saved. What
 * does not is dropped, and the reason stays until the next click or key.
 */
function settle(){
  const held=drag?.pan?undefined:drag,fields=[...document.querySelectorAll<HTMLInputElement>('#fields input,#plate-height')];
  if(held)drag=undefined;
  if(held?.room){
    guide('');
    if(preview)keep(`${held.room.name} added${held.room.inside?`, ${held.room.inside} inside`:''}`);
    else if(wrong){restore();refuse(held.room.problem,'room');toldAt=turn;}
    return;
  }
  if(preview&&!wrong){keep();return;}
  if(!wrong){if(fields.some(typingIn)||held?.moved)restore();return;}
  const why=el('error').textContent??'',name=inPlan(doc.plan,selected)?`${objectName(doc.plan,selected)} stays as it was`:'';
  restore();
  if(name&&!why.startsWith(name))el('error').textContent=`${name}. ${why}`;
  if(name)hint(`${name} · ${reasons()}`);
  toldAt=turn;
}
/** Saves a finish at once. Returns why not. */
function chooseFinish(id:string,use:FinishUse,name:string):string{
  settle();
  try{save(record(doc,applyEdit(doc.plan,{type:'setFinish',id,use,name},doc.plan.revision)));}
  catch(e){return message(e);}
  done(`${objectName(doc.plan,id)} · ${finishLabel(use,name)} ${{floor:'floor',walls:'walls',fabric:'fabric',wood:'wood',worktop:'worktop'}[use]} saved`);
  return '';
}
/** Whether the home is a house or an apartment. It decides what lies around it in 3D and in a walk. */
const homeKinds=document.querySelectorAll<HTMLInputElement>('[name=home]');
for(const one of homeKinds)one.onchange=()=>{
  const home:HomeKind=one.value==='apartment'?'apartment':'house';
  settle();
  save(record(doc,applyEdit(doc.plan,{type:'setHome',home},doc.plan.revision)));
  if(home==='apartment')done('This home is an apartment now','3D shows its building, and Walk the street');
  else done('This home is a house now');
};
const options=mountToolOptions(el('tool-options'),why=>error(why),()=>{select(selected);focusDrawing();});
const finishes=mountFinishes(el('finishes'),chooseFinish);
function inspect(){
  const wall=chosenWall(),o=chosenOpening(),room=chosenRoom(),item=chosenItem(),entity=wall??o??room??item,draws=isDrawing(tool)&&tool!=='Room';
  const fields=el('fields');
  fields.oninput=null;refilled=true;
  if(sockets.open){showFields(fields,'','');finishes.show(undefined);return;}
  options.show(tool,draws&&entity?objectName(doc.plan,selected):'');
  finishes.show(draws?undefined:room?{room}:item?{item}:undefined);
  if(draws){
    // Someone who draws walls corner by corner can type how long the last one is.
    const r=wall&&start&&row?.walls.includes(wall.id)?axis(wall):undefined;
    showFields(fields,r?lengthField('length','Length of the last wall',r.max-r.min):'',selected);
    if(r)fields.oninput=()=>reading(()=>wallLengthEdits(doc.plan,selected,mm('length'),'start'),()=>'length');
    return;
  }
  if(!entity){
    const at=space&&base.faces.find(face=>space&&contains(face.outline,space));
    if(at){
      showFields(fields,spaceFields(),'space');
      const id=nextId('room'),{x,y}=labelPoint(at.outline),anchor={x:Math.round(x),y:Math.round(y)};
      fields.oninput=()=>reading(()=>{
        const name=nameTyped();
        return name?[{type:'assignRoom',room:{id,name,anchor:contains(at.outline,anchor)?anchor:space??anchor}}]:[];
      },()=>'other',id);
      return;
    }
    const unnamed=base.faces.some(face=>!face.room)?'<p>A space without a name cannot keep a finish. Click it to give it a name.</p>':'';
    showFields(fields,tool==='Room'?'':`<p>Click something on the plan, or choose it from the list. Use Room or Wall to draw more.</p>${unnamed}`,'');return;
  }
  const face=room&&base.faces.find(f=>f.room?.id===room.id);
  const size=face&&clearSize(face);
  const host=o&&doc.plan.walls.find(w=>w.id===o.host);
  const body=wall?wallFields(wall):o&&host?openingFields(o,host):room?roomFields(room.name,size):item?furnitureFields(item):'';
  showFields(fields,`${room?`<button type="button" id="walk-here">${button('walk').querySelector('svg')?.outerHTML??''}Walk from this room</button>`:''}<fieldset ${entity.locked?'disabled':''}>${body}<button type="button" data-remove>${room?'Remove name':'Delete'}</button></fieldset><button type="button" id="lock">${entity.locked?'Unlock':'Lock'}</button>${item?'<button type="button" id="duplicate" aria-label="Duplicate this furniture" title="Ctrl+D">Duplicate</button>':''}`,selected);
  fields.oninput=e=>{
    let how:How='other';
    reading(()=>entries(saved(),selected,about=>{how=about;},(resized,was)=>onWall(was)&&hangAgain(resized,was,saved())||resized),()=>how);
    // A choice from a list is made at once. Nobody is still typing it.
    if(e.target instanceof HTMLSelectElement)settle();
  };
  const press=(selector:string,run:()=>void)=>{const b=fields.querySelector<HTMLButtonElement>(selector);if(b)b.onclick=run;};
  press('[data-rotate]',rotate);
  press('#lock',()=>{
    const locked=!entity.locked;
    save(record(doc,applyEdit(doc.plan,{type:'lock',id:selected,locked},doc.plan.revision)));
    done(`${objectName(doc.plan,selected)} ${locked?'locked':'unlocked'}`);
  });
  press('#walk-here',()=>void startWalk());
  press('[data-remove]',()=>{if(removeSelected())focusDrawing();});
  press('#duplicate',duplicate);
}
/** Shows what the fields say now. `how` is asked after the edits, because it depends on what was typed. */
function reading(edits:()=>Edit[],how:()=>How,id=selected){
  let made:Edit[];
  try{made=edits();}catch(e){preview=undefined;wrong=true;refuse(e,how());paint();return;}
  propose(made,how(),id);
}
// What is typed is saved when its field is left, and when anything else is pressed, also where that leaves the focus in the field.
onLeaving(el('fields'),settle);onLeaving(el('sockets-body'),settle);
/** A field of the object that is selected. */
const ownField=(target:EventTarget|null):boolean=>target instanceof HTMLInputElement&&(target.id==='plate-height'||el('fields').contains(target));
// Keep the swatch under the pointer until click. On blur an invalid size gets
// a longer explanation above the palette, which can move the intended target.
el('finishes').addEventListener('mousedown',e=>{
  if(wrong&&el('fields').contains(document.activeElement))e.preventDefault();
});
el('finishes').addEventListener('change',e=>{if(e.target instanceof HTMLInputElement)e.target.focus();});
const inline=input('inline-size');
// Reuse the inspector's exact millimetres, parsing, preview and validation.
function editSize(field:HTMLInputElement,x:number,y:number){
  if(field.matches(':disabled')){hint('Unlock the selection to change its size.');return;}
  inline.defaultValue=inline.value=field.value;
  inline.inputMode=field.inputMode;
  inline.style.left=`${Math.max(8,Math.min(innerWidth-168,x-80))}px`;
  inline.style.top=`${Math.max(8,Math.min(innerHeight-52,y-22))}px`;
  inline.hidden=false;
  inline.oninput=()=>{
    field.value=inline.value;
    field.dispatchEvent(new Event('input',{bubbles:true}));
    inline.setAttribute('aria-invalid',String(wrong));
  };
  inline.onblur=()=>{
    inline.hidden=true;inline.removeAttribute('aria-invalid');
    settle();
  };
  inline.focus();inline.select();
}
inline.ondblclick=()=>inline.select();
inline.onkeydown=e=>{
  if(e.isComposing)return;
  if(e.key==='Escape'||e.key==='Enter'){
    e.stopPropagation();e.preventDefault();
    if(e.key==='Escape'){error('');restore();}
    else if(wrong){inline.select();return;}
    inline.blur();focusDrawing();
  }else if(e.ctrlKey||e.metaKey)e.stopPropagation();
};
document.addEventListener('click',e=>{
  if(e.target===inline||e.target instanceof Node&&el('finishes').contains(e.target))return;
  if(!ownField(e.target))settle();
},true);
function rotate(){
  const item=chosenItem();
  if(item&&!item.locked)change([{type:'updateItem',item:turned(item)}]);
}
/** Deletes what is selected, or only the name of a room. Returns whether that is possible. */
function removeSelected(){
  const held=doc.plan.openings.filter(({host})=>host===selected),id=selected;
  if(held.length){
    error(heldBy(doc.plan,id,held),held.map(one=>one.id));
    hint(`${objectName(doc.plan,id)} stays as it was · ${reasons()}`);
    return false;
  }
  const type=chosenPlate()?'deletePlate':chosenWall()?'deleteWall':chosenRoom()?'unassignRoom':chosenItem()?'deleteItem':'deleteOpening',text=removed(doc.plan,id);
  let next:ReturnType<typeof previewProposal>;
  try{next=previewProposal(doc.plan,[{type,id}],doc.plan.revision);}
  catch(e){refuse(e,'delete');return false;}
  save(record(doc,next.plan),next.view,'');
  hint(text);note(text);
  return true;
}
function duplicate(){
  settle();
  const item=chosenItem();
  if(!item){hint('Select furniture to duplicate it.');return;}
  const copy=duplicateFurniture(doc.plan,item,nextId('item'),base);
  change([{type:'createItem',item:copy}],'other',copy.id);
  focusDrawing();
}
/** Shows something as selected, or a space without a name by a point on its floor. The tool stays as it is. */
function choose(id:string,at?:Point){
  preview=undefined;wrong=false;left='';
  selected=inPlan(doc.plan,id)?id:'';
  space=!selected&&at&&base.faces.some(face=>!face.room&&contains(face.outline,at))?at:undefined;
  error('');note('');
  element.replaceChildren(new Option('Choose from the list',''),
    ...[...doc.plan.walls,...doc.plan.openings,...doc.plan.rooms,...doc.plan.items,...doc.plan.plates??[]].map(one=>new Option(caption(doc.plan,one.id),one.id)));
  element.value=selected;
  const floor=space&&base.faces.find(face=>space&&contains(face.outline,space));
  guide(floor?floorGuide(floor.outline):'');
  if(sockets.open)sockets.chose();
  inspect();paint();
}
function select(id:string,at?:Point){
  if(doc.plan.plates?.some(one=>one.id===id)){
    if(sockets.open)choose(id);else openSockets(id);
    if(model)markScene();
    return;
  }
  setTool('Select');choose(id,at);
  if(model)hintScene();
  if(space){hint('This space has no name yet · Type one under Properties');note('This space has no name yet. Open the panel to name it.');}
}
element.onchange=()=>{const id=element.value;settle();if(colouring)pickColour(id);else select(id);};
/** Everything that changes the project comes through here. `view` is what the engine made of the plan, if that is known already. */
function save(next:Project,view?:View,id=selected){
  // A held drag still refers to the previous document.
  if(drag&&!drag.pan)drag=undefined;
  doc=next;base=view??analyze(doc.plan);
  projects.replaceChildren(...doc.branches.map((b,i)=>new Option(b.name,String(i))));projects.selectedIndex=doc.active;
  if(row)start=nextCorner(row,doc.plan);
  choose(id,space);
  if(saving)void keeper.save();
}
/** Opens another plan. Nothing that was begun in the last one goes on in it. */
function openOther(next:Project){trace.clear();save(next);select(selected);}
/** One step back or forward. What is dragged or typed is a step already. */
function undo(way:-1|1){
  settle();
  if(way<0&&row&&start&&!rowWalls().length){
    row=undefined;start=undefined;guide('');paint();hint('The first corner is taken back · Click where the wall starts');return;
  }
  const branch=doc.branches[doc.active],before=saved();
  if(!branch?.steps[branch.cursor+way]){hint(`Nothing to ${way<0?'undo':'redo'}.`);return;}
  const next=travel(doc,way);
  // While walls are drawn the last one that is left can go on being changed.
  save(next,undefined,wallsOf(row,next.plan).at(-1)?.id??selected);
  const what=way<0?changeBetween(saved(),before):changeBetween(before,saved()),text=[way<0?'Undone':'Redone',what].filter(Boolean).join(' · ');
  hint([text,start?'Click the next corner':''].filter(Boolean).join(' · '));note(text);
}
let stands='Opening…';
/** Only what is in storage counts as saved. A drag or a half typed number is not. */
function markSaved(is=stands){
  stands=is;
  const text=preview||wrong?'Editing…':stands;
  if(el('saved').textContent!==text)el('saved').textContent=text;
}
const keeper=mountKeeper({
  write:project=>store?.save(project)??Promise.reject(new Error('No storage')),newest:()=>doc,
  tell(stands){markSaved(stands);if(stands==='Saved locally')notify('storage');},
  failed(conflict){
    if(conflict)explainConflict();
    else notify('storage','Your latest changes could not be saved in this browser. They are still on screen. Try again, or download a copy to keep them.',
      [['Try again',keeper.save],['Download a copy',downloadCopy]]);
  },
});
function explainConflict(){
  notify('storage','Another tab saved this project first, so changes in this tab are not being saved. Download a copy of this tab, then reload to open the other version.',
    [['Download a copy',downloadCopy],['Reload',reload]]);
}
function explainUnreadable(raw:unknown,lead='Your saved project could not be opened. It is still stored in this browser and has not been changed.'){
  notify('storage',`${lead} The plan shown is an example, and work done now is not being saved.`,
    [['Download stored copy',()=>deliver(JSON.stringify(raw),'plan-studio-stored-copy.json')],['Set it aside and save here',async()=>{
      try{await store?.setAside();}
      catch(e){
        if(e instanceof SaveConflict)explainConflict();
        else explainUnreadable(raw,'The stored project could not be set aside, so it is still in place and has not been changed.');
        return;
      }
      saving=true;hint('Saving here again. The project set aside is kept under Files.');
      await keeper.save();
    }]]);
}
/** The button that was pressed is gone or disabled afterwards, so the drawing takes the focus and its keys. */
function focusDrawing(){(model?sceneBox.querySelector('canvas'):svg)?.focus({preventScroll:walking});}
(document.querySelector('.skip') as HTMLElement).onclick=e=>{e.preventDefault();focusDrawing();};
// Once pressed, the words beside an arrow make room for what it changed, until the pointer or the focus comes back.
for(const one of [button('undo'),button('redo')]){
  one.addEventListener('click',()=>one.classList.add('pressed'));
  for(const back of ['pointerenter','pointerleave','focus'])one.addEventListener(back,()=>one.classList.remove('pressed'));
}
for(const [id,way] of [['undo',-1],['redo',1]] as const)button(id).onclick=()=>{
  undo(way);
  if(document.activeElement===document.body||button(id).disabled&&document.activeElement===button(id))focusDrawing();
};
/** On a phone Properties is a sheet at the bottom. Closed, it names what is selected and tells what was done. */
const sheet=button('sheet'),side=document.querySelector('aside') as HTMLElement;
function openSheet(on:boolean){side.classList.toggle('open',on);sheet.setAttribute('aria-expanded',String(on));}
sheet.onclick=()=>openSheet(!side.classList.contains('open'));
/** An empty plan offers a first room by its size. Drawing, placing and 3D have their own way to begin. */
function showBegin(){el('begin').hidden=model||tool==='Wall'||tool==='Room'||!!preview||!!placing||doc.plan.walls.length>0||!!trace.bounds();}
button('begin-walls').onclick=()=>{setTool('Wall');focusDrawing();};
(el('begin') as unknown as HTMLFormElement).onsubmit=e=>{
  e.preventDefault();
  const found=firstRoom(input('begin-width').value,input('begin-depth').value,input('begin-name').value,nextId);
  el('begin-problem').textContent='problem' in found?found.problem:'';
  if('problem' in found){input(`begin-${found.field}`).focus();return;}
  save(record(doc,applyProposal(doc.plan,found.edits,doc.plan.revision)));
  const room=doc.plan.rooms[0];
  if(room)select(room.id);
  fit();focusDrawing();done(`${room?.name} is drawn`,'Add more with Room or Wall, or place a Door and a Window');
};
/** Opens another plan in the view that is shown now. */
function openPlan(next:Project){openOther(next);if(model)unfitted=true;else fit();}
projects.onchange=()=>openPlan(activate(doc,projects.selectedIndex));
for(const [id,opener] of [['plan-menu','plan-options'],['files-menu','files']] as const){
  const menu=el(id);
  menu.addEventListener('beforetoggle',e=>{
    if((e as ToggleEvent).newState!=='open')return;
    const {left,bottom}=button(opener).getBoundingClientRect();
    menu.style.left=`${Math.max(8,Math.min(left,innerWidth-232))}px`;menu.style.top=`${bottom+4}px`;
  });
  // Closing first gives the focus back to the button of the menu. A dialog that opens then returns it there too.
  menu.addEventListener('click',e=>{if((e.target as Element).closest('button'))menu.hidePopover();},true);
}
el('plan-menu').addEventListener('beforetoggle',()=>{
  const only=doc.branches.length<2;
  button('remove').disabled=only;el('only').hidden=!only;button('deleted').hidden=!deleted.length;
});
/** Two plans next to each other, in a window over this page. Everything here stays as it is until someone goes on with one of them. */
async function showCompare(){
  const open=await import('./compare/index.ts').then(({open})=>open,()=>undefined);
  if(!open){
    notify('compare','Compare could not be loaded. You can keep working, or reload the page to try again. Saved work is kept when you reload.',[['Reload to try again',reload],['Close',()=>notify('compare')]]);
    return;
  }
  notify('compare');
  // A second click came while the code was loading, or something else was opened since. What is open stays on top.
  if(document.querySelector('dialog[open]'))return;
  settle();
  open({versions:doc.branches.map(({name,steps,cursor})=>({name,plan:steps[cursor] as Plan})),active:doc.active,mode:model?'3d':'plan',
    work(index,mode){
      if(index!==doc.active)openPlan(activate(doc,index));
      if(mode==='plan')showPlan();else if(walking)endWalk();else{void openModel().then(shown=>{if(shown)focusDrawing();});return;}
      focusDrawing();
    },
    copy:()=>button('copy').click()});
}
button('compare-with').onclick=()=>void showCompare();
button('remove').onclick=()=>{
  const at=doc.active,gone=doc.branches[at];
  if(!gone)return;
  openPlan(remove(doc));deleted.push({branch:gone,at});
  hint(`${gone.name} is deleted.`);showDeleted();
};
/** Every plan deleted since the page was opened, the last one at the end. */
const deleted:{readonly branch:Branch;readonly at:number}[]=[];
/** The way back for all of them. Closing it loses nothing, because the menu opens it again. */
function showDeleted(){
  const all=deleted.map(({branch})=>branch.name),one=all.length===1;
  if(!all.length){notify('deleted');return;}
  notify('deleted',`${listed(all)} ${one?'is':'are'} deleted, with ${one?'its':'their'} undo steps. You can bring ${one?'it':'them'} back until you close or reload this page.`,[
    ...deleted.toReversed().map((gone):[string,()=>void]=>{
      const {name,steps}=gone.branch,edits=steps.length-1,same=all.filter(other=>other===name).length>1;
      return [one?'Bring it back':`Bring back ${name}${same?` (${edits||'no'} change${edits===1?'':'s'})`:''}`,()=>{
        deleted.splice(deleted.indexOf(gone),1);openPlan(putBack(doc,gone.branch,gone.at));showDeleted();
        const now=doc.branches[doc.active]?.name;hint(now===name?`${name} is back.`:`${name} is back as ${now}.`);
      }];
    }),
    ['Close',()=>{notify('deleted');hint('Deleted plans stay in the menu beside the plan’s name until you close or reload this page.');}],
  ]);
}
button('deleted').onclick=()=>{showDeleted();el('notices').querySelector<HTMLElement>('[data-topic=deleted] button')?.focus();};

const furniture=mountFurniturePanel(entry=>{
  // A 3D view that is still loading does not take over from the object that was just chosen.
  if(!model)showPlan();
  select('');arm(entry);svg.style.cursor='copy';openSheet(false);
  roomIndex=0;
  hintPlacing(entry);focusDrawing();
},hint);
const newItem=({kind,width,height}:FurnitureCatalogEntry,{x,y}:Point):Item=>({id:nextId('item'),kind,footprint:[x-width/2,y-height/2,width,height],rotation:0});
/** Whether the object being placed belongs on a wall. */
const forWall=(entry:FurnitureCatalogEntry)=>hangsOnWall(newItem(entry,{x:0,y:0}));
function hintPlacing(entry:FurnitureCatalogEntry){hint(`Click ${forWall(entry)?'a wall':model?'a floor':'inside a room'} for ${entry.name} · Arrows choose a room · Enter places it · Esc cancels${model?' · Drag to orbit':''}`);}
function arm(entry?:FurnitureCatalogEntry){placing=entry;resting=undefined;guide('');furniture.mark(entry);markScene();}
function openFurniture(){
  furniture.show();select('');openSheet(true);
  hint('Choose an object, then click inside a room · Esc closes the furniture panel');
}
function closeFurniture(){openSheet(false);furniture.hide();setTool('Select');button('Furnish').focus();}
button('Furnish').onclick=()=>furniture.open?closeFurniture():openFurniture();
button('furniture-close').onclick=closeFurniture;

let roomIndex=0;
/** The sides with which the piece that is being placed lies on walls now. */
let resting:Sides|undefined;
const guide=(markup:string)=>{if(markup||el('guide').firstChild)el('guide').innerHTML=markup;};
const floorAt=(p:Point)=>base.faces.find(({outline})=>contains(outline,p))?.outline;
/** Where the piece that is being placed would go from this point, or nothing outside a room. */
function landing(anchor:Point,free:boolean):Item|undefined{
  if(!placing)return undefined;
  const item=newItem(placing,anchor),snaps=input('snap').checked&&!free,floor=floorAt(anchor);
  const onto=snaps&&hangsOnWall(item)?hang(item,anchor,saved(),{catches:centres(item)?150:0}):undefined;
  if(onto||!floor)return onto;
  const flat=snaps&&!hangs(item)?flush(item,floor,resting):undefined;
  resting=flat?.sides;
  return flat?.item??item;
}
/** The outline of that piece in its real size, before the click. */
function showLanding(anchor:Point,free:boolean){
  const item=landing(anchor,free);
  guide(item?itemGuide(item):'');
}
function placeFurniture(anchor:Point,free=false){
  const item=landing(anchor,free);
  if(!item){error('Click inside a room to place it. A room has walls on every side.');return;}
  if(!change([{type:'createItem',item}],'place',item.id,'',furniture.open?'Choose the next object, or press F to search':''))return;
  arm();svg.style.cursor='default';
  el('selection').scrollIntoView({block:'nearest'});
}
/** Whether an item hangs on a wall and stays there while it is changed. */
const onWall=(item:Item)=>hangsOnWall(item)&&input('snap').checked&&isHung(item,saved());
/** A quarter turn. What hangs on a wall goes to the next wall instead, because a turn would push it into its own. */
const turned=(item:Item)=>onWall(item)&&hangOnNext(item,saved())||rotateFurniture(item);
function world(e:MouseEvent){return new DOMPoint(e.clientX,e.clientY).matrixTransform(svg.getScreenCTM()?.inverse());}
const pixel=()=>span/zoom/svg.clientWidth;
/** Shows where the next click of the active tool goes. */
function aim(e:MouseEvent,free=e.altKey){
  if(tool==='Wall')snap(e,free);
  else if(tool==='Room'){pointer=e;guide(cornerGuide(cornerAt(e,undefined,undefined,free),doc.plan,pixel()));}
  else if(sockets.adding){pointer=e;plateGhost(world(e),free);}
  else if(placing){pointer=e;const {x,y}=world(e);showLanding({x:Math.round(x),y:Math.round(y)},free);}
}
function snap(e:MouseEvent,free=e.altKey){
  pointer=e;
  snapTarget=snapWall(world(e),doc.plan.walls,pixel(),start,snapTarget,input('snap').checked&&!free);
  const {point:p,kind}=snapTarget;
  guide(wallGuide(snapTarget,start,pixel()));
  hint(`${moved&&`${moved} · `}${{endpoint:'End of a wall',axis:'Middle of a wall',alignment:'In line with the end of a wall',grid:gridName(),free:'Placed freely'}[kind]} · ${lengths(p.x,p.y,', ')} · Click where the wall ${start?'ends':'starts'}${kind==='free'?'':' · Hold Alt to place it freely'}`);
  return p;
}
const rowWalls=()=>wallsOf(row,doc.plan);
function drawWall(p:Point){
  if(!start||!row)return;
  if(p.x===start.x&&p.y===start.y){error('The wall needs a length. Click a second point away from the first.');return;}
  const wall={id:nextId('wall'),start,end:p,thickness:options.thickness},before=row,rooms=base.faces.length;
  row={first:row.first,walls:[...rowWalls().map(({id})=>id),wall.id]};snapTarget=undefined;
  if(!change([{type:'createWall',wall}],'draw',wall.id,'New wall')){row=before;return;}
  const closed=base.faces.length-rooms,what=`New wall${closed>0?` · ${closed>1?`${closed} rooms`:'A room'} closed`:''}`;
  hint(`${what} · ${start?'Click the next corner · Backspace takes it back · Esc ends here':'Click where the next wall starts · Undo takes it back'}`);note(`${what} · Undo takes it back`);
}
/** Takes back the last wall of the row, with what was typed for it. */
function shortenRow(){
  const last=rowWalls().at(-1)?.id;
  do undo(-1);while(last&&doc.plan.walls.some(({id})=>id===last));
}
/** A corner of a room that is drawn, on the lines of walls or on the grid. */
const cornerAt=(e:MouseEvent,from?:Point,last?:CornerSnap,free=e.altKey)=>snapCorner(world(e),doc.plan.walls,pixel(),from,last,input('snap').checked&&!free);
/** A name that no room has yet. */
function freeRoom(){for(let i=doc.plan.rooms.length+1;;i++)if(!doc.plan.rooms.some(({name})=>name===`Room ${i}`))return `Room ${i}`;}
/** The rectangle follows the pointer, with the walls that it would add and its size inside. */
function stretch(e:PointerEvent){
  const room=drag?.room;
  if(!drag||!room||!drag.moved&&Math.hypot(e.clientX-room.x,e.clientY-room.y)<4)return;
  const to=cornerAt(e,room.from.point,room.to),{point:p}=room.from,{point:q}=to;
  if(drag.moved&&room.to?.point.x===q.x&&room.to.point.y===q.y)return;
  drag.moved=true;room.to=to;
  preview=undefined;wrong=false;delete room.inside;
  try{
    const {plan,view,inside}=addRoom(doc.plan,p,q,{wall:()=>nextId('wall'),room:{id:room.id,name:room.name}});
    preview={plan,view,id:room.id};room.inside=lengths(inside.width,inside.depth);error('');
  }catch(problem){
    wrong=true;room.problem=problem;
    // Every room begins too small.
    if(problem instanceof RoomError&&problem.code==='small')error('');else refuse(problem,'room');
  }
  paint();
  guide(`${cornerGuide(to,doc.plan,pixel())}${roomGuide(p,q,room.inside??'')}`);
  if(room.inside){hint(`${room.name} · ${room.inside} inside · Let go to add it · Esc drops it`);note(`${room.name} · ${room.inside} inside`);}
  else if(!el('error').textContent)hint('Drag further to make the room larger · Esc drops it');
}
/** A click with Room names the space under it, or selects the room that is there. */
function nameSpace(at:Point){
  const face=base.faces.find(({outline})=>contains(outline,at));
  if(!face){error('Drag from one corner of the new room to the opposite one. Its walls are drawn for you.');return false;}
  if(face.room){choose(face.room.id);hint(`${face.room.name} · Type another name under Properties, or drag to draw the next room`);return false;}
  const {x,y}=labelPoint(face.outline),middle={x:Math.round(x),y:Math.round(y)},id=nextId('room'),name=freeRoom();
  return change([{type:'assignRoom',room:{id,name,anchor:contains(face.outline,middle)?middle:at}}],'other',id,`New name: ${name}`);
}
/** The name of a new room can be typed at once. On a touch screen that would bring up the keyboard over the plan. */
function askName(touch:boolean){
  if(touch){openSheet(true);return;}
  input('roomName').focus();input('roomName').select();
}
function placeOpening(kind:Opening['kind'],wall:Wall,at:Point){
  const r=axis(wall),width=options.width(kind),offset=Math.round(((at[r.along]-r.start)*r.sign-width/2)/10)*10;
  // Without a hinge a door has it at the left or top, as in earlier plans.
  const opening:Opening={id:nextId(kind),kind,width,offset,host:wall.id,...(kind==='door'&&options.hinge==='max'?{hinge:'max'}:{})};
  change([{type:'createOpening',opening}],'place',opening.id,'','Click a wall for the next one, or press Esc');
}
/** Where there is little room, the reason of a refusal stays over the lower edge of the panel. The field someone types in moves out from under it. */
function keepField(){
  const field=document.activeElement;
  if(!field||!el('fields').contains(field))return;
  requestAnimationFrame(()=>{
    if(document.activeElement!==field)return;
    const hidden=field.getBoundingClientRect().bottom+8-el('answer').getBoundingClientRect().top;
    if(hidden>0)field.closest('aside')?.scrollBy(0,hidden);
  });
}
/** The fingers on the plan, and how two of them began. */
const fingers=new Map<number,Point>();
let pinch:{readonly far:number;readonly zoom:number;readonly under:Point}|undefined;
const between=()=>{const [a={x:0,y:0},b=a]=[...fingers.values()];return {x:(a.x+b.x)/2,y:(a.y+b.y)/2,far:Math.max(1,Math.hypot(a.x-b.x,a.y-b.y))};};
const underFinger=({x,y}:Point)=>{const p=new DOMPoint(x,y).matrixTransform(svg.getScreenCTM()?.inverse());return {x:p.x,y:p.y};};
function pinched(){
  if(!pinch)return;
  const now=between();
  zoom=Math.max(.25,Math.min(8,pinch.zoom*now.far/pinch.far));camera();
  const at=underFinger(now);center={x:center.x+pinch.under.x-at.x,y:center.y+pinch.under.y-at.y};camera();
}
/** What a finger may move by dragging: only what a tap has selected before. Any other swipe moves the plan. */
const holds=(e:PointerEvent)=>tool==='Select'&&!placing&&!!selected&&(e.target as Element).closest('[data-id]')?.getAttribute('data-id')===selected;
svg.onpointerdown=e=>{
  if(e.pointerType!=='touch'){press(e);return;}
  if(e.isPrimary)fingers.clear();
  fingers.set(e.pointerId,{x:e.clientX,y:e.clientY});
  if(fingers.size>1){
    e.preventDefault();
    // A second finger takes back what the first one was about to do.
    if(drag?.pan)drag=undefined;else if(drag)cancel();
    const {far,...at}=between();pinch={far,zoom,under:underFinger(at)};
    return;
  }
  pinch=undefined;
  // With Room a finger draws. Two fingers move the plan.
  if(holds(e)||tool==='Room'){press(e);if(drag)drag.from=e;return;}
  e.preventDefault();
  drag={pointer:e.pointerId,origin:world(e),center,item:undefined,pan:true,moved:false,tap:e};svg.setPointerCapture(e.pointerId);
};
/** Lets go of a finger. A finger that did not move has tapped. */
function lifted(e:PointerEvent){
  if(!fingers.delete(e.pointerId))return;
  // One finger alone has no distance to another, so the zoom ends with the first one that leaves.
  if(pinch){pinch=undefined;return;}
  const tap=drag?.pointer===e.pointerId&&!drag.moved?drag.tap:undefined;
  if(!tap)return;
  drag=undefined;press(tap);
  // The finger is up again, so nothing is held and nothing points at the plan.
  drag=undefined;pointer=undefined;sockets.paint();
}
function press(e:PointerEvent){
  if(drag||e.button!==0)return;
  // Repainting removes the target. Don't let native mouse focus follow it to body.
  e.preventDefault();
  settle();svg.focus();
  const origin=world(e),target=e.target as Element;
  const id=target.closest('[data-id]')?.getAttribute('data-id')??'';
  if(spacePan||tool==='Pan'){
    drag={pointer:e.pointerId,origin,center,item:undefined,pan:true,moved:false};hold(e);return;
  }
  if(colouring){pickColour(id||base.faces.find(f=>contains(f.outline,origin))?.room?.id||'');return;}
  if(sockets.open){
    if(sockets.adding){placePlate(origin,e.altKey);return;}
    const plate=doc.plan.plates?.find(one=>one.id===id);
    // Held first, so that the plan does not move away under the pointer when the wall opens.
    if(plate){drag={pointer:e.pointerId,origin,center,item:undefined,pan:false,moved:false,plate};hold(e);}
    if((plate?.id??'')!==selected)choose(plate?.id??'');
    hintSockets();return;
  }
  const fieldId=target.closest('[data-field]')?.getAttribute('data-field');
  if(fieldId&&tool==='Select'&&input(fieldId)){
    editSize(input(fieldId),e.clientX,e.clientY);return;
  }
  if(tool==='Wall'){
    const p=snap(e);
    if(start){drawWall(p);return;}
    row={first:p,walls:[]};start=p;snapTarget=undefined;moved='';choose('');
    hint(`Starts at ${lengths(p.x,p.y,', ')} · Click where the wall ends`);return;
  }
  const anchor={x:Math.round(origin.x),y:Math.round(origin.y)};
  if(placing){placeFurniture(anchor,e.altKey);return;}
  if(tool==='Room'){
    drag={pointer:e.pointerId,origin,center,item:undefined,pan:false,moved:false,room:{id:nextId('room'),name:freeRoom(),from:cornerAt(e),x:e.clientX,y:e.clientY}};
    hold(e);return;
  }
  if(tool!=='Select'){
    const wall=doc.plan.walls.find(w=>w.id===id);
    if(wall)placeOpening(tool.toLowerCase() as Opening['kind'],wall,origin);
    else error('Click a piece of wall without a door, window or passage.');
    return;
  }
  select(id||base.faces.find(f=>contains(f.outline,anchor))?.room?.id||'',anchor);
  const item=doc.plan.items.find(candidate=>candidate.id===id);
  if(!id)return;
  if(item?.locked){hint('This furniture is locked. Unlock it to move or rotate it.');return;}
  drag={pointer:e.pointerId,origin,center,item,pan:false,moved:false};
  hold(e);
}
function hold(e:PointerEvent){try{svg.setPointerCapture(e.pointerId);}catch{/* A tap is over before it acts. */}}
/** Drags the selected wall, or a door, window or passage along its wall. Its field tells how far. */
function slide(delta:number){
  const o=chosenOpening(),wall=chosenWall(),field=input(o?'offset':'delta');
  if(!o&&!wall||o?.locked||wall?.locked)return;
  if(field)field.value=plain((o?.offset??0)+delta);
  if(!delta)propose([]);
  else if(o)propose([{type:'resizeOpening',id:o.id,offset:o.offset+delta,width:o.width}],'slide');
  else propose([{type:'moveWall',id:selected,delta}],'drag');
}
svg.onpointermove=e=>{
  if(fingers.has(e.pointerId)){
    fingers.set(e.pointerId,{x:e.clientX,y:e.clientY});
    if(pinch){pinched();return;}
    if(!drag)return;
    // A finger never holds quite still.
    const from=drag.moved?undefined:drag.tap??drag.from;
    if(from&&Math.hypot(e.clientX-from.clientX,e.clientY-from.clientY)<=9)return;
    drag.from=undefined;
  }
  if(!drag&&!spacePan){if(e.pointerType!=='touch')aim(e);return;}
  const activeDrag=drag;
  if(!activeDrag||activeDrag.pointer!==e.pointerId)return;
  const p=world(e);
  if(activeDrag.pan){
    activeDrag.moved=true;
    center={x:center.x+activeDrag.origin.x-p.x,y:center.y+activeDrag.origin.y-p.y};camera();
    if(tool==='Wall')pointer=e;
    return;
  }
  if(activeDrag.room){stretch(e);return;}
  if(activeDrag.item){dragItem(p,e.altKey);return;}
  if(activeDrag.plate){
    const {plate,origin}=activeDrag,dx=p.x-origin.x,dy=p.y-origin.y;
    if(!activeDrag.moved&&Math.hypot(dx,dy)<4*pixel())return;
    activeDrag.moved=true;
    // A little in front of its wall, so that it is clear which room is meant.
    const {x,y,nx,ny}=plateSpot(doc.plan,plate);
    sockets.drag(plate,{x:x+nx*100+dx,y:y+ny*100+dy},e.altKey||!input('snap').checked);return;
  }
  const o=chosenOpening(),w=chosenWall()??doc.plan.walls.find(w=>w.id===o?.host);
  if(!w)return;
  const r=axis(w),k=o?r.along:r.across,step=e.altKey||!input('snap').checked?Math.round:onGrid;
   const delta=step(p[k]-activeDrag.origin[k])*(o?r.sign:1);
   if(delta||activeDrag.moved){activeDrag.moved=true;slide(delta);}
};
/** Moves the held item to follow a point of the plan, from either view. */
function dragItem(to:Point,free:boolean){
  if(!drag?.item)return;
  const {item,origin}=drag,shows=current().items.find(({id})=>id===item.id)??item;
  if(!drag.moved&&Math.hypot(to.x-origin.x,to.y-origin.y)<=2)return;
  const freely=free||!input('snap').checked,step=freely?Math.round:onGrid,[x,y,width,depth]=item.footprint;
  const nx=x+step(to.x-origin.x),ny=y+step(to.y-origin.y),centre={x:nx+width/2,y:ny+depth/2};
  let next:Item={...item,footprint:[nx,ny,width,depth]};
  // What hangs follows the pointer along its wall and from wall to wall.
  if(!freely&&hangsOnWall(item))next=hang(item,to,saved(),{centre,catches:centres(item)?40:0})??next;
  else if(!freely&&!hangs(item)){
    // On its way through a wall the piece still belongs to the room it comes from.
    drag.floor=floorAt(centre)??drag.floor??floorAt(to);
    const flat=drag.floor&&flush(next,drag.floor,drag.sides,{x:to.x-origin.x-(nx-x),y:to.y-origin.y-(ny-y)});
    if(flat){next=flat.item;drag.sides=flat.sides;}else delete drag.sides;
  }
  // Between two steps of the grid there is nothing new to show.
  if(drag.moved&&!wrong&&(next.rotation??0)===(shows.rotation??0)&&next.footprint.every((v,i)=>v===shows.footprint[i]))return;
  drag.moved=true;showItem(next);
}
/** What of a wall can be clicked in 3D. */
const onWalls=(kind:string)=>kind==='wall'||kind==='skirting'||kind==='plate';
/** Where a piece can be put in 3D: on a floor, on what stands there, and for what hangs also on a wall. */
const landingSpot=(target?:Target)=>target&&(target.kind==='floor'||target.kind==='furniture'||!!placing&&forWall(placing)&&onWalls(target.kind))?{x:Math.round(target.at.x),y:Math.round(target.at.y)}:undefined;
/** Clicks and drags in the 3D view do what they do in Plan. */
const hands:SceneApp={
  over(target,free){
    if(tool==='Pan')return {cursor:'grab'};
    if(placing){
      const anchor=landingSpot(target),ghost=anchor&&landing(anchor,free);
      return {cursor:ghost?'copy':'default',ghost,...(target?.kind==='floor'?{mark:target.id}:{})};
    }
    if(target&&target.id===selected)return {cursor:movable()?'move':'pointer'};
    return target&&!target.id.startsWith('face:')?{cursor:'pointer',mark:target.id}:{cursor:'grab'};
  },
  click(target,free){
    settle();
    if(colouring){pickColour(target?.kind==='plate'?'':target?.id??'');return;}
    if(tool==='Pan')return;
    if(placing){
      const anchor=landingSpot(target);
      if(anchor)placeFurniture(anchor,free);
      else error(forWall(placing)?'Click a wall to hang it there.':'Click a floor to place the furniture there.');
      return;
    }
    if(target?.id.startsWith('face:'))select('',{x:Math.round(target.at.x),y:Math.round(target.at.y)});else select(target?.id??'');
  },
  grab(target){
    settle();
    const item=colouring||placing||drag||tool==='Pan'||target.id!==selected?undefined:chosenItem();
    if(!item)return false;
    if(item.locked){hint('This furniture is locked. Unlock it to move or rotate it.');return false;}
    drag={pointer:-1,origin:target.at,center,item,pan:false,moved:false};
    return true;
  },
  move:dragItem,
  drop:settle,
  cancel(){if(drag)cancel();},
};
function cancel(){
  if(drag?.pan){center=drag.center;drag=undefined;camera();return;}
  const drawn=!!drag?.room;
  drag=undefined;guide('');error('');restore();
  if(drawn)hint(sentence(tool));else if(selected)hint(`${objectName(doc.plan,selected)} is back where it was`);
}
svg.onpointerup=e=>{
  lifted(e);
  if(drag?.pointer!==e.pointerId)return;
  if(drag.pan){drag=undefined;return;}
  const {room,moved:far}=drag,{x,y}=world(e);
  settle();sockets.paint();
  if(room&&(far?doc.plan.rooms.some(({id})=>id===room.id):nameSpace({x:Math.round(x),y:Math.round(y)})))askName(e.pointerType==='touch');
};
svg.onpointerleave=()=>{pointer=undefined;if(placing||sockets.adding||tool==='Room'&&!drag)guide('');};
// The browser's menu would end a drag that is still held.
svg.oncontextmenu=e=>{if(drag)e.preventDefault();};
svg.onlostpointercapture=svg.onpointercancel=e=>{
  if(fingers.delete(e.pointerId))pinch=undefined;
  if(drag?.pointer===e.pointerId)cancel();
};
const PLAN_STEPS:Readonly<Record<string,readonly [number,number]>>={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]};
function releasePan(){spacePan=false;svg.classList.remove('space-pan');}
window.addEventListener('blur',()=>{releasePan();if(drag)cancel();});
document.addEventListener('keyup',e=>{
  if(e.code==='Space')releasePan();
  if(pointer&&!spacePan&&!drag&&!model&&(e.key==='Alt'||e.code==='Space'))aim(pointer,e.altKey);
});
document.addEventListener('keydown',e=>{
  // A dialog or the plan's menu hears its keys alone.
  if(document.querySelector('dialog[open],[popover]:popover-open'))return;
  if(e.key==='Alt'&&pointer&&!spacePan&&!drag&&!model){e.preventDefault();aim(pointer,true);return;}
  if(e.code==='Space'&&!model&&(e.target===svg||e.target===document.body||!furniture.open&&e.target===button(tool))){
    e.preventDefault();spacePan=true;svg.classList.add('space-pan');return;
  }
  // Only what someone is in the middle of typing is undone by the field itself.
  const letter=e.key.toLowerCase(),history=(e.ctrlKey||e.metaKey)&&!e.altKey&&(letter==='z'||letter==='y'&&!e.shiftKey);
  if(history&&!typingIn(e.target)){
    e.preventDefault();undo(letter==='y'||e.shiftKey?1:-1);
    if(document.activeElement===document.body)focusDrawing();
    return;
  }
  if(e.key==='?'&&!(e.target instanceof HTMLInputElement)){e.preventDefault();help();return;}
  // The keys that walk are heard by the scene.
  if(walking){
    if(e.key==='Escape')leaveWalk();
    else if(letter==='l'&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&!e.repeat&&!(e.target instanceof HTMLSelectElement)){e.preventDefault();switchRoom();}
    else if(e.key.toLowerCase()==='d'&&(e.ctrlKey||e.metaKey))e.preventDefault();
    return;
  }
  if(e.key==='Escape'){stepOut(e.target);return;}
  // A key that acts on the plan ends a drag that is still held.
  if(!['Shift','Control','Meta','Alt'].includes(e.key)&&drag&&!drag.pan)settle();
  const onView=e.target===svg||e.target===el('elevation')||model&&e.target===sceneBox.querySelector('canvas');
  if(e.key.toLowerCase()==='d'&&(e.ctrlKey||e.metaKey)&&!e.shiftKey&&!e.altKey&&(onView||e.target===document.body||movable()&&!(e.target instanceof HTMLInputElement))){
    e.preventDefault();duplicate();return;
  }
  if(!onView&&!ownField(e.target))return;
  if((placing||sockets.adding)&&onView&&(e.key==='Enter'||e.key.startsWith('Arrow'))){
    e.preventDefault();
    const count=base.faces.length;
    if(!count){error(`${placing?'Furniture':'This'} needs a room. Draw walls around one first.`);return;}
    if(e.key!=='Enter')roomIndex=(roomIndex+count+(['ArrowLeft','ArrowUp'].includes(e.key)?-1:1))%count;
    const face=base.faces[roomIndex];if(!face)return;
    const size=clearSize(face);
    const anchor=face.room?.anchor??(size?{x:Math.round(size.minX+size.width/2),y:Math.round(size.minY+size.height/2)}:undefined);
    if(!anchor){error('The keys need a name for this room. Name it with Room first, or click the place you want.');return;}
    if(e.key==='Enter'){if(placing)placeFurniture(anchor);else placePlate(anchor);}
    else{error('');scene?.point(face.room?.id??`face:${roomIndex}`);if(sockets.adding)plateGhost(anchor,false);else if(!model)showLanding(anchor,false);hint(`${roomNames(base.faces)[roomIndex]??''} · Enter places it here · Arrows change room`);}
    return;
  }
  if(e.key==='Enter'){
    if(onView)return;
    e.preventDefault();
    // What cannot be stays in its field, with the reason below it, to be corrected.
    if(wrong)return;
    settle();
    const typedIn=e.target as HTMLInputElement;
    // On a phone that also puts the keyboard away.
    if(matchMedia('(pointer:coarse)').matches)typedIn.blur();else if(typedIn.isConnected)typedIn.select();
    return;
  }
  if(!onView)return;
  const plainKey=!e.ctrlKey&&!e.metaKey&&!e.altKey;
  if(letter==='f'&&plainKey){e.preventDefault();openFurniture();return;}
  const item=chosenItem();
  if(item&&letter==='r'&&plainKey){
    e.preventDefault();
    if(item.locked)hint('This furniture is locked. Unlock it to rotate it.');else rotate();
    return;
  }
  if(e.key==='Delete'||e.key==='Backspace'){
    if(row&&(start||rowWalls().length)){e.preventDefault();shortenRow();return;}
    if(!selected)return;
    e.preventDefault();
    if((item??chosenWall()??chosenOpening()??chosenRoom())?.locked)hint(`${objectName(doc.plan,selected)} is locked. Unlock it to delete it.`);
    else removeSelected();
    return;
  }
  if(e.key.startsWith('Arrow'))push(e);
});
/** Ends one thing at a time: a drag, what is typed, a piece to place, a row of walls, a tool, and last the selection. */
function stepOut(target:EventTarget|null){
  const field=target instanceof HTMLInputElement?target:undefined;
  if(drag)cancel();
  else if(field&&ownField(field)&&(preview||wrong||typingIn(field))){
    error('');restore();if(selected)hint(`${objectName(doc.plan,selected)} is as it was`);
    if(field.isConnected)field.select();
  }
  else if(field&&el('tool-options').contains(field)&&typingIn(field)){field.value=field.defaultValue;field.select();}
  else if(sockets.adding)addPlate();
  else if(placing){arm();svg.style.cursor='default';error('');note('');furniture.focusPicked();hint('Nothing was placed. Choose another object, or press Esc to close the panel.');}
  else if(row){
    const walls=rowWalls().length;
    row=undefined;start=undefined;snapTarget=undefined;guide('');error('');inspect();paint();
    hint(`${walls?'The walls stay · ':''}Click where the next wall starts · Esc ends Wall`);note(sentence('Wall'));
  }
  else if(el('error').textContent&&!isDrawing(tool))error('');
  else if(tool!=='Select')select(selected);
  else if(furniture.open)closeFurniture();
  else if(sockets.open&&selected){choose('');hintSockets();if(model)markScene();}
  else if(sockets.open)setTool('Select');
  else select('');
  // The field that was in use may be gone. The keys then act on what is selected.
  if(target instanceof HTMLElement&&target!==document.body&&document.activeElement===document.body)focusDrawing();
}
/** Arrow keys that follow each other quickly are one step to undo. `by` is how far a wall went since the first of them. */
let burst:{readonly at:Project;readonly id:string;readonly time:number;readonly by:number;readonly from:ReturnType<typeof saved>}|undefined;
const BURST_MS=1000;
const sameHome=(a:Plan,b:Plan)=>(['walls','openings','rooms','items','plates'] as const).every(kind=>a[kind]===b[kind]||JSON.stringify(a[kind])===JSON.stringify(b[kind]));
/** Moves the selection with an arrow key and saves it. */
function push(e:KeyboardEvent,alongWall=false){
  const going=burst&&burst.at===doc&&burst.id===selected&&performance.now()-burst.time<BURST_MS?burst:undefined,steps=e.shiftKey?10:1;
  const item=chosenItem(),o=chosenOpening(),w=chosenWall()??doc.plan.walls.find(wall=>wall.id===o?.host);
  const plate=chosenPlate();
  let edit:Edit,how:How='other',by=going?.by??0;
  if(plate){
    // In 3D the arrows move the camera.
    if(model)return;
    e.preventDefault();
    const [dx,dy]=PLAN_STEPS[e.key]??[0,0],{nx,ny}=plateSpot(doc.plan,plate),right=alongWall?dx:dx*ny-dy*nx,up=alongWall?-dy:0;
    if(!right&&!up){hint('It is on this wall. The other arrows slide it along, and a drag takes it to any wall.');return;}
    const next=sockets.step(plate,right*stepped(0,steps),up?stepped(plate.height,up*steps)-plate.height:0);
    if(!next){hint(up?'It cannot go further that way. A door, a window, the floor or the ceiling is there.':'There is no free wall further that way.');return;}
    edit={type:'updatePlate',plate:next};
  }else if(item){
    if(item.locked)return;
    e.preventDefault();
    const step=stepped(0,steps),[x,y,width,depth]=item.footprint;
    // In 3D an arrow moves the item the way it points on screen.
    const [dx,dy]=(model?scene?.direction(e.key):PLAN_STEPS[e.key])??[0,0];
    const wall=onWall(item),along=wall?slides(item):undefined;
    if(along&&!(along==='x'?dx:dy)){hint('It hangs on this wall. The other arrows slide it along, R hangs it on the next wall, and a drag takes it to any wall.');return;}
    const next:Item={...item,footprint:[x+dx*step,y+dy*step,width,depth]},hung=wall?hangAgain(next,item,saved()):next;
    if(!hung){hint('This stretch of wall is too short for it. Make it narrower, press R for the next wall, or drag it.');return;}
    if(hung.footprint.every((v,i)=>v===item.footprint[i]))return;
    edit={type:'updateItem',item:hung};
  }else{
    // Everything else moves in Plan or by its numbers, and in 3D the arrows move the camera.
    if(model||!w)return;
    e.preventDefault();
    const r=axis(w),horizontal=o?r.horizontal:!r.horizontal,way=steps*(['ArrowLeft','ArrowUp'].includes(e.key)?-1:1)*(o?r.sign:1);
    if(horizontal!==['ArrowLeft','ArrowRight'].includes(e.key)||(o??w).locked)return;
    const to=stepped(o?.offset??by,way);
    how=o?'slide':'drag';
    edit=o?{type:'resizeOpening',id:o.id,offset:to,width:o.width}:{type:'moveWall',id:selected,delta:to-by};
    if(!o)by=to;
  }
  let made:ReturnType<typeof previewProposal>;
  try{made=previewProposal(doc.plan,[edit],doc.plan.revision);}catch(problem){refuse(problem,how);return;}
  const from=going?.from??saved(),before=saved();
  if(going&&sameHome(from.plan,made.plan)){
    save(takeBack(doc));burst=undefined;hint(`${objectName(doc.plan,selected)} is back where it was`);return;
  }
  save(going?amend(doc,made.plan):record(doc,made.plan),made.view);
  burst={at:doc,id:selected,time:performance.now(),by,from};
  left=noLongerTouches(doc.plan,leftBehind(before,saved()));
  if(left)warn(warnings);
  done([summary(from,saved(),selected),...warnings.filter(({id})=>id===selected).map(({text})=>text)??[],left].filter(Boolean).join(' · '));
}

const dialog=el<HTMLDialogElement>('dialog');
el('starts').innerHTML=STARTS.map(({id,name})=>`<label><input type="radio" name="start" value="${id}">${pictureOf(id)}<span>${name}<small data-about="${id}"></small></span></label>`).join('');
const chosenStart=()=>startFrom(el('starts').querySelector<HTMLInputElement>(':checked')?.value);
// The name follows the choice until someone types their own.
let named=false;
const suggestName=()=>{if(!named)input('name').value=freeName(chosenStart().name,doc.branches.map(branch=>branch.name));};
input('name').oninput=()=>{named=input('name').value!=='';};
el('starts').onchange=suggestName;
const TITLES={new:['New plan','Create'],copy:['Make a copy','Make a copy'],rename:['Rename the plan','Rename'],backup:['Open a Studio backup',''],recover:['Saved copies','']} as const;
for(const action of ['new','copy','rename','backup','recover'] as const)button(action).onclick=()=>{
  const files=action==='backup'||action==='recover',names=doc.branches.map(branch=>branch.name),own=names[doc.active]??'';
  [el('title').textContent,button('confirm').textContent]=TITLES[action];button('close').textContent=files?'Close':'Cancel';
  el('transfer').hidden=action!=='backup';el('start').hidden=action!=='new';el('nameLabel').hidden=button('confirm').hidden=files;
  el('kept').replaceChildren();
  if(action==='recover')(store?.listAside()??Promise.resolve([])).then(copies=>el('kept').replaceChildren(...copies.length?copies.map(({key,date})=>{
    const b=document.createElement('button');b.type='button';
    b.textContent=`Download project set aside ${date.toLocaleString([],{dateStyle:'medium',timeStyle:'short'})}`;
    b.onclick=()=>store?.readAside(key).then(raw=>deliver(JSON.stringify(raw),'plan-studio-stored-copy.json')).catch(unlisted);
    return b;
  }):['There are none. When a stored project cannot be opened, the studio sets it aside, and you can download it here.'])).catch(unlisted);
  input('name').value='';named=false;input('name').disabled=files;
  if(action==='new'){
    const [first]=el('starts').querySelectorAll('input');
    if(first)first.checked=true;
    suggestName();
  }else if(!files)input('name').value=action==='rename'?own:copyName(own,names);
  el('problem').textContent='';input('upload').value='';
  dialog.onsubmit=e=>{
    if(e.submitter!==button('confirm'))return;
    e.preventDefault();
    try{
      const name=input('name').value;
      if(action==='rename'){save(rename(doc,name));dialog.close();return;}
      openOther(fork(doc,name,action==='new'?chosenStart().plan:doc.plan));dialog.close();showPlan();fit();
    }catch(e){el('problem').textContent=message(e);}
  };
  dialog.showModal();
  if(action==='copy'||action==='rename')input('name').select();
};
const unlisted=()=>{el('problem').textContent='Projects set aside in this browser could not be read. They have not been changed.';};
function downloadCopy(){
  const {text,undo,redo,fits}=backup(doc);
  deliver(text,'plan-studio.json');
  const left=[undo&&`the oldest undo steps (${undo})`,redo&&`the furthest redo steps (${redo})`].filter(Boolean).join(' and ');
  const note=!left&&fits?'':`${left?`The full history is too large to import again, so this copy leaves out ${left}. `:''}Every alternative and its current plan is included.${fits?'':' The file is still over 16 MB, so the studio will not open it again.'}`;
  notify('backup',note,[['Close',()=>notify('backup')]]);
}
/** Only what is saved goes out. */
const exporting=mountExport(el<HTMLDialogElement>('export-sheet'),el('paper'),()=>({plan:doc.plan,view:base,name:doc.branches[doc.active]?.name??'Plan'}));
button('take-out').onclick=button('menu-export').onclick=()=>exporting.show();
button('download').onclick=downloadCopy;
input('upload').onchange=async()=>{
  const file=input('upload').files?.[0];if(!file)return;
  try{
    if(file.size>importLimit)throw new Error('File exceeds 16 MB.');
    const imported=JSON.parse(await file.text());
    if(!dialog.open||input('upload').files?.[0]!==file)return;
    openOther(importCopy(doc,imported));dialog.close();showPlan();fit();
  }catch(e){el('problem').textContent=`Could not import. ${message(e)}`;}
};
/** The home that is shown while nothing is saved. Any work replaces it by another project. */
let example:Project|undefined;
/** A suggested layout is a plan of its own, except in a plan that is still empty. There it is one step to undo. */
const suggest=mountSuggest(el<HTMLDialogElement>('suggest'),({plan})=>{
  const names=doc.branches.map(branch=>branch.name),name=freeName('Suggested home',names);
  if(doc===example)openOther(begin(name,plan));
  else if(doc.plan.walls.length||doc.plan.items.length)openOther(fork(doc,name,plan));
  else openOther(record(doc,{...plan,revision:doc.plan.revision+1}));
  showPlan();fit();focusDrawing();
  hint('A layout to begin with. Change what you like. The other suggestions are still under New plan.');
});
button('begin-suggest').onclick=()=>suggest.show();
button('ask').onclick=()=>{dialog.close();suggest.show();};
/** A home from the first screen. Only an example that nobody has touched gives way to it. */
const welcome=mountWelcome(el<HTMLDialogElement>('welcome'),id=>{
  if(id==='suggest'){suggest.show();return;}
  const {name,plan}=startFrom(id),untouched=doc===example;
  if(!untouched)openOther(fork(doc,freeName(name,doc.branches.map(branch=>branch.name)),plan));
  else if(doc.branches[0]?.name!==name)openOther(begin(name,plan));
  showPlan();fit();focusDrawing();
  hint(plan.walls.length?'Click a wall, a room or furniture to change it. 3D and Walk are at the top.':'Enter the size of a first room, or draw the walls yourself.');
});
button('home').onclick=button('again').onclick=()=>welcome.show();
/** Every length and area that is on the page, in the units that were chosen. */
function showUnits(){
  const feet=inFeet();
  for(const one of document.querySelectorAll<HTMLInputElement>('[name=units]'))one.checked=one.value===units();
  el('units').textContent=feet?'ft, in':'mm';
  el('units').title=`Show lengths in ${feet?'millimetres':'feet and inches'}`;
  el('grid-name').textContent=gridName();
  for(const id of ['begin-width','begin-depth']){
    el(`${id}-unit`).textContent=feet?'ft':'m';
    input(id).value=input(id).defaultValue=id==='begin-width'?feet?'16':'5':feet?'13':'4';
  }
  for(const one of document.querySelectorAll<HTMLElement>('[data-about]'))one.textContent=aboutStart(startFrom(one.dataset.about));
  furniture.measure();
}
/** Shows everything in other units. The plan stays as it is. What is being typed is saved first, because it was meant in the old ones. */
function chooseUnits(next:Units){
  settle();
  useUnits(next);keepUnits();showUnits();choose(selected,space);
  hint(`Lengths are in ${inFeet()?'feet and inches':'millimetres'} now. The plan stays exactly as it is.`);
}
button('units').onclick=()=>chooseUnits(inFeet()?'metric':'feet');
for(const one of document.querySelectorAll<HTMLInputElement>('[name=units]'))one.onchange=()=>chooseUnits(one.value as Units);
const help=()=>el<HTMLDialogElement>('guide-help').showModal();
button('help').onclick=button('menu-help').onclick=help;
async function load(){
  document.body.inert=true;recallUnits();showUnits();
  try{store=await openStore();}catch{store=undefined;}
  finally{document.body.inert=false;}
  saving=!!store&&!store.unreadable;
  if(store?.initial)doc=store.initial;else example=doc;
  keeper.opened(doc);
  markSaved(saving?store?.initial?'Saved locally':'Example home':'Not saved');
  if(store?.unreadable)explainUnreadable(store.unreadable.raw);
  else if(!store)notify('storage','Browser storage could not be opened, so a project saved here cannot be shown. The plan shown is an example, and work done now is not being saved. Download a copy before you leave, or reload to try again.',
    [['Download a copy',downloadCopy],['Reload',reload]]);
   base=analyze(doc.plan);
   el('art-defs').innerHTML=furnitureArtDefinitions();el('interior').innerHTML=willowCompanions();
  projects.replaceChildren(...doc.branches.map((b,i)=>new Option(b.name,String(i))));projects.selectedIndex=doc.active;
  select('');fit();
  if(store&&!store.unreadable&&!store.initial&&!welcome.known())welcome.show();
}
void load();
