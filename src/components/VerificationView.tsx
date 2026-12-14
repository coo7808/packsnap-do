import React from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  AlertTriangle,
  Plus,
  Minus,
  Trash2,
  Send,
  Loader2,
  Ban,
} from 'lucide-react';
import { AnalyzedOrder, DoItem } from '../types';
import { computeItemStatus } from '../services/geminiService';

interface VerificationViewProps {
  order: AnalyzedOrder;
  photoSummaryText: string;
  sending: boolean;
  onChangeOrder: (updated: AnalyzedOrder) => void;
  onBack: () => void;
  onSend: () => void;
  /** Extra content shown above the Send button (e.g. add photos & re-check). */
  recheckSlot?: React.ReactNode;
}

export const VerificationView: React.FC<VerificationViewProps> = ({
  order,
  photoSummaryText,
  sending,
  onChangeOrder,
  onBack,
  onSend,
  recheckSlot,
}) => {
  const matchedCount = order.items.filter((i) => i.status === 'MATCH').length;
  const issueCount = order.items.length - matchedCount;

  // Block sending unless every DO line matches.
  let blockReason = '';
  if (order.items.length === 0) {
    blockReason = 'No items on this order yet. Add the items before sending.';
  } else if (issueCount > 0) {
    blockReason = `${issueCount} item${issueCount === 1 ? '' : 's'} not matching. Fix the packing and snap again, or correct the packed qty if the AI miscounted.`;
  } else if (!order.do_number.trim()) {
    blockReason = `Enter the ${order.doc_type === 'SO' ? 'Sales Order' : 'DO'} Number before sending.`;
  }
  const canSend = !blockReason && !sending;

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
          onClick={onBack}
          disabled={sending}
          className="inline-flex items-center gap-1.5 min-h-[44px] px-3 rounded-xl border border-slate-200 bg-white text-sm font-semibold text-slate-700 hover:bg-slate-50"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to list</span>
        </button>
        <span className="text-xs font-medium text-slate-500">{photoSummaryText}</span>
      </div>

      {/* Editable DO Fields */}
      <section className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-slate-900">Verify Order</h2>
          <span className="text-xs font-medium text-blue-700 bg-blue-50 px-2.5 py-1 rounded-full">
            Tap to edit
          </span>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">
            Document Type
          </label>
          <div className="grid grid-cols-2 gap-2">
            {(['DO', 'SO'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => updateField('doc_type', t)}
                className={`min-h-[44px] rounded-xl text-sm font-bold border ${
                  order.doc_type === t
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-700 border-slate-300'
                }`}
              >
                {t === 'DO' ? 'Delivery Order' : 'Sales Order'}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              {order.doc_type === 'SO' ? 'SO Number *' : 'DO Number *'}
            </label>
            <input
              type="text"
              value={order.do_number}
              onChange={(e) => updateField('do_number', e.target.value)}
              placeholder={order.doc_type === 'SO' ? 'SO-0001' : 'DO-0001'}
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

      {recheckSlot}

      {/* Send to Staff 2 (blocked unless everything matches) */}
      <section className="space-y-3 pt-2">
        {blockReason && (
          <div className="flex items-start gap-2.5 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold">
            <Ban className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{blockReason}</span>
          </div>
        )}
        <button
          type="button"
          onClick={onSend}
          disabled={!canSend}
          className="w-full min-h-[58px] rounded-2xl bg-emerald-600 text-white text-base font-bold hover:bg-emerald-700 active:bg-emerald-800 disabled:bg-slate-300 disabled:text-slate-600 inline-flex items-center justify-center gap-2 px-4 shadow-md"
        >
          {sending ? (
            <Loader2 className="w-5 h-5 animate-spin shrink-0" />
          ) : (
            <Send className="w-5 h-5 shrink-0" />
          )}
          <span>
            {sending ? 'Uploading to Drive & Sheet...' : 'All Match → Send to Waybill'}
          </span>
        </button>
      </section>
    </div>
  );
};
