import { AnalyzedOrder, CapturedPhoto, OrderStatus, PendingOrder, PhotoCategory } from '../types';

interface ApiBaseResponse {
  ok: boolean;
  error?: string;
}

interface CreateOrderResponse extends ApiBaseResponse {
  do_number: string;
  status: OrderStatus;
  rowIndex: number;
  drive_folder_id: string;
  drive_folder_url: string;
}

interface CompleteWaybillResponse extends ApiBaseResponse {
  do_number: string;
  status: OrderStatus;
  rowIndex: number;
  drive_folder_id: string;
  drive_folder_url: string;
}

interface PendingOrdersResponse extends ApiBaseResponse {
  orders: PendingOrder[];
}

interface FetchPhotosResponse extends ApiBaseResponse {
  photos: Array<{
    id: string;
    fileName: string;
    category: PhotoCategory;
    mimeType: string;
    base64: string;
    sizeBytes?: number;
  }>;
}

function normalizeScriptUrl(appsScriptUrl: string): string {
  const trimmed = appsScriptUrl.trim();
  if (!trimmed) {
    throw new Error('Google Apps Script URL is missing. Open Settings to paste your Web App URL.');
  }
  return trimmed;
}

async function postToAppsScript<T extends ApiBaseResponse>(
  appsScriptUrl: string,
  payload: Record<string, unknown>
): Promise<T> {
  const url = normalizeScriptUrl(appsScriptUrl);

  // Use text/plain to keep this a CORS "simple request" so Google Apps Script
  // does not reject a preflight OPTIONS check from mobile browsers.
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'text/plain;charset=utf-8',
    },
    body: JSON.stringify(payload),
    redirect: 'follow',
  });

  if (!response.ok) {
    throw new Error(`Backend request failed (HTTP ${response.status}).`);
  }

  const data = (await response.json()) as T;
  if (!data.ok) {
    throw new Error(data.error || 'Google Apps Script returned an error.');
  }
  return data;
}

async function getFromAppsScript<T extends ApiBaseResponse>(
  appsScriptUrl: string,
  params: Record<string, string>
): Promise<T> {
  const baseUrl = normalizeScriptUrl(appsScriptUrl);
  const url = new URL(baseUrl);
  Object.entries(params).forEach(([key, value]) => {
    if (value) {
      url.searchParams.set(key, value);
    }
  });

  const response = await fetch(url.toString(), {
    method: 'GET',
    redirect: 'follow',
  });

  if (!response.ok) {
    throw new Error(`Backend fetch failed (HTTP ${response.status}).`);
  }

  const data = (await response.json()) as T;
  if (!data.ok) {
    throw new Error(data.error || 'Google Apps Script returned an error.');
  }
  return data;
}

function serializePhotos(photos: CapturedPhoto[]) {
  return photos.map((p) => ({
    fileName: p.fileName,
    mimeType: p.mimeType,
    base64: p.base64,
  }));
}

export async function createOrderInBackend(params: {
  appsScriptUrl: string;
  order: AnalyzedOrder;
  photos: CapturedPhoto[];
  status: OrderStatus;
  courier_name?: string;
  tracking_number?: string;
}): Promise<CreateOrderResponse> {
  return postToAppsScript<CreateOrderResponse>(params.appsScriptUrl, {
    action: 'create_order',
    doc_type: params.order.doc_type,
    do_number: params.order.do_number,
    date: params.order.date,
    customer_name: params.order.customer_name,
    delivery_address: params.order.delivery_address,
    items: params.order.items,
    status: params.status,
    courier_name: params.courier_name ?? '',
    tracking_number: params.tracking_number ?? '',
    photos: serializePhotos(params.photos),
  });
}

export async function completePendingOrderInBackend(params: {
  appsScriptUrl: string;
  order: PendingOrder;
  waybillPhotos: CapturedPhoto[];
  courier_name: string;
  tracking_number: string;
}): Promise<CompleteWaybillResponse> {
  return postToAppsScript<CompleteWaybillResponse>(params.appsScriptUrl, {
    action: 'complete_waybill',
    rowIndex: params.order.rowIndex,
    do_number: params.order.do_number,
    drive_folder_id: params.order.drive_folder_id,
    courier_name: params.courier_name,
    tracking_number: params.tracking_number,
    photos: serializePhotos(params.waybillPhotos),
  });
}

export async function updateTrackingInBackend(params: {
  appsScriptUrl: string;
  rowIndex: number;
  do_number: string;
  courier_name: string;
  tracking_number: string;
}): Promise<ApiBaseResponse & { do_number: string }> {
  return postToAppsScript<ApiBaseResponse & { do_number: string }>(params.appsScriptUrl, {
    action: 'update_tracking',
    rowIndex: params.rowIndex,
    do_number: params.do_number,
    courier_name: params.courier_name,
    tracking_number: params.tracking_number,
  });
}

export async function deleteOrderInBackend(params: {
  appsScriptUrl: string;
  order: PendingOrder;
}): Promise<ApiBaseResponse & { do_number: string }> {
  return postToAppsScript<ApiBaseResponse & { do_number: string }>(params.appsScriptUrl, {
    action: 'delete_order',
    rowIndex: params.order.rowIndex,
    do_number: params.order.do_number,
    drive_folder_id: params.order.drive_folder_id,
  });
}

export async function fetchPendingOrders(appsScriptUrl: string): Promise<PendingOrder[]> {
  const res = await getFromAppsScript<PendingOrdersResponse>(appsScriptUrl, {
    action: 'pending',
  });
  return res.orders ?? [];
}

export async function fetchOrderPhotos(params: {
  appsScriptUrl: string;
  folderId: string;
  doNumber: string;
  types?: Array<'DO_' | 'ITEM_' | 'CARTON_' | 'WAYBILL_'>;
}): Promise<CapturedPhoto[]> {
  const query: Record<string, string> = {
    action: 'photos',
    folderId: params.folderId,
    doNumber: params.doNumber,
  };
  if (params.types && params.types.length > 0) {
    query.types = params.types.join(',');
  }

  const res = await getFromAppsScript<FetchPhotosResponse>(params.appsScriptUrl, query);
  return (res.photos ?? []).map((p) => ({
    id: p.id,
    category: p.category,
    fileName: p.fileName,
    mimeType: p.mimeType || 'image/jpeg',
    base64: p.base64,
    dataUrl: `data:${p.mimeType || 'image/jpeg'};base64,${p.base64}`,
    sizeBytes: p.sizeBytes ?? Math.round((p.base64.length * 3) / 4),
  }));
}

export async function testAppsScriptConnection(appsScriptUrl: string): Promise<string> {
  const res = await getFromAppsScript<ApiBaseResponse & { message?: string }>(appsScriptUrl, {
    action: 'ping',
  });
  return res.message || 'Connected!';
}
