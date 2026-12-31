const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
let uuid = 0;
const rows = [['stt','lô','tên','nhãn','ngày','',''], [1,'L1','A','Nhãn xanh','2028-01-01','',''], [2,'L2✅','B','Nhãn trắng','2028-01-01','','']];
const archives = new Map();
const sheet = {
  getMaxColumns: () => 7, getLastRow: () => rows.length, getLastColumn: () => 7,
  deleteRow: r => rows.splice(r - 1, 1),
  getRange(r, c, height = 1, width = 1) {
    return {
      getValues: () => Array.from({length:height}, (_, i) => Array.from({length:width}, (_, j) => rows[r - 1 + i]?.[c - 1 + j] ?? '')),
      getDisplayValues: () => Array.from({length:height}, (_, i) => Array.from({length:width}, (_, j) => String(rows[r - 1 + i]?.[c - 1 + j] ?? ''))),
      getFormulas: () => Array.from({length:height}, () => Array(width).fill('')),
      setValues: (values) => { for (let i=0;i<height;i++) for (let j=0;j<width;j++) rows[r-1+i][c-1+j]=values[i][j]; },
      setValue(value) { rows[r-1][c-1]=value; return this; }, setDataValidation: () => {},
      setNumberFormat() { return this; },
    };
  },
  appendRow: (row) => rows.push(row),
};
const context = {
  SpreadsheetApp: { flush: () => {}, getActiveSpreadsheet: () => ({ getSheetByName: () => sheet }), newDataValidation: () => ({requireCheckbox() { return this; }, build() { return {}; }}) },
  Utilities: { getUuid: () => `uuid-${++uuid}` }, Session: {},
  PropertiesService: { getScriptProperties: () => ({getProperty: k => archives.get(k) || null, setProperty: (k,v) => archives.set(k,v)}) },
  LockService: {getScriptLock: () => ({tryLock: () => true, releaseLock: () => {}})},
  ContentService: { MimeType: {JSON:'json'}, createTextOutput: (text) => ({text, setMimeType() {return this;}}) },
};
vm.createContext(context);
vm.runInContext(fs.readFileSync('src/assets/googleAppsScript.txt', 'utf8'), context);
const get = () => JSON.parse(context.doGet().text);
const post = (action, id, payload) => JSON.parse(context.doPost({postData:{contents:JSON.stringify({token:'mint_pharma_secure_sync_secret_token_2026',protocolVersion:2,action,lotId:id,payload})}}).text);
const originalData = rows.slice(1).map((row) => row.slice(0, 5));
let result = get();
assert.deepEqual(rows.slice(1).map((row) => row.slice(0, 5)), originalData);
assert.equal(result.success, true);
assert.equal(result.batches[1].checked, true);
assert.equal(rows[2][1], 'L2✅');
const id = result.batches[0].id;
assert.ok(id);
assert.equal(post('SET_CHECKED', result.batches[1].id, {checked:false}).success, true);
assert.equal(get().batches[1].checked, false);
assert.equal(post('SET_CHECKED', id, {checked:true}).success, true);
rows.splice(1, 2, rows[2], rows[1]);
assert.equal(get().batches.find((b) => b.id === id).checked, true);
assert.equal(post('UPDATE_LOT', id, {batchNumber:'L1', batchName:'Changed', labelColor:'Nhãn xanh', importDate:'2028-01-01'}).success, true);
assert.equal(get().batches.find((b) => b.id === id).checked, true);
assert.equal(post('SET_CHECKED', id, {checked:false}).success, true);
assert.equal(get().batches.find((b) => b.id === id).checked, false);
const oldRows = rows.map((row) => row.slice());
const payload = {batchNumber:'L3', labelColor:'Nhãn xanh', importDate:'2028-02-29', items:[{id:'new-id-1', name:'C'}, {id:'new-id-2', name:'D'}]};
assert.equal(post('CREATE_LOT', 'new-id-1', payload).success, true);
assert.deepEqual(rows.slice(0, oldRows.length), oldRows);
assert.deepEqual(rows.slice(-2).map((row) => row[5]), ['new-id-1', 'new-id-2']);
assert.equal(post('CREATE_LOT', 'new-id-1', payload).success, true);
assert.equal(rows.length, oldRows.length + 2);
assert.equal(post('CREATE_LOT', 'other', {...payload, items:[{id:'other', name:' c '}]}).success, false);
assert.equal(post('UPDATE_LOT', id, {batchNumber:'L3', batchName:'C', labelColor:'Nhãn xanh', importDate:'2028-02-29'}).success, false);
assert.equal(post('UPDATE_LOT', id, {batchNumber:'00123', batchName:'2024', labelColor:'Nhãn xanh', importDate:'2028-01-01'}).success, true);
assert.equal(get().batches.find(b => b.id === id).batchNumber, '00123');
assert.equal(get().batches.find(b => b.id === id).batchName, '2024');
rows.push([99,123,2024,'Nhãn xanh','2028-01-01','legacy-id',false]);
assert.ok(get().batches.find(b => b.id === 'legacy-id').textWarning);
// Hai thiết bị tạo cùng khóa với ID khác nhau, kể cả khác hoa/thường và khoảng trắng.
const race = {batchNumber:'  00042 ', labelColor:'Nhãn xanh', importDate:'2029-03-18'};
assert.equal(post('CREATE_LOT', 'device-a', {...race, items:[{id:'device-a', name:' Eso  40 '}]}).success, true);
const countAfterFirst = rows.length;
assert.equal(post('CREATE_LOT', 'device-b', {...race, batchNumber:'00042', items:[{id:'device-b', name:'eso 40'}]}).success, false);
assert.equal(rows.length, countAfterFirst);
// Mất phản hồi sau khi ghi, gửi lại cùng ID không tạo dòng mới.
assert.equal(post('CREATE_LOT', 'device-a', {...race, items:[{id:'device-a', name:' Eso  40 '}]}).success, true);
assert.equal(rows.length, countAfterFirst);
// Một dòng trùng trong yêu cầu nhiều dòng phải chặn cả yêu cầu trước khi ghi.
assert.equal(post('CREATE_LOT', 'new-x', {...race, items:[{id:'new-x', name:'Mới'}, {id:'new-y', name:'eso 40'}]}).success, false);
assert.equal(rows.length, countAfterFirst);
assert.equal(post('CREATE_LOT', 'new-z', {...race, items:[{id:'new-z', name:'Mới'}, {id:'new-w', name:' mới '}]}).success, false);
assert.equal(rows.length, countAfterFirst);
// Khác ngày hoặc khác số 0 đầu là khóa khác.
assert.equal(post('CREATE_LOT', 'next-day', {...race, importDate:'2029-03-19', items:[{id:'next-day', name:'Eso 40'}]}).success, true);
assert.equal(post('CREATE_LOT', 'no-zero', {...race, batchNumber:'42', items:[{id:'no-zero', name:'Eso 40'}]}).success, true);
// Sửa không được biến dòng khác thành bản sao, checkbox vẫn giữ nguyên.
assert.equal(post('SET_CHECKED', 'device-a', {checked:true}).success, true);
assert.equal(post('UPDATE_LOT', 'next-day', {batchNumber:'00042', batchName:'ESO 40', labelColor:'Nhãn xanh', importDate:'2029-03-18'}).success, false);
assert.equal(get().batches.find(b => b.id === 'device-a').checked, true);
rows.push([100,'00042','Eso 40','Nhãn xanh','2029-03-18','duplicate-id',false]);
assert.equal(post('DELETE_LOT', 'device-a', {keepId:'duplicate-id'}).success, true);
assert.equal(get().batches.find(b => b.id === 'duplicate-id').checked, true);
assert.equal(get().batches.some(b => b.id === 'device-a'), false);
assert.ok(archives.has('duplicate_archive_device-a'));
assert.equal(post('DELETE_LOT', 'device-a', {keepId:'duplicate-id'}).success, true);
assert.equal(post('DELETE_LOT', 'no-zero', {keepId:'duplicate-id'}).success, false);
assert.equal(post('DELETE_LOT', 'duplicate-id', {keepId:'duplicate-id'}).success, false);
rows[2][5] = rows[1][5];
assert.equal(get().success, false);
console.log('Sheet protocol checks passed');
