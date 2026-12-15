import { CapturedPhoto, ShareOrderData } from '../types';
import { photoToFile } from './imageCompression';

export function buildWhatsAppSummary(order: Omit<ShareOrderData, 'photos'>): string {
  const lines: string[] = [
    '*PACKING & DISPATCH VERIFICATION*',
    `*${order.doc_type === 'SO' ? 'SO' : 'DO'} Number:* ${order.do_number || '-'}`,
    `*Customer:* ${order.customer_name || '-'}`,
    `*Date:* ${order.date || '-'}`,
  ];

  if (order.delivery_address?.trim()) {
    lines.push(`*Address:* ${order.delivery_address.trim()}`);
  }

  lines.push('');
  lines.push('*Items Checklist:*');

  if (order.items.length === 0) {
    lines.push('- No items listed');
  } else {
    for (const item of order.items) {
      const isMatch = item.status === 'MATCH';
      const icon = isMatch ? '✅' : '⚠️';
      const noteSuffix = item.notes?.trim() ? ` (${item.notes.trim()})` : '';
      const statusLabel = !isMatch && !noteSuffix ? ` (${item.status})` : '';
      lines.push(
        `${icon} ${item.item_name} — ${item.detected_qty}/${item.do_qty}${statusLabel}${noteSuffix}`
      );
    }
  }

  lines.push('');
  lines.push(`*Courier:* ${order.courier_name || '-'}`);
  lines.push(`*Tracking No:* ${order.tracking_number || '-'}`);

  return lines.join('\n');
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall back to execCommand below.
  }

  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.left = '-9999px';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export function canShareFiles(photos: CapturedPhoto[]): boolean {
  if (typeof navigator === 'undefined' || typeof navigator.share !== 'function') {
    return false;
  }
  if (photos.length === 0) {
    return true;
  }
  if (typeof navigator.canShare !== 'function') {
    return true;
  }
  try {
    const files = photos.map(photoToFile);
    return navigator.canShare({ files });
  } catch {
    return false;
  }
}

export async function shareToWhatsApp(
  photos: CapturedPhoto[],
  summary: string
): Promise<{ shared: boolean; cancelled?: boolean; unsupported?: boolean; error?: string }> {
  if (typeof navigator === 'undefined' || typeof navigator.share !== 'function') {
    return { shared: false, unsupported: true };
  }

  const files = photos.map(photoToFile);

  if (files.length > 0 && typeof navigator.canShare === 'function' && !navigator.canShare({ files })) {
    return { shared: false, unsupported: true };
  }

  try {
    await navigator.share({
      files: files.length > 0 ? files : undefined,
      text: summary,
      title: 'Packing Verification',
    });
    return { shared: true };
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return { shared: false, cancelled: true };
    }
    return {
      shared: false,
      unsupported: true,
      error: err instanceof Error ? err.message : 'Native share failed',
    };
  }
}

export function buildWaMeUrl(summary: string): string {
  return `https://wa.me/?text=${encodeURIComponent(summary)}`;
}

export function downloadPhotos(photos: CapturedPhoto[]): void {
  photos.forEach((photo, idx) => {
    setTimeout(() => {
      const link = document.createElement('a');
      link.href = photo.dataUrl;
      link.download = photo.fileName;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    }, idx * 180);
  });
}
