import {runHeavyJob} from './foregroundJobs.js';
import {flushLocalSaves} from './localSaveService.js';
const backupFault = code => Object.assign(new Error(code), { code });
const prepareFullBackupBlobImpl =async()=>{
 const {default:BackupWorker}=await import('./fullBackup.worker.js?worker&inline');const worker=new BackupWorker();
 return new Promise((resolve,reject)=>{
  let settled=false;
  const finish=(error,blob)=>{if(settled)return;settled=true;clearTimeout(timer);worker.onmessage=worker.onerror=worker.onmessageerror=null;worker.terminate();error?reject(Error(error)):resolve(blob);};
  const timer=setTimeout(()=>finish('backup-export-timeout'),180000);
  worker.onmessage=({data})=>finish(data.error,data.blob);worker.onerror=()=>finish('backup-export-failed');worker.onmessageerror=worker.onerror;
  try{worker.postMessage({action:'export'});}catch(_){finish('backup-export-failed');}
 });
};


export const prepareFullBackupBlob=(...args)=>runHeavyJob(()=>prepareFullBackupBlobImpl(...args));

// Caller owns the heavy lane. Restore already holds it while making its safety copy.
export async function saveLibraryBackup({ beforeRestore = false, signal, progress } = {}) {
 const api = globalThis.window?.electronAPI?.saveLibraryBackup;
 if (!api) throw backupFault('library-backup-restart');
 const cancelled = () => { if (signal?.aborted) throw backupFault('backup-recovery-cancelled'); };
 cancelled();
 try { await flushLocalSaves(); } catch { throw backupFault('backup-recovery-unsaved'); }
 const begin = await api({ action:'begin', beforeRestore });
 if (begin?.cancelled) return null;
 if (!begin?.success) throw backupFault(begin?.reason || 'library-backup-save-failed');
 const id = begin.id;
 let worker, finished = false;
 try {
  cancelled();
  const {default: BackupWorker} = await import('./fullBackup.worker.js?worker&inline');
  worker = new BackupWorker();
  await new Promise((resolve,reject)=>{
   let timer, offset = 0, settled = false;
   const complete = error => {
    if (settled) return;
    settled = true;
    clearTimeout(timer);
    signal?.removeEventListener('abort', cancel);
    error ? reject(error) : resolve();
   };
   const cancel = () => complete(backupFault('backup-recovery-cancelled'));
   const arm = () => { clearTimeout(timer); timer=setTimeout(()=>complete(backupFault('backup-read-timeout')),180000); };
   signal?.addEventListener('abort',cancel,{once:true});
   arm();
   worker.onmessage = async ({data}) => {
    if (settled) return;
    try {
     if (data.error) throw backupFault(data.error);
     if (data.done) { complete(); return; }
     arm();
     const result = await api({action:'chunk',id,offset,bytes:data.bytes});
     if (!result?.success) throw backupFault(result?.reason || 'library-backup-save-failed');
     if (settled) return;
     offset += data.bytes.byteLength;
     progress?.({stage:'saving-library',bytesDone:offset});
     worker.postMessage({action:'ack'});
    } catch (error) { complete(error); }
   };
   worker.onerror = worker.onmessageerror = () => complete(backupFault('library-backup-save-failed'));
   if (signal?.aborted) cancel();
   else worker.postMessage({action:'stream',exportDate:new Date().toISOString()});
  });
  progress?.({stage:'verifying-library'});
  const cancelWrite = () => { void api({action:'abort',id}); };
  signal?.addEventListener('abort',cancelWrite,{once:true});
  try {
   cancelled();
   const result = await api({action:'finish',id});
   if (!result?.success) throw backupFault(result?.reason || 'library-backup-save-failed');
   finished = true;
   cancelled();
   return result;
  } finally { signal?.removeEventListener('abort',cancelWrite); }
 } finally {
  worker?.terminate();
  if (!finished) await api({action:'abort',id}).catch(()=>{});
 }
}
