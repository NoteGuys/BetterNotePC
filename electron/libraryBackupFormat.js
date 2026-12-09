import { JSONParser } from '@streamparser/json';
import { describeBackupPage, validatePageDescriptions, validateLibrary } from './backupValidation.js';

const LIBRARY_BACKUP_VERSION = 1;
const backupFault = code => Object.assign(new Error(code), { code });
const corrupt = () => backupFault('invalid-backup-data');
// The live store still needs one record at a time. Bound the size of one JSON
// value independently of the total file, including heavily escaped strings.
const MAX_RECORD_BYTES = 384 * 1048576;
const RECORD_LIMIT = 10000;
const roots = ['version', 'exportDate', 'folders', 'notebooks', 'deletedNotebooks'];

export async function readLibraryBackup(chunks, { stage = async () => {}, progress = () => {} } = {}) {
  const parser = new JSONParser({ keepStack: false, stringBufferSize: 65536, paths: [
    ...roots.map(key => '$.' + key), '$.folders.*', '$.notebooks.*', '$.notebooks.*.pages', '$.notebooks.*.pages.*', '$.deletedNotebooks.*'
  ] });
  const fields = new Map(), folders = [], notebooks = [], deletedNotebooks = [];
  const pageIds = new Set();
  let pageDescriptions = [], pagesSeen = false, batch = [], bytes = 0, lastRecord = 0, nextCheck = 0, first = true;
  let stageFailure;

  parser.onValue = ({ value, key, parent, stack }) => {
    const section = stack[1]?.key;
    if (stack.length === 1) {
      if (Array.isArray(parent)) throw corrupt();
      if (fields.has(key)) throw corrupt();
      if (['folders', 'notebooks', 'deletedNotebooks'].includes(key) && !Array.isArray(value)) throw corrupt();
      fields.set(key, value);
    } else if (section === 'notebooks' && stack.length === 3 && key === 'pages') {
      if (pagesSeen || !Array.isArray(value)) throw corrupt();
      pagesSeen = true;
    } else {
      if (!Array.isArray(parent)) throw corrupt();
      // The parser keeps children when a matching ancestor also needs to be
      // emitted. Drop them here before the next token, retaining its cursor.
      if (parent.length) parent.pop();
      if (section === 'notebooks' && stack.length === 4) {
        const info = describeBackupPage(value, pageDescriptions.length);
        if (pageIds.has(info.id)) throw corrupt();
        pageIds.add(info.id);
        pageDescriptions.push(info);
        batch.push({ kind: 'page', owner: notebooks.length, value: { ...value, pageIndex: info.pageIndex } });
      } else if (section === 'notebooks') {
        if (notebooks.length >= RECORD_LIMIT || !pagesSeen || !Array.isArray(value?.pages)) throw corrupt();
        validatePageDescriptions(value, pageDescriptions.length, pageDescriptions);
        const { pages, ...note } = value;
        const metadata = { ...note, pageCount: pageDescriptions.length };
        notebooks.push({ id: metadata.id, name: metadata.name, folderId: metadata.folderId, pageCount: metadata.pageCount });
        batch.push({ kind: 'notebook', owner: notebooks.length - 1, value: metadata });
        pageDescriptions = [];
        pagesSeen = false;
      } else if (section === 'folders') {
        if (folders.length >= RECORD_LIMIT) throw corrupt();
        folders.push(value);
        batch.push({ kind: 'folder', value });
      } else if (section === 'deletedNotebooks') {
        if (deletedNotebooks.length >= RECORD_LIMIT || typeof value?.id !== 'string' || !value.id.trim() || value.id.length > 512 ||
            !Number.isFinite(value.deletedAt) || value.deletedAt < 0) throw corrupt();
        deletedNotebooks.push({ id: value.id, deletedAt: value.deletedAt });
      }
    }
    lastRecord = bytes;
  };

  try {
    for await (const raw of chunks) {
      const chunk = first && raw[0] === 239 && raw[1] === 187 && raw[2] === 191 ? raw.subarray(3) : raw;
      first = false;
      if (parser.isEnded) {
        if (chunk.some(byte => byte !== 32 && byte !== 9 && byte !== 10 && byte !== 13)) throw corrupt();
      } else parser.write(chunk);
      bytes += raw.byteLength;
      if (bytes - lastRecord > MAX_RECORD_BYTES) throw backupFault('backup-record-too-large');
      if (batch.length) {
        try { await stage(batch); } catch (error) { stageFailure = error; throw error; }
        batch = [];
      }
      if (bytes >= nextCheck) { progress(bytes); nextCheck = bytes + 4 * 1048576; }
    }
    if (!parser.isEnded) parser.end();
    if (batch.length) {
      try { await stage(batch); } catch (error) { stageFailure = error; throw error; }
    }
  } catch (error) {
    if (error === stageFailure || error.code || error.name === 'NotReadableError' || error.name === 'QuotaExceededError') throw error;
    throw corrupt();
  }
  if (!fields.has('notebooks') || (fields.has('version') && fields.get('version') !== LIBRARY_BACKUP_VERSION) || pageDescriptions.length) throw corrupt();
  // An unversioned legacy file can contain a library, but an empty replacement
  // must be explicitly marked as a backup created by this format.
  if (!notebooks.length && !folders.length && !fields.has('version')) throw corrupt();
  validateLibrary(folders, notebooks.map(note => ({ ...note, pages: [] })));
  const noteIds = new Set(notebooks.map(note => note.id)), deletedIds = new Set();
  for (const {id} of deletedNotebooks) {
    if (noteIds.has(id) || deletedIds.has(id)) throw corrupt();
    deletedIds.add(id);
  }
  const exportDate = fields.get('exportDate');
  progress(bytes);
  return { exportDate: typeof exportDate === 'string' && Number.isFinite(Date.parse(exportDate)) ? exportDate : null,
    notebooks, notebooksCount: notebooks.length, foldersCount: folders.length, pagesCount: pageIds.size, deletedNotebooks };
}
