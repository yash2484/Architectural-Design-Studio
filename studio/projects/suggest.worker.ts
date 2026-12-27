import {suggest} from '../../packages/layout/index.ts';
import type {Answer,Brief} from '../../packages/layout/brief.ts';

/** The search runs beside the page, which stays usable and can stop it. */
export interface Search {readonly brief:Brief;/** 0 for the best layouts, 1 for further ones, and so on. */readonly page:number}
const here=self as unknown as {onmessage:(e:MessageEvent<Search>)=>void;postMessage(answer:Answer):void};
here.onmessage=({data:{brief,page}})=>here.postMessage(suggest(brief,{page}));
