import React, { useRef, useState } from 'react';
import { Camera, ImagePlus, Trash2, Loader2, Maximize2, X } from 'lucide-react';
import { CapturedPhoto, PhotoCategory } from '../types';
import { compressImageFile, formatBytes } from '../utils/imageCompression';

interface PhotoCaptureGroupProps {
  title: string;
  subtitle: string;
  category: PhotoCategory;
  photos: CapturedPhoto[];
  requiredLabel?: string;
  onAddPhotos: (newPhotos: CapturedPhoto[]) => void;
  onRemovePhoto: (id: string) => void;
  onError: (msg: string) => void;
}

export const PhotoCaptureGroup: React.FC<PhotoCaptureGroupProps> = ({
  title,
  subtitle,
  category,
  photos,
  requiredLabel = '1+ photo',
  onAddPhotos,
  onRemovePhoto,
  onError,
}) => {
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);
  const [compressing, setCompressing] = useState(false);
  const [previewPhoto, setPreviewPhoto] = useState<CapturedPhoto | null>(null);

  const handleFilesSelected = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setCompressing(true);
    try {
      const files = Array.from(fileList);
      const compressed: CapturedPhoto[] = [];
      for (let i = 0; i < files.length; i += 1) {
        const photo = await compressImageFile(files[i], category, photos.length + i + 1);
        compressed.push(photo);
      }
      onAddPhotos(compressed);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to process photo.');
    } finally {
      setCompressing(false);
      if (cameraInputRef.current) cameraInputRef.current.value = '';
      if (galleryInputRef.current) galleryInputRef.current.value = '';
    }
  };

  return (
    <section className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs">
      <div className="flex items-start justify-between gap-2 mb-3">
        <div>
          <h3 className="text-base font-bold text-slate-900">{title}</h3>
          <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>
        </div>
        <span
          className={`text-xs font-semibold px-2.5 py-1 rounded-full shrink-0 ${
            photos.length > 0
              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
              : 'bg-slate-100 text-slate-600'
          }`}
        >
          {photos.length > 0 ? `${photos.length} ready` : requiredLabel}
        </span>
      </div>

      {/* Primary camera input with capture="environment" */}
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => handleFilesSelected(e.target.files)}
      />
      {/* Optional multi-select gallery input */}
      <input
        ref={galleryInputRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(e) => handleFilesSelected(e.target.files)}
      />

      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => cameraInputRef.current?.click()}
          disabled={compressing}
          className="flex-1 min-h-[52px] rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 active:bg-slate-950 disabled:opacity-60 inline-flex items-center justify-center gap-2 px-4 transition-colors"
        >
          {compressing ? (
            <Loader2 className="w-5 h-5 animate-spin" />
          ) : (
            <Camera className="w-5 h-5" />
          )}
          <span>{photos.length > 0 ? 'Snap Another' : 'Snap Photo'}</span>
        </button>

        <button
          type="button"
          onClick={() => galleryInputRef.current?.click()}
          disabled={compressing}
          aria-label={`Upload ${title} from gallery`}
          className="min-h-[52px] px-3.5 rounded-xl border border-slate-300 bg-slate-50 text-slate-700 hover:bg-slate-100 disabled:opacity-60 inline-flex items-center justify-center gap-1.5 text-xs font-semibold"
        >
          <ImagePlus className="w-4 h-4" />
          <span>Gallery</span>
        </button>
      </div>

      {photos.length > 0 && (
        <div className="mt-3 grid grid-cols-3 gap-2.5">
          {photos.map((photo) => (
            <div
              key={photo.id}
              className="relative group rounded-xl overflow-hidden border border-slate-200 bg-slate-100 aspect-square"
            >
              <button
                type="button"
                onClick={() => setPreviewPhoto(photo)}
                className="w-full h-full block focus:outline-none"
                aria-label={`Preview ${photo.fileName}`}
              >
                <img
                  src={photo.dataUrl}
                  alt={photo.fileName}
                  className="w-full h-full object-cover"
                />
              </button>
              <span className="absolute bottom-1 left-1 bg-slate-900/75 text-white text-[10px] font-medium px-1.5 py-0.5 rounded">
                {formatBytes(photo.sizeBytes)}
              </span>
              <button
                type="button"
                onClick={() => setPreviewPhoto(photo)}
                aria-label="Zoom photo"
                className="absolute top-1 left-1 w-7 h-7 rounded-lg bg-slate-900/65 text-white flex items-center justify-center"
              >
                <Maximize2 className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onRemovePhoto(photo.id)}
                aria-label={`Remove ${photo.fileName}`}
                className="absolute top-1 right-1 w-7 h-7 rounded-lg bg-rose-600 text-white flex items-center justify-center shadow"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}

      {previewPhoto && (
        <div
          className="fixed inset-0 z-50 bg-black/90 flex flex-col items-center justify-center p-4"
          onClick={() => setPreviewPhoto(null)}
        >
          <button
            type="button"
            onClick={() => setPreviewPhoto(null)}
            aria-label="Close preview"
            className="self-end mb-3 w-11 h-11 rounded-full bg-white/15 text-white flex items-center justify-center"
          >
            <X className="w-6 h-6" />
          </button>
          <img
            src={previewPhoto.dataUrl}
            alt={previewPhoto.fileName}
            className="max-h-[80vh] max-w-full rounded-xl object-contain"
            onClick={(e) => e.stopPropagation()}
          />
          <p className="mt-2 text-xs text-slate-300">
            {previewPhoto.fileName} ({formatBytes(previewPhoto.sizeBytes)})
          </p>
        </div>
      )}
    </section>
  );
};
