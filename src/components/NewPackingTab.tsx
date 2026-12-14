import React, { useEffect, useState } from 'react';
import {
  Sparkles,
  Trash,
  Loader2,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  RotateCcw,
  ChevronRight,
  Trash2,
  RefreshCw,
} from 'lucide-react';
import { AnalyzedOrder, AppSettings, CapturedPhoto, CheckJob } from '../types';
import { analyzeDoAndItems } from '../services/geminiService';
import { createOrderInBackend } from '../services/appsScriptService';
import { PhotoCaptureGroup } from './PhotoCaptureGroup';
import { VerificationView } from './VerificationView';

interface NewPackingTabProps {
  settings: AppSettings;
  onOpenSettings: () => void;
  onNotify: (text: string, variant?: 'info' | 'success' | 'error') => void;
  /** Number of checked DOs waiting for Staff 1 to review (for the tab badge). */
  onAttentionCountChange?: (count: number) => void;
}

function newJobId(): string {
  return `job-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function issueCountOf(order?: AnalyzedOrder): number {
  if (!order) return 0;
  return order.items.filter((i) => i.status !== 'MATCH').length;
}

export const NewPackingTab: React.FC<NewPackingTabProps> = ({
  settings,
  onOpenSettings,
  onNotify,
  onAttentionCountChange,
}) => {
  // Capture form for the NEXT DO
  const [doPhotos, setDoPhotos] = useState<CapturedPhoto[]>([]);
  const [itemPhotos, setItemPhotos] = useState<CapturedPhoto[]>([]);

  // DOs already submitted for AI checking (run in background)
  const [jobs, setJobs] = useState<CheckJob[]>([]);
  const [reviewJobId, setReviewJobId] = useState<string | null>(null);
  const [sendingJobId, setSendingJobId] = useState<string | null>(null);
  const [extraItemPhotos, setExtraItemPhotos] = useState<CapturedPhoto[]>([]);

  const reviewJob = jobs.find((j) => j.id === reviewJobId) ?? null;

  // Tab badge: how many checked DOs need Staff 1's attention
  useEffect(() => {
    onAttentionCountChange?.(jobs.filter((j) => j.state !== 'checking').length);
  }, [jobs, onAttentionCountChange]);

  // Warn before closing the app while DOs are still in the list (not yet sent)
  useEffect(() => {
    if (jobs.length === 0) return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [jobs.length]);

  const updateJob = (id: string, patch: Partial<CheckJob>) => {
    setJobs((prev) => prev.map((j) => (j.id === id ? { ...j, ...patch } : j)));
  };

  const removeJob = (id: string) => {
    setJobs((prev) => prev.filter((j) => j.id !== id));
    if (reviewJobId === id) {
      setReviewJobId(null);
      setExtraItemPhotos([]);
    }
  };

  const runCheck = async (jobId: string, jobDo: CapturedPhoto[], jobItems: CapturedPhoto[]) => {
    updateJob(jobId, { state: 'checking', error: undefined });
    try {
      const result = await analyzeDoAndItems(settings.geminiApiKey, jobDo, jobItems);
      updateJob(jobId, { state: 'ready', order: result });
      const issues = issueCountOf(result);
      const label = result.do_number || (result.doc_type === 'SO' ? 'Sales Order' : 'DO');
      if (issues === 0 && result.items.length > 0) {
        onNotify(`${label}: all items match. Tap it to send.`, 'success');
      } else {
        onNotify(`${label}: ${issues} item(s) not matching. Tap it to check.`, 'error');
      }
    } catch (err) {
      updateJob(jobId, {
        state: 'error',
        error: err instanceof Error ? err.message : 'AI check failed.',
      });
      onNotify('An AI check failed. Tap Retry on that DO.', 'error');
    }
  };

  const handleStartCheck = () => {
    if (!settings.geminiApiKey) {
      onNotify('Paste your GEMINI_API_KEY in Settings first.', 'error');
      onOpenSettings();
      return;
    }
    if (doPhotos.length === 0) {
      onNotify('Please snap at least 1 DO or Sales Order photo.', 'error');
      return;
    }
    if (itemPhotos.length === 0) {
      onNotify('Please snap at least 1 item photo.', 'error');
      return;
    }

    const job: CheckJob = {
      id: newJobId(),
      createdAt: Date.now(),
      doPhotos,
      itemPhotos,
      state: 'checking',
    };
    setJobs((prev) => [job, ...prev]);
    setDoPhotos([]);
    setItemPhotos([]);
    onNotify('AI is checking in the background. Snap the next DO now.', 'info');
    void runCheck(job.id, job.doPhotos, job.itemPhotos);
  };

  const handleRecheckWithExtra = (job: CheckJob) => {
    if (extraItemPhotos.length === 0) return;
    const mergedItems = [...job.itemPhotos, ...extraItemPhotos];
    updateJob(job.id, { itemPhotos: mergedItems });
    setExtraItemPhotos([]);
    setReviewJobId(null);
    void runCheck(job.id, job.doPhotos, mergedItems);
  };

  const handleSend = async (job: CheckJob) => {
    if (!job.order) return;
    if (!settings.appsScriptUrl) {
      onNotify('Paste your GOOGLE_APPS_SCRIPT_URL in Settings first.', 'error');
      onOpenSettings();
      return;
    }
    setSendingJobId(job.id);
    try {
      const res = await createOrderInBackend({
        appsScriptUrl: settings.appsScriptUrl,
        order: job.order,
        photos: [...job.doPhotos, ...job.itemPhotos],
        status: 'PENDING WAYBILL',
      });
      onNotify(`${res.do_number} sent to Waybill (Tab 2).`, 'success');
      removeJob(job.id);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to send order.', 'error');
    } finally {
      setSendingJobId(null);
    }
  };

  // ---------- Review one checked DO ----------
  if (reviewJob && reviewJob.state === 'ready' && reviewJob.order) {
    const job = reviewJob;
    const order = job.order!;
    return (
      <VerificationView
        order={order}
        photoSummaryText={`${job.doPhotos.length} DO • ${job.itemPhotos.length} Item photos`}
        sending={sendingJobId === job.id}
        onChangeOrder={(updated) => updateJob(job.id, { order: updated })}
        onBack={() => {
          setReviewJobId(null);
          setExtraItemPhotos([]);
        }}
        onSend={() => handleSend(job)}
        recheckSlot={
          issueCountOf(order) > 0 ? (
            <div className="space-y-2">
              <PhotoCaptureGroup
                title="Add item photos & re-check"
                subtitle="Fixed the packing or AI missed something? Snap more item photos, then re-check."
                category="ITEM"
                photos={extraItemPhotos}
                requiredLabel="Optional"
                onAddPhotos={(added) => setExtraItemPhotos((prev) => [...prev, ...added])}
                onRemovePhoto={(id) =>
                  setExtraItemPhotos((prev) => prev.filter((p) => p.id !== id))
                }
                onError={(msg) => onNotify(msg, 'error')}
              />
              <button
                type="button"
                onClick={() => handleRecheckWithExtra(job)}
                disabled={extraItemPhotos.length === 0}
                className="w-full min-h-[50px] rounded-2xl bg-blue-600 text-white text-sm font-bold hover:bg-blue-700 disabled:opacity-50 inline-flex items-center justify-center gap-2"
              >
                <RefreshCw className="w-4 h-4" />
                <span>Re-check with AI ({extraItemPhotos.length} new photo{extraItemPhotos.length === 1 ? '' : 's'})</span>
              </button>
            </div>
          ) : null
        }
      />
    );
  }

  // ---------- Capture form + background check list ----------
  const totalPhotos = doPhotos.length + itemPhotos.length;

  return (
    <div className="space-y-4 pb-6">
      {jobs.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-sm font-bold text-slate-700 px-1">
            Checked DOs ({jobs.length})
          </h2>
          {jobs.map((job) => {
            const issues = issueCountOf(job.order);
            const allMatch = job.state === 'ready' && issues === 0 && (job.order?.items.length ?? 0) > 0;
            const thumb = job.doPhotos[0]?.dataUrl;
            const sending = sendingJobId === job.id;

            return (
              <div
                key={job.id}
                className={`bg-white rounded-2xl border-2 p-3 flex items-center gap-3 ${
                  job.state === 'checking'
                    ? 'border-blue-200'
                    : job.state === 'error'
                      ? 'border-slate-300'
                      : allMatch
                        ? 'border-emerald-300'
                        : 'border-rose-300'
                }`}
              >
                {thumb ? (
                  <img
                    src={thumb}
                    alt="DO"
                    className="w-14 h-14 rounded-xl object-cover border border-slate-200 shrink-0"
                  />
                ) : (
                  <div className="w-14 h-14 rounded-xl bg-slate-100 shrink-0" />
                )}

                <div className="min-w-0 flex-1">
                  <p className="text-sm font-bold text-slate-900 truncate">
                    {job.order ? (
                      <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-900 text-white mr-1.5 align-middle">
                        {job.order.doc_type}
                      </span>
                    ) : null}
                    {job.order?.do_number || 'New order'}
                    {job.order?.customer_name ? (
                      <span className="font-medium text-slate-500"> • {job.order.customer_name}</span>
                    ) : null}
                  </p>

                  {job.state === 'checking' && (
                    <p className="text-xs font-semibold text-blue-700 inline-flex items-center gap-1 mt-0.5">
                      <Loader2 className="w-3.5 h-3.5 animate-spin" /> AI checking...
                    </p>
                  )}
                  {job.state === 'ready' && allMatch && (
                    <p className="text-xs font-semibold text-emerald-700 inline-flex items-center gap-1 mt-0.5">
                      <CheckCircle2 className="w-3.5 h-3.5" /> All match. Tap to send
                    </p>
                  )}
                  {job.state === 'ready' && !allMatch && (
                    <p className="text-xs font-semibold text-rose-700 inline-flex items-center gap-1 mt-0.5">
                      <AlertTriangle className="w-3.5 h-3.5" />
                      {job.order?.items.length ? `${issues} not matching. Tap to fix` : 'No items found. Tap to fix'}
                    </p>
                  )}
                  {job.state === 'error' && (
                    <p className="text-xs font-semibold text-slate-600 inline-flex items-center gap-1 mt-0.5">
                      <XCircle className="w-3.5 h-3.5" /> Check failed
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {job.state === 'error' && (
                    <button
                      type="button"
                      onClick={() => runCheck(job.id, job.doPhotos, job.itemPhotos)}
                      className="min-h-[42px] px-3 rounded-xl bg-slate-900 text-white text-xs font-bold inline-flex items-center gap-1"
                    >
                      <RotateCcw className="w-3.5 h-3.5" /> Retry
                    </button>
                  )}
                  {job.state !== 'checking' && (
                    <button
                      type="button"
                      onClick={() => removeJob(job.id)}
                      disabled={sending}
                      aria-label="Discard this DO"
                      className="w-10 h-10 rounded-xl flex items-center justify-center text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                  {job.state === 'ready' && (
                    <button
                      type="button"
                      onClick={() => {
                        setExtraItemPhotos([]);
                        setReviewJobId(job.id);
                      }}
                      aria-label="Open this DO"
                      className={`w-10 h-10 rounded-xl flex items-center justify-center ${
                        allMatch ? 'bg-emerald-600 text-white' : 'bg-rose-600 text-white'
                      }`}
                    >
                      {sending ? <Loader2 className="w-5 h-5 animate-spin" /> : <ChevronRight className="w-5 h-5" />}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </section>
      )}

      <div className="flex items-center justify-between px-1">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Check Items</h2>
          <p className="text-xs text-slate-500">
            Snap the DO or Sales Order and the items. AI checks in the background so you can do the next one.
          </p>
        </div>
        {totalPhotos > 0 && (
          <button
            type="button"
            onClick={() => {
              setDoPhotos([]);
              setItemPhotos([]);
            }}
            className="inline-flex items-center gap-1 text-xs font-semibold text-rose-600 hover:text-rose-700 min-h-[38px] px-2.5 rounded-lg hover:bg-rose-50"
          >
            <Trash className="w-3.5 h-3.5" />
            <span>Clear</span>
          </button>
        )}
      </div>

      <PhotoCaptureGroup
        title="1. DO / Sales Order"
        subtitle="Snap all pages of the Delivery Order or Sales Order"
        category="DO"
        photos={doPhotos}
        requiredLabel="Required (1+)"
        onAddPhotos={(added) => setDoPhotos((prev) => [...prev, ...added])}
        onRemovePhoto={(id) => setDoPhotos((prev) => prev.filter((p) => p.id !== id))}
        onError={(msg) => onNotify(msg, 'error')}
      />

      <PhotoCaptureGroup
        title="2. Items"
        subtitle="Snap the items / labels so the AI can count them"
        category="ITEM"
        photos={itemPhotos}
        requiredLabel="Required (1+)"
        onAddPhotos={(added) => setItemPhotos((prev) => [...prev, ...added])}
        onRemovePhoto={(id) => setItemPhotos((prev) => prev.filter((p) => p.id !== id))}
        onError={(msg) => onNotify(msg, 'error')}
      />

      <div className="pt-1">
        <button
          type="button"
          onClick={handleStartCheck}
          disabled={doPhotos.length === 0 || itemPhotos.length === 0}
          className="w-full min-h-[58px] rounded-2xl bg-blue-600 text-white text-base font-bold hover:bg-blue-700 active:bg-blue-800 disabled:opacity-50 inline-flex items-center justify-center gap-2.5 shadow-lg transition-colors"
        >
          <Sparkles className="w-5 h-5" />
          <span>Match with AI → Next DO</span>
        </button>
      </div>
    </div>
  );
};
