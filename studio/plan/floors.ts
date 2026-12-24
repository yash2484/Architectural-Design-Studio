import {type FloorFinish,floorFinish} from '../../packages/plan/finishes.ts';
import type {Room} from '../../packages/plan/model.ts';

const PATTERN:Readonly<Record<FloorFinish,string>>={boards:'oak','walnut-boards':'walnut-boards',stone:'floor-stone',carpet:'floor-carpet',tile:'tile','dark-tile':'dark-tile'};
export const floorFill=(finish:FloorFinish)=>`url(#art-${PATTERN[finish]})`;

/**
 * The floor of an enclosure, and what marks it as selected. The plain blue of a selected room would hide a
 * floor someone chose, so that one keeps its pattern under a blue tint. Each entry is one element.
 */
export function floorParts(index:number,room:Room|undefined,points:string,selected:boolean):string[]{
  const plain=selected&&!room?.floor;
  const floor=`<polygon data-face="${index}" points="${points}" fill="${plain?'#d9e8ff':floorFill(floorFinish(room))}"/>`;
  return selected&&!plain?[floor,`<polygon class="tint" points="${points}"/>`]:[floor];
}
