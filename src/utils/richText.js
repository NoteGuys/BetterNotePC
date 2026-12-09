export const TEXT_FONTS = ['Segoe UI', 'Tahoma', 'Arial', 'Times New Roman', 'Consolas'];
export const TEXT_STYLE_KEYS = ['bold', 'italic', 'underline', 'color', 'fontFamily', 'fontSize'];
const fonts = new Set([...TEXT_FONTS, 'Inter', 'Caveat', 'Sarabun', 'Plus Jakarta Sans']);
const color = value => typeof value === 'string' && /^#[\da-fA-F]{6}$/.test(value);
const size = value => Number.isFinite(value) && value > 0 && value <= 4096;

export const cleanTextStyle = (style = {}) => Object.fromEntries(TEXT_STYLE_KEYS.flatMap(key => {
  const value = style?.[key];
  const valid = key === 'color' ? color(value) : key === 'fontFamily' ? fonts.has(value) :
    key === 'fontSize' ? size(value) : typeof value === 'boolean';
  return valid ? [[key, value]] : [];
}));

export const baseTextStyle = box => ({
  bold: false, italic: false, underline: false, color: '#000000', fontFamily: 'Inter', fontSize: 20,
  ...cleanTextStyle(box)
});

export const textFontFamily = family => `"${family}", "Segoe UI", "Leelawadee UI", Tahoma, sans-serif`;
export const textStyleKey = style => TEXT_STYLE_KEYS.map(key => style[key]).join('|');

export function compactTextRuns(parts, base) {
  const runs = [];
  for (const { text, style } of parts) {
    if (typeof text !== 'string' || !text) continue;
    const overrides = Object.fromEntries(Object.entries(cleanTextStyle(style)).filter(([key, value]) => value !== base[key]));
    const previous = runs.at(-1);
    if (previous && textStyleKey(previous.style) === textStyleKey(overrides)) previous.text += text;
    else runs.push({ text, style: overrides });
  }
  return runs;
}

export function readTextRuns(box) {
  const text = typeof box.text === 'string' ? box.text : '';
  const base = baseTextStyle(box);
  if (Array.isArray(box.runs) && box.runs.every(run => typeof run?.text === 'string') &&
      box.runs.map(run => run.text).join('') === text) return compactTextRuns(box.runs, base);
  return text ? [{ text, style: {} }] : [];
}

export function textLines(box) {
  const lines = [[]];
  for (const { text, style } of readTextRuns(box)) {
    text.split('\n').forEach((part, index) => {
      if (index) lines.push([]);
      if (part) lines.at(-1).push({ text: part, style });
    });
  }
  return lines;
}

export function textContentUpdate(box, parts) {
  const runs = compactTextRuns(parts, baseTextStyle(box));
  return { text: runs.map(run => run.text).join(''), runs: runs.some(run => Object.keys(run.style).length) ? runs : undefined };
}

export const scaledText = (box, scale) => {
  const scaleSize = value => Math.max(1, Math.min(4096, value * scale));
  return { ...box, fontSize: scaleSize(baseTextStyle(box).fontSize),
    ...(Array.isArray(box.runs) ? { runs: readTextRuns(box).map(run => run.style.fontSize === undefined ? run :
      { ...run, style: { ...run.style, fontSize: scaleSize(run.style.fontSize) } }) } : {}) };
};

export function textDirection(text, fallback = 'ltr') {
  const firstLetter = text.match(/\p{L}/u)?.[0];
  if (!firstLetter) return fallback;
  return /[\p{Script=Arabic}\p{Script=Hebrew}]/u.test(firstLetter) ? 'rtl' : 'ltr';
}

export const canvasTextFont = style => `${style.italic ? 'italic ' : ''}${style.bold ? '700' : '500'} ${style.fontSize}px ${textFontFamily(style.fontFamily)}`;

// Canvas workers and SVG exports share the same per-line measurements.
export function layoutTextBox(box, context) {
  const base = baseTextStyle(box);
  const defaultHeight = base.fontSize * 1.35;
  let y = 0, width = 0;
  const lines = textLines(box).map(parts => {
    const direction = textDirection(parts.map(part => part.text).join(''));
    const line = direction === 'rtl' ? [...parts].reverse() : parts;
    let x = 0, ascent = base.fontSize * .95, descent = defaultHeight - ascent;
    const runs = line.map(part => {
      const style = { ...base, ...part.style };
      if (context) context.font = canvasTextFont(style);
      const metrics = context?.measureText(part.text);
      const runWidth = metrics?.width ?? Array.from(part.text).length * style.fontSize;
      const fontAscent = metrics?.fontBoundingBoxAscent ?? style.fontSize * .95;
      const fontDescent = metrics?.fontBoundingBoxDescent ?? style.fontSize * .3;
      const leading = Math.max(0, style.fontSize * 1.35 - fontAscent - fontDescent) / 2;
      ascent = Math.max(ascent, fontAscent + leading);
      descent = Math.max(descent, fontDescent + leading);
      const run = { ...part, style, width: runWidth, x, direction: textDirection(part.text, direction) };
      x += runWidth;
      return run;
    });
    const baseline = y + ascent;
    width = Math.max(width, x);
    y += ascent + descent;
    return { runs, baseline };
  });
  return { lines, width, height: y };
}

export function drawFormattedText(context, box) {
  context.save();
  const { lines } = layoutTextBox(box, context);
  context.textBaseline = 'alphabetic';
  context.textAlign = 'left';
  for (const { runs, baseline } of lines) for (const { text, x, width, style, direction } of runs) {
    const left = box.x + 4 + x, y = box.y + 4 + baseline;
    context.font = canvasTextFont(style);
    context.fillStyle = style.color;
    context.direction = direction;
    context.fillText(text, left, y);
    if (style.underline) context.fillRect(left, y + style.fontSize * .1, width, Math.max(1, style.fontSize / 16));
  }
  context.restore();
}
