type Bounds={left:number;top:number;width:number;height:number};
type Reference=Bounds&{url:string;name:string};

// Check dimensions before letting the browser allocate the decoded bitmap. A small
// file can expand into a very large image. Read JPEG segments, skipping EXIF etc.
function dimensions(data:DataView){
  if(data.byteLength>=24&&data.getUint32(0)===0x89504e47&&data.getUint32(4)===0x0d0a1a0a&&data.getUint32(12)===0x49484452){
    return {width:data.getUint32(16),height:data.getUint32(20),type:'image/png'};
  }
  if(data.byteLength<2||data.getUint16(0)!==0xffd8)return;
  let i=2;
  while(i+4<=data.byteLength&&data.getUint8(i)===255){
    while(i<data.byteLength&&data.getUint8(i)===255)i++;
    if(i+3>data.byteLength)return;
    const marker=data.getUint8(i++),length=data.getUint16(i);
    if(length<2||i+length>data.byteLength||marker===0xda||marker===0xd9)return;
    if(marker>=0xc0&&marker<=0xc3&&length>=8)return {width:data.getUint16(i+5),height:data.getUint16(i+3),type:'image/jpeg'};
    i+=length;
  }
  return undefined;
}

const fits=(w:number,h:number)=>w>0&&h>0&&w<=8192&&h<=8192&&w*h<=16000000;
const unreadable='Choose a readable PNG or JPEG image.';
const tooLarge='Reduce the image to 16 megapixels or less, with neither side over 8192 pixels.';

/** One temporary underlay in drawing coordinates. Clear it before opening another plan. */
export function mountTrace(svg:SVGSVGElement,walls:()=>Bounds|undefined,refresh:()=>void,backup:()=>void){
  const dialog=document.createElement('dialog');
  dialog.id='trace';dialog.setAttribute('aria-labelledby','trace-title');
  dialog.innerHTML=`<form>
    <h1 id="trace-title">Import a floor plan</h1>
    <button type="button" id="trace-backup">Open Studio backup</button>
    <h2>Trace an image</h2>
    <p>Draw walls over a picture in Plan. The top left aligns with your plan’s top left. Crop any margins first.</p>
    <div id="trace-current" hidden><strong></strong><div class="trace-actions"><button type="button" id="trace-toggle"></button><button type="button" id="trace-remove">Remove image</button></div></div>
    <label>Floor plan image <input type="file" accept="image/png,image/jpeg" aria-describedby="trace-limit"></label>
    <p id="trace-limit">PNG or JPEG, up to 10 MB and 16 megapixels.</p>
    <label>Real width of the whole image (mm)<input type="number" min="1" max="100000" step="1" required inputmode="numeric" placeholder="e.g. 12000"></label>
    <p>Only your drawing is saved. The image stays on this device and clears when you reload or switch plans.</p>
    <p role="alert"></p>
    <div class="trace-actions"><button type="button" id="trace-cancel">Cancel</button><button type="submit">Place image</button></div>
  </form>`;
  document.body.append(dialog);
  const field=<T extends HTMLElement=HTMLElement>(selector:string)=>{
    const node=dialog.querySelector<T>(selector);
    if(!node)throw new Error(`Missing import control: ${selector}`);
    return node;
  };
  const form=field<HTMLFormElement>('form'),file=field<HTMLInputElement>('[type=file]'),width=field<HTMLInputElement>('[type=number]');
  const current=field('#trace-current'),caption=field('strong'),error=field('[role=alert]');
  const button=field<HTMLButtonElement>;
  const submit=button('[type=submit]'),toggle=button('#trace-toggle');
  const image=document.createElementNS('http://www.w3.org/2000/svg','image');
  image.id='trace-image';image.setAttribute('pointer-events','none');image.setAttribute('aria-hidden','true');
  let reference:Reference|undefined,request=0;
  function clear(){
    request++;
    image.remove();image.removeAttribute('href');
    if(reference)URL.revokeObjectURL(reference.url);
    reference=undefined;
    caption.textContent='';
    if(dialog.open)dialog.close();
  }
  function display(show:boolean){
    if(show)svg.insertBefore(image,svg.querySelector('#floors'));else image.remove();
    dialog.close();refresh();
  }
  function bounds(){
    if(!reference||!image.isConnected)return;
    const b=walls(),r=reference;
    if(!b)return {left:r.left,top:r.top,width:r.width,height:r.height};
    const left=Math.min(b.left,r.left),top=Math.min(b.top,r.top);
    return {left,top,width:Math.max(b.left+b.width,r.left+r.width)-left,height:Math.max(b.top+b.height,r.top+r.height)-top};
  }
  function show(){
    form.reset();error.textContent='';submit.disabled=false;
    current.hidden=!reference;
    if(reference)caption.textContent=`${reference.name} · ${reference.width} mm wide`;
    toggle.textContent=image.isConnected?'Hide image':'Show image';
    submit.textContent=reference?'Replace image':'Place image';
    width.value=String(reference?.width??walls()?.width??'');
    dialog.showModal();
  }
  button('#trace-backup').onclick=()=>{dialog.close();backup();};
  button('#trace-cancel').onclick=()=>dialog.close();
  button('#trace-remove').onclick=()=>{clear();refresh();};
  toggle.onclick=()=>display(!image.isConnected);
  dialog.onclose=()=>{if(!dialog.open){request++;form.reset();}};
  form.oninput=()=>{request++;submit.disabled=false;error.textContent='';};
  form.onsubmit=async event=>{
    event.preventDefault();
    const source=file.files?.[0],mm=width.valueAsNumber;
    if(!source){error.textContent=unreadable;file.focus();return;}
    if(source.size>10000000){error.textContent='Choose an image under 10 MB.';return;}
    const id=++request,active=()=>id===request&&dialog.open;
    submit.disabled=true;error.textContent='';
    let url='';
    try{
      const size=dimensions(new DataView(await source.arrayBuffer()));
      if(!active())return;
      if(!size){error.textContent=unreadable;return;}
      if(!fits(size.width,size.height)){error.textContent=tooLarge;return;}
      const preview=new Image();
      url=URL.createObjectURL(source.slice(0,source.size,size.type));preview.src=url;
      await preview.decode();
      if(!active())return;
      if(!fits(preview.naturalWidth,preview.naturalHeight)){error.textContent=tooLarge;return;}
      const height=mm*preview.naturalHeight/preview.naturalWidth;
      if(height>100000||height<1){error.textContent='Choose a width that gives a height between 1 and 100000 mm.';return;}
      const {left,top}=walls()??{left:0,top:0};
      if(reference)URL.revokeObjectURL(reference.url);
      reference={url,name:source.name,left,top,width:mm,height};
      image.setAttribute('href',url);url='';
      for(const [key,value] of Object.entries({x:left,y:top,width:mm,height}))image.setAttribute(key,String(value));
    }catch{if(active())error.textContent=unreadable;return;}
    finally{if(url)URL.revokeObjectURL(url);if(active())submit.disabled=false;}
    display(true);
  };
  return {show,clear,bounds};
}
