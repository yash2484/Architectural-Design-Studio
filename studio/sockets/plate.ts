import type {Plate} from '../../packages/plan/model.ts';
import {type Cell,plateFace} from '../../packages/plan/plates.ts';

const INK='#282d30',EDGE='#aab0b4',FACE='#fff';
const rocker=(x:number,y:number,w:number,h:number)=>`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="2" fill="${FACE}" stroke="${EDGE}"/><path d="M${x+w/2-4} ${y+8}h8" stroke="#8b9297" stroke-width="1.6"/>`;
const plain=(x:number,y:number,w:number,h:number)=>`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="2" fill="${FACE}" stroke="${EDGE}"/>`;

/** One use as someone sees it from the front. `x` and `y` are the upper left corner of its place, and y points down. */
function cell({module:{kind},width:w,height:h,...at}:Cell):string{
  const x=at.x-w/2+1,y=-at.y-h/2+1,wide=w-2,high=h-2,cx=x+wide/2,cy=y+high/2;
  if(kind==='switch')return rocker(x,y,wide,high);
  if(kind==='fan')return `${plain(x,y,wide,high)}<circle cx="${cx}" cy="${cy}" r="14" fill="#f3f4f5" stroke="#8b9297"/><path d="M${cx} ${cy}v-10" stroke="${INK}" stroke-width="2"/>`;
  if(kind==='usb')return `${plain(x,y,wide,high)}<rect x="${cx-6}" y="${cy-12}" width="12" height="5" rx="1" fill="${INK}"/><rect x="${cx-6}" y="${cy+7}" width="12" height="5" rx="2.5" fill="${INK}"/>`;
  if(kind==='tv')return `${plain(x,y,wide,high)}<circle cx="${cx}" cy="${cy}" r="6" fill="none" stroke="${INK}" stroke-width="2"/><circle cx="${cx}" cy="${cy}" r="1.6" fill="${INK}"/>`;
  if(kind==='network')return `${plain(x,y,wide,high)}<path d="M${cx-7} ${cy+6}v-9h3v-3h8v3h3v9z" fill="${INK}"/>`;
  // Three holes, as in India: earth at the top, and larger ones for a power socket. Its own switch is at the right.
  const of=wide-25,ox=x+of/2,b=kind==='power'?1.35:1;
  return `${plain(x,y,of,high)}<circle cx="${ox}" cy="${cy-9}" r="${3.4*b}" fill="${INK}"/><circle cx="${ox-8}" cy="${cy+7}" r="${2.7*b}" fill="${INK}"/><circle cx="${ox+8}" cy="${cy+7}" r="${2.7*b}" fill="${INK}"/>${rocker(x+of+1,y,24,high)}`;
}

/** The front of a plate in millimetres around its middle, as a part of an SVG. */
export function plateArt(plate:Pick<Plate,'modules'>):string{
  const {width:w,height:h,cells}=plateFace(plate);
  return `<rect x="${-w/2}" y="${-h/2}" width="${w}" height="${h}" rx="9" fill="#fbfbfa" stroke="#c3c9cd" stroke-width="1.4"/>${cells.map(cell).join('')}`;
}
/** A picture of a plate of its own, at most `most` pixels wide. */
export function platePicture(plate:Pick<Plate,'modules'>,most=236):string{
  const {width:w,height:h}=plateFace(plate),scale=Math.min(1.15,most/(w+4));
  return `<svg viewBox="${-w/2-2} ${-h/2-2} ${w+4} ${h+4}" width="${Math.round((w+4)*scale)}" height="${Math.round((h+4)*scale)}" aria-hidden="true">${plateArt(plate)}</svg>`;
}

/** Signs for a mark or a line in a list, in a square of 24. */
export const SIGNS={
  board:'<path d="M7.5 3.5h9v17h-9zM7.5 12h9"/>',socket:'<path d="M12 7.5h.01M8.500 14.500h.01M15.500 14.500h.01" stroke-width="4.500"/>',power:'<path d="M13.500 3L6.500 13.500h5L10.500 21l7-10.500h-5z"/>',
  ac:'<path d="M12 3.500v17M4.600 7.700l14.800 8.600M19.400 7.700L4.600 16.300"/>',heater:'<path d="M12 3.500c3 3.600 5.500 7 5.500 10.500a5.500 5.500 0 0 1-11 0c0-3.500 2.500-6.900 5.500-10.500z"/>',
  tv:'<path d="M3.500 5.500h17v11h-17zM8.500 20h7"/>',net:'<path d="M3.500 10a12 12 0 0 1 17 0M7 14a7 7 0 0 1 10 0M12 18h.01"/>',
} as const;
