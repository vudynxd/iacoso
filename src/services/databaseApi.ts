import { Tire, Sale, CatalogRevision, CommercialConfig, CashRegisterShift } from '../types';
import { safeStorage } from '../utils/safeStorage';

const API_TIMEOUT_MS = 15000;
const MIGRATION_FLAG_KEY = 'cotta_pg_migrated_v1';

function getAuthToken(): string | null {
  try {
    return safeStorage.getItem('cotta_admin_token');
  } catch {
    return null;
  }
}

export class ApiRequestError extends Error {
  code?: string;
  constructor(message: string, code?: string) {
    super(message);
    this.name = 'ApiRequestError';
    this.code = code;
  }
}

async function apiRequest<T>(
  url: string,
  options: RequestInit = {},
  timeoutMs: number = API_TIMEOUT_MS
): Promise<T> {
  const token = getAuthToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) || {}),
  };

  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(url, {
      ...options,
      headers,
      signal: controller.signal,
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok || data?.success === false) {
      throw new ApiRequestError(data?.error || `Error de servidor (${res.status})`, data?.code);
    }
    return data as T;
  } catch (err: any) {
    if (err?.name === 'AbortError') {
      throw new Error('Tiempo de espera agotado al conectar con PostgreSQL.');
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

export const mergeRevisionsLists = (...lists: CatalogRevision[][]): CatalogRevision[] => {
  const byId = new Map<string, CatalogRevision>();
  for (const list of lists) {
    if (!Array.isArray(list)) continue;
    for (const rev of list) {
      if (!rev || !rev.id) continue;
      const prev = byId.get(rev.id);
      if (!prev) {
        byId.set(rev.id, rev);
      } else {
        const prevHasTires = Array.isArray(prev.tires) && prev.tires.length > 0;
        const currHasTires = Array.isArray(rev.tires) && rev.tires.length > 0;
        byId.set(rev.id, {
          ...prev,
          ...rev,
          tires: currHasTires ? rev.tires : prevHasTires ? prev.tires : [],
          pendingSync: false,
        });
      }
    }
  }
  return Array.from(byId.values()).sort(
    (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
  );
};

// ==========================================
// CATALOGO DE NEUMATICOS (ROW-LEVEL + BULK)
// ==========================================

export async function fetchTiresFromDb(): Promise<Tire[]> {
  const data = await apiRequest<{ success: boolean; tires: Tire[] }>('/api/tires');
  return Array.isArray(data.tires) ? data.tires : [];
}

export async function createTireInDb(
  tire: Tire
): Promise<{ tire: Tire; revision: CatalogRevision }> {
  return apiRequest<{ success: boolean; tire: Tire; revision: CatalogRevision }>('/api/tires', {
    method: 'POST',
    body: JSON.stringify({ tire }),
  });
}

export async function updateTireInDb(
  id: string,
  updates: Partial<Tire>
): Promise<{ tire: Tire; revision: CatalogRevision }> {
  return apiRequest<{ success: boolean; tire: Tire; revision: CatalogRevision }>(
    `/api/tires/${encodeURIComponent(id)}`,
    {
      method: 'PUT',
      body: JSON.stringify({ updates }),
    }
  );
}

export async function adjustTireStockInDb(params: {
  id: string;
  branch: 'local' | 'santaRosa' | 'america' | 'total';
  mode: 'delta' | 'set';
  value: number;
  actionDescription?: string;
}): Promise<{ tire: Tire; revision: CatalogRevision }> {
  return apiRequest<{ success: boolean; tire: Tire; revision: CatalogRevision }>(
    `/api/tires/${encodeURIComponent(params.id)}/stock`,
    {
      method: 'PATCH',
      body: JSON.stringify({
        branch: params.branch,
        mode: params.mode,
        value: params.value,
        actionDescription: params.actionDescription,
      }),
    }
  );
}

export async function deleteTireInDb(
  id: string
): Promise<{ revision: CatalogRevision }> {
  return apiRequest<{ success: boolean; revision: CatalogRevision }>(
    `/api/tires/${encodeURIComponent(id)}`,
    {
      method: 'DELETE',
    }
  );
}

export async function bulkSaveTiresToDb(
  tires: Tire[],
  action: string = 'Guardado manual en la nube',
  details?: string
): Promise<{ tires: Tire[]; revision: CatalogRevision }> {
  return apiRequest<{ success: boolean; tires: Tire[]; revision: CatalogRevision }>(
    '/api/tires/bulk',
    {
      method: 'PUT',
      body: JSON.stringify({ tires, action, details }),
    },
    30000
  );
}

// ==========================================
// HISTORIAL DE VERSIONES Y ROLLBACK
// ==========================================

export async function fetchRevisionsFromDb(): Promise<CatalogRevision[]> {
  const data = await apiRequest<{ success: boolean; revisions: CatalogRevision[] }>(
    '/api/revisions'
  );
  return Array.isArray(data.revisions) ? data.revisions : [];
}

export async function hydrateRevisionFromDb(
  revision: CatalogRevision
): Promise<CatalogRevision> {
  if (!revision) return revision;
  if (Array.isArray(revision.tires) && revision.tires.length > 0) {
    return revision;
  }
  const data = await apiRequest<{ success: boolean; revision: CatalogRevision }>(
    `/api/revisions/${encodeURIComponent(revision.id)}`
  );
  return data.revision || revision;
}

export async function rollbackRevisionInDb(
  revisionId: string
): Promise<{ tires: Tire[]; rollbackRevision: CatalogRevision }> {
  return apiRequest<{
    success: boolean;
    tires: Tire[];
    rollbackRevision: CatalogRevision;
  }>(`/api/revisions/${encodeURIComponent(revisionId)}/rollback`, {
    method: 'POST',
  }, 30000);
}

// ==========================================
// VENTAS, STOCK ATOMICO Y TURNOS DE CAJA
// ==========================================

export async function fetchSalesFromDb(): Promise<Sale[]> {
  const data = await apiRequest<{ success: boolean; sales: Sale[] }>('/api/sales');
  return Array.isArray(data.sales) ? data.sales : [];
}

export async function fetchNextReceiptNumberFromDb(): Promise<string> {
  const data = await apiRequest<{ success: boolean; nextReceiptNumber: string }>(
    '/api/sales/next-receipt'
  );
  return data.nextReceiptNumber || `#VTA-${new Date().getFullYear()}-0001`;
}

export async function createSaleInDb(
  sale: Sale
): Promise<{
  sale: Sale;
  tires: Tire[];
  revision: CatalogRevision;
  activeShift: CashRegisterShift | null;
  nextReceiptNumber: string;
}> {
  return apiRequest<{
    success: boolean;
    sale: Sale;
    tires: Tire[];
    revision: CatalogRevision;
    activeShift: CashRegisterShift | null;
    nextReceiptNumber: string;
  }>('/api/sales', {
    method: 'POST',
    body: JSON.stringify({ sale }),
  });
}

export async function cancelSaleInDb(
  saleId: string,
  reason?: string
): Promise<{
  sale: Sale;
  tires: Tire[];
  revision: CatalogRevision;
  activeShift: CashRegisterShift | null;
}> {
  return apiRequest<{
    success: boolean;
    sale: Sale;
    tires: Tire[];
    revision: CatalogRevision;
    activeShift: CashRegisterShift | null;
  }>(`/api/sales/${encodeURIComponent(saleId)}/cancel`, {
    method: 'PATCH',
    body: JSON.stringify({ reason }),
  });
}

export async function updateSaleDeliveryInDb(
  saleId: string,
  delivered: boolean
): Promise<{ sale: Sale }> {
  return apiRequest<{ success: boolean; sale: Sale }>(
    `/api/sales/${encodeURIComponent(saleId)}/delivery`,
    {
      method: 'PATCH',
      body: JSON.stringify({ delivered }),
    }
  );
}

export async function fetchCashShiftsFromDb(): Promise<{
  shifts: CashRegisterShift[];
  activeShift: CashRegisterShift | null;
}> {
  const data = await apiRequest<{
    success: boolean;
    shifts: CashRegisterShift[];
    activeShift: CashRegisterShift | null;
  }>('/api/cash-shifts');
  return {
    shifts: Array.isArray(data.shifts) ? data.shifts : [],
    activeShift: data.activeShift || null,
  };
}

export async function openCashShiftInDb(params: {
  initialCash: number;
  branch?: 'local' | 'santaRosa' | 'america' | 'all';
  notes?: string;
}): Promise<{ shift: CashRegisterShift; shifts: CashRegisterShift[] }> {
  return apiRequest<{
    success: boolean;
    shift: CashRegisterShift;
    shifts: CashRegisterShift[];
  }>('/api/cash-shifts/open', {
    method: 'POST',
    body: JSON.stringify(params),
  });
}

export async function closeCashShiftInDb(params: {
  shiftId: string;
  actualCash: number;
  notes?: string;
}): Promise<{ shift: CashRegisterShift; shifts: CashRegisterShift[] }> {
  return apiRequest<{
    success: boolean;
    shift: CashRegisterShift;
    shifts: CashRegisterShift[];
  }>(`/api/cash-shifts/${encodeURIComponent(params.shiftId)}/close`, {
    method: 'POST',
    body: JSON.stringify({
      actualCash: params.actualCash,
      notes: params.notes,
    }),
  });
}

// ==========================================
// CONFIGURACION COMERCIAL Y MIGRACION CACHE
// ==========================================

export async function fetchCommercialConfigFromDb(): Promise<CommercialConfig | null> {
  const data = await apiRequest<{ success: boolean; config: CommercialConfig | null }>(
    '/api/commercial-config'
  );
  return data.config || null;
}

export async function saveCommercialConfigToDb(config: CommercialConfig): Promise<void> {
  if (!getAuthToken()) return;
  await apiRequest('/api/commercial-config', {
    method: 'PUT',
    body: JSON.stringify({ config }),
  });
}

export async function migrateClientCacheToDbOnce(): Promise<void> {
  try {
    if (safeStorage.getItem(MIGRATION_FLAG_KEY) === 'true') return;
    if (!getAuthToken()) return;

    const parseJson = (key: string) => {
      try {
        const raw = safeStorage.getItem(key);
        return raw ? JSON.parse(raw) : null;
      } catch {
        return null;
      }
    };

    const cachedTires = parseJson('neumaticos_stock_inventory_v1');
    const cachedHistory = parseJson('cotta_catalog_history_cache_v1');
    const pendingRevs = parseJson('cotta_pending_revisions_v1');
    const cachedSales = parseJson('cotta_sales_history');
    const cachedSalesV1 = parseJson('cotta_sales_history_v1');
    const commercialConfig = parseJson('cotta_commercial_config_v1');

    const combinedRevs = [
      ...(Array.isArray(pendingRevs) ? pendingRevs : []),
      ...(Array.isArray(cachedHistory) ? cachedHistory : []),
    ];
    const combinedSales = [
      ...(Array.isArray(cachedSales) ? cachedSales : []),
      ...(Array.isArray(cachedSalesV1) ? cachedSalesV1 : []),
    ];

    if (
      (Array.isArray(cachedTires) && cachedTires.length > 0) ||
      combinedRevs.length > 0 ||
      combinedSales.length > 0 ||
      commercialConfig
    ) {
      await apiRequest('/api/migrate-client-cache', {
        method: 'POST',
        body: JSON.stringify({
          tires: Array.isArray(cachedTires) ? cachedTires : undefined,
          revisions: combinedRevs.length > 0 ? combinedRevs : undefined,
          sales: combinedSales.length > 0 ? combinedSales : undefined,
          commercialConfig: commercialConfig || undefined,
        }),
      });
    }

    safeStorage.setItem(MIGRATION_FLAG_KEY, 'true');
  } catch {
    // Retry next boot if transient
  }
}
