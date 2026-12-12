import { CapturedPhoto, PhotoCategory } from '../types';

const MAX_WIDTH = 1280;
const JPEG_QUALITY = 0.8;

function createUniqueId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

async function decodeImageSource(
  file: File
): Promise<{ width: number; height: number; draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void; cleanup: () => void }> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file);
      return {
        width: bitmap.width,
        height: bitmap.height,
        draw: (ctx, w, h) => ctx.drawImage(bitmap, 0, 0, w, h),
        cleanup: () => bitmap.close(),
      };
    } catch {
      // Fall through to HTMLImageElement for formats/browsers where createImageBitmap fails.
    }
  }

  const objectUrl = URL.createObjectURL(file);
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Failed to decode selected image.'));
    el.src = objectUrl;
  });

  return {
    width: img.naturalWidth || img.width,
    height: img.naturalHeight || img.height,
    draw: (ctx, w, h) => ctx.drawImage(img, 0, 0, w, h),
    cleanup: () => URL.revokeObjectURL(objectUrl),
  };
}

/**
 * Compresses an image file client-side to JPEG (max 1280px width, 0.8 quality)
 * so uploads stay fast over mobile data and within Google Apps Script limits.
 */
export async function compressImageFile(
  file: File,
  category: PhotoCategory,
  indexNumber: number
): Promise<CapturedPhoto> {
  const source = await decodeImageSource(file);

  try {
    const scale = source.width > MAX_WIDTH ? MAX_WIDTH / source.width : 1;
    const targetWidth = Math.max(1, Math.round(source.width * scale));
    const targetHeight = Math.max(1, Math.round(source.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetWidth;
    canvas.height = targetHeight;

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Unable to initialize canvas 2D context for image compression.');
    }

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, targetWidth, targetHeight);
    source.draw(ctx, targetWidth, targetHeight);

    const dataUrl = canvas.toDataURL('image/jpeg', JPEG_QUALITY);
    const base64 = dataUrl.split(',')[1] ?? '';
    const paddedIndex = String(indexNumber).padStart(2, '0');
    const shortStamp = Date.now().toString().slice(-4);
    const fileName = `${category}_${paddedIndex}_${shortStamp}.jpg`;

    return {
      id: createUniqueId(),
      category,
      fileName,
      mimeType: 'image/jpeg',
      base64,
      dataUrl,
      sizeBytes: Math.round((base64.length * 3) / 4),
    };
  } finally {
    source.cleanup();
  }
}

export function photoToFile(photo: CapturedPhoto): File {
  const binary = atob(photo.base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new File([bytes], photo.fileName, { type: photo.mimeType || 'image/jpeg' });
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(0)} KB`;
  return `${(kb / 1024).toFixed(1)} MB`;
}
