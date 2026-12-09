import { Schema } from 'prosemirror-model';
import { baseTextStyle, cleanTextStyle, readTextRuns, textContentUpdate, textFontFamily } from '../../utils/richText.js';

const formatForDom = style => Object.entries({
  'font-weight': style.bold === undefined ? null : (style.bold ? '700' : '500'),
  'font-style': style.italic === undefined ? null : (style.italic ? 'italic' : 'normal'),
  'text-decoration': style.underline === undefined ? null : (style.underline ? 'underline' : 'none'),
  color: style.color,
  'font-family': style.fontFamily && textFontFamily(style.fontFamily),
  'font-size': style.fontSize && `calc(${style.fontSize}px * var(--bn-text-zoom))`
}).filter(([, value]) => value).map(([key, value]) => `${key}:${value}`).join(';');

export const textSchema = new Schema({
  nodes: {
    doc: { content: 'paragraph+' },
    paragraph: { content: 'text*', toDOM: () => ['div', { dir: 'auto' }, 0], parseDOM: [{ tag: 'div' }, { tag: 'p' }] },
    text: {}
  },
  marks: {
    format: {
      attrs: { style: { default: {} } },
      toDOM: mark => ['span', { 'data-bn-format': JSON.stringify(mark.attrs.style), style: formatForDom(mark.attrs.style) }, 0],
      parseDOM: [{ tag: 'span[data-bn-format]', getAttrs: node => {
        try {
          const style = cleanTextStyle(JSON.parse(node.getAttribute('data-bn-format')));
          return Object.keys(style).length ? { style } : false;
        } catch { return false; }
      } }]
    }
  }
});

export function textDocument(box) {
  const lines = [[]];
  for (const run of readTextRuns(box)) run.text.split('\n').forEach((part, index) => {
    if (index) lines.push([]);
    if (part) lines.at(-1).push(textSchema.text(part, formatMarks(run.style)));
  });
  return textSchema.node('doc', null, lines.map(line => textSchema.node('paragraph', null, line)));
}

function formatMarks(style) {
  return Object.keys(style).length ? [textSchema.marks.format.create({ style })] : [];
}

const styleOf = marks => marks.find(mark => mark.type === textSchema.marks.format)?.attrs.style || {};

export function textDocumentUpdate(box, doc) {
  const parts = [];
  doc.forEach((line, _offset, index) => {
    if (index) parts.push({ text: '\n' });
    line.forEach(node => parts.push({ text: node.text, style: styleOf(node.marks) }));
  });
  return textContentUpdate(box, parts);
}

function selectedText(state) {
  const { from, to } = state.selection;
  const parts = [];
  state.doc.nodesBetween(from, to, (node, pos) => {
    if (node.isText) parts.push({ from: Math.max(from, pos), to: Math.min(to, pos + node.nodeSize), style: styleOf(node.marks) });
  });
  return parts;
}

export function activeTextStyle(state, box) {
  const base = baseTextStyle(box);
  if (state.selection.empty) return { ...base, ...styleOf(state.storedMarks || state.selection.$from.marks()) };
  const styles = selectedText(state).map(part => ({ ...base, ...part.style }));
  if (!styles.length) return base;
  return Object.fromEntries(Object.keys(base).map(key => [key, styles.every(style => style[key] === styles[0][key]) ? styles[0][key] : null]));
}

export function applyTextStyle(state, box, key, value) {
  const base = baseTextStyle(box);
  const setStyle = style => {
    const next = cleanTextStyle({ ...style, [key]: value });
    if (next[key] === base[key]) delete next[key];
    return next;
  };
  const transaction = state.tr;
  if (state.selection.empty) return transaction.setStoredMarks(formatMarks(setStyle(styleOf(state.storedMarks || state.selection.$from.marks()))));
  for (const part of selectedText(state)) {
    transaction.removeMark(part.from, part.to, textSchema.marks.format);
    for (const mark of formatMarks(setStyle(part.style))) transaction.addMark(part.from, part.to, mark);
  }
  return transaction;
}
