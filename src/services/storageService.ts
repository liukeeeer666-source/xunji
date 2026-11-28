import { Capacitor } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import JSZip from 'jszip';
import type { AppSettings, PhotoRecord } from '../types';
import { blobToDataUrl, processImageDataUrl, stripDataUrlPrefix } from '../utils/exifParser';

const RECORDS_FILE = 'xunji_records.json';
const PHOTOS_DIR = 'xunji_photos';
const SETTINGS_KEY = 'xunji_settings_v1';

const DB_NAME = 'xunji_web_db';
const DB_VERSION = 1;
const STORE_RECORDS = 'records';
const STORE_PHOTOS = 'photos';

/** 默认应用设置 */
export const DEFAULT_SETTINGS: AppSettings = {
  theme: 'system',
  defaultNavMode: 'driving',
  viewMode: 'grid',
  customTags: [],
};

// ==================== 设置持久化 ====================

export function loadSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<AppSettings>;
    return {
      theme: parsed.theme ?? 'system',
      defaultNavMode: parsed.defaultNavMode ?? 'driving',
      viewMode: parsed.viewMode ?? 'grid',
      customTags: Array.isArray(parsed.customTags) ? parsed.customTags : [],
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(settings: AppSettings): void {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
}

// ==================== Web IndexedDB 封装 ====================

function openWebDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_RECORDS)) {
        db.createObjectStore(STORE_RECORDS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_PHOTOS)) {
        db.createObjectStore(STORE_PHOTOS);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function idbGetAllRecords(): Promise<PhotoRecord[]> {
  const db = await openWebDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_RECORDS, 'readonly');
    const req = tx.objectStore(STORE_RECORDS).getAll();
    req.onsuccess = () => resolve((req.result as PhotoRecord[]) || []);
    req.onerror = () => reject(req.error);
  });
}

async function idbPutRecord(record: PhotoRecord): Promise<void> {
  const db = await openWebDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_RECORDS, 'readwrite');
    tx.objectStore(STORE_RECORDS).put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function idbDeleteRecord(id: string): Promise<void> {
  const db = await openWebDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_RECORDS, 'readwrite');
    tx.objectStore(STORE_RECORDS).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function idbPutPhoto(fileName: string, dataUrl: string): Promise<void> {
  const db = await openWebDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_PHOTOS, 'readwrite');
    tx.objectStore(STORE_PHOTOS).put(dataUrl, fileName);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function idbGetPhoto(fileName: string): Promise<string | null> {
  const db = await openWebDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_PHOTOS, 'readonly');
    const req = tx.objectStore(STORE_PHOTOS).get(fileName);
    req.onsuccess = () => resolve((req.result as string) || null);
    req.onerror = () => reject(req.error);
  });
}

async function idbDeletePhoto(fileName: string): Promise<void> {
  const db = await openWebDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_PHOTOS, 'readwrite');
    tx.objectStore(STORE_PHOTOS).delete(fileName);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function idbClearAll(): Promise<void> {
  const db = await openWebDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction([STORE_RECORDS, STORE_PHOTOS], 'readwrite');
    tx.objectStore(STORE_RECORDS).clear();
    tx.objectStore(STORE_PHOTOS).clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

// ==================== iOS 原生沙盒文件系统封装 ====================

async function ensurePhotosDir(): Promise<void> {
  try {
    await Filesystem.mkdir({
      path: PHOTOS_DIR,
      directory: Directory.Data,
      recursive: true,
    });
  } catch {
    // 目录已存在时忽略异常
  }
}

async function nativeReadRecords(): Promise<PhotoRecord[]> {
  try {
    const res = await Filesystem.readFile({
      path: RECORDS_FILE,
      directory: Directory.Data,
      encoding: Encoding.UTF8,
    });
    const parsed = JSON.parse(String(res.data));
    return Array.isArray(parsed) ? (parsed as PhotoRecord[]) : [];
  } catch {
    return [];
  }
}

async function nativeWriteRecords(records: PhotoRecord[]): Promise<void> {
  await Filesystem.writeFile({
    path: RECORDS_FILE,
    data: JSON.stringify(records),
    directory: Directory.Data,
    encoding: Encoding.UTF8,
  });
}

// ==================== 统一对外存储 API ====================

/** 加载全部寻迹记录（按拍摄时间倒序） */
export async function loadAllRecords(): Promise<PhotoRecord[]> {
  const records = Capacitor.isNativePlatform()
    ? await nativeReadRecords()
    : await idbGetAllRecords();
  return records.sort((a, b) => b.capturedAt - a.capturedAt);
}

/** 保存新记录与高清原图 */
export async function addPhotoRecord(record: PhotoRecord, imageDataUrl: string): Promise<void> {
  if (Capacitor.isNativePlatform()) {
    await ensurePhotosDir();
    await Filesystem.writeFile({
      path: `${PHOTOS_DIR}/${record.imageFileName}`,
      data: stripDataUrlPrefix(imageDataUrl),
      directory: Directory.Data,
    });
    const current = await nativeReadRecords();
    const updated = [record, ...current.filter((r) => r.id !== record.id)];
    await nativeWriteRecords(updated);
  } else {
    await idbPutPhoto(record.imageFileName, imageDataUrl);
    await idbPutRecord(record);
  }
}

/** 更新记录的备注、标签或坐标 */
export async function updatePhotoRecord(record: PhotoRecord): Promise<void> {
  if (Capacitor.isNativePlatform()) {
    const current = await nativeReadRecords();
    const updated = current.map((item) => (item.id === record.id ? record : item));
    await nativeWriteRecords(updated);
  } else {
    await idbPutRecord(record);
  }
}

/** 删除记录及其原图 */
export async function deletePhotoRecord(record: PhotoRecord): Promise<void> {
  if (Capacitor.isNativePlatform()) {
    const current = await nativeReadRecords();
    const updated = current.filter((item) => item.id !== record.id);
    await nativeWriteRecords(updated);
    try {
      await Filesystem.deleteFile({
        path: `${PHOTOS_DIR}/${record.imageFileName}`,
        directory: Directory.Data,
      });
    } catch {
      // 原图文件不存在时忽略
    }
  } else {
    await idbDeleteRecord(record.id);
    await idbDeletePhoto(record.imageFileName);
  }
}

/** 读取单条记录的高清原图 DataURL */
export async function loadOriginalPhoto(record: PhotoRecord): Promise<string> {
  if (Capacitor.isNativePlatform()) {
    try {
      const res = await Filesystem.readFile({
        path: `${PHOTOS_DIR}/${record.imageFileName}`,
        directory: Directory.Data,
      });
      const base64 = String(res.data);
      return base64.startsWith('data:') ? base64 : `data:image/jpeg;base64,${base64}`;
    } catch {
      return record.thumbnailDataUrl;
    }
  } else {
    const stored = await idbGetPhoto(record.imageFileName);
    return stored || record.thumbnailDataUrl;
  }
}

/** 清空全部本地数据 */
export async function clearAllData(): Promise<void> {
  if (Capacitor.isNativePlatform()) {
    const current = await nativeReadRecords();
    for (const r of current) {
      try {
        await Filesystem.deleteFile({
          path: `${PHOTOS_DIR}/${r.imageFileName}`,
          directory: Directory.Data,
        });
      } catch {
        // 忽略单个删除错误
      }
    }
    await nativeWriteRecords([]);
  } else {
    await idbClearAll();
  }
}

// ==================== 数据备份导出（ZIP）与恢复 ====================

function formatTimestampForFile(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}_${pad(date.getHours())}${pad(date.getMinutes())}`;
}

/**
 * 一键导出完整备份包（.zip），包含 records.json 和所有高清原图
 * iOS 原生端调用系统分享（可存入「文件」/ AirDrop），浏览器端直接下载
 */
export async function exportBackupZip(records: PhotoRecord[]): Promise<string> {
  if (records.length === 0) {
    throw new Error('当前暂无照片记录可备份');
  }

  const zip = new JSZip();
  const photosFolder = zip.folder('photos');

  const manifest = {
    app: '寻迹 (XunJi)',
    version: 1,
    exportedAt: new Date().toISOString(),
    count: records.length,
    records,
  };
  zip.file('records.json', JSON.stringify(manifest, null, 2));

  for (const record of records) {
    const fullDataUrl = await loadOriginalPhoto(record);
    const base64 = stripDataUrlPrefix(fullDataUrl);
    photosFolder?.file(record.imageFileName, base64, { base64: true });
  }

  const fileName = `寻迹备份_${formatTimestampForFile()}.zip`;

  if (Capacitor.isNativePlatform()) {
    const zipBase64 = await zip.generateAsync({ type: 'base64', compression: 'DEFLATE' });
    const saved = await Filesystem.writeFile({
      path: fileName,
      data: zipBase64,
      directory: Directory.Cache,
    });
    await Share.share({
      title: '导出寻迹数据备份',
      text: `寻迹完整备份包（共 ${records.length} 条记录与原图）`,
      url: saved.uri,
      dialogTitle: '存储或分享寻迹备份包',
    });
    return fileName;
  }

  // 浏览器环境直接触发下载
  const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  return fileName;
}

/**
 * 从 .zip 备份包一键导入恢复（按 ID 自动去重，不会覆盖已有记录）
 */
export async function importBackupZip(file: File): Promise<{ imported: number; skipped: number }> {
  const zip = await JSZip.loadAsync(file);
  const manifestFile = zip.file('records.json');
  if (!manifestFile) {
    throw new Error('备份包格式无效：未找到 records.json');
  }

  const text = await manifestFile.async('string');
  const parsed = JSON.parse(text) as { records?: PhotoRecord[] } | PhotoRecord[];
  const backupRecords: PhotoRecord[] = Array.isArray(parsed)
    ? parsed
    : Array.isArray(parsed.records)
      ? parsed.records
      : [];

  if (backupRecords.length === 0) {
    throw new Error('备份包中没有可恢复的照片记录');
  }

  const existing = await loadAllRecords();
  const existingIds = new Set(existing.map((r) => r.id));

  let imported = 0;
  let skipped = 0;

  for (const item of backupRecords) {
    if (!item || !item.id || existingIds.has(item.id)) {
      skipped++;
      continue;
    }

    const photoEntry = zip.file(`photos/${item.imageFileName}`);
    let imageDataUrl = item.thumbnailDataUrl;
    let thumbnailDataUrl = item.thumbnailDataUrl;
    let fileSize = item.fileSize || 0;

    if (photoEntry) {
      const blob = await photoEntry.async('blob');
      const rawDataUrl = await blobToDataUrl(blob);
      imageDataUrl = rawDataUrl;
      if (!thumbnailDataUrl) {
        const processed = await processImageDataUrl(rawDataUrl);
        thumbnailDataUrl = processed.thumbnailDataUrl;
        fileSize = processed.fileSize;
      } else if (!fileSize) {
        fileSize = blob.size;
      }
    }

    const safeRecord: PhotoRecord = {
      ...item,
      thumbnailDataUrl,
      fileSize,
      tags: Array.isArray(item.tags) ? item.tags : [],
    };
    await addPhotoRecord(safeRecord, imageDataUrl);
    imported++;
  }

  return { imported, skipped };
}

/**
 * 分享单张照片（iOS 原生走系统分享面板，浏览器端直接下载该原图）
 */
export async function shareSinglePhoto(record: PhotoRecord): Promise<void> {
  const fullDataUrl = await loadOriginalPhoto(record);
  const safeName = `${(record.title || '寻迹照片').replace(/[\\/:*?"<>|]/g, '_')}.jpg`;

  if (Capacitor.isNativePlatform()) {
    const saved = await Filesystem.writeFile({
      path: `share_${record.imageFileName}`,
      data: stripDataUrlPrefix(fullDataUrl),
      directory: Directory.Cache,
    });
    const coordText =
      record.latitude !== null && record.longitude !== null
        ? `\n拍摄坐标 (WGS-84): ${record.latitude.toFixed(6)}, ${record.longitude.toFixed(6)}`
        : '';
    await Share.share({
      title: record.title || '寻迹照片',
      text: `${record.title || '寻迹地点'}${record.note ? `\n${record.note}` : ''}${coordText}`,
      url: saved.uri,
      dialogTitle: '分享寻迹照片',
    });
    return;
  }

  const a = document.createElement('a');
  a.href = fullDataUrl;
  a.download = safeName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}
