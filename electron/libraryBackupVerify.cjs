const { parentPort, workerData } = require('node:worker_threads');
const { createReadStream } = require('node:fs');
const { createHash } = require('node:crypto');

async function verify() {
  const { readLibraryBackup } = await import('./libraryBackupFormat.js');
  const hash = createHash('sha256');
  async function* chunks() {
    for await (const chunk of createReadStream(workerData.file)) {
      hash.update(chunk);
      yield chunk;
    }
  }
  await readLibraryBackup(chunks());
  if (hash.digest('hex') !== workerData.expected) throw Error('Backup changed on disk');
}
verify().then(() => parentPort.postMessage({ success: true }),
  error => parentPort.postMessage({ success: false, reason: error.code }));
