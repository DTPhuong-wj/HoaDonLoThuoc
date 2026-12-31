import React, { useState, useEffect, useRef } from 'react';
import { X, Package, CheckCircle2, Circle, AlertCircle, Plus, Trash2 } from 'lucide-react';
import type { Batch, LabelColor } from '../../types/pharmacy';
import { formatDateVN, getTodayDateString } from '../../utils/formatters';
import { cleanLotText, formatDateInput, maskDateTyping, parseDateInput } from '../../utils/lotFields';

interface BatchFormModalProps {
  isOpen: boolean;
  batchToEdit?: Batch | null;
  onSave: (data: {
    batchNumber: string;
    batchNames: string[];
    labelColor: LabelColor;
    importDate: string;
  }) => Promise<void>;
  onClose: () => void;
}

export const BatchFormModal: React.FC<BatchFormModalProps> = ({
  isOpen,
  batchToEdit,
  onSave,
  onClose,
}) => {
  const [batchNumber, setBatchNumber] = useState('');
  // Danh sách các tên   tách riêng (mỗi tên 1 ô)
  const [medicineNames, setMedicineNames] = useState<string[]>(['']);
  const [labelColor, setLabelColor] = useState<LabelColor>('green');
  const [importDate, setImportDate] = useState(getTodayDateString());
  const [dateText, setDateText] = useState(formatDateVN(getTodayDateString()));
  const [dateTouched, setDateTouched] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const submitting = useRef(false);
  const dateComposing = useRef(false);
  const manualDateSlashes = useRef(false);

  useEffect(() => {
    manualDateSlashes.current = false;
    setDateTouched(false);
    setDateText(formatDateVN(batchToEdit?.importDate || getTodayDateString()));
    if (batchToEdit) {
      setBatchNumber(batchToEdit.batchNumber);
      setMedicineNames([batchToEdit.batchName]);
      setLabelColor(batchToEdit.labelColor || 'green');
      setImportDate(batchToEdit.importDate || getTodayDateString());
      setError(null);
    } else {
      setBatchNumber('');
      setMedicineNames(['']);
      setLabelColor('green');
      setImportDate(getTodayDateString());
      setError(null);
    }
  }, [batchToEdit, isOpen]);

  if (!isOpen) return null;

  const updateDateText = (value: string) => {
    setDateText(value);
    setDateTouched(false);
    setImportDate(parseDateInput(value) || '');
    if (error) setError(null);
  };

  const handleDateTyping = (input: HTMLInputElement, explicitSlash = false, deleting = false) => {
    let value = input.value;
    // Không thêm dấu thứ hai nếu người dùng gõ / ngay sau dấu đã tự chèn.
    if (explicitSlash && /\/{2,}/.test(value)) {
      value = value.replace(/\/{2,}/g, '/');
      explicitSlash = false;
    }
    const slashCount = (value.match(/\//g) || []).length;
    const previousCount = (dateText.match(/\//g) || []).length;
    if (explicitSlash || slashCount > previousCount) manualDateSlashes.current = true;
    if (!value.includes('/')) manualDateSlashes.current = false;
    const formatted = manualDateSlashes.current ? value : maskDateTyping(value, deleting);
    if (formatted !== input.value) {
      const digitsBeforeCaret = value.slice(0, input.selectionStart ?? value.length).replace(/\D/g, '').length;
      let caret = 0;
      let digitsSeen = 0;
      while (caret < formatted.length && digitsSeen < digitsBeforeCaret) {
        if (/\d/.test(formatted[caret])) digitsSeen++;
        caret++;
      }
      if (input.selectionStart === input.value.length) caret = formatted.length;
      window.requestAnimationFrame(() => {
        if (document.activeElement === input && input.value === formatted) input.setSelectionRange(caret, caret);
      });
    }
    updateDateText(formatted);
  };

  // Thêm một ô tên   mới
  const handleAddMedicineRow = () => {
    setMedicineNames((prev) => [...prev, '']);
  };

  // Cập nhật tên   tại dòng index
  const handleMedicineChange = (index: number, value: string) => {
    setMedicineNames((prev) => {
      const updated = [...prev];
      updated[index] = value;
      return updated;
    });
    if (error) setError(null);
  };

  // Xóa một ô tên  
  const handleRemoveMedicineRow = (index: number) => {
    if (medicineNames.length <= 1) {
      setMedicineNames(['']);
      return;
    }
    setMedicineNames((prev) => prev.filter((_, i) => i !== index));
  };

  // Hỗ trợ người dùng dán danh sách nhiều tên   cách nhau bằng xuống dòng hoặc phẩy
  const handlePasteMedicine = (index: number, e: React.ClipboardEvent<HTMLInputElement>) => {
    const text = e.clipboardData.getData('text');
    if (text.includes('\n') || text.includes(',')) {
      e.preventDefault();
      const items = text
        .split(/[\n,]+/)
        .map((s) => s.trim())
        .filter(Boolean);

      if (items.length > 0) {
        setMedicineNames((prev) => {
          const updated = [...prev];
          updated.splice(index, 1, ...items);
          return updated;
        });
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting.current) return;

    if (!batchNumber.trim()) {
      setError('Vui lòng nhập Lô');
      return;
    }

    const validNames = medicineNames.map(cleanLotText).filter((n) => n.length > 0);
    if (validNames.length === 0) {
      setError('Vui lòng nhập ít nhất 1 Tên');
      return;
    }

    const validDate = parseDateInput(dateText);
    if (!validDate) {
      setDateTouched(true);
      setError('Vui lòng nhập Hạn sử dụng hợp lệ theo định dạng DD/MM/YYYY');
      return;
    }

    submitting.current = true;
    setSaving(true);
    try { await onSave({
      batchNumber: cleanLotText(batchNumber),
      batchNames: validNames,
      labelColor,
      importDate: validDate,
    }); } finally { submitting.current = false; setSaving(false); }
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-3xl max-w-lg w-full shadow-2xl border border-slate-100 overflow-hidden transform transition-all animate-in fade-in zoom-in-95 duration-150">
        {/* Header */}
        <div className="px-6 py-5 bg-gradient-to-r from-emerald-800 to-teal-800 text-white flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-white/10 flex items-center justify-center text-white">
              <Package size={20} />
            </div>
            <div>
              <h3 className="text-base sm:text-lg font-bold">
                {batchToEdit ? 'Chỉnh sửa dòng ' : 'Thêm Lô  Mới'}
              </h3>
              <p className="text-xs text-emerald-100">
                {batchToEdit
                  ? 'Cập nhật thông tin dòng '
                  : 'Tên được tách riêng từng dòng trên Sheet để dễ quản lý'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl text-emerald-200 hover:text-white hover:bg-white/10 transition-colors"
          >
            <X size={20} />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          {batchToEdit?.textWarning && <p className="text-xs text-amber-800 bg-amber-50 p-3 rounded-xl">{batchToEdit.textWarning}</p>}
          {error && (
            <div className="p-3.5 bg-rose-50 border border-rose-200 rounded-2xl flex items-center gap-2.5 text-xs text-rose-700">
              <AlertCircle size={16} className="shrink-0 text-rose-600" />
              <span>{error}</span>
            </div>
          )}

          {/* 1. Lô   */}
          <div className="space-y-1.5">
            <label className="text-xs font-bold text-slate-700 flex items-center gap-1">
              <span>Lô</span>
              <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              value={batchNumber}
              onChange={(e) => {
                setBatchNumber(e.target.value);
                if (error) setError(null);
              }}
              placeholder="Ví dụ: LO-DHG-01, LO-2026-02..."
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 text-xs sm:text-sm font-mono font-semibold"
              autoFocus
            />
          </div>

          {/* 2. Danh sách Tên   (TÁCH RIÊNG TỪNG CÁI ĐỂ LƯU TỪNG DÒNG TRÊN SHEET) */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold text-slate-700 flex items-center gap-1">
                <span>Tên (tách riêng từng dòng)</span>
                <span className="text-rose-500">*</span>
              </label>
              {!batchToEdit && (
                <button
                  type="button"
                  onClick={handleAddMedicineRow}
                  className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 hover:text-emerald-800 hover:underline"
                >
                  <Plus size={14} />
                  <span>+ Thêm tên</span>
                </button>
              )}
            </div>

            <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
              {medicineNames.map((name, index) => (
                <div key={index} className="flex items-center gap-2">
                  <span className="w-6 text-center text-xs font-mono font-bold text-slate-400">
                    {index + 1}.
                  </span>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => handleMedicineChange(index, e.target.value)}
                    onPaste={(e) => handlePasteMedicine(index, e)}
                    placeholder={index === 0 ? "Ví dụ: Hapacol 650mg" : "Tên   tiếp theo..."}
                    className="flex-1 px-3.5 py-2 rounded-xl border border-slate-200 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 text-xs sm:text-sm font-semibold"
                  />
                  {!batchToEdit && medicineNames.length > 1 && (
                    <button
                      type="button"
                      onClick={() => handleRemoveMedicineRow(index)}
                      className="p-2 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors"
                      title="Xóa dòng   này"
                    >
                      <Trash2 size={15} />
                    </button>
                  )}
                </div>
              ))}
            </div>

            {!batchToEdit && (
              <p className="text-[11px] text-slate-400">
                Mỗi tên sẽ được lưu thành <strong>1 dòng riêng biệt</strong> trên Google Sheet với cùng lô   này.
              </p>
            )}
          </div>

          {/* 3. Phân loại: Nhãn */}
          <div className="space-y-2">
            <label className="text-xs font-bold text-slate-700 flex items-center gap-1">
              <span>Nhãn</span>
              <span className="text-rose-500">*</span>
            </label>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setLabelColor('green')}
                className={`p-3.5 rounded-2xl border-2 flex items-center gap-3 transition-all text-left ${labelColor === 'green'
                  ? 'border-emerald-600 bg-emerald-50/80 text-emerald-900 shadow-xs'
                  : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
                  }`}
              >
                <div
                  className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 ${labelColor === 'green' ? 'text-emerald-600' : 'text-slate-300'
                    }`}
                >
                  <CheckCircle2 size={20} />
                </div>
                <div>
                  <div className="text-xs sm:text-sm font-bold text-emerald-900">Nhãn xanh</div>
                  <div className="text-[11px] text-emerald-700/80">Lô nhãn xanh</div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setLabelColor('white')}
                className={`p-3.5 rounded-2xl border-2 flex items-center gap-3 transition-all text-left ${labelColor === 'white'
                  ? 'border-slate-800 bg-slate-50 text-slate-900 shadow-xs'
                  : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
                  }`}
              >
                <div
                  className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 ${labelColor === 'white' ? 'text-slate-800' : 'text-slate-300'
                    }`}
                >
                  <Circle size={20} />
                </div>
                <div>
                  <div className="text-xs sm:text-sm font-bold text-slate-800">Nhãn trắng</div>
                  <div className="text-[11px] text-slate-500">Lô nhãn trắng</div>
                </div>
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="expiry-text" className="text-xs font-bold text-slate-700">Hạn sử dụng <span className="text-rose-500">*</span></label>
            <div className="flex gap-2">
              <input id="expiry-text" type="text" inputMode="text" autoCapitalize="none" autoCorrect="off" spellCheck={false}
                placeholder="DD/MM/YYYY" value={dateText}
                onCompositionStart={() => { dateComposing.current = true; }}
                onCompositionEnd={(e) => { dateComposing.current = false; handleDateTyping(e.currentTarget); }}
                onChange={(e) => {
                  if (dateComposing.current) setDateText(e.target.value);
                  else {
                    const event = e.nativeEvent as InputEvent;
                    handleDateTyping(e.currentTarget, event.data === '/' ||
                      (event.inputType === 'insertFromPaste' && e.currentTarget.value.includes('/')),
                      event.inputType?.startsWith('delete'));
                  }
                }}
                onBlur={() => { setDateTouched(true); const parsed = parseDateInput(dateText); setDateText(parsed ? formatDateVN(parsed) : formatDateInput(dateText)); }} aria-invalid={dateTouched && !parseDateInput(dateText)}
                className="min-w-0 flex-1 px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs sm:text-sm" />
              <input type="date" aria-label="Chọn hạn sử dụng" value={importDate}
                onChange={(e) => { setImportDate(e.target.value); setDateText(e.target.value ? formatDateVN(e.target.value) : ''); setDateTouched(false); if (error) setError(null); }}
                className="min-w-0 w-36 px-2 py-2.5 rounded-xl border border-slate-200 text-xs sm:text-sm" />
            </div>
            {dateTouched && !parseDateInput(dateText) && <p className="text-xs text-rose-600">Nhập ngày hợp lệ theo định dạng DD/MM/YYYY.</p>}
          </div>

          {/* Form Actions */}
          <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 text-xs sm:text-sm font-semibold transition-colors"
            >
              Hủy bỏ
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs sm:text-sm font-bold shadow-xs transition-colors"
            >
              {saving ? 'Đang lưu…' : batchToEdit ? 'Lưu thay đổi' : `Lưu (${medicineNames.filter((n) => n.trim().length > 0).length || 1})`}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
