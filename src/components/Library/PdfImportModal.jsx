import React, { useState, useRef } from 'react';
import { X, FileUp, FileText, AlertCircle, Loader2, Plus, Trash2 } from 'lucide-react';
import { importPdfAsNotebook } from '../../services/pdfService';
import { useLanguage } from '../../services/i18n';
import { usePenButtonTap } from '../../utils/usePenButtonTap';
import './PdfImportModal.css';

async function isSamePdf(left, right, isCurrent) {
  if (left === right) return true;

  // Different PDFs can share a name and size. Read matching candidates in
  // chunks so the duplicate check never needs to load two whole PDFs.
  const chunkSize = 1024 * 1024;
  try {
    for (let offset = 0; offset < left.size; offset += chunkSize) {
      if (!isCurrent()) return false;
      const end = offset + chunkSize;
      const [a, b] = await Promise.all([left.slice(offset, end).arrayBuffer(), right.slice(offset, end).arrayBuffer()]);
      const other = new Uint8Array(b);
      if (new Uint8Array(a).some((byte, index) => byte !== other[index])) return false;
    }
    return true;
  } catch {
    // Keep unreadable selections so the importer can report a file error.
    return false;
  }
}

export const PdfImportModal = ({ isOpen, onClose, onImportSuccess, currentFolderId }) => {
  const { t } = useLanguage();
  const [dragActive, setDragActive] = useState(false);
  const [selectedFiles, setSelectedFiles] = useState([]);
  const [isSelecting, setIsSelecting] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [currentImportIndex, setCurrentImportIndex] = useState(0);
  const [currentFileName, setCurrentFileName] = useState('');
  const [pageProgress, setPageProgress] = useState({ current: 0, total: 0 });
  const [errorMsg, setErrorMsg] = useState('');
  const fileInputRef = useRef(null);
  const selection = useRef({ files: [], pending: 0 });
  const importing = useRef(false);
  const penTap = usePenButtonTap();

  if (!isOpen) return null;

  const handleDrag = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === 'dragenter' || e.type === 'dragover') {
      setDragActive(true);
    } else if (e.type === 'dragleave') {
      setDragActive(false);
    }
  };

  const updateSelection = files => {
    selection.current.files = files;
    setSelectedFiles(files);
  };

  const resetSelection = files => {
    selection.current = { files, pending: 0 };
    setIsSelecting(false);
    setSelectedFiles(files);
  };

  const addValidPdfFiles = files => {
    if (importing.current) return;
    const pdfs = files.filter(file => file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf'));
    const session = selection.current;
    const isCurrent = () => session === selection.current;
    session.pending++;
    setIsSelecting(true);

    // Compare against both the current list and files accepted in this batch.
    session.queue = (session.queue || Promise.resolve()).then(async () => {
      const added = [];
      for (const file of pdfs) {
        let duplicate = false;
        const candidates = [...session.files, ...added].filter(existing => existing.name === file.name && existing.size === file.size);
        for (const existing of candidates) {
          if (await isSamePdf(existing, file, isCurrent) && (session.files.includes(existing) || added.includes(existing))) {
            duplicate = true;
            break;
          }
          if (!isCurrent()) return;
        }
        if (!duplicate) added.push(file);
      }
      if (!isCurrent()) return;
      if (added.length) {
        updateSelection([...session.files, ...added]);
        setErrorMsg('');
      } else if (pdfs.length < files.length) {
        setErrorMsg(t('pdfErrorInvalid', 'กรุณาเลือกไฟล์เอกสาร .pdf เท่านั้น'));
      }
    }).finally(() => {
      session.pending--;
      if (isCurrent() && !session.pending) setIsSelecting(false);
    });
  };

  const handleDrop = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      addValidPdfFiles(Array.from(e.dataTransfer.files));
    }
  };

  const handleFileChange = (e) => {
    if (e.target.files && e.target.files.length > 0) {
      addValidPdfFiles(Array.from(e.target.files));
    }
    // Reset file input value so re-selecting the same file triggers onChange
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleRemoveFile = (indexToRemove) => {
    const file = selectedFiles[indexToRemove];
    updateSelection(selection.current.files.filter(existing => existing !== file));
  };

  const handleClearAll = () => {
    resetSelection([]);
    setErrorMsg('');
  };

  const handleClose = () => {
    if (importing.current) return;
    resetSelection(selection.current.files);
    onClose();
  };

  const handleStartImport = async () => {
    const { files, pending } = selection.current;
    if (!files.length || pending || importing.current) return;

    importing.current = true;
    setIsProcessing(true);
    setErrorMsg('');
    const importedNotebooks = [];

    try {
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        setCurrentImportIndex(i);
        setCurrentFileName(file.name);
        setPageProgress({ current: 0, total: 0 });

        const notebook = await importPdfAsNotebook(file, currentFolderId, (current, total) => {
          setPageProgress({ current, total });
        });
        importedNotebooks.push(notebook);
      }
    } catch (err) {
      console.error('Batch PDF Import error:', err);
      updateSelection(files.slice(importedNotebooks.length));
      if (importedNotebooks.length) onImportSuccess(importedNotebooks, { open: false });
      const failedFile = files[importedNotebooks.length];
      const reason = err?.message || t('pdfErrorCorrupt', 'ไฟล์อาจเสียหายหรือไม่รองรับ');
      setErrorMsg(t('pdfErrorGeneric', 'เกิดข้อผิดพลาดในการนำเข้า PDF: {error}', { error: `${failedFile.name} · ${reason}` }));
      return;
    } finally {
      importing.current = false;
      setIsProcessing(false);
    }

    updateSelection([]);
    onImportSuccess(importedNotebooks);
    onClose();
  };

  const totalSizeMb = (selectedFiles.reduce((acc, f) => acc + f.size, 0) / (1024 * 1024)).toFixed(2);
  const selectedSummary = t(selectedFiles.length === 1 ? 'pdfSelectedSingle' : 'pdfSelectedCount',
    'Selected {count} files ({size} MB)', { count: selectedFiles.length, size: totalSizeMb });

  return (
    <div className="bn-modal-backdrop" onClick={!isProcessing ? handleClose : undefined}>
      <div className="bn-modal-content bn-pdf-import-dialog" onClick={(e) => e.stopPropagation()} {...penTap}>
        <div className="bn-modal-header">
          <div>
            <h2 className="bn-modal-title">{t('pdfImportTitle', 'นำเข้าไฟล์เอกสาร PDF')}</h2>
            <p className="bn-modal-subtitle">
              {t('pdfImportSubtitle', 'แปลงหน้า PDF เป็นสมุดบันทึก รองรับการเลือกและอัพโหลดพร้อมกันหลายไฟล์')}
            </p>
          </div>
          <button className="bn-modal-close-btn" onClick={handleClose} disabled={isProcessing} title={t('close', 'ปิด')}>
            <X size={20} />
          </button>
        </div>

        <div className="bn-modal-body">
          {/* Hidden File Input supporting multiple files */}
          <input 
            type="file" 
            ref={fileInputRef} 
            multiple
            accept=".pdf,application/pdf" 
            style={{ display: 'none' }} 
            onChange={handleFileChange} 
          />

          {/* Dropzone */}
          <div 
            className={`bn-dropzone ${dragActive ? 'bn-dropzone-active' : ''} ${selectedFiles.length > 0 ? 'bn-dropzone-has-file' : ''}`}
            onDragEnter={handleDrag}
            onDragLeave={handleDrag}
            onDragOver={handleDrag}
            onDrop={handleDrop}
            onClick={() => !isProcessing && fileInputRef.current?.click()}
            style={{ padding: selectedFiles.length > 0 ? '20px' : '36px 20px', cursor: isProcessing ? 'default' : 'pointer' }}
          >
            <div className="bn-dropzone-placeholder flex flex-col items-center">
              <FileUp size={40} className="text-blue-400 mb-2" />
              <span className="font-semibold text-sm text-zinc-100 text-center">
                {t('pdfDragDropHint', 'ลากไฟล์ PDF หลายๆ ไฟล์มาวางที่นี่ หรือคลิกเพื่อเลือกไฟล์')}
              </span>
              <span className="text-xs text-zinc-400 mt-1 text-center">
                {t('pdfDropSubhint', 'รองรับการเลือกพร้อมกันหลายไฟล์ (.pdf) เรนเดอร์คมชัดระดับ Hi-DPI')}
              </span>
            </div>
          </div>

          {/* Selected Files List */}
          {selectedFiles.length > 0 && (
            <div className="bn-pdf-import-selection">
              <div className="bn-pdf-import-selection-header">
                <span className="bn-pdf-import-summary" role="status">{selectedSummary}</span>
                {!isProcessing && (
                  <div className="bn-pdf-import-actions">
                    <button type="button" onClick={() => fileInputRef.current?.click()}>
                      <Plus size={15} aria-hidden="true" />
                      {t('pdfAddMore', 'เพิ่มไฟล์อีก')}
                    </button>
                    <button type="button" className="bn-pdf-import-remove" onClick={handleClearAll}>
                      <Trash2 size={14} aria-hidden="true" />
                      {t('pdfClearAll', 'ล้างทั้งหมด')}
                    </button>
                  </div>
                )}
              </div>

              <ul className="bn-pdf-import-files" aria-label={selectedSummary}>
                {selectedFiles.map((file, idx) => (
                  <li key={`${file.name}-${idx}`} className="bn-pdf-import-file">
                    <span className="bn-pdf-import-file-icon" aria-hidden="true"><FileText size={14} /></span>
                    <div className="bn-pdf-import-file-details">
                      <bdi className="bn-pdf-import-file-name" title={file.name}>{file.name}</bdi>
                      <span className="bn-pdf-import-file-size" dir="ltr">{(file.size / (1024 * 1024)).toFixed(2)} MB</span>
                    </div>

                    {!isProcessing && (
                      <button
                        type="button"
                        className="bn-pdf-import-file-remove bn-pdf-import-remove"
                        onClick={() => handleRemoveFile(idx)}
                        title={t('pdfRemoveFile', 'ลบไฟล์นี้ออก')}
                        aria-label={t('pdfRemoveFileNamed', 'Remove {name}', { name: file.name })}
                      >
                        <X size={15} aria-hidden="true" />
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Progress Indicator */}
          {isProcessing && (
            <div className="bn-import-progress-box mt-4 p-3 bg-blue-950/20 border border-blue-900/40 rounded-xl">
              <div className="flex items-center justify-between text-xs text-zinc-200 mb-1">
                <span className="flex items-center gap-1.5 font-medium text-blue-400">
                  <Loader2 size={14} className="animate-spin text-blue-400" />
                  {t('pdfImportingItem', 'กำลังนำเข้าไฟล์ที่ {current} จาก {total}', { current: currentImportIndex + 1, total: selectedFiles.length })}
                </span>
                <span className="font-mono text-zinc-400">
                  {t('pdfPageProgress', 'หน้า {current} จาก {total}', { current: pageProgress.current, total: pageProgress.total })}
                </span>
              </div>
              <div className="text-[11px] text-zinc-400 truncate mb-2">
                📄 {currentFileName}
              </div>
              <div className="bn-progress-bar-bg">
                <div 
                  className="bn-progress-bar-fill"
                  style={{ width: `${pageProgress.total ? (pageProgress.current / pageProgress.total) * 100 : 0}%` }}
                ></div>
              </div>
            </div>
          )}

          {errorMsg && (
            <div className="bn-alert bn-alert-error mt-3">
              <AlertCircle size={18} />
              <span>{errorMsg}</span>
            </div>
          )}
        </div>

        <div className="bn-modal-footer bn-pdf-import-footer">
          <button className="bn-btn-secondary" onClick={handleClose} disabled={isProcessing}>
            {t('cancel', 'ยกเลิก')}
          </button>
          <button 
            className="bn-btn-primary"
            onClick={handleStartImport}
            disabled={selectedFiles.length === 0 || isSelecting || isProcessing}
          >
            {isProcessing ? (
              <>
                <Loader2 size={16} className="animate-spin" />
                <span>{t('pdfImportingBtn', 'กำลังนำเข้า {current}/{total}...', { current: currentImportIndex + 1, total: selectedFiles.length })}</span>
              </>
            ) : (
              <>
                <FileText size={16} />
                <span>
                  {selectedFiles.length > 0 
                    ? t(selectedFiles.length === 1 ? 'pdfStartImportSingle' : 'pdfStartImportCount',
                      'เริ่มนำเข้า PDF ({count} ไฟล์)', { count: selectedFiles.length })
                    : t('pdfStartImport', 'เริ่มนำเข้า PDF')}
                </span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
