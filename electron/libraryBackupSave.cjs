const fs = require('node:fs/promises');
const { createHash, randomUUID } = require('node:crypto');
const path = require('node:path');

async function signature(file) {
  try {
    const info = await fs.lstat(file, { bigint: true });
    if (!info.isFile()) throw Error('Invalid destination');
    return [info.ino, info.size, info.mtimeNs, info.ctimeNs].join(':');
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}

async function assertWritableSpace(file, minimum) {
  try {
    const {bavail,bsize} = await fs.statfs(path.dirname(file), { bigint:true });
    if (bsize > 0n && bavail * bsize < BigInt(minimum)) throw Object.assign(Error(), {code:'ENOSPC'});
  } catch (error) {
    // Some virtual drives do not report free space. The write itself still
    // reports disk-full errors and the temporary file is removed on failure.
    if (error.code === 'ENOSPC') throw error;
  }
}

function createLibraryBackupSaver({ dialog, getWindow, fileSystem = fs }) {
  let active = null;
  async function discard(session) {
    if (!session) return;
    await session.handle?.close().catch(() => {});
    if (session.ownsTemp) await fileSystem.unlink(session.temp).catch(() => {});
    if (active === session) active = null;
  }
  async function execute(command) {
    if (command.action === 'begin') {
      if (active) return { success: false, reason: 'backup-recovery-busy' };
      const session = active = { id: randomUUID(), busy: true, hash: createHash('sha256'), bytes: 0, beforeRestore: command.beforeRestore };
      try {
        const stamp = new Date().toISOString().replace(/[:.]/g, '-');
        const prefix = command.beforeRestore ? 'BetterNote_Before_Restore_' : 'BetterNote_Backup_';
        const result = await dialog.showSaveDialog(getWindow(), {
          defaultPath: prefix + stamp + '.json', filters: [{ name: 'BetterNote library backup', extensions: ['json'] }]
        });
        if (result.canceled || !result.filePath || session.cancelled) {
          await discard(session);
          return { success: false, cancelled: true };
        }
        session.file = /\.json$/i.test(result.filePath) ? result.filePath : result.filePath + '.json';
        if (!path.isAbsolute(session.file)) throw Error('Invalid destination');
        session.previous = await signature(session.file);
        // A rollback copy must never replace the selected source or any older backup.
        if (command.beforeRestore && session.previous !== null) throw Object.assign(Error(), { code: 'library-backup-file-exists' });
        await assertWritableSpace(session.file, 1);
        session.temp = session.file + '.pending-' + session.id;
        session.handle = await fileSystem.open(session.temp, 'wx');
        session.ownsTemp = true;
        session.busy = false;
        return { success: true, id: session.id };
      } catch (error) { await discard(session); return failure(error); }
    }
    const session = active;
    if (!session || command.id !== session.id) return failure();
    if (command.action === 'abort') {
      session.cancelled = true;
      if (session.verifier) void session.verifier.terminate();
      if (!session.busy) await discard(session);
      return { success: true };
    }
    if (session.busy) return failure();
    session.busy = true;
    try {
      if (command.action === 'chunk') {
        const bytes = Buffer.from(command.bytes);
        if (command.offset !== session.bytes) throw Error('Out of order backup chunk');
        for (let offset = 0; offset < bytes.length;) {
          const { bytesWritten } = await session.handle.write(bytes, offset, bytes.length - offset);
          if (!bytesWritten) throw Error('Incomplete backup write');
          offset += bytesWritten;
        }
        session.bytes += bytes.length;
        session.hash.update(bytes);
        return { success: true };
      }
      if (command.action !== 'finish' || session.bytes === 0) throw Error('Incomplete backup');
      await session.handle.sync();
      await session.handle.close();
      session.handle = null;
      const expected = session.hash.digest('hex');
      const { Worker } = require('node:worker_threads');
      await new Promise((resolve, reject) => {
        const worker = new Worker(path.join(__dirname, 'libraryBackupVerify.cjs'), { workerData: { file: session.temp, expected } });
        session.verifier = worker;
        worker.once('message', result => result.success ? resolve() : reject(Object.assign(Error(), {code: result.reason})));
        worker.once('error', reject);
        worker.once('exit', code => { if (code !== 0) reject(Error('Backup verification stopped')); });
      });
      session.verifier = null;
      if (session.cancelled) throw Object.assign(Error(), { code: 'backup-recovery-cancelled' });
      if (await signature(session.file) !== session.previous) throw Object.assign(Error(), { code: 'backup-changed-externally' });
      if (session.cancelled) throw Object.assign(Error(), { code: 'backup-recovery-cancelled' });
      if (session.previous === null) {
        // Publish a new file without an overwrite race at the destination.
        try { await fileSystem.link(session.temp, session.file); }
        catch (error) {
          if (error.code === 'EEXIST') throw Object.assign(Error(), {code:'library-backup-file-exists'});
          if (session.beforeRestore || !['ENOTSUP','EOPNOTSUPP','EPERM','EXDEV','ENOSYS'].includes(error.code)) throw error;
          if (await signature(session.file) !== null) throw Object.assign(Error(), {code:'library-backup-file-exists'});
          await fileSystem.rename(session.temp, session.file);
        }
      } else await fileSystem.rename(session.temp, session.file);
      const result = { success: true, name: path.basename(session.file), bytes: session.bytes };
      await discard(session);
      return result;
    } catch (error) { await discard(session); return failure(error); }
    finally {
      session.busy = false;
      if (session.cancelled) await discard(session);
    }
  }
  const failure = error => ({ success: false, reason: ['ENOSPC', 'EACCES', 'EPERM', 'library-backup-file-exists',
    'backup-changed-externally', 'backup-recovery-cancelled', 'backup-record-too-large', 'backup-incomplete',
    'invalid-backup-data'].includes(error?.code) ? error.code : 'library-backup-save-failed' });
  return { execute, dispose: () => {
    if (!active) return;
    active.cancelled = true;
    if (active.verifier) void active.verifier.terminate();
    if (!active.busy) void discard(active);
  } };
}

function registerLibraryBackupSave({ ipcMain, dialog, getWindow }) {
  const saver = createLibraryBackupSaver({ dialog, getWindow });
  ipcMain.handle('save-library-backup', (_event, command) => saver.execute(command));
  getWindow().on('closed', saver.dispose);
}
module.exports = { createLibraryBackupSaver, registerLibraryBackupSave };
