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
  if (!/^[\d/]+$/.test(value) || value.replace(/\//g, '').length > 8) return value;
  const digits = value.replace(/\//g, '');
  return [digits.slice(0, 2), digits.slice(2, 4), digits.slice(4)].filter(Boolean).join('/');
}
export function parseDateInput(value: string, year = new Date().getFullYear()): string | null {
  const text = formatDateInput(value.trim());
  const short = /^(\d{2})\/(\d{2})(?:\/(\d{2}))?$/.exec(text);
  if (short) return parseExpiryDate(`${short[1]}/${short[2]}/${short[3] ? Math.floor(year / 100) * 100 + Number(short[3]) : year}`);
  return parseExpiryDate(text);
}
