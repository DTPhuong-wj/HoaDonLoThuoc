import assert from 'node:assert/strict';

const values = new Map<string, string>();
Object.defineProperty(globalThis, 'localStorage', { value: {
  getItem: (key: string) => values.get(key) ?? null,
  setItem: (key: string, value: string) => { values.set(key, value); },
} });
Object.defineProperty(globalThis, 'window', { value: {
  setTimeout, clearTimeout, dispatchEvent: () => true,
} });
let online = false;
const requests: string[] = [];
globalThis.fetch = async (_url, options) => {
  if (!online) throw new Error('Mất mạng thử');
  if (options?.method === 'POST') requests.push(JSON.parse(String(options.body)).action);
  return Response.json({ success: true, protocolVersion: 2, batches: [] });
};
const { storageService: store } = await import('../src/services/storageService');
const created = await store.createBatch({ batchNumber: '00123', batchName: '2024', labelColor: 'green', importDate: '2026-12-31' });
await store.processSyncQueue();
assert.equal(store.getSyncQueue()[0].status, 'failed');
assert.equal(store.getBatchById(created.batch.id)?.batchNumber, '00123');
await assert.rejects(store.createBatch({ batchNumber: '00123', batchName: '2024', labelColor: 'green', importDate: '2026-12-31' }));
store.setBatchChecked(created.batch.id, true);
await store.processSyncQueue();
await store.updateBatch(created.batch.id, { batchName: '2025' });
await store.processSyncQueue();
assert.equal(store.getBatchById(created.batch.id)?.checked, true);
online = true;
await store.processSyncQueue();
assert.deepEqual(requests, ['CREATE_LOT', 'SET_CHECKED', 'UPDATE_LOT']);
assert.ok(store.getSyncQueue().every(e => e.status === 'synced'));
assert.equal(store.getBatchById(created.batch.id)?.batchName, '2025');
const remote = [
  { id: 'corrupt', batchNumber: 'Fri Jan 01 0326 00:00:00 GMT+0706 (Indochina Time)', batchName: 'Eso 40', labelColor: 'green', importDate: '2029-03-18', checked: true },
  { id: 'normal', batchNumber: '00123', batchName: 'Other', labelColor: 'white', importDate: '2028-01-01', checked: false },
];
const updates: any[] = [];
globalThis.fetch = async (_url, options) => {
  if (options?.method === 'POST') updates.push(JSON.parse(String(options.body)));
  return Response.json({ success: true, protocolVersion: 2, batches: remote });
};
assert.equal((await store.fetchBatchesFromSheet()).success, true);
await store.processSyncQueue();
assert.equal(store.getBatchById('corrupt')?.batchNumber, '2029');
assert.equal(store.getBatchById('corrupt')?.batchName, 'Eso 40');
assert.equal(store.getBatchById('corrupt')?.checked, true);
assert.equal(store.getBatchById('normal')?.batchNumber, '00123');
assert.equal(updates.length, 1);
assert.equal(updates[0].action, 'UPDATE_LOT');
assert.equal(updates[0].lotId, 'corrupt');
assert.equal(updates[0].payload.batchNumber, '2029');
// Bấm lưu liên tiếp trong cùng phiên, kể cả khi phản hồi đầu tiên bị mất.
const sheetIds = new Set<string>();
let loseFirstAck = true;
globalThis.fetch = async (_url, options) => {
  if (options?.method === 'POST') {
    const body = JSON.parse(String(options.body));
    if (body.action === 'CREATE_LOT') {
      for (const item of body.payload.items) sheetIds.add(item.id);
      if (loseFirstAck) { loseFirstAck = false; throw new Error('Mất phản hồi sau khi ghi'); }
    }
  }
  return Response.json({ success: true, protocolVersion: 2, batches: [] });
};
const input = { batchNumber: '00088', batchName: 'Thuốc thử', labelColor: 'green' as const, importDate: '2029-03-18' };
const attempts = await Promise.allSettled(Array.from({ length: 20 }, (_, i) =>
  store.createBatch({ ...input, batchName: i % 2 ? ' THUỐC  THỬ ' : input.batchName })));
assert.equal(attempts.filter(a => a.status === 'fulfilled').length, 1);
await store.processSyncQueue();
assert.equal(sheetIds.size, 1);
assert.ok(store.getSyncQueue().some(e => e.status === 'failed'));
await store.processSyncQueue();
assert.equal(sheetIds.size, 1);
assert.ok(store.getSyncQueue().every(e => e.status === 'synced'));
assert.equal(store.getBatches().filter(b => b.batchNumber === '00088').length, 1);
const duplicates = [
  { id: 'keep', batchNumber: 'L1', batchName: 'A', labelColor: 'green', importDate: '2029-03-18', checked: false },
  { id: 'remove', batchNumber: 'L1', batchName: 'A', labelColor: 'green', importDate: '2029-03-18', checked: true },
];
let supportsDuplicateDelete = false;
const deletes: any[] = [];
globalThis.fetch = async (_url, options) => {
  if (options?.method === 'POST') deletes.push(JSON.parse(String(options.body)));
  return Response.json({ success: true, protocolVersion: 2, supportsDuplicateDelete, batches: duplicates });
};
assert.equal((await store.fetchBatchesFromSheet()).success, true);
await assert.rejects(store.deleteDuplicate('remove', 'keep'));
assert.ok(store.getBatchById('remove')?.status === 'active');
supportsDuplicateDelete = true;
await store.deleteDuplicate('remove', 'keep');
await store.processSyncQueue();
assert.equal(store.getBatches().some(b => b.id === 'remove'), false);
assert.equal(store.getBatchById('keep')?.checked, true);
assert.equal(deletes[0].action, 'DELETE_LOT');
assert.equal(deletes[0].payload.keepId, 'keep');
await assert.rejects(store.deleteDuplicate('keep', 'keep'));
console.log('Offline queue and editing checks passed');
