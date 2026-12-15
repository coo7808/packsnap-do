import React, { useMemo, useState } from 'react';
import {
  Share2,
  Copy,
  Download,
  ExternalLink,
  CheckCircle2,
  Loader2,
  RotateCcw,
  FolderOpen,
} from 'lucide-react';
import { CapturedPhoto, ShareOrderData } from '../types';
import {
  buildWaMeUrl,
  buildWhatsAppSummary,
  canShareFiles,
  copyTextToClipboard,
  downloadPhotos,
  shareToWhatsApp,
} from '../utils/whatsapp';

interface WhatsAppShareSheetProps {
  order: ShareOrderData;
  onNotify: (text: string, variant?: 'info' | 'success' | 'error') => void;
  onLoadExtraDrivePhotos?: () => Promise<CapturedPhoto[]>;
  onDone: () => void;
  doneLabel?: string;
}

export const WhatsAppShareSheet: React.FC<WhatsAppShareSheetProps> = ({
  order,
  onNotify,
  onLoadExtraDrivePhotos,
  onDone,
  doneLabel = 'Done — Next Order',
}) => {
  // Unchecked by default: Customer-Facing Photos Only (Parcel Outside + Waybill)
  const [includeDoAndItems, setIncludeDoAndItems] = useState(false);
  const [extraPhotos, setExtraPhotos] = useState<CapturedPhoto[]>([]);
  const [loadingExtra, setLoadingExtra] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [showFallback, setShowFallback] = useState(false);

  const allAvailablePhotos = useMemo(() => {
    const map = new Map<string, CapturedPhoto>();
    order.photos.forEach((p) => map.set(p.fileName, p));
    extraPhotos.forEach((p) => map.set(p.fileName, p));
    return Array.from(map.values());
  }, [order.photos, extraPhotos]);

  const customerFacingPhotos = useMemo(
    () => allAvailablePhotos.filter((p) => p.category === 'CARTON' || p.category === 'WAYBILL'),
    [allAvailablePhotos]
  );

  const selectedPhotos = useMemo(
    () => (includeDoAndItems ? allAvailablePhotos : customerFacingPhotos),
    [includeDoAndItems, allAvailablePhotos, customerFacingPhotos]
  );

  const summaryText = useMemo(() => buildWhatsAppSummary(order), [order]);

  const handleToggleIncludeExtra = async (checked: boolean) => {
    setIncludeDoAndItems(checked);
    const hasDoOrItem = allAvailablePhotos.some(
      (p) => p.category === 'DO' || p.category === 'ITEM'
    );
    if (checked && !hasDoOrItem && onLoadExtraDrivePhotos) {
      setLoadingExtra(true);
      try {
        const fetched = await onLoadExtraDrivePhotos();
        setExtraPhotos(fetched);
      } catch (err) {
        onNotify(
          err instanceof Error ? err.message : 'Failed to fetch DO & item photos from Drive.',
          'error'
        );
      } finally {
        setLoadingExtra(false);
      }
    }
  };

  const handleCopySummary = async () => {
    const copied = await copyTextToClipboard(summaryText);
    if (copied) {
      onNotify('Summary copied! Paste in WhatsApp if caption is blank', 'success');
    } else {
      onNotify('Could not copy automatically — please copy text manually.', 'error');
    }
  };

  const handleShare = async () => {
    setSharing(true);
    try {
      await copyTextToClipboard(summaryText);
      onNotify('Summary copied! Paste in WhatsApp if caption is blank', 'info');

      if (!canShareFiles(selectedPhotos)) {
        setShowFallback(true);
        return;
      }

      const result = await shareToWhatsApp(selectedPhotos, summaryText);
      if (result.unsupported) {
        setShowFallback(true);
        if (result.error) {
          onNotify(result.error, 'info');
        }
      } else if (result.shared) {
        onNotify('Shared successfully!', 'success');
      }
    } finally {
      setSharing(false);
    }
  };

  return (
    <div className="space-y-4 pb-6">
      {/* Status Banner */}
      <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-4 flex items-start gap-3">
        <CheckCircle2 className="w-6 h-6 text-emerald-600 shrink-0 mt-0.5" />
        <div className="flex-1 min-w-0">
          <h2 className="text-base font-bold text-emerald-950">
            Ready to Share with PIC
          </h2>
          <p className="text-xs text-emerald-800 mt-0.5">
            Order <strong>{order.do_number}</strong> is saved as{' '}
            <strong>SENT</strong>. All photos are archived in Google Drive.
          </p>
          {order.driveFolderUrl && (
            <a
              href={order.driveFolderUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 underline mt-1.5"
            >
              <FolderOpen className="w-3.5 h-3.5" />
              <span>Open Drive Folder</span>
            </a>
          )}
        </div>
      </div>

      {/* Summary Preview */}
      <section className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs">
        <div className="flex items-center justify-between mb-2">
          <h3 className="text-sm font-bold text-slate-900">WhatsApp Summary</h3>
          <button
            type="button"
            onClick={handleCopySummary}
            className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-700 min-h-[36px] px-2"
          >
            <Copy className="w-3.5 h-3.5" />
            <span>Copy Text</span>
          </button>
        </div>
        <pre className="whitespace-pre-wrap font-sans text-xs leading-relaxed text-slate-800 bg-slate-50 border border-slate-200 rounded-xl p-3 max-h-56 overflow-y-auto">
          {summaryText}
        </pre>
      </section>

      {/* Photos Selected for WhatsApp */}
      <section className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              Photos to Attach ({selectedPhotos.length})
            </h3>
            <p className="text-xs text-slate-500">
              {includeDoAndItems
                ? 'Parcel + Waybill + DO + Item photos'
                : 'Customer-facing photos only (Parcel Outside + Waybill)'}
            </p>
          </div>
          {loadingExtra && <Loader2 className="w-4 h-4 animate-spin text-blue-600" />}
        </div>

        {selectedPhotos.length > 0 ? (
          <div className="flex gap-2 overflow-x-auto pb-1">
            {selectedPhotos.map((photo) => (
              <div
                key={photo.id}
                className="relative w-20 h-20 rounded-xl overflow-hidden border border-slate-200 shrink-0 bg-slate-100"
              >
                <img
                  src={photo.dataUrl}
                  alt={photo.fileName}
                  className="w-full h-full object-cover"
                />
                <span className="absolute bottom-0.5 left-0.5 right-0.5 bg-slate-900/75 text-white text-[9px] font-bold text-center py-0.5 rounded truncate px-1">
                  {photo.category === 'CARTON' ? 'PARCEL' : photo.category}
                </span>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-xs text-slate-500 bg-slate-50 rounded-xl p-3">
            No customer-facing photos found in this order.
          </p>
        )}

        {/* Unchecked-by-default checkbox placed right above Share button */}
        <label className="flex items-center gap-3 p-3 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer min-h-[50px]">
          <input
            type="checkbox"
            checked={includeDoAndItems}
            onChange={(e) => handleToggleIncludeExtra(e.target.checked)}
            className="w-5 h-5 rounded border-slate-300 text-blue-600 focus:ring-blue-500 shrink-0"
          />
          <span className="text-xs font-semibold text-slate-800">
            Include DO &amp; loose item photos in WhatsApp
          </span>
        </label>

        <button
          type="button"
          onClick={handleShare}
          disabled={sharing || loadingExtra}
          className="w-full min-h-[56px] rounded-2xl bg-[#25D366] hover:bg-[#1fb858] active:bg-[#1aa34d] text-slate-950 text-base font-bold inline-flex items-center justify-center gap-2 shadow-md disabled:opacity-60"
        >
          {sharing ? (
            <Loader2 className="w-5 h-5 animate-spin" />
          ) : (
            <Share2 className="w-5 h-5" />
          )}
          <span>Share Summary &amp; Photos to WhatsApp</span>
        </button>

        {!showFallback && (
          <button
            type="button"
            onClick={() => setShowFallback(true)}
            className="w-full text-center text-xs text-slate-500 hover:text-slate-700 py-1"
          >
            Native share not opening? Show manual WhatsApp &amp; download fallback
          </button>
        )}
      </section>

      {/* Fallback for browsers without navigator.share({ files }) */}
      {showFallback && (
        <section className="bg-amber-50 rounded-2xl border border-amber-200 p-4 space-y-3">
          <p className="text-xs font-semibold text-amber-900">
            This browser doesn&apos;t support attaching files via native share. Use the
            buttons below to download photos and open WhatsApp:
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => downloadPhotos(selectedPhotos)}
              disabled={selectedPhotos.length === 0}
              className="min-h-[48px] rounded-xl bg-white border border-amber-300 text-slate-900 text-xs font-bold inline-flex items-center justify-center gap-1.5 px-3 hover:bg-amber-100/50 disabled:opacity-50"
            >
              <Download className="w-4 h-4" />
              <span>Download Photos ({selectedPhotos.length})</span>
            </button>
            <a
              href={buildWaMeUrl(summaryText)}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[48px] rounded-xl bg-emerald-600 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 px-3 hover:bg-emerald-700"
            >
              <ExternalLink className="w-4 h-4" />
              <span>Open WhatsApp (wa.me)</span>
            </a>
          </div>
        </section>
      )}

      <button
        type="button"
        onClick={onDone}
        className="w-full min-h-[50px] rounded-2xl border border-slate-300 bg-white text-slate-800 text-sm font-bold hover:bg-slate-50 inline-flex items-center justify-center gap-2"
      >
        <RotateCcw className="w-4 h-4" />
        <span>{doneLabel}</span>
      </button>
    </div>
  );
};
