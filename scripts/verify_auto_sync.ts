import assert from 'node:assert/strict';
const data = new Map<string, string>();
const mockStorage = { getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => { data.set(key, value); } };
Object.assign(globalThis, { window: {}, localStorage: mockStorage });
const { StorageService } = await import('../src/services/storageService');
const service = new StorageService();
const batchKey = 'mint_pharma_batches_simple';
const queueKey = 'mint_pharma_sync_queue_simple';
const existing = { id: 'local-id', batchNumber: 'A', batchName: 'Thuốc', labelColor: 'green', importDate: '2028-02-29', status: 'active', createdAt: '2026-01-01', updatedAt: '2026-01-01' };
const remote = { id: 'stable-id', batchNumber: 'A', batchName: 'Thuốc', labelColor: 'green', importDate: '2028-02-29', checked: true };
const response = (rows: unknown[]) => new Response(JSON.stringify({ success: true, protocolVersion: 2, batches: rows }));
mockStorage.setItem(batchKey, JSON.stringify([existing]));
globalThis.fetch = async () => response([remote]);
assert.equal((await service.syncFromSheetAutomatically()).success, true);
assert.equal(service.getBatches()[0].id, 'stable-id');
assert.equal(service.getBatches()[0].checked, true);

// Sheet sắp xếp lại hoặc đổi tên: ID và dấu kiểm vẫn gắn với dòng.
globalThis.fetch = async () => response([{...remote, batchName: 'Tên mới'}, {...remote, id: 'stable-id-2', checked: false}]);
assert.equal((await service.syncFromSheetAutomatically()).success, true);
assert.equal(service.getBatches()[0].id, 'stable-id');
assert.equal(service.getBatches()[0].checked, true);

// Phản hồi cũ hoặc ID trùng không được phép ghi đè.
globalThis.fetch = async () => new Response(JSON.stringify({success: true, batches: []}));
assert.equal((await service.syncFromSheetAutomatically()).success, false);
assert.equal(service.getBatches().length, 2);
globalThis.fetch = async () => response([remote, remote]);
assert.equal((await service.syncFromSheetAutomatically()).success, false);
assert.equal(service.getBatches().length, 2);

// Khi chỉnh trong lúc tải, không ghi đè dữ liệu cục bộ.
globalThis.fetch = async () => {
  mockStorage.setItem(batchKey, JSON.stringify([{...existing, batchName: 'Đang sửa'}]));
  return response([remote]);
};
assert.equal((await service.fetchBatchesFromSheet()).success, false);
assert.equal(service.getBatches()[0].batchName, 'Đang sửa');

// Dấu tick cũ chỉ được chuyển khi có thể xác định duy nhất.
mockStorage.setItem(batchKey, JSON.stringify([existing]));
mockStorage.setItem(queueKey, '[]');
mockStorage.setItem('donthuoc_ct:product_checked:v1', JSON.stringify({'local-id': true}));
globalThis.fetch = async (_input, init) => init?.method === 'POST'
  ? new Response(JSON.stringify({success: true, protocolVersion: 2}))
  : response([{...remote, checked: false}]);
assert.equal((await service.fetchBatchesFromSheet()).success, true);
assert.equal(service.getBatches()[0].id, 'stable-id');
assert.equal(service.getBatches()[0].checked, true);
assert.ok(service.getSyncQueue().some((event) => event.action === 'SET_CHECKED' && event.lotId === 'stable-id'));
await new Promise((resolve) => setTimeout(resolve, 0));

// Không mất hàng đợi khi ngoại tuyến.
mockStorage.setItem(queueKey, JSON.stringify([{ eventId: 'pending', status: 'pending', action: 'SET_CHECKED', lotId: 'stable-id', payload: {checked: true}, retryCount: 0 }]));
globalThis.fetch = async () => { throw new Error('offline'); };
assert.equal((await service.syncFromSheetAutomatically()).success, false);
assert.equal(service.getSyncQueue()[0].status, 'failed');
assert.equal(service.getSyncQueue()[0].errorMessage, 'offline');
mockStorage.setItem(queueKey, '[]');
mockStorage.setItem(batchKey, JSON.stringify([existing]));
const created = await service.createBatches({batchNumber:'B', batchNames:['Mới 1','Mới 2'], labelColor:'green', importDate:'2028-03-01'});
assert.deepEqual(service.getBatches().map((b) => b.batchName), ['Thuốc', 'Mới 1', 'Mới 2']);
assert.deepEqual(service.getSyncQueue()[0].payload.items?.map((item) => item.id), created.batches.map((b) => b.id));
console.log('Automatic Sheet sync checks passed');
