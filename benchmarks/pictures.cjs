// Compares screenshots pixel by pixel.
const {inflateSync}=require('node:zlib');

/** The bytes of a PNG as Chromium writes it: eight bits per channel, no interlacing. */
function pixels(png){
  const width=png.readUInt32BE(16),height=png.readUInt32BE(20),kind=png[25],channels={2:3,6:4}[kind],parts=[];
  if(png[24]!==8||!channels||png[28])throw new Error('not a PNG of a screenshot');
  for(let at=8;at<png.length;){const size=png.readUInt32BE(at);if(png.toString('latin1',at+4,at+8)==='IDAT')parts.push(png.subarray(at+8,at+8+size));at+=size+12;}
  const raw=inflateSync(Buffer.concat(parts)),row=width*channels,data=new Uint8Array(row*height);
  for(let y=0;y<height;y++){
    const filter=raw[y*(row+1)],from=y*(row+1)+1,to=y*row;
    for(let i=0;i<row;i++){
      const a=i<channels?0:data[to+i-channels],b=y?data[to+i-row]:0,c=y&&i>=channels?data[to+i-row-channels]:0,p=a+b-c;
      const near=filter===4?(Math.abs(p-a)<=Math.abs(p-b)&&Math.abs(p-a)<=Math.abs(p-c)?a:Math.abs(p-b)<=Math.abs(p-c)?b:c):[0,a,b,a+b>>1][filter];
      data[to+i]=raw[from+i]+near;
    }
  }
  return {width,height,channels,data};
}

/** How many pixels differ by more than `beyond`, and by how much at most in any channel. Pictures of different sizes differ everywhere. */
function difference(one,other,beyond=0){
  if(one.equals(other))return {count:0,most:0};
  const a=pixels(one),b=pixels(other);
  if(a.width!==b.width||a.height!==b.height||a.channels!==b.channels)return {count:Infinity,most:Infinity};
  let count=0,most=0;
  for(let i=0;i<a.data.length;i+=a.channels){
    let step=0;for(let k=0;k<a.channels;k++)step=Math.max(step,Math.abs(a.data[i+k]-b.data[i+k]));
    if(step>beyond)count++;most=Math.max(most,step);
  }
  return {count,most};
}

/**
 * Some graphics drivers draw a scene a little differently after a while, with the same input: on an Intel Iris Xe one
 * pixel in a million changes by one step of 255. A mistake shows in many more, like 921 for a floor without its joints.
 */
const same=(one,other)=>{const {count,most}=difference(one,other);return count<=3&&most<=1;};

module.exports={difference,same,pixels};
