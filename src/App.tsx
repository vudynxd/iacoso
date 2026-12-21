import { useState, useMemo, useEffect, useCallback, useRef, useDeferredValue, lazy, Suspense } from 'react';
import {
  FileText,
  CheckCircle2,
  X,
  Menu,
  RefreshCcw,
  WifiOff,
  PackagePlus,
  Package,
  Loader2,
  ArrowLeft,
  Home,
  ShoppingBag,
  Share2,
} from 'lucide-react';
import { Tire, ColumnKey, ColumnFilterState, SortState, AuthUser, StockBranch, Sale, CatalogRevision } from './types';
import { INITIAL_TIRES } from './data/initialStock';
import { exportCatalogToXlsx, exportStockToXlsx, ImportMode } from './utils/excelParser';
import { contextualTireMatch, contextualTextMatch } from './utils/searchUtils';
import { canonicalizeDimensionString } from './utils/dimensionUtils';
import { parseSearchQueryToFilters, extractActiveFilterItems } from './utils/filterSyncUtils';
import { normalizeTireCuotas, normalizeTiresCuotas } from './utils/formatters';
import { getColumnRawValue } from './utils/tirePricing';
import { hasCompleteBNACuotas } from './utils/bnaCalculator';
import { COMPANY_INFO } from './data/companyInfo';
import { CottaLogo } from './components/CottaLogo';
import { Sidebar, SidebarCategory } from './components/Sidebar';
import { HomeModule } from './components/HomeModule';
import { SmartSearchBar } from './components/SmartSearchBar';
import { SelectionActionBar } from './components/SelectionActionBar';
import { MobileTireList } from './components/MobileTireList';
import { TireTable } from './components/TireTable';
import { TireModal } from './components/TireModal';
import type { StockTargetBranch, StockApplyMode } from './components/StockImportModal';
import { DeleteStockModal } from './components/DeleteStockModal';
import { DeleteExcelModal } from './components/DeleteExcelModal';
import { LoginModal } from './components/LoginModal';
import { LockScreen } from './components/LockScreen';
import { FilterBranchBrandModal } from './components/FilterBranchBrandModal';
import { WelcomeTourModal } from './components/WelcomeTourModal';
import { ErrorBoundary } from './components/ErrorBoundary';
import { TireFullQuoteModal } from './components/TireFullQuoteModal';
import { usePWAInstall } from './hooks/usePWAInstall';

const PaymentMethodsModule = lazy(() =>
  import('./components/PaymentMethodsModule').then((m) => ({ default: m.PaymentMethodsModule }))
);
const ExcelManagerModule = lazy(() =>
  import('./components/ExcelManagerModule').then((m) => ({ default: m.ExcelManagerModule }))
);
const SharingModule = lazy(() =>
  import('./components/SharingModule').then((m) => ({ default: m.SharingModule }))
);
const PresupuestosModule = lazy(() =>
  import('./components/PresupuestosModule').then((m) => ({ default: m.PresupuestosModule }))
);
const MonitorBcraModule = lazy(() =>
  import('./components/MonitorBcraModule').then((m) => ({ default: m.MonitorBcraModule }))
);
const VentasWorkspace = lazy(() =>
  import('./components/ventas/VentasWorkspace').then((m) => ({ default: m.VentasWorkspace }))
);
const ExcelImportModal = lazy(() =>
  import('./components/ExcelImportModal').then((m) => ({ default: m.ExcelImportModal }))
);
const StockImportModal = lazy(() =>
  import('./components/StockImportModal').then((m) => ({ default: m.StockImportModal }))
);
const TauriDesktopModal = lazy(() =>
  import('./components/TauriDesktopModal').then((m) => ({ default: m.TauriDesktopModal }))
);
const VersionHistoryModal = lazy(() =>
  import('./components/VersionHistoryModal').then((m) => ({ default: m.VersionHistoryModal }))
);

const ModuleLoadingFallback = () => (
  <div className="flex flex-col items-center justify-center py-16 gap-3 text-[#18311a]">
    <Loader2 className="w-7 h-7 animate-spin" />
    <span className="text-xs font-bold uppercase tracking-wider text-[#555555]">
      Cargando módulo...
    </span>
  </div>
);
import {
  fetchTiresFromDb,
  createTireInDb,
  updateTireInDb,
  adjustTireStockInDb,
  deleteTireInDb,
  bulkSaveTiresToDb,
  fetchRevisionsFromDb,
  hydrateRevisionFromDb,
  rollbackRevisionInDb,
  fetchSalesFromDb,
  createSaleInDb,
  cancelSaleInDb,
  updateSaleDeliveryInDb,
  fetchCommercialConfigFromDb,
  migrateClientCacheToDbOnce,
  mergeRevisionsLists,
} from './services/databaseApi';
import { safeStorage } from './utils/safeStorage';

const STORAGE_KEY = 'neumaticos_stock_inventory_v1';
const AUTH_STORAGE_KEY = 'cotta_admin_session';

export default function App() {
  // Load initial tires from safeStorage or fall back to base catalog
  const [tires, setTires] = useState<Tire[]>(() => {
    try {
      const saved = safeStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return normalizeTiresCuotas(parsed);
        }
      }
    } catch (e) {
      console.error('Error loading inventory from storage:', e);
    }
    return INITIAL_TIRES;
  });

  // Current authenticated admin user state (defaults to null to lock page with PIN 780047)
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(() => {
    try {
      const saved = safeStorage.getItem(AUTH_STORAGE_KEY);
      const token = safeStorage.getItem('cotta_admin_token');
      if (saved && token) {
        const user = JSON.parse(saved);
        if (user && typeof user === 'object' && user.username) {
          return user;
        }
      }
    } catch {
      console.warn('Session check failed');
    }
    return null;
  });

  // Lateral Category selection: 'home' | 'productos' | 'precios' | 'compartir' | 'ventas' | 'presupuestos' | 'stock' | 'config'
  const [activeCategory, setActiveCategory] = useState<SidebarCategory>('home');
  const [isSidebarExpanded, setIsSidebarExpanded] = useState<boolean>(false);
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState<boolean>(false);
  const pwaInstall = usePWAInstall();
  const [stockStatusFilter, setStockStatusFilter] = useState<'all' | 'in_stock' | 'out_of_stock'>('all');

  // Persistent Dark Mode preference
  const [isDarkMode, setIsDarkMode] = useState<boolean>(() => {
    return safeStorage.getItem('cotta_dark_mode') === 'true';
  });

  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDarkMode);
    safeStorage.setItem('cotta_dark_mode', isDarkMode ? 'true' : 'false');
  }, [isDarkMode]);

  const [fullQuoteTire, setFullQuoteTire] = useState<Tire | null>(null);

  // Unified catalog list (auto + camión together)
  const segmentTires = tires;

  // Keep a ref of currentUser to prevent stale closures in real-time subscription
  const currentUserRef = useRef(currentUser);
  useEffect(() => {
    currentUserRef.current = currentUser;
  }, [currentUser]);

  // Cloud database synchronization states
  const [cloudConnection, setCloudConnection] = useState<'loading' | 'connected' | 'offline'>('loading');
  const [connectionAttempts, setConnectionAttempts] = useState(0);

  // Auto-save feedback state: 'idle' | 'saving' | 'saved' | 'error'
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');

  // History & Revisions states
  const [catalogRevisions, setCatalogRevisions] = useState<CatalogRevision[]>([]);
  const [isHistoryModalOpen, setIsHistoryModalOpen] = useState(false);
  const [isLoadingHistory, setIsLoadingHistory] = useState(true);

  // Ref tracking latest tires for synchronous flush on beforeunload
  const latestTiresRef = useRef(tires);
  useEffect(() => {
    latestTiresRef.current = tires;
  }, [tires]);

  // Sequence counter & pending save/stock coalescing refs so saveStatus can never hang on 'saving'
  const saveSeqRef = useRef(0);
  const pendingSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingActionsRef = useRef<string[]>([]);
  const pendingSavePayloadRef = useRef<{ tires: Tire[] } | null>(null);

  // Coalesced per-(tireId, branch) stock updates for row-level PostgreSQL PATCH efficiency
  const pendingStockUpdatesRef = useRef<
    Map<
      string,
      {
        id: string;
        branch: 'local' | 'santaRosa' | 'america' | 'total';
        value: number;
        actions: string[];
      }
    >
  >(new Map());
  const pendingStockTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const runWithSaveStatus = useCallback(async <T,>(fn: () => Promise<T>): Promise<T> => {
    const seq = ++saveSeqRef.current;
    setSaveStatus('saving');

    const watchdog = setTimeout(() => {
      if (saveSeqRef.current === seq) {
        setSaveStatus((prev) => (prev === 'saving' ? 'error' : prev));
        setTimeout(() => {
          if (saveSeqRef.current === seq) {
            setSaveStatus((prev) => (prev === 'error' ? 'idle' : prev));
          }
        }, 3000);
      }
    }, 15000);

    try {
      const result = await fn();
      if (saveSeqRef.current === seq) {
        setSaveStatus('saved');
        setTimeout(() => {
          if (saveSeqRef.current === seq) {
            setSaveStatus((prev) => (prev === 'saved' ? 'idle' : prev));
          }
        }, 2500);
      }
      return result;
    } catch (e) {
      if (saveSeqRef.current === seq) {
        setSaveStatus('error');
        setTimeout(() => {
          if (saveSeqRef.current === seq) {
            setSaveStatus((prev) => (prev === 'error' ? 'idle' : prev));
          }
        }, 4000);
      }
      throw e;
    } finally {
      clearTimeout(watchdog);
    }
  }, []);

  const executeCloudSaveNow = useCallback(
    async (tiresToSave: Tire[], actionDescription: string, details?: string) => {
      try {
        const { tires: savedTires, revision } = await runWithSaveStatus(() =>
          bulkSaveTiresToDb(tiresToSave, actionDescription, details)
        );
        const normalized = normalizeTiresCuotas(savedTires);
        latestTiresRef.current = normalized;
        setTires(normalized);
        try {
          localStorage.setItem(STORAGE_KEY, JSON.stringify(normalized));
        } catch {}
        setCatalogRevisions((prev) => mergeRevisionsLists([revision], prev));
      } catch (e: any) {
        console.error('Error saving to PostgreSQL (auto-save):', e);
        setImportNotification({
          type: 'error',
          message: `Error al guardar en PostgreSQL: ${e?.message || 'revisa tu conexión'}.`,
        });
      }
    },
    [runWithSaveStatus]
  );

  const flushPendingStockUpdates = useCallback(async () => {
    if (pendingStockTimerRef.current) {
      clearTimeout(pendingStockTimerRef.current);
      pendingStockTimerRef.current = null;
    }
    if (pendingStockUpdatesRef.current.size === 0) return;

    const batch = Array.from(pendingStockUpdatesRef.current.values());
    pendingStockUpdatesRef.current.clear();

    try {
      const results = await runWithSaveStatus(() =>
        Promise.all(
          batch.map((entry) => {
            const uniqueActions = Array.from(new Set(entry.actions.filter(Boolean)));
            const actionDescription =
              uniqueActions.length <= 1
                ? uniqueActions[0]
                : `${uniqueActions[uniqueActions.length - 1]} (${uniqueActions.length} ajustes)`;
            return adjustTireStockInDb({
              id: entry.id,
              branch: entry.branch,
              mode: 'set',
              value: entry.value,
              actionDescription,
            });
          })
        )
      );

      const updatedById = new Map<string, Tire>();
      const createdRevs: CatalogRevision[] = [];
      for (const r of results) {
        if (r?.tire) updatedById.set(r.tire.id, normalizeTireCuotas(r.tire));
        if (r?.revision) createdRevs.push(r.revision);
      }

      if (updatedById.size > 0) {
        setTires((prev) => {
          const next = prev.map((t) => updatedById.get(t.id) || t);
          latestTiresRef.current = next;
          try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
          } catch {}
          return next;
        });
      }
      if (createdRevs.length > 0) {
        setCatalogRevisions((prev) => mergeRevisionsLists(createdRevs, prev));
      }
    } catch (e: any) {
      console.error('Error flushing row-level stock updates:', e);
      setImportNotification({
        type: 'error',
        message: `Error al sincronizar ajuste de stock: ${e?.message || 'intenta nuevamente'}.`,
      });
    }
  }, [runWithSaveStatus]);

  const flushPendingCloudSave = useCallback(async () => {
    await flushPendingStockUpdates();
    if (pendingSaveTimerRef.current) {
      clearTimeout(pendingSaveTimerRef.current);
      pendingSaveTimerRef.current = null;
    }
    const payload = pendingSavePayloadRef.current;
    const actions = [...pendingActionsRef.current];
    pendingSavePayloadRef.current = null;
    pendingActionsRef.current = [];
    if (!payload) return;

    const uniqueActions = Array.from(new Set(actions.filter(Boolean)));
    const mainAction =
      uniqueActions.length === 0
        ? 'Modificación de catálogo / stock'
        : uniqueActions.length === 1
        ? uniqueActions[0]
        : `${uniqueActions[0]} (+${uniqueActions.length - 1} cambios)`;
    const details = uniqueActions.length > 1 ? uniqueActions.join(' | ') : undefined;

    await executeCloudSaveNow(payload.tires, mainAction, details);
  }, [executeCloudSaveNow, flushPendingStockUpdates]);

  const queueRowStockAdjustment = useCallback(
    (
      id: string,
      branch: 'local' | 'santaRosa' | 'america' | 'total',
      nextValue: number,
      actionDescription: string
    ) => {
      const key = `${id}:${branch}`;
      const existing = pendingStockUpdatesRef.current.get(key);
      if (existing) {
        existing.value = nextValue;
        existing.actions.push(actionDescription);
      } else {
        pendingStockUpdatesRef.current.set(key, {
          id,
          branch,
          value: nextValue,
          actions: [actionDescription],
        });
      }

      setSaveStatus('saving');
      if (pendingStockTimerRef.current) {
        clearTimeout(pendingStockTimerRef.current);
      }
      pendingStockTimerRef.current = setTimeout(() => {
        void flushPendingStockUpdates();
      }, 450);
    },
    [flushPendingStockUpdates]
  );

  // Centralized state updater for bulk / structural catalog changes
  const updateTiresAndAutoSave = useCallback(
    (
      updater: Tire[] | ((prev: Tire[]) => Tire[]),
      actionDescription: string = 'Modificación de catálogo / stock',
      immediate: boolean = false
    ) => {
      const currentTires = latestTiresRef.current;
      const rawNextTires = typeof updater === 'function' ? updater(currentTires) : updater;
      const nextTires = normalizeTiresCuotas(rawNextTires);
      latestTiresRef.current = nextTires;
      setTires(nextTires);

      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(nextTires));
      } catch (e) {
        console.error('Error saving local cache:', e);
      }

      setSaveStatus('saving');

      if (immediate) {
        if (pendingSaveTimerRef.current) {
          clearTimeout(pendingSaveTimerRef.current);
          pendingSaveTimerRef.current = null;
        }
        if (pendingStockTimerRef.current) {
          clearTimeout(pendingStockTimerRef.current);
          pendingStockTimerRef.current = null;
        }
        pendingStockUpdatesRef.current.clear();
        const queuedActions = [...pendingActionsRef.current];
        pendingActionsRef.current = [];
        pendingSavePayloadRef.current = null;

        const allActions = Array.from(new Set([...queuedActions, actionDescription].filter(Boolean)));
        const details = allActions.length > 1 ? allActions.slice(0, -1).join(' | ') : undefined;
        void executeCloudSaveNow(nextTires, actionDescription, details);
      } else {
        pendingSavePayloadRef.current = { tires: nextTires };
        pendingActionsRef.current.push(actionDescription);
        if (pendingSaveTimerRef.current) {
          clearTimeout(pendingSaveTimerRef.current);
        }
        pendingSaveTimerRef.current = setTimeout(() => {
          void flushPendingCloudSave();
        }, 550);
      }
    },
    [executeCloudSaveNow, flushPendingCloudSave]
  );

  // Atomic Rollback in PostgreSQL (server preserves pre-rollback state + swaps rows + records rollback revision)
  const handleRollback = async (revision: CatalogRevision) => {
    try {
      await flushPendingCloudSave();
      const { tires: restored, rollbackRevision } = await runWithSaveStatus(() =>
        rollbackRevisionInDb(revision.id)
      );
      const normalized = normalizeTiresCuotas(restored);
      setTires(normalized);
      latestTiresRef.current = normalized;
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(normalized));
      } catch {}

      setCatalogRevisions((prev) => mergeRevisionsLists([rollbackRevision], prev));
      // Refresh revision list in background to also pick up any auto-created pre-rollback snapshot
      void fetchRevisionsFromDb()
        .then((revs) => setCatalogRevisions((prev) => mergeRevisionsLists(revs, prev)))
        .catch(() => {});

      setImportNotification({
        type: 'success',
        message: `¡Rollback exitoso! Catálogo restaurado al punto de ${revision.dateDisplay} (${rollbackRevision.tiresCount} neumáticos).`,
      });
    } catch (e: any) {
      setImportNotification({
        type: 'error',
        message: `Error al restaurar versión: ${e?.message || e}`,
      });
    }
  };

  // Manual save to PostgreSQL trigger
  const handleManualSaveToCloud = async () => {
    try {
      await flushPendingCloudSave();
      const { tires: savedTires, revision } = await runWithSaveStatus(() =>
        bulkSaveTiresToDb(latestTiresRef.current, 'Guardado manual en PostgreSQL')
      );
      const normalized = normalizeTiresCuotas(savedTires);
      setTires(normalized);
      latestTiresRef.current = normalized;
      setCatalogRevisions((prev) => mergeRevisionsLists([revision], prev));
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(normalized));
      } catch {}

      setImportNotification({
        type: 'success',
        message: '¡Catálogo y stock guardados manualmente en PostgreSQL con éxito!',
      });
    } catch (e: any) {
      setImportNotification({
        type: 'error',
        message: `Error al guardar en PostgreSQL: ${e?.message || e}`,
      });
    }
  };

  // Immediate flush on browser close / tab switch so no pending edits or history are lost
  useEffect(() => {
    const handleBeforeUnload = () => {
      try {
        if (latestTiresRef.current && latestTiresRef.current.length > 0) {
          localStorage.setItem(STORAGE_KEY, JSON.stringify(latestTiresRef.current));
        }
        if (pendingStockUpdatesRef.current.size > 0 || pendingSavePayloadRef.current) {
          void flushPendingCloudSave();
        }
      } catch {}
    };
    const handleVisibilityChange = () => {
      if (
        document.visibilityState === 'hidden' &&
        (pendingStockUpdatesRef.current.size > 0 || pendingSavePayloadRef.current)
      ) {
        void flushPendingCloudSave();
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [flushPendingCloudSave]);

  useEffect(() => {
    const handleToast = (e: any) => {
      setImportNotification({ type: e.detail.type || 'success', message: e.detail.message });
    };
    window.addEventListener('notify-toast', handleToast);
    return () => window.removeEventListener('notify-toast', handleToast);
  }, []);

  // Load tires, revision history, sales, and commercial config from PostgreSQL on authenticated boot + 30s background sync
  useEffect(() => {
    if (!currentUser) {
      setCloudConnection('loading');
      return;
    }

    let isMounted = true;

    const loadAllFromPostgres = async (isInitialBoot: boolean) => {
      if (isInitialBoot) {
        setIsLoadingHistory(true);
      }

      try {
        if (isInitialBoot) {
          await migrateClientCacheToDbOnce();
        }

        const [dbTires, dbRevisions, dbSales, dbConfig] = await Promise.all([
          fetchTiresFromDb(),
          fetchRevisionsFromDb(),
          fetchSalesFromDb(),
          isInitialBoot ? fetchCommercialConfigFromDb() : Promise.resolve(null),
        ]);

        if (!isMounted) return;

        // Avoid overwriting optimistic local edits currently queued in-flight
        const hasPendingWrites =
          pendingStockUpdatesRef.current.size > 0 || Boolean(pendingSavePayloadRef.current);

        if (!hasPendingWrites && Array.isArray(dbTires) && dbTires.length > 0) {
          const hadIncompleteBna =
            isInitialBoot &&
            !bnaBackfillDoneRef.current &&
            dbTires.some((t) => !hasCompleteBNACuotas(t));
          const normalized = normalizeTiresCuotas(dbTires);
          setTires(normalized);
          latestTiresRef.current = normalized;
          try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(normalized));
          } catch {}
          if (hadIncompleteBna) {
            bnaBackfillDoneRef.current = true;
            void executeCloudSaveNow(
              normalized,
              'Autocálculo y guardado de cuotas BNA (3, 6, 9, 12, 15, 18 y 20)'
            );
          }
        }

        if (Array.isArray(dbRevisions)) {
          setCatalogRevisions((prev) => mergeRevisionsLists(dbRevisions, prev));
        }

        if (Array.isArray(dbSales)) {
          setSalesHistory(dbSales);
          try {
            localStorage.setItem('cotta_sales_history', JSON.stringify(dbSales));
          } catch {}
        }

        if (isInitialBoot && dbConfig) {
          try {
            localStorage.setItem('cotta_commercial_config_v1', JSON.stringify(dbConfig));
            window.dispatchEvent(new CustomEvent('cotta-config-changed', { detail: dbConfig }));
          } catch {}
        }

        setCloudConnection('connected');
      } catch (err) {
        console.warn('Error syncing with PostgreSQL:', err);
        if (isMounted && isInitialBoot) {
          const hasLocalCache = Array.isArray(latestTiresRef.current) && latestTiresRef.current.length > 0;
          setCloudConnection(hasLocalCache ? 'connected' : 'offline');
        }
      } finally {
        if (isMounted && isInitialBoot) {
          setIsLoadingHistory(false);
        }
      }
    };

    void loadAllFromPostgres(true);

    const pollInterval = setInterval(() => {
      if (document.visibilityState === 'visible') {
        void loadAllFromPostgres(false);
      }
    }, 30000);

    return () => {
      isMounted = false;
      clearInterval(pollInterval);
    };
  }, [currentUser, connectionAttempts]);

  // Global multi-device session check & sync
  useEffect(() => {
    if (!currentUser) return;

    const verifyServerSession = async () => {
      const token = localStorage.getItem('cotta_admin_token');
      const sessionVersion = localStorage.getItem('cotta_session_version') || '0';

      if (!token) {
        setCurrentUser(null);
        return;
      }

      try {
        const res = await fetch(
          `/api/auth/check-session?sessionVersion=${encodeURIComponent(sessionVersion)}`,
          {
            headers: {
              Authorization: `Bearer ${token}`,
            },
          }
        );
        const data = await res.json();
        if (data && data.valid === false) {
          setCurrentUser(null);
          try {
            localStorage.removeItem(AUTH_STORAGE_KEY);
            localStorage.removeItem('cotta_admin_token');
            localStorage.removeItem('cotta_session_version');
          } catch (e) {
            console.error('Error clearing storage:', e);
          }
        }
      } catch {
        // Silently catch transient network errors
      }
    };

    verifyServerSession();
    const interval = setInterval(verifyServerSession, 15000);
    window.addEventListener('focus', verifyServerSession);

    return () => {
      clearInterval(interval);
      window.removeEventListener('focus', verifyServerSession);
    };
  }, [currentUser]);

  // Save to localStorage whenever tires change to prevent data loss on refresh
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(tires));
    } catch (e) {
      console.error('Error saving inventory to localStorage:', e);
    }
  }, [tires]);

  // Selected tires for the mobile flyer template generator
  const [selectedTireIds, setSelectedTireIds] = useState<string[]>(() => []);

  // Excel column filters state
  const [filters, setFilters] = useState<Record<ColumnKey, ColumnFilterState | undefined>>({} as any);

  // Global search query
  const [globalSearch, setGlobalSearch] = useState('');
  const [forcedSearch, setForcedSearch] = useState<string | null>(null);
  const deferredGlobalSearch = useDeferredValue(globalSearch);
  const activeSearchQuery = forcedSearch !== null ? forcedSearch : deferredGlobalSearch;
  const bnaBackfillDoneRef = useRef(false);

  useEffect(() => {
    if (forcedSearch !== null && deferredGlobalSearch === forcedSearch) {
      setForcedSearch(null);
    }
  }, [deferredGlobalSearch, forcedSearch]);

  // Active brand quick filter
  const [activeBrandFilter, setActiveBrandFilter] = useState<string | null>(null);

  // Parse search query into detected column filters (e.g. Medida, Marca, Rodado, Modelo, Categoria)
  const { detectedFilters: searchDerivedFilters } = useMemo(() => {
    return parseSearchQueryToFilters(activeSearchQuery, segmentTires);
  }, [activeSearchQuery, segmentTires]);

  // Merged filters combines manual column header filters with search-derived filters
  const mergedFilters = useMemo(() => {
    const merged: Record<ColumnKey, ColumnFilterState | undefined> = { ...filters };

    // Sync activeBrandFilter if set
    if (activeBrandFilter) {
      merged['marca'] = { selectedValues: [activeBrandFilter] };
    }

    // Merge search-derived filters so table column headers turn ACTIVE
    Object.entries(searchDerivedFilters).forEach(([colKey, filterState]) => {
      if (!filters[colKey as ColumnKey]) {
        merged[colKey as ColumnKey] = filterState;
      }
    });

    return merged;
  }, [filters, activeBrandFilter, searchDerivedFilters]);

  // Active filter items for SmartSearchBar reflection
  const activeTableFilterItems = useMemo(() => {
    return extractActiveFilterItems(mergedFilters, segmentTires);
  }, [mergedFilters, segmentTires]);

  // Sorting state
  const [sortState, setSortState] = useState<SortState>({
    key: null,
    direction: 'asc',
  });

  // Modals & Menu state
  const [isPaymentViewMode, setIsPaymentViewMode] = useState<boolean>(() => {
    return safeStorage.getItem('cotta_payment_view_mode') === 'true';
  });

  useEffect(() => {
    safeStorage.setItem('cotta_payment_view_mode', String(isPaymentViewMode));
  }, [isPaymentViewMode]);

  const [showMayoristaPrices, setShowMayoristaPrices] = useState<boolean>(() => {
    return safeStorage.getItem('cotta_show_mayorista') === 'true';
  });

  useEffect(() => {
    safeStorage.setItem('cotta_show_mayorista', String(showMayoristaPrices));
  }, [showMayoristaPrices]);

  const [tableDensity, setTableDensity] = useState<'compact' | 'expanded'>(() => {
    return (safeStorage.getItem('cotta_table_density') as 'compact' | 'expanded') || 'compact';
  });

  useEffect(() => {
    safeStorage.setItem('cotta_table_density', tableDensity);
  }, [tableDensity]);

  const [isVentaModalOpen, setIsVentaModalOpen] = useState(false);
  const [saleSessionKey, setSaleSessionKey] = useState<number>(0);
  const [focusedSaleRequest, setFocusedSaleRequest] = useState<{
    sale: Sale;
    nonce: number;
  } | null>(null);
  const [pendingPickupsRequest, setPendingPickupsRequest] = useState<number | null>(null);

  const handleStartSaleFromStock = useCallback(() => {
    setFocusedSaleRequest(null);
    setPendingPickupsRequest(null);
    setSaleSessionKey((prev) => prev + 1);
    setIsVentaModalOpen(false);
    setActiveCategory('ventas');
  }, []);

  const handleOpenSaleInVentas = useCallback((sale: Sale) => {
    setPendingPickupsRequest(null);
    setFocusedSaleRequest({ sale, nonce: Date.now() });
    setIsVentaModalOpen(false);
    setActiveCategory('ventas');
  }, []);

  const handleConsumeFocusedSale = useCallback(() => {
    setFocusedSaleRequest(null);
  }, []);

  const handleOpenPendingPickups = useCallback(() => {
    setFocusedSaleRequest(null);
    setPendingPickupsRequest(Date.now());
    setIsVentaModalOpen(false);
    setActiveCategory('ventas');
  }, []);

  const handleConsumePendingPickupsRequest = useCallback(() => {
    setPendingPickupsRequest(null);
  }, []);

  const [salesHistory, setSalesHistory] = useState<Sale[]>(() => {
    try {
      const saved = safeStorage.getItem('cotta_sales_history');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const handleConfirmSale = async (newSale: Sale): Promise<Sale> => {
    try {
      await flushPendingCloudSave();
      const { sale, tires: updatedTires, revision } = await runWithSaveStatus(() =>
        createSaleInDb(newSale)
      );
      const normalized = normalizeTiresCuotas(updatedTires);
      setTires(normalized);
      latestTiresRef.current = normalized;
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(normalized));
      } catch {}

      setCatalogRevisions((prev) => mergeRevisionsLists([revision], prev));
      const updatedSales = [sale, ...salesHistory.filter((s) => s.id !== sale.id)];
      setSalesHistory(updatedSales);
      try {
        localStorage.setItem('cotta_sales_history', JSON.stringify(updatedSales));
      } catch {}

      setImportNotification({
        type: 'success',
        message: `¡Venta ${sale.receiptNumber} registrada con éxito! Se descontaron ${sale.totalUnits} neumáticos del stock en PostgreSQL.`,
      });
      return sale;
    } catch (e: any) {
      console.error('Error registering sale:', e);
      setImportNotification({
        type: 'error',
        message: `Error al registrar venta: ${e?.message || 'verifica tu conexión'}`,
      });
      throw e;
    }
  };

  const handleCancelSale = async (saleId: string, reason?: string): Promise<void> => {
    const sale = salesHistory.find((s) => s.id === saleId);
    if (!sale || sale.status === 'anulada') return;

    try {
      await flushPendingCloudSave();
      const { sale: cancelledSale, tires: updatedTires, revision } = await runWithSaveStatus(() =>
        cancelSaleInDb(saleId, reason)
      );
      const normalized = normalizeTiresCuotas(updatedTires);
      setTires(normalized);
      latestTiresRef.current = normalized;
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(normalized));
      } catch {}

      setCatalogRevisions((prev) => mergeRevisionsLists([revision], prev));
      const updatedSales = salesHistory.map((s) =>
        s.id === saleId ? cancelledSale : s
      );
      setSalesHistory(updatedSales);
      try {
        localStorage.setItem('cotta_sales_history', JSON.stringify(updatedSales));
      } catch {}

      setImportNotification({
        type: 'info',
        message: `Venta ${sale.receiptNumber} anulada. Se reintegraron ${sale.totalUnits} neumáticos al stock.`,
      });
    } catch (e: any) {
      console.error('Error cancelling sale:', e);
      setImportNotification({
        type: 'error',
        message: `Error al anular venta: ${e?.message || 'verifica tu conexión'}`,
      });
      throw e;
    }
  };

  const handleToggleSaleDelivery = async (
    saleId: string,
    delivered: boolean
  ): Promise<Sale> => {
    const sale = salesHistory.find((s) => s.id === saleId);
    if (!sale || sale.status === 'anulada') {
      throw new Error('No se puede actualizar una venta anulada.');
    }

    try {
      const { sale: updatedSale } = await runWithSaveStatus(() =>
        updateSaleDeliveryInDb(saleId, delivered)
      );
      const updatedSales = salesHistory.map((s) =>
        s.id === saleId ? updatedSale : s
      );
      setSalesHistory(updatedSales);
      try {
        localStorage.setItem('cotta_sales_history', JSON.stringify(updatedSales));
      } catch {}

      setImportNotification({
        type: 'success',
        message: delivered
          ? `Venta ${updatedSale.receiptNumber} marcada como ENTREGADA.`
          : `Venta ${updatedSale.receiptNumber} marcada como pendiente de retiro.`,
      });
      return updatedSale;
    } catch (e: any) {
      console.error('Error updating sale delivery:', e);
      setImportNotification({
        type: 'error',
        message: `Error al actualizar entrega: ${e?.message || 'verifica tu conexión'}`,
      });
      throw e;
    }
  };
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isTireModalOpen, setIsTireModalOpen] = useState(false);
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [isStockImportModalOpen, setIsStockImportModalOpen] = useState(false);
  const [targetStockImportBranch, setTargetStockImportBranch] = useState<StockTargetBranch>('all');
  const [isDeleteStockModalOpen, setIsDeleteStockModalOpen] = useState(false);
  const [targetDeleteStockBranch, setTargetDeleteStockBranch] = useState<'all' | 'stockLocal' | 'stockSantaRosa' | 'stockAmerica'>('all');
  const [isDeleteExcelModalOpen, setIsDeleteExcelModalOpen] = useState(false);
  const [targetDeleteExcelBranch, setTargetDeleteExcelBranch] = useState<'all' | 'stockLocal' | 'stockSantaRosa' | 'stockAmerica'>('all');
  const [isWelcomeTourOpen, setIsWelcomeTourOpen] = useState(() => {
    try {
      return !localStorage.getItem('cotta_tour_seen');
    } catch {
      return true;
    }
  });

  const handleCloseWelcomeTour = () => {
    setIsWelcomeTourOpen(false);
    try {
      localStorage.setItem('cotta_tour_seen', 'true');
    } catch (e) {
      console.error('Error saving tour status:', e);
    }
  };
  const [isLoginModalOpen, setIsLoginModalOpen] = useState(false);
  const [isTauriModalOpen, setIsTauriModalOpen] = useState(false);
  const [isToolsMenuOpen, setIsToolsMenuOpen] = useState(false);
  const [editingTire, setEditingTire] = useState<Tire | null>(null);

  // Cloud synchronization state and save handler
  const [isSavingToCloud, setIsSavingToCloud] = useState(false);

  const handleSaveToCloud = async () => {
    setIsSavingToCloud(true);
    try {
      await handleManualSaveToCloud();
    } finally {
      setIsSavingToCloud(false);
    }
  };

  // Operator dropdown & Branch/Brand unified filter modal states
  const [isOperatorMenuOpen, setIsOperatorMenuOpen] = useState(false);
  const [isFilterModalOpen, setIsFilterModalOpen] = useState(false);
  const operatorMenuRef = useRef<HTMLDivElement>(null);

  // Search suggestions open/close state and container ref
  const [isSizeSuggestionsOpen, setIsSizeSuggestionsOpen] = useState(false);
  const searchContainerRef = useRef<HTMLDivElement>(null);

  // Close menus and dropdowns on click outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (operatorMenuRef.current && !operatorMenuRef.current.contains(event.target as Node)) {
        setIsOperatorMenuOpen(false);
      }
      if (searchContainerRef.current && !searchContainerRef.current.contains(event.target as Node)) {
        setIsSizeSuggestionsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, []);

  // Branch & Origin fast filters
  const [activeBranchFilter, setActiveBranchFilter] = useState<StockBranch>('all');
  const [activeSheetFilter, setActiveSheetFilter] = useState<string | null>(null);

  const [importNotification, setImportNotification] = useState<{
    message: string;
    type: 'success' | 'info' | 'error';
  } | null>(null);

  // Auto-dismiss floating notification after 4.5 seconds
  useEffect(() => {
    if (importNotification) {
      const timer = setTimeout(() => {
        setImportNotification(null);
      }, 4500);
      return () => clearTimeout(timer);
    }
  }, [importNotification]);

  const handleLoginSuccess = (user: AuthUser, token: string, sessionVersion?: number | string) => {
    setCurrentUser(user);
    try {
      localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(user));
      localStorage.setItem('cotta_admin_token', token);
      if (sessionVersion !== undefined && sessionVersion !== null) {
        localStorage.setItem('cotta_session_version', String(sessionVersion));
      }
    } catch (e) {
      console.error('Error saving session:', e);
    }
    setImportNotification({
      message: `¡Sistema Desbloqueado! Bienvenido Administrador (${user.username}).`,
      type: 'success',
    });
  };

  const handleLogout = async () => {
    try {
      const token = localStorage.getItem('cotta_admin_token');
      if (token) {
        await fetch('/api/auth/logout-all', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
        });
      }
    } catch (e) {
      console.error('Error triggering global logout on server:', e);
    }

    setCurrentUser(null);
    try {
      localStorage.removeItem(AUTH_STORAGE_KEY);
      localStorage.removeItem('cotta_admin_token');
      localStorage.removeItem('cotta_session_version');
    } catch (e) {
      console.error('Error clearing session:', e);
    }
    setImportNotification({
      message: 'Se han cerrado todas las sesiones en todos los dispositivos. Sistema bloqueado.',
      type: 'info',
    });
  };

  const existingBrands = useMemo(() => {
    const set = new Set<string>();
    segmentTires.forEach((t) => set.add(t.marca));
    return Array.from(set);
  }, [segmentTires]);

  const handleApplyFilter = (column: ColumnKey, filter: ColumnFilterState | undefined) => {
    setFilters((prev) => ({
      ...prev,
      [column]: filter,
    }));
    // If user unfilters a column that was active from search, also clear globalSearch
    if (!filter || !filter.selectedValues || filter.selectedValues.length === 0) {
      if (searchDerivedFilters[column]) {
        setGlobalSearch('');
      }
      if (column === 'marca' && activeBrandFilter) {
        setActiveBrandFilter(null);
      }
    }
  };

  const handleApplySort = (column: ColumnKey, direction: 'asc' | 'desc') => {
    setSortState({ key: column, direction });
  };

  const handleClearSort = () => {
    setSortState({ key: null, direction: 'asc' });
  };

  const handleClearAllFilters = () => {
    setFilters({} as any);
    setActiveBrandFilter(null);
    setActiveBranchFilter('all');
    setActiveSheetFilter(null);
    setStockStatusFilter('all');
    setGlobalSearch('');
  };

  const hasActiveFilters = useMemo(() => {
    const hasColFilters = Object.values(mergedFilters).some(
      (f: ColumnFilterState | undefined) => Boolean(f?.selectedValues && f.selectedValues.length > 0)
    );
    return (
      hasColFilters ||
      Boolean(activeBrandFilter) ||
      Boolean(globalSearch.trim()) ||
      activeBranchFilter !== 'all' ||
      stockStatusFilter !== 'all'
    );
  }, [mergedFilters, activeBrandFilter, globalSearch, activeBranchFilter, stockStatusFilter]);

  const handleFilterBrand = (brand: string | null) => {
    setActiveBrandFilter(brand);
  };


  const applyLocalStockUpdate = useCallback(
    (
      id: string,
      branch: 'local' | 'santaRosa' | 'america' | 'total',
      computeValue: (t: Tire) => number,
      actionDescription: string
    ) => {
      let resolvedNextValue: number | null = null;
      const nextTires = latestTiresRef.current.map((t) => {
        if (t.id !== id) return t;
        const val = Math.max(0, computeValue(t));
        resolvedNextValue = val;
        if (branch === 'local') {
          return { ...t, stockLocal: val, stock: val + (t.stockSantaRosa || 0) + (t.stockAmerica || 0) };
        }
        if (branch === 'santaRosa') {
          return { ...t, stockSantaRosa: val, stock: (t.stockLocal || 0) + val + (t.stockAmerica || 0) };
        }
        if (branch === 'america') {
          return { ...t, stockAmerica: val, stock: (t.stockLocal || 0) + (t.stockSantaRosa || 0) + val };
        }
        return { ...t, stock: val };
      });

      if (resolvedNextValue === null) return;
      latestTiresRef.current = nextTires;
      setTires(nextTires);
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(nextTires));
      } catch {}
      queueRowStockAdjustment(id, branch, resolvedNextValue, actionDescription);
    },
    [queueRowStockAdjustment]
  );

  const handleUpdateStock = (id: string, delta: number) => {
    const tire = latestTiresRef.current.find((t) => t.id === id);
    const name = tire ? `${tire.marca} ${tire.modelo} (${tire.dimensiones})` : 'Neumático';
    const desc = delta > 0 ? `Stock +${delta}: ${name}` : `Stock -${Math.abs(delta)}: ${name}`;
    applyLocalStockUpdate(id, 'total', (t) => (t.stock || 0) + delta, desc);
  };

  const handleSetDirectStock = (id: string, newStock: number) => {
    const tire = latestTiresRef.current.find((t) => t.id === id);
    const name = tire ? `${tire.marca} ${tire.modelo}` : 'Neumático';
    const val = Math.max(0, newStock);
    applyLocalStockUpdate(id, 'total', () => val, `Stock directo (${val} un): ${name}`);
  };

  const handleUpdateBranchStock = (id: string, branch: 'local' | 'santaRosa' | 'america' | 'total', delta: number) => {
    const tire = latestTiresRef.current.find((t) => t.id === id);
    const name = tire ? `${tire.marca} ${tire.modelo}` : 'Neumático';
    const bName = branch === 'local' ? 'Local' : branch === 'santaRosa' ? 'Santa Rosa' : branch === 'america' ? 'América' : 'Total';
    const desc = `Stock ${bName} (${delta > 0 ? `+${delta}` : delta} un): ${name}`;

    applyLocalStockUpdate(
      id,
      branch,
      (t) => {
        if (branch === 'local') return (t.stockLocal || 0) + delta;
        if (branch === 'santaRosa') return (t.stockSantaRosa || 0) + delta;
        if (branch === 'america') return (t.stockAmerica || 0) + delta;
        return (t.stock || 0) + delta;
      },
      desc
    );
  };

  const handleSetDirectBranchStock = (id: string, branch: 'local' | 'santaRosa' | 'america' | 'total', newStock: number) => {
    const tire = latestTiresRef.current.find((t) => t.id === id);
    const name = tire ? `${tire.marca} ${tire.modelo}` : 'Neumático';
    const bName = branch === 'local' ? 'Local' : branch === 'santaRosa' ? 'Santa Rosa' : branch === 'america' ? 'América' : 'Total';
    const val = Math.max(0, newStock);
    applyLocalStockUpdate(id, branch, () => val, `Stock ${bName} fijado en ${val} un: ${name}`);
  };

  const handleOpenAddTireModal = () => {
    setEditingTire(null);
    setIsTireModalOpen(true);
  };

  const handleSaveTire = async (tireData: Partial<Tire>) => {
    if (editingTire) {
      const targetId = editingTire.id;
      const mergedOptimistic = normalizeTireCuotas({ ...editingTire, ...tireData } as Tire);
      const nextTires = latestTiresRef.current.map((t) => (t.id === targetId ? mergedOptimistic : t));
      latestTiresRef.current = nextTires;
      setTires(nextTires);
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(nextTires));
      } catch {}
      setEditingTire(null);

      try {
        await flushPendingCloudSave();
        const { tire: savedTire, revision } = await runWithSaveStatus(() =>
          updateTireInDb(targetId, mergedOptimistic)
        );
        const normalized = normalizeTireCuotas(savedTire);
        setTires((prev) => {
          const synced = prev.map((t) => (t.id === targetId ? normalized : t));
          latestTiresRef.current = synced;
          try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(synced));
          } catch {}
          return synced;
        });
        setCatalogRevisions((prev) => mergeRevisionsLists([revision], prev));
        setImportNotification({
          type: 'success',
          message: `Cambios guardados en PostgreSQL: ${normalized.marca} ${normalized.modelo} (${normalized.dimensiones}).`,
        });
      } catch (e: any) {
        setImportNotification({
          type: 'error',
          message: `Error al actualizar neumático: ${e?.message || e}`,
        });
      }
    } else {
      const rawNewTire: Tire = {
        id: `tire-${Date.now()}`,
        marca: tireData.marca || 'Genérica',
        modelo: tireData.modelo || '',
        dimensiones: tireData.dimensiones || '',
        rodado: tireData.rodado || 'R16',
        categoria: tireData.categoria || 'Auto',
        segmento: tireData.segmento || (tireData.categoria === 'Camión' ? 'camion' : 'calle'),
        indice: tireData.indice || '',
        precioContado: tireData.precioContado || 0,
        precioCuota4: tireData.precioCuota4 || 0,
        precioCuota20: tireData.precioCuota20 || 0,
        ...(tireData.precioMayorista ? { precioMayorista: tireData.precioMayorista } : {}),
        ...(tireData.precioReferenciaIva ? { precioReferenciaIva: tireData.precioReferenciaIva } : {}),
        ...(tireData.precioMenonita ? { precioMenonita: tireData.precioMenonita } : {}),
        ...(tireData.precioMenonita2 ? { precioMenonita2: tireData.precioMenonita2 } : {}),
        ...(tireData.precioCuotaBNA3 ? { precioCuotaBNA3: tireData.precioCuotaBNA3 } : {}),
        ...(tireData.precioCuotaBNA6 ? { precioCuotaBNA6: tireData.precioCuotaBNA6 } : {}),
        ...(tireData.precioCuotaBNA12 ? { precioCuotaBNA12: tireData.precioCuotaBNA12 } : {}),
        ...(tireData.precioCheque30 ? { precioCheque30: tireData.precioCheque30 } : {}),
        ...(tireData.precioCheque60 ? { precioCheque60: tireData.precioCheque60 } : {}),
        ...(tireData.precioCheque90 ? { precioCheque90: tireData.precioCheque90 } : {}),
        ...(tireData.precioCheque120 ? { precioCheque120: tireData.precioCheque120 } : {}),
        ...(tireData.extendedPrices ? { extendedPrices: tireData.extendedPrices } : {}),
        stock: tireData.stock || 0,
        stockLocal: tireData.stockLocal || 0,
        stockSantaRosa: tireData.stockSantaRosa || 0,
        stockAmerica: tireData.stockAmerica || 0,
        codigo: tireData.codigo || `COD-${Math.floor(1000 + Math.random() * 9000)}`,
        descripcion: tireData.descripcion || '',
        ...(tireData.origen ? { origen: tireData.origen } : {}),
      };
      const newTire = normalizeTireCuotas(rawNewTire);
      const nextTires = [newTire, ...latestTiresRef.current];
      latestTiresRef.current = nextTires;
      setTires(nextTires);
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(nextTires));
      } catch {}

      try {
        await flushPendingCloudSave();
        const { tire: createdTire, revision } = await runWithSaveStatus(() =>
          createTireInDb(newTire)
        );
        const normalized = normalizeTireCuotas(createdTire);
        setTires((prev) => {
          const synced = prev.map((t) => (t.id === newTire.id ? normalized : t));
          latestTiresRef.current = synced;
          try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(synced));
          } catch {}
          return synced;
        });
        setCatalogRevisions((prev) => mergeRevisionsLists([revision], prev));
        setImportNotification({
          type: 'success',
          message: `¡Neumático agregado! ${normalized.marca} ${normalized.modelo} (${normalized.dimensiones}) guardado en PostgreSQL.`,
        });
      } catch (e: any) {
        setImportNotification({
          type: 'error',
          message: `Error al guardar el nuevo neumático: ${e?.message || e}`,
        });
      }
    }
  };

  const handleDeleteTire = async (id: string, skipConfirm = false) => {
    if (!skipConfirm && !window.confirm('¿Seguro que deseas eliminar este neumático del stock?')) return;

    const nextTires = latestTiresRef.current.filter((t) => t.id !== id);
    latestTiresRef.current = nextTires;
    setTires(nextTires);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(nextTires));
    } catch {}
    setSelectedTireIds((prev) => prev.filter((item) => item !== id));

    try {
      await flushPendingCloudSave();
      const { revision } = await runWithSaveStatus(() => deleteTireInDb(id));
      setCatalogRevisions((prev) => mergeRevisionsLists([revision], prev));
    } catch (e: any) {
      setImportNotification({
        type: 'error',
        message: `Error al eliminar neumático: ${e?.message || e}`,
      });
    }
  };

  const handleResetToDefaultStock = () => {
    if (
      window.confirm(
        '¿Restablecer el inventario base original con los 30 neumáticos?'
      )
    ) {
      updateTiresAndAutoSave(INITIAL_TIRES, 'Reinicio al catálogo base inicial', true);
      handleClearAllFilters();
    }
  };

  const handleToggleSelectTire = (id: string) => {
    setSelectedTireIds((prev) =>
      prev.includes(id) ? prev.filter((i) => i !== id) : [...prev, id]
    );
  };

  const handleSelectAllVisible = (ids: string[]) => {
    setSelectedTireIds((prev) => Array.from(new Set([...prev, ...ids])));
  };

  const handleDeselectAll = () => {
    setSelectedTireIds([]);
  };

  const handleReturnToCatalogClean = () => {
    handleDeselectAll();
    handleClearAllFilters();
    setActiveCategory('productos');
  };

  const handleReturnToStockPreservingState = () => {
    setActiveCategory('productos');
  };

  const handleImportComplete = (
    newTires: Tire[],
    summary: {
      mode: ImportMode;
      addedCount: number;
      updatedCount: number;
      summedUnits: number;
      fileName: string;
      unmatchedTires?: Tire[];
    }
  ) => {
    const modeLabel =
      summary.mode === 'replace'
        ? 'Reemplazo de precios'
        : summary.mode === 'sum_stock'
        ? 'Suma de stock'
        : 'Fusión / Actualización';
    updateTiresAndAutoSave(
      newTires,
      `Importación Excel (${summary.fileName}): ${modeLabel} (${summary.updatedCount} act., ${summary.addedCount} nuevos)`,
      true
    );

    let detail = '';
    if (summary.mode === 'replace') {
      detail = `Se reemplazaron ${summary.updatedCount} neumáticos con sus nuevos precios y se conservaron intactos los restantes (+${summary.addedCount} nuevos).`;
    } else if (summary.mode === 'sum_stock') {
      detail = `Se actualizaron ${summary.updatedCount} neumáticos (+${summary.summedUnits} unidades).`;
    } else {
      detail = `Se actualizaron ${summary.updatedCount} neumáticos y se agregaron ${summary.addedCount} nuevos.`;
    }

    setImportNotification({
      type: 'success',
      message: `¡Importación completada! ${detail} Se descargó el catálogo actualizado a tu equipo y se guardó en la nube.`,
    });
  };

  const handleStockImportComplete = async (
    updatedTires: Tire[],
    summary: {
      targetBranch: StockTargetBranch;
      applyMode: StockApplyMode;
      updatedCount: number;
      addedCount: number;
      totalUnits: number;
      fileName: string;
    }
  ) => {
    const branchName =
      summary.targetBranch === 'all'
        ? 'Stock Completo (todas las sucursales)'
        : summary.targetBranch === 'local'
        ? 'Santa Rosa Local'
        : summary.targetBranch === 'santaRosa'
        ? 'Santa Rosa'
        : 'América';

    const modeText = summary.applyMode === 'sum' ? 'sumaron' : 'actualizaron';

    updateTiresAndAutoSave(
      updatedTires,
      `Carga de Stock (${summary.fileName} - ${branchName}): ${summary.totalUnits} un. (${summary.updatedCount} act., ${summary.addedCount} nuevos)`,
      true
    );

    setImportNotification({
      type: 'success',
      message: `¡Stock Cargado con Éxito! Se ${modeText} ${summary.totalUnits} unidades en ${branchName} (${summary.updatedCount} actualizados, ${summary.addedCount} nuevos). Se descargó el archivo Excel actualizado.`,
    });
  };

  const handleExportStock = () => {
    try {
      exportStockToXlsx(filteredAndSortedTires, undefined, activeBranchFilter);
      const branchName =
        activeBranchFilter === 'all'
          ? 'Completo'
          : activeBranchFilter === 'local'
          ? 'Local'
          : activeBranchFilter === 'santaRosa'
          ? 'Santa Rosa'
          : 'América';
      setImportNotification({
        type: 'success',
        message: `Se descargó el archivo Excel de stock (${branchName}). Solo se incluyeron neumáticos con existencias (> 0).`,
      });
    } catch (e) {
      console.error('Error exporting stock:', e);
      setImportNotification({
        type: 'error',
        message: 'Ocurrió un error al exportar el archivo Excel de stock.',
      });
    }
  };

  const handleExportExcel = () => {
    try {
      exportCatalogToXlsx(filteredAndSortedTires);
      setImportNotification({
        type: 'success',
        message: `Se descargó exitosamente el archivo Excel con ${filteredAndSortedTires.length} neumáticos.`,
      });
    } catch (e) {
      console.error('Error exporting Excel:', e);
      setImportNotification({
        type: 'error',
        message: 'Ocurrió un error al generar el archivo Excel.',
      });
    }
  };

  const handleDeleteStock = (branch: 'all' | 'stockLocal' | 'stockSantaRosa' | 'stockAmerica') => {
    const updatedTires = tires.map(t => {
      const copy = { ...t };
      if (branch === 'all') {
        copy.stockLocal = 0;
        copy.stockSantaRosa = 0;
        copy.stockAmerica = 0;
        copy.stock = 0;
      } else {
        copy[branch] = 0;
        copy.stock = (copy.stockLocal || 0) + (copy.stockSantaRosa || 0) + (copy.stockAmerica || 0);
      }
      return copy;
    });
    const branchName =
      branch === 'all'
        ? 'todas las sucursales'
        : branch === 'stockLocal'
        ? 'Casa Central (Local)'
        : branch === 'stockSantaRosa'
        ? 'Sucursal Santa Rosa'
        : 'Sucursal América';
    updateTiresAndAutoSave(updatedTires, `Reinicio de stock a 0 (${branchName})`, true);
    setImportNotification({ type: 'success', message: `Stock de ${branchName} reiniciado a 0 correctamente.` });
  };

  const handleDeleteExcel = (branch: 'all' | 'stockLocal' | 'stockSantaRosa' | 'stockAmerica') => {
    let updatedTires: Tire[] = [];
    if (branch === 'all') {
      updatedTires = [];
    } else if (branch === 'stockLocal') {
      updatedTires = tires.filter(t => !(t.stockLocal && t.stockLocal > 0));
    } else if (branch === 'stockSantaRosa') {
      updatedTires = tires.filter(t => !(t.stockSantaRosa && t.stockSantaRosa > 0));
    } else if (branch === 'stockAmerica') {
      updatedTires = tires.filter(t => !(t.stockAmerica && t.stockAmerica > 0));
    }
    const branchName =
      branch === 'all'
        ? 'Catálogo completo vaciado'
        : `Neumáticos de ${branch === 'stockLocal' ? 'Casa Central' : branch === 'stockSantaRosa' ? 'Santa Rosa' : 'América'} eliminados`;
    updateTiresAndAutoSave(updatedTires, `Eliminación masiva: ${branchName}`, true);
    
    // Clean up selections
    const validIds = new Set(updatedTires.map(t => t.id));
    setSelectedTireIds(prev => prev.filter(id => validIds.has(id)));
    
    setImportNotification({ type: 'success', message: `${branchName} correctamente.` });
  };

  const filteredAndSortedTires = useMemo(() => {
    const selectedSet = new Set(selectedTireIds);
    const segmentSelectedList = segmentTires.filter((t) => selectedSet.has(t.id));
    let unselectedTires = segmentTires.filter((t) => !selectedSet.has(t.id));

    if (activeBranchFilter !== 'all') {
      unselectedTires = unselectedTires.filter((t) => {
        if (activeBranchFilter === 'local') return (t.stockLocal || 0) > 0;
        if (activeBranchFilter === 'santaRosa') return (t.stockSantaRosa || 0) > 0;
        if (activeBranchFilter === 'america') return (t.stockAmerica || 0) > 0;
        return true;
      });
    }

    if (stockStatusFilter === 'in_stock') {
      unselectedTires = unselectedTires.filter((t) => {
        const total = t.stock ?? ((t.stockLocal || 0) + (t.stockSantaRosa || 0) + (t.stockAmerica || 0));
        return total > 0;
      });
    } else if (stockStatusFilter === 'out_of_stock') {
      unselectedTires = unselectedTires.filter((t) => {
        const total = t.stock ?? ((t.stockLocal || 0) + (t.stockSantaRosa || 0) + (t.stockAmerica || 0));
        return total <= 0;
      });
    }

    if (activeSheetFilter) {
      unselectedTires = unselectedTires.filter((t) => t.origen === activeSheetFilter);
    }

    if (activeBrandFilter) {
      unselectedTires = unselectedTires.filter(
        (t) => t.marca.toLowerCase() === activeBrandFilter.toLowerCase()
      );
    }

    (Object.keys(mergedFilters) as ColumnKey[]).forEach((col) => {
      const colFilter = mergedFilters[col];
      if (colFilter && colFilter.selectedValues && colFilter.selectedValues.length > 0) {
        const allowed = new Set(colFilter.selectedValues);
        unselectedTires = unselectedTires.filter((t) => {
          const val = getColumnRawValue(t, col);
          if (col === 'dimensiones') {
            const canon = canonicalizeDimensionString(t.dimensiones);
            return allowed.has(val) || allowed.has(canon);
          }
          return allowed.has(val);
        });
      }
    });

    // If search has terms that were not captured as exact column filters, apply contextual text match
    if (activeSearchQuery.trim() && Object.keys(searchDerivedFilters).length === 0) {
      unselectedTires = unselectedTires.filter((t) => contextualTireMatch(t, activeSearchQuery.trim()));
    }

    if (sortState.key) {
      const key = sortState.key;
      const dir = sortState.direction === 'asc' ? 1 : -1;
      unselectedTires.sort((a, b) => {
        if (
          key.startsWith('precio') ||
          key.startsWith('stock') ||
          key.startsWith('bna') ||
          key.startsWith('cheque')
        ) {
          const numA = Number(getColumnRawValue(a, key)) || 0;
          const numB = Number(getColumnRawValue(b, key)) || 0;
          return (numA - numB) * dir;
        }
        const valA = a[key as keyof Tire];
        const valB = b[key as keyof Tire];

        if (typeof valA === 'number' && typeof valB === 'number') {
          return (valA - valB) * dir;
        }

        const strA = String(valA || '');
        const strB = String(valB || '');
        return strA.localeCompare(strB, 'es', { numeric: true }) * dir;
      });
    } else {
      // Default order: highest total stock to lowest
      unselectedTires.sort((a, b) => {
        const stockA = a.stock !== undefined ? a.stock : ((a.stockLocal || 0) + (a.stockSantaRosa || 0) + (a.stockAmerica || 0));
        const stockB = b.stock !== undefined ? b.stock : ((b.stockLocal || 0) + (b.stockSantaRosa || 0) + (b.stockAmerica || 0));
        return stockB - stockA;
      });
    }

    return [...segmentSelectedList, ...unselectedTires];
  }, [segmentTires, activeBrandFilter, activeSearchQuery, mergedFilters, searchDerivedFilters, sortState, activeBranchFilter, activeSheetFilter, stockStatusFilter, selectedTireIds]);

  const selectedTiresList = useMemo(() => {
    const idSet = new Set(selectedTireIds);
    return tires.filter((t) => idSet.has(t.id));
  }, [tires, selectedTireIds]);

  const sizeSuggestions = useMemo(() => {
    if (!activeSearchQuery.trim()) return [];
    const q = activeSearchQuery.trim();
    const unique = new Set<string>();
    segmentTires.forEach(t => {
      // Use contextual text match specifically on dimensions for better dimension-related suggestions
      if (t.dimensiones && contextualTextMatch(t.dimensiones, q)) {
        unique.add(t.dimensiones);
      }
    });
    return Array.from(unique).slice(0, 8);
  }, [segmentTires, activeSearchQuery]);

  if (!currentUser) {
    return (
      <ErrorBoundary fallbackMessage="Error al cargar la pantalla de acceso">
        <LockScreen onLoginSuccess={handleLoginSuccess} />
      </ErrorBoundary>
    );
  }

  if (cloudConnection === 'loading' && (!tires || tires.length === 0)) {
    return (
      <div className="fixed inset-0 z-[9999] bg-slate-100 flex flex-col items-center justify-center text-slate-900 px-6 text-center select-none">
        <div className="bg-white border border-slate-200 rounded-2xl shadow-lg px-8 py-10 max-w-sm w-full flex flex-col items-center gap-4">
          <CottaLogo size="md" variant="dark" showSubtitle={false} />
          <Loader2 className="w-10 h-10 text-emerald-600 animate-spin" />
          <div>
            <h1 className="text-base font-bold text-slate-900">
              Cargando stock y precios
            </h1>
            <p className="text-xs text-slate-500 mt-1">
              Aguardá un momento, ya casi está listo...
            </p>
          </div>
        </div>
      </div>
    );
  }

  if (cloudConnection === 'offline') {
    return (
      <div className="fixed inset-0 z-[9999] bg-slate-100 flex flex-col items-center justify-center text-slate-900 px-4 text-center select-none">
        <div className="bg-white border border-slate-200 p-6 sm:p-8 rounded-2xl max-w-md w-full shadow-lg space-y-5">
          <div className="w-14 h-14 rounded-2xl bg-rose-50 border border-rose-200 flex items-center justify-center mx-auto text-rose-600">
            <WifiOff className="w-7 h-7" />
          </div>

          <div className="space-y-2">
            <h2 className="text-lg font-bold text-slate-900">
              Sin conexión a internet
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              No pudimos conectarnos ahora. Podés seguir trabajando igual con los datos guardados en este equipo.
            </p>
          </div>

          <div className="flex flex-col gap-2.5">
            <button
              onClick={() => {
                try {
                  const saved = localStorage.getItem(STORAGE_KEY);
                  if (saved) {
                    const parsed = JSON.parse(saved);
                    if (Array.isArray(parsed) && parsed.length > 0) {
                      setTires(normalizeTiresCuotas(parsed));
                    }
                  }
                } catch (e) {
                  console.error(e);
                }
                setCloudConnection('connected');
              }}
              className="w-full min-h-[48px] py-3 px-4 bg-emerald-600 hover:bg-emerald-700 text-sm font-bold text-white transition-colors rounded-xl cursor-pointer flex items-center justify-center gap-2 shadow-sm"
            >
              Continuar sin conexión
            </button>

            <button
              onClick={() => {
                setCloudConnection('loading');
                setConnectionAttempts(prev => prev + 1);
              }}
              className="w-full min-h-[44px] py-2.5 px-4 bg-slate-100 hover:bg-slate-200 text-sm font-semibold text-slate-700 transition-colors rounded-xl cursor-pointer flex items-center justify-center gap-2"
            >
              <RefreshCcw className="w-4 h-4" />
              Intentar conectar de nuevo
            </button>
          </div>
        </div>
      </div>
    );
  }

  const mobileActiveFiltersCount =
    (activeBranchFilter !== 'all' ? 1 : 0) +
    (activeBrandFilter ? 1 : 0) +
    (stockStatusFilter !== 'all' ? 1 : 0);

  const cycleMobileStockStatus = () => {
    setStockStatusFilter((prev) =>
      prev === 'all' ? 'in_stock' : prev === 'in_stock' ? 'out_of_stock' : 'all'
    );
  };

  const resetPageKey = `${globalSearch}|${activeBranchFilter}|${activeBrandFilter || ''}|${stockStatusFilter}|${sortState.key || ''}|${sortState.direction}`;

  const SECTION_META: Record<
    SidebarCategory,
    { title: string; subtitle: string; badgeClass: string }
  > = {
    home: {
      title: 'Inicio',
      subtitle: 'Elegí qué querés hacer',
      badgeClass: 'bg-slate-700 text-slate-100',
    },
    productos: {
      title: isPaymentViewMode ? 'Cuotas y Precios' : 'Stock de Neumáticos',
      subtitle: 'Buscá por medida, marca o depósito',
      badgeClass: isPaymentViewMode ? 'bg-amber-500/20 text-amber-200' : 'bg-sky-500/20 text-sky-200',
    },
    precios: {
      title: 'Cuotas y Medios de Pago',
      subtitle: 'Contado, BNA, Pampa y Cheques',
      badgeClass: 'bg-amber-500/20 text-amber-200',
    },
    ventas: {
      title: 'Ventas y Caja',
      subtitle: 'Cobrar, historial y arqueo',
      badgeClass: 'bg-emerald-500/20 text-emerald-200',
    },
    compartir: {
      title: 'WhatsApp y Flyers',
      subtitle: 'Armá placas listas para mandar',
      badgeClass: 'bg-green-500/20 text-green-200',
    },
    presupuestos: {
      title: 'Presupuestos',
      subtitle: 'Cotizaciones en PDF o A5',
      badgeClass: 'bg-indigo-500/20 text-indigo-200',
    },
    config: {
      title: 'Excel y Ajustes',
      subtitle: 'Cargar o bajar listas de precios',
      badgeClass: 'bg-slate-600 text-slate-100',
    },
    'monitor-bcra': {
      title: 'Monitor BCRA',
      subtitle: 'Consulta de situación crediticia',
      badgeClass: 'bg-violet-500/20 text-violet-200',
    },
    stock: {
      title: 'Stock de Neumáticos',
      subtitle: 'Buscá por medida, marca o depósito',
      badgeClass: 'bg-sky-500/20 text-sky-200',
    },
  };

  const currentSection = SECTION_META[activeCategory] || SECTION_META.home;

  const showMobileBottomNav =
    !(activeCategory === 'productos' && selectedTireIds.length > 0);

  return (
    <div className="min-h-[100dvh] h-[100dvh] bg-slate-100 text-slate-900 flex flex-row font-sans overflow-hidden relative">
      {/* Test overlay to verify live web updates in APK */}
      <div className="fixed top-0 left-0 right-0 z-[9999] bg-pink-500 text-white text-[10px] font-bold text-center py-0.5 pointer-events-none opacity-90 shadow-sm">
        Prueba Live Sync Activa (Rosa)
      </div>
      {/* 1. Menú Lateral (Sidebar) */}
      <Sidebar
        activeCategory={
          activeCategory === 'productos' && isPaymentViewMode ? 'precios' : activeCategory
        }
        onSelectCategory={(cat) => {
          if (cat === 'precios') {
            setActiveCategory('productos');
            setIsPaymentViewMode(true);
          } else if (cat === 'productos') {
            setActiveCategory('productos');
            setIsPaymentViewMode(false);
          } else {
            setActiveCategory(cat);
          }
        }}
        onOpenVentaModal={handleStartSaleFromStock}
        isExpanded={isSidebarExpanded}
        onToggleExpanded={() => setIsSidebarExpanded((prev) => !prev)}
        isMobileOpen={isMobileSidebarOpen}
        onCloseMobile={() => setIsMobileSidebarOpen(false)}
        onOpenMobile={() => setIsMobileSidebarOpen(true)}
        productCount={filteredAndSortedTires.length}
        userRole={currentUser.username}
        onOpenHistoryModal={() => setIsHistoryModalOpen(true)}
        revisionsCount={catalogRevisions.length}
        isDarkMode={isDarkMode}
        onToggleDarkMode={() => setIsDarkMode((prev) => !prev)}
        salesHistory={salesHistory}
        onOpenPendingPickups={handleOpenPendingPickups}
        onOpenSaleInVentas={handleOpenSaleInVentas}
        pwaInstall={pwaInstall}
      />

      {/* 2. Área Principal de Contenido */}
      <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden bg-slate-100">
        {/* Top Navigation Bar — Always tells user WHERE they are + easy Back to Home */}
        <header className="bg-slate-900 text-white border-b border-slate-800 sticky top-0 z-30 flex-shrink-0 shadow-xs">
          <div className="px-2.5 sm:px-5">
            <div className="h-14 sm:h-16 flex items-center justify-between gap-2">
              {/* Left: Menu (mobile) / Volver a Inicio + Clear Current Page Name */}
              <div className="flex items-center gap-2 sm:gap-3 min-w-0">
                <button
                  type="button"
                  onClick={() => setIsMobileSidebarOpen(true)}
                  className="md:hidden min-w-[42px] min-h-[42px] -ml-1 flex items-center justify-center text-slate-200 hover:text-white hover:bg-slate-800 rounded-xl cursor-pointer shrink-0"
                  aria-label="Abrir menú"
                >
                  <Menu className="w-5 h-5" />
                </button>

                {activeCategory !== 'home' ? (
                  <button
                    type="button"
                    onClick={() => setActiveCategory('home')}
                    className="min-h-[38px] px-2.5 sm:px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs font-semibold flex items-center gap-1.5 cursor-pointer shrink-0 transition-colors"
                    title="Volver al menú principal"
                  >
                    <ArrowLeft className="w-4 h-4 shrink-0" />
                    <span className="hidden sm:inline">Inicio</span>
                  </button>
                ) : (
                  <div className="hidden sm:flex items-center">
                    <CottaLogo size="sm" variant="light" showSubtitle={false} />
                  </div>
                )}

                <div className="min-w-0 flex items-center gap-2.5">
                  {activeCategory === 'home' && (
                    <div className="sm:hidden shrink-0">
                      <CottaLogo size="xs" variant="light" showSubtitle={false} />
                    </div>
                  )}
                  <div className={`min-w-0 ${activeCategory === 'home' ? 'hidden sm:block' : 'block'}`}>
                    <div className="flex items-center gap-2 min-w-0">
                      <h1 className="text-sm sm:text-base font-bold text-white tracking-tight truncate">
                        {currentSection.title}
                      </h1>
                    </div>
                    <p className="hidden sm:block text-[11px] text-slate-400 truncate leading-tight">
                      {currentSection.subtitle}
                    </p>
                  </div>
                </div>
              </div>

              {/* Right: Save state + COTTA logo always visible */}
              <div className="flex items-center gap-2 sm:gap-3 shrink-0">

                {saveStatus === 'saving' && (
                  <span className="text-xs font-semibold text-amber-200 bg-amber-500/20 border border-amber-400/30 rounded-xl px-2.5 py-1.5 flex items-center gap-1.5 whitespace-nowrap">
                    <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                    <span className="hidden sm:inline">Guardando...</span>
                  </span>
                )}
                {saveStatus === 'saved' && (
                  <span className="text-xs font-semibold text-emerald-200 bg-emerald-500/20 border border-emerald-400/30 rounded-xl px-2.5 py-1.5 flex items-center gap-1 whitespace-nowrap">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    <span className="hidden sm:inline">Guardado</span>
                  </span>
                )}
                {saveStatus === 'error' && (
                  <span className="text-xs font-semibold text-rose-200 bg-rose-500/20 border border-rose-400/30 rounded-xl px-2.5 py-1.5 whitespace-nowrap">
                    Error al guardar
                  </span>
                )}

                {activeCategory !== 'home' && (
                  <button
                    type="button"
                    onClick={() => setActiveCategory('home')}
                    className="flex items-center cursor-pointer shrink-0 focus-visible:outline-none hover:opacity-90 transition-opacity"
                    title="COTTA Neumáticos — Ir al Inicio"
                    aria-label="Ir al Inicio"
                  >
                    <CottaLogo size="sm" variant="light" showSubtitle={false} />
                  </button>
                )}
              </div>
            </div>
          </div>
        </header>

        {/* Main Content Area */}
        <main
          className={`w-full mx-auto flex-1 min-h-0 flex flex-col overflow-hidden ${
            activeCategory === 'ventas' || activeCategory === 'home'
              ? 'px-0 py-0'
              : 'px-2.5 sm:px-4 py-2.5 sm:py-3'
          }`}
        >
        {activeCategory === 'home' ? (
          <HomeModule
            onSelectCategory={(cat) => {
              if (cat === 'precios') {
                setActiveCategory('productos');
                setIsPaymentViewMode(true);
              } else {
                setActiveCategory(cat);
              }
            }}
            totalProductsCount={tires.length}
            salesHistory={salesHistory}
            onToggleSaleDelivery={handleToggleSaleDelivery}
            onOpenSaleInVentas={handleOpenSaleInVentas}
            onOpenPendingPickups={handleOpenPendingPickups}
          />
        ) : activeCategory === 'productos' ? (
          <div className="flex-1 min-h-0 flex flex-col space-y-2 sm:space-y-2.5 animate-fadeIn">

            {/* Buscador inteligente */}
            <div className="flex-shrink-0">
              <SmartSearchBar
                value={globalSearch}
                onChange={setGlobalSearch}
                onSubmit={(val) => {
                  setGlobalSearch(val);
                  setForcedSearch(val);
                }}
                allTires={segmentTires}
                activeTableFilters={activeTableFilterItems}
                onRemoveTableFilter={(colKey) => {
                  handleApplyFilter(colKey as ColumnKey, undefined);
                  if (searchDerivedFilters[colKey]) {
                    setGlobalSearch('');
                    setForcedSearch('');
                  }
                  if (colKey === 'marca' && activeBrandFilter) {
                    setActiveBrandFilter(null);
                  }
                }}
                onClearAllFilters={() => {
                  setForcedSearch('');
                  handleClearAllFilters();
                }}
                onSelectDimension={(dim) => {
                  setGlobalSearch(dim);
                  setForcedSearch(dim);
                }}
                onSelectBrand={(b) => {
                  setActiveBrandFilter(b);
                  setGlobalSearch(b);
                  setForcedSearch(b);
                }}
              />
            </div>

            {/* Barra de Acciones Rápidas en la parte superior (solo desktop; en mobile va al pie fuera del scroll) */}
            <div className="hidden md:block flex-shrink-0">
              <SelectionActionBar
                variant="desktop-only"
                selectedCount={selectedTireIds.length}
                onShareWhatsApp={() => setActiveCategory('compartir')}
                onMakePresupuesto={() => setActiveCategory('presupuestos')}
                onRegisterSale={handleStartSaleFromStock}
                onDeselectAll={handleDeselectAll}
                onOpenMediosDePago={() => {
                  setActiveCategory('productos');
                  setIsPaymentViewMode((prev) => !prev);
                }}
                isPaymentViewMode={isPaymentViewMode}
                onTogglePaymentViewMode={() => setIsPaymentViewMode((prev) => !prev)}
                showMayoristaPrices={showMayoristaPrices}
                onToggleMayoristaPrices={() => setShowMayoristaPrices((prev) => !prev)}
                onOpenExcelManager={() => setActiveCategory('presupuestos')}
                onOpenStockManager={handleStartSaleFromStock}
                onAddTire={handleOpenAddTireModal}
              />
            </div>

            {/* Vista para Desktop / PC: Tabla Modo Excel */}
            <div className="hidden md:flex flex-1 min-h-0 flex-col">
              <TireTable
                tires={filteredAndSortedTires}
                allTires={segmentTires}
                selectedTireIds={selectedTireIds}
                onToggleSelectTire={handleToggleSelectTire}
                onSelectAllVisible={handleSelectAllVisible}
                onDeselectAll={handleDeselectAll}
                filters={mergedFilters}
                onApplyFilter={handleApplyFilter}
                sortState={sortState}
                onApplySort={handleApplySort}
                onClearSort={handleClearSort}
                onUpdateStock={handleUpdateStock}
                onSetDirectStock={handleSetDirectStock}
                onUpdateBranchStock={handleUpdateBranchStock}
                onSetDirectBranchStock={handleSetDirectBranchStock}
                onReorderTires={(newTires) => updateTiresAndAutoSave(newTires, 'Reordenamiento manual del catálogo', true)}
                onAddTire={handleOpenAddTireModal}
                onEditTire={(tire) => {
                  setEditingTire(tire);
                  setIsTireModalOpen(true);
                }}
                onDeleteTire={handleDeleteTire}
                onOpenFlyerModal={() => setActiveCategory('compartir')}
                onOpenPresupuestoModal={() => setActiveCategory('presupuestos')}
                onOpenVentaModal={handleStartSaleFromStock}
                onExportExcel={handleExportExcel}
                onClearAllFilters={handleClearAllFilters}
                hasActiveFilters={hasActiveFilters}
                showMayoristaPrices={showMayoristaPrices}
                isPaymentViewMode={isPaymentViewMode}
                tableDensity={tableDensity}
                onOpenFullQuote={(tire) => setFullQuoteTire(tire)}
              />
            </div>

            {/* Vista para Mobile: Lista reactiva y legible */}
            <div className="block md:hidden flex-1 min-h-0 overflow-hidden">
              <MobileTireList
                tires={filteredAndSortedTires}
                selectedTireIds={selectedTireIds}
                onToggleSelectTire={handleToggleSelectTire}
                onSelectAllVisible={handleSelectAllVisible}
                onDeselectAll={handleDeselectAll}
                onAddTire={handleOpenAddTireModal}
                onEditTire={(tire) => {
                  setEditingTire(tire);
                  setIsTireModalOpen(true);
                }}
                onUpdateBranchStock={handleUpdateBranchStock}
                onSetDirectBranchStock={handleSetDirectBranchStock}
                onOpenFilterModal={() => setIsFilterModalOpen(true)}
                activeFiltersCount={mobileActiveFiltersCount}
                activeBranchFilter={activeBranchFilter}
                onFilterBranch={setActiveBranchFilter}
                stockStatusFilter={stockStatusFilter}
                onCycleStockStatus={cycleMobileStockStatus}
                sortState={sortState}
                onApplySort={handleApplySort}
                onClearSort={handleClearSort}
                hasActiveFilters={hasActiveFilters}
                onClearAllFilters={handleClearAllFilters}
                isPaymentViewMode={isPaymentViewMode}
                onTogglePaymentViewMode={() => setIsPaymentViewMode((prev) => !prev)}
                showMayoristaPrices={showMayoristaPrices}
                onToggleMayoristaPrices={() => setShowMayoristaPrices((prev) => !prev)}
                resetPageKey={resetPageKey}
                onOpenFullQuote={(tire) => setFullQuoteTire(tire)}
              />
            </div>

          </div>
        ) : activeCategory === 'precios' ? (
          /* ======================================================== */
          /* CATEGORÍA 2: MEDIOS DE PAGO Y PRECIOS COMPLETOS          */
          /* ======================================================== */
          <Suspense fallback={<ModuleLoadingFallback />}>
            <PaymentMethodsModule
              tires={tires}
              onBackToProducts={handleReturnToCatalogClean}
              onOpenExcelManager={() => setActiveCategory('config')}
              onOpenPresupuestoModal={(ids) => {
                if (ids && ids.length > 0) setSelectedTireIds(ids);
                setActiveCategory('presupuestos');
              }}
              onOpenFlyerModal={(ids) => {
                if (ids && ids.length > 0) setSelectedTireIds(ids);
                setActiveCategory('compartir');
              }}
              onOpenVentaModal={handleStartSaleFromStock}
              onOpenFullQuote={(tire) => setFullQuoteTire(tire)}
            />
          </Suspense>
        ) : activeCategory === 'compartir' ? (
          /* ======================================================== */
          /* CATEGORÍA 3: MÓDULO COMPARTIR Y FLYERS                   */
          /* ======================================================== */
          <Suspense fallback={<ModuleLoadingFallback />}>
            <SharingModule
              tires={tires}
              selectedTireIds={selectedTireIds}
              onToggleSelectTire={handleToggleSelectTire}
              onSelectAllVisible={handleSelectAllVisible}
              onDeselectAll={handleDeselectAll}
              onClearFilters={handleClearAllFilters}
              onBackToProducts={handleReturnToStockPreservingState}
              onOpenPresupuesto={() => setActiveCategory('presupuestos')}
              onOpenVenta={handleStartSaleFromStock}
              onOpenMediosDePago={() => setActiveCategory('precios')}
              onOpenExcelManager={() => setActiveCategory('config')}
              onOpenStockManager={handleStartSaleFromStock}
            />
          </Suspense>
        ) : activeCategory === 'presupuestos' ? (
          /* ======================================================== */
          /* CATEGORÍA 5: MÓDULO GESTIÓN DE PRESUPUESTOS              */
          /* ======================================================== */
          <Suspense fallback={<ModuleLoadingFallback />}>
            <PresupuestosModule
              tires={tires}
              selectedTireIds={selectedTireIds}
              onToggleSelectTire={handleToggleSelectTire}
              onSelectAllVisible={handleSelectAllVisible}
              onDeselectAll={handleDeselectAll}
              onClearFilters={handleClearAllFilters}
              onBackToProducts={handleReturnToStockPreservingState}
            />
          </Suspense>
        ) : activeCategory === 'ventas' ? (
          /* ======================================================== */
          /* CATEGORÍA VENTAS, FACTURACIÓN Y CAJA                     */
          /* ======================================================== */
          <Suspense fallback={<ModuleLoadingFallback />}>
            <VentasWorkspace
              isOpen={true}
              inline={true}
              saleSessionKey={saleSessionKey}
              focusedSaleRequest={focusedSaleRequest}
              onConsumeFocusedSale={handleConsumeFocusedSale}
              pendingPickupsRequest={pendingPickupsRequest}
              onConsumePendingPickupsRequest={handleConsumePendingPickupsRequest}
              selectedTires={selectedTiresList}
              allTires={tires}
              currentUser={currentUser}
              salesHistory={salesHistory}
              onConfirmSale={handleConfirmSale}
              onCancelSale={handleCancelSale}
              onToggleSaleDelivery={handleToggleSaleDelivery}
              onDeselectTire={handleToggleSelectTire}
              onDeselectAll={handleDeselectAll}
              onBackToProducts={handleReturnToStockPreservingState}
            />
          </Suspense>
        ) : activeCategory === 'monitor-bcra' ? (
          /* ======================================================== */
          /* CATEGORÍA MONITOR BCRA — CENTRAL DE DEUDORES             */
          /* ======================================================== */
          <Suspense fallback={<ModuleLoadingFallback />}>
            <MonitorBcraModule />
          </Suspense>
        ) : activeCategory === 'config' ? (
          /* ======================================================== */
          /* CATEGORÍA 7: CONFIGURACIÓN Y GESTIÓN DE EXCEL            */
          /* ======================================================== */
          <Suspense fallback={<ModuleLoadingFallback />}>
            <ExcelManagerModule
              tires={tires}
              onBackToProducts={handleReturnToCatalogClean}
              onOpenImportModal={() => setIsImportModalOpen(true)}
              onOpenStockImportModal={(branch) => {
                setTargetStockImportBranch(branch || 'all');
                setIsStockImportModalOpen(true);
              }}
              onOpenDeleteStockModal={(branch) => {
                setTargetDeleteStockBranch(branch || 'all');
                setIsDeleteStockModalOpen(true);
              }}
              onOpenDeleteExcelModal={(branch) => {
                setTargetDeleteExcelBranch(branch || 'all');
                setIsDeleteExcelModalOpen(true);
              }}
              onSaveToCloud={handleManualSaveToCloud}
              onOpenHistoryModal={() => setIsHistoryModalOpen(true)}
              revisionsCount={catalogRevisions.length}
              currentUser={currentUser}
            />
          </Suspense>
        ) : (
          /* ======================================================== */
          /* CATEGORÍAS EN PREPARACIÓN (Features ocultadas)           */
          /* ======================================================== */
          <div className="bg-white border border-slate-200 rounded-2xl p-8 sm:p-10 text-center max-w-md mx-auto my-auto shadow-sm space-y-4 animate-fadeIn">
            <div className="w-14 h-14 rounded-2xl bg-sky-50 text-sky-600 mx-auto flex items-center justify-center">
              <PackagePlus className="w-7 h-7" />
            </div>
            <h2 className="text-lg font-bold text-slate-900">
              Sección en preparación
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              Esta sección todavía no está disponible. Podés volver al inicio o abrir el stock.
            </p>
            <div className="pt-2 flex justify-center gap-2">
              <button
                type="button"
                onClick={() => setActiveCategory('home')}
                className="min-h-[44px] px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-semibold text-sm cursor-pointer transition-colors"
              >
                Ir a Inicio
              </button>
            </div>
          </div>
        )}
      </main>

      {/* Footer (Desktop only) */}
      <footer className="hidden md:block bg-white border-t border-slate-200 py-2 text-center text-xs text-slate-500 flex-shrink-0 select-none">
        <div className="max-w-7xl mx-auto px-5 flex items-center justify-between gap-3 text-[11.5px]">
          <div className="flex items-center gap-2 font-semibold text-slate-700">
            <span>COTTA Neumáticos</span>
            <span className="text-slate-300">·</span>
            <span className="font-normal text-slate-500">Mayor y menor</span>
          </div>
          <div className="flex items-center gap-3">
            <span>Santa Rosa: <strong className="font-mono text-slate-700 tabular-nums">{COMPANY_INFO.branches.santaRosa.phoneDisplay}</strong></span>
            <span className="text-slate-300">·</span>
            <span>América: <strong className="font-mono text-slate-700 tabular-nums">{COMPANY_INFO.branches.america.phoneDisplay}</strong></span>
          </div>
        </div>
      </footer>

      {/* Mobile Contextual Selection Dock */}
      {activeCategory === 'productos' && selectedTireIds.length > 0 && (
        <SelectionActionBar
          variant="mobile-only"
          selectedCount={selectedTireIds.length}
          onShareWhatsApp={() => setActiveCategory('compartir')}
          onMakePresupuesto={() => setActiveCategory('presupuestos')}
          onRegisterSale={handleStartSaleFromStock}
          onDeselectAll={handleDeselectAll}
          onOpenMediosDePago={() => {
            setActiveCategory('productos');
            setIsPaymentViewMode((prev) => !prev);
          }}
          isPaymentViewMode={isPaymentViewMode}
          onTogglePaymentViewMode={() => setIsPaymentViewMode((prev) => !prev)}
          showMayoristaPrices={showMayoristaPrices}
          onToggleMayoristaPrices={() => setShowMayoristaPrices((prev) => !prev)}
          onOpenExcelManager={() => setActiveCategory('presupuestos')}
          onOpenStockManager={handleStartSaleFromStock}
          onAddTire={handleOpenAddTireModal}
        />
      )}

      {/* Mobile Bottom Navigation Bar — Inicio, Stock, WhatsApp, Presupuesto, Vender y Más */}
      {showMobileBottomNav && (
        <nav
          aria-label="Navegación principal"
          className="md:hidden shrink-0 z-30 bg-white border-t border-slate-200 px-1 pt-1.5 pb-safe grid grid-cols-6 gap-0.5 shadow-[0_-4px_16px_rgba(15,23,42,0.06)]"
        >
          <button
            type="button"
            onClick={() => setActiveCategory('home')}
            className={`min-h-[54px] min-w-0 px-0.5 flex flex-col items-center justify-center gap-0.5 rounded-xl cursor-pointer transition-colors ${
              activeCategory === 'home' ? 'text-slate-900 bg-slate-100 font-bold' : 'text-slate-500 font-medium'
            }`}
          >
            <Home className="w-[18px] h-[18px] shrink-0" />
            <span className="text-[10px] leading-none whitespace-nowrap truncate max-w-full">Inicio</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setIsPaymentViewMode(false);
              setActiveCategory('productos');
            }}
            className={`min-h-[54px] min-w-0 px-0.5 flex flex-col items-center justify-center gap-0.5 rounded-xl cursor-pointer transition-colors ${
              activeCategory === 'productos' ? 'text-sky-700 bg-sky-50 font-bold' : 'text-slate-500 font-medium'
            }`}
          >
            <Package className="w-[18px] h-[18px] shrink-0" />
            <span className="text-[10px] leading-none whitespace-nowrap truncate max-w-full">Stock</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveCategory('compartir')}
            className={`min-h-[54px] min-w-0 px-0.5 flex flex-col items-center justify-center gap-0.5 rounded-xl cursor-pointer transition-colors ${
              activeCategory === 'compartir' ? 'text-green-700 bg-green-50 font-bold' : 'text-slate-500 font-medium'
            }`}
          >
            <Share2 className="w-[18px] h-[18px] shrink-0" />
            <span className="text-[10px] leading-none whitespace-nowrap truncate max-w-full">WhatsApp</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveCategory('presupuestos')}
            className={`min-h-[54px] min-w-0 px-0.5 flex flex-col items-center justify-center gap-0.5 rounded-xl cursor-pointer transition-colors ${
              activeCategory === 'presupuestos' ? 'text-indigo-700 bg-indigo-50 font-bold' : 'text-slate-500 font-medium'
            }`}
          >
            <FileText className="w-[18px] h-[18px] shrink-0" />
            <span className="text-[10px] leading-none whitespace-nowrap truncate max-w-full">Presup.</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveCategory('ventas')}
            className={`min-h-[54px] min-w-0 px-0.5 flex flex-col items-center justify-center gap-0.5 rounded-xl cursor-pointer transition-colors ${
              activeCategory === 'ventas' ? 'text-emerald-700 bg-emerald-50 font-bold' : 'text-slate-500 font-medium'
            }`}
          >
            <ShoppingBag className="w-[18px] h-[18px] shrink-0" />
            <span className="text-[10px] leading-none whitespace-nowrap truncate max-w-full">Vender</span>
          </button>

          <button
            type="button"
            onClick={() => setIsMobileSidebarOpen(true)}
            className={`min-h-[54px] min-w-0 px-0.5 flex flex-col items-center justify-center gap-0.5 rounded-xl cursor-pointer transition-colors ${
              activeCategory === 'precios' || activeCategory === 'config' || activeCategory === 'monitor-bcra'
                ? 'text-slate-900 bg-slate-100 font-bold'
                : 'text-slate-500 font-medium'
            }`}
          >
            <Menu className="w-[18px] h-[18px] shrink-0" />
            <span className="text-[10px] leading-none whitespace-nowrap truncate max-w-full">Más</span>
          </button>
        </nav>
      )}

      {/* Modals & Popups */}

      {isVentaModalOpen && (
        <Suspense fallback={null}>
          <VentasWorkspace
            isOpen={isVentaModalOpen}
            saleSessionKey={saleSessionKey}
            onClose={() => {
              setIsVentaModalOpen(false);
              handleDeselectAll();
            }}
            selectedTires={selectedTiresList}
            allTires={tires}
            currentUser={currentUser}
            salesHistory={salesHistory}
            onConfirmSale={handleConfirmSale}
            onCancelSale={handleCancelSale}
            onToggleSaleDelivery={handleToggleSaleDelivery}
            onDeselectTire={handleToggleSelectTire}
            onDeselectAll={handleDeselectAll}
          />
        </Suspense>
      )}

      <TireModal
        isOpen={isTireModalOpen}
        onClose={() => {
          setIsTireModalOpen(false);
          setEditingTire(null);
        }}
        onSave={handleSaveTire}
        onDelete={(id) => handleDeleteTire(id, true)}
        initialData={editingTire}
        existingBrands={existingBrands}
        defaultSegment="calle"
      />

      <DeleteStockModal
        isOpen={isDeleteStockModalOpen}
        onClose={() => setIsDeleteStockModalOpen(false)}
        initialBranch={targetDeleteStockBranch}
        onConfirm={handleDeleteStock}
      />

      <DeleteExcelModal
        isOpen={isDeleteExcelModalOpen}
        onClose={() => setIsDeleteExcelModalOpen(false)}
        initialBranch={targetDeleteExcelBranch}
        onConfirm={handleDeleteExcel}
      />

      {isImportModalOpen && (
        <Suspense fallback={null}>
          <ExcelImportModal
            isOpen={isImportModalOpen}
            onClose={() => setIsImportModalOpen(false)}
            currentTires={tires}
            onImportComplete={handleImportComplete}
          />
        </Suspense>
      )}

      {isStockImportModalOpen && (
        <Suspense fallback={null}>
          <StockImportModal
            isOpen={isStockImportModalOpen}
            onClose={() => setIsStockImportModalOpen(false)}
            currentTires={tires}
            initialBranch={targetStockImportBranch}
            onStockImportComplete={handleStockImportComplete}
          />
        </Suspense>
      )}

      <LoginModal
        isOpen={isLoginModalOpen}
        onClose={() => setIsLoginModalOpen(false)}
        currentUser={currentUser}
        onLoginSuccess={handleLoginSuccess}
        onLogout={handleLogout}
        onImportExcel={() => setIsImportModalOpen(true)}
        onExportExcel={handleExportExcel}
      />

      <FilterBranchBrandModal
        isOpen={isFilterModalOpen}
        onClose={() => setIsFilterModalOpen(false)}
        activeBranchFilter={activeBranchFilter}
        onFilterBranch={setActiveBranchFilter}
        activeBrandFilter={activeBrandFilter}
        onFilterBrand={setActiveBrandFilter}
        stockStatusFilter={stockStatusFilter}
        onFilterStockStatus={setStockStatusFilter}
        sortState={sortState}
        onApplySort={handleApplySort}
        onClearSort={handleClearSort}
        isPaymentViewMode={isPaymentViewMode}
        showMayoristaPrices={showMayoristaPrices}
        onToggleMayoristaPrices={() => setShowMayoristaPrices((prev) => !prev)}
        existingBrands={existingBrands}
        tires={segmentTires}
      />

      {isTauriModalOpen && (
        <Suspense fallback={null}>
          <TauriDesktopModal
            isOpen={isTauriModalOpen}
            onClose={() => setIsTauriModalOpen(false)}
            deferredPrompt={pwaInstall.deferredPrompt}
          />
        </Suspense>
      )}

      {isHistoryModalOpen && (
        <Suspense fallback={null}>
          <VersionHistoryModal
            isOpen={isHistoryModalOpen}
            onClose={() => setIsHistoryModalOpen(false)}
            revisions={catalogRevisions}
            currentTiresCount={tires.length}
            currentUsername={currentUser?.username || 'Admin'}
            onRollback={handleRollback}
            onHydrateRevision={hydrateRevisionFromDb}
            isLoading={isLoadingHistory}
          />
        </Suspense>
      )}

      {/* Floating Notification Toast Overlay (Never takes or pushes layout space) */}
      {importNotification && (
        <div className="fixed bottom-20 sm:bottom-auto sm:top-20 left-3 right-3 sm:left-auto sm:right-5 z-50 sm:max-w-md animate-slideUp pointer-events-auto">
          <div
            className={`border rounded-2xl px-4 py-3.5 flex items-start justify-between gap-3 text-sm bg-white shadow-xl ${
              importNotification.type === 'error'
                ? 'border-rose-300 text-rose-800'
                : importNotification.type === 'info'
                ? 'border-sky-300 text-sky-900'
                : 'border-emerald-300 text-emerald-900'
            }`}
          >
            <div className="flex items-center gap-2.5">
              <CheckCircle2
                className={`w-5 h-5 flex-shrink-0 ${
                  importNotification.type === 'error'
                    ? 'text-rose-600'
                    : importNotification.type === 'info'
                    ? 'text-sky-600'
                    : 'text-emerald-600'
                }`}
              />
              <span className="font-semibold text-sm leading-snug">{importNotification.message}</span>
            </div>
            <button
              type="button"
              onClick={() => setImportNotification(null)}
              className="hover:bg-slate-100 rounded-lg p-1.5 cursor-pointer flex-shrink-0 text-slate-400 hover:text-slate-700"
              aria-label="Cerrar aviso"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      <TireFullQuoteModal
        tire={fullQuoteTire}
        isOpen={Boolean(fullQuoteTire)}
        onClose={() => setFullQuoteTire(null)}
        onEditTire={(t) => {
          setEditingTire(t);
          setIsTireModalOpen(true);
        }}
      />

      <WelcomeTourModal
        isOpen={isWelcomeTourOpen}
        onClose={handleCloseWelcomeTour}
      />
    </div>
  </div>
  );
}
