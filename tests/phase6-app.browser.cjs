const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {_electron,chromium}=require(process.env.BETTERNOTE_PLAYWRIGHT_PATH||'playwright');
const root=path.resolve(__dirname,'..'),base=process.env.BETTERNOTE_QA_TEMP;
if(!base||!path.isAbsolute(base))throw Error('Isolated QA directory required');
(async()=>{
 const dir=fs.mkdtempSync(path.join(base,'phase6-app-')),bootstrap=path.join(dir,'main.cjs');
 fs.mkdirSync(path.join(dir,'docs'));fs.mkdirSync(path.join(dir,'temp'));
 fs.writeFileSync(bootstrap,"const{app,session}=require('electron'),path=require('node:path');const dir=process.argv.at(-1);app.setPath('userData',path.join(dir,'profile'));app.setPath('sessionData',path.join(dir,'session'));app.setPath('documents',path.join(dir,'docs'));app.setPath('temp',path.join(dir,'temp'));app.getVersion=()=>"+JSON.stringify(require('../package.json').version)+";app.whenReady().then(()=>{session.defaultSession.webRequest.onBeforeRequest({urls:['http://*/*','https://*/*']},(_d,cb)=>cb({cancel:true}));});require("+JSON.stringify(path.join(root,'electron/main.cjs'))+");");
 const artifactAsar=process.env.BETTERNOTE_QA_ARTIFACT_ASAR;
 if(artifactAsar){
  assert.ok(path.isAbsolute(artifactAsar)&&artifactAsar.endsWith('app.asar'));
  const pkg=JSON.parse(require('@electron/asar').extractFile(artifactAsar,'package.json').toString());
  assert.equal(pkg.version,require('../package.json').version);
  let source=fs.readFileSync(bootstrap,'utf8');
  source=source.replace("app.getVersion=()=>","app.getAppPath=()=>"+JSON.stringify(artifactAsar)+";app.getVersion=()=>");
  source=source.replace(JSON.stringify(path.join(root,'electron/main.cjs')),JSON.stringify(path.join(artifactAsar,'electron/main.cjs')));
  fs.writeFileSync(bootstrap,source);
 }
 const packed=process.env.BETTERNOTE_QA_PACKAGE_ROOT;
 let executablePath=path.join(root,'node_modules/electron/dist/electron.exe'),args=[bootstrap,dir],appRoot=root;
 if(packed){
   appRoot=path.join(packed,'resources/app');
   if(!fs.existsSync(path.join(packed,'resources/app.asar'))) {
   const packageFile=path.join(appRoot,'package.json'),config=JSON.parse(fs.readFileSync(packageFile,'utf8'));
   if(!['electron/main.cjs','electron/qa-bootstrap.cjs'].includes(config.main))throw Error('Unexpected QA package entry');
   const packagedBootstrap=fs.readFileSync(bootstrap,'utf8').replace(JSON.stringify(path.join(root,'electron/main.cjs')),JSON.stringify(path.join(appRoot,'electron/main.cjs')));
   fs.writeFileSync(path.join(appRoot,'electron/qa-bootstrap.cjs'),packagedBootstrap.replace(JSON.stringify(path.join(appRoot,'electron/main.cjs')),JSON.stringify('./main.cjs')));config.main='electron/qa-bootstrap.cjs';fs.writeFileSync(packageFile,JSON.stringify(config));
   if(process.env.BETTERNOTE_QA_PACKAGE_ASAR==='1'){
     const asar=require('@electron/asar');
     const archive=path.join(packed,'resources/app.asar');
     const entries=fs.readdirSync(appRoot,{recursive:true,withFileTypes:true});
     const filenames=entries.map(e=>path.join(e.parentPath,e.name)),metadata={};
     for(const file of filenames){const stat=fs.lstatSync(file);metadata[file]={stat,type:stat.isFile()?'file':stat.isDirectory()?'directory':'link'};}
     await asar.createPackageFromFiles(appRoot,archive,filenames,metadata);
     const isolatedRoot=path.resolve(packed),expected=path.resolve(root,'scratch/phase6-package/win-unpacked');
     assert.equal(isolatedRoot,expected);
     fs.renameSync(appRoot,path.join(packed,'resources/qa-app-source'));
   }
   }
   if(process.env.BETTERNOTE_QA_PACKAGE_REFRESH==='1'){
     const source=path.join(packed,'resources/qa-app-source');
     assert.equal(path.resolve(packed),path.resolve(root,'scratch/phase6-package/win-unpacked'));
     await fs.promises.cp(path.join(root,'dist'),path.join(source,'dist'),{recursive:true,force:true});
     await fs.promises.cp(path.join(root,'electron'),path.join(source,'electron'),{recursive:true,force:true});
     const entries=fs.readdirSync(source,{recursive:true,withFileTypes:true}),filenames=entries.map(e=>path.join(e.parentPath,e.name)),metadata={};
     for(const file of filenames){const stat=fs.lstatSync(file);metadata[file]={stat,type:stat.isFile()?'file':stat.isDirectory()?'directory':'link'};}
     await require('@electron/asar').createPackageFromFiles(source,path.join(packed,'resources/app.asar'),filenames,metadata);
   }
   executablePath=path.join(packed,'BetterNotePC.exe');args=[dir];
 }
 const env={...process.env,TEMP:path.join(dir,'temp'),TMP:path.join(dir,'temp')};delete env.ELECTRON_RUN_AS_NODE;delete env.BETTERNOTE_GOOGLE_OAUTH_FILE;
 const app=await _electron.launch({executablePath,args,env,timeout:30000});
 try{
  const page=await app.firstWindow(),errors=[],consoleErrors=[];
  page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')consoleErrors.push(m.text().slice(0,200));});
  await page.waitForFunction(()=>document.querySelectorAll('button').length>5,{timeout:30000});
  const prefs=await app.evaluate(({BrowserWindow})=>{const p=BrowserWindow.getAllWindows()[0].webContents.getLastWebPreferences();return{webSecurity:p.webSecurity,sandbox:p.sandbox,nodeIntegration:p.nodeIntegration,contextIsolation:p.contextIsolation};});
  assert.deepEqual(prefs,{webSecurity:true,sandbox:true,nodeIntegration:false,contextIsolation:true});
  const info=await page.evaluate(()=>electronAPI.getAppInfo());assert.equal(info.version,require('../package.json').version);
  if(process.env.BETTERNOTE_QA_ICON_PROBE){
   const handle=await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].getNativeWindowHandle().readBigUInt64LE().toString());
   // The packaged executable embeds the same ICO; the probe reads Windows' live WM_GETICON handles.
   const expected=path.join(root,'app-icon.ico');
   const output=require('node:child_process').execFileSync(path.join(process.env.SystemRoot,'System32/WindowsPowerShell/v1.0/powershell.exe'),['-NoLogo','-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File',process.env.BETTERNOTE_QA_ICON_PROBE,'-WindowHandle',handle,'-ExpectedIcon',expected,'-OutputDirectory',dir],{windowsHide:true,encoding:'utf8',timeout:15000});
   const result=JSON.parse(output.trim());assert.ok(result.every(icon=>icon.matchesBetterNote));
   fs.writeFileSync(path.join(dir,'window-icons.json'),JSON.stringify(result,null,2));
   console.log('PASS real Windows small/large window icons match BetterNote (WM_GETICON pixel comparison)');
  }

  if(process.env.BETTERNOTE_QA_DAILY_NATIVE==='1'){
   const result=await page.evaluate(()=>electronAPI.checkStoreUpdate());assert.equal(result.status,'unavailable');assert.equal(result.hasUpdate,false);
   const installedRoot=await app.evaluate(({app})=>app.getAppPath());
   const script=(installedRoot.endsWith('.asar')?require('@electron/asar').extractFile(installedRoot,'electron/storeUpdateCheck.ps1').toString('utf8'):fs.readFileSync(path.join(installedRoot,'electron/storeUpdateCheck.ps1'),'utf8')).replace(/^\uFEFF/,'');
   const command='& {\n'+script+'\n} -ProbeRuntime';
   const stdout=await new Promise((resolve,reject)=>require('node:child_process').execFile(path.join(process.env.SystemRoot,'System32/WindowsPowerShell/v1.0/powershell.exe'),['-NoLogo','-NoProfile','-NonInteractive','-Sta','-EncodedCommand',Buffer.from(command,'utf16le').toString('base64')],{windowsHide:true,timeout:16000,maxBuffer:8192},(error,output)=>error?reject(error):resolve(output)));
   const probe=JSON.parse(stdout.toString().trim());
   assert.equal(probe.status,'runtime-ready');console.log('PASS packaged Store-check preload IPC and WinRT helper loaded from ASAR');
  }
  await page.evaluate(()=>localStorage.setItem('qa-existing-profile','retained'));
  await page.reload();await page.waitForFunction(()=>document.querySelectorAll('button').length>5);assert.equal(await page.evaluate(()=>localStorage.getItem('qa-existing-profile')),'retained');
  const fonts=await page.evaluate(async()=>{await document.fonts.ready;return Promise.all(['Inter','Sarabun','Caveat','Plus Jakarta Sans'].map(async name=>({name,count:(await document.fonts.load('600 16px "'+name+'"','ทดสอบ Test')).length})));});
  assert.ok(fonts.every(f=>f.count>0));console.log('PASS offline bundled fonts, unchanged file origin and secure main/preload');
  const worker=fs.readdirSync(path.join(root,'dist/assets')).find(n=>n.startsWith('pdf.worker.min-')&&n.endsWith('.mjs'));
  const resources=await page.evaluate(async worker=>{
    const ok=await fetch('betternote-assets://app/assets/'+worker);
    const denied=await fetch('betternote-assets://app/package.json');return{ok:ok.status,denied:denied.status};
  },worker);assert.deepEqual(resources,{ok:200,denied:404});
  const inspected=await page.evaluate(folder=>electronAPI.saveBackup({action:'inspect',localBackupPath:folder,driveBackupPath:null}),path.join(dir,'docs'));
  assert.equal(inspected.success,true,JSON.stringify({reason:inspected.reason}));
  const nativePdf=await page.evaluate(async()=>{
    const begin=await electronAPI.exportPdfDocument({action:'begin',pages:1});
    if(!begin.id)return begin;
    const appended=await electronAPI.exportPdfDocument({action:'append',id:begin.id,pages:1,start:0,html:'<!doctype html><style>@page{size:100mm 100mm;margin:0}</style><div>QA packaged PDF ทดสอบ</div>'});
    if(appended.error)return appended;
    const result=await electronAPI.exportPdfDocument({action:'finish',id:begin.id});
    return {error:result.error,pages:result.pages,bytes:result.bytes?.byteLength};
  });
  assert.equal(nativePdf.error,undefined,JSON.stringify(nativePdf));assert.equal(nativePdf.pages,1);assert.ok(nativePdf.bytes>1000);
  console.log('PASS packaged backup worker and native PDF merge worker');
  const bnoteFile=path.join(dir,'docs','ทดสอบ % #.bnote');
  await app.evaluate(({dialog},file)=>{dialog.showSaveDialog=async()=>({filePath:file});},bnoteFile);
  const nativeBnote=await page.evaluate(async()=>{
   const text=JSON.stringify({format:'BetterNote_Document',version:1,notebook:{id:'packed-note',name:'Packed QA',pageCount:91},pages:Array.from({length:91},(_,i)=>({id:'p'+i,notebookId:'packed-note',pageIndex:i,textElements:[{text:'ภาษาไทย '+i}],strokes:[],imageElements:[]}))});
   const bytes=new TextEncoder().encode(text).buffer;
   const begin=await electronAPI.saveBnote({action:'begin',name:'ทดสอบ.bnote',size:bytes.byteLength});if(!begin.success)return begin;
   const chunk=await electronAPI.saveBnote({action:'chunk',id:begin.id,offset:0,bytes});if(!chunk.success)return chunk;
   return electronAPI.saveBnote({action:'finish',id:begin.id});
  });
  assert.equal(nativeBnote.success,true,JSON.stringify(nativeBnote));assert.equal(JSON.parse(fs.readFileSync(bnoteFile,'utf8')).pages.length,91);
  await page.evaluate(()=>{const input=document.createElement('input');input.type='file';input.id='qa-bnote-file';document.body.append(input);});
  await page.locator('#qa-bnote-file').setInputFiles(bnoteFile);
  const readBack=await page.evaluate(async()=>JSON.parse(await document.querySelector('#qa-bnote-file').files[0].text()));assert.equal(readBack.pages.length,91);assert.equal(readBack.pages[90].textElements[0].text,'ภาษาไทย 90');
  console.log('PASS actual sandbox/preload IPC .bnote save, worker in ASAR and immediate file-input readback');
  await page.locator('input[accept=".bnote"]').setInputFiles(bnoteFile);
  await page.waitForFunction(()=>document.body.textContent.includes('Packed QA'),{},{timeout:15000});
  assert.ok(!consoleErrors.some(s=>s.includes('bnote.worker')&&s.includes('Refused')));
  console.log('PASS packaged production Library imports the just-saved .bnote under actual file origin/CSP');

  await page.locator('.bn-gn-notebook-card').filter({hasText:'Packed QA'}).locator('.bn-gn-book-wrapper').click();
  const canvas = page.locator('.bn-layer-active').first();
  await canvas.waitFor({timeout:10000}).catch(async error=>{
   throw new Error(JSON.stringify({errors,consoleErrors,screen:(await page.locator('body').innerText()).slice(0,700)}),{cause:error});
  });
  const bounds = await canvas.boundingBox();
  assert.ok(bounds);
  const x = Math.max(bounds.x + 30, 80);
  const y = Math.max(bounds.y + 30, 150);
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 55, y + 30, {steps: 8});
  await page.mouse.up();
  await page.waitForFunction(() => new Promise(resolve => {
    const db = indexedDB.open('BetterNoteDB');
    db.onerror = () => resolve(false);
    db.onsuccess = () => {
      const connection = db.result;
      const pages = connection.transaction('pages').objectStore('pages').getAll();
      pages.onsuccess = () => {
        connection.close();
        resolve(pages.result.some(record => record.textElements?.some(item => item.text === 'ภาษาไทย 0') && record.strokes?.length));
      };
      pages.onerror = () => { connection.close(); resolve(false); };
    };
  }));
  await page.locator('.bn-tab-home-btn').click();
  console.log('PASS packaged editor commits new handwriting with its background save worker');

  await page.locator('.bn-gn-notebook-card').filter({hasText:'Packed QA'}).locator('.bn-gn-book-wrapper').click();
  await page.locator('.bn-tool-btn').filter({has:page.locator('svg.lucide-type')}).click();
  await page.locator('.bn-layer-active').first().click({position:{x:140,y:130}});
  const textBox=page.locator('.bn-text-input');
  await textBox.fill('Styled ทดสอบ');
  await page.keyboard.press('Control+a');
  const format=page.getByRole('toolbar',{name:'Text formatting'});
  await format.getByRole('button',{name:'Bold',exact:true}).click();
  await format.getByRole('button',{name:'Text color',exact:true}).click();
  await format.getByLabel('Choose a color from the color wheel').fill('#be406a');
  await format.getByRole('button',{name:'Apply',exact:true}).click();
  await page.keyboard.press('Escape');
  await page.locator('.bn-btn-export-pdf').click();
  await page.locator('.bn-export-menu button').last().click();
  const richBnote=path.join(dir,'docs','Rich text QA.bnote');
  await app.evaluate(({dialog},file)=>{dialog.showSaveDialog=async()=>({filePath:file});},richBnote);
  await page.getByRole('button',{name:'Download .bnote'}).click();
  await page.waitForFunction(()=>!document.querySelector('.bn-export-dialog button:disabled'));
  const {decodeBnote}=await import('../electron/bnoteFormat.js');
  const portable=decodeBnote(new Uint8Array(fs.readFileSync(richBnote)));
  const rich=portable.pages[0].textElements.find(item=>item.text==='Styled ทดสอบ');
  assert.deepEqual(rich.runs,[{text:'Styled ทดสอบ',style:{bold:true,color:'#be406a'}}]);
  const pdfFile=path.join(dir,'docs','Rich text QA.pdf');
  await app.evaluate(({BrowserWindow},file)=>{
   const session=BrowserWindow.getAllWindows()[0].webContents.session;
   globalThis.qaPdfDownloaded=false;
   session.once('will-download',(_event,item)=>{
    item.setSavePath(file);
    item.once('done',(_done,state)=>{globalThis.qaPdfDownloaded=state==='completed';});
   });
  },pdfFile);
  await page.getByRole('button',{name:'Download page (.pdf)'}).click();
  for(let i=0;i<50&&!await app.evaluate(()=>globalThis.qaPdfDownloaded);i++)await page.waitForTimeout(100);
  assert.ok(await app.evaluate(()=>globalThis.qaPdfDownloaded));
  const {PDFDocument}=require('pdf-lib');
  assert.equal((await PDFDocument.load(fs.readFileSync(pdfFile))).getPageCount(),1);
  if(process.env.BETTERNOTE_QA_PDF_EDGE){
   const edge=await chromium.launch({headless:true,executablePath:process.env.BETTERNOTE_QA_PDF_EDGE});
   try {
    const viewer=await edge.newPage();
    await viewer.goto(require('node:url').pathToFileURL(pdfFile).href);
    await viewer.locator('embed[type="application/pdf"]').waitFor({state:'attached'});
   } finally { await edge.close(); }
  }
  console.log('PASS native PDF exports a page with formatted text');
  await page.locator('[data-export-close]').click();
  await page.locator('.bn-tab-home-btn').click();
  await page.locator('input[accept=".bnote"]').setInputFiles(richBnote);
  await page.waitForFunction(()=>new Promise(resolve=>{
   const request=indexedDB.open('BetterNoteDB');
   request.onerror=()=>resolve(false);
   request.onsuccess=()=>{
    const database=request.result;
    const pages=database.transaction('pages').objectStore('pages').getAll();
    pages.onsuccess=()=>{database.close();resolve(pages.result.filter(p=>p.textElements?.some(t=>t.runs?.[0]?.text==='Styled ทดสอบ'&&t.runs[0].style.color==='#be406a')).length===2);};
    pages.onerror=()=>{database.close();resolve(false);};
   };
  }));
  console.log('PASS production rich text editor loads offline and preserves formatting through actual .bnote export/import');

  if(artifactAsar){
   await page.locator('.bn-sidebar-nav button').nth(2).click();
   await page.waitForSelector('.bn-guide-category-grid');
   assert.equal(await page.locator('.bn-guide-category-grid > button').count(),10);
   assert.ok((await page.locator('.bn-guide-meta').innerText()).includes('55'));
   await page.locator('.bn-guide-popular button').first().click();
   await page.waitForFunction(()=>document.querySelector('.bn-guide-article img')?.naturalWidth>0);
   const guideImages=await page.evaluate(async files=>{
    for(const file of files){const result=await fetch(new URL('user-guide/'+file,location.href));if(!result.ok)throw Error('Guide image unavailable: '+file);const bytes=await result.arrayBuffer();if(new Uint8Array(bytes)[0]!==137)throw Error('Invalid PNG '+file);}return files.length;
   },fs.readdirSync(path.join(root,'public/user-guide')).filter(n=>n.endsWith('.png')));
   assert.equal(guideImages,44);await page.screenshot({path:path.join(dir,'packaged-guide.png')});
   await page.locator('.bn-sidebar-nav button').first().click();
   console.log('PASS actual release guide opens offline with 10 categories, 55 lessons and all 44 images');
  }
  await page.locator('button.bn-gn-icon-btn').filter({has:page.locator('svg.lucide-settings')}).click();
  await page.locator('.bn-settings-tab-item').last().click();
  await page.waitForFunction(version=>document.body.innerText.includes('Version '+version),require('../package.json').build.buildVersion);
  assert.equal(await page.locator('.bn-settings-card li').count(),7);
  assert.ok((await page.locator('.bn-modal-card').innerText()).includes('Configure supported pen side buttons'));
  await page.screenshot({path:path.join(dir,'current-version.png')});
  await page.locator('.bn-modal-close-btn').click();
  console.log('PASS actual Settings shows '+require('../package.json').build.buildVersion+' and its 7 release notes');
  if (process.env.BETTERNOTE_QA_LIBRARY_BACKUP === '1') {
   const {createHash}=require('node:crypto');
   const {PDFDocument}=require('pdf-lib');
   const original=await PDFDocument.create();
   for(let i=0;i<91;i++)original.addPage([400,500]).drawText(`QA page ${i+1}`,{x:25,y:450});
   const originalPdf=Buffer.from(await original.save());
   const originalDigest=createHash('sha256').update(originalPdf).digest('hex');
   // Large on disk, with one real original/digest and synthetic preview payloads.
   const largeFile=path.join(dir,'docs','Large Library QA.json');
   const stream=fs.openSync(largeFile,'wx');
   const padding='A'.repeat(3*1048576);
   const richRuns=[{text:'Thai ',style:{}},{text:'ทดสอบ',style:{bold:true,color:'#dc2626'}}];
   try {
    fs.writeSync(stream,'{"version":1,"appName":"BetterNote","exportDate":"2026-12-09T12:00:00Z","folders":[{"id":"qa-folder","name":"Backup QA folder","isFavorite":true},{"id":"qa-trash","name":"Backup QA trash","isDeleted":true}],"notebooks":[{"id":"qa-large","name":"Backup QA 91 pages","folderId":"qa-folder","pageCount":91,"isFavorite":true,"pages":[');
    for(let i=0;i<91;i++){
     const data={id:`qa-large-${i}`,pageIndex:i,notebookId:'qa-large',pageWidth:800,pageHeight:1000,
      pdfPageImage:'data:image/jpeg;base64,'+padding,pdfLazyRaster:1,pdfOriginalId:'qa-original',pdfOriginalDigest:originalDigest,pdfPageNumber:i+1,
      isFavorite:i===5,strokes:[{id:'ink',points:[{x:1,y:2},{x:3,y:4}]}],
      textElements:[{id:'text',text:'Thai ทดสอบ',runs:richRuns,x:30,y:40}],
      imageElements:[{id:'pasted',src:'data:image/png;base64,c3ludGhldGlj',x:10,y:10,width:20,height:20}],
      ...(i===0?{pdfOriginal:{id:'qa-original',name:'original.pdf',dataUrl:'data:application/pdf;base64,'+originalPdf.toString('base64')}}:{})};
     fs.writeSync(stream,(i?',':'')+JSON.stringify(data));
    }
    fs.writeSync(stream,']}]}');
   } finally { fs.closeSync(stream); }
   assert.ok(fs.statSync(largeFile).size>256*1048576);
   const openBackup=async()=>{
    await page.locator('button.bn-gn-icon-btn').filter({has:page.locator('svg.lucide-settings')}).click();
    await page.getByRole('button',{name:'Backup & Cloud',exact:true}).click();
   };
   const restore=async (source,rollback)=>{
    await openBackup();
    await app.evaluate(({dialog},file)=>{dialog.showSaveDialog=async()=>({filePath:file});},rollback);
    await page.locator('.bn-settings-window input[accept=".json,.bnote"]').setInputFiles(source);
    await page.getByRole('alertdialog').waitFor({timeout:120000});
    await page.getByRole('button',{name:'Save current library and restore',exact:true}).click();
    await page.locator('.bn-backup-recovery-overlay').waitFor({state:'hidden',timeout:180000});
    assert.ok(fs.existsSync(rollback));
   };
   await page.evaluate(()=>{window.qaLibraryAlerts=[];window.alert=message=>window.qaLibraryAlerts.push(message);});
   const before=path.join(dir,'docs','QA Before Large Restore.json');
   await restore(largeFile,before);
   assert.match(await page.evaluate(()=>window.qaLibraryAlerts.at(-1)),/Library restored/);
   const savedLarge=path.join(dir,'docs','QA Large Export.json');
   await openBackup();
   await app.evaluate(({dialog},file)=>{dialog.showSaveDialog=async()=>({filePath:file});},savedLarge);
   await page.getByRole('button',{name:'Download Backup File',exact:true}).click();
   await page.getByText('Backup saved and verified as QA Large Export.json.',{exact:true}).waitFor({timeout:180000});
   assert.ok(fs.statSync(savedLarge).size>256*1048576);
   const {readLibraryBackup}=await import('../electron/libraryBackupFormat.js');
   const observed={pages:0};
   const summary=await readLibraryBackup(fs.createReadStream(savedLarge),{stage:async records=>{
    for(const record of records) if(record.kind==='page'){
     const value=record.value;observed.pages++;
     assert.equal(value.pdfOriginalDigest,originalDigest);
     assert.equal(value.pdfPageNumber,value.pageIndex+1);
     assert.deepEqual(value.textElements[0].runs,richRuns);
     assert.deepEqual(value.strokes[0].points,[{x:1,y:2},{x:3,y:4}]);
     assert.equal(value.imageElements[0].id,'pasted');
     if(value.pageIndex===0)assert.deepEqual(Buffer.from(value.pdfOriginal.dataUrl.split(',')[1],'base64'),originalPdf);
     if(value.pageIndex===5)assert.equal(value.isFavorite,true);
    }else if(record.kind==='folder'&&record.value.id==='qa-trash')assert.equal(record.value.isDeleted,true);
   }});
   assert.equal(observed.pages,91);assert.equal(summary.notebooksCount,1);assert.equal(summary.foldersCount,2);
   await page.locator('.bn-settings-window .bn-modal-close-btn').click();
   await restore(before,path.join(dir,'docs','QA Rollback From Large.json'));
   assert.match(await page.evaluate(()=>window.qaLibraryAlerts.at(-1)),/Library restored/);
   await page.locator('.bn-gn-notebook-card').filter({hasText:'Packed QA'}).first().waitFor();
   console.log('PASS Windows save dialog workflow verifies >256 MiB export and restores 91 pages from one JSON, then rolls back from the verified safety copy');
  }
  const rejected=await page.evaluate(()=>electronAPI.scanBackupFolder('relative'));assert.equal(rejected.reason,'invalid-request');
  const denied=await page.evaluate(()=>electronAPI.openExternal('file:///C:/Windows'));assert.equal(denied.success,false);
  assert.equal((await page.evaluate(()=>electronAPI.openGoogleSignIn())).reason,'coming-soon');
  await page.evaluate(()=>window.open('https://example.com','_blank'));await new Promise(r=>setTimeout(r,150));assert.equal(await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().length),1);
  const before=page.url();await page.evaluate(()=>{location.href='file:///C:/Windows/not-an-app.html';});await new Promise(r=>setTimeout(r,100));assert.equal(page.url(),before);
  assert.deepEqual(errors,[]);console.log('PASS restricted PDF resources, navigation, popup denial and native payload validation');
  console.log(JSON.stringify({dir,fonts,consoleErrors,syntheticOnly:true}));
 }finally{await app.evaluate(({app})=>app.exit());await app.close().catch(()=>{});}
})().catch(e=>{console.error(e.stack);process.exitCode=1;});
