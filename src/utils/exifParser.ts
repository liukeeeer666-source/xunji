import exifr from 'exifr';

export interface ParsedExifResult {
  latitude: number | null;
  longitude: number | null;
  capturedAt: number | null;
}

/**
 * 从照片文件或 Blob 中解析 EXIF 地理坐标与拍摄时间（支持 JPEG / HEIC / TIFF）
 */
export async function parsePhotoExif(source: Blob | File | ArrayBuffer | string): Promise<ParsedExifResult> {
  try {
    const data = await exifr.parse(source, {
      gps: true,
      exif: true,
      tiff: true,
      pick: ['DateTimeOriginal', 'CreateDate', 'ModifyDate', 'GPSLatitude', 'GPSLongitude', 'GPSLatitudeRef', 'GPSLongitudeRef'],
    });

    if (!data) {
      return { latitude: null, longitude: null, capturedAt: null };
    }

    const lat = typeof data.latitude === 'number' && Number.isFinite(data.latitude) ? data.latitude : null;
    const lng = typeof data.longitude === 'number' && Number.isFinite(data.longitude) ? data.longitude : null;

    let capturedAt: number | null = null;
    const rawDate = data.DateTimeOriginal ?? data.CreateDate ?? data.ModifyDate;
    if (rawDate instanceof Date && !Number.isNaN(rawDate.getTime())) {
      capturedAt = rawDate.getTime();
    } else if (typeof rawDate === 'string') {
      const normalized = rawDate.replace(/^(\d{4}):(\d{2}):(\d{2})/, '$1-$2-$3');
      const parsed = Date.parse(normalized);
      if (!Number.isNaN(parsed)) capturedAt = parsed;
    }

    return {
      latitude: lat,
      longitude: lng,
      capturedAt,
    };
  } catch {
    return { latitude: null, longitude: null, capturedAt: null };
  }
}

/**
 * 将 Blob / File 读取为 DataURL
 */
export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('读取图片数据失败'));
    reader.readAsDataURL(blob);
  });
}

/**
 * 压缩图片生成高质量原图（最大边 2048px）与轻量列表缩略图（最大边 480px）
 * 兼顾清晰度与本地存储空间、画廊滚动流畅度
 */
export async function processImageDataUrl(
  inputDataUrl: string,
  maxOriginalSize = 2048,
  maxThumbSize = 480
): Promise<{ imageDataUrl: string; thumbnailDataUrl: string; fileSize: number }> {
  const img = await loadImage(inputDataUrl);

  const imageDataUrl = resizeImageToJpeg(img, maxOriginalSize, 0.88);
  const thumbnailDataUrl = resizeImageToJpeg(img, maxThumbSize, 0.76);
  const fileSize = estimateBase64ByteSize(imageDataUrl);

  return { imageDataUrl, thumbnailDataUrl, fileSize };
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('图片解码失败，请重试或更换常见格式（JPG/PNG/HEIC）'));
    img.src = src;
  });
}

function resizeImageToJpeg(img: HTMLImageElement, maxSide: number, quality: number): string {
  let { naturalWidth: w, naturalHeight: h } = img;
  if (w > maxSide || h > maxSide) {
    if (w >= h) {
      h = Math.round((h * maxSide) / w);
      w = maxSide;
    } else {
      w = Math.round((w * maxSide) / h);
      h = maxSide;
    }
  }
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('无法初始化画布上下文');
  }
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(img, 0, 0, w, h);
  return canvas.toDataURL('image/jpeg', quality);
}

/** 估算 DataURL 对应的原始二进制字节数 */
export function estimateBase64ByteSize(dataUrl: string): number {
  const base64 = dataUrl.split(',')[1] || '';
  return Math.floor((base64.length * 3) / 4);
}

/** 提取纯 Base64 字符串 */
export function stripDataUrlPrefix(dataUrl: string): string {
  const idx = dataUrl.indexOf(',');
  return idx >= 0 ? dataUrl.slice(idx + 1) : dataUrl;
}
