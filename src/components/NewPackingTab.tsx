import React, { useState } from 'react';
import { Sparkles, Loader2, Trash } from 'lucide-react';
import { AnalyzedOrder, AppSettings, CapturedPhoto, ShareOrderData } from '../types';
import { analyzeDoAndItems } from '../services/geminiService';
import { createOrderInBackend } from '../services/appsScriptService';
import { PhotoCaptureGroup } from './PhotoCaptureGroup';
import { VerificationView } from './VerificationView';
import { WaybillCaptureModal } from './WaybillCaptureModal';
import { WhatsAppShareSheet } from './WhatsAppShareSheet';

interface NewPackingTabProps {
  settings: AppSettings;
  onOpenSettings: () => void;
  onNotify: (text: string, variant?: 'info' | 'success' | 'error') => void;
}

type PackingStep = 'capture' | 'verify' | 'share';

export const NewPackingTab: React.FC<NewPackingTabProps> = ({
  settings,
  onOpenSettings,
  onNotify,
}) => {
  const [step, setStep] = useState<PackingStep>('capture');

  const [doPhotos, setDoPhotos] = useState<CapturedPhoto[]>([]);
  const [itemPhotos, setItemPhotos] = useState<CapturedPhoto[]>([]);
  const [cartonPhotos, setCartonPhotos] = useState<CapturedPhoto[]>([]);

  const [analyzing, setAnalyzing] = useState(false);
  const [savingPending, setSavingPending] = useState(false);
  const [showWaybillModal, setShowWaybillModal] = useState(false);
  const [submittingCompleted, setSubmittingCompleted] = useState(false);

  const [analyzedOrder, setAnalyzedOrder] = useState<AnalyzedOrder | null>(null);
  const [shareOrder, setShareOrder] = useState<ShareOrderData | null>(null);

  const resetAll = () => {
    setDoPhotos([]);
    setItemPhotos([]);
    setCartonPhotos([]);
    setAnalyzedOrder(null);
    setShareOrder(null);
    setShowWaybillModal(false);
    setStep('capture');
  };

  const handleAnalyze = async () => {
    if (!settings.geminiApiKey) {
      onNotify('Paste your GEMINI_API_KEY in Settings first.', 'error');
      onOpenSettings();
      return;
    }
    if (doPhotos.length === 0) {
      onNotify('Please snap at least 1 Delivery Order (DO) photo.', 'error');
      return;
    }
    if (itemPhotos.length === 0) {
      onNotify('Please snap at least 1 Item / Box Label photo.', 'error');
      return;
    }

    setAnalyzing(true);
    try {
      const result = await analyzeDoAndItems(settings.geminiApiKey, doPhotos, itemPhotos);
      setAnalyzedOrder(result);
      setStep('verify');
      onNotify('DO & items analyzed! Verify quantities below.', 'success');
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Failed to analyze photos with Gemini.',
        'error'
      );
    } finally {
      setAnalyzing(false);
    }
  };

  const validateBeforeUpload = (): boolean => {
    if (!settings.appsScriptUrl) {
      onNotify('Paste your GOOGLE_APPS_SCRIPT_URL in Settings first.', 'error');
      onOpenSettings();
      return false;
    }
    if (!analyzedOrder?.do_number.trim()) {
      onNotify('Please enter a DO Number before saving.', 'error');
      return false;
    }
    return true;
  };

  const handleSavePending = async () => {
    if (!analyzedOrder || !validateBeforeUpload()) return;
    setSavingPending(true);
    try {
      const allPhotos = [...doPhotos, ...itemPhotos, ...cartonPhotos];
      const res = await createOrderInBackend({
        appsScriptUrl: settings.appsScriptUrl,
        order: analyzedOrder,
        photos: allPhotos,
        status: 'PENDING WAYBILL',
      });
      onNotify(
        `Saved ${res.do_number} as PENDING WAYBILL for Logistics.`,
        'success'
      );
      resetAll();
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Failed to save pending order.',
        'error'
      );
    } finally {
      setSavingPending(false);
    }
  };

  const handleProceedWithWaybill = () => {
    if (!validateBeforeUpload()) return;
    if (!settings.geminiApiKey) {
      onNotify('Paste your GEMINI_API_KEY in Settings first.', 'error');
      onOpenSettings();
      return;
    }
    setShowWaybillModal(true);
  };

  const handleCompleteWithWaybill = async (data: {
    waybillPhotos: CapturedPhoto[];
    courier_name: string;
    tracking_number: string;
  }) => {
    if (!analyzedOrder || !validateBeforeUpload()) return;

    setSubmittingCompleted(true);
    try {
      const allPhotos = [...doPhotos, ...itemPhotos, ...cartonPhotos, ...data.waybillPhotos];
      const res = await createOrderInBackend({
        appsScriptUrl: settings.appsScriptUrl,
        order: analyzedOrder,
        photos: allPhotos,
        status: 'COMPLETED',
        courier_name: data.courier_name,
        tracking_number: data.tracking_number,
      });

      setShareOrder({
        do_number: analyzedOrder.do_number,
        date: analyzedOrder.date,
        customer_name: analyzedOrder.customer_name,
        delivery_address: analyzedOrder.delivery_address,
        items: analyzedOrder.items,
        courier_name: data.courier_name,
        tracking_number: data.tracking_number,
        photos: allPhotos,
        driveFolderId: res.drive_folder_id,
        driveFolderUrl: res.drive_folder_url,
      });

      setShowWaybillModal(false);
      setStep('share');
      onNotify(`Order ${res.do_number} saved as COMPLETED!`, 'success');
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Failed to complete order.',
        'error'
      );
    } finally {
      setSubmittingCompleted(false);
    }
  };

  if (step === 'share' && shareOrder) {
    return (
      <WhatsAppShareSheet
        order={shareOrder}
        onNotify={onNotify}
        onDone={resetAll}
        doneLabel="Start Next Packing"
      />
    );
  }

  if (step === 'verify' && analyzedOrder) {
    return (
      <>
        <VerificationView
          order={analyzedOrder}
          photoSummaryText={`${doPhotos.length} DO • ${itemPhotos.length} Item • ${cartonPhotos.length} Carton`}
          savingPending={savingPending}
          onChangeOrder={setAnalyzedOrder}
          onBackToPhotos={() => setStep('capture')}
          onSavePending={handleSavePending}
          onProceedWithWaybill={handleProceedWithWaybill}
        />

        {showWaybillModal && (
          <WaybillCaptureModal
            doNumber={analyzedOrder.do_number}
            customerName={analyzedOrder.customer_name}
            geminiApiKey={settings.geminiApiKey}
            submitLabel="Save Completed & Share to PIC"
            submitting={submittingCompleted}
            onClose={() => setShowWaybillModal(false)}
            onError={(msg) => onNotify(msg, 'error')}
            onSubmit={handleCompleteWithWaybill}
          />
        )}
      </>
    );
  }

  const totalPhotos = doPhotos.length + itemPhotos.length + cartonPhotos.length;

  return (
    <div className="space-y-4 pb-6">
      <div className="flex items-center justify-between px-1">
        <div>
          <h2 className="text-lg font-bold text-slate-900">New Packing</h2>
          <p className="text-xs text-slate-500">
            Snap DO, items &amp; packed carton, then match with AI
          </p>
        </div>
        {totalPhotos > 0 && (
          <button
            type="button"
            onClick={resetAll}
            className="inline-flex items-center gap-1 text-xs font-semibold text-rose-600 hover:text-rose-700 min-h-[38px] px-2.5 rounded-lg hover:bg-rose-50"
          >
            <Trash className="w-3.5 h-3.5" />
            <span>Clear</span>
          </button>
        )}
      </div>

      <PhotoCaptureGroup
        title="1. Delivery Order (DO)"
        subtitle="Snap all pages of the customer Delivery Order"
        category="DO"
        photos={doPhotos}
        requiredLabel="Required (1+)"
        onAddPhotos={(added) => setDoPhotos((prev) => [...prev, ...added])}
        onRemovePhoto={(id) => setDoPhotos((prev) => prev.filter((p) => p.id !== id))}
        onError={(msg) => onNotify(msg, 'error')}
      />

      <PhotoCaptureGroup
        title="2. Items / Box Labels"
        subtitle="Snap product labels, quantities, or picked items"
        category="ITEM"
        photos={itemPhotos}
        requiredLabel="Required (1+)"
        onAddPhotos={(added) => setItemPhotos((prev) => [...prev, ...added])}
        onRemovePhoto={(id) => setItemPhotos((prev) => prev.filter((p) => p.id !== id))}
        onError={(msg) => onNotify(msg, 'error')}
      />

      <PhotoCaptureGroup
        title="3. Packed Carton"
        subtitle="Final photo of packed items inside the open carton"
        category="CARTON"
        photos={cartonPhotos}
        requiredLabel="Customer photo"
        onAddPhotos={(added) => setCartonPhotos((prev) => [...prev, ...added])}
        onRemovePhoto={(id) => setCartonPhotos((prev) => prev.filter((p) => p.id !== id))}
        onError={(msg) => onNotify(msg, 'error')}
      />

      <div className="pt-1">
        <button
          type="button"
          onClick={handleAnalyze}
          disabled={analyzing || doPhotos.length === 0 || itemPhotos.length === 0}
          className="w-full min-h-[58px] rounded-2xl bg-blue-600 text-white text-base font-bold hover:bg-blue-700 active:bg-blue-800 disabled:opacity-50 inline-flex items-center justify-center gap-2.5 shadow-lg transition-colors"
        >
          {analyzing ? (
            <>
              <Loader2 className="w-5 h-5 animate-spin" />
              <span>Analyzing DO &amp; Matching Items...</span>
            </>
          ) : (
            <>
              <Sparkles className="w-5 h-5" />
              <span>Analyze &amp; Match</span>
            </>
          )}
        </button>
      </div>
    </div>
  );
};
