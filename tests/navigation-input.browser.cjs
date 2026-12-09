// Phase 4.4: real editor/whiteboard navigation, isolated synthetic data, offline.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),esbuild=require('esbuild');
const {pathToFileURL}=require('node:url');
const {chromium,_electron}=require(process.env.BETTERNOTE_PLAYWRIGHT_PATH||'playwright');
const root=fs.realpathSync(path.resolve(__dirname,'..')),qaRoot=process.env.BETTERNOTE_QA_TEMP;
if(!qaRoot||!path.isAbsolute(qaRoot))throw Error('An isolated QA directory is required');
const native=process.env.BETTERNOTE_QA_NAV_ELECTRON==='1';
const entry=String.raw`
import React from 'react';import {createRoot} from 'react-dom/client';import {flushSync} from 'react-dom';
import {NoteEditor} from './src/components/Editor/NoteEditor.jsx';
import {PenShortcutSettings} from './src/components/Library/PenShortcutSettings.jsx';
import {exportPortableNotebookBlob} from './src/services/editorPagesService.js';
import {decodeBnote} from './electron/bnoteFormat.js';
import {renderExportPageSvg, renderExportPageImage} from './src/utils/exportDocument.js';
import {renderNotebookThumbnail} from './src/utils/notebookThumbnail.js';
import {renderBackupPageImage, backupPageDimensions} from './src/utils/backupPageImage.js';
import * as db from './src/services/db.js';import {flushLocalSaves} from './src/services/localSaveService.js';
import {setAppLanguage} from './src/services/i18n.js';setAppLanguage('en');
window.qa={db,flushLocalSaves,exportPortableNotebookBlob,decodeBnote,renderExportPageSvg,renderExportPageImage,renderNotebookThumbnail,renderBackupPageImage,backupPageDimensions,boards:new Map(),frames:new Map(),frameId:0,holdFrames:false,boardRenders:0,zoomCalls:0,changes:[],alerts:[]};
qa.flushSync=flushSync;
window.alert=s=>qa.alerts.push(s);window.confirm=()=>true;
const raf=window.requestAnimationFrame.bind(window),cancel=window.cancelAnimationFrame.bind(window);
window.requestAnimationFrame=fn=>{if(!qa.holdFrames)return raf(fn);const id=--qa.frameId;qa.frames.set(id,fn);return id;};
window.cancelAnimationFrame=id=>{if(id<0)qa.frames.delete(id);else cancel(id);};
qa.flushFrame=()=>{const list=[...qa.frames.values()];qa.frames.clear();for(const fn of list)fn(performance.now());};
let renderer;qa.unmount=()=>{if(renderer){flushSync(()=>renderer.unmount());renderer=null;}qa.frames.clear();qa.holdFrames=false;qa.toolbar=null;qa.boards.clear();};
qa.mountPenSettings=(reset=true)=>{
 qa.unmount();if(reset)localStorage.removeItem('betternote_user_preferences');
 renderer=createRoot(document.getElementById('root'));renderer.render(React.createElement(PenShortcutSettings));
};
qa.mount=async({whiteboard=false,vertical=false,zoom=1,count=5,mixedSizes=false,initialPage=0,penShortcuts,lastPageSettings}={})=>{
 qa.unmount();window.__bn_pen_active=false;window.__bn_drag_active=false;window.__bn_pen_last_time=0;
 localStorage.setItem('betternote_user_preferences',JSON.stringify({activeTool:'pen',scribbleToErase:false,zoom,scrollDirection:vertical?'vertical':'horizontal',penShortcuts}));
 const id='navigation-'+crypto.randomUUID(),nb=await db.saveNotebook({id,name:'Synthetic navigation',pageCount:count,templateId:'blank'});
 for(let i=0;i<count;i++)await db.savePage({id:id+'-p'+i,notebookId:id,pageIndex:i,templateId:whiteboard?'whiteboard':'blank',sizeId:whiteboard?'whiteboard':undefined,pageWidth:800,pageHeight:mixedSizes&&i%2?650:1100,strokes:[],imageElements:[],textElements:[],...(i===count-1?lastPageSettings:{})});
 qa.id=id;qa.changes=[];renderer=createRoot(document.getElementById('root'));
 function TabHost(){
  const [remembered,setRemembered]=React.useState(initialPage),[request,setRequest]=React.useState(null);
  qa.echoPage=setRemembered;qa.requestPage=index=>setRequest({notebookId:id,index});
  const changed=React.useCallback(index=>{qa.changes.push(index);setRemembered(index);},[]);
  return React.createElement(NoteEditor,{notebook:nb,initialPageIndex:remembered,pageNavigationRequest:request,onBackToLibrary(){},onNotebookUpdated(){},onPageChanged:changed});
 }
 renderer.render(React.createElement(TabHost));
};
qa.target=(where='canvas')=>document.querySelector(where==='stage'?'.bn-editor-canvas-stage':where==='whiteboard'?'.bn-whiteboard-viewport':'.bn-layer-active');
qa.touch=(type,points,changed=points,where='canvas')=>{
 const target=qa.target(where),make=p=>new Touch({identifier:p[0],target,clientX:p[1],clientY:p[2],radiusX:3,radiusY:3,force:.5});
 target.dispatchEvent(new TouchEvent(type,{bubbles:true,cancelable:true,touches:points.map(make),targetTouches:points.map(make),changedTouches:changed.map(make)}));
};
qa.pen=(type,x=100,y=100)=>{
 const c=qa.target(),r=c.getBoundingClientRect(),board=[...qa.boards.values()].at(-1);
 c.dispatchEvent(new PointerEvent(type,{bubbles:true,cancelable:true,pointerType:'pen',pointerId:81,button:0,buttons:type==='pointerup'?0:1,pressure:type==='pointerup'?0:.6,
 clientX:r.left+x*r.width/board.page.pageWidth,clientY:r.top+y*r.height/board.page.pageHeight}));
};
qa.ink=()=>{qa.pen('pointerdown',60,80);qa.pen('pointermove',160,180);qa.pen('pointerup',160,180);};
qa.wheel=(deltaY,{ctrlKey=false,deltaX=0,deltaMode=0,where='canvas',x=600,y=450}={})=>{
 const e=new WheelEvent('wheel',{bubbles:true,cancelable:true,clientX:x,clientY:y,deltaX,deltaY,ctrlKey,deltaMode});qa.target(where).dispatchEvent(e);return e.defaultPrevented;
};
qa.state=()=>{
 const stage=qa.target('stage'),content=document.querySelector('.bn-vertical-pages-stack,.bn-horizontal-page-container'),wb=qa.target('whiteboard');
 return {zoom:qa.toolbar.zoom,index:qa.changes.at(-1),left:stage.scrollLeft,top:stage.scrollTop,transform:content?.style.transform||'',frames:qa.frames.size,
 origin:wb?[Number(wb.dataset.originX),Number(wb.dataset.originY)]:null};
};
qa.strokeCount=async()=>{await flushLocalSaves();return(await db.getPage(qa.id+'-p0')).strokes.length;};
`;
const captured=new Map(['EditorToolbar','CanvasBoard','WhiteboardBoard'].map(name=>[path.join(root,'src/components/Editor',name+'.jsx'),name]));
const plugins=[{name:'actual-navigation-components',setup(build){
 require('./helpers/recovery-worker.cjs').setupRecoveryWorker(build);
 build.onResolve({filter:/^qa-original:/},args=>({path:args.path.slice(12),namespace:'qa-original'}));
 build.onLoad({filter:/.*/,namespace:'qa-original'},args=>({contents:fs.readFileSync(process.env.BETTERNOTE_QA_NAV_BASELINE&&fs.existsSync(path.join(process.env.BETTERNOTE_QA_NAV_BASELINE,path.basename(args.path)))?path.join(process.env.BETTERNOTE_QA_NAV_BASELINE,path.basename(args.path)):args.path,'utf8'),loader:'jsx',resolveDir:path.dirname(args.path)}));
 build.onResolve({filter:/notebookCover\.worker\.js\?worker&inline$/},()=>({path:'cover',namespace:'qa-cover'}));
 build.onLoad({filter:/.*/,namespace:'qa-cover'},async()=>{
  const bundle=await esbuild.build({entryPoints:[path.join(root,'src/utils/notebookCover.worker.js')],bundle:true,write:false,format:'iife',platform:'browser',logLevel:'silent'});
  return{contents:'const source='+JSON.stringify(bundle.outputFiles[0].text)+';export default function(){const url=URL.createObjectURL(new Blob([source],{type:"text/javascript"}));try{return new Worker(url);}finally{URL.revokeObjectURL(url);}}',loader:'js'};
 });
 build.onLoad({filter:/\.jsx$/},args=>{
  const name=captured.get(args.path);if(!name){if(process.env.BETTERNOTE_QA_NAV_BASELINE&&path.basename(args.path)==='NoteEditor.jsx')return{contents:fs.readFileSync(path.join(process.env.BETTERNOTE_QA_NAV_BASELINE,'NoteEditor.jsx'),'utf8'),loader:'jsx',resolveDir:path.dirname(args.path)};return;}
  const actualProps=name==='WhiteboardBoard'?'{...props,onZoomChange:value=>{qa.zoomCalls++;props.onZoomChange?.(value);}}':'props';
  const capture=name==='EditorToolbar'?'qa.toolbar=props;':"qa.boards.set(props.page.id,props);qa.boardRenders++;";
  return{contents:"import React from 'react';import {"+name+" as Actual} from "+JSON.stringify('qa-original:'+args.path)+";export const "+name+"=props=>{"+capture+"return React.createElement(Actual,"+actualProps+");};",loader:'jsx',resolveDir:path.dirname(args.path)};
 });
}}];
(async()=>{const fixture=fs.mkdtempSync(path.join(qaRoot,'betternote-navigation-')),passed=[],errors=[],metrics={};let context,application;
 try{
 const bundle=await esbuild.build({stdin:{contents:entry,resolveDir:root,loader:'jsx'},bundle:true,write:false,format:'iife',platform:'browser',define:{'process.env.NODE_ENV':'"production"'},plugins,logLevel:'silent'});
 const html=path.join(fixture,'navigation.html');fs.writeFileSync(html,'<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="'+pathToFileURL(path.join(root,'src/index.css')).href+'"><div id="root" style="height:100vh"></div>');
 let page;
 if(native){
  const main=path.join(fixture,'main.cjs');fs.writeFileSync(main,"const{app,BrowserWindow}=require('electron'),path=require('node:path'),dir=process.argv.at(-1);app.setPath('userData',path.join(dir,'profile'));app.setPath('sessionData',path.join(dir,'session'));app.whenReady().then(()=>{const w=new BrowserWindow({show:true,width:1360,height:1000,webPreferences:{offscreen:true,nodeIntegration:false,contextIsolation:true,backgroundThrottling:false}});w.loadFile(path.join(dir,'navigation.html'));});app.on('window-all-closed',()=>app.quit());");
  const env={...process.env,TEMP:qaRoot,TMP:qaRoot};delete env.ELECTRON_RUN_AS_NODE;
  application=await _electron.launch({executablePath:path.join(root,'node_modules/electron/dist/electron.exe'),args:[main,fixture],env});
  context=application.context();page=await application.firstWindow();await page.waitForLoadState();
 }else{
  context=await chromium.launchPersistentContext(path.join(fixture,'profile'),{headless:true,executablePath:process.env.BETTERNOTE_QA_BROWSER,viewport:{width:1360,height:1000},env:{...process.env,TEMP:qaRoot,TMP:qaRoot}});
  page=context.pages()[0];await page.goto(pathToFileURL(html).href);
 }
 page.on('pageerror',e=>errors.push(e.message));await context.route(/^https?:\/\//,r=>r.abort());
 await page.addScriptTag({content:bundle.outputFiles[0].text});
 const mount=async options=>{await page.evaluate(o=>qa.mount(o),options);await page.waitForFunction(()=>qa.toolbar&&qa.boards.size);await page.waitForTimeout(100);};
 const check=async(name,fn)=>{if(process.env.BETTERNOTE_QA_NAV_FILTER&&!new RegExp(process.env.BETTERNOTE_QA_NAV_FILTER,'i').test(name))return;await fn();passed.push(name);console.log('PASS '+name);};
 const state=()=>page.evaluate(()=>qa.state());
 const settle=()=>page.waitForTimeout(80);
 if(process.env.BETTERNOTE_QA_NAV_BENCH==='1'){
  await mount({whiteboard:true});
  metrics.whiteboard=await page.evaluate(()=>{qa.holdFrames=true;qa.touch('touchstart',[[1,500,450],[2,700,450]],undefined,'whiteboard');qa.zoomCalls=0;const start=performance.now();
   for(let i=1;i<=30;i++)qa.touch('touchmove',[[1,500-i,450],[2,700+i,450]],undefined,'whiteboard');
   const before=qa.zoomCalls,dispatchMs=performance.now()-start;qa.flushFrame();return{events:30,zoomCallbacksBeforeFrame:before,zoomCallbacksAfterFrame:qa.zoomCalls,dispatchMs};});
  await mount({vertical:true});
  metrics.notebook=await page.evaluate(()=>{const original=Object.getOwnPropertyDescriptor(Element.prototype,'scrollTop');let writes=0;
   Object.defineProperty(Element.prototype,'scrollTop',{...original,set(value){if(this.classList?.contains('bn-editor-canvas-stage'))writes++;original.set.call(this,value);}});
   try{qa.holdFrames=true;qa.touch('touchstart',[[1,600,700]]);const start=performance.now();
    for(let i=1;i<=30;i++)qa.touch('touchmove',[[1,600,700-i*6]]);
    const before=writes,dispatchMs=performance.now()-start;qa.flushFrame();return{events:30,scrollWritesBeforeFrame:before,scrollWritesAfterFrame:writes,dispatchMs};
   }finally{Object.defineProperty(Element.prototype,'scrollTop',original);}
  });
  await page.evaluate(()=>qa.unmount());assert.deepEqual(errors,[]);
  const report={baseline:!!process.env.BETTERNOTE_QA_NAV_BASELINE,metrics,errors,fixture,syntheticOnly:true,controlledFrame:true};
  fs.writeFileSync(path.join(fixture,'benchmark.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report));return;
 }
 for(const where of ['canvas','stage'])await check('One finger pans once through '+where+' and touchcancel stops queued motion',async()=>{
  await mount({vertical:true});const before=await state();
  await page.evaluate(where=>{qa.holdFrames=true;qa.touch('touchstart',[[1,600,650]],undefined,where);for(let i=0;i<20;i++)qa.touch('touchmove',[[1,600,650-i*8]],undefined,where);},where);
  assert.equal((await state()).frames,1);await page.evaluate(()=>qa.flushFrame());assert.ok((await state()).top>before.top+100);
  await page.evaluate(where=>{qa.touch('touchmove',[[1,600,400]],undefined,where);qa.touch('touchcancel',[],[[1,600,400]],where);qa.flushFrame();},where);
  const stopped=await state();assert.equal(stopped.frames,0);await settle();assert.equal((await state()).top,stopped.top);
  assert.equal(await page.evaluate(()=>qa.strokeCount()),0);
 });
 await check('A held palm cannot pan after pen release; a fresh touch pans immediately',async()=>{
  await mount({vertical:true});await page.evaluate(()=>{qa.pen('pointerdown');qa.touch('touchstart',[[1,600,650]]);qa.pen('pointermove',160,180);qa.pen('pointerup',160,180);qa.touch('touchmove',[[1,600,400]]);});
  assert.equal((await state()).top,0);assert.equal(await page.evaluate(()=>qa.strokeCount()),1);
  await page.evaluate(()=>{qa.touch('touchend',[],[[1,600,400]]);qa.holdFrames=true;qa.touch('touchstart',[[2,600,650]]);qa.touch('touchmove',[[2,600,500]]);qa.flushFrame();});
  assert.ok((await state()).top>=140);
  await page.evaluate(()=>qa.touch('touchcancel',[],[[2,600,500]]));
 });
 await check('Pen landing interrupts touch momentum and saves ink without later page movement',async()=>{
  await mount({vertical:true});await page.evaluate(()=>{qa.holdFrames=true;qa.touch('touchstart',[[1,600,700]]);qa.touch('touchmove',[[1,600,500]]);qa.touch('touchend',[],[[1,600,500]]);});
  assert.ok((await state()).frames>0);await page.evaluate(()=>{qa.pen('pointerdown');qa.flushFrame();});const fixed=(await state()).top;
  await page.evaluate(()=>{qa.pen('pointermove',160,180);qa.pen('pointerup',160,180);qa.flushFrame();});assert.equal((await state()).top,fixed);assert.equal(await page.evaluate(()=>qa.strokeCount()),1);
 });
 for(const vertical of [false,true])await check('Notebook '+(vertical?'vertical':'horizontal')+' zoom keeps the actual page point under the fingers after layout',async()=>{
  await mount({vertical,zoom:2});
  const anchor=await page.evaluate(()=>{
   const stage=qa.target('stage');stage.scrollLeft=130;stage.scrollTop=500;
   const c=document.querySelector('.bn-canvas-container'),r=c.getBoundingClientRect();
   qa.anchorElement=c;return{x:(600-r.left)/2,y:(450-r.top)/2};
  });
  await page.evaluate(()=>{qa.touch('touchstart',[[1,500,450],[2,700,450]]);qa.touch('touchmove',[[1,470,450],[2,730,450]]);});await settle();
  await page.evaluate(()=>qa.touch('touchend',[],[[1,470,450],[2,730,450]]));await settle();
  const actual=await page.evaluate(anchor=>{const r=qa.anchorElement.getBoundingClientRect();return{x:r.left+anchor.x*qa.toolbar.zoom,y:r.top+anchor.y*qa.toolbar.zoom};},anchor);
  assert.ok(Math.abs(actual.x-600)<1.5&&Math.abs(actual.y-450)<1.5,JSON.stringify(actual));
 });
 for(const whiteboard of [false,true]){
  const label=whiteboard?'Whiteboard':'Notebook',where=whiteboard?'whiteboard':'canvas';
  await check(label+' pinch burst updates once per frame and keeps content stationary under the midpoint',async()=>{
   await mount({whiteboard,zoom:1});const start=await state();
   const result=await page.evaluate(where=>{qa.holdFrames=true;qa.touch('touchstart',[[1,500,450],[2,700,450]],undefined,where);qa.boardRenders=0;
    for(let i=1;i<=30;i++)qa.touch('touchmove',[[1,500-i,450],[2,700+i,450]],undefined,where);
    const before={frames:qa.frames.size,renders:qa.boardRenders};qa.flushFrame();return before;},where);
   assert.equal(result.frames,1);assert.equal(result.renders,0);
   await settle();if(whiteboard)assert.ok((await state()).zoom>1.2);else assert.ok((await state()).transform.includes('scale(1.3)'));
   await page.evaluate(where=>{qa.touch('touchend',[[2,730,450]],[[1,470,450]],where);qa.flushFrame();},where);await settle();const end=await state();assert.ok(Math.abs(end.zoom-1.3)<.015);
   if(whiteboard){assert.ok(Math.abs(end.origin[0]+600/end.zoom-(start.origin[0]+600))<2);}
   await page.evaluate(where=>qa.touch('touchend',[],[[2,730,450]],where),where);assert.equal(await page.evaluate(()=>qa.strokeCount()),0);
   metrics[label+'Pinch']={pendingFrames:result.frames,rendersDuringBurst:result.renders,zoom:end.zoom};
  });
  await check(label+' cancelled two-finger contact never Undo; intentional double tap does',async()=>{
   await mount({whiteboard});await page.evaluate(()=>qa.ink());await settle();assert.equal(await page.evaluate(()=>qa.strokeCount()),1);
   await page.evaluate(where=>{qa.touch('touchstart',[[1,500,450],[2,700,450]],undefined,where);qa.touch('touchend',[],[[1,500,450],[2,700,450]],where);},where);await page.waitForTimeout(70);
   await page.evaluate(where=>{qa.touch('touchstart',[[3,500,450],[4,700,450]],undefined,where);qa.touch('touchcancel',[],[[3,500,450],[4,700,450]],where);},where);
   await settle();assert.equal(await page.evaluate(()=>qa.strokeCount()),1);
   for(let i=0;i<2;i++){await page.evaluate(([where,id])=>{qa.touch('touchstart',[[id,500,450],[id+1,700,450]],undefined,where);qa.touch('touchend',[],[[id,500,450],[id+1,700,450]],where);},[where,10+i*2]);await page.waitForTimeout(70);}
   await settle();assert.equal(await page.evaluate(()=>qa.strokeCount()),0);
  });
  await check(label+' even a small recognized pinch cancels a preceding Undo tap',async()=>{
   await mount({whiteboard});await page.evaluate(()=>qa.ink());await settle();
   await page.evaluate(where=>{qa.touch('touchstart',[[1,500,450],[2,700,450]],undefined,where);qa.touch('touchend',[],[[1,500,450],[2,700,450]],where);},where);
   await page.waitForTimeout(70);
   // Each finger moves only 5 px, but their distance changes by 10 px: a real pinch.
   await page.evaluate(where=>{qa.touch('touchstart',[[3,500,450],[4,700,450]],undefined,where);qa.touch('touchmove',[[3,495,450],[4,705,450]],undefined,where);qa.touch('touchend',[],[[3,495,450],[4,705,450]],where);},where);
   await settle();assert.equal(await page.evaluate(()=>qa.strokeCount()),1);
  });
  await check(label+' pinch and finger-count changes never turn into Undo or a new one-finger drag',async()=>{
   await mount({whiteboard});await page.evaluate(()=>qa.ink());await settle();
   await page.evaluate(where=>{qa.touch('touchstart',[[1,500,450],[2,700,450]],undefined,where);qa.touch('touchmove',[[1,470,450],[2,730,450]],undefined,where);},where);await settle();
   await page.evaluate(where=>qa.touch('touchend',[[2,730,450]],[[1,470,450]],where),where);await settle();const before=await state();
   await page.evaluate(where=>{qa.touch('touchmove',[[2,730,300]],undefined,where);qa.touch('touchend',[],[[2,730,300]],where);},where);await settle();const after=await state();
   assert.equal(after.top,before.top);assert.deepEqual(after.origin,before.origin);assert.equal(await page.evaluate(()=>qa.strokeCount()),1);
  });
  await check(label+' blur cancels pending navigation and the next gesture works',async()=>{
   await mount({whiteboard});await page.evaluate(where=>{qa.holdFrames=true;qa.touch('touchstart',[[1,500,450],[2,700,450]],undefined,where);qa.touch('touchmove',[[1,450,450],[2,750,450]],undefined,where);window.dispatchEvent(new Event('blur'));qa.flushFrame();},where);
   assert.equal((await state()).frames,0);assert.equal((await state()).transform,'');
   await page.evaluate(where=>{qa.touch('touchend',[],[[1,450,450],[2,750,450]],where);qa.holdFrames=false;qa.touch('touchstart',[[3,500,450],[4,700,450]],undefined,where);qa.touch('touchmove',[[3,470,450],[4,730,450]],undefined,where);},where);await settle();
   if(whiteboard)await page.waitForFunction(()=>qa.toolbar.zoom>1.2,undefined,{timeout:3000});
   await page.evaluate(where=>qa.touch('touchend',[],[[3,470,450],[4,730,450]],where),where);await settle();assert.ok((await state()).zoom>1.2,JSON.stringify({...await state(),hidden:await page.evaluate(()=>document.hidden)}));
  });
 }
 await check('Touchpad inertial wheel tail flips one page; a new gesture can flip again',async()=>{
  await mount({zoom:.35});await page.evaluate(()=>{for(const delta of [10,15,20,80,60,30,10])qa.wheel(delta);});await settle();assert.equal((await state()).index,1);
  await page.waitForTimeout(260);await page.evaluate(()=>qa.wheel(60));await settle();assert.equal((await state()).index,2);
 });
 await check('Zoomed-page wheel pans content instead of unexpectedly changing pages',async()=>{
  await mount({zoom:2});await page.evaluate(()=>qa.wheel(180));await settle();assert.equal((await state()).index,0);assert.ok((await state()).top>0);
 });
 await check('Ctrl-wheel is blocked while writing and works immediately after release',async()=>{
  await mount();await page.evaluate(()=>{qa.pen('pointerdown');qa.wheel(-100,{ctrlKey:true});});await settle();assert.equal((await state()).zoom,1);
  await page.evaluate(()=>{qa.pen('pointerup');qa.wheel(-100,{ctrlKey:true});});await page.waitForFunction(()=>qa.toolbar.zoom>1.1,undefined,{timeout:3000});assert.ok((await state()).zoom>1.1);
 });
 for(const whiteboard of [false,true])await check((whiteboard?'Whiteboard':'Notebook')+' wheel zoom burst queues one frame and does not rerender for every event',async()=>{
  await mount({whiteboard});
  const result=await page.evaluate(whiteboard=>{qa.holdFrames=true;qa.boardRenders=0;for(let i=0;i<30;i++)qa.wheel(-2,{ctrlKey:true,where:whiteboard?'whiteboard':'canvas'});
   const result={frames:qa.frames.size,renders:qa.boardRenders};qa.flushFrame();return result;},whiteboard);
  assert.deepEqual(result,{frames:1,renders:0});await settle();assert.ok((await state()).zoom>1.1);
 });
 await check('Third finger and cancelled pinch cannot become Undo',async()=>{
  await mount();await page.evaluate(()=>qa.ink());await settle();
  await page.evaluate(()=>{qa.touch('touchstart',[[1,500,450],[2,700,450]]);qa.touch('touchstart',[[1,500,450],[2,700,450],[3,600,500]]);qa.touch('touchend',[],[[1,500,450],[2,700,450],[3,600,500]]);});
  await settle();assert.equal(await page.evaluate(()=>qa.strokeCount()),1);assert.equal((await state()).transform,'');
 });
 await check('A queued Whiteboard wheel cannot move the view during object dragging',async()=>{
  await mount({whiteboard:true});const before=await state();
  await page.evaluate(()=>{qa.holdFrames=true;qa.wheel(200,{where:'whiteboard'});window.__bn_drag_active=true;qa.flushFrame();window.__bn_drag_active=false;});
  assert.deepEqual((await state()).origin,before.origin);assert.equal((await state()).frames,0);
 });
 await check('Explicit page selection cancels an unfinished touch gesture',async()=>{
  await mount();await page.evaluate(()=>{qa.holdFrames=true;qa.touch('touchstart',[[1,500,450],[2,700,450]]);qa.touch('touchmove',[[1,450,450],[2,750,450]]);});
  await page.locator('.bn-page-nav-btn').last().click();await page.evaluate(()=>qa.flushFrame());await settle();
  assert.equal((await state()).index,1);assert.equal((await state()).transform,'');assert.equal((await state()).frames,0);assert.equal(await page.evaluate(()=>qa.strokeCount()),0);
 });
 for(const whiteboard of [false,true])await check((whiteboard?'Whiteboard':'Notebook')+' outside touch release cannot leave wheel navigation locked',async()=>{
  await mount({whiteboard,zoom:.35});const where=whiteboard?'whiteboard':'canvas';
  await page.evaluate(where=>{
   qa.touch('touchstart',[[1,500,450],[2,700,450]],undefined,where);qa.touch('touchend',[[2,700,450]],[[1,500,450]],where);
   const target=document.body,ended=new Touch({identifier:2,target,clientX:700,clientY:450});
   target.dispatchEvent(new TouchEvent('touchend',{bubbles:true,cancelable:true,touches:[],targetTouches:[],changedTouches:[ended]}));
   qa.holdFrames=true;qa.wheel(120,{where});qa.flushFrame();
  },where);await settle();
  if(whiteboard)assert.ok((await state()).origin[1]>0);else assert.equal((await state()).index,1);
 });
 for(const whiteboard of [false,true])await check((whiteboard?'Whiteboard':'Notebook')+' blur without a touchend does not leave wheel navigation locked',async()=>{
  await mount({whiteboard,zoom:.35});const where=whiteboard?'whiteboard':'canvas';
  await page.evaluate(where=>{qa.touch('touchstart',[[1,500,450],[2,700,450]],undefined,where);window.dispatchEvent(new Event('blur'));
   qa.holdFrames=true;qa.wheel(120,{where});qa.flushFrame();},where);await settle();
  if(whiteboard)assert.ok((await state()).origin[1]>0);else assert.equal((await state()).index,1);
 });
 await check('Changing page or unmounting cancels queued gesture work without changing note content',async()=>{
  await mount({vertical:true});await page.evaluate(()=>{qa.holdFrames=true;qa.touch('touchstart',[[1,600,650]]);qa.touch('touchmove',[[1,600,400]]);qa.unmount();qa.flushFrame();});
  assert.equal(await page.evaluate(()=>qa.frames.size),0);assert.equal(await page.evaluate(()=>qa.strokeCount()),0);
 });

 for(const penOnly of [true,false])for(const tool of ['pen','highlighter'])await check('Whiteboard one-finger pan with '+tool+' and shield '+penOnly+' retains its contact canvas',async()=>{
  await mount({whiteboard:true});await page.evaluate(({tool,penOnly})=>{qa.toolbar.setActiveTool(tool);qa.toolbar.setPenOnly(penOnly);},{tool,penOnly});await settle();
  await page.evaluate(()=>{qa.contactCanvas=qa.target();qa.touch('touchstart',[[1,600,600]],undefined,'canvas');});await settle();
  assert.equal(await page.evaluate(()=>qa.contactCanvas===qa.target()),true);
  const before=await state();await page.evaluate(()=>{qa.holdFrames=true;qa.touch('touchmove',[[1,500,450]],undefined,'canvas');qa.flushFrame();});await settle();
  const after=await state();assert.ok(after.origin[0]>before.origin[0]+90);assert.ok(after.origin[1]>before.origin[1]+140);assert.equal(await page.evaluate(()=>qa.strokeCount()),0);
  await page.evaluate(()=>qa.touch('touchend',[],[[1,500,450]],'canvas'));
  const corner=await page.evaluate(()=>{const viewport=qa.target('whiteboard').getBoundingClientRect(),controls=document.querySelector('.bn-whiteboard-controls').getBoundingClientRect();return{left:controls.left-viewport.left,bottom:viewport.bottom-controls.bottom};});assert.ok(Math.abs(corner.left)<1&&Math.abs(corner.bottom)<1,JSON.stringify(corner));
 });
 for(const whiteboard of [false,true])await check((whiteboard?'Whiteboard':'Notebook')+' missed pen-up recovers on hover and the next fresh finger scrolls',async()=>{
  await mount({whiteboard,vertical:!whiteboard});await page.evaluate(()=>{qa.pen('pointerdown',80,100);qa.pen('pointermove',130,150);document.body.dispatchEvent(new PointerEvent('pointermove',{bubbles:true,pointerType:'pen',pointerId:81,buttons:0,pressure:0}));});await settle();
  assert.equal(await page.evaluate(()=>!!window.__bn_pen_active),false);
  await page.evaluate(where=>{qa.holdFrames=true;qa.touch('touchstart',[[1,600,650]],undefined,where);qa.touch('touchmove',[[1,600,500]],undefined,where);qa.flushFrame();},whiteboard?'whiteboard':'canvas');await settle();const st=await state();if(whiteboard)assert.ok(st.origin[1]>=140);else assert.ok(st.top>=140);assert.equal(await page.evaluate(()=>qa.strokeCount()),1);
 });
 await check('Pen taps activate a toolbar button once, cancelled/drifting taps do not activate, keyboard remains native',async()=>{
  await mount();const btn=page.locator('.bn-tool-btn').nth(2);const box=await btn.boundingBox();
  await btn.evaluate((el,b)=>{const fire=(type,x,buttons=1)=>el.dispatchEvent(new PointerEvent(type,{bubbles:true,cancelable:true,pointerType:'pen',pointerId:97,button:0,buttons,clientX:x,clientY:b.y+b.height/2}));fire('pointerdown',b.x+b.width/2);fire('pointerup',b.x+b.width/2,0);},box);await settle();assert.equal(await page.evaluate(()=>qa.toolbar.activeTool),'eraser');
  await page.evaluate(()=>qa.toolbar.setActiveTool('pen'));await settle();
  for(const action of ['pointercancel','drift'])await btn.evaluate((el,{b,action})=>{const fire=(type,x)=>el.dispatchEvent(new PointerEvent(type,{bubbles:true,cancelable:true,pointerType:'pen',pointerId:98,button:0,buttons:type==='pointerup'?0:1,clientX:x,clientY:b.y+b.height/2}));fire('pointerdown',b.x+b.width/2);if(action==='drift')fire('pointermove',b.x-30);else fire('pointercancel',b.x+b.width/2);fire('pointerup',b.x+b.width/2);},{b:box,action});
  await settle();assert.equal(await page.evaluate(()=>qa.toolbar.activeTool),'pen');await btn.focus();await page.keyboard.press('Enter');await settle();assert.equal(await page.evaluate(()=>qa.toolbar.activeTool),'eraser');
 });
 await check('A pen tap closes the actual Export dialog X without a compatibility mouse click',async()=>{
  await mount();await page.evaluate(()=>qa.toolbar.onOpenExport());await settle();const x=page.locator('.bn-export-dialog .bn-modal-close-btn');const box=await x.boundingBox();assert.ok(box.width>=44&&box.height>=44);
  await x.evaluate((el,b)=>{for(const type of ['pointerdown','pointerup'])el.querySelector('svg').dispatchEvent(new PointerEvent(type,{bubbles:true,cancelable:true,pointerType:'pen',pointerId:99,button:0,buttons:type==='pointerup'?0:1,clientX:b.x+b.width/2,clientY:b.y+b.height/2}));},box);await settle();assert.equal(await page.locator('.bn-export-dialog').count(),0);
 });

 await check('Vertical Whiteboard fills the actual workspace and receives fresh gestures far from right-hand writing',async()=>{
  await mount({whiteboard:true,vertical:true});
  const bounds=await page.evaluate(()=>{
   const stage=qa.target('stage').getBoundingClientRect(),viewport=qa.target('whiteboard').getBoundingClientRect(),controls=document.querySelector('.bn-whiteboard-controls').getBoundingClientRect();
   const corners=[[stage.left+8,stage.top+8],[stage.right-8,stage.top+8],[stage.left+8,stage.bottom-80],[stage.right-8,stage.bottom-8]];
   return{stage:{left:stage.left,top:stage.top,right:stage.right,bottom:stage.bottom},viewport:{left:viewport.left,top:viewport.top,right:viewport.right,bottom:viewport.bottom},controls:{left:controls.left,bottom:controls.bottom},hits:corners.map(([x,y])=>!!document.elementFromPoint(x,y)?.closest('.bn-whiteboard-viewport'))};
  });
  for(const key of ['left','top','right','bottom'])assert.ok(Math.abs(bounds.stage[key]-bounds.viewport[key])<1,JSON.stringify(bounds));
  assert.ok(Math.abs(bounds.controls.left-bounds.stage.left)<1&&Math.abs(bounds.controls.bottom-bounds.stage.bottom)<1,JSON.stringify(bounds));assert.ok(bounds.hits.every(Boolean),JSON.stringify(bounds));
  const cdp=await page.context().newCDPSession(page);await cdp.send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:5});
  const r=bounds.stage,x=r.right-160,y=r.top+160;
  for(const [type,px,py,buttons] of [['mousePressed',x,y,1],['mouseMoved',x+40,y+40,1],['mouseReleased',x+40,y+40,0]])await cdp.send('Input.dispatchMouseEvent',{type,x:px,y:py,button:buttons?'left':'left',buttons,clickCount:1,pointerType:'pen',force:buttons?.5:0});
  await settle();const before=await state(),left=r.left+30,top=r.top+100;
  const touch=async(type,points)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:points.map(([id,x,y])=>({id,x,y,radiusX:3,radiusY:3,force:.5}))});
  await touch('touchStart',[[1,left,top]]);await touch('touchMove',[[1,left+60,top+50]]);await settle();await touch('touchEnd',[]);await settle();
  assert.ok((await state()).origin[0]<before.origin[0]-40);assert.ok((await state()).origin[1]<before.origin[1]-35);
  const z=(await state()).zoom;await touch('touchStart',[[2,left+30,top],[3,left+130,top]]);await touch('touchMove',[[2,left+10,top],[3,left+150,top]]);await settle();await touch('touchEnd',[]);await settle();assert.ok((await state()).zoom>z*1.2);assert.equal(await page.evaluate(()=>qa.strokeCount()),1);
  await cdp.send('Emulation.setTouchEmulationEnabled',{enabled:false});await cdp.detach();
 });
 await check('Surface toolbar stays in one row with separate 44px targets and accessible overflow commands',async()=>{
  await mount({whiteboard:true});const cdp=await page.context().newCDPSession(page);await cdp.send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:5});
  await page.addStyleTag({content:'.bn-editor-toolbar-container *{transition:none!important}'});
  for(const width of [800,1024,1368,1920]){
   await cdp.send('Emulation.setDeviceMetricsOverride',{width,height:912,deviceScaleFactor:1,mobile:false});await settle();
   const boxes=await page.evaluate(()=>{
    const rect=selector=>{const r=document.querySelector(selector).getBoundingClientRect();return{x:r.x,y:r.y,right:r.right,bottom:r.bottom,width:r.width,height:r.height};};
    return{bar:rect('.bn-editor-toolbar-container'),left:rect('.bn-editor-toolbar-left'),right:rect('.bn-editor-toolbar-right'),center:rect('.bn-editor-toolbar-center'),buttons:[...document.querySelectorAll('.bn-editor-toolbar-container .bn-tool-btn,.bn-editor-toolbar-container .bn-btn-icon')].filter(e=>e.getClientRects().length).map(e=>{const r=e.getBoundingClientRect();return{x:r.x,y:r.y,right:r.right,bottom:r.bottom,width:r.width,height:r.height};})};
   });
   assert.ok(boxes.bar.height<=56,JSON.stringify({width,boxes}));
   const centers=[boxes.left,boxes.center,boxes.right].map(b=>(b.y+b.bottom)/2);
   assert.ok(Math.max(...centers)-Math.min(...centers)<1,JSON.stringify({width,boxes}));
   assert.ok(boxes.left.right<=boxes.center.x+.5&&boxes.center.right<=boxes.right.x+.5&&boxes.right.right<=width,JSON.stringify({width,boxes}));
   for(const b of boxes.buttons){assert.ok(b.width>=44&&b.height>=44,JSON.stringify({width,b}));assert.ok(b.x>=0&&b.right<=width,JSON.stringify({width,b}));}
   for(let i=0;i<boxes.buttons.length;i++)for(let j=i+1;j<boxes.buttons.length;j++){const a=boxes.buttons[i],b=boxes.buttons[j];assert.ok(Math.min(a.right,b.right)-Math.max(a.x,b.x)<.5||Math.min(a.bottom,b.bottom)-Math.max(a.y,b.y)<.5,'overlapping touch targets');}
   if(width===1368)await page.screenshot({path:path.join(fixture,'surface-toolbar.png')});
  }
  await cdp.send('Emulation.setDeviceMetricsOverride',{width:1024,height:912,deviceScaleFactor:1,mobile:false});await settle();
  const more=page.locator('.bn-toolbar-more > button');await more.click();
  assert.equal(await more.getAttribute('aria-expanded'),'true');
  for(const command of ['add-page','favorite','capture','paste','scroll','duplicate','zoom-in','zoom-out','zoom-reset','thumbnails','shield','rename'])assert.ok(await page.locator('[data-toolbar-command="'+command+'"]').isVisible(),command);
  const before=await state();await page.locator('[data-toolbar-command="zoom-in"]').click();await settle();assert.ok((await state()).zoom>before.zoom);assert.equal(await more.getAttribute('aria-expanded'),'false');
  const oldPenOnly=await page.evaluate(()=>qa.toolbar.penOnly);await more.click();await page.locator('[data-toolbar-command="shield"]').click();await settle();assert.equal(await page.evaluate(()=>qa.toolbar.penOnly),!oldPenOnly);
  await more.click();await page.keyboard.press('Escape');assert.equal(await more.getAttribute('aria-expanded'),'false');
  await more.click();await page.locator('.bn-tool-btn').first().click();assert.equal(await more.getAttribute('aria-expanded'),'false');
  await cdp.send('Emulation.setDeviceMetricsOverride',{width:800,height:912,deviceScaleFactor:1,mobile:false});await settle();await more.click();await page.locator('[data-toolbar-command="hand"]').click();await settle();assert.equal(await page.evaluate(()=>qa.toolbar.activeTool),'hand');
  await cdp.send('Emulation.clearDeviceMetricsOverride');await cdp.send('Emulation.setTouchEmulationEnabled',{enabled:false});await cdp.detach();
 });
 await check('Scroll regression: a delayed tab report cannot navigate the viewport backwards',async()=>{
  await mount({vertical:true});await page.waitForTimeout(400);
  await page.evaluate(()=>{const stage=qa.target('stage'),target=document.getElementById('vertical-page-3');stage.scrollTop+=target.getBoundingClientRect().top-stage.getBoundingClientRect().top;});
  await page.waitForTimeout(150);const before=await state();assert.equal(before.index,3,JSON.stringify(await page.evaluate(()=>({state:qa.state(),changes:qa.changes,stage:[qa.target('stage').clientHeight,qa.target('stage').scrollHeight],pages:[...document.querySelectorAll('.bn-vertical-page-wrapper')].map(x=>({i:x.dataset.pageIndex,top:x.getBoundingClientRect().top,height:x.getBoundingClientRect().height}))}))));
  await page.evaluate(()=>qa.echoPage(1));await page.waitForTimeout(1100);
  assert.ok(Math.abs((await state()).top-before.top)<2,'remembered page echoed back as a scroll command');
 });
 await check('Scroll regression: explicit page requests still navigate and can be repeated',async()=>{
  for(const zoom of [1,.35]){
   await mount({vertical:true,zoom});await page.evaluate(()=>qa.requestPage(3));await page.waitForTimeout(1100);assert.equal((await state()).index,3);
   await page.evaluate(()=>qa.requestPage(1));await page.waitForTimeout(1100);assert.equal((await state()).index,1);
   await page.evaluate(()=>qa.requestPage(1));await page.waitForTimeout(1100);assert.equal((await state()).index,1);
  }
 });
 await check('Scroll regression: rapid scrolling stays monotonic across mixed page sizes and zoom levels',async()=>{
  for(const zoom of [.35,1,2.35]){
   await mount({vertical:true,zoom,count:24,mixedSizes:true});
   for(const direction of [1,-1]){
    let last=(await state()).index;
    for(let i=0;i<12;i++){
     await page.evaluate(d=>{qa.target('stage').scrollTop+=d*550;},direction);await settle();
     const now=await state();assert.ok(direction*(now.index-last)>=0,'page reversed during a one-way scroll');last=now.index;
    }
   }
   const stopped=await state();await page.waitForTimeout(1100);assert.ok(Math.abs((await state()).top-stopped.top)<2,'viewport moved after settling');
   assert.ok(await page.locator('.bn-layer-active').count()<=5,'virtualization must remain bounded');
  }
 });
 await check('Scroll regression: page boundary jitter cannot alternate the selected page',async()=>{
  await mount({vertical:true});
  const boundary=await page.evaluate(()=>{
   const stage=qa.target('stage'),a=document.getElementById('vertical-page-2').getBoundingClientRect(),b=document.getElementById('vertical-page-3').getBoundingClientRect();
   return stage.scrollTop+(a.bottom+b.top)/2-stage.getBoundingClientRect().top-stage.clientHeight/2;
  });
  await page.evaluate(top=>{qa.target('stage').scrollTop=top-80;},boundary);await settle();assert.equal((await state()).index,2);
  for(const delta of [-2,2,-1,1,0,2]){await page.evaluate(top=>{qa.target('stage').scrollTop=top;},boundary+delta);await settle();assert.equal((await state()).index,2);}
  await page.evaluate(top=>{qa.target('stage').scrollTop=top+80;},boundary);await settle();assert.equal((await state()).index,3);
 });
 await check('Scroll regression: a fresh finger cancels an adjacent smooth page jump',async()=>{
  await mount({vertical:true});
  await page.locator('.bn-page-nav-btn').last().click();
  await page.evaluate(()=>qa.touch('touchstart',[[71,600,600]],undefined,'stage'));
  const held=await state();await page.waitForTimeout(1100);
  assert.ok(Math.abs((await state()).top-held.top)<2,'old smooth navigation moved under a held finger');
  await page.evaluate(()=>qa.touch('touchcancel',[],[[71,600,600]],'stage'));
 });
 await check('Scroll regression: a new gesture cancels a distant jump queued for the next frame',async()=>{
  await mount({vertical:true});
  await page.evaluate(()=>{qa.holdFrames=true;qa.flushSync(()=>qa.requestPage(4));qa.touch('touchstart',[[72,600,600]],undefined,'stage');qa.flushFrame();qa.holdFrames=false;});
  assert.ok((await state()).top<2,'cancelled deferred jump still moved the viewport');
  await page.evaluate(()=>qa.touch('touchcancel',[],[[72,600,600]],'stage'));await settle();
  assert.equal((await state()).index,0);
 });
 await check('Scroll regression: returning to a remembered page retains its viewport',async()=>{
  await mount({vertical:true,initialPage:3});await page.waitForTimeout(500);
  assert.equal((await state()).index,3);assert.ok((await state()).top>3000);
 });
 await check('Scroll regression: Surface pen hand drag captures the stage across virtualized pages',async()=>{
  await mount({vertical:true,zoom:.35,count:24});
  await page.evaluate(()=>qa.toolbar.setActiveTool('hand'));await settle();
  const cdp=await context.newCDPSession(page);
  try{
   const point=await page.evaluate(()=>{const r=qa.target('stage').getBoundingClientRect();qa.handCaptured=false;qa.target('stage').addEventListener('gotpointercapture',()=>qa.handCaptured=true,{once:true});return{x:r.left+r.width/2,y:r.top+Math.min(650,r.height-30)};});
   await cdp.send('Input.dispatchMouseEvent',{type:'mousePressed',pointerType:'pen',button:'left',buttons:1,x:point.x,y:point.y,force:.5});
   await cdp.send('Input.dispatchMouseEvent',{type:'mouseMoved',pointerType:'pen',button:'left',buttons:1,x:point.x,y:point.y-500,force:.5});await settle();
   assert.ok((await state()).top>450);assert.equal(await page.evaluate(()=>qa.handCaptured),true);
   const held=await state();
   await page.evaluate(()=>{qa.touch('touchstart',[[99,400,650]],undefined,'stage');qa.touch('touchmove',[[99,400,300]],undefined,'stage');});
   await settle();assert.equal((await state()).top,held.top,'palm must not take over a pen hand drag');
   await cdp.send('Input.dispatchMouseEvent',{type:'mouseReleased',pointerType:'pen',button:'left',buttons:0,x:point.x,y:point.y-500});
   const stopped=await state();await page.waitForTimeout(400);assert.ok(Math.abs((await state()).top-stopped.top)<2);
   await page.evaluate(()=>qa.touch('touchmove',[[99,400,100]],undefined,'stage'));await settle();assert.equal((await state()).top,stopped.top,'held palm must stay blocked after pen release');
   await page.evaluate(()=>qa.touch('touchend',[],[[99,400,100]],'stage'));
   assert.equal(await page.evaluate(()=>qa.strokeCount()),0);
  }finally{await cdp.detach();}
 });
 await check('Pen hand inertia: 91 vertical pages, palm cannot block glide; new contact stops; held release stays still at all zoom levels',async()=>{
  const cdp=await context.newCDPSession(page);
  try{
   for(const zoom of [.35,1,2.35]){
    await mount({vertical:true,count:91,zoom});
    await page.evaluate(()=>qa.toolbar.setActiveTool('hand'));await settle();
    const p=await page.evaluate(()=>{const r=qa.target('stage').getBoundingClientRect();return{x:r.left+r.width/2,y:r.top+Math.min(600,r.height-40)};});
    const pen=(type,y)=>cdp.send('Input.dispatchMouseEvent',{type,pointerType:'pen',button:'left',buttons:type==='mouseReleased'?0:1,x:p.x,y,force:type==='mouseReleased'?0:.5});
    await pen('mousePressed',p.y);
    await page.evaluate(()=>qa.touch('touchstart',[[101,400,650]],undefined,'stage'));
    for(let n=1;n<=4;n++){await page.waitForTimeout(16);await pen('mouseMoved',p.y-n*65);}
    await pen('mouseReleased',p.y-260);
    const released=await state();await page.waitForTimeout(160);
    const gliding=await state();assert.ok(gliding.top>released.top+40,JSON.stringify({zoom,released,gliding}));
    await page.evaluate(()=>qa.touch('touchmove',[[101,400,300]],undefined,'stage'));
    await page.evaluate(()=>qa.touch('touchend',[],[[101,400,300]],'stage'));
    await page.waitForTimeout(80);
    assert.ok((await state()).top>gliding.top+10,'lifting a rejected palm must not brake the pen fling');
    await pen('mousePressed',p.y-260);const held=await state();
    await page.waitForTimeout(250);assert.ok(Math.abs((await state()).top-held.top)<2,'new contact must stop inertia');
    await pen('mouseReleased',p.y-260);await page.waitForTimeout(150);
    assert.ok(Math.abs((await state()).top-held.top)<2,'stationary release must not fling');
    await pen('mousePressed',p.y);
    await page.waitForTimeout(20);await pen('mouseMoved',p.y-100);
    await page.waitForTimeout(150);await pen('mouseReleased',p.y-100);
    const paused=await state();await page.waitForTimeout(200);
    assert.ok(Math.abs((await state()).top-paused.top)<2,'pause before release must suppress inertia');
    await page.evaluate(()=>qa.requestPage(40));await page.waitForTimeout(500);
    const middle=await state();
    await page.evaluate(()=>{qa.changes=[];});
    for(let swipe=0;swipe<4;swipe++){
     await pen('mousePressed',p.y);
     for(let n=1;n<=5;n++){await page.waitForTimeout(16);await pen('mouseMoved',p.y-n*90);}
     await pen('mouseReleased',p.y-450);await page.waitForTimeout(180);
    }
    await pen('mousePressed',p.y);
    const stopped=await state();await page.waitForTimeout(200);
    assert.ok(stopped.top>middle.top+1800,'repeated pen flings must travel through a long notebook');
    assert.ok(stopped.index>40,'active page must advance in the middle of the 91-page notebook');
    const changes=await page.evaluate(()=>qa.changes);
    assert.ok(changes.every((value,i)=>i===0||value>=changes[i-1]),'pages must not oscillate during forward pen scrolling');
    assert.ok(Math.abs((await state()).top-stopped.top)<2);
    await pen('mouseReleased',p.y);
    assert.equal(await page.evaluate(()=>qa.strokeCount()),0);
   }
  }finally{await cdp.detach();}
 });
 await check('Scroll regression: fast finger swipes stop at the new contact without page oscillation',async()=>{
  await mount({vertical:true,count:24});
  for(let i=0;i<6;i++){
   await page.evaluate(()=>qa.touch('touchstart',[[91,600,750]],undefined,'stage'));
   await page.evaluate(()=>qa.touch('touchmove',[[91,600,200]],undefined,'stage'));await page.waitForTimeout(16);
   await page.evaluate(()=>qa.touch('touchend',[],[[91,600,200]],'stage'));await page.waitForTimeout(25);
  }
  await page.evaluate(()=>qa.touch('touchstart',[[92,600,600]],undefined,'stage'));
  await page.waitForFunction(()=>qa.state().index>=2);
  const stopped=await state();assert.ok(stopped.index>=2,JSON.stringify({stopped,changes:await page.evaluate(()=>qa.changes)}));
  await page.waitForTimeout(1100);assert.ok(Math.abs((await state()).top-stopped.top)<2);assert.equal((await state()).index,stopped.index);
  await page.evaluate(()=>qa.touch('touchcancel',[],[[92,600,600]],'stage'));
 });
 const typeOnLastPage=async text=>{
  await page.evaluate(()=>qa.toolbar.setActiveTool('text'));
  await page.waitForFunction(()=>[...qa.boards.values()].at(-1)?.activeTool==='text');
  const sheet=page.locator('.bn-vertical-page-wrapper').last();
  const target=await sheet.count()?sheet:page.locator('.bn-horizontal-page-container, .bn-whiteboard-page');
  const canvas=target.locator('.bn-layer-active');
  await canvas.scrollIntoViewIfNeeded();
  await canvas.dispatchEvent('pointerdown',await canvas.evaluate(el=>{
   const r=el.getBoundingClientRect(),stage=el.closest('.bn-editor-canvas-stage').getBoundingClientRect();
   return {pointerType:'pen',pointerId:81,button:0,buttons:1,pressure:.6,
    clientX:Math.max(r.left,stage.left)+32,clientY:Math.max(r.top,stage.top)+32};
  }));
  await target.locator('.bn-text-input').fill(text);
 };
 await check('Rich text applies six styles to selected Thai and English text and keeps caret styles for new input',async()=>{
  await mount({count:2,initialPage:1,zoom:.65});
  await typeOnLastPage('Start คำไทย End');
  const input=page.locator('.bn-text-input');
  await input.evaluate(el=>{
   const node=el.firstElementChild.firstChild;
   getSelection().setBaseAndExtent(node,6,node,11);
   document.dispatchEvent(new Event('selectionchange'));
  });
  const selection=await page.evaluate(()=>getSelection().toString());
  assert.equal(selection,'คำไทย');
  const toolbar=page.getByRole('toolbar',{name:'Text formatting'});
  const button=name=>toolbar.getByRole('button',{name,exact:true});
  for(const name of ['Bold','Italic','Underline'])await button(name).click();
  await button('Text color').click();await button('#dc2626').click();
  await button('Font').click();await button('Tahoma').click();
  await button('Font size').click();
  await toolbar.getByRole('spinbutton',{name:'Font size'}).fill('32');
  await button('Apply').click();
  const read=()=>page.evaluate(async()=>{await qa.flushLocalSaves();return (await qa.db.getPage(qa.id+'-p1')).textElements[0];});
  const selected=await read();
  assert.equal(selected.text,'Start คำไทย End');
  assert.deepEqual(selected.runs.find(run=>run.style.bold),{text:selection,style:{bold:true,italic:true,underline:true,color:'#dc2626',fontFamily:'Tahoma',fontSize:32}});
  assert.equal(selected.runs[0].text,'Start ');
  await page.keyboard.press('Control+z');
  assert.equal((await read()).runs.find(run=>run.style.bold).style.fontSize,undefined);
  await page.keyboard.press('Control+y');
  assert.deepEqual(await read(),selected);
  await input.evaluate(el=>{getSelection().collapse(el.lastElementChild,el.lastElementChild.childNodes.length);document.dispatchEvent(new Event('selectionchange'));});
  await page.keyboard.press('Enter');
  await button('Italic').click();
  await page.keyboard.insertText('Next line');
  assert.match(await input.innerText(),/Next line/);
  await input.evaluate(el=>el.dispatchEvent(new ClipboardEvent('paste',{bubbles:true,cancelable:true,clipboardData:new DataTransfer()})));
  const final=await read();
  assert.equal(final.text,'Start คำไทย End\nNext line');
  assert.equal(final.runs.at(-1).style.italic,true);
  assert.deepEqual(final.runs.find(run=>run.style.bold),selected.runs.find(run=>run.style.bold));
  await input.evaluate(el=>{
   const clipboardData=new DataTransfer();
   clipboardData.setData('text/html','<strong>Plain</strong><img src="https://example.invalid/image">');
   clipboardData.setData('text/plain','Plain\nPaste');
   el.dispatchEvent(new ClipboardEvent('paste',{bubbles:true,cancelable:true,clipboardData}));
  });
  assert.match((await read()).text,/Next linePlain\nPaste$/);
  await page.keyboard.press('Control+z');
  assert.deepEqual(await read(),final);
  await page.keyboard.press('Escape');
  assert.equal(await toolbar.count(),0);
  await page.locator('.bn-text-open').click();
  await toolbar.waitFor();
  assert.match(await input.innerText(),/Next line/);
  const result=await page.evaluate(async()=>{
   const source=await qa.db.getPage(qa.id+'-p1');
   const portable=qa.decodeBnote(new Uint8Array(await (await qa.exportPortableNotebookBlob(qa.id)).arrayBuffer()));
   const {svg}=await qa.renderExportPageSvg(source);
   const [png,jpeg,preview,backup]=await Promise.all([
    qa.renderExportPageImage(source,'blank',()=>({pdfW:200}),{format:'png',dpi:150}),
    qa.renderExportPageImage(source,'blank',()=>({pdfW:200}),{format:'jpeg',dpi:150}),
    qa.renderNotebookThumbnail(source),qa.renderBackupPageImage(source,'blank',qa.backupPageDimensions)
   ]);
   return {text:portable.pages[1].textElements[0],svg,images:[png.blob.size,jpeg.blob.size,preview.bytes.byteLength,backup.blob.size]};
  });
  assert.deepEqual(result.text,final);
  assert.match(result.svg,/font-size="32" font-weight="700" font-style="italic" text-decoration="underline" fill="#dc2626"[^>]*>คำไทย/);
  assert.ok(result.images.every(bytes=>bytes>500));
 });
 await check('Rich text color wheel stages mixed colors and applies once to the selected Thai and English text',async()=>{
  await mount({count:2,initialPage:1,zoom:.65});
  await typeOnLastPage('Left คำไทย Right');
  const input=page.locator('.bn-text-input');
  const toolbar=page.getByRole('toolbar',{name:'Text formatting'});
  const menu=toolbar.getByRole('button',{name:'Text color',exact:true});
  const wheel=toolbar.getByLabel('Choose a color from the color wheel');
  const hex=toolbar.getByRole('textbox',{name:'Hex color'});
  const apply=toolbar.getByRole('button',{name:'Apply',exact:true});
  const select=async(from,to)=>input.evaluate((el,[from,to])=>{
   const walker=document.createTreeWalker(el,NodeFilter.SHOW_TEXT);
   let offset=0,start,end;
   for(let node=walker.nextNode();node;node=walker.nextNode()){
    const limit=offset+node.length;
    if(!start && from<=limit)start=[node,from-offset];
    if(to<=limit){end=[node,to-offset];break;}
    offset=limit;
   }
   getSelection().setBaseAndExtent(...start,...end);
   document.dispatchEvent(new Event('selectionchange'));
  },[from,to]);
  const read=()=>page.evaluate(async()=>{await qa.flushLocalSaves();return (await qa.db.getPage(qa.id+'-p1')).textElements[0];});
  await select(5,10);
  await menu.click();
  await toolbar.getByRole('button',{name:'#dc2626',exact:true}).click();
  const mixed=await read();
  const before=await state();
  await select(0,10);
  await menu.click();
  assert.equal(await hex.inputValue(),'');
  assert.match(await wheel.inputValue(),/^#[0-9a-f]{6}$/);
  await wheel.fill('#2041d0');
  assert.equal(await hex.inputValue(),'#2041d0');
  await wheel.fill('#167f93');
  assert.equal(await hex.inputValue(),'#167f93');
  assert.deepEqual(await read(),mixed);
  await wheel.press('Escape');
  await wheel.waitFor({state:'detached'});
  assert.deepEqual(await read(),mixed);
  await menu.click();
  assert.equal(await hex.inputValue(),'');
  await wheel.fill('#167f93');
  await apply.click();
  const saved=await read();
  assert.deepEqual(saved.runs,[{text:'Left คำไทย',style:{color:'#167f93'}},{text:' Right',style:{}}]);
  await page.keyboard.press('Control+z');
  assert.deepEqual(await read(),mixed);
  await page.keyboard.press('Control+y');
  assert.deepEqual(await read(),saved);
  assert.deepEqual([(await state()).left,(await state()).top],[before.left,before.top]);
  assert.equal(await page.evaluate(async()=>(await qa.db.getPage(qa.id+'-p0')).textElements.length),0);
  assert.match(await page.evaluate(async()=> (await qa.renderExportPageSvg(await qa.db.getPage(qa.id+'-p1'))).svg),/fill="#167f93"[^>]*>Left คำไทย/);
  await page.keyboard.press('Escape');
  await page.locator('.bn-text-open').click();
  assert.deepEqual(await read(),saved);
 });
 await check('Rich text color wheel works at an empty caret, validates hex and discards drafts on outside tap',async()=>{
  await mount({count:1,zoom:.65});
  await typeOnLastPage('');
  const input=page.locator('.bn-text-input');
  const toolbar=page.getByRole('toolbar',{name:'Text formatting'});
  const menu=toolbar.getByRole('button',{name:'Text color',exact:true});
  const wheel=toolbar.getByLabel('Choose a color from the color wheel');
  const hex=toolbar.getByRole('textbox',{name:'Hex color'});
  await menu.click();
  await hex.fill('#NOTHEX');
  await hex.press('Enter');
  assert.equal(await hex.evaluate(el=>el.validity.patternMismatch),true);
  await hex.fill('#31A7BD');
  assert.equal(await wheel.inputValue(),'#31a7bd');
  await wheel.fill('#2384a9');
  await hex.press('Enter');
  await input.press('A');
  const read=()=>page.evaluate(async()=>{await qa.flushLocalSaves();return (await qa.db.getPage(qa.id+'-p0')).textElements[0];});
  assert.deepEqual((await read()).runs,[{text:'A',style:{color:'#2384a9'}}]);
  await menu.click();
  assert.equal(await wheel.inputValue(),'#2384a9');
  await wheel.fill('#abcdef');
  await page.evaluate(()=>qa.target('stage').dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,pointerType:'mouse'})));
  await toolbar.waitFor({state:'detached'});
  assert.deepEqual((await read()).runs,[{text:'A',style:{color:'#2384a9'}}]);
 });
 const pdfPageImage='data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=';
 for(const [pointerType, options] of [['mouse',{}], ['pen',{whiteboard:true}], ['touch',{lastPageSettings:{pdfPageImage}}]]) {
  await check(`Rich text ${pointerType} selection preserves the page position and toolbar selection`,async()=>{
   await mount({...options,count:1,zoom:1.2});
   await typeOnLastPage('Format only this text');
   const input=page.locator('.bn-text-input'), toolbar=page.getByRole('toolbar',{name:'Text formatting'});
   const points=await input.evaluate(el=>{
    const node=el.firstElementChild.firstChild;
    const range=document.createRange();range.setStart(node,7);range.setEnd(node,11);
    const r=range.getBoundingClientRect();return {x:r.left+1,y:r.top+r.height/2,right:r.right-1};
   });
   const before=await state();
   const cdp=await context.newCDPSession(page);
   try {
    const {x,y,right}=points;
    if(pointerType==='touch'){
     for(const [type,tx] of [['touchStart',x],['touchMove',right],['touchEnd',null]])
      await cdp.send('Input.dispatchTouchEvent',{type,touchPoints:tx===null?[]:[{x:tx,y,radiusX:3,radiusY:3,force:.5}]});
    }else if(pointerType==='pen'){
     for(const [type,px,buttons] of [['mousePressed',x,1],['mouseMoved',right,1],['mouseReleased',right,0]])
      await cdp.send('Input.dispatchMouseEvent',{type,pointerType:'pen',button:'left',buttons,x:px,y,clickCount:1,force:buttons?.5:0});
    }else{
     await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(right,y,{steps:5});await page.mouse.up();
    }
    await page.waitForFunction(()=>getSelection().toString()==='only',null,{timeout:4000});
    const button=toolbar.getByRole('button',{name:'Bold',exact:true});
    if(pointerType==='pen'){
     const r=await button.boundingBox(), px=r.x+r.width/2, py=r.y+r.height/2;
     for(const [type,buttons] of [['mousePressed',1],['mouseReleased',0]])
      await cdp.send('Input.dispatchMouseEvent',{type,pointerType:'pen',button:'left',buttons,x:px,y:py,clickCount:1,force:buttons?.5:0});
    }else await button.click();
    const saved=await page.evaluate(async()=>{await qa.flushLocalSaves();return (await qa.db.getPage(qa.id+'-p0')).textElements[0];});
    assert.equal(saved.runs.find(run=>run.style.bold).text,'only');
    assert.equal(saved.fontSize,20);
    await toolbar.getByRole('button',{name:'Text color',exact:true}).click();
    const wheel=toolbar.getByLabel('Choose a color from the color wheel');
    await wheel.evaluate((el,pointerType)=>{
     window.qa.wheelClicks=0;
     el.addEventListener('click',event=>{event.preventDefault();window.qa.wheelClicks++;});
     if(pointerType==='pen'){
      const r=el.getBoundingClientRect();
      for(const type of ['pointerdown','pointercancel','pointerup'])el.dispatchEvent(new PointerEvent(type,{
       bubbles:true,cancelable:true,pointerType:'pen',pointerId:42,button:0,clientX:r.x+r.width/2,clientY:r.y+r.height/2
      }));
     }
    },pointerType);
    assert.equal(await page.evaluate(()=>qa.wheelClicks),0);
    const r=await wheel.boundingBox(),wheelX=r.x+r.width/2,wheelY=r.y+r.height/2;
    if(pointerType==='pen'){
     for(const [type,buttons] of [['mousePressed',1],['mouseReleased',0]])
      await cdp.send('Input.dispatchMouseEvent',{type,pointerType:'pen',button:'left',buttons,x:wheelX,y:wheelY,clickCount:1,force:buttons?.5:0});
    }else if(pointerType==='touch'){
     await cdp.send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:1});
     await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:wheelX,y:wheelY}]});
     await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    }else await wheel.click();
    await page.waitForFunction(()=>qa.wheelClicks>0,null,{timeout:4000});
    assert.equal(await page.evaluate(()=>qa.wheelClicks),1);
    await wheel.fill('#4182ab');
    await toolbar.getByRole('button',{name:'Apply',exact:true}).click();
    const colored=await page.evaluate(async()=>{await qa.flushLocalSaves();return (await qa.db.getPage(qa.id+'-p0')).textElements[0];});
    assert.deepEqual(colored.runs.find(run=>run.style.bold),{text:'only',style:{bold:true,color:'#4182ab'}});
    const after=await state();assert.deepEqual([after.left,after.top,after.origin],[before.left,before.top,before.origin]);
    await page.evaluate(()=>qa.target('stage').dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,pointerType:'mouse'})));
    assert.equal(await toolbar.count(),0);
   } finally { await cdp.detach(); }
  });
 }
 await check('Rich text toolbar stays on-screen at the lower right while zoomed',async()=>{
  await mount({count:1,zoom:1.25});
  await page.evaluate(()=>qa.toolbar.setActiveTool('text'));
  const canvas=page.locator('.bn-layer-active');
  await canvas.dispatchEvent('pointerdown',await canvas.evaluate(el=>{
   const sheet=el.getBoundingClientRect(),stage=qa.target('stage').getBoundingClientRect();
   return {pointerType:'pen',pointerId:81,button:0,buttons:1,pressure:.6,
    clientX:Math.min(innerWidth-20,sheet.right-20),clientY:Math.min(stage.bottom-30,sheet.bottom-30)};
  }));
  const toolbar=page.getByRole('toolbar',{name:'Text formatting'});
  await toolbar.waitFor();
  await page.waitForFunction(()=>document.querySelector('.bn-text-toolbar')?.dataset.placement==='top');
  await toolbar.getByRole('button',{name:'Text color',exact:true}).click();
  await toolbar.getByLabel('Choose a color from the color wheel').waitFor();
  await page.waitForFunction(()=>{
   const r=document.querySelector('.bn-text-toolbar').getBoundingClientRect();
   return r.left>=7 && r.top>=7 && r.right<=innerWidth-7 && r.bottom<=innerHeight-7;
  });
 });
 await check('Toolbar Add Page leaves typed text on its original page',async()=>{
  await mount({count:2,initialPage:1});
  await typeOnLastPage('Typed before Add Page');
  await page.locator('.bn-toolbar-more > button').click();
  await page.locator('[data-toolbar-command="add-page"]').click();
  await page.locator('.bn-modal-footer .bn-btn-primary').click();
  await page.waitForFunction(()=>qa.state().index===2);
  const stored=await page.evaluate(()=>qa.db.getPagesByNotebookId(qa.id));
  assert.equal(stored.length,3);
  assert.equal(stored[1].textElements[0].text,'Typed before Add Page');
  assert.deepEqual(stored[2].textElements,[]);
  assert.equal(await page.locator('.bn-text-box').count(),0);
 });
 for(const vertical of [false,true]) for(const viaPull of [false,true]) {
  await check(`Typing after adding a page stays on that page in ${vertical?'vertical':'horizontal'} mode via ${viaPull?'end pull':'Add Page'}`,async()=>{
   await mount({vertical,count:2,initialPage:1,zoom:.65});
   await page.waitForFunction(()=>qa.state().index===1);
   if(viaPull){
    await page.evaluate(vertical=>{
     const stage=qa.target('stage');
     if(vertical)stage.scrollTop=stage.scrollHeight;
     else stage.scrollLeft=stage.scrollWidth;
    },vertical);
    await settle();
    await page.evaluate(vertical=>{
     const start=[[61,650,630]],finish=[[61,vertical?650:540,vertical?520:630]];
     qa.touch('touchstart',start,start,'stage');
     qa.touch('touchmove',finish,finish,'stage');
     qa.touch('touchend',[],finish,'stage');
    },vertical);
   }else{
    await page.locator('.bn-toolbar-more > button').click();
    await page.locator('[data-toolbar-command="add-page"]').click();
    await page.locator('.bn-modal-footer .bn-btn-primary').click();
   }
   await page.waitForFunction(()=>qa.state().index===2);
   if(vertical) await page.waitForFunction(()=>{
    const stage=qa.target('stage').getBoundingClientRect(),last=document.querySelector('#vertical-page-2 .bn-layer-active')?.getBoundingClientRect();
    return last && last.top<stage.top+stage.height/2;
   });
   await typeOnLastPage('Typed only after adding page 3');
   await page.evaluate(()=>qa.flushLocalSaves());
   const stored=await page.evaluate(async()=>{
    const pages=await qa.db.getPagesByNotebookId(qa.id);
    return pages.map(p=>p.textElements.map(item=>item.text));
   });
   assert.deepEqual(stored,[[],[],['Typed only after adding page 3']]);
   await page.evaluate(()=>qa.requestPage(1));
   await page.waitForFunction(()=>qa.state().index===1);
   const oldPage=page.locator(vertical?'[data-page-index="1"]':'.bn-horizontal-page-container');
   await oldPage.locator('.bn-layer-active').waitFor();
   assert.equal(await oldPage.locator('.bn-text-box').count(),0);
  });
 }
 await check('End pull adds a blank page with the same paper settings and Undo/Redo works',async()=>{
  const paper={templateId:'dotted',sizeId:'A3',orientation:'landscape',pageWidth:1100,pageHeight:800,paperColor:'#fdf6e3',paperPattern:'dotted'};
  await mount({vertical:true,count:2,initialPage:1,lastPageSettings:{...paper,isFavorite:true}});
  const end=()=>page.evaluate(()=>{const stage=qa.target('stage');stage.scrollTop=stage.scrollHeight;});
  await typeOnLastPage('Typed before pulling');
  await page.evaluate(async()=>{
   const board=qa.boards.get(qa.id+'-p1');
   await board.onStrokesChange([{id:'last-ink',tool:'pen',color:'#2563eb',width:2,points:[{x:20,y:20},{x:90,y:100}]}]);
   await board.onImageElementsChange([{id:'last-image',src:'data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=',x:10,y:10,width:16,height:16}]);
   await qa.flushLocalSaves();
  });
  const original=await page.evaluate(()=>qa.db.getPage(qa.id+'-p1'));
  assert.equal(original.textElements[0].text,'Typed before pulling');
  assert.equal(original.strokes.length,1);
  assert.equal(original.imageElements.length,1);
  await end();await settle();
  const pull=(type,y)=>page.evaluate(([type,y])=>qa.touch(type,type==='touchend'?[]:[[61,600,y]],[[61,600,y]],'stage'),[type,y]);
  await pull('touchstart',630);await pull('touchmove',530);
  await page.locator('.bn-end-pull-hint').getByText('Release to add a blank page').waitFor();
  await pull('touchmove',620);await pull('touchend',620);await settle();
  assert.equal(await page.evaluate(async()=>(await qa.db.getPagesByNotebookId(qa.id)).length),2);
  await page.evaluate(()=>{
   const stage=qa.target('stage');stage.scrollTop=stage.scrollHeight;
   qa.touch('touchstart',[[61,600,630]],[[61,600,630]],'stage');
  });
  await pull('touchmove',520);await pull('touchend',520);
  await page.waitForFunction(()=>qa.state().index===2&&qa.toolbar.canUndo);
  const stored=await page.evaluate(()=>qa.db.getPagesByNotebookId(qa.id));
  assert.equal(stored.length,3);assert.notEqual(stored[2].id,stored[1].id);
  assert.deepEqual(stored[1],original);
  for(const [key,value] of Object.entries(paper))assert.equal(stored[2][key],value,key);
  assert.deepEqual([stored[2].strokes,stored[2].textElements,stored[2].imageElements],[[],[],[]]);
  assert.equal(Boolean(stored[2].isFavorite),false);
  await page.evaluate(()=>qa.toolbar.onUndo());await settle();
  assert.equal(await page.evaluate(async()=>(await qa.db.getPagesByNotebookId(qa.id)).length),2);
  await page.evaluate(()=>qa.toolbar.onRedo());await settle();
  const redone=await page.evaluate(()=>qa.db.getPagesByNotebookId(qa.id));
  assert.equal(redone.length,3);
  assert.equal(redone[2].id,stored[2].id);
  assert.deepEqual([redone[2].strokes,redone[2].textElements,redone[2].imageElements],[[],[],[]]);
 });
 await check('Pen hand mode adds a page only after releasing an intentional end pull',async()=>{
  await mount({vertical:true,count:2,initialPage:1});
  await page.locator('.bn-tool-btn').filter({has:page.locator('svg.lucide-hand')}).click();
  const point=await page.evaluate(()=>{
   const stage=qa.target('stage');stage.scrollTop=stage.scrollHeight;
   const r=stage.getBoundingClientRect();
   return {x:Math.round(r.left+r.width/2),y:Math.round(r.top+r.height/2)};
  });
  await settle();
  const cdp=await context.newCDPSession(page);
  const pen=(type,dy)=>cdp.send('Input.dispatchMouseEvent',{type,pointerType:'pen',button:'left',
   buttons:type==='mouseReleased'?0:1,x:point.x,y:point.y+dy,force:type==='mouseReleased'?0:.5});
  try {
   await pen('mousePressed',0);await pen('mouseMoved',-100);
   await page.locator('.bn-end-pull-hint').waitFor();
   assert.equal(await page.evaluate(async()=>(await qa.db.getPagesByNotebookId(qa.id)).length),2);
   await pen('mouseReleased',-100);
   await page.waitForFunction(()=>qa.state().index===2);
   assert.equal(await page.evaluate(async()=>(await qa.db.getPagesByNotebookId(qa.id)).length),3);
  } finally { await cdp.detach(); }
 });
 await check('Pen barrel clicks switch tools once and ignore mouse and eraser signals',async()=>{
  await mount({penShortcuts:{primary:'eraser',secondary:'pen',secondarySignal:8}});
  const fire=(buttons,button,pointerType='pen',pressure=0)=>page.evaluate(args=>qa.target().dispatchEvent(
   new PointerEvent('pointermove',{bubbles:true,cancelable:true,pointerId:101,isPrimary:true,...args})),{buttons,button,pointerType,pressure});
  await fire(2,2,'mouse');await fire(32,5);await settle();
  assert.equal(await page.evaluate(()=>qa.toolbar.activeTool),'pen');
  await fire(2,2);await fire(2,-1);await fire(0,2);await settle();
  assert.equal(await page.evaluate(()=>qa.toolbar.activeTool),'eraser');
  await fire(8,3);await fire(0,3);await settle();
  assert.equal(await page.evaluate(()=>qa.toolbar.activeTool),'pen');
  assert.equal(await page.evaluate(()=>qa.strokeCount()),0);
 });
 await check('Pen shortcut settings detect a distinct second signal and persist both actions',async()=>{
  await page.evaluate(()=>qa.mountPenSettings());
  const controls=page.locator('.bn-pen-shortcut-choice select');
  const target=page.locator('.bn-pen-shortcut-test');
  const signal=buttons=>target.dispatchEvent('pointermove',{pointerType:'pen',pointerId:303,isPrimary:true,
   button:buttons===2?2:buttons===8?3:-1,buttons,pressure:0});
  assert.equal(await controls.count(),0);
  await signal(2);await signal(0);
  await controls.first().selectOption('eraser');
  await signal(8);await signal(0);
  await controls.nth(2).selectOption('pen');
  const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('betternote_user_preferences')).penShortcuts);
  assert.equal(saved.primary,'eraser');assert.equal(saved.secondary,'pen');assert.equal(saved.secondarySignal,8);
  assert.equal(saved.primaryReleased,true);assert.equal(saved.secondaryReleased,true);
 });
 await check('Pen shortcut settings switch diagrams and remember the selected model without resetting commands',async()=>{
  await page.evaluate(()=>qa.mountPenSettings());
  const model=page.getByLabel('Pen model',{exact:true});
  const diagram=page.locator('.bn-pen-shortcut-diagram');
  const actions=page.locator('.bn-pen-shortcut-choice select');
  assert.equal(await model.inputValue(),'unspecified');
  assert.equal(await diagram.getAttribute('data-pen-shape'),'generic');
  await page.locator('.bn-pen-shortcut-test').evaluate(el=>el.dispatchEvent(new PointerEvent('contextmenu',
   {bubbles:true,cancelable:true,pointerType:'pen',button:2})));
  await actions.first().selectOption('eraser');
  await model.selectOption('slim-2');
  assert.equal(await diagram.getAttribute('data-pen-shape'),'slim-2');
  assert.equal(await diagram.locator('.bn-pen-shortcut-callout').count(),2);
  await model.selectOption('two-side');
  assert.equal(await diagram.locator('.bn-pen-shortcut-callout').count(),2);
  assert.equal(await actions.count(),1);
  await model.selectOption('classroom-2');
  assert.equal(await diagram.getAttribute('data-pen-shape'),'classroom-2');
  assert.equal(await diagram.locator('.bn-pen-shortcut-callout-tail').count(),0);
  assert.equal(await actions.first().inputValue(),'eraser');
  await page.evaluate(()=>qa.mountPenSettings(false));
  assert.equal(await model.inputValue(),'classroom-2');
  await model.selectOption('unspecified');
  assert.equal(await diagram.getAttribute('data-pen-shape'),'generic');
  assert.equal(await actions.count(),1);
  assert.equal(await actions.first().inputValue(),'eraser');
 });
 await check('Pen setup help opens by the model selector, explains every trigger, and closes with Escape',async()=>{
  await page.evaluate(()=>qa.mountPenSettings());
  const help=page.getByRole('button',{name:'How to Set Up'});
  await help.click();
  const dialog=page.getByRole('dialog',{name:'How to Set Up'});
  await dialog.waitFor();
  assert.equal(await dialog.locator('.bn-pen-help-diagram').count(),2);
  assert.equal(await dialog.locator('dt').count(),6);
  assert.match(await dialog.innerText(),/hold the side button and tap the screen once/);
  const bounds=await dialog.evaluate(el=>{
   const r=el.getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2,w:innerWidth,h:innerHeight};
  });
  assert.ok(Math.abs(bounds.x-bounds.w/2)<2&&Math.abs(bounds.y-bounds.h/2)<2,JSON.stringify(bounds));
  await page.keyboard.press('Escape');
  assert.equal(await dialog.count(),0);
  assert.equal(await help.evaluate(el=>el===document.activeElement),true);
 });
 for(const vertical of [false,true])await check('Hand Pan mouse drag moves the final page and adds a blank page in '+(vertical?'vertical':'horizontal')+' mode',async()=>{
  await mount({vertical,count:2,initialPage:1,zoom:.65});
  await page.locator('.bn-tool-btn').filter({has:page.locator('svg.lucide-hand')}).click();
  const stage=page.locator('.bn-editor-canvas-stage');
  await stage.evaluate(el=>{el.scrollTop=el.scrollHeight;el.scrollLeft=el.scrollWidth;});
  await settle();
  const r=await stage.boundingBox(),x=Math.round(r.x+r.width/2),y=Math.round(r.y+r.height/2);
  const sheet=page.locator(vertical?'.bn-vertical-pages-stack':'.bn-horizontal-page-container');
  const count=()=>page.evaluate(async()=>(await qa.db.getPagesByNotebookId(qa.id)).length);
  const pull=distance=>page.mouse.move(x-(vertical?0:distance),y-(vertical?distance:0),{steps:5});
  await page.mouse.move(x,y);await page.mouse.down();await pull(110);
  await page.locator('.bn-end-pull-hint').waitFor();
  assert.match(await sheet.evaluate(el=>el.style.translate),/-/);
  assert.equal(await count(),2);
  await pull(10);await page.mouse.up();
  assert.equal(await sheet.evaluate(el=>el.style.translate),'');
  assert.equal(await count(),2);
  await page.mouse.move(x,y);await page.mouse.down();await pull(110);
  await page.locator('.bn-end-pull-hint').waitFor();
  await page.mouse.up();
  await page.waitForFunction(()=>qa.state().index===2);
  assert.equal(await count(),3);
  assert.equal(await sheet.evaluate(el=>el.style.translate),'');
 });
 await check('End pull in horizontal mode previews the final sheet and leaves PDF content on the original page',async()=>{
  const pull=(type,x,y=600)=>page.evaluate(([type,x,y])=>qa.touch(type,type==='touchend'?[]:[[61,x,y]],[[61,x,y]],'stage'),[type,x,y]);
  const edge=()=>page.evaluate(()=>{const stage=qa.target('stage');stage.scrollLeft=stage.scrollWidth;});
  const count=()=>page.evaluate(async()=>(await qa.db.getPagesByNotebookId(qa.id)).length);
  const sheet=page.locator('.bn-horizontal-page-container');
  await mount({count:2,zoom:.65});
  await edge();await pull('touchstart',650);await pull('touchmove',540);await pull('touchend',540);
  assert.equal(await count(),2);
  const pdfPageImage='data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=';
  await mount({count:2,initialPage:1,zoom:.65,lastPageSettings:{pageSize:'A5',pageOrientation:'landscape',pageWidth:1100,pageHeight:800,pdfPageImage,thumbnailUrl:pdfPageImage,pdfOriginalId:'qa-pdf',pdfPageNumber:1}});
  await edge();await pull('touchstart',650);await pull('touchmove',650,480);await pull('touchend',650,480);
  assert.equal(await count(),2);
  await edge();await pull('touchstart',650);await pull('touchmove',550);
  await page.waitForFunction(()=>document.querySelector('.bn-horizontal-page-container')?.style.translate.startsWith('-65px'));
  assert.equal(await count(),2);
  await pull('touchmove',640);await pull('touchend',640);
  assert.equal(await sheet.evaluate(el=>el.style.translate),'');
  assert.equal(await count(),2);
  await edge();await pull('touchstart',650);await pull('touchmove',550);await pull('touchend',550);
  await page.waitForFunction(()=>qa.state().index===2);
  assert.equal(await count(),3);
  const stored=await page.evaluate(()=>qa.db.getPagesByNotebookId(qa.id));
  assert.equal(stored[1].pdfPageImage,pdfPageImage);
  for(const field of ['pdfPageImage','thumbnailUrl','pdfOriginalId','pdfPageNumber'])assert.equal(stored[2][field],undefined,field);
  assert.equal(stored[2].sizeId,'A5');
  assert.equal(stored[2].orientation,'landscape');
  assert.equal(stored[2].pageWidth,1100);
  assert.equal(stored[2].pageHeight,800);
  assert.equal(await sheet.evaluate(el=>el.style.translate),'');
 });
 await check('Pen shortcut settings learn typed right-click, warn on mouse-only events and identify eraser separately',async()=>{
  await page.evaluate(()=>qa.mountPenSettings());
  const target=page.locator('.bn-pen-shortcut-test');
  const controls=page.locator('.bn-pen-shortcut-choice select');
  await target.evaluate(el=>el.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,button:2})));
  await target.getByText(/cannot tell/).waitFor();
  assert.equal(await controls.count(),0);
  await target.dispatchEvent('pointermove',{pointerType:'pen',pointerId:3,isPrimary:true,button:5,buttons:32});
  await target.getByText(/eraser signal/).waitFor();
  assert.equal(await controls.count(),0);
  await target.evaluate(el=>el.dispatchEvent(new PointerEvent('contextmenu',{bubbles:true,cancelable:true,pointerType:'pen',button:2})));
  await controls.first().selectOption('eraser');
  assert.equal(await controls.count(),1);
 });
 await check('Learned pen right-click runs its shortcut, while mouse right-click still opens Paste',async()=>{
  await mount({penShortcuts:{primary:'eraser',primaryInput:'menu'}});
  const canvas=page.locator('.bn-layer-active');
  await canvas.evaluate(el=>{
   const r=el.getBoundingClientRect();
   el.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,button:2,clientX:r.left+70,clientY:r.top+70}));
  });
  await page.locator('.bn-floating-paste-menu').waitFor();
  assert.equal(await page.evaluate(()=>qa.toolbar.activeTool),'pen');
  await mount({penShortcuts:{primary:'eraser',primaryInput:'menu'}});
  await canvas.evaluate(el=>el.dispatchEvent(new PointerEvent('contextmenu',
   {bubbles:true,cancelable:true,pointerType:'pen',pointerId:181,button:2})));
  await page.waitForFunction(()=>qa.toolbar.activeTool==='eraser');
  assert.equal(await page.locator('.bn-floating-paste-menu').count(),0);
 });
 await check('A pen side button and contact in one event performs the command without leaving ink',async()=>{
  await mount({penShortcuts:{primary:'eraser'}});
  const canvas=page.locator('.bn-layer-active');
  await canvas.dispatchEvent('pointerdown',{pointerType:'pen',pointerId:188,isPrimary:true,button:0,buttons:3,pressure:.5});
  await page.waitForFunction(()=>qa.toolbar.activeTool==='eraser');
  await canvas.dispatchEvent('pointerup',{pointerType:'pen',pointerId:188,isPrimary:true,button:0,buttons:0,pressure:0});
  assert.equal(await page.evaluate(()=>qa.strokeCount()),0);
 });
 await check('Held pen tool restores on release and does not persist as the selected tool',async()=>{
  await mount({penShortcuts:{primary:'eraser',primaryTrigger:'hold'}});
  const canvas=page.locator('.bn-layer-active');
  const dispatch=(type,buttons)=>canvas.dispatchEvent(type,{pointerType:'pen',pointerId:177,isPrimary:true,button:2,buttons,pressure:0});
  await dispatch('pointerdown',2);
  await page.waitForFunction(()=>qa.toolbar.activeTool==='eraser');
  assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('betternote_user_preferences')).activeTool),'pen');
  await dispatch('pointerup',0);
  await page.waitForFunction(()=>qa.toolbar.activeTool==='pen');
  await dispatch('pointerdown',2);
  await page.waitForFunction(()=>qa.toolbar.activeTool==='eraser');
  await canvas.dispatchEvent('pointercancel',{pointerType:'pen',pointerId:177});
  await page.waitForFunction(()=>qa.toolbar.activeTool==='pen');
 });
 await check('Pen shortcut Undo acts once while a button is pressed',async()=>{
  await mount({penShortcuts:{primary:'undo'}});
  await page.evaluate(()=>{qa.ink();qa.ink();});await settle();
  assert.equal(await page.evaluate(()=>qa.strokeCount()),2);
  await page.evaluate(()=>{
   const send=(type,buttons,button)=>qa.target().dispatchEvent(new PointerEvent(type,{bubbles:true,cancelable:true,
    pointerType:'pen',pointerId:202,isPrimary:true,buttons,button,pressure:0}));
   send('pointerdown',2,2);
   for(let i=0;i<10;i++)send('pointermove',2,-1);
   send('pointerup',0,2);
  });
  await page.evaluate(()=>qa.flushLocalSaves());
  assert.equal(await page.evaluate(()=>qa.strokeCount()),1);
 });
 await check('Pen tap on a fixed quick-color swatch changes the current ink',async()=>{
  await mount({});
  const swatch=page.locator('.bn-color-wheel-group .bn-quick-color-btn').nth(2);
  await swatch.evaluate(el=>{
   const r=el.getBoundingClientRect();
   for(const type of ['pointerdown','pointerup'])el.dispatchEvent(new PointerEvent(type,
    {bubbles:true,cancelable:true,pointerType:'pen',pointerId:105,button:0,buttons:type==='pointerdown'?1:0,
     clientX:r.left+r.width/2,clientY:r.top+r.height/2}));
  });
  assert.equal(await swatch.getAttribute('aria-pressed'),'true');
  await page.evaluate(()=>qa.ink());await page.evaluate(()=>qa.flushLocalSaves());
  assert.equal(await page.evaluate(async()=>(await qa.db.getPagesByNotebookId(qa.id))[0].strokes[0].color),'#dc2626');
 });
 await check('Pen tap also activates the toolbar rainbow input exactly once',async()=>{
  await mount({});
  const input=page.locator('.bn-color-wheel-group input[type="color"]');
  const clicks=await input.evaluate(el=>{
   let count=0;el.addEventListener('click',e=>{e.preventDefault();count++;});
   const r=el.getBoundingClientRect();
   for(const type of ['pointerdown','pointerup'])el.dispatchEvent(new PointerEvent(type,
    {bubbles:true,cancelable:true,pointerType:'pen',pointerId:108,button:0,buttons:type==='pointerdown'?1:0,
     clientX:r.left+r.width/2,clientY:r.top+r.height/2}));
   return count;
  });
  assert.equal(clicks,1);
 });
 await check('No unhandled renderer errors during offline navigation',async()=>assert.deepEqual(errors,[]));
 await page.evaluate(()=>qa.unmount());await page.evaluate(()=>qa.flushLocalSaves());
 const report={passed:passed.length,failed:0,fixture,metrics,errors,electron:native,syntheticOnly:true,offline:true};
 fs.writeFileSync(path.join(fixture,'results.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report));
 }finally{if(application)await application.close();else await context?.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
