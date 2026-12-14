import React, { useRef, useState } from 'react';
import { Camera, ImagePlus, Loader2, Sparkles, X, CheckCircle2, Trash2, AlertTriangle } from 'lucide-react';
import { CapturedPhoto, DoItem } from '../types';
import { PhotoCaptureGroup } from './PhotoCaptureGroup';
import { compressImageFile, formatBytes } from '../utils/imageCompression';
import { extractWaybill } from '../services/geminiService';

interface WaybillCaptureModalProps {
  doNumber: string;
  customerName: string;
  geminiApiKey: string;
  submitLabel: string;
  submitting: boolean;
  /** Items checked by Staff 1, shown so Staff 2 knows what's inside. */
  items?: DoItem[];
  /** If given, a Delete button is shown (pending orders only). */
  onDelete?: () => void;
  deleting?: boolean;
  onClose: () => void;
  onError: (msg: string) => void;
  onSubmit: (data: {
    waybillPhotos: CapturedPhoto[];
    parcelPhotos: CapturedPhoto[];
    courier_name: string;
    tracking_number: string;
  }) => void;
}

export const WaybillCaptureModal: React.FC<WaybillCaptureModalProps> = ({
  doNumber,
  customerName,
  geminiApiKey,
  submitLabel,
  submitting,
  items,
  onDelete,
  deleting = false,
  onClose,
  onError,
  onSubmit,
}) => {
  const [parcelPhotos, setParcelPhotos] = useState<CapturedPhoto[]>([]);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const busy = submitting || deleting;
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);

  const [waybillPhotos, setWaybillPhotos] = useState<CapturedPhoto[]>([]);
  const [courierName, setCourierName] = useState('');
  const [trackingNumber, setTrackingNumber] = useState('');
  const [extracting, setExtracting] = useState(false);

  const runWaybillOcr = async (photo: CapturedPhoto) => {
    setExtracting(true);
    try {
      const info = await extractWaybill(geminiApiKey, photo);
      setCourierName(info.courier_name);
      setTrackingNumber(info.tracking_number);
    } catch (err) {
      onError(
        err instanceof Error
          ? err.message
          : 'Could not auto-read waybill. You can still type details manually.'
      );
    } finally {
      setExtracting(false);
    }
  };

  const handleFileChange = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    try {
      const compressed = await compressImageFile(
        files[0],
        'WAYBILL',
        waybillPhotos.length + 1
      );
      setWaybillPhotos((prev) => [...prev, compressed]);
      await runWaybillOcr(compressed);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to process waybill photo.');
    } finally {
      if (cameraInputRef.current) cameraInputRef.current.value = '';
      if (galleryInputRef.current) galleryInputRef.current.value = '';
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (waybillPhotos.length === 0) {
      onError('Please snap a photo of the Waybill first.');
      return;
    }
    onSubmit({
      waybillPhotos,
      parcelPhotos,
      courier_name: courierName.trim(),
      tracking_number: trackingNumber.trim(),
    });
  };

  return (
    <div className="fixed inset-0 z-40 flex items-end sm:items-center justify-center bg-slate-900/60 backdrop-blur-xs">
      <div
        className="w-full max-w-lg bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl border border-slate-200 max-h-[92vh] overflow-y-auto"
        role="dialog"
        aria-modal="true"
        aria-label="Waybill and send"
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 sticky top-0 bg-white z-10">
          <div className="min-w-0">
            <h2 className="text-lg font-bold text-slate-900 truncate">
              Waybill &amp; Send
            </h2>
            <p className="text-xs text-slate-500 truncate">
              {doNumber || 'Order'} &bull; {customerName || 'Customer'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            aria-label="Close waybill modal"
            className="w-11 h-11 rounded-xl flex items-center justify-center text-slate-500 hover:bg-slate-100"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {items && items.length > 0 && (
            <section className="rounded-2xl bg-slate-50 border border-slate-200 p-3">
              <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500 mb-1.5">
                Items checked by Staff 1 ({items.length})
              </h3>
              <ul className="space-y-1">
                {items.map((item) => (
                  <li key={item.id} className="flex items-center justify-between gap-2 text-sm">
                    <span className="truncate text-slate-800">{item.item_name}</span>
                    <span className="font-bold text-slate-900 shrink-0">x{item.detected_qty}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <PhotoCaptureGroup
            title="1. Opened Parcel (optional)"
            subtitle="Front photo of the open parcel before sealing"
            category="CARTON"
            photos={parcelPhotos}
            requiredLabel="Optional"
            onAddPhotos={(added) => setParcelPhotos((prev) => [...prev, ...added])}
            onRemovePhoto={(id) => setParcelPhotos((prev) => prev.filter((p) => p.id !== id))}
            onError={onError}
          />

          <h3 className="text-base font-bold text-slate-900 pt-1">2. Waybill</h3>
          <input
            ref={cameraInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={(e) => handleFileChange(e.target.files)}
          />
          <input
            ref={galleryInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => handleFileChange(e.target.files)}
          />

          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => cameraInputRef.current?.click()}
              disabled={extracting || busy}
              className="flex-1 min-h-[54px] rounded-xl bg-slate-900 text-white text-sm font-bold hover:bg-slate-800 disabled:opacity-60 inline-flex items-center justify-center gap-2 px-4"
            >
              <Camera className="w-5 h-5" />
              <span>{waybillPhotos.length > 0 ? 'Retake / Add Waybill' : 'Snap Waybill Photo'}</span>
            </button>
            <button
              type="button"
              onClick={() => galleryInputRef.current?.click()}
              disabled={extracting || busy}
              aria-label="Upload waybill from gallery"
              className="min-h-[54px] px-3.5 rounded-xl border border-slate-300 bg-slate-50 text-slate-700 hover:bg-slate-100 inline-flex items-center justify-center gap-1.5 text-xs font-semibold"
            >
              <ImagePlus className="w-4 h-4" />
              <span>Gallery</span>
            </button>
          </div>

          {waybillPhotos.length > 0 && (
            <div className="flex gap-2.5 overflow-x-auto pb-1">
              {waybillPhotos.map((photo) => (
                <div
                  key={photo.id}
                  className="relative w-28 h-28 rounded-xl overflow-hidden border border-slate-200 shrink-0 bg-slate-100"
                >
                  <img
                    src={photo.dataUrl}
                    alt={photo.fileName}
                    className="w-full h-full object-cover"
                  />
                  <span className="absolute bottom-1 left-1 bg-slate-900/75 text-white text-[10px] px-1.5 py-0.5 rounded">
                    {formatBytes(photo.sizeBytes)}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setWaybillPhotos((prev) => prev.filter((p) => p.id !== photo.id))
                    }
                    aria-label="Remove waybill photo"
                    className="absolute top-1 right-1 w-7 h-7 rounded-lg bg-rose-600 text-white flex items-center justify-center"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {extracting && (
            <div className="flex items-center gap-2.5 p-3 rounded-xl bg-blue-50 border border-blue-200 text-blue-800 text-xs font-semibold">
              <Loader2 className="w-4 h-4 animate-spin shrink-0" />
              <span>Reading courier &amp; tracking number with Gemini...</span>
            </div>
          )}

          <div className="space-y-3 pt-1">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wide text-slate-500">
                Extracted Waybill Details
              </span>
              {waybillPhotos.length > 0 && !extracting && (
                <button
                  type="button"
                  onClick={() => runWaybillOcr(waybillPhotos[waybillPhotos.length - 1])}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-700"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Re-scan AI</span>
                </button>
              )}
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Courier Name
              </label>
              <input
                type="text"
                value={courierName}
                onChange={(e) => setCourierName(e.target.value)}
                placeholder="e.g. J&T Express, DHL, PosLaju"
                className="w-full min-h-[48px] px-3.5 rounded-xl border border-slate-300 text-sm font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Tracking Number
              </label>
              <input
                type="text"
                value={trackingNumber}
                onChange={(e) => setTrackingNumber(e.target.value)}
                placeholder="AWB / Tracking No."
                className="w-full min-h-[48px] px-3.5 rounded-xl border border-slate-300 text-sm font-mono font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={busy || extracting || waybillPhotos.length === 0}
            className="w-full min-h-[56px] rounded-2xl bg-emerald-600 text-white text-sm font-bold hover:bg-emerald-700 active:bg-emerald-800 disabled:opacity-50 inline-flex items-center justify-center gap-2 shadow-md"
          >
            {submitting ? (
              <Loader2 className="w-5 h-5 animate-spin" />
            ) : (
              <CheckCircle2 className="w-5 h-5" />
            )}
            <span>{submitting ? 'Saving & Preparing Share...' : submitLabel}</span>
          </button>

          {onDelete && (
            <div className="pt-2 border-t border-slate-100">
              {!confirmDelete ? (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  disabled={busy}
                  className="w-full min-h-[48px] rounded-xl text-rose-600 text-sm font-bold hover:bg-rose-50 inline-flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  <Trash2 className="w-4 h-4" />
                  <span>Delete this order</span>
                </button>
              ) : (
                <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 space-y-2.5">
                  <p className="text-xs font-semibold text-rose-800 flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>
                      Delete {doNumber || 'this order'}? It is removed from the Sheet and its
                      photos go to Google Drive Trash.
                    </span>
                  </p>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(false)}
                      disabled={deleting}
                      className="flex-1 min-h-[46px] rounded-xl border border-slate-300 bg-white text-sm font-bold text-slate-700"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={onDelete}
                      disabled={deleting}
                      className="flex-1 min-h-[46px] rounded-xl bg-rose-600 text-white text-sm font-bold inline-flex items-center justify-center gap-2 disabled:opacity-60"
                    >
                      {deleting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
                      <span>{deleting ? 'Deleting...' : 'Yes, delete'}</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </form>
      </div>
    </div>
  );
};
