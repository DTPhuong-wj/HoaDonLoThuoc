import ExcelJS from 'exceljs';
import type { Batch } from '../types/pharmacy';
import { formatDateVN, getExpiryStatus, getTodayDateString } from './formatters';

export function createLotWorkbook(batches: Batch[]) {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Danh sách lô');
  sheet.columns = [
    { header: 'ID', key: 'id', width: 38 },
    { header: 'Mã lô', key: 'code', width: 20, style: { numFmt: '@' } },
    { header: 'Tên', key: 'name', width: 32, style: { numFmt: '@' } },
    { header: 'Nhãn', key: 'label', width: 16 },
    { header: 'Đã kiểm tra', key: 'checked', width: 18 },
    { header: 'Trạng thái hạn', key: 'status', width: 20 },
    { header: 'Hạn sử dụng', key: 'date', width: 18 },
    { header: 'Ghi chú', key: 'note', width: 45 },
  ];
  const statuses = { invalid: 'Chưa có ngày hợp lệ', safe: 'Còn hạn', expiring: 'Sắp hết hạn', expired: 'Đã hết hạn' };
  for (const batch of batches) {
    sheet.addRow({ id: batch.id, code: String(batch.batchNumber), name: String(batch.batchName),
      label: batch.labelColor === 'green' ? 'Nhãn xanh' : 'Nhãn trắng',
      checked: batch.checked ? 'Có' : 'Không', status: statuses[getExpiryStatus(batch.importDate)],
      date: formatDateVN(batch.importDate), note: batch.textWarning || '' });
  }
  sheet.getRow(1).font = { bold: true };
  sheet.views = [{ state: 'frozen', ySplit: 1 }];
  return workbook;
}

export async function downloadLotExcel(batches: Batch[]) {
  const buffer = await createLotWorkbook(batches).xlsx.writeBuffer();
  const blob = new Blob([new Uint8Array(buffer as unknown as ArrayBuffer)], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `DanhSach_LoThuoc_${getTodayDateString()}.xlsx`;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
