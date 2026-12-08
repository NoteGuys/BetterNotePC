// One reusable writer. Only acknowledged immutable snapshots may omit media.
// Weak references avoid keeping closed notebooks/images alive for this optimization.
export const createEditorSaveClient = ({ makeWorker, timeoutMs = 60000, idleMs = 30000 }) => {
  let worker, idleTimer, sequence = 0, tail = Promise.resolve();
  const receipts = new Map();
  const close = () => {
    clearTimeout(idleTimer);
    if (worker) {
      worker.onmessage = worker.onerror = worker.onmessageerror = null;
      worker.terminate(); worker = null;
    }
    receipts.clear();
  };
  const request = async command => {
    worker ||= await makeWorker();
    const instance = worker, requestId = ++sequence;
    return new Promise((resolve, reject) => {
      let settled = false;
      const finish = (error, result) => {
        if (settled) return; settled = true; clearTimeout(timer);
        instance.onmessage = instance.onerror = instance.onmessageerror = null;
        if (error) { close(); reject(error); } else resolve(result);
      };
      const timer = setTimeout(() => finish(Error('Page save timeout')), timeoutMs);
      instance.onerror = event => { event?.preventDefault?.(); finish(Error('Page save unavailable')); };
      instance.onmessageerror = () => finish(Error('Page save response unavailable'));
      instance.onmessage = ({ data }) => {
        if (data?.requestId !== requestId) return;
        if (data.error) finish(Error(data.error));
        else if (data.retryFull) finish(null, data);
        else if (!Number.isFinite(data.updatedAt)) finish(Error('Invalid page save acknowledgement'));
        else finish(null, data);
      };
      try { instance.postMessage({ ...command, action: 'save-editor', requestId }); }
      catch (error) { finish(error); }
    });
  };
  const write = async page => {
    clearTimeout(idleTimer);
    try {
      const receipt = receipts.get(page.id), previous = receipt?.page.deref();
      const omittedFields = [];
      const payload = { ...page };
      if (previous?.notebookId === page.notebookId) {
        for (const field of ['imageElements', 'pdfPageImage', 'pdfOriginal', 'thumbnailUrl']) {
          if (Object.hasOwn(page, field) && Object.is(page[field], previous[field])) {
            omittedFields.push(field); delete payload[field];
          }
        }
      }
      let result = await request({ page: payload, omittedFields, expectedUpdatedAt: receipt?.updatedAt });
      // Structural edits/recovery may have changed this record since our last ack.
      if (result.retryFull) result = await request({ page, omittedFields: [] });
      if (result.retryFull) throw Error('Page save revision mismatch');
      receipts.delete(page.id);
      if (typeof WeakRef !== 'undefined') receipts.set(page.id, { page: new WeakRef(page), updatedAt: result.updatedAt });
      while (receipts.size > 8) receipts.delete(receipts.keys().next().value);
    } finally {
      idleTimer = setTimeout(close, idleMs); idleTimer.unref?.();
    }
  };
  return {
    save(page) {
      const job = tail.then(() => write(page));
      tail = job.catch(() => {});
      return job;
    }
  };
};
