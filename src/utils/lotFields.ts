import { parseExpiryDate } from './formatters';

// Chỉ dùng cho mã và tên. Không suy diễn kiểu ngày hoặc số.
export const cleanLotText = (value: string) => value.trim().replace(/\s+/g, ' ');
const keyText = (value: string) => cleanLotText(value).normalize('NFC').toLocaleLowerCase('vi');
export const lotKey = (code: string, name: string, date: string) => JSON.stringify([keyText(code), keyText(name), date]);
export const looksLikeLegacyDate = (value: string) => /(?:GMT[+-]\d{4}|\b(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\b)/i.test(value) || /^\d{2}\/\d{2}\/\d{4}$|^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(value);

// Năm lấy từ hạn sử dụng của dòng, không lấy từ chuỗi ngày bị ép kiểu ở mã lô.
export function suggestedLotYear(code: string, expiry: string, warning?: string): string | null {
  const text = code.trim();
  const dateObjectText = /\b(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+\d{1,2}\s+\d{4}\s+\d{2}:\d{2}:\d{2}\s+GMT[+-]\d{4}/i.test(text);
  const flaggedDateCell = Boolean(warning) && (/^\d{1,2}\/\d{1,2}\/\d{4}$/.test(text) || /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(text));
  if (!dateObjectText && !flaggedDateCell) return null;
  const iso = parseExpiryDate(expiry);
  return iso ? iso.slice(0, 4) : null;
}

// Chỉ gọi cho ô ngày. Năm hai chữ số thuộc thế kỷ hiện tại.
export function formatDateInput(value: string): string {
  // Giữ dấu / người dùng tự nhập, kể cả ngày/tháng một chữ số.
  if (value.includes('/') || !/^\d{1,8}$/.test(value)) return value;
  const digits = value;
  return [digits.slice(0, 2), digits.slice(2, 4), digits.slice(4)].filter(Boolean).join('/');
}

// Dùng khi gõ số liên tục trong ô ngày. Dấu phân cách do ứng dụng tạo
// được bỏ trước khi định dạng lại ở lần gõ tiếp theo.
export function maskDateTyping(value: string, deleting = false): string {
  if (!/^[\d/]*$/.test(value)) return value;
  const digits = value.replace(/\//g, '');
  if (digits.length > 8) return value;
  const formatted = formatDateInput(digits);
  return !deleting && (digits.length === 2 || digits.length === 4) ? `${formatted}/` : formatted;
}
export function parseDateInput(value: string, year = new Date().getFullYear()): string | null {
  const text = formatDateInput(value.trim()).replace(/^(\d{1,2}\/\d{1,2})\/$/, '$1');
  const short = /^(\d{1,2})\/(\d{1,2})(?:\/(\d{2}|\d{4}))?$/.exec(text);
  if (short) {
    const fullYear = !short[3] ? year : short[3].length === 2 ? Math.floor(year / 100) * 100 + Number(short[3]) : Number(short[3]);
    return parseExpiryDate(`${short[1].padStart(2, '0')}/${short[2].padStart(2, '0')}/${String(fullYear).padStart(4, '0')}`);
  }
  return parseExpiryDate(text);
}
