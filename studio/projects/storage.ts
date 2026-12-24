import {restore,type Project} from '../../packages/document/history.ts';
import {randomId} from '../id.ts';

/** Someone else's project is stored here now, so writing would lose it. Trying again cannot help. */
export class SaveConflict extends Error {}

const aside='set-aside ';
/** Revisions restart with each new project, so every save also carries its own mark. Projects saved before marks have none. */
function stamp(raw:unknown){const stored=raw as Partial<Project&{saved:string}>|null|undefined;return `${stored?.plan?.revision} ${stored?.saved}`;}
function readable(raw:unknown){try{return restore(raw);}catch{return undefined;}}
function result<T>(request:IDBRequest<T>){
  return new Promise<T>((resolve,reject)=>{request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);});
}

/** Rejects when browser storage cannot be opened or read. A stored project that fails validation is returned as `unreadable`. */
export async function openStore(){
  let open:IDBDatabase|undefined;
  // The browser can close the connection, for example when site data is cleared. The next request opens it again.
  async function connect(){
    if(open)return open;
    const request=indexedDB.open('plan-studio-local',1);
    request.onupgradeneeded=()=>request.result.createObjectStore('projects');
    const db=await result(request);
    db.onversionchange=()=>{db.close();open=undefined;};
    db.onclose=()=>{open=undefined;};
    open=db;return db;
  }
  const view=async()=>(await connect()).transaction('projects').objectStore('projects');
  const snapshot:unknown=await result((await view()).get('workspace'));
  const initial=readable(snapshot);
  const unreadable=snapshot!==undefined&&!initial?{raw:snapshot}:undefined;
  let expected=initial&&stamp(snapshot);
  let queue=Promise.resolve();
  /** Check the stored project and write inside one transaction. Returning false leaves everything as it was. */
  function write(change:(store:IDBObjectStore,stored:unknown)=>boolean){
    queue=queue.catch(()=>{}).then(async()=>{
      const db=await connect();
      await new Promise<void>((resolve,reject)=>{
        const tx=db.transaction('projects','readwrite'),store=tx.objectStore('projects'),check=store.get('workspace');
        let conflict=false;
        check.onsuccess=()=>{if(!change(store,check.result)){conflict=true;tx.abort();}};
        tx.oncomplete=()=>resolve();
        tx.onabort=()=>reject(conflict?new SaveConflict():tx.error??new Error('The write was aborted.'));
      });
    });
    return queue;
  }
  // Async, so that any error reaches the caller as a failed save.
  const save=async(project:Project)=>{
    const marked={...project,saved:randomId()};
    await write((store,stored)=>{
      if(stored!==undefined&&stamp(stored)!==expected)return false;
      store.put(marked,'workspace');return true;
    });
    expected=stamp(marked);
  };
  /** Move the unreadable project to its own key, so saving can start again without losing it. */
  const setAside=()=>write((store,stored)=>{
    if(stored===undefined)return true;
    if(readable(stored))return false;
    store.delete('workspace');store.add(stored,aside+new Date().toISOString());return true;
  });
  const listAside=async()=>(await result((await view()).getAllKeys())).filter(key=>typeof key==='string'&&key.startsWith(aside))
    .map(key=>({key,date:new Date(String(key).slice(aside.length))}));
  const readAside=async(key:IDBValidKey):Promise<unknown>=>result((await view()).get(key));
  return {initial,unreadable,save,setAside,listAside,readAside};
}
