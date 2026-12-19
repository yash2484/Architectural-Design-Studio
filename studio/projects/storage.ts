import {restore,type Project} from '../../packages/document/history.ts';

export async function openStore(){
  const db=await new Promise<IDBDatabase>((resolve,reject)=>{
    const request=indexedDB.open('plan-studio-local',1);
    request.onupgradeneeded=()=>request.result.createObjectStore('projects');
    request.onsuccess=()=>resolve(request.result);
    request.onerror=()=>reject(request.error);
  });
  db.onversionchange=()=>db.close();
  const snapshot=await new Promise<unknown>((resolve,reject)=>{
    const read=db.transaction('projects').objectStore('projects').get('workspace');
    read.onsuccess=()=>resolve(read.result);
    read.onerror=()=>reject(read.error);
  });
  const initial=snapshot===undefined?undefined:restore(snapshot);
  let expected=initial?.plan.revision;
  let queue=Promise.resolve();
  function save(project:Project){
    // Read and compare inside the same transaction as the write, including first save.
    queue=queue.catch(()=>{}).then(()=>new Promise<void>((resolve,reject)=>{
      const tx=db.transaction('projects','readwrite');
      const store=tx.objectStore('projects');
      const check=store.get('workspace');
      let conflict=false;
      check.onsuccess=()=>{
        if(check.result?.plan?.revision!==expected){conflict=true;tx.abort();return;}
        store.put(project,'workspace');
      };
      tx.oncomplete=()=>{expected=project.plan.revision;resolve();};
      tx.onabort=()=>reject(new Error(conflict?'Another tab saved first. Download a copy before reloading.':'Save failed. Download a copy from Files.'));
    }));
    return queue;
  }
  return {initial,save};
}
