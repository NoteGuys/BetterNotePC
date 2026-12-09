import {runHeavyJob} from './foregroundJobs.js';
import { t } from './i18n.js';
import { createBackupRecovery } from './backupRecoveryCore.js';
import { getBackupRecoveryReceipt, clearLibraryRestoreStage, notifyBackupChange } from './db.js';
import { flushLocalSaves } from './localSaveService.js';
import { notebookHistoryStore } from './notebookHistoryService.js';
import { setNotebookCoverLibraryVisible, queueNotebookCover } from './notebookCoverService.js';
import { saveLibraryBackup } from './fullBackupService.js';
import { appCacheService } from './appCacheService.js';

let editorActive = false;
let pauseBackups = () => ({ wait: async () => {}, resume: () => {} });
const restoredListeners = new Set();
const editorListeners = new Set();
const fault = code => Object.assign(new Error(code), { code });
const commitInWorker = async (input, publish, {signal,report} = {}) => {
  const { default: RecoveryWorker } = await import('./backupRecovery.worker.js?worker&inline');
  const operationId = crypto.randomUUID();
  let worker, timer, cancel;
  let writing = false, beforeCommit, stopped = false;
  const preparation = input.replace ? new AbortController() : null;
  try {
    const result = await new Promise((resolve, reject) => {
      worker = new RecoveryWorker();
      // Limit validation only. Once writing starts, await commit/abort instead of timing it out.
      const arm = () => { clearTimeout(timer);timer = setTimeout(() => reject(fault('backup-read-timeout')), 180000); };
      arm();
      cancel = () => { if (!writing) { preparation?.abort(); reject(fault('backup-recovery-cancelled')); } };
      signal?.addEventListener('abort',cancel,{once:true});
      if (signal?.aborted) { cancel();return; }
      const commit = () => {
        if (stopped) return;
        if (signal?.aborted) { cancel(); return; }
        try { worker.postMessage({commit:operationId}); }
        catch { reject(fault('backup-recovery-write-failed')); return; }
        writing = true; clearTimeout(timer); publish('writing');
      };
      worker.onmessage = ({ data }) => {
        if (data.phase === 'ready') {
          if (signal?.aborted) { cancel();return; }
          if (!input.replace) { commit(); return; }
          clearTimeout(timer);
          beforeCommit = (async () => {
            publish('confirming', data.summary);
            if (!await input.confirm(data.summary, preparation.signal) || signal?.aborted || stopped) throw fault('backup-recovery-cancelled');
            publish('protecting');
            const saved = await saveLibraryBackup({beforeRestore:true,signal:preparation.signal,progress:value=>publish('protecting',value)});
            if (!saved) throw fault('backup-recovery-cancelled');
            commit();
          })().catch(reject);
        }
        else if (data.phase === 'writing') { writing = true; clearTimeout(timer); publish('writing'); }
        else if (data.progress) { arm();report?.(data.progress); }
        else if (data.error) reject(fault(data.error));
        else if (data.result) resolve(data.result);
      };
      worker.onerror = () => reject(fault('backup-recovery-write-failed'));
      worker.onmessageerror = () => reject(fault('backup-recovery-write-failed'));
      const bytes = input.encoded;
      worker.postMessage({ operationId, requireCommit: true, data: input.data, file: input.file, encoded: bytes, sync: input.sync,
        replace:input.replace, copyLabel:t('driveSyncCopyLabel') }, bytes instanceof ArrayBuffer ? [bytes] : []);
    });
    return { ...result, folder: input.folder, source: input.source, recoveredFolderNotebookIds: input.recoveredFolderNotebookIds || [], ignoredRetiredNotebookIds: input.ignoredRetiredNotebookIds || [] };
  } catch (error) {
    stopped = true;
    preparation?.abort();
    worker?.terminate();
    if (!writing) throw error;
    // A worker can fail after commit but before its reply. The receipt shares the transaction.
    let receipt;
    try { receipt = await getBackupRecoveryReceipt(); }
    catch (_) { throw fault('backup-recovery-unconfirmed'); }
    if (receipt?.operationId === operationId) return { ...receipt.result, folder: input.folder, source: input.source, recoveredFolderNotebookIds: input.recoveredFolderNotebookIds || [], ignoredRetiredNotebookIds: input.ignoredRetiredNotebookIds || [] };
    throw error;
  } finally {
    clearTimeout(timer); signal?.removeEventListener('abort',cancel); worker?.terminate();
    if (beforeCommit) await beforeCommit;
    if (input.replace) await clearLibraryRestoreStage(operationId).catch(()=>{});
  }
};
export const backupRecovery = createBackupRecovery({
  canRestore: () => !editorActive, pauseBackups: () => pauseBackups(), flushLocalSaves, runHeavyWork: runHeavyJob,
  onActive: () => setNotebookCoverLibraryVisible(false), restore: async (input, publish, control) => {
    if (!input.syncStream) return commitInWorker(input, publish, control);
    const aggregate = { notebooks: [], notebooksCount: 0, foldersCount:0, conflictsCount: 0, receivedCount: 0 };
    for (const id of input.ids) {
      try {
        if (!await input.isCurrent()) throw fault('drive-sync-destination-changed');
        const item = await input.load(id);
        const result = await commitInWorker(item, publish);
        aggregate.notebooks.push(...result.notebooks); aggregate.notebooksCount += result.notebooksCount;
        aggregate.foldersCount += result.foldersCount || 0;aggregate.conflictsCount += result.conflictsCount || 0;aggregate.receivedCount += result.receivedCount || 0;
        if (result.skipped) { aggregate.pendingReason = 'drive-sync-missing-local'; break; }
      } catch (error) {
        if (error.code === 'backup-recovery-unconfirmed') throw error;
        if (!aggregate.notebooks.length) throw error;
        aggregate.pendingReason = error.code || 'backup-read-failed'; break;
      }
    }
    return aggregate;
  },
  afterCommit: async result => {
    if (!result.replacedLibrary && !result.notebooks.length && !result.foldersCount) return;
    const ids = result.notebooks.map(note => note.id);
    if (result.replacedLibrary) {
      notebookHistoryStore.clear();
      appCacheService.clearAll();
      notifyBackupChange();
    } else notebookHistoryStore.clearNotebooks(ids);
    ids.forEach(queueNotebookCover);
    const refreshed = await Promise.allSettled([...restoredListeners].map(listener => Promise.resolve().then(() => listener(result))));
    if (refreshed.some(item => item.status === 'rejected')) throw new Error('Recovery library refresh failed');
  }
});
export const configureRecoveryBackups = pause => { pauseBackups = pause; };
export const setRecoveryEditorActive = active => {
  const changed = editorActive !== !!active; editorActive = !!active;
  if (changed) for (const listener of editorListeners) { try { listener(editorActive); } catch (_) {} }
};
export const isRecoveryEditorActive = () => editorActive;
export const subscribeRecoveryEditor = listener => { editorListeners.add(listener); return () => editorListeners.delete(listener); };
export const subscribeBackupRestored = listener => { restoredListeners.add(listener); return () => restoredListeners.delete(listener); };
export const restoreBackup = loader => backupRecovery.run(loader);
