export type PhotoCategory = 'DO' | 'ITEM' | 'CARTON' | 'WAYBILL';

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

export interface AppSettings {
  geminiApiKey: string;
  appsScriptUrl: string;
}

export interface ToastMessage {
  id: string;
  text: string;
  variant: 'info' | 'success' | 'error';
}
