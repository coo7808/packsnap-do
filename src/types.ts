export type PhotoCategory = 'DO' | 'ITEM' | 'CARTON' | 'WAYBILL';

/** Order document photographed by Staff 1: Delivery Order or Sales Order. */
export type DocType = 'DO' | 'SO';

export type DoMatchStatus = 'MATCH' | 'MISMATCH' | 'MISSING';

export interface CapturedPhoto {
  id: string;
  category: PhotoCategory;
  fileName: string;
  mimeType: string;
  base64: string;
  dataUrl: string;
  sizeBytes: number;
}

export interface DoItem {
  id: string;
  item_name: string;
  do_qty: number;
  detected_qty: number;
  status: DoMatchStatus;
  notes: string;
}

export interface AnalyzedOrder {
  doc_type: DocType;
  do_number: string;
  date: string;
  customer_name: string;
  delivery_address: string;
  items: DoItem[];
}

export interface WaybillInfo {
  courier_name: string;
  tracking_number: string;
}

export type OrderStatus = 'PENDING WAYBILL' | 'COMPLETED';

export interface PendingOrder {
  rowIndex: number;
  doc_type?: DocType;
  do_number: string;
  date: string;
  customer_name: string;
  delivery_address: string;
  item_count: number;
  items: DoItem[];
  status: OrderStatus;
  drive_folder_id: string;
  drive_folder_url?: string;
  created_at?: string;
}

export interface ShareOrderData {
  doc_type?: DocType;
  do_number: string;
  date: string;
  customer_name: string;
  delivery_address: string;
  items: DoItem[];
  courier_name: string;
  tracking_number: string;
  photos: CapturedPhoto[];
  driveFolderId?: string;
  driveFolderUrl?: string;
}

/**
 * One DO being checked by Staff 1. The AI runs in the background so
 * Staff 1 can start snapping the next DO straight away.
 */
export type CheckJobState = 'checking' | 'ready' | 'error';

export interface CheckJob {
  id: string;
  createdAt: number;
  doPhotos: CapturedPhoto[];
  itemPhotos: CapturedPhoto[];
  state: CheckJobState;
  order?: AnalyzedOrder;
  error?: string;
}

export interface AppSettings {
  geminiApiKey: string;
  appsScriptUrl: string;
}

export interface ToastMessage {
  id: string;
  text: string;
  variant: 'info' | 'success' | 'error';
}

/**
 * One parcel Staff 2 has marked "Stuck & Sent". The AI reads the waybill
 * and the order is saved in the background so Staff 2 can do the next one.
 */
export type SendJobState = 'reading' | 'needs_tracking' | 'saving' | 'done' | 'error';

export interface SendJob {
  id: string;
  /** One or more DO/SO packed together in one parcel under one waybill. */
  orders: PendingOrder[];
  waybillPhotos: CapturedPhoto[];
  parcelPhotos: CapturedPhoto[];
  state: SendJobState;
  courier_name: string;
  tracking_number: string;
  error?: string;
  /** Orders already marked sent (key = rowIndex-do_number → Sheet row). */
  savedRows: Record<string, number>;
  driveFolderId?: string;
  driveFolderUrl?: string;
}
