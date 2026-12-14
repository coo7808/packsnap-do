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
} from 'lucide-react';
import { AppSettings, CapturedPhoto, PendingOrder, ShareOrderData } from '../types';
import {
  completePendingOrderInBackend,
  deleteOrderInBackend,
  fetchOrderPhotos,
  fetchPendingOrders,
} from '../services/appsScriptService';
import { WaybillCaptureModal } from './WaybillCaptureModal';
import { WhatsAppShareSheet } from './WhatsAppShareSheet';

interface PendingWaybillTabProps {
  settings: AppSettings;
  onOpenSettings: () => void;
  onNotify: (text: string, variant?: 'info' | 'success' | 'error') => void;
}

export const PendingWaybillTab: React.FC<PendingWaybillTabProps> = ({
  settings,
  onOpenSettings,
  onNotify,
}) => {
  const [orders, setOrders] = useState<PendingOrder[]>([]);
  const [loading, setLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedOrder, setSelectedOrder] = useState<PendingOrder | null>(null);
  const [completing, setCompleting] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [shareOrder, setShareOrder] = useState<ShareOrderData | null>(null);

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
    if (settings.appsScriptUrl && !shareOrder) {
      loadPendingOrders();
    }
  }, [settings.appsScriptUrl, loadPendingOrders, shareOrder]);

  const filteredOrders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return orders;
    return orders.filter(
      (o) =>
        o.do_number.toLowerCase().includes(q) ||
        o.customer_name.toLowerCase().includes(q) ||
        o.date.toLowerCase().includes(q)
    );
  }, [orders, searchQuery]);

  const handleCompleteWaybill = async (data: {
    waybillPhotos: CapturedPhoto[];
    parcelPhotos: CapturedPhoto[];
    courier_name: string;
    tracking_number: string;
  }) => {
    if (!selectedOrder || !settings.appsScriptUrl) return;
    setCompleting(true);
    try {
      const res = await completePendingOrderInBackend({
        appsScriptUrl: settings.appsScriptUrl,
        order: selectedOrder,
        waybillPhotos: [...data.parcelPhotos, ...data.waybillPhotos],
        courier_name: data.courier_name,
        tracking_number: data.tracking_number,
      });

      setShareOrder({
        doc_type: selectedOrder.doc_type,
        do_number: selectedOrder.do_number,
        date: selectedOrder.date,
        customer_name: selectedOrder.customer_name,
        delivery_address: selectedOrder.delivery_address,
        items: selectedOrder.items,
        courier_name: data.courier_name,
        tracking_number: data.tracking_number,
        photos: [...data.parcelPhotos, ...data.waybillPhotos],
        driveFolderId: res.drive_folder_id || selectedOrder.drive_folder_id,
        driveFolderUrl: res.drive_folder_url || selectedOrder.drive_folder_url,
      });

      setSelectedOrder(null);
      onNotify(`Order ${selectedOrder.do_number} marked SENT!`, 'success');
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Failed to complete waybill update.',
        'error'
      );
    } finally {
      setCompleting(false);
    }
  };

  const handleDeleteOrder = async () => {
    if (!selectedOrder || !settings.appsScriptUrl) return;
    setDeleting(true);
    try {
      await deleteOrderInBackend({
        appsScriptUrl: settings.appsScriptUrl,
        order: selectedOrder,
      });
      const deletedDo = selectedOrder.do_number;
      setOrders((prev) =>
        prev.filter((o) => !(o.rowIndex === selectedOrder.rowIndex && o.do_number === deletedDo))
      );
      setSelectedOrder(null);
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
    if (!shareOrder || !settings.appsScriptUrl) return [];
    return fetchOrderPhotos({
      appsScriptUrl: settings.appsScriptUrl,
      folderId: shareOrder.driveFolderId || '',
      doNumber: shareOrder.do_number,
      types: ['DO_', 'ITEM_'],
    });
  };

  if (shareOrder) {
    return (
      <WhatsAppShareSheet
        order={shareOrder}
        onNotify={onNotify}
        onLoadExtraDrivePhotos={handleLoadExtraDrivePhotos}
        onDone={() => {
          setShareOrder(null);
          loadPendingOrders();
        }}
        doneLabel="Back to Pending List"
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
          {filteredOrders.map((order) => (
            <button
              key={`${order.rowIndex}-${order.do_number}`}
              type="button"
              onClick={() => {
                if (!settings.geminiApiKey) {
                  onNotify('Paste your GEMINI_API_KEY in Settings first.', 'error');
                  onOpenSettings();
                  return;
                }
                setSelectedOrder(order);
              }}
              className="w-full text-left bg-white rounded-2xl border border-slate-200 p-4 shadow-xs hover:border-blue-400 active:bg-slate-50 transition-colors flex items-center justify-between gap-3"
            >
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

              <div className="w-10 h-10 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
                <ChevronRight className="w-5 h-5" />
              </div>
            </button>
          ))}
        </div>
      )}

      {selectedOrder && (
        <WaybillCaptureModal
          doNumber={selectedOrder.do_number}
          customerName={selectedOrder.customer_name}
          geminiApiKey={settings.geminiApiKey}
          submitLabel="Stuck & Sent → Share to PIC"
          submitting={completing}
          items={selectedOrder.items}
          onDelete={handleDeleteOrder}
          deleting={deleting}
          onClose={() => setSelectedOrder(null)}
          onError={(msg) => onNotify(msg, 'error')}
          onSubmit={handleCompleteWaybill}
        />
      )}
    </div>
  );
};
