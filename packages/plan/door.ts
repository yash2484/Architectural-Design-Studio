import type {Box, Opening} from './model.ts';

/** Preserve the old plan symbols for projects saved before door handing. */
export function handing(o:Opening,horizontal:boolean) {
  return {hinge:o.hinge??'min',swing:o.swing??(horizontal?'negative':'positive')};
}

/** Axis-aligned open leaf and the quarter-circle swept by its outer edge. */
export function doorGeometry(o:Opening,[x,y,w,h]:Box,horizontal:boolean){
  const {hinge,swing}=handing(o,horizontal);
  const along=hinge==='min'?1:-1,across=swing==='positive'?1:-1;
  const sx=horizontal?along:across,sy=horizontal?across:along;
  const pivot={x:x+((horizontal?along<0:across>0)?w:0),y:y+((horizontal?across>0:along<0)?h:0)};
  const radius=o.width;
  const tip={x:pivot.x+(horizontal?0:sx*radius),y:pivot.y+(horizontal?sy*radius:0)};
  const closed={x:pivot.x+(horizontal?sx*radius:0),y:pivot.y+(horizontal?0:sy*radius)};
  const clockwise=horizontal?sx!==sy:sx===sy;
  const leaf:Box=horizontal?[pivot.x-17,Math.min(pivot.y,tip.y),34,radius]:[Math.min(pivot.x,tip.x),pivot.y-17,radius,34];
  return {pivot,tip,closed,clockwise,leaf,radius,sx,sy};
}

export function intersectsSwing({pivot,sx,sy,radius}:ReturnType<typeof doorGeometry>,[x,y,w,h]:Box){
  const dx=sx===1?x-pivot.x:pivot.x-x-w;
  const dy=sy===1?y-pivot.y:pivot.y-y-h;
  return dx+w>0 && dy+h>0 && Math.hypot(Math.max(0,dx),Math.max(0,dy))<radius;
}
