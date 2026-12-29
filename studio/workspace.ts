import {willowPlan} from '../fixtures/willow.ts';
import {activate,backup,begin,fork,importCopy,importLimit,putBack,record,remove,rename,travel,type Branch,type Project} from '../packages/document/history.ts';
import {analyze,applyEdit,applyProposal,previewProposal,type Edit} from '../packages/plan/engine.ts';
import {duplicateFurniture} from '../packages/plan/copy.ts';
import {clearSizeEdits,wallLengthEdits} from '../packages/plan/dimensions.ts';
import {resizeFurniture,rotateFurniture} from '../packages/plan/furniture.ts';
import {type FinishUse,finishLabel} from '../packages/plan/finishes.ts';
import {handing} from '../packages/plan/door.ts';
import {axis,contains} from '../packages/plan/geometry.ts';
import {roomId,waysOut} from '../packages/plan/walk.ts';
import type {Item,Opening,Plan,Point,Wall} from '../packages/plan/model.ts';
import {type FurnitureCatalogEntry,furnitureArtDefinitions,willowCompanions} from './furnishings.ts';
import {mountFurniturePanel} from './furnishings/panel.ts';
import {randomId} from './id.ts';
import {leftBehind} from './plan/against.ts';
import {clearSize,draw,extent,openingMark,type View} from './plan/drawing.ts';
import {mountFinishes} from './plan/finishes.ts';
import {centres,hang,hangAgain,hangOnNext,hangsOnWall,isHung,slides} from './plan/hang.ts';
import {partsIn} from './plan/parts.ts';
import {caption,field,furnitureFields,lengthField,openingFields,roomFields,wallFields} from './plan/inspector.ts';
import {explain,FieldError,heldBy,type How,inTheWay,noLongerTouches,type Removal,removal,summary,unanswered} from './plan/messages.ts';
import {kindTitle,listed,objectName,type Warning} from './plan/names.ts';
import {snapWall,type SnapResult} from './plan/snap.ts';
import {aboutStart,copyName,freeName,STARTS,startFrom} from './projects/starts.ts';
import {openStore,SaveConflict} from './projects/storage.ts';
import {mountWelcome,pictureOf} from './projects/welcome.ts';
import {type Outline,sameOutline} from './scene/framing.ts';
import type {SceneApp,WalkApp} from './scene/index.ts';
import {mountExport} from './export/dialog.ts';
import {deliver} from './export/files.ts';
import {firstRoom} from './projects/begin.ts';
import {mountSuggest} from './projects/suggest.ts';
import {mountJoystick} from './joystick.ts';
import {gridName,inFeet,keepUnits,length as shown,lengths,onGrid,plain,recallUnits,stepped,typed,type Units,units,useUnits} from './units.ts';
import {mountWalkMap} from './walk-map.ts';

const el=<T extends Element=HTMLElement>(id:string)=>document.getElementById(id) as unknown as T;
const button=(id:string)=>el<HTMLButtonElement>(id);
const input=(id:string)=>el<HTMLInputElement>(id);
const element=el<HTMLSelectElement>('element'),projects=el<HTMLSelectElement>('project');
const svg=el<SVGSVGElement>('drawing'),sceneBox=el('scene');
const message=(error:unknown)=>error instanceof Error?error.message:String(error);
const icons={Select:'M5 3l14 10-7 1-3 7z',Pan:'M12 2v20M2 12h20M9 5l3-3 3 3M9 19l3 3 3-3M5 9l-3 3 3 3M19 9l3 3-3 3',Wall:'M3 5h18v5H8v11H3z',Door:'M3 21V4a17 17 0 0 1 17 17H3',Window:'M2 6h20v12H2zM2 10h20M2 14h20M6 6v12M18 6v12',Passage:'M2 6h5v12H2zM17 6h5v12h-5zM7 12h10',Room:'M4 4h16v16H4zM8 12h8M12 8v8'};
type Tool=keyof typeof icons;
let tool:Tool='Select',selected='',start:Point|undefined;
let snapTarget:SnapResult|undefined,spacePan=false;
let wallPointer:MouseEvent|undefined;
/** Walls drawn one after another. Each begins where the last one ended, and all of them are kept at once. */
let chain:readonly Wall[]=[];
let doc=begin('Willow House',willowPlan),base=analyze(doc.plan);
let pending:{plan:Plan;view:View}|undefined;
let invalidFurniture=false;
let store:Awaited<ReturnType<typeof openStore>>|undefined,saving=false;
// The last project known to be in storage, or the one on screen at the start.
let stored=doc;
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
/** `tap` is the press of a finger that may still become a swipe. */
let drag:{pointer:number;origin:Point;center:Point;item:Plan['items'][number]|undefined;pan:boolean;moved:boolean;tap?:PointerEvent;from?:PointerEvent|undefined}|undefined;
let placing:FurnitureCatalogEntry|undefined;
/** The words of a deletion that waits for an answer. */
let removing:Removal|undefined;
/** What the previewed walls leave standing in the room, as one sentence. */
let left='';
/** The item that the previewed copy was made from. */
let original='';
const chosenWall=()=>doc.plan.walls.find(w=>w.id===selected);
const chosenOpening=()=>doc.plan.openings.find(o=>o.id===selected);
const chosenRoom=()=>doc.plan.rooms.find(r=>r.id===selected);
const current=()=>pending?.plan??doc.plan;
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
/** An unchanged alert is left alone, so that a drag along an obstacle tells it once. `openings` are marked while it stands. */
const error=(s:string,openings:readonly string[]=[])=>{
  if(el('error').textContent!==s)el('error').textContent=s;
  const marks=openings.map(id=>openingMark(doc.plan,base,id)).join('');
  if(marks||el('marks').firstChild)el('marks').innerHTML=marks;
};
/** Why a change does not work. What was there before stays. */
function refuse(e:unknown,how:How='other'){
  error(explain(doc.plan,e,how,base),inTheWay(doc.plan,e));
  note('');
  if([...doc.plan.walls,...doc.plan.openings,...doc.plan.rooms,...doc.plan.items].some(({id})=>id===selected))hint(`${objectName(doc.plan,selected)} stays as it was · Properties tells why`);
}
/** One line beside the buttons that keep or drop a change. A narrow window has no status line, so it always shows there. */
function note(text:string,asked=false){
  const box=el('change');
  if(box.textContent!==text)box.textContent=text;
  box.classList.toggle('asked',asked);
}
/** What is still open, in the same words wherever someone goes on to. */
const stillOpen=()=>removing?removing.waiting:invalidFurniture?`${objectName(current(),selected)} has a number that cannot be used.`:unanswered({plan:doc.plan,view:base},pending,selected);
/** Whether the open change can be kept as it is. */
const keepable=()=>!!pending&&!invalidFurniture;
/** What is still open and which buttons answer it. */
function answerFirst(){
  const keep=button('apply').textContent,drop=button('cancel').textContent;
  return `${stillOpen()} ${keepable()?`Choose ${keep} or ${drop} first.`:`Correct it, or choose ${drop}.`}`;
}
/** Someone went on to something else while a change is still open. Points to the buttons that answer it. */
function remind(){
  const text=answerFirst();
  hint(text);note(text,true);
  el('commit').scrollIntoView({block:'nearest'});el('change').scrollIntoView({block:'nearest'});
  if(!matchMedia('(prefers-reduced-motion: reduce)').matches)el('change').animate([{backgroundColor:'#b9d0ff'},{backgroundColor:'#eaf1ff'}],{duration:700,easing:'ease-out'});
}
/** What the open change does and which keys answer it. */
function describe(){
  if(!pending)return;
  if(removing){hint(`${removing.question} · ${removing.enter} · Esc keeps it`);note('');return;}
  const what=summary({plan:doc.plan,view:base},pending,selected),own=drawing?.warnings.filter(({id})=>id===selected).map(({text})=>text)??[];
  hint([what,...own,left,previewItem()&&!own.length?'R turns it':'','Enter keeps it','Esc drops it'].filter(Boolean).join(' · '));
  note(what);
}
/** Unlike an error, a notice stays until its own topic is settled, whatever is selected or shown meanwhile. */
function notify(topic:'storage'|'model'|'backup'|'walk'|'deleted',text='',actions:[label:string,run:()=>unknown][]=[]){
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
window.addEventListener('beforeunload',e=>{if(doc!==stored)e.preventDefault();});

function camera(){
  const width=span/zoom,height=width*svg.clientHeight/Math.max(1,svg.clientWidth);
  svg.setAttribute('viewBox',`${center.x-width/2} ${center.y-height/2} ${width} ${height}`);
  // Names on the plan grow to 11 pixels where their room has the space, and in a small picture the floor areas leave them that
  // space. A name that would still be too small to read is not drawn until someone zooms in, see `.label`.
  const grow=Math.max(1,width/Math.max(1,svg.clientWidth)*11/196);
  svg.style.setProperty('--grow',grow.toFixed(2));svg.classList.toggle('far',grow>1.35);
  el('scale').textContent=`${Math.round(zoom*100)}%`;
}
function fit(){
  if(model){scene?.fit();return;}
  unfitted=false;
  const b=extent(current().walls);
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
  if(tool==='Wall'&&!spacePan)snap(e);
};
new ResizeObserver(()=>{if(!model)camera();}).observe(svg);

const showFloors=partsIn(el('floors')),showLines=partsIn(el('lines'));
let drawing:ReturnType<typeof draw>|undefined;
/** Puts the drawing on the page. In 3D nobody sees it, so it waits until Plan is shown again. */
function showDrawing(){if(!model&&drawing){showFloors(drawing.floors);showLines(drawing.lines);}}
function paint(){
  const plan=current(),view=pending?.view??base;
  drawing=draw(plan,view,base,selected);
  showDrawing();
  el('areas').innerHTML=drawing.rows;
  left=pending&&!removing?noLongerTouches(plan,leftBehind({plan:doc.plan,view:base},pending)):'';
  warn(drawing.warnings);
  // Only an earlier Willow has pieces that are drawn but are not objects.
  const reference=!doc.plan.furnished&&['north','east','south','west','hall-top','hall-bottom','partition','bath-wall']
    .every(id=>doc.plan.walls.some(wall=>wall.id===id));
  el('interior').style.display=input('art').checked&&reference?'':'none';
  input('art').closest('label')?.toggleAttribute('hidden',!reference);
  svg.classList.toggle('draft',input('draft').checked);showBegin();
  button('apply').disabled=!pending||invalidFurniture;
  document.body.classList.toggle('changing',unfinished()||!!el('error').textContent);keepField();
  if(!pending)removing=undefined;
  button('apply').textContent=removing?.button??'Apply change';button('cancel').textContent=removing?'Keep it':'Cancel';
  // The heading follows a preview, so that a turned bed does not keep its old size there.
  const heading=element.selectedOptions[0];
  if(heading?.value&&heading.value===selected){const text=caption(removing?doc.plan:plan,selected);if(heading.text!==text)heading.text=text;}
  el('sheet-name').textContent=furniture.open?'Furniture':heading?.value?heading.text:'Properties and areas';
  furniture.wait(!!pending);
  const branch=doc.branches[doc.active];
  button('undo').disabled=!!pending||!branch?.cursor;
  button('redo').disabled=!!pending||!branch||branch.cursor===branch.steps.length-1;
  for(const id of ['project','plan-options','new','take-out','files','home'])el(id).toggleAttribute('disabled',!!pending);
  if(!unfinished()||asked&&(asked.pending!==pending||asked.keepable!==keepable())){asked=undefined;notify('walk');}
  if(model&&scene){try{showScene();}catch(e){showPlan();error(message(e));}}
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
    b.onclick=()=>{if(pending)remind();else{select(id);focusDrawing();}};return b;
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
  scene?.update(current(),pending?.view??base);
  if(sceneBranch!==doc.active?!framed||!outline||!sameOutline(framed,outline):!framed&&outline){scene?.fit();framed=outline;}
  sceneBranch=doc.active;
  markScene();
}
const movable=()=>{const item=current().items.find(({id})=>id===selected);return !!item&&!item.locked;};
/** While an object is placed or can be moved, the arrow keys belong to it and not to the camera. */
function markScene(){if(model)scene?.select(selected,!!placing||movable());}
const previewItem=()=>pending?.plan.items.find(item=>item.id===selected);
function previewItemChange(item:Plan['items'][number]){
  const original=doc.plan.items.find(candidate=>candidate.id===item.id);
  const edit:Edit=original?{type:'updateItem',item}:{type:'createItem',item};
  removing=undefined;
  try{
    invalidFurniture=false;
    if(original&&(original.rotation??0)===(item.rotation??0)&&original.footprint.every((v,i)=>v===item.footprint[i])){
      pending=undefined;error('');paint();note('');hint(`${objectName(doc.plan,item.id)} is back where it was · Nothing to save`);return;
    }
    pending=previewProposal(doc.plan,[edit],doc.plan.revision);
    error('');paint();describe();
  }
  catch(e){invalidFurniture=true;refuse(e);paint();}
}
input('draft').onchange=input('art').onchange=paint;
function showPlan(){
  viewRequest++;endWalk();
  // A drag in the picture ends with its preview still open.
  if(model){model=false;scene?.release();if(drag)dropItem();}
  showDrawing();
  sceneBox.hidden=true;svg.style.display='';showBegin();
  for(const id of ['out','in','scale'])el(id).hidden=false;
  markView();
  if(unfitted)fit();else camera();
  if(placing)hintPlacing(placing);
  else if(pending)describe();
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
    model=true;sceneBox.hidden=false;svg.style.display='none';showBegin();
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
  else if(pending)describe();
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
  const names=base.faces.map((face,i)=>[roomId(face,i),face.room?.name??`Space ${i+1}`] as const);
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
  aims(room,x,y){
    // The own room needs no name. The next one has it beside the pointer, so nobody has to guess what is behind a door.
    const label=el('walk-aim'),name=room&&room!==here?roomName(room):'';
    label.textContent=name;
    if(name)label.style.transform=`translate(${Math.min(x+14,innerWidth-label.offsetWidth-8)}px,${y+16}px)`;
  },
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
  if(unfinished()){askBeforeWalk();return;}
  const plan=!model;
  doorway=document.activeElement instanceof HTMLElement&&document.activeElement.id==='walk-here'?document.activeElement:button('walk');
  if(plan){
    hint('Opening the walk…');
    if(!await openModel())return;
  }
  // Something may have changed while the 3D code was loading.
  if(!scene||walking||unfinished())return;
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
/** The change that the question before a walk is about. When it changes further, the question no longer fits. */
let asked:{pending:typeof pending;keepable:boolean}|undefined;
/** The walk shows the saved home, so an open change has to be kept or dropped before it. */
function askBeforeWalk(){
  asked={pending,keepable:keepable()};
  const go=()=>{if(!unfinished())void startWalk();},text=`${stillOpen()} ${removing?'Choose what to do':keepable()?'Keep it or drop it':'Correct it, or drop the change,'} before you walk.`;
  // Before deleting, the button that keeps something is the one that drops the change.
  const keep:[string,()=>unknown][]=keepable()?[[removing?`${removing.button} and walk`:'Keep it and walk',()=>{commit();go();}]]:[];
  notify('walk',text,[...keep,[removing?'Keep it and walk':keepable()?'Drop it and walk':'Drop the change and walk',()=>{button('cancel').click();go();}]]);
  hint(text);
}
button('walk').onclick=()=>void startWalk();
button('walk-end').onclick=leaveWalk;
/** Evening or day. It is a way to look at the home and no part of the plan, so it lasts until the page is closed. */
let evening=false;
button('walk-evening').onclick=event=>{
  evening=!evening;
  button('walk-evening').setAttribute('aria-pressed',String(evening));
  scene?.evening(evening);
  tell('');hint(evening?'It is evening and all lamps are on.':'It is day.');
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
function setTool(value:Tool){
  tool=value;start=undefined;showBegin();moved='';snapTarget=undefined;wallPointer=undefined;arm();el('guide').replaceChildren();
  for(const b of document.querySelectorAll('nav button'))b.setAttribute('aria-pressed',String(b.id===(furniture.open?'Furnish':tool)));
  scene?.pan(value==='Pan');
  svg.style.cursor=value==='Pan'?'grab':value==='Select'?'default':'crosshair';
  hint(({Select:'Click a wall, room, door, window or object to select it · Drag to move it · Enter keeps a change · Esc drops it',Pan:PAN_HINT,Wall:'Click where the wall starts, then where it ends · Hold Alt to place it freely',Room:'Click inside a room to name it',Door:'Click a wall to place a door',Window:'Click a wall to place a window',Passage:'Click a wall to create an open passage'})[value]);
}
for(const key of Object.keys(icons) as Tool[]){
  const b=document.createElement('button');b.id=key;
  b.innerHTML=`<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="${icons[key]}"/></svg>${key}`;
  b.onclick=()=>{
    if(pending){remind();return;}
    furniture.hide();
    const from3d=model;
    // Selecting and panning work in both views. The others draw in Plan.
    if(key!=='Select'&&key!=='Pan'||!model)showPlan();
    select('');if(!model||key==='Pan')setTool(key);
    if(from3d&&!model){moved=`${{Wall:'Walls are drawn',Room:'Rooms are named'}[key as string]??`${key}s are placed`} in Plan`;hint(`${moved} · ${el('hint').textContent}`);}
  };
  document.querySelector('nav')?.append(b);
}
document.querySelector('nav')?.insertAdjacentHTML('beforeend','<button type="button" id="Furnish" aria-pressed="false" aria-controls="furniture-panel"><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 11V8a3 3 0 0 1 3-3h8a3 3 0 0 1 3 3v3M3 11h3v4h12v-4h3v7H3zM6 18v2M18 18v2"/></svg>Furnish</button>');

function doorValues(){
  return {hinge:input('hinge').value==='max'?'max':'min',swing:input('swing').value==='positive'?'positive':'negative'} as const;
}
/** The length in a field. While its text is the one that was filled in, that is the exact length and not the rounded one shown. */
function mm(id:string){
  const {value:text,defaultValue,dataset}=input(id);
  if(text===dataset.text)return Number(dataset.moved);
  if(text===defaultValue)return Number(dataset.mm);
  const length=typed(text,Number(dataset.mm));
  // The same feet and inches with other marks or spaces, as a phone may write them, are still the exact length. Millimetres mean what they say.
  if(!/m\s*$/i.test(text))for(const exact of [dataset.moved,dataset.mm])if(exact!==undefined&&length!==undefined&&typed(plain(Number(exact)),Number(exact))===length)return Number(exact);
  if(length!==undefined)return length;
  if(inFeet())throw new FieldError(`Enter feet and inches, such as 11' 6" or 9".`);
  const value=text.trim();
  if(id==='clearWidth'||id==='clearDepth'){
    if(!/^\d+(?:\.[05])?$/.test(value)||!Number.isSafeInteger(Number(value)*2))throw new FieldError('Enter the size in whole or half millimetres, such as 3800 or 3799.5.');
    return Number(value);
  }
  throw new FieldError('Enter a whole number of millimetres.');
}
/** Fills a length into a field, as typing does. */
function fillIn(id:string,length:number){
  const box=input(id);
  box.dataset.moved=String(length);box.dataset.text=box.value=plain(length);
  box.dispatchEvent(new Event('input',{bubbles:true}));
}
function propose(edits:Edit[],how:How='other'){
  pending=undefined;removing=undefined;
  try{
    if(edits.length)pending=previewProposal(doc.plan,edits,doc.plan.revision);
    error('');
  }catch(e){refuse(e,how);paint();return;}
  paint();
  if(pending)describe();
  else{note('');if(chosenWall()||chosenOpening()||chosenRoom())hint(`${objectName(doc.plan,selected)} is as it was · Nothing to save`);}
}
/** Whether a change is open, also one that cannot be shown yet. */
const unfinished=()=>!!pending||invalidFurniture||[...el('fields').querySelectorAll('input')].some(({value,defaultValue})=>value!==defaultValue);
/** Saves a finish at once. Returns why not when a change is still open, so that it is neither lost nor saved with it. */
function chooseFinish(id:string,use:FinishUse,name:string):string{
  if(unfinished())return `${answerFirst()} The finish stays as it was.`;
  try{save(record(doc,applyEdit(doc.plan,{type:'setFinish',id,use,name},doc.plan.revision)));}
  catch(e){return message(e);}
  hint(`${objectName(doc.plan,id)} · ${finishLabel(use,name)} ${{floor:'floor',walls:'walls',fabric:'fabric',wood:'wood',worktop:'worktop'}[use]} saved · Undo takes it back`);
  return '';
}
const finishes=mountFinishes(el('finishes'),chooseFinish);
function inspect(){
  const wall=chosenWall(),o=chosenOpening(),room=chosenRoom(),item=current().items.find(i=>i.id===selected),entity=wall??o??room??item;
  const fields=el('fields');
  fields.oninput=null;
  finishes.show(room?{room}:item&&doc.plan.items.includes(item)?{item}:undefined);
  if(!entity){
    const unnamed=base.faces.some(face=>!face.room)?'<p>A space without a name cannot keep a finish. Choose Room, click inside the space and name it. Then choose its floor and walls here.</p>':'';
    fields.innerHTML=`<p>Click something on the plan, or choose it from the list. Use Wall to draw a new wall.</p>${unnamed}`;return;
  }
  const face=room&&base.faces.find(f=>f.room?.id===room.id);
  const size=face&&clearSize(face);
  const host=o&&doc.plan.walls.find(w=>w.id===o.host);
   const body=wall?wallFields(wall):o&&host?openingFields(o,host):room?roomFields(room.name,size):item?furnitureFields(item):'';
   fields.innerHTML=`${room?`<button type="button" id="walk-here">${button('walk').querySelector('svg')?.outerHTML??''}Walk from this room</button>`:''}<fieldset ${entity.locked?'disabled':''}>${body}<button data-remove>${room?'Remove name':'Delete'}</button></fieldset><button id="lock">${entity.locked?'Unlock':'Lock'}</button>${item?'<button type="button" id="duplicate" aria-label="Duplicate this furniture" title="Ctrl+D">Duplicate</button>':''}`;
  fields.oninput=()=>{
    // The advice of a refusal depends on what was done.
    let how:How='other';
    try{
      const edits:Edit[]=[];
      if(wall){
        const r=axis(wall),length=mm('length');
        how=length!==r.max-r.min?'length':mm('delta')?byHand?'drag':'distance':'thickness';
        if(length!==r.max-r.min)edits.push(...wallLengthEdits(doc.plan,selected,length,input('fixed').value==='start'?'start':'end'));
        if(mm('delta'))edits.push({type:'moveWall',id:selected,delta:mm('delta')});
        if(mm('thickness')!==wall.thickness)edits.push({type:'setThickness',id:selected,thickness:mm('thickness')});
      }else if(o&&host){
        const offset=mm('offset'),width=mm('width');
        how=byHand?'slide':'opening';
        if(offset!==o.offset||width!==o.width)edits.push({type:'resizeOpening',id:selected,offset,width});
        if(o.kind==='door'){
          const prior=handing(o,axis(host).horizontal),values=doorValues();
          if(values.hinge!==prior.hinge||values.swing!==prior.swing)edits.push({type:'setDoorSwing',id:selected,...values});
        }
       }else if(room){
        if(size){
          const width=mm('clearWidth'),depth=mm('clearDepth');
          how='size';
          if(width!==size.width)edits.push(...clearSizeEdits(doc.plan,selected,'x',width,input('fixedX').value==='min'?'min':'max'));
          if(depth!==size.height)edits.push(...clearSizeEdits(doc.plan,selected,'y',depth,input('fixedY').value==='min'?'min':'max'));
        }
        const name=input('roomName').value.trim();
        if(name!==room.name)edits.push({type:'renameRoom',id:selected,name});
        }else if(item){
          const editableItem=current().items.find(candidate=>candidate.id===selected);
          if(!editableItem)throw new FieldError('This object is no longer in the plan. Choose another one.');
          const width=mm('itemWidth'),depth=mm('itemHeight');
          if(width<=0||depth<=0)throw new FieldError('Enter a width and a depth above zero.');
          const resized=resizeFurniture(editableItem,width,depth);
          previewItemChange(onWall(editableItem)&&hangAgain(resized,editableItem,saved())||resized);
          return;
      }
      propose(edits,how);
    }catch(e){
      if(item)invalidFurniture=true;else pending=undefined;
      refuse(e,how);paint();
    }
  };
  fields.querySelector<HTMLButtonElement>('[data-rotate]')?.addEventListener('click',()=>{
    const item=current().items.find(candidate=>candidate.id===selected);
    if(item&&!item.locked){previewItemChange(turned(item));inspect();el('fields').querySelector<HTMLButtonElement>('[data-rotate]')?.focus();}
  });
  button('lock').onclick=()=>{
    if(pending){remind();return;}
    try{
    save(record(doc,applyEdit(doc.plan,{type:'lock',id:selected,locked:!entity.locked},doc.plan.revision)));
      button('lock').focus();
    }catch(e){error(message(e));}
  };
  if(room)button('walk-here').onclick=()=>void startWalk();
  const drop=fields.querySelector<HTMLButtonElement>('[data-remove]');
  if(drop)drop.onclick=()=>{if(removeSelected())button('apply').focus();};
  const copy=fields.querySelector<HTMLButtonElement>('#duplicate');
  if(copy)copy.onclick=duplicate;
}
/** Previews the plan without the selected element. Returns whether that is possible. */
function removeSelected(){
  const room=chosenRoom(),item=current().items.find(({id})=>id===selected),held=doc.plan.openings.filter(({host})=>host===selected);
  if(held.length){
    error(heldBy(doc.plan,selected,held),held.map(({id})=>id));
    if(!pending)hint(`${objectName(doc.plan,selected)} stays as it was · Properties tells why`);
    return false;
  }
  if(item&&!doc.plan.items.some(({id})=>id===selected)){select('');return false;}
  invalidFurniture=false;
  propose([{type:chosenWall()?'deleteWall':room?'unassignRoom':item?'deleteItem':'deleteOpening',id:selected}],'delete');
  if(!pending)return false;
  removing=removal(doc.plan,selected);paint();describe();
  const fields=el('fields');
  fields.replaceChildren(...[removing.question,removing.detail].filter(Boolean).map(text=>{const p=document.createElement('p');p.textContent=text;return p;}));
  fields.oninput=null;
  return true;
}
function duplicate(){
  if(unfinished()){remind();return;}
  const item=doc.plan.items.find(({id})=>id===selected);
  if(!item){hint('Select furniture to duplicate it.');return;}
  previewNew(duplicateFurniture(doc.plan,item,nextId('item'),base));
  original=item.id;
  focusDrawing();
}
/** Shows an item that the plan does not have yet, selected and with its fields. */
function previewNew(item:Plan['items'][number]){
  previewItemChange(item);
  if(!pending)return;
  arm();svg.style.cursor='default';
  const {id}=item;
  selected=id;element.add(new Option(caption(pending.plan,id),id));element.value=id;
  inspect();paint();el('selection').scrollIntoView({block:'nearest'});
}
function select(id:string){
  invalidFurniture=false;pending=undefined;removing=undefined;original='';chain=[];
  selected=id;error('');note('');setTool('Select');
  element.replaceChildren(new Option('Choose from the list',''));
   for(const item of [...doc.plan.walls,...doc.plan.openings,...doc.plan.rooms,...doc.plan.items])element.add(new Option(caption(doc.plan,item.id),item.id));
  element.value=id;
  if(element.selectedIndex<0){selected='';element.value='';}
  inspect();paint();
  if(model)hintScene();
}
/** Drops what is not applied. A copy gives the selection back to its original. */
const reselect=()=>select(original||selected);
element.onchange=()=>{if(pending){element.value=selected;remind();}else select(element.value);};
function save(next:Project){
  // A held drag still refers to the previous document.
  if(drag&&!drag.pan)drag=undefined;
  doc=next;base=analyze(doc.plan);
  projects.replaceChildren(...doc.branches.map((b,i)=>new Option(b.name,String(i))));projects.selectedIndex=doc.active;
  select([...doc.plan.walls,...doc.plan.rooms,...doc.plan.openings,...doc.plan.items].some(e=>e.id===selected)?selected:'');
  persist();
}
function persist(){
  const next=doc;
  if(!store||!saving)return;
  el('saved').textContent='Saving…';
  return store.save(next).then(()=>{
    stored=next;
    if(doc===next){el('saved').textContent='Saved locally';notify('storage');}
  },e=>{
    if(doc!==next)return;
    el('saved').textContent='Unsaved';
    if(e instanceof SaveConflict)explainConflict();
    else notify('storage','Your latest changes could not be saved in this browser. They are still on screen. Try again, or download a copy to keep them.',
      [['Try again',persist],['Download a copy',downloadCopy]]);
  });
}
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
      await persist();
    }]]);
}
function commit(){
  if(!pending||invalidFurniture)return;
  const item=previewItem(),added=item&&!doc.plan.items.some(({id})=>id===item.id);
  const what=chain.length>1?`${chain.length} new walls`:summary({plan:doc.plan,view:base},pending,selected);
  const text=removing?.done??`${added?`${kindTitle(item)} added`:`Kept: ${what}`} · Undo takes it back`;
  const drew=chain.length>0;
  save(record(doc,pending.plan));focusDrawing();
  // Someone who draws walls often draws more of them.
  if(drew)setTool('Wall');
  hint(`${text}${added&&furniture.open?' · Choose the next object, or press F to search':''}`);note(text);
}
button('apply').onclick=commit;
/** The button that was pressed is gone or disabled afterwards, so the drawing takes the focus and its keys. */
function focusDrawing(){(model?sceneBox.querySelector('canvas'):svg)?.focus({preventScroll:walking});}
(document.querySelector('.skip') as HTMLElement).onclick=e=>{e.preventDefault();focusDrawing();};
button('cancel').onclick=()=>{if(!drag?.pan)drag=undefined;pending=undefined;reselect();focusDrawing();};
for(const [id,delta] of [['undo',-1],['redo',1]] as const)button(id).onclick=()=>{
  save(travel(doc,delta));
  if(document.activeElement===document.body||button(id).disabled&&document.activeElement===button(id))focusDrawing();
};
/** Opens another plan in the view that is shown now. */
/** An empty plan offers a first room by its size. Drawing, placing and 3D have their own way to begin. */
/** On a phone Properties is a sheet at the bottom. Closed, it names what is selected and keeps the buttons of an open change. */
const sheet=button('sheet'),side=document.querySelector('aside') as HTMLElement;
function openSheet(on:boolean){side.classList.toggle('open',on);sheet.setAttribute('aria-expanded',String(on));}
sheet.onclick=()=>openSheet(!side.classList.contains('open'));
function showBegin(){el('begin').hidden=model||tool==='Wall'||!!pending||!!placing||doc.plan.walls.length>0;}
button('begin-walls').onclick=()=>{setTool('Wall');focusDrawing();};
(el('begin') as unknown as HTMLFormElement).onsubmit=e=>{
  e.preventDefault();
  const found=firstRoom(input('begin-width').value,input('begin-depth').value,input('begin-name').value,nextId);
  el('begin-problem').textContent='problem' in found?found.problem:'';
  if('problem' in found){input(`begin-${found.field}`).focus();return;}
  save(record(doc,applyProposal(doc.plan,found.edits,doc.plan.revision)));
  const room=doc.plan.rooms[0];
  if(room)select(room.id);
  fit();focusDrawing();hint(`${room?.name} is drawn · Add more with Wall, or place a Door and a Window · Undo takes it back`);
};
function openPlan(next:Project){save(next);if(model)unfitted=true;else fit();}
projects.onchange=()=>openPlan(activate(doc,projects.selectedIndex));
const planMenu=el('plan-menu'),planOptions=button('plan-options');
planMenu.addEventListener('beforetoggle',e=>{
  if((e as ToggleEvent).newState!=='open')return;
  const {left,bottom}=planOptions.getBoundingClientRect(),only=doc.branches.length<2;
  planMenu.style.left=`${Math.max(8,Math.min(left,innerWidth-232))}px`;planMenu.style.top=`${bottom+4}px`;
  button('remove').disabled=only;el('only').hidden=!only;button('deleted').hidden=!deleted.length;
});
// Closing first gives the focus back to the button of the menu. A dialog that opens then returns it there too.
planMenu.addEventListener('click',e=>{if((e.target as Element).closest('button'))planMenu.hidePopover();},true);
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
        if(unfinished()){remind();return;}
        deleted.splice(deleted.indexOf(gone),1);openPlan(putBack(doc,gone.branch,gone.at));showDeleted();
        const now=doc.branches[doc.active]?.name;hint(now===name?`${name} is back.`:`${name} is back as ${now}.`);
      }];
    }),
    ['Close',()=>{notify('deleted');hint('Deleted plans stay in the menu beside the plan’s name until you close or reload this page.');}],
  ]);
}
button('deleted').onclick=()=>{showDeleted();el('notices').querySelector<HTMLElement>('[data-topic=deleted] button')?.focus();};

const furniture=mountFurniturePanel(entry=>{
  if(pending){remind();return;}
  // A 3D view that is still loading does not take over from the object that was just chosen.
  if(!model)showPlan();
  select('');arm(entry);svg.style.cursor='copy';openSheet(false);
  roomIndex=0;
  hintPlacing(entry);focusDrawing();
},hint);
const newItem=({kind,width,height}:FurnitureCatalogEntry,{x,y}:Point):Item=>({id:nextId('item'),kind,footprint:[x-width/2,y-height/2,width,height],rotation:0});
/** Whether the object being placed belongs on a wall. */
const forWall=(entry:FurnitureCatalogEntry)=>hangsOnWall(newItem(entry,{x:0,y:0}));
function hintPlacing(entry:FurnitureCatalogEntry){hint(`Click ${forWall(entry)?'a wall':model?'a floor':'inside a room'} for ${entry.name} · Arrows choose a room · Enter previews · Esc cancels${model?' · Drag to orbit':''}`);}
function arm(entry?:FurnitureCatalogEntry){placing=entry;furniture.mark(entry);markScene();}
function openFurniture(){
  if(pending){remind();return;}
  furniture.show();select('');openSheet(true);
  hint('Choose an object, then click inside a room · Esc closes the furniture panel');
}
function closeFurniture(){openSheet(false);furniture.hide();setTool('Select');button('Furnish').focus();}
button('Furnish').onclick=()=>furniture.open?closeFurniture():openFurniture();
button('furniture-close').onclick=closeFurniture;

let roomIndex=0;
function placeFurniture(anchor:Point){
  if(!placing)return;
  const item=newItem(placing,anchor),onto=hangsOnWall(item)&&input('snap').checked?hang(item,anchor,saved(),{catches:centres(item)?150:0}):undefined;
  if(!onto&&!base.faces.some(face=>contains(face.outline,anchor))){error('Click inside a room to place it. A room has walls on every side.');return;}
  previewNew(onto??item);
}
/** The plan without the open change. */
const saved=()=>({plan:doc.plan,view:base});
/** Whether an item hangs on a wall and stays there while it is changed. */
const onWall=(item:Item)=>hangsOnWall(item)&&input('snap').checked&&isHung(item,saved());
/** A quarter turn. What hangs on a wall goes to the next wall instead, because a turn would push it into its own. */
const turned=(item:Item)=>onWall(item)&&hangOnNext(item,saved())||rotateFurniture(item);
function world(e:MouseEvent){return new DOMPoint(e.clientX,e.clientY).matrixTransform(svg.getScreenCTM()?.inverse());}
function snap(e:MouseEvent,free=e.altKey){
  wallPointer=e;
  const scale=span/zoom/svg.clientWidth;
  snapTarget=snapWall(world(e),[...doc.plan.walls,...chain],scale,start,snapTarget,input('snap').checked&&!free);
  const {point:p,kind,reference}=snapTarget;
  const length=start?Math.hypot(p.x-start.x,p.y-start.y):0;
  const guide=kind==='alignment'&&reference?`<path d="M${reference.x} ${reference.y}L${p.x} ${p.y}" stroke-dasharray="65 45" stroke="#2056d9" vector-effect="non-scaling-stroke"/>`:'';
  const segment=start?`<path class="highlight" d="M${start.x} ${start.y}L${p.x} ${p.y}"/><text x="${(p.x+start.x)/2}" y="${(p.y+start.y)/2-180}">${shown(length)}</text>`:'';
  el('guide').innerHTML=`${guide}${segment}<circle cx="${p.x}" cy="${p.y}" r="${scale*5}" stroke="#2056d9" fill="white" stroke-width="${scale*2}"/>`;
  hint(`${moved&&`${moved} · `}${{endpoint:'End of a wall',axis:'Middle of a wall',alignment:'In line with the end of a wall',grid:gridName(),free:'Placed freely'}[kind]} · ${lengths(p.x,p.y,', ')} · Click where the wall ${start?'ends':'starts'}${kind==='free'?'':' · Hold Alt to place it freely'}`);
  return p;
}
const walled=(walls:readonly Wall[])=>walls.map((wall):Edit=>({type:'createWall',wall}));
/** Whether the last wall of a row ends where nothing is left to continue: at its own beginning or at a wall that was there. */
function complete(walls:readonly Wall[]){
  const end=walls.at(-1)?.end;
  return !!end&&[...doc.plan.walls,...walls.slice(0,-2)].some(wall=>{const r=axis(wall),along=end[r.along];return end[r.across]===r.at&&along>=r.min&&along<=r.max;});
}
/** Shows a row of new walls. A wall that does not work leaves the ones before it as they are. */
function drawWalls(walls:readonly Wall[]){
  const last=walls.at(-1);
  if(!last)return;
  propose(walled(walls),'draw');
  if(!pending){
    const why=el('error').textContent??'';
    if(chain.length){propose(walled(chain),'draw');error(why);}
    return;
  }
  chain=walls;selected=last.id;snapTarget=undefined;el('guide').replaceChildren();
  const done=complete(walls);start=done?undefined:last.end;
  if(![...element.options].some(option=>option.value===last.id))element.add(new Option(caption(pending.plan,last.id),last.id));
  element.value=last.id;
  const r=axis(last),fields=el('fields');
  fields.innerHTML=`<p>${walls.length>1?`${walls.length} new walls, not saved yet. The last one:`:'New, and not saved yet.'}</p>${lengthField('length','New wall length',r.max-r.min)}${lengthField('thickness','Thickness',last.thickness)}`;
  fields.oninput=()=>{
    try{
      const length=mm('length');
      if(length<=0)throw new FieldError('Enter a length above zero.');
      const wall={...last,end:{...last.end,[r.along]:r.start+r.sign*length},thickness:mm('thickness')},next=[...walls.slice(0,-1),wall];
      propose(walled(next),'draw');
      if(pending){chain=next;start=complete(next)?undefined:wall.end;tellRow();}
    }catch(e){pending=undefined;refuse(e,'draw');paint();}
  };
  paint();tellRow();
}
function tellRow(){
  if(!pending)return;
  const many=chain.length>1,rooms=pending.view.faces.length-base.faces.length,what=`${many?`${chain.length} new walls`:'New wall'}${rooms>0?` · ${rooms>1?`${rooms} rooms`:'A room'} closed`:''}`;
  hint(`${what} · ${start?'Click the next corner · ':''}Enter keeps ${many?'them':'it'}${many?' · Backspace takes the last one back':''} · Esc drops ${many?'all':'it'}`);note(what);
}
function create(edit:Edit,id:string){
  const how='place';
  propose([edit],how);
  if(!pending)return;
  selected=id;setTool('Select');element.add(new Option(caption(pending.plan,id),id));element.value=id;
  const fields=el('fields');fields.oninput=null;
  fields.innerHTML='<p>New, and not saved yet.</p>';
  if(edit.type==='createOpening'){
    const o=edit.opening;
    const host=doc.plan.walls.find(w=>w.id===o.host);
    if(!host)return;
    fields.innerHTML=openingFields(o,host);
    fields.oninput=()=>{
      try{propose([{type:'createOpening',opening:{...o,offset:mm('offset'),width:mm('width'),...(o.kind==='door'?doorValues():{})}}],'opening');}
      catch(e){pending=undefined;refuse(e);paint();}
    };
  }else if(edit.type==='assignRoom'){
    fields.innerHTML=field('roomName','Room name',edit.room.name);
    fields.oninput=()=>propose([{...edit,room:{...edit.room,name:input('roomName').value.trim()}}]);
    openSheet(true);input('roomName').select();
  }
  paint();describe();
}
/** Where there is little room, the answer to a change stays over the lower edge of the panel. The field someone types in moves out from under it. */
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
const inPlan=({x,y}:Point)=>{const p=new DOMPoint(x,y).matrixTransform(svg.getScreenCTM()?.inverse());return {x:p.x,y:p.y};};
function pinched(){
  if(!pinch)return;
  const now=between();
  zoom=Math.max(.25,Math.min(8,pinch.zoom*now.far/pinch.far));camera();
  const at=inPlan(now);center={x:center.x+pinch.under.x-at.x,y:center.y+pinch.under.y-at.y};camera();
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
    const {far,...at}=between();pinch={far,zoom,under:inPlan(at)};
    return;
  }
  pinch=undefined;
  if(holds(e)){press(e);if(drag)drag.from=e;return;}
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
  drag=undefined;wallPointer=undefined;
}
function press(e:PointerEvent){
  if(drag||e.button!==0)return;
  // Repainting removes the target. Don't let native mouse focus follow it to body.
  e.preventDefault();
  svg.focus();
  const origin=world(e),target=e.target as Element;
  const id=target.closest('[data-id]')?.getAttribute('data-id')??'';
  if(spacePan||tool==='Pan'){
    drag={pointer:e.pointerId,origin,center,item:undefined,pan:true,moved:false};hold(e);return;
  }
  const fieldId=target.closest('[data-field]')?.getAttribute('data-field');
  if(fieldId&&tool==='Select'&&input(fieldId)){
    input(fieldId).focus();input(fieldId).select();return;
  }
  const continues=tool==='Wall'&&!!chain.length&&!!start&&!invalidFurniture;
  if(!continues&&(pending||chain.length)&&!(placing||previewItem()&&id===selected)){remind();return;}
  if(tool==='Wall'){
    const p=snap(e);
    if(!start){start=p;snapTarget=undefined;moved='';hint(`Starts at ${lengths(p.x,p.y,', ')} · Click where the wall ends`);return;}
    if(p.x===start.x&&p.y===start.y){error('The wall needs a length. Click a second point away from the first.');return;}
    drawWalls([...chain,{id:nextId('wall'),start,end:p,thickness:chain.at(-1)?.thickness??100}]);return;
  }
  const anchor={x:Math.round(origin.x),y:Math.round(origin.y)};
  const face=base.faces.find(f=>contains(f.outline,anchor));
  if(placing){placeFurniture(anchor);return;}
  if(tool==='Room'){
    if(!face){error('Click inside a room that has walls on every side.');return;}
    if(face.room){select(face.room.id);return;}
    const room={id:nextId('room'),anchor,name:'New room'};
    create({type:'assignRoom',room},room.id);return;
  }
  if(tool!=='Select'&&!placing){
    const wall=doc.plan.walls.find(w=>w.id===id);
    if(!wall){error('Click a piece of wall without a door, window or passage.');return;}
    const r=axis(wall),kind=tool.toLowerCase() as Opening['kind'],width=kind==='window'?1200:900;
    const offset=Math.round(((origin[r.along]-r.start)*r.sign-width/2)/10)*10;
    const opening={id:nextId(kind),kind,width,offset,host:id};
    create({type:'createOpening',opening},opening.id);return;
  }
  const selectedId=id||face?.room?.id||'';
  if(pending&&previewItem()&&selectedId===selected){drag={pointer:e.pointerId,origin,center,item:previewItem(),pan:false,moved:false};hold(e);return;}
  select(selectedId);
  const item=doc.plan.items.find(candidate=>candidate.id===id);
  if(!id&&!item)return;
   if(item?.locked){select(id);hint('This furniture is locked. Unlock it to move or rotate it.');return;}
   drag={pointer:e.pointerId,origin,center,item,pan:false,moved:false};
  hold(e);
}
function hold(e:PointerEvent){try{svg.setPointerCapture(e.pointerId);}catch{/* A tap is over before it acts. */}}
/** A drag or an arrow key fills in the same field as typing, but its advice is a different one. */
let byHand=false;
function moveBy(delta:number){
  const o=chosenOpening(),wall=chosenWall();
  if(!o&&!wall||o?.locked||wall?.locked)return;
  const field=o?'offset':'delta';
  if(!input(field))return;
  byHand=true;fillIn(field,(o?.offset??0)+delta);byHand=false;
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
  if(tool==='Wall'&&!drag&&!spacePan){snap(e);return;}
  const activeDrag=drag;
  if(!activeDrag||activeDrag.pointer!==e.pointerId)return;
  const p=world(e);
  if(activeDrag.pan){
    activeDrag.moved=true;
    center={x:center.x+activeDrag.origin.x-p.x,y:center.y+activeDrag.origin.y-p.y};camera();
    if(tool==='Wall')wallPointer=e;
    return;
  }
  if(activeDrag.item){dragItem(p,e.altKey);return;}
  const o=chosenOpening(),w=chosenWall()??doc.plan.walls.find(w=>w.id===o?.host);
  if(!w)return;
  const r=axis(w),k=o?r.along:r.across,step=e.altKey||!input('snap').checked?Math.round:onGrid;
   const delta=step(p[k]-activeDrag.origin[k])*(o?r.sign:1);
   if(delta||activeDrag.moved){activeDrag.moved=true;moveBy(delta);}
};
/** Moves the held item to follow a point of the plan, from either view. */
function dragItem(to:Point,free:boolean){
  if(!drag?.item)return;
  const {item,origin}=drag,source=current().items.find(({id})=>id===item.id)??item;
  if(!drag.moved&&Math.hypot(to.x-origin.x,to.y-origin.y)<=2)return;
  const freely=free||!input('snap').checked,step=freely?Math.round:onGrid,[x,y,width,depth]=item.footprint,[,,w,h]=source.footprint;
  const nx=x+step(to.x-origin.x),ny=y+step(to.y-origin.y);
  if(!freely&&hangsOnWall(item)){
    // It follows the pointer along its wall and from wall to wall.
    const onto=hang(item,to,saved(),{centre:{x:nx+width/2,y:ny+depth/2},catches:centres(item)?40:0});
    if(onto){
      if(drag.moved&&!invalidFurniture&&onto.rotation===source.rotation&&onto.footprint.every((v,i)=>v===source.footprint[i]))return;
      drag.moved=true;previewItemChange(onto);return;
    }
  }
  // Between two steps of the grid there is nothing new to show.
  if(drag.moved&&!invalidFurniture&&nx===source.footprint[0]&&ny===source.footprint[1])return;
  drag.moved=true;
  previewItemChange({...source,footprint:[nx,ny,w,h]});
}
function dropItem(){
  drag=undefined;
  // Properties returns to the last valid size, so its unfinished entry no longer applies.
  const item=previewItem();
  if(invalidFurniture&&item)previewItemChange(item);
  inspect();
}
/** What of a wall can be clicked in 3D. */
const onWalls=(kind:string)=>kind==='wall'||kind==='skirting';
/** Clicks and drags in the 3D view do what they do in Plan. */
const hands:SceneApp={
  over(target){
    if(tool==='Pan')return {cursor:'grab'};
    if(placing)return target?.kind==='floor'?{cursor:'copy',mark:target.id}:{cursor:target?.kind==='furniture'||target&&onWalls(target.kind)&&forWall(placing)?'copy':'default'};
    if(target&&target.id===selected)return {cursor:movable()?'move':'pointer'};
    if(pending)return {cursor:'default'};
    return target&&!target.id.startsWith('face:')?{cursor:'pointer',mark:target.id}:{cursor:'grab'};
  },
  click(target){
    if(tool==='Pan')return;
    if(placing){
      const wall=forWall(placing);
      if(target?.kind==='floor'||target?.kind==='furniture'||target&&wall&&onWalls(target.kind))placeFurniture({x:Math.round(target.at.x),y:Math.round(target.at.y)});
      else error(wall?'Click a wall to hang it there.':'Click a floor to place the furniture there.');
      return;
    }
    if(pending){if(target?.id!==selected)remind();return;}
    // A space without a name has nothing to select, as in Plan.
    select(target&&!target.id.startsWith('face:')?target.id:'');
  },
  grab(target){
    const item=placing||drag||tool==='Pan'||target.id!==selected?undefined:current().items.find(({id})=>id===selected);
    if(!item)return false;
    if(item.locked){hint('This furniture is locked. Unlock it to move or rotate it.');return false;}
    drag={pointer:-1,origin:target.at,center,item,pan:false,moved:false};
    return true;
  },
  move:dragItem,
  drop(){if(drag)dropItem();},
  cancel(){if(drag)cancel();},
};
function cancel(){
  if(drag?.pan){center=drag.center;drag=undefined;camera();return;}
  drag=undefined;pending=undefined;reselect();
}
svg.onpointerup=e=>{
  lifted(e);
  if(drag?.pointer!==e.pointerId)return;
  if(drag.item)dropItem();else drag=undefined;
};
svg.onpointerleave=()=>{wallPointer=undefined;};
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
  if(wallPointer&&!spacePan&&!drag&&!model&&(e.key==='Alt'||e.code==='Space'))snap(wallPointer,e.altKey);
});
document.addEventListener('keydown',e=>{
  // A dialog or the plan's menu hears its keys alone.
  if(document.querySelector('dialog[open],[popover]:popover-open'))return;
  if(e.key==='Alt'&&wallPointer&&!spacePan&&!drag&&!model){e.preventDefault();snap(wallPointer,true);return;}
  if(e.code==='Space'&&!model&&(e.target===svg||e.target===document.body||!furniture.open&&e.target===button(tool))){
    e.preventDefault();spacePan=true;svg.classList.add('space-pan');return;
  }
  // A text field undoes its own typing. Checkboxes and swatches have none.
  if(e.key.toLowerCase()==='z'&&(e.ctrlKey||e.metaKey)&&!(e.target instanceof HTMLInputElement&&!['checkbox','radio'].includes(e.target.type))){
    e.preventDefault();button(e.shiftKey?'redo':'undo').click();return;
  }
  if(e.key==='?'&&!(e.target instanceof HTMLInputElement)){e.preventDefault();help();return;}
  // The keys that walk are heard by the scene.
  if(walking){
    if(e.key==='Escape')leaveWalk();
    else if(e.key.toLowerCase()==='d'&&(e.ctrlKey||e.metaKey))e.preventDefault();
    return;
  }
  if(e.key==='Escape'){
    if(drag)cancel();
    else if(placing){cancel();furniture.focusPicked();hint('Placement cancelled. Choose another object, or press Esc to close the panel.');}
    else if(furniture.open&&!pending&&!invalidFurniture&&!el('error').textContent)closeFurniture();
    else if((model||tool==='Select')&&!unfinished()&&!el('error').textContent)select('');
    else cancel();
    // The field that was in use may be gone. The keys then act on what is selected, as after Cancel.
    if(e.target instanceof HTMLElement&&e.target!==document.body&&document.activeElement===document.body)focusDrawing();
    return;
  }
  const onView=e.target===svg||model&&e.target===sceneBox.querySelector('canvas');
  if(e.key.toLowerCase()==='d'&&(e.ctrlKey||e.metaKey)&&!e.shiftKey&&!e.altKey&&(onView||e.target===document.body||movable()&&!(e.target instanceof HTMLInputElement))){
    e.preventDefault();duplicate();return;
  }
  if(!onView&&!(e.target instanceof HTMLInputElement&&el('fields').contains(e.target)))return;
  if(placing&&onView&&(e.key==='Enter'||e.key.startsWith('Arrow'))){
    e.preventDefault();
    const count=base.faces.length;
    if(!count){error('Furniture needs a room. Draw walls around one first.');return;}
    if(e.key!=='Enter')roomIndex=(roomIndex+count+(['ArrowLeft','ArrowUp'].includes(e.key)?-1:1))%count;
    const face=base.faces[roomIndex];if(!face)return;
    const size=clearSize(face);
    const anchor=face.room?.anchor??(size?{x:Math.round(size.minX+size.width/2),y:Math.round(size.minY+size.height/2)}:undefined);
    if(!anchor){error('The keys need a name for this room. Name it with Room first, or click the place you want.');return;}
    if(e.key==='Enter')placeFurniture(anchor);
    else{error('');scene?.point(face.room?.id??`face:${roomIndex}`);hint(`${face.room?.name??`Space ${roomIndex+1}`} · Enter previews here · Arrows change room`);}
    return;
  }
  if(e.key==='Enter'){e.preventDefault();commit();return;}
  if(!onView)return;
      if(e.key.toLowerCase()==='f'&&!e.ctrlKey&&!e.metaKey&&!e.altKey){e.preventDefault();openFurniture();return;}
      const item=current().items.find(candidate=>candidate.id===selected);
      const turn=e.key.toLowerCase()==='r'&&!e.ctrlKey&&!e.metaKey&&!e.altKey;
      if(item&&turn&&item.locked){e.preventDefault();hint('This furniture is locked. Unlock it to rotate it.');return;}
      if(item&&turn){
        e.preventDefault();
        previewItemChange(turned(item));
        inspect();
       return;
     }
      if((e.key==='Delete'||e.key==='Backspace')&&chain.length){
        e.preventDefault();
        const rest=chain.slice(0,-1);
        if(rest.length)drawWalls(rest);else cancel();
        return;
      }
      if((e.key==='Delete'||e.key==='Backspace')&&selected){
        e.preventDefault();
        const entity=item??chosenWall()??chosenOpening()??chosenRoom();
        if(entity?.locked)hint(`${objectName(doc.plan,selected)} is locked. Unlock it to delete it.`);
        else if(entity)removeSelected();
        return;
      }
      if(item&&e.key.startsWith('Arrow')&&!item.locked){
        e.preventDefault();const step=stepped(0,e.shiftKey?10:1),[x,y,w,h]=item.footprint;
        // In 3D an arrow moves the item the way it points on screen.
        const [dx,dy]=(model?scene?.direction(e.key):PLAN_STEPS[e.key])??[0,0];
        const wall=onWall(item),slide=wall?slides(item):undefined;
        if(slide&&!(slide==='x'?dx:dy)){hint('It hangs on this wall. The other arrows slide it along, R hangs it on the next wall, and a drag takes it to any wall.');return;}
        const moved={...item,footprint:[x+dx*step,y+dy*step,w,h] as const};
        const next=wall?hangAgain(moved,item,saved()):moved;
        if(!next){hint('This stretch of wall is too short for it. Make it narrower, press R for the next wall, or drag it.');return;}
        previewItemChange(next);inspect();return;
     }
   // Everything else moves in Plan or by its numbers, and in 3D the arrows move the camera.
   if(model||!e.key.startsWith('Arrow'))return;
  e.preventDefault();
    const o=chosenOpening(),w=chosenWall()??doc.plan.walls.find(w=>w.id===o?.host);
  if(!w)return;
  const r=axis(w),horizontal=o?r.horizontal:!r.horizontal;
  if(horizontal!==['ArrowLeft','ArrowRight'].includes(e.key))return;
  const id=o?'offset':'delta',steps=(e.shiftKey?10:1)*(['ArrowLeft','ArrowUp'].includes(e.key)?-1:1)*(o?r.sign:1);
  if(!input(id))return;
  let before:number;
  try{before=mm(id);}catch(e){refuse(e);return;}
  moveBy(stepped(before,steps)-(o?.offset??0));
});

const dialog=el<HTMLDialogElement>('dialog');
el('starts').innerHTML=STARTS.map(({id,name})=>`<label><input type="radio" name="start" value="${id}">${pictureOf(id)}<span>${name}<small data-about="${id}"></small></span></label>`).join('');
const chosenStart=()=>startFrom(el('starts').querySelector<HTMLInputElement>(':checked')?.value);
// The name follows the choice until someone types their own.
let named=false;
const suggestName=()=>{if(!named)input('name').value=freeName(chosenStart().name,doc.branches.map(branch=>branch.name));};
input('name').oninput=()=>{named=input('name').value!=='';};
el('starts').onchange=suggestName;
const TITLES={new:['New plan','Create'],copy:['Make a copy','Make a copy'],rename:['Rename the plan','Rename'],files:['Project files','']} as const;
for(const action of ['new','copy','rename','files'] as const)button(action).onclick=()=>{
  const files=action==='files',names=doc.branches.map(branch=>branch.name),own=names[doc.active]??'';
  [el('title').textContent,button('confirm').textContent]=TITLES[action];button('close').textContent=files?'Close':'Cancel';
  el('transfer').hidden=!files;el('start').hidden=action!=='new';el('nameLabel').hidden=button('confirm').hidden=files;
  el('kept').replaceChildren();
  if(files)store?.listAside().then(copies=>el('kept').replaceChildren(...copies.map(({key,date})=>{
    const b=document.createElement('button');b.type='button';
    b.textContent=`Download project set aside ${date.toLocaleString([],{dateStyle:'medium',timeStyle:'short'})}`;
    b.onclick=()=>store?.readAside(key).then(raw=>deliver(JSON.stringify(raw),'plan-studio-stored-copy.json')).catch(unlisted);
    return b;
  }))).catch(unlisted);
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
      save(fork(doc,name,action==='new'?chosenStart().plan:doc.plan));dialog.close();showPlan();fit();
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
  const note=!left&&fits?'':`${left?`The full history is too large to import again, so this copy leaves out ${left}. `:''}Every alternative and its current plan is included.${fits?'':' The file is still over 16 MB, so Import will not open it.'}`;
  if(dialog.open)el('problem').textContent=note;
  else notify('backup',note,[['Close',()=>notify('backup')]]);
}
/** Only what is saved goes out. The buttons wait while a change is open. */
const exporting=mountExport(el<HTMLDialogElement>('export-sheet'),el('paper'),()=>({plan:doc.plan,view:base,name:doc.branches[doc.active]?.name??'Plan'}));
button('take-out').onclick=button('menu-export').onclick=()=>exporting.show();
button('download').onclick=downloadCopy;
input('upload').onchange=async()=>{
  const file=input('upload').files?.[0];if(!file)return;
  pending=undefined;
  try{
    if(file.size>importLimit)throw new Error('File exceeds 16 MB.');
    const imported=JSON.parse(await file.text());
    if(!dialog.open||input('upload').files?.[0]!==file)return;
    save(importCopy(doc,imported));dialog.close();showPlan();fit();
  }catch(e){el('problem').textContent=`Could not import. ${message(e)}`;}
};
/** The home that is shown while nothing is saved. Any work replaces it by another project. */
let example:Project|undefined;
/** A suggested layout is a plan of its own, except in a plan that is still empty. There it is one step to undo. */
const suggest=mountSuggest(el<HTMLDialogElement>('suggest'),({plan})=>{
  const names=doc.branches.map(branch=>branch.name),name=freeName('Suggested home',names);
  if(doc===example)save(begin(name,plan));
  else if(doc.plan.walls.length||doc.plan.items.length)save(fork(doc,name,plan));
  else save(record(doc,{...plan,revision:doc.plan.revision+1}));
  showPlan();fit();focusDrawing();
  hint('A layout to begin with. Change what you like. The other suggestions are still under New plan.');
});
button('begin-suggest').onclick=()=>suggest.show();
button('ask').onclick=()=>{dialog.close();suggest.show();};
/** A home from the first screen. Only an example that nobody has touched gives way to it. */
const welcome=mountWelcome(el<HTMLDialogElement>('welcome'),id=>{
  if(id==='suggest'){suggest.show();return;}
  const {name,plan}=startFrom(id),untouched=doc===example;
  if(!untouched)save(fork(doc,freeName(name,doc.branches.map(branch=>branch.name)),plan));
  else if(doc.branches[0]?.name!==name)save(begin(name,plan));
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
    input(id).value=id==='begin-width'?feet?'16':'5':feet?'13':'4';
  }
  for(const one of document.querySelectorAll<HTMLElement>('[data-about]'))one.textContent=aboutStart(startFrom(one.dataset.about));
  furniture.measure();
}
/** Shows everything in other units. The plan stays as it is. An open change is answered first, because its fields are filled in again. */
function chooseUnits(next:Units){
  if(unfinished()){showUnits();remind();return;}
  useUnits(next);keepUnits();showUnits();select(selected);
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
  stored=doc;
  el('saved').textContent=saving?store?.initial?'Saved locally':'Example home':'Not saved';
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
