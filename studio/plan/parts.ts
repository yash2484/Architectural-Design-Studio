/**
 * Shows SVG elements inside `host` and later replaces only the ones that changed. A wall that moves then
 * leaves the furniture alone, which is most of the drawing. Each part is the markup of exactly one element.
 */
export function partsIn(host:Element){
  let shown:readonly string[]=[];
  return (parts:readonly string[])=>{
    let start=0,end=0;
    while(start<parts.length&&start<shown.length&&parts[start]===shown[start])start++;
    while(end<parts.length-start&&end<shown.length-start&&parts[parts.length-1-end]===shown[shown.length-1-end])end++;
    const matched=parts.length===shown.length;
    const fresh:number[]=[];
    for(let i=start;i<parts.length-end;i++)if(!matched||parts[i]!==shown[i])fresh.push(i);
    const holder=host.cloneNode(false) as Element;
    holder.innerHTML=fresh.map(i=>parts[i]).join('');
    const elements=[...holder.children],children=[...host.children];
    if(elements.length!==fresh.length)throw new Error('A drawing part is not one element');
    if(matched)fresh.forEach((i,k)=>{children[i]?.replaceWith(elements[k] as Element);});
    else{
      const next=children[shown.length-end]??null;
      for(const child of children.slice(start,shown.length-end))child.remove();
      for(const element of elements)host.insertBefore(element,next);
    }
    shown=parts;
  };
}
