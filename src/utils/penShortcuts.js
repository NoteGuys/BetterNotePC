export const PEN_SHORTCUTS = [
  ['default', 'penShortcutDefault', 'Windows default'],
  ['undo', 'undo', 'Undo'],
  ['redo', 'redo', 'Redo'],
  ['pen', 'penShortcutPen', 'Current pen'],
  ['eraser', 'eraser', 'Eraser'],
  ['highlighter', 'highlighter', 'Highlighter'],
  ['shape', 'shape', 'Shapes'],
  ['lasso', 'lasso', 'Lasso'],
  ['text', 'text', 'Text'],
  ['snip', 'snip', 'Snip'],
  ['hand', 'hand', 'Hand']
];

const validAction = action => PEN_SHORTCUTS.some(([id]) => id === action) ? action : 'default';
export const PEN_TRIGGERS = ['press', 'release', 'single', 'double', 'long', 'hold'];
const tools = new Set(['pen', 'eraser', 'highlighter', 'shape', 'lasso', 'text', 'snip', 'hand']);
export const canHoldPenTool = action => tools.has(action);
const validTrigger = (trigger, action) => PEN_TRIGGERS.includes(trigger) && (trigger !== 'hold' || tools.has(action))
  ? trigger : 'press';
export const normalizePenShortcuts = value => ({
  primary: validAction(value?.primary),
  secondary: validAction(value?.secondary),
  secondarySignal: [8, 16].includes(value?.secondarySignal) ? value.secondarySignal : null,
  primaryInput: ['pointer', 'menu'].includes(value?.primaryInput) ? value.primaryInput : null,
  primaryReleased: value?.primaryReleased === true,
  secondaryReleased: value?.secondaryReleased === true,
  primaryHover: value?.primaryHover === true,
  secondaryHover: value?.secondaryHover === true,
  eraserDetected: value?.eraserDetected === true,
  primaryTrigger: validTrigger(value?.primaryTrigger, value?.primary),
  secondaryTrigger: validTrigger(value?.secondaryTrigger, value?.secondary)
});

// A barrel button has a standard signal. Some drivers expose an additional
// button as Back or Forward. Only accept those signals from a pen pointer.
// The eraser end (32) is a separate input and is never treated as a button.
const signals = [[2, 2], [8, 3], [16, 4]];
export const createPenShortcutTracker = () => {
  let pointerId, previous = 0;
  const reset = () => { pointerId = undefined; previous = 0; };
  return {
    reset,
    read(event) {
      if (event.pointerType !== 'pen' || event.isPrimary === false) return null;
      if (pointerId !== event.pointerId) { reset(); pointerId = event.pointerId; }
      const pressed = event.buttons & 26;
      const newlyPressed = pressed & ~previous;
      const released = previous & ~pressed;
      previous = pressed;
      const signal = (event.button === 5 || (event.buttons & 32)) ? null :
        signals.find(([mask, button]) => (newlyPressed & mask) &&
          (event.button === button || event.button === -1 ||
            (mask === 2 && event.type === 'pointerdown' && event.button === 0)))?.[0] ?? null;
      return { signal, released, eraser: event.button === 5 || Boolean(event.buttons & 32),
        hover: !(event.buttons & 1) && !(event.pressure > 0) };
    }
  };
};

export const isPenContextClick = event => event.pointerType === 'pen' && event.button === 2;
export const isMouseContextClick = event => event.button === 2 && (!event.pointerType || event.pointerType === 'mouse');

// Timers only run for an assigned long press. All other gestures use observed
// edges. Double clicks consume both presses without also firing a single click.
export const createPenButtonGesture = ({ now = Date.now, schedule = setTimeout, cancel = clearTimeout } = {}) => {
  let press, lastClick;
  const reset = () => {
    if (press?.timer !== undefined) cancel(press.timer);
    if (press?.trigger === 'hold') press.restore();
    press = lastClick = undefined;
  };
  return {
    reset,
    start(key, trigger, run, restore) {
      if (press) reset();
      press = { key, trigger, run, restore, time: now() };
      if (trigger === 'press' || trigger === 'hold') run();
      if (trigger === 'long') press.timer = schedule(run, 500);
    },
    end(key) {
      if (press?.key !== key) return;
      const current = press;
      press = undefined;
      if (current.timer !== undefined) cancel(current.timer);
      const time = now();
      switch (current.trigger) {
        case 'hold': current.restore(); break;
        case 'release': current.run(); break;
        case 'single': if (time - current.time < 500) current.run(); break;
        case 'double':
          if (time - current.time >= 500) { lastClick = undefined; break; }
          if (lastClick?.key === key && current.time - lastClick.time <= 350) {
            lastClick = undefined;
            current.run();
          } else lastClick = { key, time };
          break;
      }
    }
  };
};
