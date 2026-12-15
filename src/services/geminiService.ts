import { GoogleGenAI, Type } from '@google/genai';
import { AnalyzedOrder, CapturedPhoto, DocType, DoItem, DoMatchStatus, WaybillInfo } from '../types';

export const GEMINI_MODEL = 'gemini-3.8-flash';

function normalizeStatus(rawStatus: string, doQty: number, detectedQty: number): DoMatchStatus {
  const upper = (rawStatus || '').toUpperCase().trim();
  if (upper === 'MATCH' || upper === 'MISMATCH' || upper === 'MISSING') {
    return upper;
  }
  if (detectedQty === 0 && doQty > 0) return 'MISSING';
  if (detectedQty === doQty) return 'MATCH';
  return 'MISMATCH';
}

export function computeItemStatus(doQty: number, detectedQty: number): DoMatchStatus {
  if (detectedQty === 0 && doQty > 0) return 'MISSING';
  if (detectedQty === doQty) return 'MATCH';
  return 'MISMATCH';
}

function createItemId(index: number): string {
  return `item-${Date.now()}-${index}`;
}

export async function analyzeDoAndItems(
  apiKey: string,
  doPhotos: CapturedPhoto[],
  itemPhotos: CapturedPhoto[]
): Promise<AnalyzedOrder> {
  if (!apiKey.trim()) {
    throw new Error('Gemini API key is missing. Open Settings to paste your key.');
  }
  if (doPhotos.length === 0) {
    throw new Error('Please capture at least 1 DO or Sales Order photo.');
  }
  if (itemPhotos.length === 0) {
    throw new Error('Please capture at least 1 Item / Box Label photo.');
  }

  const ai = new GoogleGenAI({ apiKey: apiKey.trim() });

  const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [
    {
      text: [
        'You are a warehouse receiving and packing verification assistant.',
        'The order document photo(s) can be EITHER a Delivery Order (DO) OR a Sales Order (SO).',
        'Carefully read the order document photo(s) to extract:',
        '- doc_type: "SO" if the document is a Sales Order (titled Sales Order / SO / Sales Confirmation), otherwise "DO"',
        '- do_number (the DO number or Sales Order number printed on the document)',
        '- date (order or delivery date, prefer YYYY-MM-DD if clear, otherwise exact printed date)',
        '- customer_name',
        '- delivery_address',
        '- Every line item on the document and its ordered quantity (do_qty).',
        '',
        'Then inspect the Item / Box Label photo(s) to count the actual physical items or box label quantities present (detected_qty) for each line item on the document.',
        'Compare do_qty vs detected_qty:',
        '- "MATCH" if detected_qty equals do_qty',
        '- "MISSING" if detected_qty is 0 while do_qty > 0',
        '- "MISMATCH" if detected_qty differs from do_qty (shortage or overage)',
        'If there are extra physical items not on the document, include them with do_qty: 0 and status: "MISMATCH".',
        'Keep notes concise (e.g. "Short 1 unit", "Label blurred", or "" if clear).',
      ].join('\n'),
    },
  ];

  doPhotos.forEach((photo, idx) => {
    parts.push({ text: `Order Document (DO or Sales Order) Photo ${idx + 1}:` });
    parts.push({
      inlineData: {
        mimeType: photo.mimeType,
        data: photo.base64,
      },
    });
  });

  itemPhotos.forEach((photo, idx) => {
    parts.push({ text: `Item / Box Label Photo ${idx + 1}:` });
    parts.push({
      inlineData: {
        mimeType: photo.mimeType,
        data: photo.base64,
      },
    });
  });

  const response = await ai.models.generateContent({
    model: GEMINI_MODEL,
    contents: [{ role: 'user', parts }],
    config: {
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          doc_type: {
            type: Type.STRING,
            enum: ['DO', 'SO'],
            description: 'DO for Delivery Order, SO for Sales Order.',
          },
          do_number: { type: Type.STRING, description: 'Delivery Order or Sales Order number.' },
          date: { type: Type.STRING, description: 'Order or delivery date.' },
          customer_name: { type: Type.STRING, description: 'Recipient or customer company name.' },
          delivery_address: { type: Type.STRING, description: 'Full delivery address.' },
          items: {
            type: Type.ARRAY,
            description: 'Matched checklist of items from the DO compared against item photos.',
            items: {
              type: Type.OBJECT,
              properties: {
                item_name: { type: Type.STRING, description: 'SKU or item description from the DO.' },
                do_qty: { type: Type.NUMBER, description: 'Quantity ordered on the Delivery Order.' },
                detected_qty: { type: Type.NUMBER, description: 'Quantity counted/detected in item photos.' },
                status: {
                  type: Type.STRING,
                  enum: ['MATCH', 'MISMATCH', 'MISSING'],
                  description: 'Comparison status between do_qty and detected_qty.',
                },
                notes: { type: Type.STRING, description: 'Short explanation for discrepancies or empty string.' },
              },
              required: ['item_name', 'do_qty', 'detected_qty', 'status', 'notes'],
            },
          },
        },
        required: ['doc_type', 'do_number', 'date', 'customer_name', 'delivery_address', 'items'],
      },
    },
  });

  const rawText = response.text;
  if (!rawText) {
    throw new Error('Gemini returned an empty response. Please try again.');
  }

  const parsed = JSON.parse(rawText) as {
    doc_type?: string;
    do_number?: string;
    date?: string;
    customer_name?: string;
    delivery_address?: string;
    items?: Array<{
      item_name?: string;
      do_qty?: number;
      detected_qty?: number;
      status?: string;
      notes?: string;
    }>;
  };

  const normalizedItems: DoItem[] = (parsed.items ?? []).map((item, idx) => {
    const doQty = Number.isFinite(item.do_qty) ? Number(item.do_qty) : 0;
    const detectedQty = Number.isFinite(item.detected_qty) ? Number(item.detected_qty) : 0;
    return {
      id: createItemId(idx),
      item_name: (item.item_name ?? '').trim() || `Item ${idx + 1}`,
      do_qty: doQty,
      detected_qty: detectedQty,
      status: normalizeStatus(item.status ?? '', doQty, detectedQty),
      notes: (item.notes ?? '').trim(),
    };
  });

  const docType: DocType = (parsed.doc_type ?? '').toUpperCase().trim() === 'SO' ? 'SO' : 'DO';

  return {
    doc_type: docType,
    do_number: (parsed.do_number ?? '').trim(),
    date: (parsed.date ?? '').trim() || new Date().toISOString().slice(0, 10),
    customer_name: (parsed.customer_name ?? '').trim(),
    delivery_address: (parsed.delivery_address ?? '').trim(),
    items: normalizedItems,
  };
}

export async function extractWaybill(apiKey: string, waybillPhoto: CapturedPhoto): Promise<WaybillInfo> {
  if (!apiKey.trim()) {
    throw new Error('Gemini API key is missing. Open Settings to paste your key.');
  }

  const ai = new GoogleGenAI({ apiKey: apiKey.trim() });

  const response = await ai.models.generateContent({
    model: GEMINI_MODEL,
    contents: [
      {
        role: 'user',
        parts: [
          {
            text: [
              'This is a photo of a Malaysian shipping label / waybill / consignment note stuck on a parcel.',
              'Extract:',
              '1) courier_name: the courier brand printed on the label (e.g. DHL eCommerce, J&T Express, Pos Laju, Ninja Van, GDEX, SPX Express, City-Link, Flash Express, Lalamove, FedEx).',
              '2) tracking_number: the shipment tracking / AWB / consignment number.',
              'How to find the tracking number:',
              '- It is almost always the long number or code printed directly under or above the main (largest) barcode, and is often repeated under a second barcode at the bottom.',
              '- Copy it exactly, without spaces, asterisks or labels. Read every digit carefully.',
              '- Do NOT return the postcode (POSKOD), phone numbers, weight, date, sender account, or routing codes (e.g. PDO, MYTIN1, NOR2, TI01).',
              '- If no barcode number is readable, use a value labelled Tracking No., AWB, Consignment No., Shipment ID or Ref ID.',
              '3) reference_id: any other reference code labelled Ref ID / Order ID (empty if none).',
              'Only return empty strings if the label is truly unreadable.',
            ].join('\n'),
          },
          {
            inlineData: {
              mimeType: waybillPhoto.mimeType,
              data: waybillPhoto.base64,
            },
          },
        ],
      },
    ],
    config: {
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          courier_name: { type: Type.STRING, description: 'Shipping courier or carrier name.' },
          tracking_number: {
            type: Type.STRING,
            description: 'Tracking number printed under the main barcode.',
          },
          reference_id: { type: Type.STRING, description: 'Other reference code, e.g. Ref ID.' },
        },
        required: ['courier_name', 'tracking_number'],
      },
    },
  });

  const rawText = response.text;
  if (!rawText) {
    throw new Error('Gemini returned an empty waybill response.');
  }

  const parsed = JSON.parse(rawText) as Partial<WaybillInfo> & { reference_id?: string };
  const clean = (v?: string) => (v ?? '').replace(/[\s*]+/g, '').trim();
  return {
    courier_name: (parsed.courier_name ?? '').trim(),
    // Fall back to the Ref ID if no barcode number was found
    tracking_number: clean(parsed.tracking_number) || clean(parsed.reference_id),
  };
}
