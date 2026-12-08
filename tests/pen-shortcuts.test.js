import assert from 'node:assert/strict';
import test from 'node:test';
import { createPenButtonGesture, createPenShortcutTracker, isPenContextClick } from '../src/utils/penShortcuts.js';

test('A pen contact with the barrel bit is learned separately from mouse and eraser input', () => {
  const tracker = createPenShortcutTracker();
  const event = { type: 'pointerdown', pointerId: 11, pointerType: 'pen', button: 0, buttons: 3, pressure: .5 };
  assert.equal(tracker.read({ ...event, pointerType: 'mouse' }), null);
  assert.equal(tracker.read(event).signal, 2);
  assert.equal(tracker.read(event).signal, null);
  assert.equal(tracker.read({ ...event, type: 'pointerup', buttons: 0 }).released, 2);
  assert.equal(tracker.read({ ...event, button: 5, buttons: 32 }).eraser, true);
  assert.equal(isPenContextClick({ pointerType: 'mouse', button: 2 }), false);
  assert.equal(isPenContextClick({ pointerType: 'pen', button: 2 }), true);
});

test('Press, release, single, double and long press use their own event sequence', () => {
  let time = 0, count = 0, timer;
  const gestures = createPenButtonGesture({ now: () => time, schedule: fn => { timer = fn; return 1; }, cancel: () => { timer = null; } });
  const start = trigger => gestures.start(2, trigger, () => count++, () => {});
  start('press'); assert.equal(count, 1); gestures.end(2); assert.equal(count, 1);
  start('release'); assert.equal(count, 1); gestures.end(2); assert.equal(count, 2);
  start('single'); time += 50; gestures.end(2); assert.equal(count, 3);
  start('single'); time += 550; gestures.end(2); assert.equal(count, 3);
  start('double'); time += 50; gestures.end(2); assert.equal(count, 3);
  time += 100; start('double'); gestures.end(2); assert.equal(count, 4);
  start('long'); gestures.end(2); assert.equal(timer, null); assert.equal(count, 4);
  start('long'); timer(); gestures.end(2); assert.equal(count, 5);
  start('long'); gestures.reset(); assert.equal(timer, null); assert.equal(count, 5);
});
