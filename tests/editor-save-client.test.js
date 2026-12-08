import test from 'node:test';
import assert from 'node:assert/strict';
import { createEditorSaveClient } from '../src/services/editorSaveClient.js';

const fixture = (respond, options = {}) => {
  const workers = [], messages = [];
  const client = createEditorSaveClient({ timeoutMs: 1000, idleMs: 10, ...options, makeWorker: async () => {
    const worker = { terminate() { this.dead = true; }, postMessage(command) {
      messages.push(command);
      queueMicrotask(() => respond(worker, command));
    } };
    workers.push(worker); return worker;
  } });
  return { client, workers, messages };
};
const reply = (worker, command, result = {}) => worker.onmessage?.({ data: { requestId: command.requestId, updatedAt: command.requestId, ...result } });
const page = () => ({ id: 'p', notebookId: 'n', strokes: [], imageElements: [{ src: 'large-image' }], pdfPageImage: 'large-background' });

test('Repeated ink uses one worker and omits only acknowledged unchanged media', async () => {
  const f = fixture(reply), first = page();
  await f.client.save(first);
  await f.client.save({ ...first, strokes: [{ points: [1, 2] }] });
  assert.equal(f.workers.length, 1);
  assert.deepEqual(f.messages[0].omittedFields, []);
  assert.deepEqual(f.messages[1].omittedFields, ['imageElements', 'pdfPageImage']);
  assert.equal(f.messages[1].page.imageElements, undefined);
  assert.equal(f.messages[1].expectedUpdatedAt, 1);
});
test('Changed or cleared media is always transmitted; separate notebooks cannot reuse a receipt', async () => {
  const f = fixture(reply), first = page(); await f.client.save(first);
  await f.client.save({ ...first, imageElements: [] });
  assert.deepEqual(f.messages[1].page.imageElements, []);
  await f.client.save({ ...first, notebookId: 'other' });
  assert.deepEqual(f.messages[2].omittedFields, []);
});
test('A database revision mismatch retries the full snapshot before acknowledging', async () => {
  const f = fixture((w, c) => reply(w, c, c.omittedFields.length ? { retryFull: true } : {}));
  const first = page(); await f.client.save(first); await f.client.save({ ...first, strokes: [2] });
  assert.equal(f.messages.length, 3);
  assert.deepEqual(f.messages[2].omittedFields, []);
  assert.equal(f.messages[2].page.imageElements, first.imageElements);
});
test('Worker failures reject saving and retry starts with a full snapshot', async () => {
  let fail = false;
  const f = fixture((w, c) => fail ? w.onmessageerror() : reply(w, c));
  const first = page(); await f.client.save(first); fail = true;
  await assert.rejects(f.client.save({ ...first, strokes: [1] }));
  assert.equal(f.workers[0].dead, true); fail = false;
  await f.client.save({ ...first, strokes: [2] });
  assert.equal(f.workers.length, 2); assert.deepEqual(f.messages.at(-1).omittedFields, []);
});
test('Idle workers terminate and do not retain receipts across restart', async () => {
  const f = fixture(reply), first = page(); await f.client.save(first);
  await new Promise(resolve => setTimeout(resolve, 30));
  assert.equal(f.workers[0].dead, true);
  await f.client.save(first); assert.deepEqual(f.messages.at(-1).omittedFields, []);
});
test('Timeout and invalid acknowledgements never report success', async () => {
  const stalled = fixture(() => {}, { timeoutMs: 10 });
  await assert.rejects(stalled.client.save(page()), /timeout/);
  const invalid = fixture((w, c) => reply(w, c, { updatedAt: undefined }));
  await assert.rejects(invalid.client.save(page()), /acknowledgement/);
});
test('Overlapping saves are serialized and wait for their own commit acknowledgement', async () => {
  let release;
  const f = fixture((w, c) => { if (c.requestId === 1) release = () => reply(w, c); else reply(w, c); });
  const first = page(), a = f.client.save(first), b = f.client.save({ ...first, strokes: [2] });
  await new Promise(resolve => setImmediate(resolve)); assert.equal(f.messages.length, 1);
  release(); await Promise.all([a, b]); assert.equal(f.messages.length, 2);
});
