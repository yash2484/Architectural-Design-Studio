/** Gives a file to whoever sits here, as a download. */
export function deliver(content:Blob|string,name:string,type='application/json'){
  const url=URL.createObjectURL(typeof content==='string'?new Blob([content],{type}):content);
  const link=document.createElement('a');link.href=url;link.download=name;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
/** The name of a plan as the name of a file. Some letters are not allowed there, and neither is a dot at the end. */
export const fileName=(plan:string,ending:string)=>`${plan.replace(/[\\/:*?"<>|\p{Cc}]+/gu,' ').replace(/\s+/g,' ').replace(/^[\s.]+|[\s.]+$/g,'')||'Plan'}.${ending}`;

/** Larger pictures do not open on every phone. */
const MOST_PIXELS=16_000_000;
/** A sheet as a picture with 300 points to the inch, as printers want it. */
export async function picture(svg:string,width:number,height:number):Promise<Blob>{
  const url=URL.createObjectURL(new Blob([svg],{type:'image/svg+xml'}));
  try{
    const image=new Image();image.src=url;await image.decode();
    const dots=Math.min(300/25.4,Math.sqrt(MOST_PIXELS/width/height)),canvas=document.createElement('canvas');
    canvas.width=Math.floor(width*dots);canvas.height=Math.floor(height*dots);
    canvas.getContext('2d')?.drawImage(image,0,0,canvas.width,canvas.height);
    return await new Promise((done,failed)=>canvas.toBlob(blob=>blob?done(blob):failed(new Error('No picture')),'image/png'));
  }finally{URL.revokeObjectURL(url);}
}
