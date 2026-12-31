import type {
  Batch,
  BatchStatistics,
  SystemSettings,
  SyncEvent,
  SyncAction,
  LabelColor,
} from '../types/pharmacy';
import { generateUniqueId, getTodayDateString } from '../utils/formatters';
import { cleanLotText, lotKey, looksLikeLegacyDate, suggestedLotYear } from '../utils/lotFields';

const STORAGE_KEYS = {
  BATCHES: 'mint_pharma_batches_simple',
  SYNC_QUEUE: 'mint_pharma_sync_queue_simple',
  SETTINGS: 'mint_pharma_settings_simple',
};

const DEFAULT_SETTINGS: SystemSettings = {
  googleAppsScriptUrl: 'https://script.google.com/macros/s/AKfycbzohYVvWBSw_VqAmmdCMZvqjyqryq7nKmTMdh-rvlQQi85vQXK3AoFq-ow7KgmjyZyK/exec',
  sheetsSyncSecret: 'mint_pharma_secure_sync_secret_token_2026',
  defaultUser: 'Dược sĩ quản lý kho',
};

async function fetchSheet(url: string, options?: RequestInit): Promise<Response> {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 20000);
  try { return await fetch(url, { ...options, signal: controller.signal }); }
  finally { window.clearTimeout(timeout); }
}

export class StorageService {
  private isProcessingQueue = false;
  private queueProcessing: Promise<{ total: number; successCount: number; failedCount: number }> | null = null;
  private automaticSync: Promise<{ success: boolean; count: number; message: string }> | null = null;

  constructor() {
    this.initLocalStorage();
  }

  private initLocalStorage(): void {
    try {
      if (typeof window === 'undefined') return;

      const existingRaw = localStorage.getItem(STORAGE_KEYS.BATCHES);
      if (existingRaw) {
        try {
          JSON.parse(existingRaw);
        } catch {
          console.warn('[StorageService] Dữ liệu cục bộ không đọc được; giữ nguyên để đối chiếu.');
        }
      } else {
        localStorage.setItem(STORAGE_KEYS.BATCHES, JSON.stringify([]));
      }

      if (!localStorage.getItem(STORAGE_KEYS.SETTINGS)) {
        localStorage.setItem(STORAGE_KEYS.SETTINGS, JSON.stringify(DEFAULT_SETTINGS));
      }
      if (!localStorage.getItem(STORAGE_KEYS.SYNC_QUEUE)) {
        localStorage.setItem(STORAGE_KEYS.SYNC_QUEUE, JSON.stringify([]));
      }
    } catch (e) {
      console.error('[StorageService] Lỗi khởi tạo LocalStorage:', e);
    }
  }

  getSettings(): SystemSettings {
    try {
      if (typeof window === 'undefined') return DEFAULT_SETTINGS;
      const raw = localStorage.getItem(STORAGE_KEYS.SETTINGS);
      if (raw) return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
    } catch { }
    return DEFAULT_SETTINGS;
  }

  saveSettings(newSettings: Partial<SystemSettings>): SystemSettings {
    const current = this.getSettings();
    const updated = { ...current, ...newSettings };
    if (typeof window !== 'undefined') {
      localStorage.setItem(STORAGE_KEYS.SETTINGS, JSON.stringify(updated));
    }
    return updated;
  }

  isSheetConnected(): boolean {
    const s = this.getSettings();
    return Boolean(s.googleAppsScriptUrl && s.googleAppsScriptUrl.trim().length > 0);
  }

  private getRawBatches(): Batch[] {
    try {
      if (typeof window === 'undefined') return [];
      const raw = localStorage.getItem(STORAGE_KEYS.BATCHES);
      if (!raw) return [];
      const list = JSON.parse(raw);
      if (!Array.isArray(list)) return [];
      let legacyChecked: Record<string, boolean> = {};
      try { legacyChecked = JSON.parse(localStorage.getItem('donthuoc_ct:product_checked:v1') || '{}') || {}; } catch { /* Giữ dữ liệu đang có. */ }
      return list.map((b) => ({
        id: b.id,
        batchNumber: String(b.batchNumber ?? ''),
        batchName: String(b.batchName ?? ''),
        textWarning: b.textWarning || (looksLikeLegacyDate(String(b.batchNumber ?? '')) || looksLikeLegacyDate(String(b.batchName ?? '')) ? 'Mã hoặc tên có dạng ngày cũ. Hãy đối chiếu trước khi sửa.' : undefined),
        labelColor: (b.labelColor === 'white' ? 'white' : 'green') as LabelColor,
        importDate: b.importDate || '',
        checked: b.checked === true || (b.checked === undefined && legacyChecked[b.id] === true),
        status: b.status === 'deleted' ? 'deleted' : 'active',
        createdAt: b.createdAt || new Date().toISOString(),
        updatedAt: b.updatedAt || new Date().toISOString(),
      }));
    } catch {
      return [];
    }
  }

  private saveRawBatches(batches: Batch[]): void {
    try {
      if (typeof window !== 'undefined') {
        localStorage.setItem(STORAGE_KEYS.BATCHES, JSON.stringify(batches));
      }
    } catch (e) {
      console.error('[StorageService] Lỗi lưu lô thuốc:', e);
    }
  }

  getBatches(includeDeleted = false): Batch[] {
    const list = this.getRawBatches();
    return includeDeleted ? list : list.filter((b) => b.status !== 'deleted');
  }

  getBatchById(id: string): Batch | null {
    const all = this.getBatches(true);
    return all.find((b) => b.id === id) || null;
  }

  getStatistics(): BatchStatistics {
    const batches = this.getBatches(false);
    let greenLabelCount = 0;
    let whiteLabelCount = 0;

    batches.forEach((b) => {
      if (b.labelColor === 'green') {
        greenLabelCount++;
      } else {
        whiteLabelCount++;
      }
    });

    return {
      totalBatches: batches.length,
      greenLabelCount,
      whiteLabelCount,
    };
  }

  /**
   * Thêm mới Lô thuốc: HỖ TRỢ TÁCH TỪNG TÊN THUỐC THÀNH TỪNG DÒNG RIÊNG BIỆT
   */
  async createBatches(data: {
    batchNumber: string;
    batchNames: string[]; // Danh sách các tên thuốc tách riêng
    labelColor: LabelColor;
    importDate: string;
  }): Promise<{ success: boolean; message: string; count: number; batches: Batch[] }> {
    const now = new Date().toISOString();
    const batchNumber = cleanLotText(data.batchNumber);
    if (!batchNumber) throw new Error('Vui lòng nhập mã lô');
    const labelColor = data.labelColor || 'green';
    const importDate = data.importDate || getTodayDateString();

    // Lọc danh sách tên thuốc, loại bỏ dòng trống
    const names = data.batchNames
      .map(cleanLotText)
      .filter((n) => n.length > 0);

    if (names.length === 0) {
      throw new Error('Vui lòng nhập ít nhất 1 tên thuốc');
    }

    const createdBatches: Batch[] = [];
    const currentBatches = this.getRawBatches();
    const keys = new Set(currentBatches.filter((b) => b.status !== 'deleted').map((b) => lotKey(b.batchNumber, b.batchName, b.importDate)));
    for (const name of names) {
      const key = lotKey(batchNumber, name, importDate);
      if (keys.has(key)) throw new Error(`Lô ${batchNumber} / ${name} cùng ngày đã tồn tại.`);
      keys.add(key);
    }

    names.forEach((medName) => {
      const newBatch: Batch = {
        id: typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : generateUniqueId('med'),
        batchNumber,
        batchName: medName,
        labelColor,
        importDate,
        status: 'active',
        createdAt: now,
        updatedAt: now,
      };
      createdBatches.push(newBatch);
      currentBatches.push(newBatch);
    });

    this.saveRawBatches(currentBatches);

    // Gửi sự kiện CREATE_LOT sang Google Sheet để lưu từng dòng riêng biệt
    const labelColorText = labelColor === 'green' ? 'Nhãn xanh' : 'Nhãn trắng';
    this.enqueueSyncEvent('CREATE_LOT', createdBatches[0].id, {
      batchNumber,
      batchNames: names,
      items: createdBatches.map((batch) => ({ id: batch.id, name: batch.batchName })),
      labelColor: labelColorText,
      importDate,
    });

    void this.processSyncQueue();

    return {
      success: true,
      message: `Đã lưu ${names.length} tên thuốc trên máy, đang đồng bộ Sheet.`,
      count: names.length,
      batches: createdBatches,
    };
  }

  // Tương thích ngược nếu gọi đơn lẻ
  async createBatch(data: {
    batchNumber: string;
    batchName: string;
    labelColor: LabelColor;
    importDate: string;
  }): Promise<{ success: boolean; message: string; batch: Batch }> {
    const res = await this.createBatches({
      batchNumber: data.batchNumber,
      batchNames: [data.batchName],
      labelColor: data.labelColor,
      importDate: data.importDate,
    });
    return {
      success: res.success,
      message: res.message,
      batch: res.batches[0],
    };
  }

  /**
   * Cập nhật thông tin dòng thuốc
   */
  async updateBatch(
    id: string,
    updates: Partial<Batch>
  ): Promise<{ success: boolean; message: string; batch: Batch }> {
    const batches = this.getRawBatches();
    const index = batches.findIndex((b) => b.id === id);

    if (index === -1) {
      throw new Error(`Không tìm thấy dòng thuốc có ID: ${id}`);
    }

    const current = batches[index];
    const now = new Date().toISOString();

    const updated: Batch = {
      ...current,
      ...updates,
      id: current.id,
      createdAt: current.createdAt,
      updatedAt: now,
    };
    updated.batchNumber = cleanLotText(updated.batchNumber);
    updated.batchName = cleanLotText(updated.batchName);
    if (!updated.batchNumber || !updated.batchName) throw new Error('Mã và tên lô không được để trống.');
    const key = lotKey(updated.batchNumber, updated.batchName, updated.importDate);
    if (key !== lotKey(current.batchNumber, current.batchName, current.importDate) && batches.some((b) => b.id !== id && b.status !== 'deleted' && lotKey(b.batchNumber, b.batchName, b.importDate) === key)) {
      throw new Error('Mã, tên và ngày của lô đã tồn tại.');
    }
    updated.textWarning = updated.batchNumber === current.batchNumber && updated.batchName === current.batchName
      ? current.textWarning : undefined;

    batches[index] = updated;
    this.saveRawBatches(batches);

    const labelColorText = updated.labelColor === 'green' ? 'Nhãn xanh' : 'Nhãn trắng';
    this.enqueueSyncEvent('UPDATE_LOT', id, {
      batchNumber: updated.batchNumber,
      batchName: updated.batchName,
      labelColor: labelColorText,
      importDate: updated.importDate,
      oldBatchNumber: current.batchNumber,
      oldBatchName: current.batchName,
    });

    void this.processSyncQueue();

    return {
      success: true,
      message: 'Đã lưu thay đổi trên máy, đang đồng bộ Sheet.',
      batch: updated,
    };
  }

  setBatchChecked(id: string, checked: boolean): void {
    const batches = this.getRawBatches();
    const batch = batches.find((item) => item.id === id);
    if (!batch) throw new Error('Không tìm thấy sản phẩm');
    batch.checked = checked;
    this.saveRawBatches(batches);
    this.enqueueSyncEvent('SET_CHECKED', id, {
      batchNumber: batch.batchNumber, batchName: batch.batchName,
      labelColor: batch.labelColor, importDate: batch.importDate, checked,
    });
    void this.processSyncQueue();
  }

  // Chỉ xóa bản trùng đã chọn, luôn giữ ít nhất một dòng cùng khóa.
  async deleteDuplicate(id: string, keepId: string): Promise<void> {
    const url = this.getSettings().googleAppsScriptUrl?.trim();
    if (!url) throw new Error('Chưa kết nối Sheet.');
    const response = await fetchSheet(url, { method: 'GET' });
    const capabilities = await response.json();
    if (!response.ok || capabilities.success !== true || capabilities.protocolVersion !== 2 || !capabilities.supportsDuplicateDelete)
      throw new Error('Cần cập nhật Apps Script để xóa bản trùng an toàn.');
    const batches = this.getRawBatches();
    const duplicate = batches.find(b => b.id === id && b.status === 'active');
    const keeper = batches.find(b => b.id === keepId && b.status === 'active');
    if (!duplicate || !keeper || id === keepId ||
      lotKey(duplicate.batchNumber, duplicate.batchName, duplicate.importDate) !== lotKey(keeper.batchNumber, keeper.batchName, keeper.importDate) ||
      duplicate.labelColor !== keeper.labelColor) {
      throw new Error('Hai dòng phải trùng mã, tên, ngày và nhãn. Hãy tải lại để đối chiếu.');
    }
    keeper.checked = Boolean(keeper.checked || duplicate.checked);
    duplicate.status = 'deleted';
    this.saveRawBatches(batches);
    this.enqueueSyncEvent('DELETE_LOT', id, {
      batchNumber: duplicate.batchNumber, batchName: duplicate.batchName,
      labelColor: duplicate.labelColor, importDate: duplicate.importDate, keepId,
    });
    void this.processSyncQueue();
  }

  /**
   * Xóa dòng thuốc trên Website (KHÔNG CẬP NHẬT HOẶC XÓA TRÊN GOOGLE SHEET)
   * Sheet chỉ lưu khi thêm mới và sửa.
   */
  async deleteBatch(id: string): Promise<{ success: boolean; message: string }> {
    const batches = this.getRawBatches();
    const index = batches.findIndex((b) => b.id === id);

    if (index === -1) {
      throw new Error(`Không tìm thấy dòng thuốc để xóa: ${id}`);
    }

    const current = batches[index];
    current.status = 'deleted';
    current.updatedAt = new Date().toISOString();

    batches[index] = current;
    this.saveRawBatches(batches);

    // Lưu ý: Theo yêu cầu, khi xóa trên web thì KHÔNG cập nhật hay gửi lệnh xóa sang Google Sheet
    // Dữ liệu trên Google Sheet được giữ nguyên an toàn tuyệt đối.

    return {
      success: true,
      message: 'Đã xóa trên website (Dữ liệu trên Google Sheet được giữ nguyên).',
    };
  }

  getSyncQueue(): SyncEvent[] {
    try {
      if (typeof window === 'undefined') return [];
      const raw = localStorage.getItem(STORAGE_KEYS.SYNC_QUEUE);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  }

  private saveSyncQueue(queue: SyncEvent[]): void {
    try {
      if (typeof window !== 'undefined') {
        localStorage.setItem(STORAGE_KEYS.SYNC_QUEUE, JSON.stringify(queue));
        window.dispatchEvent(new Event('donthuoc:sync-queue'));
      }
    } catch (e) {
      console.error('[StorageService] Lỗi lưu hàng đợi:', e);
    }
  }

  enqueueSyncEvent(action: SyncAction, lotId: string, payload: any): SyncEvent {
    const queue = this.getSyncQueue();
    const event: SyncEvent = {
      id: generateUniqueId('sq'),
      eventId: generateUniqueId('evt_' + action.toLowerCase()),
      action,
      lotId,
      timestamp: new Date().toISOString(),
      payload,
      status: 'pending',
      retryCount: 0,
    };

    queue.push(event);
    this.saveSyncQueue(queue);
    return event;
  }

  // Trước khi có ID trên Sheet, client dùng ID theo vị trí dòng. Chỉ chuyển
  // một thao tác cũ khi số lô và tên cũ xác định được đúng một dòng duy nhất.
  private reconcileLegacyUpdates(rows: any[]): void {
    const queue = this.getSyncQueue();
    const batches = this.getRawBatches();
    let changed = false;
    for (const event of queue) {
      if (event.status === 'synced' || event.action !== 'UPDATE_LOT' || !/^(batch_sheet_\d+|sheet_row_\d+_.*)$/.test(event.lotId)) continue;
      if (typeof event.payload.oldBatchNumber !== 'string' || typeof event.payload.oldBatchName !== 'string') continue;
      const matches = rows.filter((row) => String(row.batchNumber || '').trim() === event.payload.oldBatchNumber!.trim()
        && String(row.batchName || '').trim() === event.payload.oldBatchName!.trim());
      const local = batches.filter((batch) => batch.id === event.lotId);
      if (matches.length !== 1 || local.length !== 1 || typeof matches[0].id !== 'string' || !matches[0].id
        || batches.some((batch) => batch.id === matches[0].id)
        || queue.some((item) => item.action === 'CREATE_LOT' && item.lotId === event.lotId && item.status !== 'synced')) continue;
      const oldId = event.lotId;
      const newId = matches[0].id as string;
      for (const item of queue) if (item.status !== 'synced' && item.lotId === oldId) item.lotId = newId;
      local[0].id = newId;
      try {
        const legacy = JSON.parse(localStorage.getItem('donthuoc_ct:product_checked:v1') || '{}');
        if (legacy[oldId]) { legacy[newId] = true; delete legacy[oldId]; localStorage.setItem('donthuoc_ct:product_checked:v1', JSON.stringify(legacy)); }
      } catch { /* Giữ nguyên dấu kiểm cũ nếu dữ liệu không đọc được. */ }
      changed = true;
    }
    if (changed) { this.saveRawBatches(batches); this.saveSyncQueue(queue); }
  }

  processSyncQueue(): Promise<{ total: number; successCount: number; failedCount: number }> {
    if (this.queueProcessing) return this.queueProcessing;
    this.isProcessingQueue = true;
    this.queueProcessing = this.runSyncQueue().finally(() => {
      this.isProcessingQueue = false;
      this.queueProcessing = null;
    });
    return this.queueProcessing;
  }

  private async runSyncQueue(): Promise<{ total: number; successCount: number; failedCount: number }> {

    const settings = this.getSettings();
    const gasUrl = settings.googleAppsScriptUrl?.trim();

    if (!gasUrl) {
      return { total: 0, successCount: 0, failedCount: 0 };
    }

    if (!this.getSyncQueue().some((event) => event.status === 'pending' || event.status === 'failed')) {
      return { total: 0, successCount: 0, failedCount: 0 };
    }

    // Chặn gửi tới Apps Script cũ trước khi thay đổi bất kỳ dữ liệu nào.
    try {
      const probe = await fetchSheet(gasUrl, { method: 'GET' });
      const version = await probe.json();
      if (!probe.ok || version.protocolVersion !== 2 || version.success !== true) throw new Error('Cần triển khai Apps Script phiên bản mới');
      if (!version.supportsDuplicateDelete && this.getSyncQueue().some(e => e.status !== 'synced' && e.action === 'DELETE_LOT' && e.payload.keepId)) {
        throw new Error('Cần cập nhật Apps Script để xóa bản trùng an toàn');
      }
      if (Array.isArray(version.batches)) this.reconcileLegacyUpdates(version.batches);
    } catch (err: any) {
      const queue = this.getSyncQueue();
      const first = queue.find((event) => event.status === 'pending' || event.status === 'failed');
      if (first) {
        first.status = 'failed';
        first.errorMessage = err?.message || 'Không kết nối được Apps Script';
        this.saveSyncQueue(queue);
      }
      return { total: 0, successCount: 0, failedCount: 1 };
    }
    const queue = this.getSyncQueue();
    const pendingEvents = queue.filter((e) => e.status === 'pending' || e.status === 'failed');

    let successCount = 0;
    let failedCount = 0;
    const attempted = new Set<string>();

    for (const event of pendingEvents) {
      attempted.add(event.eventId);
      try {
        event.lastAttempt = new Date().toISOString();
        event.retryCount = (event.retryCount || 0) + 1;

        if (event.action === 'CREATE_LOT' && (!event.payload.items || !event.payload.items.length)) {
          throw new Error('Sự kiện cũ thiếu ID cố định; cần đối chiếu trước khi gửi');
        }
        const requestBody = {
          protocolVersion: 2,
          token: settings.sheetsSyncSecret,
          eventId: event.eventId,
          action: event.action,
          lotId: event.lotId,
          timestamp: event.timestamp,
          payload: event.payload,
        };

        const response = await fetchSheet(gasUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'text/plain;charset=utf-8',
          },
          body: JSON.stringify(requestBody),
        });

        if (!response.ok) throw new Error(`Lỗi HTTP ${response.status}`);
        const resJson = await response.json();
        if (resJson?.success !== true || resJson?.protocolVersion !== 2) {
          event.status = 'failed';
          event.errorMessage = resJson?.message || resJson?.error || 'Sheet chưa xác nhận đồng bộ';
          failedCount++;
        } else {
          event.status = 'synced';
          event.errorMessage = undefined;
          successCount++;
        }
      } catch (err: any) {
        event.status = 'failed';
        event.errorMessage = err.message || 'Lỗi kết nối';
        failedCount++;
      }
      // Giữ thứ tự thao tác để tick cũ thất bại không ghi đè tick mới khi thử lại.
      if (event.status === 'failed') break;
    }

    // Giữ các sự kiện mới được thêm trong lúc đang chờ mạng.
    const processed = new Map(pendingEvents.filter((event) => attempted.has(event.eventId)).map((event) => [event.eventId, event]));
    this.saveSyncQueue(this.getSyncQueue().map((event) => processed.get(event.eventId) || event));
    if (failedCount === 0 && this.getSyncQueue().some((event) => event.status === 'pending' && !processed.has(event.eventId))) {
      const next = await this.runSyncQueue();
      return { total: pendingEvents.length + next.total, successCount: successCount + next.successCount, failedCount: next.failedCount };
    }

    return {
      total: pendingEvents.length,
      successCount,
      failedCount,
    };
  }

  syncFromSheetAutomatically(): Promise<{ success: boolean; count: number; message: string }> {
    if (this.automaticSync) return this.automaticSync;
    this.automaticSync = (async () => {
      if (!this.isSheetConnected()) return { success: false, count: 0, message: 'Chưa cấu hình kết nối Sheet.' };
      await this.processSyncQueue();
      const blocked = this.getSyncQueue().find((event) => event.status !== 'synced');
      if (blocked) {
        return { success: false, count: 0, message: `Còn thay đổi chưa gửi được tới Sheet${blocked.errorMessage ? ` (${blocked.errorMessage})` : ''}; dữ liệu trên máy được giữ lại.` };
      }
      return this.fetchBatchesFromSheet();
    })().finally(() => { this.automaticSync = null; });
    return this.automaticSync;
  }

  async fetchBatchesFromSheet(): Promise<{ success: boolean; count: number; message: string }> {
    const settings = this.getSettings();
    const gasUrl = settings.googleAppsScriptUrl?.trim();

    if (!gasUrl) {
      return { success: false, count: 0, message: 'Chưa nhập URL Google Sheet' };
    }

    try {
      if (this.isProcessingQueue || this.getSyncQueue().some((event) => event.status !== 'synced')) {
        throw new Error('Còn thay đổi chưa đồng bộ; dữ liệu trên máy được giữ lại');
      }
      const beforeBatches = JSON.stringify(this.getRawBatches());
      const beforeQueue = JSON.stringify(this.getSyncQueue());
      const response = await fetchSheet(gasUrl, { method: 'GET' });
      if (!response.ok) {
        throw new Error(`Máy chủ Google phản hồi mã lỗi HTTP ${response.status}`);
      }

      const data = await response.json();
      if (!data.success || data.protocolVersion !== 2 || !Array.isArray(data.batches)) {
        throw new Error(data.message || data.error || 'Cần triển khai Apps Script phiên bản mới');
      }

      // Không ghi đè nếu người dùng hoặc một tab khác đã thay đổi dữ liệu trong lúc tải.
      if (this.isProcessingQueue || beforeBatches !== JSON.stringify(this.getRawBatches()) || beforeQueue !== JSON.stringify(this.getSyncQueue())) {
        throw new Error('Dữ liệu vừa thay đổi trong lúc tải; vui lòng thử lại');
      }
      const local = this.getRawBatches();
      const ids = new Set<string>();
      const key = (b: { batchNumber: string; batchName: string }) => JSON.stringify([b.batchNumber.trim(), b.batchName.trim()]);
      const localByKey = new Map<string, Batch[]>();
      const remoteByKey = new Map<string, number>();
      for (const batch of local) localByKey.set(key(batch), [...(localByKey.get(key(batch)) || []), batch]);
      for (const row of data.batches) {
        if (typeof row.id !== 'string' || !row.id || ids.has(row.id) || typeof row.checked !== 'boolean') throw new Error('Sheet có ID trùng hoặc trạng thái kiểm tra không hợp lệ');
        ids.add(row.id);
        const k = key({ batchNumber: String(row.batchNumber || ''), batchName: String(row.batchName || '') });
        remoteByKey.set(k, (remoteByKey.get(k) || 0) + 1);
      }
      let legacy: Record<string, boolean> = {};
      try { legacy = JSON.parse(localStorage.getItem('donthuoc_ct:product_checked:v1') || '{}'); } catch { /* Không sửa dữ liệu cũ. */ }
      const batchesFromSheet: Batch[] = data.batches.map((b: any) => {
        const batchNumber = String(b.batchNumber || '');
        const batchName = String(b.batchName || '');
        const matches = localByKey.get(key({ batchNumber, batchName })) || [];
        const match = local.find((item) => item.id === b.id) || (matches.length === 1 && remoteByKey.get(key({ batchNumber, batchName })) === 1 ? matches[0] : undefined);
        return { id: b.id, batchNumber, batchName, textWarning: b.textWarning || (looksLikeLegacyDate(batchNumber) || looksLikeLegacyDate(batchName) ? 'Mã hoặc tên có dạng ngày cũ. Hãy đối chiếu trước khi sửa.' : undefined), labelColor: b.labelColor === 'white' ? 'white' : 'green',
          importDate: b.importDate || '', checked: b.checked, status: 'active',
          createdAt: match?.createdAt || b.createdAt || new Date().toISOString(), updatedAt: b.updatedAt || new Date().toISOString() };
      });
      // Kiểm tra toàn bộ trước khi chuyển bất cứ dấu tick cũ nào.
      const migration: { oldId: string; target: Batch }[] = [];
      for (const old of local) {
        if (!legacy[old.id]) continue;
        const matches = batchesFromSheet.filter((b) => key(b) === key(old));
        if ((localByKey.get(key(old)) || []).length !== 1 || matches.length !== 1) {
          throw new Error('Có dấu kiểm cũ không xác định được duy nhất trên Sheet; cần đối chiếu thủ công trước khi đồng bộ');
        }
        migration.push({ oldId: old.id, target: matches[0] });
      }
      for (const { oldId, target } of migration) {
        if (!target.checked) {
          target.checked = true;
          this.enqueueSyncEvent('SET_CHECKED', target.id, { batchNumber: target.batchNumber, batchName: target.batchName, labelColor: target.labelColor, importDate: target.importDate, checked: true });
        }
        delete legacy[oldId];
      }
      if (migration.length) localStorage.setItem('donthuoc_ct:product_checked:v1', JSON.stringify(legacy));

      this.saveRawBatches(batchesFromSheet);
      // Sửa riêng mã lô bị ép thành ngày theo năm hạn sử dụng của chính dòng.
      // Dùng luồng UPDATE_LOT theo ID để giữ nguyên tên, hạn và dấu kiểm.
      let repaired = 0;
      let skipped = 0;
      for (const batch of batchesFromSheet) {
        const year = suggestedLotYear(batch.batchNumber, batch.importDate, batch.textWarning);
        if (!year) continue;
        try {
          await this.updateBatch(batch.id, { batchNumber: year });
          repaired++;
        } catch {
          // Có thể trùng khóa với dòng khác. Giữ nguyên để người dùng đối chiếu.
          skipped++;
        }
      }
      if (migration.length || repaired) void this.processSyncQueue();

      return {
        success: true,
        count: batchesFromSheet.length,
        message: `Đã nạp ${batchesFromSheet.length} dòng thuốc từ Sheet về Web.${repaired ? ` Đã sửa ${repaired} mã theo năm hạn sử dụng, đang đồng bộ.` : ''}${skipped ? ` Có ${skipped} mã cần đối chiếu do trùng.` : ''}`,
      };
    } catch (err: any) {
      return {
        success: false,
        count: 0,
        message: err.message || 'Lỗi kết nối tới URL Google Sheet',
      };
    }
  }

  exportBatchesAsCSV(): string {
    const batches = this.getBatches(false);
    const headers = ['stt', 'lô thuốc', 'tên thuốc', 'nhãn', 'ngày nhập'];

    const rows = batches.map((b, index) => {
      const stt = index + 1;
      const loThuoc = `"${(b.batchNumber || '').replace(/"/g, '""')}"`;
      const tenThuoc = `"${(b.batchName || '').replace(/"/g, '""')}"`;
      const nhanMau = b.labelColor === 'green' ? 'Nhãn xanh' : 'Nhãn trắng';
      const ngayNhap = b.importDate || '';
      return [stt, loThuoc, tenThuoc, nhanMau, ngayNhap].join(',');
    });

    return [headers.join(','), ...rows].join('\r\n');
  }
}

export const storageService = new StorageService();
