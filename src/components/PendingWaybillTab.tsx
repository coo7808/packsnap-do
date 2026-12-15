import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Search,
  RefreshCw,
  Package,
  Calendar,
  ChevronRight,
  Loader2,
  Settings,
  Inbox,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  RotateCcw,
  Share2,
  Pencil,
  X,
  Sparkles,
} from 'lucide-react';
import { AppSettings, CapturedPhoto, PendingOrder, SendJob } from '../types';
import {
  completePendingOrderInBackend,
  deleteOrderInBackend,
  fetchOrderPhotos,
  fetchPendingOrders,
  updateTrackingInBackend,
} from '../services/appsScriptService';
import { extractWaybill } from '../services/geminiService';
import { WaybillCaptureModal } from './WaybillCaptureModal';
import { WhatsAppShareSheet } from './WhatsAppShareSheet';

interface PendingWaybillTabProps {
  settings: AppSettings;
  onOpenSettings: () => void;
  onNotify: (text: string, variant?: 'info' | 'success' | 'error') => void;
  /** Number of sent parcels needing Staff 2's attention (for the tab badge). */
  onAttentionCountChange?: (count: number) => void;
}

function orderKey(o: PendingOrder): string {
  return `${o.rowIndex}-${o.do_number}`;
}

function jobLabel(job: SendJob): string {
  return job.orders.map((o) => o.do_number).join(' + ');
}

export const PendingWaybillTab: React.FC<PendingWaybillTabProps> = ({
  settings,
  onOpenSettings,
  onNotify,
  onAttentionCountChange,
}) => {
  const [orders, setOrders] = useState<PendingOrder[]>([]);
  const [loading, setLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  // Orders opened in the waybill screen (2+ = combined into one parcel)
  const [selectedOrders, setSelectedOrders] = useState<PendingOrder[]>([]);
  // Combine mode: tick several orders of the same customer
  const [combineMode, setCombineMode] = useState(false);
  const [ticked, setTicked] = useState<string[]>([]);
  const [deleting, setDeleting] = useState(false);

  // Parcels marked "Stuck & Sent" — AI reading + saving run in the background
  const [jobs, setJobs] = useState<SendJob[]>([]);
  const [shareJobId, setShareJobId] = useState<string | null>(null);
  // Typing a tracking no. by hand (needs_tracking) or fixing one after saving (done)
  const [editJobId, setEditJobId] = useState<string | null>(null);
  const [editCourier, setEditCourier] = useState('');
  const [editTracking, setEditTracking] = useState('');
  const [savingEditId, setSavingEditId] = useState<string | null>(null);

  const shareJob = jobs.find((j) => j.id === shareJobId) ?? null;
  const busyKeys = useMemo(
    () => new Set(jobs.flatMap((j) => j.orders.map(orderKey))),
    [jobs]
  );

  useEffect(() => {
    onAttentionCountChange?.(
      jobs.filter((j) => j.state === 'needs_tracking' || j.state === 'error' || j.state === 'done')
        .length
    );
  }, [jobs, onAttentionCountChange]);

  // Warn before closing the app while parcels are still being read / saved
  const unfinished = jobs.some((j) => j.state !== 'done');
  useEffect(() => {
    if (!unfinished) return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [unfinished]);

  const loadPendingOrders = useCallback(async () => {
    if (!settings.appsScriptUrl) return;
    setLoading(true);
    try {
      const list = await fetchPendingOrders(settings.appsScriptUrl);
      setOrders(list);
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Failed to load pending orders.',
        'error'
      );
    } finally {
      setLoading(false);
    }
  }, [settings.appsScriptUrl, onNotify]);

  useEffect(() => {
    if (settings.appsScriptUrl) {
      loadPendingOrders();
    }
  }, [settings.appsScriptUrl, loadPendingOrders]);

  const filteredOrders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const waiting = orders.filter((o) => !busyKeys.has(orderKey(o)));
    if (!q) return waiting;
    return waiting.filter(
      (o) =>
        o.do_number.toLowerCase().includes(q) ||
        o.customer_name.toLowerCase().includes(q) ||
        o.date.toLowerCase().includes(q)
    );
  }, [orders, searchQuery, busyKeys]);

  const updateJob = (id: string, patch: Partial<SendJob>) => {
    setJobs((prev) => prev.map((j) => (j.id === id ? { ...j, ...patch } : j)));
  };

  const removeJob = (id: string) => {
    setJobs((prev) => prev.filter((j) => j.id !== id));
  };

  /** Save to Drive + Sheet (marks every order in the parcel sent). */
  const saveJob = async (job: SendJob, courier: string, tracking: string) => {
    updateJob(job.id, {
      state: 'saving',
      courier_name: courier,
      tracking_number: tracking,
      error: undefined,
    });
    const savedRows = { ...job.savedRows };
    let folderId = job.driveFolderId;
    let folderUrl = job.driveFolderUrl;
    try {
      for (const order of job.orders) {
        const key = orderKey(order);
        if (savedRows[key]) continue; // already saved on an earlier try
        const res = await completePendingOrderInBackend({
          appsScriptUrl: settings.appsScriptUrl,
          order,
          waybillPhotos: [...job.parcelPhotos, ...job.waybillPhotos],
          courier_name: courier,
          tracking_number: tracking,
        });
        savedRows[key] = res.rowIndex || order.rowIndex;
        folderId = folderId || res.drive_folder_id || order.drive_folder_id;
        folderUrl = folderUrl || res.drive_folder_url || order.drive_folder_url;
        updateJob(job.id, { savedRows: { ...savedRows } });
      }
      updateJob(job.id, {
        state: 'done',
        savedRows,
        driveFolderId: folderId,
        driveFolderUrl: folderUrl,
      });
      onNotify(`${jobLabel(job)} sent. Tap Share to PIC.`, 'success');
    } catch (err) {
      updateJob(job.id, {
        state: 'error',
        savedRows,
        error: err instanceof Error ? err.message : 'Failed to save.',
      });
      onNotify(`${jobLabel(job)}: saving failed. Tap Retry.`, 'error');
    }
  };

  /** AI reads courier + tracking no., then saves if it found a tracking no. */
  const readAndSave = async (job: SendJob) => {
    updateJob(job.id, { state: 'reading', error: undefined });
    let courier = '';
    let tracking = '';
    let aiError = '';
    try {
      const info = await extractWaybill(
        settings.geminiApiKey,
        job.waybillPhotos[job.waybillPhotos.length - 1]
      );
      courier = info.courier_name.trim();
      tracking = info.tracking_number.trim();
    } catch (err) {
      // fall through to manual entry, but show why
      aiError = err instanceof Error ? err.message : String(err);
    }
    if (!tracking) {
      updateJob(job.id, {
        state: 'needs_tracking',
        courier_name: courier,
        tracking_number: '',
        error: aiError
          ? `AI error: ${aiError.slice(0, 140)}`
          : "AI couldn't read the tracking no.",
      });
      onNotify(`${jobLabel(job)}: type the tracking no.`, 'error');
      return;
    }
    await saveJob(job, courier, tracking);
  };

  const handleStuckAndSent = (data: {
    waybillPhotos: CapturedPhoto[];
    parcelPhotos: CapturedPhoto[];
  }) => {
    if (selectedOrders.length === 0) return;
    const job: SendJob = {
      id: `send-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      orders: selectedOrders,
      waybillPhotos: data.waybillPhotos,
      parcelPhotos: data.parcelPhotos,
      state: 'reading',
      courier_name: '',
      tracking_number: '',
      savedRows: {},
    };
    setJobs((prev) => [job, ...prev]);
    setSelectedOrders([]);
    setCombineMode(false);
    setTicked([]);
    onNotify('AI is reading the waybill in the background. Do the next parcel.', 'info');
    void readAndSave(job);
  };

  const openOrders = (list: PendingOrder[]) => {
    if (!settings.geminiApiKey) {
      onNotify('Paste your GEMINI_API_KEY in Settings first.', 'error');
      onOpenSettings();
      return;
    }
    setSelectedOrders(list);
  };

  const toggleTick = (order: PendingOrder) => {
    const key = orderKey(order);
    setTicked((prev) => (prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]));
  };

  const tickedOrders = orders.filter((o) => ticked.includes(orderKey(o)));
  const tickedCustomers = new Set(
    tickedOrders.map((o) => o.customer_name.trim().toLowerCase().replace(/\s+/g, ' '))
  );

  const startEdit = (job: SendJob) => {
    setEditJobId(job.id);
    setEditCourier(job.courier_name);
    setEditTracking(job.tracking_number);
  };

  const handleSaveEdit = async (job: SendJob) => {
    const courier = editCourier.trim();
    const tracking = editTracking.trim();
    if (!tracking) {
      onNotify('Enter the tracking no.', 'error');
      return;
    }
    setEditJobId(null);
    if (job.state === 'needs_tracking') {
      await saveJob(job, courier, tracking);
      return;
    }
    // Already saved: just fix the Sheet row
    setSavingEditId(job.id);
    try {
      for (const order of job.orders) {
        await updateTrackingInBackend({
          appsScriptUrl: settings.appsScriptUrl,
          rowIndex: job.savedRows[orderKey(order)] || order.rowIndex,
          do_number: order.do_number,
          courier_name: courier,
          tracking_number: tracking,
        });
      }
      updateJob(job.id, { courier_name: courier, tracking_number: tracking });
      onNotify(`${jobLabel(job)}: tracking no. updated.`, 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to update tracking no.', 'error');
    } finally {
      setSavingEditId(null);
    }
  };

  const handleDeleteOrder = async () => {
    const target = selectedOrders.length === 1 ? selectedOrders[0] : null;
    if (!target || !settings.appsScriptUrl) return;
    setDeleting(true);
    try {
      await deleteOrderInBackend({
        appsScriptUrl: settings.appsScriptUrl,
        order: target,
      });
      const deletedDo = target.do_number;
      setOrders((prev) => prev.filter((o) => orderKey(o) !== orderKey(target)));
      setSelectedOrders([]);
      onNotify(`${deletedDo} deleted.`, 'success');
      // Row numbers shift after a delete, so reload the list from the Sheet.
      loadPendingOrders();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to delete order.', 'error');
    } finally {
      setDeleting(false);
    }
  };

  const handleLoadExtraDrivePhotos = async (): Promise<CapturedPhoto[]> => {
    if (!shareJob || !settings.appsScriptUrl) return [];
    const all: CapturedPhoto[] = [];
    for (const order of shareJob.orders) {
      const photos = await fetchOrderPhotos({
        appsScriptUrl: settings.appsScriptUrl,
        folderId: order.drive_folder_id || '',
        doNumber: order.do_number,
        types: ['DO_', 'ITEM_'],
      });
      all.push(
        ...photos.map((p) => ({ ...p, id: `${order.do_number}-${p.id}`, fileName: `${order.do_number}_${p.fileName}` }))
      );
    }
    return all;
  };

  if (shareJob) {
    const o = shareJob.orders[0];
    return (
      <WhatsAppShareSheet
        order={{
          doc_type: o.doc_type,
          do_number: jobLabel(shareJob),
          date: o.date,
          customer_name: o.customer_name,
          delivery_address: o.delivery_address,
          items: shareJob.orders.flatMap((ord) => ord.items),
          courier_name: shareJob.courier_name,
          tracking_number: shareJob.tracking_number,
          photos: [...shareJob.parcelPhotos, ...shareJob.waybillPhotos],
          driveFolderId: shareJob.driveFolderId,
          driveFolderUrl: shareJob.driveFolderUrl,
        }}
        onNotify={onNotify}
        onLoadExtraDrivePhotos={handleLoadExtraDrivePhotos}
        onDone={() => {
          removeJob(shareJob.id);
          setShareJobId(null);
        }}
        doneLabel="Done – Back to List"
      />
    );
  }

  if (!settings.appsScriptUrl) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-6 text-center space-y-3 mt-2">
        <div className="w-12 h-12 rounded-2xl bg-amber-100 text-amber-700 flex items-center justify-center mx-auto">
          <Settings className="w-6 h-6" />
        </div>
        <h2 className="text-base font-bold text-slate-900">
          Backend URL Not Configured
        </h2>
        <p className="text-xs text-slate-500 max-w-xs mx-auto">
          Paste your Google Apps Script Web App URL in Settings to sync pending cartons
          across staff phones.
        </p>
        <button
          type="button"
          onClick={onOpenSettings}
          className="min-h-[48px] px-5 rounded-xl bg-blue-600 text-white text-sm font-bold hover:bg-blue-700"
        >
          Open Settings
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-4 pb-6">
      <div className="flex items-center justify-between px-1">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Waybill &amp; Send</h2>
          <p className="text-xs text-slate-500">
            Tap a checked order to snap the waybill, or delete it
          </p>
        </div>
        <button
          type="button"
          onClick={loadPendingOrders}
          disabled={loading}
          aria-label="Refresh pending orders"
          className="min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5 text-xs font-semibold shadow-2xs"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {/* Search Bar */}
      <div className="relative">
        <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
        <input
          type="search"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search DO / SO number, customer, or date..."
          className="w-full min-h-[48px] pl-10 pr-4 rounded-xl border border-slate-200 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500 shadow-2xs"
        />
      </div>

      {jobs.length > 0 && (
        <section className="space-y-2">
          <h3 className="text-sm font-bold text-slate-700 px-1">Sending ({jobs.length})</h3>
          {jobs.map((job) => {
            const editing = editJobId === job.id || job.state === 'needs_tracking';
            const savingEdit = savingEditId === job.id;
            return (
              <div
                key={job.id}
                className={`bg-white rounded-2xl border-2 p-3 space-y-2.5 ${
                  job.state === 'done'
                    ? 'border-emerald-300'
                    : job.state === 'needs_tracking' || job.state === 'error'
                      ? 'border-rose-300'
                      : 'border-blue-200'
                }`}
              >
                <div className="flex items-center gap-3">
                  <img
                    src={(job.parcelPhotos[0] ?? job.waybillPhotos[0])?.dataUrl}
                    alt="Parcel"
                    className="w-12 h-12 rounded-xl object-cover border border-slate-200 shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-bold text-slate-900 truncate">
                      <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-900 text-white mr-1.5 align-middle">
                        {job.orders.length > 1 ? `${job.orders.length} in 1` : job.orders[0].doc_type || 'DO'}
                      </span>
                      {jobLabel(job)}
                      <span className="font-medium text-slate-500"> • {job.orders[0].customer_name}</span>
                    </p>
                    {job.state === 'reading' && (
                      <p className="text-xs font-semibold text-blue-700 inline-flex items-center gap-1 mt-0.5">
                        <Loader2 className="w-3.5 h-3.5 animate-spin" /> AI reading waybill...
                      </p>
                    )}
                    {job.state === 'saving' && (
                      <p className="text-xs font-semibold text-blue-700 inline-flex items-center gap-1 mt-0.5">
                        <Loader2 className="w-3.5 h-3.5 animate-spin" /> Saving to Drive &amp; Sheet...
                      </p>
                    )}
                    {job.state === 'done' && (
                      <p className="text-xs font-semibold text-emerald-700 inline-flex items-center gap-1 mt-0.5">
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">
                          {job.courier_name || 'Courier'} •{' '}
                          <span className="font-mono">{job.tracking_number}</span>
                        </span>
                      </p>
                    )}
                    {job.state === 'needs_tracking' && (
                      <p className="text-xs font-semibold text-rose-700 inline-flex items-center gap-1 mt-0.5">
                        <AlertTriangle className="w-3.5 h-3.5" /> {job.error}
                      </p>
                    )}
                    {job.state === 'error' && (
                      <p className="text-xs font-semibold text-rose-700 inline-flex items-center gap-1 mt-0.5">
                        <XCircle className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">{job.error || 'Saving failed'}</span>
                      </p>
                    )}
                  </div>
                  {job.state === 'done' && editJobId !== job.id && (
                    <button
                      type="button"
                      onClick={() => removeJob(job.id)}
                      aria-label="Remove from list"
                      className="w-9 h-9 rounded-xl flex items-center justify-center text-slate-400 hover:bg-slate-100 shrink-0"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>

                {editing && (job.state === 'needs_tracking' || job.state === 'done') && (
                  <div className="space-y-2">
                    {job.state === 'needs_tracking' && (
                      <img
                        src={job.waybillPhotos[job.waybillPhotos.length - 1]?.dataUrl}
                        alt="Waybill"
                        className="w-full max-h-56 object-contain rounded-xl border border-slate-200 bg-slate-50"
                      />
                    )}
                    <input
                      type="text"
                      value={editJobId === job.id ? editCourier : job.courier_name}
                      onFocus={() => editJobId !== job.id && startEdit(job)}
                      onChange={(e) => {
                        if (editJobId !== job.id) startEdit(job);
                        setEditCourier(e.target.value);
                      }}
                      placeholder="Courier (e.g. J&T, PosLaju)"
                      className="w-full min-h-[46px] px-3 rounded-xl border border-slate-300 text-sm"
                    />
                    <input
                      type="text"
                      value={editJobId === job.id ? editTracking : job.tracking_number}
                      onFocus={() => editJobId !== job.id && startEdit(job)}
                      onChange={(e) => {
                        if (editJobId !== job.id) startEdit(job);
                        setEditTracking(e.target.value);
                      }}
                      placeholder="Tracking No."
                      className="w-full min-h-[46px] px-3 rounded-xl border border-slate-300 text-sm font-mono font-semibold"
                    />
                    <div className="flex gap-2">
                      {job.state === 'needs_tracking' ? (
                        <button
                          type="button"
                          onClick={() => readAndSave(job)}
                          className="min-h-[46px] px-3 rounded-xl border border-slate-300 text-xs font-bold text-slate-700 inline-flex items-center gap-1"
                        >
                          <Sparkles className="w-4 h-4" /> Re-read AI
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setEditJobId(null)}
                          className="min-h-[46px] px-3 rounded-xl border border-slate-300 text-xs font-bold text-slate-700"
                        >
                          Cancel
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          if (editJobId !== job.id) startEdit(job);
                          void handleSaveEdit({ ...job });
                        }}
                        disabled={editJobId !== job.id || !editTracking.trim()}
                        className="flex-1 min-h-[46px] rounded-xl bg-emerald-600 text-white text-sm font-bold disabled:opacity-50"
                      >
                        {job.state === 'needs_tracking' ? 'Save & Send' : 'Save Fix'}
                      </button>
                    </div>
                  </div>
                )}

                {job.state === 'error' && (
                  <button
                    type="button"
                    onClick={() => saveJob(job, job.courier_name, job.tracking_number)}
                    className="w-full min-h-[44px] rounded-xl bg-slate-900 text-white text-sm font-bold inline-flex items-center justify-center gap-1.5"
                  >
                    <RotateCcw className="w-4 h-4" /> Retry
                  </button>
                )}

                {job.state === 'done' && editJobId !== job.id && (
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => startEdit(job)}
                      disabled={savingEdit}
                      className="min-h-[46px] px-3 rounded-xl border border-slate-300 text-xs font-bold text-slate-700 inline-flex items-center gap-1"
                    >
                      {savingEdit ? <Loader2 className="w-4 h-4 animate-spin" /> : <Pencil className="w-4 h-4" />}
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => setShareJobId(job.id)}
                      className="flex-1 min-h-[46px] rounded-xl bg-emerald-600 text-white text-sm font-bold inline-flex items-center justify-center gap-1.5"
                    >
                      <Share2 className="w-4 h-4" /> Share to PIC
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </section>
      )}

      {loading && orders.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center space-y-2">
          <Loader2 className="w-6 h-6 animate-spin text-blue-600 mx-auto" />
          <p className="text-sm font-medium text-slate-600">
            Loading pending orders from Google Sheets...
          </p>
        </div>
      ) : filteredOrders.length === 0 ? (
        <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-8 text-center space-y-2">
          <Inbox className="w-8 h-8 text-slate-400 mx-auto" />
          <p className="text-sm font-bold text-slate-700">
            {searchQuery.trim()
              ? 'No matching pending orders'
              : 'No orders waiting for waybill'}
          </p>
          <p className="text-xs text-slate-500">
            {searchQuery.trim()
              ? 'Try clearing your search filter.'
              : 'DOs sent from Check Items (Tab 1) will appear here.'}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {/* Combine several DO/SO of one customer into one parcel */}
          <div className="flex items-center justify-between gap-2 px-1">
            <p className="text-xs text-slate-500">
              {combineMode
                ? 'Tick the orders going in the same parcel'
                : 'Same customer, one parcel? Combine them.'}
            </p>
            <button
              type="button"
              onClick={() => {
                setCombineMode((v) => !v);
                setTicked([]);
              }}
              className={`min-h-[40px] px-3 rounded-xl text-xs font-bold border ${
                combineMode
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-700 border-slate-300'
              }`}
            >
              {combineMode ? 'Cancel' : 'Combine'}
            </button>
          </div>

          {filteredOrders.map((order) => {
            const isTicked = ticked.includes(orderKey(order));
            return (
              <button
                key={orderKey(order)}
                type="button"
                onClick={() => (combineMode ? toggleTick(order) : openOrders([order]))}
                className={`w-full text-left bg-white rounded-2xl border-2 p-4 shadow-xs active:bg-slate-50 transition-colors flex items-center justify-between gap-3 ${
                  isTicked ? 'border-blue-500 bg-blue-50/40' : 'border-slate-200 hover:border-blue-400'
                }`}
              >
                {combineMode && (
                  <span
                    className={`w-6 h-6 rounded-md border-2 flex items-center justify-center shrink-0 ${
                      isTicked ? 'bg-blue-600 border-blue-600 text-white' : 'border-slate-300'
                    }`}
                  >
                    {isTicked && <CheckCircle2 className="w-4 h-4" />}
                  </span>
                )}
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-900 text-white">
                      {order.doc_type || 'DO'}
                    </span>
                    <span className="text-base font-bold text-slate-900 truncate">
                      {order.do_number}
                    </span>
                    <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-200">
                      READY FOR WAYBILL
                    </span>
                  </div>

                  <p className="text-sm font-medium text-slate-700 truncate">
                    {order.customer_name || 'Unknown Customer'}
                  </p>

                  <div className="flex items-center gap-3 text-xs text-slate-500">
                    <span className="inline-flex items-center gap-1">
                      <Calendar className="w-3.5 h-3.5" />
                      {order.date || '-'}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Package className="w-3.5 h-3.5" />
                      {order.item_count} {order.item_count === 1 ? 'item' : 'items'}
                    </span>
                  </div>
                </div>

                {!combineMode && (
                  <div className="w-10 h-10 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
                    <ChevronRight className="w-5 h-5" />
                  </div>
                )}
              </button>
            );
          })}
        </div>
      )}

      {combineMode && tickedOrders.length > 0 && (
        <div className="sticky bottom-20 z-20 space-y-2">
          {tickedCustomers.size > 1 && (
            <div className="flex items-start gap-2 p-3 rounded-xl bg-amber-50 border border-amber-300 text-amber-900 text-xs font-semibold shadow">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>These orders have different customer names. Check they really go in the same parcel.</span>
            </div>
          )}
          <button
            type="button"
            onClick={() => openOrders(tickedOrders)}
            disabled={tickedOrders.length < 2}
            className="w-full min-h-[56px] rounded-2xl bg-blue-600 text-white text-base font-bold shadow-lg disabled:opacity-60"
          >
            {tickedOrders.length < 2
              ? 'Tick at least 2 orders'
              : `Combine ${tickedOrders.length} orders → 1 Waybill`}
          </button>
        </div>
      )}

      {selectedOrders.length > 0 && (
        <WaybillCaptureModal
          doNumber={selectedOrders.map((o) => o.do_number).join(' + ')}
          customerName={selectedOrders[0].customer_name}
          submitLabel="Stuck & Sent → Next Parcel"
          submitting={false}
          items={
            selectedOrders.length === 1
              ? selectedOrders[0].items
              : selectedOrders.flatMap((o) =>
                  o.items.map((it) => ({
                    ...it,
                    id: `${o.do_number}-${it.id}`,
                    item_name: `[${o.do_number}] ${it.item_name}`,
                  }))
                )
          }
          onDelete={selectedOrders.length === 1 ? handleDeleteOrder : undefined}
          deleting={deleting}
          onClose={() => setSelectedOrders([])}
          onError={(msg) => onNotify(msg, 'error')}
          onSubmit={handleStuckAndSent}
        />
      )}
    </div>
  );
};
