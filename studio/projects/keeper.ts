import type {Project} from '../../packages/document/history.ts';
import {SaveConflict} from './storage.ts';

/**
 * Writes the project to storage after every change. Changes can follow each other faster than storage takes them. Then the
 * newest one is written after the one that is under way, and what came in between is part of its history anyway.
 */
export function mountKeeper({write,newest,tell,failed}:{
  write(project:Project):Promise<void>;
  newest():Project;
  /** Says how the project on the screen stands. */
  tell(stands:'Saving…'|'Saved locally'|'Unsaved'):void;
  /** Another tab saved first, or storage did not take it. */
  failed(conflict:boolean):void;
}){
  let stored:Project|undefined,under:Promise<void>|undefined;
  async function run(){
    for(let next=newest();stored!==next;next=newest()){
      try{await write(next);stored=next;}
      catch(e){
        const conflict=e instanceof SaveConflict;
        // What was done meanwhile gets its own try. Behind another tab that cannot help.
        if(!conflict&&newest()!==next)continue;
        tell('Unsaved');failed(conflict);return;
      }
    }
    tell('Saved locally');
  }
  return {
    save(){tell('Saving…');under??=run().finally(()=>{under=undefined;});return under;},
    /** Whether storage has exactly what is on the screen. `is` tells what it was opened with. */
    has:(project:Project)=>stored===project,
    opened(project:Project){stored=project;},
  };
}
