import React, { useEffect, useRef, useState } from 'react';
import { Plus, Calendar, Pill, CheckCircle2, Link2, Bell } from 'lucide-react';
import { formatDateVN, getExpiryStatus, getTodayDateString } from '../../utils/formatters';

import type { Batch } from '../../types/pharmacy';

interface HeaderProps {
  batches: Batch[];
  onSelectBatch: (id: string) => void;
  onOpenCreateBatch: () => void;
  onOpenSheetLink: () => void;
  isSheetConnected: boolean;
  selectedBatchNumber?: string;
  isDetailView?: boolean;
  onBackFromDetail?: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  batches,
  onSelectBatch,
  onOpenCreateBatch,
  onOpenSheetLink,
  isSheetConnected,
  selectedBatchNumber,
  isDetailView,
  onBackFromDetail,
}) => {
  const todayStr = formatDateVN(getTodayDateString());
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [, refreshDate] = useState(0);
  const notificationsRef = useRef<HTMLDivElement>(null);
  const alerts = batches.flatMap((batch) => {
    const status = getExpiryStatus(batch.importDate);
    return status === 'expiring' || status === 'expired' ? [{ batch, status }] : [];
  });

  useEffect(() => {
    const timer = window.setInterval(() => refreshDate((value) => value + 1), 60_000);
    const handlePointerDown = (event: PointerEvent) => {
      if (!notificationsRef.current?.contains(event.target as Node)) setNotificationsOpen(false);
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setNotificationsOpen(false);
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  return (
    <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-xs border-b border-emerald-100/80 px-4 sm:px-8 h-16 flex items-center justify-between gap-4">
      {/* Brand & Title */}
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-emerald-700 to-teal-600 flex items-center justify-center text-white shadow-xs shrink-0">
          <Pill size={22} className="rotate-45" />
        </div>
        <div>
          {isDetailView && onBackFromDetail ? (
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <button
                type="button"
                onClick={onBackFromDetail}
                className="hover:text-emerald-700 hover:underline font-medium"
              >
                Danh sách lô
              </button>
              <span>/</span>
              <span className="text-slate-800 font-bold">{selectedBatchNumber}</span>
            </div>
          ) : (
            <div className="flex flex-col">
              <span className="text-base sm:text-lg font-extrabold text-slate-900 tracking-tight leading-tight">
                Mai Thanh
              </span>
              <span className="text-[11px] text-emerald-700 font-semibold">
                Quản lý Lô
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Right actions */}
      <div className="flex items-center gap-2.5 sm:gap-3">
        <div ref={notificationsRef} className="relative shrink-0">
          <button type="button" onClick={() => setNotificationsOpen((open) => !open)}
            aria-label={`Thông báo hạn sử dụng: ${alerts.length} sản phẩm cần chú ý`}
            aria-expanded={notificationsOpen} aria-controls="expiry-notifications"
            className="relative flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50">
            <Bell size={18} />
            {alerts.length > 0 && <span className="absolute -right-1.5 -top-1.5 min-w-5 rounded-full bg-rose-600 px-1 text-center text-[10px] font-bold leading-5 text-white">{alerts.length > 99 ? '99+' : alerts.length}</span>}
          </button>
          {notificationsOpen && (
            <section id="expiry-notifications" aria-label="Thông báo hạn sử dụng" className="fixed left-4 right-4 top-16 z-40 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl sm:absolute sm:left-auto sm:right-0 sm:top-11 sm:w-96">
              <div className="border-b border-slate-100 px-4 py-3 text-sm font-bold text-slate-800">Hạn sử dụng <span className="text-xs font-medium text-slate-500">({alerts.length} sản phẩm cần chú ý)</span></div>
              {alerts.length === 0 ? <p className="px-4 py-5 text-sm text-slate-500">Không có sản phẩm sắp hết hạn hoặc đã hết hạn.</p> : (
                <ul className="max-h-80 overflow-y-auto divide-y divide-slate-100">
                  {alerts.map(({ batch, status }) => (
                    <li key={batch.id}>
                      <button type="button" onClick={() => { onSelectBatch(batch.id); setNotificationsOpen(false); }} className="w-full px-4 py-3 text-left hover:bg-rose-50 focus:bg-rose-50">
                        <span className="block text-sm font-semibold text-slate-800 break-words">{batch.batchName}</span>
                        <span className="block text-xs text-slate-500 break-words">Lô {batch.batchNumber} · {formatDateVN(batch.importDate)}</span>
                        <span className="block mt-1 text-xs font-bold text-rose-700">{status === 'expired' ? 'Đã hết hạn' : 'Sắp hết hạn'}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}
        </div>

        {/* Nút Trạng thái / Liên kết Google Sheet */}
        <button
          type="button"
          onClick={onOpenSheetLink}
          title={isSheetConnected ? 'Đã liên kết với Google Sheet (bấm để xem hoặc đổi URL)' : 'Bấm để liên kết với Google Sheet'}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition-all ${isSheetConnected
            ? 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100'
            : 'bg-amber-50 text-amber-900 border-amber-300 hover:bg-amber-100 animate-pulse'
            }`}
        >
          {isSheetConnected ? (
            <>
              <CheckCircle2 size={14} className="text-emerald-600" />
              <span className="hidden sm:inline">Đã liên kết Sheet</span>
              <span className="sm:hidden">Đã kết nối</span>
            </>
          ) : (
            <>
              <Link2 size={14} className="text-amber-700" />
              <span className="hidden sm:inline">Liên kết Google Sheet</span><span className="sm:hidden">Liên kết</span>
            </>
          )}
        </button>

        {/* Current Date */}
        <div className="hidden md:flex items-center gap-1.5 text-xs font-medium text-slate-500 bg-slate-50 border border-slate-200/80 px-3 py-1.5 rounded-xl">
          <Calendar size={14} className="text-slate-400" />
          <span>{todayStr}</span>
        </div>

        {/* Add Batch Button */}
        <button
          type="button"
          onClick={onOpenCreateBatch}
          className="flex items-center gap-1.5 px-3.5 sm:px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs sm:text-sm rounded-xl shadow-xs transition-colors shrink-0"
        >
          <Plus size={16} />
          <span>Thêm lô  </span>
        </button>
      </div>
    </header>
  );
};
