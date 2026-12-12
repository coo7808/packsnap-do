import React from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  AlertTriangle,
  Plus,
  Minus,
  Trash2,
  Clock,
  Send,
  Loader2,
} from 'lucide-react';
import { AnalyzedOrder, DoItem } from '../types';
import { computeItemStatus } from '../services/geminiService';

interface VerificationViewProps {
  order: AnalyzedOrder;
  photoSummaryText: string;
  savingPending: boolean;
  onChangeOrder: (updated: AnalyzedOrder) => void;
  onBackToPhotos: () => void;
  onSavePending: () => void;
  onProceedWithWaybill: () => void;
}

export const VerificationView: React.FC<VerificationViewProps> = ({
  order,
  photoSummaryText,
  savingPending,
  onChangeOrder,
  onBackToPhotos,
  onSavePending,
  onProceedWithWaybill,
}) => {
  const matchedCount = order.items.filter((i) => i.status === 'MATCH').length;
  const issueCount = order.items.length - matchedCount;

  const updateField = <K extends keyof AnalyzedOrder>(key: K, value: AnalyzedOrder[K]) => {
    onChangeOrder({ ...order, [key]: value });
  };

  const updateItem = (itemId: string, patch: Partial<DoItem>) => {
    const nextItems = order.items.map((item) => {
      if (item.id !== itemId) return item;
      const merged = { ...item, ...patch };
      if ('do_qty' in patch || 'detected_qty' in patch) {
        merged.status = computeItemStatus(merged.do_qty, merged.detected_qty);
      }
      return merged;
    });
    updateField('items', nextItems);
  };

  const addBlankItem = () => {
    const newItem: DoItem = {
      id: `item-${Date.now()}`,
      item_name: '',
      do_qty: 1,
      detected_qty: 1,
      status: 'MATCH',
      notes: '',
    };
    updateField('items', [...order.items, newItem]);
  };

  const removeItem = (itemId: string) => {
    updateField(
      'items',
      order.items.filter((i) => i.id !== itemId)
    );
  };

  return (
    <div className="space-y-4 pb-6">
      {/* Top Bar */}
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onBackToPhotos}
          disabled={savingPending}
          className="inline-flex items-center gap-1.5 min-h-[44px] px-3 rounded-xl border border-slate-200 bg-white text-sm font-semibold text-slate-700 hover:bg-slate-50"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Photos</span>
        </button>
        <span className="text-xs font-medium text-slate-500">{photoSummaryText}</span>
      </div>

      {/* Editable DO Fields */}
      <section className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-slate-900">Verify Delivery Order</h2>
          <span className="text-xs font-medium text-blue-700 bg-blue-50 px-2.5 py-1 rounded-full">
            Tap to edit
          </span>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              DO Number *
            </label>
            <input
              type="text"
              value={order.do_number}
              onChange={(e) => updateField('do_number', e.target.value)}
              placeholder="DO-0001"
              className="w-full min-h-[46px] px-3 rounded-xl border border-slate-300 text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              Date
            </label>
            <input
              type="text"
              value={order.date}
              onChange={(e) => updateField('date', e.target.value)}
              placeholder="YYYY-MM-DD"
              className="w-full min-h-[46px] px-3 rounded-xl border border-slate-300 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">
            Customer Name *
          </label>
          <input
            type="text"
            value={order.customer_name}
            onChange={(e) => updateField('customer_name', e.target.value)}
            placeholder="Customer / Company Name"
            className="w-full min-h-[46px] px-3 rounded-xl border border-slate-300 text-sm font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">
            Delivery Address
          </label>
          <textarea
            rows={2}
            value={order.delivery_address}
            onChange={(e) => updateField('delivery_address', e.target.value)}
            placeholder="Delivery address..."
            className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
      </section>

      {/* Item Checklist */}
      <section className="space-y-3">
        <div className="flex items-center justify-between px-1">
          <h2 className="text-base font-bold text-slate-900">
            Item Checklist ({order.items.length})
          </h2>
          <div className="flex items-center gap-1.5">
            <span className="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800">
              <CheckCircle2 className="w-3.5 h-3.5" />
              {matchedCount} Match
            </span>
            {issueCount > 0 && (
              <span className="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-full bg-rose-100 text-rose-800">
                <AlertTriangle className="w-3.5 h-3.5" />
                {issueCount} Issue
              </span>
            )}
          </div>
        </div>

        {order.items.length === 0 ? (
          <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-6 text-center">
            <p className="text-sm text-slate-500 mb-3">No items detected from DO.</p>
            <button
              type="button"
              onClick={addBlankItem}
              className="inline-flex items-center gap-1.5 px-4 min-h-[44px] rounded-xl bg-slate-900 text-white text-sm font-semibold"
            >
              <Plus className="w-4 h-4" />
              <span>Add Item Manually</span>
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            {order.items.map((item) => {
              const isMatch = item.status === 'MATCH';
              return (
                <div
                  key={item.id}
                  className={`rounded-2xl border-2 p-3.5 transition-colors ${
                    isMatch
                      ? 'bg-emerald-50/60 border-emerald-300'
                      : 'bg-rose-50/70 border-rose-300'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2 mb-2.5">
                    <span
                      className={`inline-flex items-center gap-1 text-xs font-bold px-2.5 py-1 rounded-full ${
                        isMatch
                          ? 'bg-emerald-600 text-white'
                          : 'bg-rose-600 text-white'
                      }`}
                    >
                      {isMatch ? (
                        <CheckCircle2 className="w-3.5 h-3.5" />
                      ) : (
                        <AlertTriangle className="w-3.5 h-3.5" />
                      )}
                      <span>{item.status}</span>
                    </span>

                    <button
                      type="button"
                      onClick={() => removeItem(item.id)}
                      aria-label="Remove item row"
                      className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-500 hover:bg-white/80 hover:text-rose-600"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>

                  <input
                    type="text"
                    value={item.item_name}
                    onChange={(e) => updateItem(item.id, { item_name: e.target.value })}
                    placeholder="Item / SKU name"
                    className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 bg-white text-sm font-semibold text-slate-900 mb-3 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />

                  <div className="grid grid-cols-2 gap-3 mb-2.5">
                    <div>
                      <label className="block text-[11px] font-semibold uppercase tracking-wide text-slate-600 mb-1">
                        DO Qty
                      </label>
                      <div className="flex items-center bg-white rounded-xl border border-slate-300 overflow-hidden">
                        <button
                          type="button"
                          onClick={() =>
                            updateItem(item.id, {
                              do_qty: Math.max(0, item.do_qty - 1),
                            })
                          }
                          aria-label="Decrease DO quantity"
                          className="w-11 h-11 flex items-center justify-center text-slate-700 hover:bg-slate-100 active:bg-slate-200"
                        >
                          <Minus className="w-4 h-4" />
                        </button>
                        <input
                          type="number"
                          min={0}
                          value={item.do_qty}
                          onChange={(e) =>
                            updateItem(item.id, {
                              do_qty: Math.max(0, Number(e.target.value) || 0),
                            })
                          }
                          className="w-full text-center text-sm font-bold text-slate-900 focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            updateItem(item.id, { do_qty: item.do_qty + 1 })
                          }
                          aria-label="Increase DO quantity"
                          className="w-11 h-11 flex items-center justify-center text-slate-700 hover:bg-slate-100 active:bg-slate-200"
                        >
                          <Plus className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold uppercase tracking-wide text-slate-600 mb-1">
                        Packed Qty
                      </label>
                      <div className="flex items-center bg-white rounded-xl border border-slate-300 overflow-hidden">
                        <button
                          type="button"
                          onClick={() =>
                            updateItem(item.id, {
                              detected_qty: Math.max(0, item.detected_qty - 1),
                            })
                          }
                          aria-label="Decrease packed quantity"
                          className="w-11 h-11 flex items-center justify-center text-slate-700 hover:bg-slate-100 active:bg-slate-200"
                        >
                          <Minus className="w-4 h-4" />
                        </button>
                        <input
                          type="number"
                          min={0}
                          value={item.detected_qty}
                          onChange={(e) =>
                            updateItem(item.id, {
                              detected_qty: Math.max(0, Number(e.target.value) || 0),
                            })
                          }
                          className="w-full text-center text-sm font-bold text-slate-900 focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            updateItem(item.id, {
                              detected_qty: item.detected_qty + 1,
                            })
                          }
                          aria-label="Increase packed quantity"
                          className="w-11 h-11 flex items-center justify-center text-slate-700 hover:bg-slate-100 active:bg-slate-200"
                        >
                          <Plus className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  </div>

                  <input
                    type="text"
                    value={item.notes}
                    onChange={(e) => updateItem(item.id, { notes: e.target.value })}
                    placeholder="Optional note (e.g., 1 box damaged / short)"
                    className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 bg-white/90 text-xs text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              );
            })}

            <button
              type="button"
              onClick={addBlankItem}
              className="w-full min-h-[46px] rounded-xl border border-dashed border-slate-300 bg-white text-sm font-semibold text-slate-700 hover:bg-slate-50 inline-flex items-center justify-center gap-1.5"
            >
              <Plus className="w-4 h-4" />
              <span>Add Item Row</span>
            </button>
          </div>
        )}
      </section>

      {/* Two Completion Paths */}
      <section className="space-y-3 pt-2">
        <button
          type="button"
          onClick={onProceedWithWaybill}
          disabled={savingPending}
          className="w-full min-h-[56px] rounded-2xl bg-blue-600 text-white text-sm font-bold hover:bg-blue-700 active:bg-blue-800 disabled:opacity-60 inline-flex items-center justify-center gap-2 px-4 shadow-md"
        >
          <Send className="w-5 h-5 shrink-0" />
          <span>Waybill Ready → Snap &amp; Send Now</span>
        </button>

        <button
          type="button"
          onClick={onSavePending}
          disabled={savingPending}
          className="w-full min-h-[54px] rounded-2xl bg-amber-500 text-slate-950 text-sm font-bold hover:bg-amber-400 active:bg-amber-600 disabled:opacity-60 inline-flex items-center justify-center gap-2 px-4 shadow-sm"
        >
          {savingPending ? (
            <Loader2 className="w-5 h-5 animate-spin shrink-0" />
          ) : (
            <Clock className="w-5 h-5 shrink-0" />
          )}
          <span>
            {savingPending
              ? 'Uploading to Drive & Sheet...'
              : 'Waybill Not Ready → Save as Pending'}
          </span>
        </button>
      </section>
    </div>
  );
};
