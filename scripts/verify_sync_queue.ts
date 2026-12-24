import assert from 'node:assert/strict';

const data = new Map<string, string>();
const storage = { getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => { data.set(key, value); } };
Object.assign(globalThis, { window: {}, localStorage: storage });
const { StorageService } = await import('../src/services/storageService');
const service = new StorageService();
const batchKey = 'mint_pharma_batches_simple';
const queueKey = 'mint_pharma_sync_queue_simple';
const remote = [{ id: 'stable-id', batchNumber: 'A', batchName: 'Tên cũ', labelColor: 'green', importDate: '2028-01-01', checked: true }];
const initial = { ...remote[0], status: 'active', createdAt: '2026-01-01', updatedAt: '2026-01-01' };
storage.setItem(batchKey, JSON.stringify([initial]));

let release!: () => void;
const gate = new Promise<void>((resolve) => { release = resolve; });
const sent: any[] = [];
let block = true;
globalThis.fetch = async (_url, init) => {
  if (init?.method !== 'POST') return new Response(JSON.stringify({ success: true, protocolVersion: 2, batches: remote }));
  const body = JSON.parse(String(init.body));
  sent.push(body);
  if (block) { block = false; await gate; }
  return new Response(JSON.stringify({ success: true, protocolVersion: 2 }));
};
const updating = service.updateBatch('stable-id', { batchName: 'Tên mới' });
await new Promise((resolve) => setTimeout(resolve, 0));
const creating = service.createBatches({ batchNumber: 'B', batchNames: ['Mới 1', 'Mới 2'], labelColor: 'white', importDate: '2028-02-29' });
const syncing = service.syncFromSheetAutomatically();
release();
await Promise.all([updating, creating]);
assert.equal((await syncing).success, true);
assert.deepEqual(sent.map((event) => event.action), ['UPDATE_LOT', 'CREATE_LOT']);
assert.equal(sent[0].lotId, 'stable-id');
assert.equal(sent[1].payload.items.length, 2);
assert.ok(service.getSyncQueue().every((event) => event.status === 'synced'));

// Sự kiện ID theo dòng cũ chỉ được chuyển khi khớp duy nhất.
storage.setItem(batchKey, JSON.stringify([{ ...initial, id: 'sheet_row_1_A', batchName: 'Tên mới' }]));
storage.setItem(queueKey, JSON.stringify([{ eventId: 'legacy', action: 'UPDATE_LOT', lotId: 'sheet_row_1_A', status: 'failed', retryCount: 1, payload: { oldBatchNumber: 'A', oldBatchName: 'Tên cũ', batchNumber: 'A', batchName: 'Tên mới', labelColor: 'Nhãn xanh', importDate: '2028-01-01' } }]));
await service.processSyncQueue();
assert.equal(sent.at(-1).lotId, 'stable-id');
assert.equal(service.getBatches()[0].checked, true);
assert.equal(service.getSyncQueue()[0].status, 'synced');

storage.setItem(batchKey, JSON.stringify([{ ...initial, id: 'batch_sheet_1' }]));
storage.setItem(queueKey, JSON.stringify([{ eventId: 'ambiguous', action: 'UPDATE_LOT', lotId: 'batch_sheet_1', status: 'pending', retryCount: 0, payload: { oldBatchNumber: 'A', oldBatchName: 'Tên cũ' } }]));
globalThis.fetch = async (_url, init) => init?.method === 'POST'
  ? new Response(JSON.stringify({ success: false, protocolVersion: 2, message: 'Không tìm thấy ID sản phẩm trên Sheet' }))
  : new Response(JSON.stringify({ success: true, protocolVersion: 2, batches: [...remote, { ...remote[0], id: 'another-id' }] }));
const result = await service.syncFromSheetAutomatically();
assert.equal(result.success, false);
assert.match(result.message, /Không tìm thấy ID/);
assert.equal(service.getSyncQueue()[0].lotId, 'batch_sheet_1');
console.log('Sync queue concurrency and recovery checks passed');
