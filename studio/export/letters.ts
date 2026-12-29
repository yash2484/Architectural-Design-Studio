/** The fonts of the sheet. Which of them there is depends on the computer, and so does the width of a text. */
export const FONTS="'Segoe UI',system-ui,-apple-system,Roboto,Helvetica,Arial,sans-serif";

let pen:CanvasRenderingContext2D|null|undefined;
/** Widths at size 1 for where there is no browser to ask. They are on the safe side for the fonts above. */
function guess(text:string,bold:boolean){
  let sum=0;
  for(const letter of text)sum+=/[\p{M}\p{Cf}]/u.test(letter)?0:(letter.codePointAt(0) as number)>=0x1100?1.05:/[MWmw@%]/.test(letter)?1:/\p{Lu}/u.test(letter)?.76:.57;
  return bold?sum*1.04:sum;
}
/** How much room a text takes. The browser that shows and prints the sheet measures it with the letters that it uses. */
export function wide(text:string,size:number,bold=false):number{
  if(pen===undefined)pen=typeof document==='undefined'?null:document.createElement('canvas').getContext('2d');
  if(!pen)return guess(text,bold)*size;
  pen.font=`${bold?600:400} 100px ${FONTS}`;
  // Small letters are drawn a little wider than large ones on some screens.
  return pen.measureText(text).width/100*size*1.02;
}

const signs=new Intl.Segmenter(undefined,{granularity:'grapheme'});
/** How many signs from the start fit, and at least one. An accent or a joined emoji is never cut off from its letter. */
function fitting(text:string,room:number,size:number,bold:boolean,end=''){
  let kept='';
  for(const {segment} of signs.segment(text)){
    if(kept&&wide(kept+segment+end,size,bold)>room)break;
    kept+=segment;
  }
  return kept;
}
/** As much of a text as there is room for. */
export const short=(text:string,size:number,room:number,bold=false)=>wide(text,size,bold)<=room?text:`${fitting(text,room,size,bold,'…').trimEnd()}…`;
/** A text on several lines. A word that is longer than a line fills it and goes on in the next one. What does not fit on the last line is cut. */
export function lines(text:string,size:number,room:number,most:number,bold=false):string[]{
  const kept:string[]=[];
  let rest=text.trim().replace(/\s+/g,' ');
  while(rest&&kept.length<most-1&&wide(rest,size,bold)>room){
    const part=fitting(rest,room,size,bold),space=rest[part.length]===' '?part.length:part.lastIndexOf(' ');
    // A word that needs more than a line of its own begins right here, or most of this line would stay empty.
    const next=rest.slice(space+1).split(' ',1)[0] as string,cut=space>0&&(space===part.length||wide(next,size,bold)<=room)?space:part.length;
    kept.push(rest.slice(0,cut));rest=rest.slice(cut).trimStart();
  }
  return rest?[...kept,short(rest,size,room,bold)]:kept;
}
