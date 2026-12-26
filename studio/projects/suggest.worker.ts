import {suggest} from '../../packages/layout/index.ts';
import type {Answer,Brief} from '../../packages/layout/brief.ts';

/** The search runs beside the page, which stays usable and can stop it. */
export interface Search {readonly brief:Brief;readonly seed:number}
const here=self as unknown as {onmessage:(e:MessageEvent<Search>)=>void;postMessage(answer:Answer):void};
here.onmessage=({data:{brief,seed}})=>here.postMessage(suggest(brief,{seed}));
