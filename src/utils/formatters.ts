/**
 * Định dạng ngày YYYY-MM-DD sang định dạng hiển thị Việt Nam DD/MM/YYYY
 */
export function formatDateVN(dateStr: string | null | undefined): string {
  if (!dateStr) return '—';
  try {
    const parts = dateStr.split('T')[0].split('-');
    if (parts.length === 3) {
      return `${parts[2]}/${parts[1]}/${parts[0]}`;
    }
    const d = new Date(dateStr);
    if (!isNaN(d.getTime())) {
      const day = String(d.getDate()).padStart(2, '0');
      const month = String(d.getMonth() + 1).padStart(2, '0');
      const year = d.getFullYear();
      return `${day}/${month}/${year}`;
    }
    return dateStr;
  } catch {
    return dateStr;
  }
}

/**
 * Định dạng ngày giờ đầy đủ DD/MM/YYYY HH:mm:ss
 */
export function formatDateTimeVN(dateStr: string | null | undefined): string {
  if (!dateStr) return '—';
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return dateStr;
    const day = String(d.getDate()).padStart(2, '0');
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const year = d.getFullYear();
    const hours = String(d.getHours()).padStart(2, '0');
    const minutes = String(d.getMinutes()).padStart(2, '0');
    const seconds = String(d.getSeconds()).padStart(2, '0');
    return `${day}/${month}/${year} ${hours}:${minutes}:${seconds}`;
  } catch {
    return dateStr;
  }
}

/**
 * Lấy ngày hôm nay định dạng YYYY-MM-DD cho input date
 */
export function getTodayDateString(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Sinh ID duy nhất theo prefix chuẩn
 */
export function generateUniqueId(prefix = 'id'): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
}

// Ngưỡng theo tháng lịch; đổi sang số ngày bằng cách thay phép tính threshold bên dưới.
const EXPIRY_WARNING_MONTHS = 5;

/** Chỉ chấp nhận ngày lịch hợp lệ, không chuyển ngày qua UTC. */
export function parseExpiryDate(value: string | null | undefined): string | null {
  if (!value) return null;
  const text = value.trim();
  const iso = /^(\d{4})-(\d{2})-(\d{2})(?:T.*)?$/.exec(text);
  const vn = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(text);
  if (!iso && !vn) return null;
  const year = Number(iso ? iso[1] : vn![3]);
  const month = Number(iso ? iso[2] : vn![2]);
  const day = Number(iso ? iso[3] : vn![1]);
  if (year < 1 || month < 1 || month > 12 || day < 1) return null;
  const date = new Date(0);
  date.setFullYear(year, month - 1, day);
  date.setHours(0, 0, 0, 0);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return null;
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function getExpiryStatus(value: string | null | undefined): 'invalid' | 'safe' | 'expiring' | 'expired' {
  const iso = parseExpiryDate(value);
  if (!iso) return 'invalid';
  const [year, month, day] = iso.split('-').map(Number);
  const expiry = new Date(0);
  expiry.setFullYear(year, month - 1, day);
  expiry.setHours(0, 0, 0, 0);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  if (expiry < today) return 'expired';
  // Giới hạn ngày cuối tháng để 31/1 + 5 tháng không tràn sang tháng sau.
  const threshold = new Date(today);
  threshold.setDate(1);
  threshold.setMonth(threshold.getMonth() + EXPIRY_WARNING_MONTHS);
  const lastDay = new Date(threshold.getFullYear(), threshold.getMonth() + 1, 0).getDate();
  threshold.setDate(Math.min(today.getDate(), lastDay));
  return expiry <= threshold ? 'expiring' : 'safe';
}
