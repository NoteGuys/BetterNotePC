import React, { useRef } from 'react';
import { CircleHelp, X } from 'lucide-react';
import { PEN_TRIGGERS } from '../../utils/penShortcuts.js';

const PenGestureDiagram = ({ contact }) => (
  <svg className="bn-pen-help-diagram" viewBox="0 0 280 148" aria-hidden="true">
    <rect x="10" y="16" width="126" height="116" rx="12" fill="#162439" stroke="#557097" />
    <path d="M21 43H124M21 62H124M21 81H124M21 100H124" stroke="#334965" />
    <path d="M144 115c-10-13-14-23-8-29 4-5 11-4 17 2l12 11-15-33c-4-8-1-14 4-16 6-2 11 2 14 8l11 22c3-7 11-7 16-2 5-4 12-2 16 3 7-3 14 1 16 8l11 43h-77z"
      fill="#b0c8e7" stroke="#7192bd" strokeWidth="2" />
    <g transform={contact ? 'translate(110 62) rotate(29)' : 'translate(130 52) rotate(29)'}>
      <path d="M0 0l15-6h94a6 6 0 010 12H15z" fill="#607caa" stroke="#deebff" strokeWidth="1.5" />
      <rect x="31" y="-4" width="23" height="8" rx="4" fill="#ff646f" />
      <path d="M43-12v-8m-9 11-6-6m23 6 6-6" stroke="#ff646f" strokeWidth="2.5" strokeLinecap="round" />
    </g>
    {contact
      ? <g fill="none" stroke="#ff646f" strokeWidth="2"><circle cx="110" cy="62" r="9" /><circle cx="110" cy="62" r="16" opacity=".55" /></g>
      : <g fill="none" stroke="#8dbbff" strokeWidth="2"><circle cx="104" cy="70" r="9" strokeDasharray="3 4" /><path d="M111 65l12-9" strokeDasharray="3 4" /></g>}
  </svg>
);

export const PenSetupHelp = ({ t }) => {
  const dialog = useRef(null);
  const opener = useRef(null);

  return (
    <>
      <button type="button" ref={opener} className="bn-pen-help-button" onClick={() => dialog.current.showModal()}>
        <CircleHelp size={16} />{t('penSetupTitle')}
      </button>
      <dialog ref={dialog} className="bn-pen-help-dialog" aria-label={t('penSetupTitle')}
        onClose={() => opener.current?.focus()} onCancel={event => event.stopPropagation()}
        onClick={event => event.stopPropagation()} onKeyDown={event => event.stopPropagation()}>
        <header className="bn-pen-help-header">
          <h3>{t('penSetupTitle')}</h3>
          <button type="button" className="bn-pen-help-button" aria-label={t('close')} onClick={() => dialog.current.close()}><X size={18} /></button>
        </header>
        <div className="bn-pen-help-body">
          <div className="bn-pen-help-steps">
            <section>
              <PenGestureDiagram contact={false} />
              <h4>{t('penSetupHoverTitle')}</h4>
              <p>{t('penSetupHoverText')}</p>
            </section>
            <section>
              <PenGestureDiagram contact />
              <h4>{t('penSetupTapTitle')}</h4>
              <p>{t('penSetupTapText')}</p>
            </section>
          </div>
          <h4>{t('penTriggerLabel')}</h4>
          <dl className="bn-pen-help-triggers">
            {PEN_TRIGGERS.map(trigger => <div key={trigger}>
              <dt>{t('penTrigger_' + trigger)}</dt>
              <dd>{t('penSetup_' + trigger)}</dd>
            </div>)}
          </dl>
          <p className="bn-pen-help-note">{t('penSetupLimit')}</p>
        </div>
      </dialog>
    </>
  );
};
