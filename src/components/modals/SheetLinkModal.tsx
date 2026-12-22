import React, { useState } from 'react';
import { X, FileSpreadsheet, Check, Copy, AlertCircle, RefreshCw } from 'lucide-react';
import { storageService } from '../../services/storageService';
import scriptCode from '../../assets/googleAppsScript.txt?raw';

interface SheetLinkModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (count: number) => void;
}

export const SheetLinkModal: React.FC<SheetLinkModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
}) => {
  // const settings = storageService.getSettings();
  const GOOGLE_APPS_SCRIPT_URL = 'https://script.google.com/macros/s/AKfycbzohYVvWBSw_VqAmmdCMZvqjyqryq7nKmTMdh-rvlQQi85vQXK3AoFq-ow7KgmjyZyK/exec';
  const [url, setUrl] = useState(GOOGLE_APPS_SCRIPT_URL);
  // const [url, setUrl] = useState(settings.googleAppsScriptUrl || '');
  const [isLoading, setIsLoading] = useState(false);
  const [message, setMessage] = useState<{ text: string; isError: boolean } | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);

  if (!isOpen) return null;

  const handleConnect = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!url.trim()) {
      setMessage({ text: 'Vui lòng nhập đường dẫn URL Web App Google Sheet', isError: true });
      return;
    }

    setIsLoading(true);
    setMessage(null);

    // Lưu URL trước
    storageService.saveSettings({ googleAppsScriptUrl: url.trim() });

    // Thử nạp dữ liệu từ Sheet về
    const res = await storageService.fetchBatchesFromSheet();
    setIsLoading(false);

    if (res.success) {
      setMessage({ text: res.message, isError: false });
      setTimeout(() => {
        onSuccess(res.count);
        onClose();
      }, 1200);
    } else {
      setMessage({
        text: `${res.message}. Hãy chắc chắn bạn đã chọn quyền truy cập là 'Anyone' (Bất kỳ ai) khi triển khai Web App.`,
        isError: true,
      });
    }
  };

  const handleCopyScriptCode = () => {
    navigator.clipboard.writeText(scriptCode);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2500);
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-3xl max-w-lg w-full shadow-2xl border border-slate-100 overflow-hidden transform transition-all animate-in fade-in zoom-in-95 duration-150">
        {/* Header */}
        <div className="px-6 py-5 bg-gradient-to-r from-emerald-800 to-teal-800 text-white flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-white/10 flex items-center justify-center text-white">
              <FileSpreadsheet size={22} />
            </div>
            <div>
              <h3 className="text-base sm:text-lg font-bold">Liên kết với Google Sheet</h3>
              <p className="text-xs text-emerald-100">
                Kết nối tới Sheet trước khi thêm lô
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

        {/* Content */}
        <div className="p-6 space-y-5">
          {message && (
            <div
              className={`p-3.5 rounded-2xl flex items-center gap-2.5 text-xs font-semibold border ${message.isError
                ? 'bg-rose-50 border-rose-200 text-rose-800'
                : 'bg-emerald-50 border-emerald-200 text-emerald-800'
                }`}
            >
              <AlertCircle size={16} className="shrink-0" />
              <span>{message.text}</span>
            </div>
          )}

          {/* Form */}
          <form onSubmit={handleConnect} className="space-y-4">
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-700 flex items-center justify-between">
                <span>URL Web App Google Apps Script</span>
                <button
                  type="button"
                  onClick={handleCopyScriptCode}
                  className="text-emerald-700 hover:text-emerald-800 text-[11px] font-bold flex items-center gap-1"
                >
                  {copiedCode ? <Check size={12} /> : <Copy size={12} />}
                  <span>{copiedCode ? 'Đã sao chép mã' : 'Sao chép mã Apps Script'}</span>
                </button>
              </label>
              <input
                type="url"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="https://script.google.com/macros/s/.../exec"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 text-xs sm:text-sm font-mono"
                autoFocus
              />
              <p className="text-[11px] text-slate-400 leading-relaxed">
                Dán đường dẫn Web App của Google Sheet vào đây để liên kết.
              </p>
            </div>

            <div className="p-3.5 bg-slate-50 border border-slate-200/80 rounded-2xl text-xs space-y-1.5 text-slate-600">
              <div className="font-bold text-slate-700">Hướng dẫn nhanh 3 bước:</div>
              <ol className="list-decimal pl-4 space-y-1 text-[11px] text-slate-600">
                <li>Mở tệp Google Sheet của bạn &gt; <strong>Tiện ích mở rộng</strong> &gt; <strong>Apps Script</strong>.</li>
                <li>Bấm <strong>"Sao chép mã Apps Script"</strong> ở trên và dán đè vào Apps Script &gt; Lưu lại.</li>
                <li>Bấm <strong>Triển khai</strong> &gt; <strong>Triển khai mới</strong> &gt; Chọn <strong>Ứng dụng web</strong> &gt; Quyền truy cập: <strong>Bất kỳ ai (Anyone)</strong> &gt; Sao chép link dán vào đây.</li>
              </ol>
            </div>

            <div className="pt-2 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2.5 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 text-xs font-semibold transition-colors"
              >
                Đóng
              </button>

              <button
                type="submit"
                disabled={isLoading}
                className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:bg-emerald-400 text-white text-xs font-bold shadow-xs transition-colors"
              >
                {isLoading && <RefreshCw size={14} className="animate-spin" />}
                <span>{isLoading ? 'Đang kết nối...' : 'Liên kết với Sheet'}</span>
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};
