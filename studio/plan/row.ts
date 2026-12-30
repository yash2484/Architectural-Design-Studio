import {axis,onRun} from '../../packages/plan/geometry.ts';
import type {Plan,Point,Wall} from '../../packages/plan/model.ts';

/**
 * Walls drawn one after another: the first corner, and the IDs of the walls. Each wall begins where the last one ended. One
 * that was taken back stays in the list until another is drawn, so that Redo goes on with it.
 */
export interface Row {readonly first:Point;readonly walls:readonly string[]}

/** The walls of a row that the plan has now. */
export const wallsOf=(row:Row|undefined,plan:Plan):Wall[]=>row?.walls.flatMap(id=>plan.walls.find(wall=>wall.id===id)??[])??[];

/** The corner where the next wall begins. There is none once the row ends at its own beginning or at a wall that was there. */
export function nextCorner(row:Row,plan:Plan):Point|undefined{
  const walls=wallsOf(row,plan),last=walls.at(-1),before=walls.at(-2);
  if(!last)return row.first;
  return plan.walls.some(wall=>wall!==last&&wall!==before&&onRun(last.end,axis(wall)))?undefined:last.end;
}
