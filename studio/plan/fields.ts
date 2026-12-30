/** Whether two pieces of a page have the same elements in the same places. */
function alike(a:Node,b:Node):boolean{
  return a.nodeName===b.nodeName&&(a as Element).id===(b as Element).id&&a.childNodes.length===b.childNodes.length
    &&[...a.childNodes].every((child,i)=>alike(child,b.childNodes[i] as Node));
}
function fill(a:Node,b:Node,keeps:boolean){
  if(a instanceof HTMLInputElement&&b instanceof HTMLInputElement){
    for(const name of Object.keys(a.dataset))if(!(name in b.dataset))delete a.dataset[name];
    Object.assign(a.dataset,b.dataset);
    a.defaultValue=b.defaultValue;
    if(a.value!==b.defaultValue)a.value=b.defaultValue;
  }
  if(a instanceof HTMLElement&&b instanceof HTMLElement)for(const name of ['disabled','aria-label','placeholder'])
    if(b.hasAttribute(name))a.setAttribute(name,b.getAttribute(name)??'');else a.removeAttribute(name);
  if(a.nodeType===Node.TEXT_NODE&&a.textContent!==b.textContent)a.textContent=b.textContent;
  const chosen=a instanceof HTMLSelectElement&&keeps&&a.dataset.keep!==undefined?a.value:undefined;
  a.childNodes.forEach((child,i)=>{fill(child,b.childNodes[i] as Node,keeps);});
  if(a instanceof HTMLOptionElement&&b instanceof HTMLOptionElement)a.value=b.value;
  if(a instanceof HTMLSelectElement&&b instanceof HTMLSelectElement)a.value=chosen??b.value;
}

const changing=new Set<HTMLElement>();
/** Calls `run` when someone leaves a field. While another window has the focus, the field still belongs to whoever types in it. */
export function onLeaving(host:HTMLElement,run:()=>void){
  host.addEventListener('focusout',e=>{if(document.activeElement!==e.target&&!changing.has(host))run();});
}

/**
 * Shows the fields of an object. Fields that are there already only get the values of now, because someone may be on the
 * way from one of them to the next, or about to press the button below it. `of` tells whose they are: the same object
 * keeps what was chosen in a list with `data-keep`, which is no part of the plan.
 */
export function showFields(host:HTMLElement,markup:string,of:string){
  const next=host.cloneNode(false) as HTMLElement;
  next.innerHTML=markup;
  if(alike(host,next))fill(host,next,host.dataset.of===of);
  else{
    // Taking away the field with the focus counts as leaving it, and nobody did.
    changing.add(host);host.replaceChildren(...next.childNodes);changing.delete(host);
  }
  host.dataset.of=of;
}

/** Whether someone is in the middle of typing here, so that the text is not what it was or will be. */
export const typingIn=(target:EventTarget|null):target is HTMLInputElement=>
  target instanceof HTMLInputElement&&!['checkbox','radio','file'].includes(target.type)&&target.value!==target.defaultValue;
