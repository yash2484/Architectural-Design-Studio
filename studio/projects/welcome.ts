import {aboutStart,STARTS} from './starts.ts';

/** Pictures of the homes to start from. The blank plan is drawn instead. */
const PICTURES:Readonly<Record<string,string>>={
  willow:new URL('../pictures/willow.webp',import.meta.url).href,
  banyan:new URL('../pictures/banyan.webp',import.meta.url).href,
};
const BLANK='<svg viewBox="0 0 144 96" aria-hidden="true"><path d="M36 24h72v48H36z"/><path class="corner" d="M33 21h6v6h-6zM105 21h6v6h-6zM33 69h6v6h-6zM105 69h6v6h-6z"/></svg>';
const THREE='<svg viewBox="0 0 144 96" aria-hidden="true"><path d="M14 30h34v36H14zM14 46h34M32 46v20M55 30h34v36H55zM72 30v36M72 50h17M96 30h34v36H96zM96 42h34M108 42v24"/></svg>';
/** The picture of a start, for the first screen and for New plan. */
export const pictureOf=(id:string)=>`<span class="picture">${PICTURES[id]?`<img src="${PICTURES[id]}" alt="" width="720" height="480">`:id==='suggest'?THREE:BLANK}</span>`;

const KEY='plan-studio-welcomed';
/** Storage can be closed to the page. Then the screen comes again, which only costs a click. */
function known(){try{return localStorage.getItem(KEY)!==null;}catch{return false;}}
function remember(){try{localStorage.setItem(KEY,'yes');}catch{/* It comes again next time. */}}

/** The first screen. It says what the studio does and offers a home to start from. `choose` also gets `suggest`, for layouts from someone's own numbers. */
export function mountWelcome(dialog:HTMLDialogElement,choose:(id:string)=>void){
  const homes=dialog.querySelector('#homes');
  // A furnished home shows more of the studio than an empty sheet, so the blank plan comes last here.
  const list=()=>{if(homes)homes.innerHTML=[{id:'suggest',name:'Suggested layouts',about:'Up to three plans for your size and rooms',size:0},...STARTS.slice(1),STARTS[0]].map(({id,name,...what})=>`<button type="button" class="home" data-start="${id}">${pictureOf(id)}<span><b>${name}</b>${aboutStart(what)}</span></button>`).join('');};
  dialog.addEventListener('click',e=>{
    const id=(e.target as Element).closest('[data-start]')?.getAttribute('data-start');
    if(!id&&!(e.target as Element).closest('#skip'))return;
    remember();dialog.close();
    if(id)choose(id);
  });
  // Escape skips it too.
  dialog.addEventListener('close',remember);
  return {
    known,
    /** The title takes the focus, so that no home looks chosen already. */
    show(){list();dialog.showModal();dialog.querySelector<HTMLElement>('h1')?.focus();dialog.scrollTop=0;},
  };
}
