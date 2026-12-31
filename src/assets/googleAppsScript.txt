/* Google Apps Script: A:E giữ nguyên, F: ID cố định, G: đã kiểm tra. */
const TAB_NAME = 'QUAN_LY_LO_THUOC';
const SYNC_SECRET_TOKEN = 'mint_pharma_secure_sync_secret_token_2026';
const PROTOCOL_VERSION = 2;

function lotText(value) {
  return String(value == null ? '' : value).trim().replace(/\s+/g, ' ');
}
function lotKey(code, name, date) {
  return JSON.stringify([lotText(code).normalize('NFC').toLocaleLowerCase('vi'),
    lotText(name).normalize('NFC').toLocaleLowerCase('vi'), String(date || '')]);
}
function sheetDate(value) {
  if (value instanceof Date) return Utilities.formatDate(value, Session.getScriptTimeZone() || 'GMT+7', 'yyyy-MM-dd');
  const text = String(value || '').trim();
  const vn = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(text);
  return vn ? vn[3] + '-' + vn[2] + '-' + vn[1] : text;
}
// B/C là văn bản. Chỉ đọc phần hiển thị của ô kiểu số/ngày cũ và báo để đối chiếu.
function lotCell(value, display) {
  return value instanceof Date || typeof value === 'number' ? String(display) : String(value == null ? '' : value).trim();
}
function needsTextReview(value) {
  return value instanceof Date || typeof value === 'number' ||
    /GMT[+-]\d{4}|^\d{2}\/\d{2}\/\d{4}$/.test(String(value || ''));
}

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
        if ((row[1] !== '' || row[2] !== '') && row[column] === '') {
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
  try {
    const result = fn();
    // Ghi xong vào Sheet trước khi nhả khóa cho yêu cầu tiếp theo.
    SpreadsheetApp.flush();
    return reply(result);
  }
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
    const display = count ? sheet.getRange(2, 1, count, 7).getDisplayValues() : [];
    return {success: true, supportsDuplicateDelete: true, batches: values.map(function (r, i) {
      if (r[1] === '' && r[2] === '') return null;
      return {id: String(r[5]), batchNumber: lotCell(r[1], display[i][1]), batchName: lotCell(r[2], display[i][2]),
        textWarning: needsTextReview(r[1]) || needsTextReview(r[2]) ? 'Mã hoặc tên từng được lưu dạng số/ngày. Hãy đối chiếu và sửa nếu cần; số 0 đã mất không thể tự khôi phục.' : undefined,
        labelColor: String(r[3] || '').toLowerCase().indexOf('xanh') >= 0 ? 'green' : 'white',
        importDate: sheetDate(r[4]),
        checked: r[6] === true};
    }).filter(Boolean)};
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
    const rows = count ? sheet.getRange(2, 1, count, 7).getValues() : [];
    const display = count ? sheet.getRange(2, 1, count, 7).getDisplayValues() : [];
    const keys = rows.map(function (r, i) { return lotKey(lotCell(r[1], display[i][1]), lotCell(r[2], display[i][2]), sheetDate(r[4])); });
    if (data.action === 'CREATE_LOT') {
      if (!Array.isArray(p.items) || !p.items.length || p.items.some(function (v) { return !v.id || !v.name; })) throw new Error('Thiếu ID từng sản phẩm');
      const code = lotText(p.batchNumber);
      if (!code) throw new Error('Mã lô không được rỗng');
      const plannedIds = ids.slice();
      const plannedKeys = keys.slice();
      p.items.forEach(function (item) {
        if (plannedIds.indexOf(String(item.id)) >= 0) return;
        const name = lotText(item.name);
        if (!name) throw new Error('Tên lô không được rỗng');
        const key = lotKey(code, name, p.importDate);
        if (plannedKeys.indexOf(key) >= 0) throw new Error('Mã, tên và ngày của lô đã tồn tại');
        plannedIds.push(String(item.id)); plannedKeys.push(key);
      });
      p.items.forEach(function (item) {
        if (ids.indexOf(String(item.id)) >= 0) return; // Retry theo ID cố định.
        sheet.getRange(sheet.getLastRow() + 1, 2, 1, 2).setNumberFormat('@');
        sheet.appendRow([sheet.getLastRow(), code, lotText(item.name), p.labelColor, p.importDate, item.id, false]);
        sheet.getRange(sheet.getLastRow(), 7).setDataValidation(SpreadsheetApp.newDataValidation().requireCheckbox().build());
        ids.push(item.id);
      });
    } else if (data.action === 'DELETE_LOT' && p.keepId) {
      const target = ids.indexOf(String(data.lotId));
      const keeper = ids.indexOf(String(p.keepId));
      if (keeper < 0 || String(data.lotId) === String(p.keepId)) throw new Error('Không tìm thấy dòng cần giữ');
      const archive = PropertiesService.getScriptProperties();
      const archiveKey = 'duplicate_archive_' + String(data.lotId);
      if (target < 0) {
        const saved = archive.getProperty(archiveKey);
        if (saved && JSON.parse(saved).keepId === String(p.keepId)) return {success: true};
        throw new Error('Không tìm thấy bản trùng');
      }
      if (keys[target] !== keys[keeper] || lotText(rows[target][3]).toLocaleLowerCase('vi') !== lotText(rows[keeper][3]).toLocaleLowerCase('vi'))
        throw new Error('Hai dòng không còn trùng mã, tên, ngày và nhãn');
      const rowNumber = target + 2;
      const lastColumn = sheet.getLastColumn();
      if (lastColumn > 7) {
        const extra = sheet.getRange(rowNumber, 8, 1, lastColumn - 7);
        if (extra.getValues()[0].some(function (v) { return v !== ''; }) ||
            extra.getFormulas()[0].some(function (v) { return v !== ''; }))
          throw new Error('Dòng có dữ liệu ngoài cột G, cần đối chiếu thủ công');
      }
      // Lưu bản gốc trước khi xóa để có thể đối chiếu/khôi phục.
      const snapshot = {keepId: String(p.keepId), row: rowNumber, values: rows[target],
        formulas: sheet.getRange(rowNumber, 1, 1, 7).getFormulas()[0], archivedAt: new Date().toISOString()};
      archive.setProperty(archiveKey, JSON.stringify(snapshot));
      if (rows[target][6] === true && rows[keeper][6] !== true) sheet.getRange(keeper + 2, 7).setValue(true);
      SpreadsheetApp.flush();
      sheet.deleteRow(rowNumber);
    } else if (data.action === 'UPDATE_LOT' || data.action === 'SET_CHECKED') {
      const index = ids.indexOf(String(data.lotId));
      if (index < 0) throw new Error('Không tìm thấy ID sản phẩm trên Sheet');
      if (data.action === 'SET_CHECKED') {
        if (typeof p.checked !== 'boolean') throw new Error('Trạng thái kiểm tra không hợp lệ');
        sheet.getRange(index + 2, 7).setValue(p.checked);
      } else {
        const code = lotText(p.batchNumber), name = lotText(p.batchName);
        if (!code || !name) throw new Error('Mã và tên lô không được rỗng');
        const key = lotKey(code, name, p.importDate);
        if (key !== keys[index] && keys.some(function (k, i) { return i !== index && k === key && ids[i]; }))
          throw new Error('Mã, tên và ngày của lô đã tồn tại');
        // Không ghi lại ô văn bản cũ nếu người dùng chưa sửa ô đó.
        [code, name].forEach(function (value, col) {
          if (value !== lotCell(rows[index][col + 1], display[index][col + 1])) {
            sheet.getRange(index + 2, col + 2).setNumberFormat('@').setValue(value);
          }
        });
        sheet.getRange(index + 2, 4, 1, 2).setValues([[p.labelColor, p.importDate]]);
      }
    } else if (data.action !== 'DELETE_LOT') throw new Error('Action không hỗ trợ');
    return {success: true};
  });
}
