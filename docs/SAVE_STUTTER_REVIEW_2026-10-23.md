# Editor save performance review

Branch: `sol-prework`, based on release commit `ac8629c` (1.3.2.0).

## Change

Normal editor saves now use a reusable worker instead of doing IndexedDB record
reads/serialization in the UI. The database schema and backup file format are
unchanged. The save queue retains its revision ordering, latest pending snapshot,
retry, flush and failure behavior. Saved is reported only after transaction completion.

After a successful save, unchanged image arrays, page background, original PDF and
thumbnail may be omitted from the next worker message. This uses immutable reference
equality and a database timestamp receipt. The worker validates the receipt inside
the write transaction. A mismatch aborts the transaction and retries the full snapshot;
it never merges omitted media against an unverified record. Current database page
index and the existing omitted-PDF-owner preservation rules remain in effect.

The worker returns a timestamp acknowledgement rather than cloning the saved page
back into the UI. UI backup listeners are explicitly notified after commit. Weak
references (at most eight receipts) avoid retaining closed notebook payloads. The
worker terminates after 30 seconds idle; errors/timeouts discard its receipts.

Identical local-save snapshots no longer notify UI listeners repeatedly. Backup
status recomputes on local saving-state transitions, not every pending-count update.
No save debounce/delay was added. Full page records still get written to IndexedDB
inside the worker; this is not an incremental database format or a claim of lower disk I/O.

## Validation

- Unit suites: 92 passed (writer transport, queue, history, close guard, backup controller).
- Actual React editor / IndexedDB browser suite: 164 passed, no renderer errors.
- Recovery browser suite: 16 passed, including unsaved-work blocking import.
- New actual Electron/IndexedDB worker checks: 10 passed. Covers omitted media,
  revision mismatch, media deletion, PDF original preservation, rapid saves, deleted
  pages, atomic rollback and committed backup notifications.
- Production Vite build passed, with existing large-chunk/font warnings.
- Actual built app startup, diagnostics export and normal close: 3/3 passed
  (visible, hidden and minimized windows, isolated profiles).

Synthetic timing example on this machine, 12 saves with an 8 MiB image string:
old direct DB path maximum 4 ms timer gap 82.7 ms, worker path 8.2 ms;
mean save duration 90.6 ms versus 76.7 ms. These are event-loop timing observations,
not pen frame latency, Surface measurements, RAM savings or general performance
percentages. Warmup/order and machine load can affect results.

Evidence is under `scratch/save-stutter-20261023/` (ignored QA artifacts).

## Known validation limitation

The older `backup-status.browser.cjs` stops after five passing checks at line 87:
it expects `Full_System/BetterNote_Latest_Backup.json` directly below the selected
folder, while the current device-specific backup uses `Devices/...`.
A temporary loader repeated the check against unchanged HEAD service code and
failed at exactly the same assertion. This is not a newly introduced failure;
the remaining checks in that suite have not run. No production backup-path changes
were made to satisfy that obsolete assertion.

Tests that inject UI database errors were adapted to inject save failures across
the worker boundary as well. Real worker/database behavior is separately exercised
by `editor-save.browser.cjs`; the fault hooks exist only in test bundles.

## Surface acceptance

Write continuously on a blank page, an image-heavy page, and first/subsequent PDF
pages. Repeat edits during Saving, Undo/Redo, switch notebooks, and immediately close
and reopen. Confirm all ink/media survives and the save-related pause is reduced.
This change does not establish the cause of Microsoft Store crash reports.
