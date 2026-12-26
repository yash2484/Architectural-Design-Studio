/** Less than this share of the way is a thumb at rest. */
const REST=0.12;

/** How far a thumb pushes the stick, from -1 to 1 each way and at most 1 long. `x` and `y` are where it is from the middle, as a share of the radius. */
export function pushOf(x:number,y:number){
  const far=Math.hypot(x,y);
  if(far<=REST)return {forward:0,right:0};
  // It begins gently behind the rest, and ends at the rim.
  const size=(Math.min(1,far)-REST)/(1-REST)/far;
  return {forward:-y*size,right:x*size};
}

/** A stick for a thumb. `push` hears how far it goes forward and to the right, and zeros when it is let go. */
export function mountJoystick(pad:HTMLElement,push:(forward:number,right:number)=>void){
  const knob=document.createElement('span');pad.replaceChildren(knob);
  let held:number|undefined;
  const move=({clientX,clientY}:PointerEvent)=>{
    const {left,top,width,height}=pad.getBoundingClientRect(),radius=width/2,x=(clientX-left-radius)/radius,y=(clientY-top-height/2)/radius,rim=Math.max(1,Math.hypot(x,y)),{forward,right}=pushOf(x,y);
    knob.style.transform=`translate(${x/rim*radius*0.6}px,${y/rim*radius*0.6}px)`;
    push(forward,right);
  };
  const end=()=>{if(held===undefined)return;held=undefined;knob.style.transform='';push(0,0);};
  pad.addEventListener('pointerdown',e=>{if(held!==undefined||e.button)return;held=e.pointerId;pad.setPointerCapture(held);e.preventDefault();move(e);});
  pad.addEventListener('pointermove',e=>{if(e.pointerId===held)move(e);});
  for(const type of ['pointerup','pointercancel','lostpointercapture'] as const)pad.addEventListener(type,e=>{if(e.pointerId===held)end();});
  /** The walk ended or the window went away. */
  return {end};
}
