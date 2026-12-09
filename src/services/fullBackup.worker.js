import {openDB} from './db.js';
import {assertJsonSize} from '../utils/jsonSizeBudget.js';
// One readonly transaction is one consistent library snapshot. Serialize page by
// page in the worker, retaining Blob fragments rather than full page object graphs.
export const exportLibraryBlob=async(maxBytes=256*1024*1024)=>{
 const db=await openDB();
 return new Promise((resolve,reject)=>{
  const tx=db.transaction(['folders','notebooks','pages'],'readonly'),chunks=[];
  let size=0,failure,firstNote=true,folderCount=0;
  const append=text=>{const blob=text instanceof Blob?text:new Blob([text]);size+=blob.size;if(size>maxBytes)throw Error('backup-too-large');chunks.push(blob);};
  const safe=fn=>()=>{try{fn();}catch(error){failure=error;tx.abort();}};
  append('{"version":1,"appName":"BetterNote","exportDate":'+JSON.stringify(new Date().toISOString())+',"folders":[');
  const folders=tx.objectStore('folders').openCursor();
  folders.onsuccess=safe(()=>{const c=folders.result;if(c){append((folderCount++?',':'')+JSON.stringify(c.value));c.continue();return;}
   append('],"notebooks":[');
   const notes=tx.objectStore('notebooks').openCursor();
   notes.onsuccess=safe(()=>{const note=notes.result;if(!note){append(']}');return;}
    const header=JSON.stringify(note.value);append((firstNote?'':',')+header.slice(0,-1)+',"pages":[');firstNote=false;
    const fragments=[];let pendingBytes=0;const pages=tx.objectStore('pages').index('notebookId').openCursor(note.value.id);
    pages.onsuccess=safe(()=>{const p=pages.result;if(p){assertJsonSize(p.value,maxBytes-size-pendingBytes);const blob=new Blob([JSON.stringify(p.value)]);pendingBytes+=blob.size;if(size+pendingBytes>maxBytes)throw Error('backup-too-large');fragments.push({index:p.value.pageIndex,blob});p.continue();}
     else{fragments.sort((a,b)=>a.index-b.index).forEach((item,index)=>{if(index)append(',');append(item.blob);});append(']}');note.continue();}});
   });
  });
  tx.oncomplete=()=>resolve(new Blob(chunks,{type:'application/json'}));
  tx.onabort=()=>reject(failure||tx.error||Error('backup-export-failed'));tx.onerror=()=>{};
 });
};
// Wait for disk acknowledgement before advancing a cursor. A repeated key
// read keeps this readonly snapshot alive while IndexedDB is waiting for IPC.
async function streamLibrary(write, exportDate) {
 const db = await openDB();
 const stores = ['folders', 'notebooks', 'pages', 'settings'];
 let tx;
 try {
  tx = db.transaction(stores, 'readonly');
  return await new Promise((resolve,reject)=>{
   let failure, firstFolder = true, firstNote = true;
   tx.oncomplete = resolve;
   tx.onabort = () => reject(failure || tx.error || Error('library-backup-save-failed'));
   const fail = error => { failure = error; try { tx.abort(); } catch {} };
   const store = name => tx.objectStore(name);
   const send = (text, next) => {
    let ready = false;
    Promise.resolve().then(() => write(text)).then(() => { ready = true; }, fail);
    const keepAlive = () => {
     const request = store('settings').getKey('initialDataSeeded');
     request.onsuccess = () => {
      try { if (ready) next(); else keepAlive(); } catch (error) { fail(error); }
     };
    };
    keepAlive();
   };
   const scan = (request, each, end) => {
    request.onsuccess = () => {
     try {
      const cursor = request.result;
      if (cursor) each(cursor.value, () => cursor.continue());
      else end();
     } catch (error) { fail(error); }
    };
   };
   const notes = () => scan(store('notebooks').openCursor(), (note, nextNote) => {
    const { pages: _pages, ...header } = note;
    const prefix = (firstNote ? '' : ',') + JSON.stringify(header).slice(0,-1) + ',"pages":[';
    firstNote = false;
    let firstPage = true;
    const range = IDBKeyRange.bound([note.id, 0], [note.id, Number.MAX_SAFE_INTEGER]);
    send(prefix, () => scan(store('pages').index('notebookPage').openCursor(range), (page, nextPage) => {
     const prefix = firstPage ? '' : ',';
     firstPage = false;
     send(prefix + JSON.stringify(page), nextPage);
    }, () => send(']}', nextNote)));
   }, () => send(']}', () => {}));
   const request = store('settings').get('backup_deleted_notebooks_v2');
   request.onsuccess = () => {
    try {
     const retired = request.result?.value || [];
     send('{"version":1,"appName":"BetterNote","exportDate":' + JSON.stringify(exportDate) +
       ',"deletedNotebooks":' + JSON.stringify(retired) + ',"folders":[', () => {
       scan(store('folders').openCursor(), (folder, next) => {
        const prefix = firstFolder ? '' : ',';
        firstFolder = false;
        send(prefix + JSON.stringify(folder), next);
       }, () => send('],"notebooks":[', notes));
     });
    } catch (error) { fail(error); }
   };
  });
 } catch (error) { if (tx) { try { tx.abort(); } catch {} } throw error; }
}

if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) {
 let settleChunk;
 self.onmessage = async ({data}) => {
  if (data.action === 'ack') { settleChunk?.(); return; }
  try {
   if (data.action !== 'stream') { self.postMessage({blob:await exportLibraryBlob()}); return; }
   await streamLibrary(async text => {
    const blob = new Blob([text]);
    for (let offset = 0; offset < blob.size; offset += 1048576) {
     const bytes = await blob.slice(offset, offset + 1048576).arrayBuffer();
     await new Promise(resolve => { settleChunk = resolve; self.postMessage({bytes}, [bytes]); });
    }
   }, data.exportDate);
   self.postMessage({done:true});
  } catch (error) {
   self.postMessage({error:error.message === 'backup-too-large' ? 'backup-too-large' : 'library-backup-save-failed'});
  }
 };
}

