// Real IndexedDB + production save worker, with an isolated Electron profile.
const fs = require('node:fs'), path = require('node:path'), { spawn } = require('node:child_process');
const esbuild = require('esbuild');
const root = path.resolve(__dirname, '..');
const base = process.env.BETTERNOTE_QA_TEMP;
if (!base || !path.isAbsolute(base)) throw Error('Set isolated BETTERNOTE_QA_TEMP');
fs.mkdirSync(base, { recursive: true });
const qa = fs.mkdtempSync(path.join(base, 'editor-save-'));
async function checks() {
  const { db, local } = window.qa, results = [];
  const assert = (condition, message) => { if (!condition) throw Error(message); results.push(message); };
  await db.saveNotebook({ id: 'n', name: 'Synthetic', pageCount: 1 });
  const images = [{ id: 'image', src: 'data:image/png;base64,' + 'A'.repeat(8 * 1024 * 1024), x: 0, y: 0, width: 10, height: 10 }];
  let page = { id: 'p', notebookId: 'n', pageIndex: 0, strokes: [], imageElements: images,
    pdfOriginal: { id: 'pdf', dataUrl: 'synthetic-original' }, pdfPageImage: 'synthetic-background' };
  await db.savePage(page);
  let notices = 0; db.subscribeBackupChanges(() => notices++);
  await local.pageSaveQueue.enqueue(page);
  assert(notices === 1, 'Worker commit notifies backup on the UI exactly once');
  page = { ...page, strokes: [{ points: [{ x: 1, y: 2 }] }] };
  const pending = local.pageSaveQueue.enqueue(page);
  assert(local.getLocalSaveSnapshot().status === 'saving', 'Pending worker commit remains Saving');
  await pending;
  let saved = await db.getPage('p');
  assert(saved.imageElements[0].src === images[0].src && saved.pdfOriginal.dataUrl === 'synthetic-original', 'Ink-only save preserves all original media');
  assert(saved.strokes.length === 1 && local.getLocalSaveSnapshot().status === 'saved', 'Saved only after committed ink');
  // Another transaction changes index/media after the writer receipt.
  await db.savePage({ ...saved, pageIndex: 3, imageElements: [] });
  page = { ...page, strokes: [1, 2] }; await local.pageSaveQueue.enqueue(page);
  saved = await db.getPage('p');
  assert(saved.pageIndex === 3 && saved.imageElements[0].src === images[0].src, 'Revision mismatch retries full snapshot and preserves current page index');
  page = { ...page, imageElements: [], pdfPageImage: null, strokes: [1, 2, 3] };
  await local.pageSaveQueue.enqueue(page); saved = await db.getPage('p');
  assert(saved.imageElements.length === 0 && saved.pdfPageImage === null, 'Removing media is persisted rather than omitted');
  const { pdfOriginal, ...withoutOriginal } = page;
  page = { ...withoutOriginal, __pdfOriginalOmitted: true, strokes: [4] };
  await local.pageSaveQueue.enqueue(page);
  assert((await db.getPage('p')).pdfOriginal.dataUrl === 'synthetic-original', 'PDF owner omitted by editor survives save');
  await Promise.all([5, 6, 7].map(n => local.pageSaveQueue.enqueue({ ...page, strokes: [n] })));
  await local.flushLocalSaves();
  assert((await db.getPage('p')).strokes[0] === 7, 'Rapid saves and flush persist the latest revision');
  await db.deletePage('p');
  let rejected = false; try { await local.pageSaveQueue.enqueue(page); } catch (_) { rejected = true; }
  assert(rejected && !await db.getPage('p') && local.getLocalSaveSnapshot().status === 'error', 'Deleted page cannot be recreated; failed save stays Error');
  local.pageSaveQueue.forgetDeletedPage('p');
  // A stale partial request aborts both notebook and page writes.
  await db.savePage({ ...page, __pdfOriginalOmitted: false });
  const before = await db.getNotebookById('n'); rejected = false;
  try { await db.savePage({ ...page, strokes: [999] }, { requireExisting: true, omittedFields: ['imageElements'], expectedUpdatedAt: -1 }); }
  catch (e) { rejected = e.code === 'page-save-retry-full'; }
  assert(rejected && (await db.getNotebookById('n')).updatedAt === before.updatedAt && (await db.getPage('p')).strokes[0] !== 999,
    'Stale partial save aborts the whole transaction');
  // Compare event-loop stalls with the same synthetic 8 MiB image and ink.
  const bench = async writer => {
    const delays = [], durations = []; let last = performance.now();
    const timer = setInterval(() => { const now = performance.now(); delays.push(now - last); last = now; }, 4);
    try {
      for (let n = 0; n < 12; n++) {
        const start = performance.now();
        await writer({ id: 'p', notebookId: 'n', pageIndex: 3, imageElements: images, strokes: [{ points: Array.from({ length: 1000 }, (_, i) => ({ x: i, y: n })) }] });
        durations.push(performance.now() - start); await new Promise(r => setTimeout(r, 8));
      }
    } finally { clearInterval(timer); }
    return { maxTimerGapMs: Math.max(...delays), meanSaveMs: durations.reduce((a,b)=>a+b,0)/durations.length };
  };
  const baseline = await bench(p => db.savePage(p, { preservePageIndex: true, requireExisting: true }));
  const optimized = await bench(p => local.pageSaveQueue.enqueue(p));
  return { results, baseline, optimized, syntheticOnly: true };
}
(async () => {
  const bundle = await esbuild.build({ stdin: { contents: "import * as db from './src/services/db.js';import * as local from './src/services/localSaveService.js';window.qa={db,local};", resolveDir: root },
    bundle: true, write: false, format: 'iife', plugins: [{ name: 'workers', setup: require('./helpers/recovery-worker.cjs').setupRecoveryWorker }] });
  fs.writeFileSync(path.join(qa, 'app.js'), bundle.outputFiles[0].text);
  fs.writeFileSync(path.join(qa, 'index.html'), '<!doctype html><script src="app.js"></script>');
  const run = (qa, check) => {
    const { app, BrowserWindow } = require('electron'), fs = require('node:fs'), path = require('node:path');
    app.setPath('userData', path.join(qa, 'profile'));
    app.whenReady().then(async () => {
      const win = new BrowserWindow({ show: false, webPreferences: { backgroundThrottling: false, sandbox: true } });
      try { await win.loadFile(path.join(qa, 'index.html')); const result = await win.webContents.executeJavaScript('(' + check + ')()');
        fs.writeFileSync(path.join(qa, 'result.json'), JSON.stringify(result, null, 2)); app.exit(0);
      } catch (e) { console.error(e); app.exit(1); }
    });
  };
  const entry = path.join(qa, 'run.cjs'); fs.writeFileSync(entry, '(' + run.toString() + ')(' + JSON.stringify(qa) + ',' + JSON.stringify(checks.toString()) + ')');
  const env = { ...process.env }; delete env.ELECTRON_RUN_AS_NODE;
  const child = spawn(require('electron'), [entry], { env, windowsHide: true, stdio: ['ignore','pipe','pipe'] });
  child.stdout.pipe(process.stdout); child.stderr.pipe(process.stderr);
  const timer = setTimeout(() => child.kill(), 120000);
  child.on('exit', code => { clearTimeout(timer); if (code !== 0) process.exitCode = 1;
    else console.log(fs.readFileSync(path.join(qa, 'result.json'), 'utf8')); console.log('QA directory: ' + qa); });
})().catch(e => { console.error(e); process.exitCode = 1; });
