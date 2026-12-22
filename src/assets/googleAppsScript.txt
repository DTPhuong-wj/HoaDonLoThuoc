/* Google Apps Script: A:E giữ nguyên, F: ID cố định, G: đã kiểm tra. */
const TAB_NAME = 'QUAN_LY_LO_THUOC';
const SYNC_SECRET_TOKEN = 'mint_pharma_secure_sync_secret_token_2026';
const PROTOCOL_VERSION = 2;

function reply(result) {
  return ContentService.createTextOutput(JSON.stringify(Object.assign({protocolVersion: PROTOCOL_VERSION}, result)))
    .setMimeType(ContentService.MimeType.JSON);
}

// Không ghi đè nếu F/G đã được sử dụng cho dữ liệu khác.
function getPreparedSheet() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(TAB_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(TAB_NAME);
    sheet.getRange(1, 1, 1, 5).setValues([['stt', 'lô thuốc', 'tên thuốc', 'nhãn', 'ngày nhập']]);
  }
  if (sheet.getMaxColumns() < 7) sheet.insertColumnsAfter(sheet.getMaxColumns(), 7 - sheet.getMaxColumns());
  const headers = sheet.getRange(1, 6, 1, 2).getValues()[0];
  if ((headers[0] && headers[0] !== 'ID cố định') || (headers[1] && headers[1] !== 'Đã kiểm tra')) {
    throw new Error('Cột F hoặc G đang được sử dụng. Hãy sao lưu và giải phóng hai cột trước khi đồng bộ.');
  }
  const count = Math.max(0, sheet.getLastRow() - 1);
  const rows = count ? sheet.getRange(2, 1, count, 7).getValues() : [];
  const used = {};
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    if (!headers[0] && row[5] !== '') throw new Error('Cột F đang chứa dữ liệu, không thể tự động khởi tạo ID.');
    if (!headers[1] && row[6] !== '') throw new Error('Cột G đang chứa dữ liệu, không thể tự động khởi tạo checkbox.');
    const id = String(row[5] || '').trim();
    if (id && used[id]) throw new Error('ID trùng trên Sheet: ' + id + '. Hãy xử lý ID trùng trước khi tiếp tục.');
    if (id) used[id] = true;
    if (row[6] !== '' && row[6] !== true && row[6] !== false) throw new Error('Trạng thái kiểm tra tại dòng ' + (i + 2) + ' không hợp lệ.');
  }
  sheet.getRange(1, 6, 1, 2).setValues([['ID cố định', 'Đã kiểm tra']]);
  if (count) {
    // Chỉ ghi vào ô còn trống; không ghi lại ID hay dấu kiểm đã có.
    for (let column = 5; column <= 6; column++) {
      let start = -1;
      let values = [];
      const flush = function () {
        if (start >= 0) sheet.getRange(start + 2, column + 1, values.length, 1).setValues(values);
        start = -1;
        values = [];
      };
      for (let i = 0; i < rows.length; i++) {
        const row = rows[i];
        if ((row[1] || row[2]) && row[column] === '') {
          if (start < 0) start = i;
          values.push([column === 5 ? Utilities.getUuid() : String(row[1] || '').includes('✅')]);
        } else flush();
      }
      flush();
    }
    sheet.getRange(2, 7, count, 1).setDataValidation(SpreadsheetApp.newDataValidation().requireCheckbox().build());
  }
  return sheet;
}

function withLock(fn) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) return reply({success: false, message: 'Sheet đang bận'});
  try { return reply(fn()); }
  catch (err) { return reply({success: false, message: String(err)}); }
  finally { lock.releaseLock(); }
}

function onOpen() {
  SpreadsheetApp.getUi().createMenu('🏥 Quản lý Lô thuốc')
    .addItem('Khởi tạo cột ID và kiểm tra', 'setupSheet')
    .addItem('Đánh lại số thứ tự', 'renumberSTT').addToUi();
}
function setupSheet() { getPreparedSheet(); }
function renumberSTT() {
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(TAB_NAME);
  if (!sheet || sheet.getLastRow() < 2) return;
  const values = Array.from({length: sheet.getLastRow() - 1}, function (_, i) { return [i + 1]; });
  sheet.getRange(2, 1, values.length, 1).setValues(values);
}

function doGet() {
  return withLock(function () {
    const sheet = getPreparedSheet();
    const count = Math.max(0, sheet.getLastRow() - 1);
    const values = count ? sheet.getRange(2, 1, count, 7).getValues() : [];
    return {success: true, batches: values.filter(function (r) { return r[1] || r[2]; }).map(function (r) {
      return {id: String(r[5]), batchNumber: String(r[1] || '').trim(), batchName: String(r[2] || '').trim(),
        labelColor: String(r[3] || '').toLowerCase().indexOf('xanh') >= 0 ? 'green' : 'white',
        importDate: r[4] instanceof Date ? Utilities.formatDate(r[4], Session.getScriptTimeZone() || 'GMT+7', 'yyyy-MM-dd') : String(r[4] || '').trim(),
        checked: r[6] === true};
    })};
  });
}

function doPost(e) {
  return withLock(function () {
    const data = JSON.parse(e.postData.contents);
    if (data.token !== SYNC_SECRET_TOKEN) throw new Error('Sai token');
    if (data.protocolVersion !== PROTOCOL_VERSION) throw new Error('Phiên bản client không tương thích');
    const sheet = getPreparedSheet();
    const p = data.payload || {};
    const count = Math.max(0, sheet.getLastRow() - 1);
    const ids = count ? sheet.getRange(2, 6, count, 1).getValues().map(function (r) { return String(r[0]); }) : [];
    if (data.action === 'CREATE_LOT') {
      if (!Array.isArray(p.items) || !p.items.length || p.items.some(function (v) { return !v.id || !v.name; })) throw new Error('Thiếu ID từng sản phẩm');
      p.items.forEach(function (item) {
        if (ids.indexOf(item.id) >= 0) return; // Retry an toàn theo ID.
        sheet.appendRow([sheet.getLastRow(), p.batchNumber, item.name, p.labelColor, p.importDate, item.id, false]);
        sheet.getRange(sheet.getLastRow(), 7).setDataValidation(SpreadsheetApp.newDataValidation().requireCheckbox().build());
        ids.push(item.id);
      });
    } else if (data.action === 'UPDATE_LOT' || data.action === 'SET_CHECKED') {
      const index = ids.indexOf(String(data.lotId));
      if (index < 0) throw new Error('Không tìm thấy ID sản phẩm trên Sheet');
      if (data.action === 'SET_CHECKED') {
        if (typeof p.checked !== 'boolean') throw new Error('Trạng thái kiểm tra không hợp lệ');
        sheet.getRange(index + 2, 7).setValue(p.checked);
      } else {
        sheet.getRange(index + 2, 2, 1, 4).setValues([[p.batchNumber, p.batchName, p.labelColor, p.importDate]]);
      }
    } else if (data.action !== 'DELETE_LOT') throw new Error('Action không hỗ trợ');
    return {success: true};
  });
}
