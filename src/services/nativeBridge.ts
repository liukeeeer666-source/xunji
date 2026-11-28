import { Capacitor } from '@capacitor/core';
import { Camera, CameraResultType, CameraSource } from '@capacitor/camera';
import { Geolocation } from '@capacitor/geolocation';
import type { CaptureDraft } from '../types';
import { blobToDataUrl, parsePhotoExif, processImageDataUrl } from '../utils/exifParser';

export interface GpsPosition {
  latitude: number;
  longitude: number;
  accuracy: number | null;
}

/**
 * 获取当前高精度 GPS 坐标（WGS-84）
 */
export async function getCurrentGpsPosition(): Promise<GpsPosition> {
  if (Capacitor.isNativePlatform()) {
    const perm = await Geolocation.checkPermissions();
    if (perm.location !== 'granted' && perm.coarseLocation !== 'granted') {
      const requested = await Geolocation.requestPermissions();
      if (requested.location !== 'granted' && requested.coarseLocation !== 'granted') {
        throw new Error('未获得定位权限，请在 iPhone「设置 → 寻迹 → 位置」中允许使用期间访问');
      }
    }
    const pos = await Geolocation.getCurrentPosition({
      enableHighAccuracy: true,
      timeout: 15000,
      maximumAge: 5000,
    });
    return {
      latitude: pos.coords.latitude,
      longitude: pos.coords.longitude,
      accuracy: Number.isFinite(pos.coords.accuracy) ? Math.round(pos.coords.accuracy) : null,
    };
  }

  // 浏览器环境调用 HTML5 Geolocation
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error('当前浏览器不支持定位，请手动输入或使用示例坐标'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        resolve({
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
          accuracy: Number.isFinite(pos.coords.accuracy) ? Math.round(pos.coords.accuracy) : null,
        });
      },
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          reject(new Error('浏览器未允许定位权限，可点击使用示例坐标或手动输入'));
        } else {
          reject(new Error('暂时无法获取电脑位置，可点击使用示例坐标或手动输入'));
        }
      },
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 10000 }
    );
  });
}

/**
 * 使用浏览器文件选择器选取图片（用于 Web 预览降级或兜底）
 */
function pickFileViaBrowser(captureCamera: boolean): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    if (captureCamera) {
      input.setAttribute('capture', 'environment');
    }
    input.onchange = () => {
      const file = input.files?.[0] || null;
      resolve(file);
    };
    input.oncancel = () => resolve(null);
    input.click();
  });
}

/**
 * 拍照并同步尝试抓取当前 GPS 位置
 */
export async function capturePhotoWithGps(): Promise<CaptureDraft | null> {
  // 先并发发起定位请求，减少拍照后的等待时间
  const gpsPromise = getCurrentGpsPosition().catch(() => null);

  if (Capacitor.isNativePlatform()) {
    try {
      const photo = await Camera.getPhoto({
        source: CameraSource.Camera,
        resultType: CameraResultType.Uri,
        quality: 90,
        correctOrientation: true,
        saveToGallery: false,
      });

      if (!photo.webPath) return null;
      const response = await fetch(photo.webPath);
      const blob = await response.blob();
      const rawDataUrl = await blobToDataUrl(blob);
      const processed = await processImageDataUrl(rawDataUrl);
      const gps = await gpsPromise;

      return {
        imageDataUrl: processed.imageDataUrl,
        thumbnailDataUrl: processed.thumbnailDataUrl,
        fileSize: processed.fileSize,
        latitude: gps?.latitude ?? null,
        longitude: gps?.longitude ?? null,
        accuracy: gps?.accuracy ?? null,
        locationSource: gps ? 'gps' : 'none',
        capturedAt: Date.now(),
        entryType: 'camera',
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (/cancel/i.test(msg)) return null;
      throw err;
    }
  }

  // Web 浏览器预览模式
  const file = await pickFileViaBrowser(true);
  if (!file) return null;

  const [rawDataUrl, exif, gps] = await Promise.all([
    blobToDataUrl(file),
    parsePhotoExif(file),
    gpsPromise,
  ]);
  const processed = await processImageDataUrl(rawDataUrl);

  // 如果电脑定位失败但图片本身有 EXIF 定位，智能回退到 EXIF
  const hasGps = gps !== null;
  const hasExif = exif.latitude !== null && exif.longitude !== null;

  return {
    imageDataUrl: processed.imageDataUrl,
    thumbnailDataUrl: processed.thumbnailDataUrl,
    fileSize: processed.fileSize,
    latitude: hasGps ? gps.latitude : hasExif ? exif.latitude : null,
    longitude: hasGps ? gps.longitude : hasExif ? exif.longitude : null,
    accuracy: hasGps ? gps.accuracy : null,
    locationSource: hasGps ? 'gps' : hasExif ? 'exif' : 'none',
    capturedAt: exif.capturedAt ?? Date.now(),
    entryType: 'camera',
  };
}

/**
 * 从系统相册导入照片，并自动读取照片中的 EXIF GPS 坐标与原拍摄时间
 */
export async function importPhotoFromAlbum(): Promise<CaptureDraft | null> {
  if (Capacitor.isNativePlatform()) {
    try {
      const photo = await Camera.getPhoto({
        source: CameraSource.Photos,
        resultType: CameraResultType.Uri,
        quality: 95,
        correctOrientation: true,
      });

      if (!photo.webPath) return null;
      const response = await fetch(photo.webPath);
      const blob = await response.blob();
      const [rawDataUrl, exif] = await Promise.all([blobToDataUrl(blob), parsePhotoExif(blob)]);
      const processed = await processImageDataUrl(rawDataUrl);

      // 优先使用 exifr 解析结果，并兼容 Capacitor 原生 exif 字段兜底
      let lat = exif.latitude;
      let lng = exif.longitude;
      if ((lat === null || lng === null) && photo.exif) {
        const capExif = photo.exif as Record<string, unknown>;
        if (typeof capExif.GPSLatitude === 'number' && typeof capExif.GPSLongitude === 'number') {
          lat = capExif.GPSLatitudeRef === 'S' ? -Math.abs(capExif.GPSLatitude) : capExif.GPSLatitude;
          lng = capExif.GPSLongitudeRef === 'W' ? -Math.abs(capExif.GPSLongitude) : capExif.GPSLongitude;
        }
      }

      const hasCoords = lat !== null && lng !== null;
      return {
        imageDataUrl: processed.imageDataUrl,
        thumbnailDataUrl: processed.thumbnailDataUrl,
        fileSize: processed.fileSize,
        latitude: hasCoords ? lat : null,
        longitude: hasCoords ? lng : null,
        accuracy: null,
        locationSource: hasCoords ? 'exif' : 'none',
        capturedAt: exif.capturedAt ?? Date.now(),
        entryType: 'album',
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (/cancel/i.test(msg)) return null;
      throw err;
    }
  }

  // Web 浏览器预览模式
  const file = await pickFileViaBrowser(false);
  if (!file) return null;

  const [rawDataUrl, exif] = await Promise.all([blobToDataUrl(file), parsePhotoExif(file)]);
  const processed = await processImageDataUrl(rawDataUrl);
  const hasCoords = exif.latitude !== null && exif.longitude !== null;

  return {
    imageDataUrl: processed.imageDataUrl,
    thumbnailDataUrl: processed.thumbnailDataUrl,
    fileSize: processed.fileSize,
    latitude: hasCoords ? exif.latitude : null,
    longitude: hasCoords ? exif.longitude : null,
    accuracy: null,
    locationSource: hasCoords ? 'exif' : 'none',
    capturedAt: exif.capturedAt ?? (file.lastModified || Date.now()),
    entryType: 'album',
  };
}
