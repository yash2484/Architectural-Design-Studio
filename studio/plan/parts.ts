/**
 * Shows SVG elements inside `host` and later replaces only the ones that changed. A wall that moves then
 * leaves the furniture alone, which is most of the drawing. Each part is the markup of exactly one element.
 * An element is kept wherever its markup appears again, so a line more or less does not touch the others.
 */
export function partsIn(host:Element){
  let shown:readonly string[]=[];
  return (parts:readonly string[])=>{
    let start=0,end=0;
    while(start<parts.length&&start<shown.length&&parts[start]===shown[start])start++;
    while(end<parts.length-start&&end<shown.length-start&&parts[parts.length-1-end]===shown[shown.length-1-end])end++;
    const old=[...host.children].slice(start,shown.length-end);
    const known=new Map<string,Element[]>();
    old.forEach((element,i)=>{
      const part=shown[start+i]??'',same=known.get(part);
      if(same)same.push(element);else known.set(part,[element]);
    });
    const wanted=parts.slice(start,parts.length-end),kept=wanted.map(part=>known.get(part)?.shift());
    const fresh=wanted.filter((_,i)=>!kept[i]),holder=host.cloneNode(false) as Element;
    holder.innerHTML=fresh.join('');
    const made=[...holder.children];
    if(made.length!==fresh.length)throw new Error('A drawing part is not one element');
    for(const gone of known.values())for(const element of gone)element.remove();
    // Everything before `next` is in place.
    let next=host.children[start]??null;
    for(const element of kept){
      const right=element??made.shift();
      if(right===next)next=next?.nextElementSibling??null;
      else if(right)host.insertBefore(right,next);
    }
    shown=parts;
  };
}
