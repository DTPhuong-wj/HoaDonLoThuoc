import React, { useState, useEffect, useCallback } from 'react';
import { Header } from './components/layout/Header';
import { BatchesListPage } from './components/batches/BatchesListPage';
import { BatchDetailView } from './components/batches/BatchDetailView';
import { BatchFormModal } from './components/modals/BatchFormModal';
import { SheetLinkModal } from './components/modals/SheetLinkModal';
import { ConfirmDeleteModal } from './components/common/ConfirmDeleteModal';
import { ToastProvider, useToast } from './components/common/Toast';
import { storageService } from './services/storageService';
import type { Batch, LabelColor } from './types/pharmacy';

const MainAppContent: React.FC = () => {
  const { showToast } = useToast();

  const [selectedBatchId, setSelectedBatchId] = useState<string | null>(null);
  const [batches, setBatches] = useState<Batch[]>([]);
  const [isSheetConnected, setIsSheetConnected] = useState(storageService.isSheetConnected());
  const [queueState, setQueueState] = useState(() => {
    const queue = storageService.getSyncQueue();
    return queue.some(e => e.status === 'failed') ? 'failed' : queue.some(e => e.status === 'pending') ? 'pending' : 'synced';
  });
  const [retryMessage, setRetryMessage] = useState('');
  const [sheetError, setSheetError] = useState('');
  const [checkingSheet, setCheckingSheet] = useState(true);

  const [batchModalOpen, setBatchModalOpen] = useState(false);
  const [batchToEdit, setBatchToEdit] = useState<Batch | null>(null);
  const [sheetLinkModalOpen, setSheetLinkModalOpen] = useState(false);

  const [deleteModalConfig, setDeleteModalConfig] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    itemName: string;
    onConfirm: () => void;
  }>({
    isOpen: false,
    title: '',
    message: '',
    itemName: '',
    onConfirm: () => { },
  });

  const loadData = useCallback(() => {
    try {
      const batchesData = storageService.getBatches(false);
      setBatches(batchesData);
      setIsSheetConnected(storageService.isSheetConnected());
    } catch (err: any) {
      console.error('[App] Lỗi nạp dữ liệu:', err);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const sync = async () => {
      if (!storageService.isSheetConnected()) return;
      const result = await storageService.syncFromSheetAutomatically();
      if (!active) return;
      setCheckingSheet(false);
      setSheetError(result.success ? '' : result.message);
      loadData();
      if (!result.success) showToast(`Không thể tự đồng bộ Sheet: ${result.message}`, 'error');
    };
    loadData();
    void sync();
    window.addEventListener('online', sync);
    const refresh = window.setInterval(() => { if (document.visibilityState === 'visible') void sync(); }, 60_000);
    return () => { active = false; window.clearInterval(refresh); window.removeEventListener('online', sync); };
  }, [loadData, showToast]);

  useEffect(() => {
    const updateQueue = () => {
      const queue = storageService.getSyncQueue();
      setQueueState(queue.some(e => e.status === 'failed') ? 'failed' : queue.some(e => e.status === 'pending') ? 'pending' : 'synced');
      setRetryMessage(queue.find(e => e.status === 'failed')?.errorMessage || '');
    };
    updateQueue();
    window.addEventListener('donthuoc:sync-queue', updateQueue);
    window.addEventListener('storage', updateQueue);
    return () => {
      window.removeEventListener('donthuoc:sync-queue', updateQueue);
      window.removeEventListener('storage', updateQueue);
    };
  }, []);

  const selectedBatch = selectedBatchId
    ? storageService.getBatchById(selectedBatchId) || batches.find((b) => b.id === selectedBatchId)
    : null;

  const handleOpenCreateBatch = () => {
    if (!storageService.isSheetConnected()) {
      setSheetLinkModalOpen(true);
      showToast('Vui lòng liên kết với Google Sheet trước khi thêm lô  .', 'info');
      return;
    }
    setBatchToEdit(null);
    setBatchModalOpen(true);
  };

  const handleOpenEditBatch = (batch: Batch) => {
    setBatchToEdit(batch);
    setBatchModalOpen(true);
  };

  const handleSaveBatch = async (data: {
    batchNumber: string;
    batchNames: string[];
    labelColor: LabelColor;
    importDate: string;
  }) => {
    try {
      if (batchToEdit) {
        const result = await storageService.updateBatch(batchToEdit.id, {
          batchNumber: data.batchNumber,
          batchName: data.batchNames[0] || batchToEdit.batchName,
          labelColor: data.labelColor,
          importDate: data.importDate,
        });
        showToast(result.message, storageService.getSyncQueue().some((event) => event.status !== 'synced') ? 'error' : 'success');
      } else {
        const res = await storageService.createBatches({
          batchNumber: data.batchNumber,
          batchNames: data.batchNames,
          labelColor: data.labelColor,
          importDate: data.importDate,
        });
        showToast(res.message, storageService.getSyncQueue().some((event) => event.status !== 'synced') ? 'error' : 'success');
      }

      setBatchModalOpen(false);
      loadData();
    } catch (err: any) {
      showToast(err.message || 'Lỗi lưu thông tin lô  ', 'error');
    }
  };

  const handleDeleteBatch = (batch: Batch) => {
    setDeleteModalConfig({
      isOpen: true,
      title: 'Xác nhận xóa dòng  ',
      message: `Bạn có chắc chắn muốn xóa dòng   "${batch.batchName}" thuộc lô "${batch.batchNumber}"? (Dữ liệu trên Google Sheet được giữ nguyên)`,
      itemName: `${batch.batchNumber} - ${batch.batchName}`,
      onConfirm: async () => {
        // Tắt popup xác nhận xóa ngay lập tức
        setDeleteModalConfig((prev) => ({ ...prev, isOpen: false }));
        try {
          await storageService.deleteBatch(batch.id);
          showToast(`Đã xóa "${batch.batchName}" thành công!`, 'success');
          if (selectedBatchId === batch.id) {
            setSelectedBatchId(null);
          }
          loadData();
        } catch (err: any) {
          showToast(err.message || 'Lỗi khi xóa dòng  ', 'error');
        }
      },
    });
  };

  const handleDeleteDuplicate = (batch: Batch, keeper: Batch) => {
    setDeleteModalConfig({
      isOpen: true,
      title: 'Xóa bản trùng',
      message: `Xóa dòng ${batch.id} và giữ dòng ${keeper.id}? Dấu kiểm sẽ được giữ trên dòng còn lại.`,
      itemName: `${batch.batchNumber} · ${batch.batchName}`,
      onConfirm: async () => {
        setDeleteModalConfig(prev => ({ ...prev, isOpen: false }));
        try {
          await storageService.deleteDuplicate(batch.id, keeper.id);
          loadData();
          showToast('Đã bỏ bản trùng trên máy, đang đồng bộ Sheet.', 'info');
        } catch (err: any) {
          showToast(err.message || 'Không thể xóa bản trùng.', 'error');
        }
      },
    });
  };

  const handleSheetLinkSuccess = (count: number) => {
    setIsSheetConnected(true);
    loadData();
    showToast(`Đã liên kết thành công với Google Sheet (${count} dòng  )!`, 'success');
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col font-sans antialiased selection:bg-emerald-100 selection:text-emerald-900">
      <Header
        batches={batches}
        onSelectBatch={setSelectedBatchId}
        onOpenCreateBatch={handleOpenCreateBatch}
        onOpenSheetLink={() => setSheetLinkModalOpen(true)}
        isSheetConnected={isSheetConnected}
        selectedBatchNumber={selectedBatch?.batchNumber}
        isDetailView={Boolean(selectedBatch)}
        onBackFromDetail={() => setSelectedBatchId(null)}
      />

      <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
        {isSheetConnected && <div role="status" className={`mb-4 rounded-xl px-3 py-2 text-xs font-medium ${queueState === 'failed' || (sheetError && queueState !== 'pending') ? 'bg-rose-50 text-rose-800' : 'bg-emerald-50 text-emerald-800'}`}>
          {queueState === 'pending' ? 'Đang lưu / chờ đồng bộ' : queueState === 'failed' || sheetError ? 'Lỗi đồng bộ · Dữ liệu đã giữ trên máy' : checkingSheet ? 'Đang kiểm tra Sheet' : 'Đã đồng bộ'}
          {(queueState === 'failed' || (sheetError && queueState !== 'pending')) && <><span className="mx-2">{retryMessage || sheetError}</span>
            <button type="button" className="underline font-bold" onClick={async () => {
              const result = await storageService.syncFromSheetAutomatically();
              setSheetError(result.success ? '' : result.message);
              setCheckingSheet(false);
              loadData();
              if (!result.success) setRetryMessage(result.message);
            }}>Thử lại</button></>}
        </div>}
        {selectedBatch ? (
          <BatchDetailView
            batch={selectedBatch}
            onBack={() => setSelectedBatchId(null)}
            onEditBatch={handleOpenEditBatch}
            onDeleteBatch={handleDeleteBatch}
          />
        ) : (
          <BatchesListPage
            batches={batches}
            onSelectBatch={(id) => setSelectedBatchId(id)}
            onCheckBatch={(id, checked) => {
              try { storageService.setBatchChecked(id, checked); loadData(); }
              catch { showToast('Không thể lưu trạng thái kiểm tra.', 'error'); }
            }}
            onEditBatch={handleOpenEditBatch}
            onDeleteBatch={handleDeleteBatch}
            onDeleteDuplicate={handleDeleteDuplicate}
            onOpenCreateBatch={handleOpenCreateBatch}
            onOpenSheetLink={() => setSheetLinkModalOpen(true)}
            isSheetConnected={isSheetConnected}
          />
        )}
      </main>

      <BatchFormModal
        isOpen={batchModalOpen}
        batchToEdit={batchToEdit}
        onSave={handleSaveBatch}
        onClose={() => setBatchModalOpen(false)}
      />

      <SheetLinkModal
        isOpen={sheetLinkModalOpen}
        onClose={() => setSheetLinkModalOpen(false)}
        onSuccess={handleSheetLinkSuccess}
      />

      <ConfirmDeleteModal
        isOpen={deleteModalConfig.isOpen}
        title={deleteModalConfig.title}
        message={deleteModalConfig.message}
        itemName={deleteModalConfig.itemName}
        onConfirm={deleteModalConfig.onConfirm}
        onClose={() => setDeleteModalConfig({ ...deleteModalConfig, isOpen: false })}
      />
    </div>
  );
};

export function App() {
  return (
    <ToastProvider>
      <MainAppContent />
    </ToastProvider>
  );
}

export default App;
