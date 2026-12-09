import React, { useLayoutEffect, useRef, useState } from 'react';
import { Bold, Italic, Underline, Palette, ChevronDown, Trash2 } from 'lucide-react';
import { EditorState, TextSelection } from 'prosemirror-state';
import { EditorView } from 'prosemirror-view';
import { keymap } from 'prosemirror-keymap';
import { baseKeymap, splitBlockKeepMarks } from 'prosemirror-commands';
import { ColorWheelPicker } from '../Common/ColorWheelPicker';
import { ViewportPopover } from '../Common/ViewportPopover';
import { usePenButtonTap } from '../../utils/usePenButtonTap.js';
import { TEXT_FONTS, baseTextStyle } from '../../utils/richText.js';
import { activeTextStyle, applyTextStyle, textDocument, textDocumentUpdate } from './textEditorModel.js';

const toggles = [['bold', Bold], ['italic', Italic], ['underline', Underline]];
const sizes = [10, 12, 14, 16, 18, 20, 24, 28, 32, 40, 48, 64, 80, 96];
const colors = ['#000000', '#ffffff', '#334155', '#2563eb', '#0891b2', '#16a34a', '#ca8a04', '#ea580c', '#dc2626', '#9333ea'];
const wheelInput = '.bn-color-wheel input[type="color"]';
const isHexColor = value => /^#[\da-f]{6}$/i.test(value);
const stop = event => event.stopPropagation();

export default function RichTextEditor({ box, initialPoint, onChange, onClose, onDelete, onUndo, onRedo, t }) {
  const mount = useRef(null), view = useRef(null), drag = useRef(null);
  const latest = useRef(null);
  latest.current = { box, onChange, onClose, onUndo, onRedo };
  const [style, setStyle] = useState(() => baseTextStyle(box));
  const [menu, setMenu] = useState(null);
  const [sizeInput, setSizeInput] = useState('');
  const [colorInput, setColorInput] = useState('');
  const menuRef = useRef(null);
  menuRef.current = menu;
  const penTap = usePenButtonTap(`button, ${wheelInput}`, wheelInput);

  useLayoutEffect(() => {
    const shortcut = key => () => {
      const editor = view.current;
      const current = activeTextStyle(editor.state, latest.current.box);
      editor.dispatch(applyTextStyle(editor.state, latest.current.box, key, current[key] !== true));
      return true;
    };
    const history = key => () => { latest.current[key]?.(); return true; };
    const editor = new EditorView(mount.current, {
      state: EditorState.create({ doc: textDocument(latest.current.box), plugins: [
        keymap({ 'Mod-b': shortcut('bold'), 'Mod-i': shortcut('italic'), 'Mod-u': shortcut('underline'),
          'Mod-z': history('onUndo'), 'Mod-Shift-z': history('onRedo'), 'Mod-y': history('onRedo'),
          Enter: splitBlockKeepMarks, 'Shift-Enter': splitBlockKeepMarks,
          Escape: () => {
            if (menuRef.current) setMenu(null);
            else latest.current.onClose();
            return true;
          } }), keymap(baseKeymap)
      ] }),
      attributes: { class: 'bn-text-input', 'aria-label': t('typeTextHere'), 'data-placeholder': t('typeTextHere'), role: 'textbox', 'aria-multiline': 'true', spellcheck: 'false' },
      handleDOMEvents: { paste(instance, event) {
        event.preventDefault();
        const text = event.clipboardData?.getData('text/plain');
        if (!text || instance.composing) return true;
        const transaction = instance.state.tr;
        const lines = text.replace(/\r\n?/g, '\n').split('\n');
        const marks = instance.state.storedMarks || instance.state.selection.$from.marks();
        transaction.deleteSelection();
        lines.forEach((line, index) => {
          if (index) transaction.split(transaction.selection.from);
          transaction.setStoredMarks(marks);
          if (line) transaction.insertText(line);
        });
        instance.dispatch(transaction);
        return true;
      }, drop(_instance, event) { event.preventDefault(); return true; } },
      dispatchTransaction(transaction) {
        const state = this.state.apply(transaction);
        this.updateState(state);
        setStyle(activeTextStyle(state, latest.current.box));
        if (transaction.docChanged) latest.current.onChange(textDocumentUpdate(latest.current.box, state.doc));
      }
    });
    view.current = editor;
    const pos = initialPoint && editor.posAtCoords(initialPoint)?.pos;
    if (Number.isInteger(pos)) {
      const point = editor.state.doc.resolve(pos);
      editor.dispatch(editor.state.tr.setSelection(TextSelection.between(point, point)));
    } else editor.dispatch(editor.state.tr.setSelection(TextSelection.atEnd(editor.state.doc)));
    editor.focus();
    return () => { view.current = null; editor.destroy(); };
  }, []);

  useLayoutEffect(() => {
    const editor = view.current, doc = textDocument(box);
    if (editor.composing || editor.state.doc.eq(doc)) return;
    const { anchor, head } = editor.state.selection;
    const transaction = editor.state.tr.replaceWith(0, editor.state.doc.content.size, doc.content);
    const resolve = value => transaction.doc.resolve(Math.min(value, transaction.doc.content.size));
    editor.updateState(editor.state.apply(transaction.setSelection(TextSelection.between(resolve(anchor), resolve(head)))));
    setStyle(activeTextStyle(editor.state, box));
  }, [box]);

  const apply = (key, value) => {
    const editor = view.current;
    if (!editor || editor.composing) return;
    editor.dispatch(applyTextStyle(editor.state, box, key, value));
    setMenu(null);
    editor.focus();
  };
  const toggleMenu = key => {
    if (key === 'fontSize') setSizeInput(style.fontSize == null ? '' : String(Math.round(style.fontSize * 100) / 100));
    if (key === 'color') setColorInput(style.color || '');
    setMenu(menu === key ? null : key);
  };
  const applyCustom = event => {
    event.preventDefault();
    if (menu === 'fontSize') {
      const value = Number(sizeInput);
      if (value >= 8 && value <= 144) apply(menu, value);
    } else if (isHexColor(colorInput)) apply(menu, colorInput.toLowerCase());
  };
  const selectAt = (event, anchor) => {
    const editor = view.current;
    const position = editor.posAtCoords({ left: event.clientX, top: event.clientY })?.pos;
    if (position == null || editor.composing) return;
    const resolve = pos => editor.state.doc.resolve(pos);
    editor.dispatch(editor.state.tr.setSelection(TextSelection.between(resolve(anchor ?? position), resolve(position))));
    return position;
  };
  const startSelection = event => {
    if (event.pointerType === 'mouse' || event.button !== 0 || !event.isPrimary) return;
    view.current.focus();
    const anchor = selectAt(event);
    if (anchor == null) return;
    event.preventDefault();
    drag.current = { anchor, id: event.pointerId };
    try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* Synthetic pointers have no native capture. */ }
  };
  const endSelection = event => {
    if (drag.current?.id === event.pointerId) selectAt(event, drag.current.anchor);
    drag.current = null;
  };

  return <>
    <div ref={mount} className="bn-text-editable" onPointerDown={startSelection}
      onPointerMove={event => { if (drag.current?.id === event.pointerId) selectAt(event, drag.current.anchor); }}
      onPointerUp={endSelection} onPointerCancel={() => { drag.current = null; }}
      onLostPointerCapture={() => { drag.current = null; }}
      onPaste={stop} onKeyDown={stop} />
    <ViewportPopover align="start" onDismiss={onClose} restoreFocusOnEscape={false} keepAnchorVisible>
      <div className="bn-text-toolbar" role="toolbar" aria-label={t('textFormatToolbar')} {...penTap}
        onMouseDown={event => { if (event.target.closest('button')) event.preventDefault(); }}
        onPointerDown={stop} onTouchStart={stop} onTouchMove={stop} onTouchEnd={stop} onPaste={stop}
        onKeyDown={event => {
          if (event.key === 'Escape') {
            event.stopPropagation();
            if (menu) { setMenu(null); view.current?.focus(); }
            else onClose();
          }
        }}>
        <div className="bn-text-toolbar-controls">
          {toggles.map(([key, Icon]) => <button key={key} type="button" aria-label={t('textFormat_' + key)}
            title={t('textFormat_' + key)} aria-pressed={style[key] ?? 'mixed'} onClick={() => apply(key, style[key] !== true)}><Icon size={17} /></button>)}
          {['color', 'fontFamily', 'fontSize'].map(key => <button key={key} type="button" aria-label={t('textFormat_' + key)}
            title={t('textFormat_' + key)} aria-expanded={menu === key} onClick={() => toggleMenu(key)}>
            {key === 'color' ? <Palette size={17} style={{ color: style.color || undefined }} /> :
              <span>{style[key] ?? '—'}</span>}<ChevronDown size={11} />
          </button>)}
          <button type="button" className="bn-text-toolbar-delete" title={t('delete')} aria-label={t('delete')} onClick={onDelete}><Trash2 size={16} /></button>
        </div>
        {menu && <div className={`bn-text-format-options bn-text-format-${menu}`} role="group" aria-label={t('textFormat_' + menu)}>
          {(menu === 'color' ? colors : menu === 'fontFamily' ? ['Inter', ...TEXT_FONTS] : sizes).map(value => <button key={value}
            type="button" aria-pressed={style[menu] === value} aria-label={String(value)} title={String(value)}
            onClick={() => apply(menu, value)}>{menu === 'color' ? <span className="bn-text-color-swatch" style={{ background: value }} /> : value}</button>)}
          {menu !== 'fontFamily' && <form className="bn-text-format-custom" onSubmit={applyCustom}>
            {menu === 'color' ? <>
              <ColorWheelPicker value={isHexColor(colorInput) ? colorInput.toLowerCase() : style.color || baseTextStyle(box).color}
                onChange={setColorInput} label={t('chooseColorWheel')} />
              <input type="text" aria-label={t('textFormat_hex')} placeholder="#RRGGBB" dir="ltr"
                value={colorInput} onChange={event => setColorInput(event.target.value)} maxLength={7} pattern="#[0-9a-fA-F]{6}" required />
            </> :
              <input type="number" aria-label={t('textFormat_fontSize')} value={sizeInput}
                min="8" max="144" step="any" onChange={event => setSizeInput(event.target.value)} required />}
            <button type="submit">{t('textFormat_apply')}</button>
          </form>}
        </div>}
      </div>
    </ViewportPopover>
  </>;
}
