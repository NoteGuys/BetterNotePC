import React, { useId, useMemo, useState } from 'react';
import { loadEditorPreferences, saveEditorPreferences } from '../../services/userPreferences.js';
import { useLanguage } from '../../services/i18n.js';
import { PenSetupHelp } from './PenSetupHelp.jsx';
import { usePenButtonTap } from '../../utils/usePenButtonTap.js';
import {
  canHoldPenTool, createPenShortcutTracker, isMouseContextClick, isPenContextClick,
  normalizePenShortcuts, PEN_SHORTCUTS, PEN_TRIGGERS
} from '../../utils/penShortcuts.js';

// The selected model controls the illustration. Actual input still comes
// from the signal test, independently of the physical button layout.
const penModels = [
  { id: 'unspecified' },
  { id: 'slim-2', name: 'Surface Slim Pen 2', top: true, shape: 'slim-2' },
  { id: 'slim-1', name: 'Surface Slim Pen (1st Generation)', top: true, shape: 'slim-1' },
  { id: 'no-clip', name: 'Surface Pen (no clip)', top: true, shape: 'no-clip' },
  { id: 'flat-edge', name: 'Surface Pen (single button on flat edge)', top: true, shape: 'flat-edge' },
  { id: 'two-side', name: 'Surface Pen (two side buttons)', top: true, shape: 'two-side' },
  { id: 'classroom-1', name: 'Microsoft Classroom Pen', shape: 'classroom-1' },
  { id: 'classroom-2', name: 'Microsoft Classroom Pen 2', shape: 'classroom-2' },
  { id: 'business', name: 'Microsoft Business Pen', shape: 'classroom-2' },
  { id: 'pro', name: 'Surface Pro Pen', shape: 'pro' },
];

export const PenShortcutSettings = () => {
  const { t, language } = useLanguage();
  const modelSelectId = useId();
  const penTap = usePenButtonTap();
  const [shortcuts, setShortcuts] = useState(() => normalizePenShortcuts(loadEditorPreferences().penShortcuts));
  const [model, setModel] = useState(() => {
    const saved = loadEditorPreferences().penModel;
    return penModels.find(item => item.id === saved) || penModels[0];
  });
  const [detected, setDetected] = useState(null);
  const [saveFailed, setSaveFailed] = useState(false);
  const tracker = useMemo(createPenShortcutTracker, []);

  const changeModel = event => {
    const selected = penModels.find(item => item.id === event.target.value);
    if (!selected) return;
    if (!saveEditorPreferences({ penModel: selected.id })) { setSaveFailed(true); return; }
    setSaveFailed(false);
    setModel(selected);
    setDetected(null);
    tracker.reset();
  };
  const update = changes => {
    const next = normalizePenShortcuts({ ...shortcuts, ...changes });
    if (!saveEditorPreferences({ penShortcuts: next })) { setSaveFailed(true); return; }
    setSaveFailed(false);
    setShortcuts(next);
  };
  const testButton = event => {
    const input = tracker.read(event);
    if (!input) return;
    const { signal, released, eraser, hover } = input;
    if (eraser) {
      setDetected('penLearnEraser');
      if (!shortcuts.eraserDetected) update({ eraserDetected: true });
    } else if (signal === 2) {
      setDetected('penShortcutDetectedPrimary');
      if (shortcuts.primaryInput !== 'pointer' || hover && !shortcuts.primaryHover) {
        update({ primaryInput: 'pointer', primaryHover: shortcuts.primaryHover || hover });
      }
      event.preventDefault();
    } else if (signal) {
      setDetected('penShortcutDetectedSecondary');
      if (shortcuts.secondarySignal !== signal) {
        update({ secondarySignal: signal, secondaryTrigger: 'press', secondaryReleased: false, secondaryHover: hover });
      } else if (hover && !shortcuts.secondaryHover) update({ secondaryHover: true });
      event.preventDefault();
    } else if (released & 2) {
      setDetected('penLearnReleased');
      if (!shortcuts.primaryReleased) update({ primaryReleased: true });
    } else if (released & (shortcuts.secondarySignal || 0)) {
      setDetected('penLearnReleased');
      if (!shortcuts.secondaryReleased) update({ secondaryReleased: true });
    }
  };
  const learnContextMenu = event => {
    if (isPenContextClick(event.nativeEvent)) {
      event.preventDefault();
      if (shortcuts.primaryInput !== 'pointer') {
        setDetected('penLearnContext');
        if (shortcuts.primaryInput !== 'menu') update({ primaryInput: 'menu', primaryReleased: false, primaryTrigger: 'press' });
      }
    } else if (isMouseContextClick(event.nativeEvent)) setDetected('penLearnMouseOnly');
  };
  const actionSelect = (slot, label, number) => (
    <label className="bn-pen-shortcut-choice">
      <span className="bn-pen-shortcut-label">
        {number && <span className="bn-pen-shortcut-number" aria-hidden="true">{number}</span>}
        {t(label)}
      </span>
      <select value={shortcuts[slot]} onChange={event => update({ [slot]: event.target.value })}>
        {PEN_SHORTCUTS.map(([id, key, fallback]) => <option key={id} value={id}>{t(key, fallback)}</option>)}
      </select>
    </label>
  );

  const triggerSelect = slot => {
    if (!shortcuts[slot + 'Released'] || shortcuts[slot] === 'default') return null;
    return (
      <label className="bn-pen-shortcut-choice">
        <span>{t('penTriggerLabel')}</span>
        <select value={shortcuts[slot + 'Trigger']} onChange={event => update({ [slot + 'Trigger']: event.target.value })}>
          {PEN_TRIGGERS.filter(trigger => trigger !== 'hold' ||
            shortcuts[slot + 'Hover'] && canHoldPenTool(shortcuts[slot]))
            .map(trigger => <option key={trigger} value={trigger}>{t('penTrigger_' + trigger)}</option>)}
        </select>
      </label>
    );
  };

  const showPrimary = !!shortcuts.primaryInput || shortcuts.primary !== 'default';
  const showSecond = !!shortcuts.secondarySignal;
  const showTop = model.id !== 'unspecified' && model.top;
  const sideNumber = showTop ? 2 : 1;
  const textDirection = language === 'ar' ? 'rtl' : 'ltr';

  return (
    <section className="bn-settings-card">
      <h4 className="bn-settings-card-h4">{t('penShortcutTitle')}</h4>
      <div className="bn-pen-model-select">
        <label htmlFor={modelSelectId}>{t('penModelLabel')}</label>
        <div className="bn-pen-model-row" {...penTap}>
          <select id={modelSelectId} value={model.id} onChange={changeModel}>
            {penModels.map(item => <option key={item.id} value={item.id}>{item.name || t('penModelUnspecified')}</option>)}
          </select>
          <PenSetupHelp t={t} />
        </div>
      </div>
      <p className="bn-settings-card-hint">{t('penShortcutHelp')}</p>
      <div className="bn-pen-shortcut-layout" dir="ltr">
        <div className="bn-pen-shortcut-diagram" data-pen-shape={model.shape || 'generic'} aria-hidden="true">
          <div className="bn-pen-shortcut-illustration">
            {showTop && <span className="bn-pen-shortcut-tail" />}
            {showPrimary && <span className="bn-pen-shortcut-barrel-button" />}
            {showSecond && <span className="bn-pen-shortcut-barrel-button bn-pen-shortcut-barrel-button-secondary" />}
          </div>
          {showTop && <span className="bn-pen-shortcut-callout bn-pen-shortcut-callout-tail">1</span>}
          {showPrimary && <span className="bn-pen-shortcut-callout bn-pen-shortcut-callout-side">{sideNumber}</span>}
          {showSecond && <span className="bn-pen-shortcut-callout bn-pen-shortcut-callout-secondary">{sideNumber + Number(showPrimary)}</span>}
        </div>
        {showTop && <div className="bn-pen-shortcut-card" dir={textDirection}>
          <p className="bn-pen-shortcut-label">
            <span className="bn-pen-shortcut-number" aria-hidden="true">1</span>
            {t('penShortcutTop')}
          </p>
          <p className="bn-settings-card-hint">{t('penShortcutTopHelp')}</p>
        </div>}
        {showPrimary && <div className="bn-pen-shortcut-card" dir={textDirection}>
          {actionSelect('primary', 'penShortcutPrimary', sideNumber)}
          {triggerSelect('primary')}
        </div>}
        {showSecond && (
          <div className={showTop && showPrimary ? 'bn-pen-shortcut-card bn-pen-shortcut-extra' : 'bn-pen-shortcut-card'} dir={textDirection}>
            {actionSelect('secondary', 'penShortcutSecondary', sideNumber + Number(showPrimary))}
            {triggerSelect('secondary')}
          </div>
        )}
      </div>
      <div className="bn-pen-shortcut-test" onPointerDown={testButton} onPointerMove={testButton}
        onPointerUp={testButton} onPointerLeave={tracker.reset} onPointerCancel={tracker.reset}
        onContextMenu={learnContextMenu}>
        <strong>{t('penLearnTitle')}</strong>
        <p>{t('penLearnHelp')}</p>
        <div role="status">{t(detected || 'penShortcutWaiting')}</div>
        {shortcuts.eraserDetected && detected !== 'penLearnEraser' && <div>{t('penLearnEraser')}</div>}
      </div>
      {saveFailed && <p role="alert">{t('penShortcutSaveFailed')}</p>}
    </section>
  );
};
