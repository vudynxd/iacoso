import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Car,
  CheckCircle2,
  ChevronDown,
  CopyPlus,
  History,
  Lock,
  PackageCheck,
  Plus,
  Receipt,
  RefreshCw,
  Trash2,
  User,
  Wallet,
  X,
} from 'lucide-react';
import type {
  AuthUser,
  CashRegisterShift,
  PaymentDetails,
  PaymentMethodType,
  PaymentSplitItem,
  Sale,
  SaleItem,
  SinglePaymentMethod,
  Tire,
} from '../../types';
import { formatCurrency } from '../../utils/formatters';
import { useCommercialConfig } from '../../utils/commercialConfig';
import {
  fetchCashShiftsFromDb,
  fetchNextReceiptNumberFromDb,
  openCashShiftInDb,
  closeCashShiftInDb,
} from '../../services/databaseApi';
import {
  AnySaleBranch,
  BRANCH_LABEL_MAP,
  BRANCH_SHORT_MAP,
  ConcreteBranch,
  PAYMENT_LABEL_MAP,
  SaleItemDraft,
  computeCartTotalForMethod,
  evaluateSplitPayments,
  exportSaleVectorPdf,
  getInstallmentSummary,
  resolveTirePriceForMethod,
  resolveTirePriceForSplit,
} from './salesUtils';
import { SaleItemsEditor } from './SaleItemsEditor';
import { SalePaymentPanel } from './SalePaymentPanel';
import { SaleReceiptView } from './SaleReceiptView';
import { SaleHistoryPanel } from './SaleHistoryPanel';
import { CashRegisterPanel } from './CashRegisterPanel';
import { SaleStockAllocationModal } from './SaleStockAllocationModal';

export interface VentasWorkspaceProps {
  isOpen: boolean;
  inline?: boolean;
  onClose?: () => void;
  selectedTires: Tire[];
  allTires: Tire[];
  currentUser: AuthUser;
  salesHistory: Sale[];
  onConfirmSale: (sale: Sale) => Promise<Sale>;
  onCancelSale: (saleId: string, reason?: string) => Promise<void>;
  onToggleSaleDelivery?: (saleId: string, delivered: boolean) => Promise<Sale>;
  onDeselectTire?: (tireId: string) => void;
  onDeselectAll?: () => void;
  onBackToProducts?: () => void;
  saleSessionKey?: number | string;
  focusedSaleRequest?: { sale: Sale; nonce: number } | null;
  onConsumeFocusedSale?: () => void;
  pendingPickupsRequest?: number | null;
  onConsumePendingPickupsRequest?: () => void;
}

type WorkspaceTab = 'pos' | 'history' | 'cash';

const DEFAULT_PAYMENT_META = {
  chequePlazos: '',
  chequeBanco: '',
  chequeNumero: '',
  transferRef: '',
  mpOperationId: '',
  cardBrand: '',
  cardCoupon: '',
  observaciones: '',
};

function makeLineId(): string {
  return `line_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

function getSafeConcreteBranch(b?: string): ConcreteBranch {
  if (b === 'santaRosa' || b === 'america' || b === 'local') return b;
  return 'santaRosa';
}

export const VentasWorkspace: React.FC<VentasWorkspaceProps> = ({
  isOpen,
  inline = false,
  onClose,
  selectedTires,
  allTires,
  currentUser,
  salesHistory,
  onConfirmSale,
  onCancelSale,
  onToggleSaleDelivery,
  onDeselectTire,
  onDeselectAll,
  onBackToProducts,
  saleSessionKey,
  focusedSaleRequest,
  onConsumeFocusedSale,
  pendingPickupsRequest,
  onConsumePendingPickupsRequest,
}) => {
  const [commercialConfig] = useCommercialConfig();

  const [activeTab, setActiveTab] = useState<WorkspaceTab>('pos');
  const [historyFilterRequest, setHistoryFilterRequest] = useState<{
    status: 'all' | 'completada' | 'pendiente' | 'anulada';
    nonce: number;
  } | null>(() =>
    pendingPickupsRequest ? { status: 'pendiente', nonce: pendingPickupsRequest } : null
  );
  const [showClientSubmenu, setShowClientSubmenu] = useState(false);

  // Server-backed metadata
  const [nextReceiptNumber, setNextReceiptNumber] = useState<string>('');
  const [shifts, setShifts] = useState<CashRegisterShift[]>([]);
  const [activeShift, setActiveShift] = useState<CashRegisterShift | null>(null);

  // Client state
  const [clientName, setClientName] = useState('');
  const [clientDoc, setClientDoc] = useState('');
  const [clientPhone, setClientPhone] = useState('');
  const [clientVehicle, setClientVehicle] = useState('');
  const [notes, setNotes] = useState('');

  // Items & Pricing state (auto-calculate missing Excel prices with clear notice)
  const [items, setItems] = useState<SaleItemDraft[]>([]);
  const [estimateMissing, setEstimateMissing] = useState(true);
  const [discountAmount, setDiscountAmount] = useState(0);
  const [surchargeAmount, setSurchargeAmount] = useState(0);

  // Payment state
  const [isSplitPayment, setIsSplitPayment] = useState(false);
  const [singleMethod, setSingleMethod] = useState<SinglePaymentMethod>('efectivo');
  const [paymentMeta, setPaymentMeta] = useState(DEFAULT_PAYMENT_META);
  const [splits, setSplits] = useState<PaymentSplitItem[]>([
    { id: 'sp_init_1', method: 'efectivo', amount: 0 },
    { id: 'sp_init_2', method: 'transferencia', amount: 0 },
  ]);

  // Stock allocation modal (opened after clicking Confirmar)
  const [isAllocationModalOpen, setIsAllocationModalOpen] = useState(false);

  // Submission, Export tracking & Viewing states
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [viewedSale, setViewedSale] = useState<Sale | null>(null);
  const [isDelivered, setIsDelivered] = useState(false);
  const [isTogglingViewedDelivery, setIsTogglingViewedDelivery] = useState(false);
  const [downloadedPdfKey, setDownloadedPdfKey] = useState<string | null>(null);
  const [downloadedPngKey, setDownloadedPngKey] = useState<string | null>(null);
  const [statusBanner, setStatusBanner] = useState<{
    type: 'success' | 'info' | 'error';
    text: string;
  } | null>(null);

  const defaultBranch: ConcreteBranch = getSafeConcreteBranch(
    commercialConfig.salesSettings?.defaultBranch
  );

  const activePaymentMethod: PaymentMethodType = isSplitPayment ? 'dividido' : singleMethod;

  // Load next receipt number and cash shifts whenever workspace opens
  const refreshServerContext = useCallback(async () => {
    try {
      const [receiptRes, shiftRes] = await Promise.all([
        fetchNextReceiptNumberFromDb().catch(() => ''),
        fetchCashShiftsFromDb().catch(() => ({ shifts: [], activeShift: null })),
      ]);
      if (receiptRes) setNextReceiptNumber(receiptRes);
      setShifts(shiftRes.shifts);
      setActiveShift(shiftRes.activeShift);
    } catch {
      // Ignore transient errors; individual actions will report errors cleanly
    }
  }, []);

  const resetAllSaleOptionsAndDraft = useCallback(
    (sourceTires: Tire[]) => {
      setFormError(null);
      setStatusBanner(null);
      setIsAllocationModalOpen(false);

      const defBranch = getSafeConcreteBranch(commercialConfig.salesSettings?.defaultBranch);

      if (sourceTires && sourceTires.length > 0) {
        const initialDrafts: SaleItemDraft[] = sourceTires.map((t) => {
          const resolved = resolveTirePriceForMethod(t, 'efectivo', true);
          return {
            lineId: makeLineId(),
            tire: t,
            quantity: 1,
            unitPrice: resolved.price,
            priceType: resolved.priceType,
            priceSource:
              resolved.source === 'estimate'
                ? 'estimate'
                : resolved.source === 'fallback'
                ? 'fallback'
                : 'excel',
            branch: defBranch,
          };
        });
        setItems(initialDrafts);
      } else {
        setItems([]);
      }

      setViewedSale(null);
      setClientName('');
      setClientDoc('');
      setClientPhone('');
      setClientVehicle('');
      setNotes('');
      setDiscountAmount(0);
      setSurchargeAmount(0);
      setEstimateMissing(true);
      setIsSplitPayment(false);
      setSingleMethod('efectivo');
      setPaymentMeta(DEFAULT_PAYMENT_META);
      setSplits([
        { id: 'sp_init_1', method: 'efectivo', amount: 0 },
        { id: 'sp_init_2', method: 'transferencia', amount: 0 },
      ]);
      setIsDelivered(false);
      setDownloadedPdfKey(null);
      setDownloadedPngKey(null);
      setActiveTab('pos');
      setShowClientSubmenu(false);
    },
    [commercialConfig.salesSettings?.defaultBranch]
  );

  const prevSessionKeyRef = useRef<number | string | undefined>(saleSessionKey);
  const wasOpenRef = useRef<boolean>(isOpen);

  // Re-initialize and overwrite sale draft whenever saleSessionKey triggers from stock
  useEffect(() => {
    if (saleSessionKey !== undefined && saleSessionKey !== prevSessionKeyRef.current) {
      prevSessionKeyRef.current = saleSessionKey;
      resetAllSaleOptionsAndDraft(selectedTires);
    }
  }, [saleSessionKey, selectedTires, resetAllSaleOptionsAndDraft]);

  // Handle open transition: refresh server context and overwrite draft if opened with selected tires
  useEffect(() => {
    const justOpened = isOpen && !wasOpenRef.current;
    wasOpenRef.current = isOpen;

    if (justOpened) {
      void refreshServerContext();
      if (selectedTires.length > 0) {
        resetAllSaleOptionsAndDraft(selectedTires);
      }
    }
  }, [isOpen, selectedTires, refreshServerContext, resetAllSaleOptionsAndDraft]);

  // Initial mount check when mounted directly as open (e.g. inline tab)
  useEffect(() => {
    if (isOpen) {
      void refreshServerContext();
      if (focusedSaleRequest?.sale) {
        lastFocusedNonceRef.current = focusedSaleRequest.nonce;
        setViewedSale(focusedSaleRequest.sale);
        setActiveTab('pos');
        setIsAllocationModalOpen(false);
        onConsumeFocusedSale?.();
      } else if (pendingPickupsRequest) {
        lastPendingNonceRef.current = pendingPickupsRequest;
        setViewedSale(null);
        setIsAllocationModalOpen(false);
        setFormError(null);
        setHistoryFilterRequest({ status: 'pendiente', nonce: pendingPickupsRequest });
        setActiveTab('history');
        onConsumePendingPickupsRequest?.();
      } else if (selectedTires.length > 0 && items.length === 0 && !viewedSale) {
        resetAllSaleOptionsAndDraft(selectedTires);
      }
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Handle opening a specific sale (e.g., from Inicio pending pickup reminders)
  const lastFocusedNonceRef = useRef<number | null>(null);
  useEffect(() => {
    if (!focusedSaleRequest?.sale) return;
    if (lastFocusedNonceRef.current === focusedSaleRequest.nonce) return;
    lastFocusedNonceRef.current = focusedSaleRequest.nonce;
    setViewedSale(focusedSaleRequest.sale);
    setActiveTab('pos');
    setIsAllocationModalOpen(false);
    setFormError(null);
    onConsumeFocusedSale?.();
  }, [focusedSaleRequest, onConsumeFocusedSale]);

  // Handle opening the full Pending Pickups list in History
  const lastPendingNonceRef = useRef<number | null>(null);
  useEffect(() => {
    if (!pendingPickupsRequest) return;
    if (lastPendingNonceRef.current === pendingPickupsRequest) return;
    lastPendingNonceRef.current = pendingPickupsRequest;
    setViewedSale(null);
    setIsAllocationModalOpen(false);
    setFormError(null);
    setHistoryFilterRequest({ status: 'pendiente', nonce: pendingPickupsRequest });
    setActiveTab('history');
    onConsumePendingPickupsRequest?.();
  }, [pendingPickupsRequest, onConsumePendingPickupsRequest]);

  // Sync live tire stock references when allTires updates (e.g. after sale/cancel)
  useEffect(() => {
    if (items.length === 0) return;
    const tireMap = new Map(allTires.map((t) => [t.id, t]));
    setItems((prev) =>
      prev.map((it) => {
        const latest = tireMap.get(it.tire.id);
        return latest ? { ...it, tire: latest } : it;
      })
    );
  }, [allTires]); // eslint-disable-line react-hooks/exhaustive-deps


  const handleClose = useCallback(() => {
    if (isSubmitting) return;
    // Reset unconfirmed draft so when returning to stock, no stale data lingers
    if (!viewedSale) {
      resetAllSaleOptionsAndDraft([]);
    }
    onClose?.();
  }, [isSubmitting, viewedSale, resetAllSaleOptionsAndDraft, onClose]);

  // Close modal on Escape (ignore when allocation sub-modal is open)
  useEffect(() => {
    if (!isOpen || inline || !onClose) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSubmitting && !isAllocationModalOpen) {
        handleClose();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, inline, onClose, isSubmitting, isAllocationModalOpen, handleClose]);

  // Derived totals & shortages
  const subtotalAmount = useMemo(
    () =>
      items.reduce(
        (acc, it) => acc + Math.max(0, Math.round(it.quantity * it.unitPrice)),
        0
      ),
    [items]
  );

  const totalUnits = useMemo(
    () => items.reduce((acc, it) => acc + Math.max(0, Math.round(it.quantity)), 0),
    [items]
  );

  const totalAmount = useMemo(
    () => Math.max(0, Math.round(subtotalAmount - discountAmount + surchargeAmount)),
    [subtotalAmount, discountAmount, surchargeAmount]
  );

  const getMethodRefTotal = useCallback(
    (method: SinglePaymentMethod) =>
      computeCartTotalForMethod(items, method, discountAmount, surchargeAmount, estimateMissing),
    [items, discountAmount, surchargeAmount, estimateMissing]
  );

  const splitEvaluation = useMemo(
    () =>
      evaluateSplitPayments(
        items,
        splits,
        discountAmount,
        surchargeAmount,
        estimateMissing,
        totalAmount
      ),
    [items, splits, discountAmount, surchargeAmount, estimateMissing, totalAmount]
  );

  // Recalculate auto-priced items whenever payment method, estimate toggle, or split methods/shares change
  const splitPriceKey = useMemo(() => {
    if (!isSplitPayment) return '';
    return splitEvaluation.rows
      .map((r) => `${r.method}:${Math.round(r.amount)}:${Math.round(r.methodRefTotal)}`)
      .join('|');
  }, [isSplitPayment, splitEvaluation.rows]);

  useEffect(() => {
    if (items.length === 0) return;
    setItems((prev) => {
      let changed = false;
      const next = prev.map((it) => {
        if (it.customPrice !== undefined) return it;
        const resolved = isSplitPayment
          ? resolveTirePriceForSplit(
              it.tire,
              splits,
              splitEvaluation.rows,
              estimateMissing,
              singleMethod
            )
          : resolveTirePriceForMethod(it.tire, singleMethod, estimateMissing);
        const nextSource: 'excel' | 'estimate' | 'fallback' =
          resolved.source === 'estimate'
            ? 'estimate'
            : resolved.source === 'fallback'
            ? 'fallback'
            : 'excel';
        if (
          it.unitPrice === resolved.price &&
          it.priceType === resolved.priceType &&
          it.priceSource === nextSource
        ) {
          return it;
        }
        changed = true;
        return {
          ...it,
          unitPrice: resolved.price,
          priceType: resolved.priceType,
          priceSource: nextSource,
        };
      });
      return changed ? next : prev;
    });
  }, [activePaymentMethod, estimateMissing, isSplitPayment, singleMethod, splitPriceKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const effectiveTotalAmount = useMemo(() => {
    if (isSplitPayment) {
      return splitEvaluation.splitsSum > 0
        ? splitEvaluation.splitsSum
        : splitEvaluation.referenceTotal;
    }
    return totalAmount;
  }, [isSplitPayment, splitEvaluation.splitsSum, splitEvaluation.referenceTotal, totalAmount]);

  const effectiveSubtotalAmount = useMemo(() => {
    if (isSplitPayment) {
      return Math.max(0, Math.round(effectiveTotalAmount + discountAmount - surchargeAmount));
    }
    return subtotalAmount;
  }, [isSplitPayment, effectiveTotalAmount, discountAmount, surchargeAmount, subtotalAmount]);

  const effectiveSaleNotes = useMemo(() => {
    const parts = [
      notes.trim(),
      isSplitPayment && !splitEvaluation.isBalanced ? splitEvaluation.diffNote : null,
    ].filter(Boolean) as string[];
    return parts.join(' · ');
  }, [notes, isSplitPayment, splitEvaluation.isBalanced, splitEvaluation.diffNote]);

  // Helper to format branch metadata for committed sales
  const getBranchSummaryForItems = (saleItems: SaleItem[]): { branch: AnySaleBranch; branchName: string } => {
    const hasPending = saleItems.some((it) => it.branch === 'pendiente');
    const concreteDistinct = Array.from(
      new Set(
        saleItems
          .filter((it): it is SaleItem & { branch: AnySaleBranch } => it.branch !== 'pendiente')
          .map((it) => it.branch)
      )
    );
    if (concreteDistinct.length === 0) {
      return { branch: defaultBranch, branchName: 'Pendiente de retiro' };
    }
    if (concreteDistinct.length === 1) {
      return {
        branch: concreteDistinct[0],
        branchName: `${BRANCH_LABEL_MAP[concreteDistinct[0]] || 'Sucursal'}${
          hasPending ? ' + Pend.' : ''
        }`,
      };
    }
    return {
      branch: 'total',
      branchName: `Multi-Depósito (${concreteDistinct
        .map((b) => BRANCH_SHORT_MAP[b] || b)
        .join(' + ')})${hasPending ? ' + Pend.' : ''}`,
    };
  };

  // Build PaymentDetails payload cleanly
  const currentPaymentDetails: PaymentDetails = useMemo(() => {
    if (isSplitPayment) {
      return {
        method: 'dividido',
        isSplit: true,
        splits: splits.filter((s) => Number(s.amount) > 0),
        observaciones: paymentMeta.observaciones.trim() || undefined,
      };
    }

    return {
      method: singleMethod,
      isSplit: false,
      chequePlazos: paymentMeta.chequePlazos.trim() || undefined,
      chequeBanco: paymentMeta.chequeBanco.trim() || undefined,
      chequeNumero: paymentMeta.chequeNumero.trim() || undefined,
      transferRef: paymentMeta.transferRef.trim() || undefined,
      mpType: singleMethod === 'mp_qr' ? 'qr' : singleMethod === 'mp_tarjeta' ? 'tarjeta' : undefined,
      mpOperationId: paymentMeta.mpOperationId.trim() || undefined,
      cardBrand: paymentMeta.cardBrand.trim() || undefined,
      cardCoupon: paymentMeta.cardCoupon.trim() || undefined,
      observaciones: paymentMeta.observaciones.trim() || undefined,
    };
  }, [isSplitPayment, splits, singleMethod, paymentMeta]);

  // Build Live Draft Sale for real-time Receipt preview
  const draftSalePreview: Sale = useMemo(() => {
    const now = new Date();
    const saleItems: SaleItem[] = items.map((it) => ({
      tireId: it.tire.id,
      marca: it.tire.marca,
      modelo: it.tire.modelo,
      dimensiones: it.tire.dimensiones,
      indice: it.tire.indice || undefined,
      quantity: it.quantity,
      unitPrice: it.unitPrice,
      subtotal: Math.round(it.quantity * it.unitPrice),
      branch: it.branch,
      priceType: it.priceType,
    }));

    return {
      id: 'draft_preview',
      receiptNumber: nextReceiptNumber || `#VTA-${now.getFullYear()}-BORRADOR`,
      createdAt: now.toISOString(),
      dateDisplay: now.toLocaleDateString('es-AR'),
      timeDisplay: now.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' }),
      clientName: clientName.trim() || 'Consumidor Final',
      clientDoc: clientDoc.trim() || undefined,
      clientPhone: clientPhone.trim() || undefined,
      clientVehicle: clientVehicle.trim() || undefined,
      branch: defaultBranch,
      branchName: 'A definir al confirmar',
      items: saleItems,
      totalUnits,
      subtotalAmount: effectiveSubtotalAmount,
      discountAmount,
      surchargeAmount,
      totalAmount: effectiveTotalAmount,
      paymentDetails: currentPaymentDetails,
      operatorUsername: currentUser.username,
      notes: effectiveSaleNotes || undefined,
      status: 'completada',
      delivered: isDelivered,
      deliveredAt: isDelivered ? now.toISOString() : undefined,
    };
  }, [
    items,
    nextReceiptNumber,
    clientName,
    clientDoc,
    clientPhone,
    clientVehicle,
    defaultBranch,
    totalUnits,
    effectiveSubtotalAmount,
    discountAmount,
    surchargeAmount,
    effectiveTotalAmount,
    currentPaymentDetails,
    currentUser.username,
    effectiveSaleNotes,
    isDelivered,
  ]);

  const resolveAutoPriceForItem = useCallback(
    (tire: Tire) => {
      if (isSplitPayment) {
        return resolveTirePriceForSplit(
          tire,
          splits,
          splitEvaluation.rows,
          estimateMissing,
          singleMethod
        );
      }
      return resolveTirePriceForMethod(tire, singleMethod, estimateMissing);
    },
    [isSplitPayment, splits, splitEvaluation.rows, estimateMissing, singleMethod]
  );

  // Handlers for ItemsEditor (one clean line per tire; depot is chosen after Confirmar)
  const handleAddTire = (tire: Tire, quantity = 1) => {
    setViewedSale(null);
    setFormError(null);

    const resolved = resolveAutoPriceForItem(tire);

    setItems((prev) => {
      const idx = prev.findIndex((it) => it.tire.id === tire.id);
      if (idx >= 0) {
        return prev.map((it, i) =>
          i === idx ? { ...it, quantity: it.quantity + quantity } : it
        );
      }

      return [
        ...prev,
        {
          lineId: makeLineId(),
          tire,
          quantity,
          unitPrice: resolved.price,
          priceType: resolved.priceType,
          priceSource:
            resolved.source === 'estimate'
              ? 'estimate'
              : resolved.source === 'fallback'
              ? 'fallback'
              : 'excel',
          branch: defaultBranch,
        },
      ];
    });
  };

  const handleUpdateQuantity = (lineId: string, quantity: number) => {
    setItems((prev) =>
      prev.map((it) => (it.lineId === lineId ? { ...it, quantity: Math.max(1, quantity) } : it))
    );
  };

  const handleUpdateUnitPrice = (lineId: string, price: number) => {
    const clean = Math.max(0, Math.round(price));
    setItems((prev) =>
      prev.map((it) =>
        it.lineId === lineId
          ? {
              ...it,
              unitPrice: clean,
              customPrice: clean,
              priceType: 'custom',
              priceSource: 'manual',
            }
          : it
      )
    );
  };

  const handleResetLinePrice = (lineId: string) => {
    setItems((prev) =>
      prev.map((it) => {
        if (it.lineId !== lineId) return it;
        const resolved = resolveAutoPriceForItem(it.tire);
        return {
          ...it,
          unitPrice: resolved.price,
          customPrice: undefined,
          priceType: resolved.priceType,
          priceSource:
            resolved.source === 'estimate'
              ? 'estimate'
              : resolved.source === 'fallback'
              ? 'fallback'
              : 'excel',
        };
      })
    );
  };

  const handleRemoveItem = (lineId: string) => {
    const removed = items.find((it) => it.lineId === lineId);
    const next = items.filter((it) => it.lineId !== lineId);
    setItems(next);
    if (removed && !next.some((it) => it.tire.id === removed.tire.id)) {
      onDeselectTire?.(removed.tire.id);
    }
  };

  const handleResyncAllPrices = () => {
    setItems((prev) =>
      prev.map((it) => {
        const resolved = resolveAutoPriceForItem(it.tire);
        return {
          ...it,
          unitPrice: resolved.price,
          customPrice: undefined,
          priceType: resolved.priceType,
          priceSource:
            resolved.source === 'estimate'
              ? 'estimate'
              : resolved.source === 'fallback'
              ? 'fallback'
              : 'excel',
        };
      })
    );
  };

  const handleToggleSplitPayment = (split: boolean) => {
    setIsSplitPayment(split);
    if (split) {
      const hasNonZero = splits.some((s) => s.amount > 0);
      if (!hasNonZero && items.length > 0) {
        const firstMethod: SinglePaymentMethod = singleMethod;
        const secondMethod: SinglePaymentMethod =
          singleMethod !== 'efectivo' && singleMethod !== 'transferencia'
            ? singleMethod
            : 'transferencia';
        const firstRef = getMethodRefTotal(firstMethod);
        const secondRef = getMethodRefTotal(secondMethod);
        const firstAmt = Math.round(firstRef * 0.5);
        const secondAmt =
          firstMethod === secondMethod ? firstRef - firstAmt : Math.round(secondRef * 0.5);
        setSplits([
          { id: 'sp_1', method: firstMethod, amount: firstAmt },
          { id: 'sp_2', method: secondMethod, amount: secondAmt },
        ]);
      }
    }
  };

  const handleResetDraft = () => {
    resetAllSaleOptionsAndDraft([]);
    onDeselectAll?.();
  };

  const handleDuplicateSale = (source: Sale) => {
    const tireMap = new Map(allTires.map((t) => [t.id, t]));
    const reconstructed: SaleItemDraft[] = [];

    for (const sItem of source.items) {
      const catalogTire =
        tireMap.get(sItem.tireId) ||
        allTires.find(
          (t) =>
            t.marca === sItem.marca &&
            t.modelo === sItem.modelo &&
            t.dimensiones === sItem.dimensiones
        );
      if (!catalogTire) continue;

      // Merge identical tires that were previously split across deposits
      const existing = reconstructed.find(
        (r) => r.tire.id === catalogTire.id && r.unitPrice === sItem.unitPrice
      );
      if (existing) {
        existing.quantity += sItem.quantity;
        continue;
      }

      reconstructed.push({
        lineId: makeLineId(),
        tire: catalogTire,
        quantity: sItem.quantity,
        unitPrice: sItem.unitPrice,
        customPrice: sItem.priceType === 'custom' ? sItem.unitPrice : undefined,
        priceType: sItem.priceType || 'contado',
        priceSource: sItem.priceType === 'custom' ? 'manual' : 'excel',
        branch: defaultBranch,
      });
    }

    setViewedSale(null);
    setItems(reconstructed);
    setClientName(source.clientName === 'Consumidor Final' ? '' : source.clientName);
    setClientDoc(source.clientDoc || '');
    setClientPhone(source.clientPhone || '');
    setClientVehicle(source.clientVehicle || '');
    setNotes(source.notes || '');
    setDiscountAmount(source.discountAmount || 0);
    setSurchargeAmount(source.surchargeAmount || 0);

    if (source.paymentDetails.isSplit && source.paymentDetails.splits?.length) {
      setIsSplitPayment(true);
      setSplits(
        source.paymentDetails.splits.map((sp, i) => ({
          ...sp,
          id: `dup_sp_${Date.now()}_${i}`,
        }))
      );
    } else if (source.paymentDetails.method !== 'dividido') {
      setIsSplitPayment(false);
      setSingleMethod(source.paymentDetails.method);
      setPaymentMeta({
        chequePlazos: source.paymentDetails.chequePlazos || '',
        chequeBanco: source.paymentDetails.chequeBanco || '',
        chequeNumero: source.paymentDetails.chequeNumero || '',
        transferRef: source.paymentDetails.transferRef || '',
        mpOperationId: source.paymentDetails.mpOperationId || '',
        cardBrand: source.paymentDetails.cardBrand || '',
        cardCoupon: source.paymentDetails.cardCoupon || '',
        observaciones: source.paymentDetails.observaciones || '',
      });
    }

    setIsAllocationModalOpen(false);
    setIsDelivered(false);
    setFormError(null);
    setStatusBanner({
      type: 'info',
      text: `Se cargó un borrador basado en ${source.receiptNumber}. Al confirmar vas a elegir de qué depósito sale el stock.`,
    });
    setActiveTab('pos');
    setShowClientSubmenu(Boolean(source.clientName && source.clientName !== 'Consumidor Final'));
  };

  // Validate & Confirm Sale (opens post-confirm stock allocation modal)
  const splitHasMismatch = isSplitPayment && !splitEvaluation.isBalanced;
  const zeroPricedItems = items.filter((it) => it.unitPrice <= 0);

  const canConfirmSale =
    items.length > 0 &&
    effectiveTotalAmount > 0 &&
    (!isSplitPayment || splitEvaluation.splitsSum > 0) &&
    zeroPricedItems.length === 0 &&
    !isSubmitting;

  // Deterministic fingerprint of the current draft so PDF download status resets if user edits items/client/payment
  const currentDraftSignature = useMemo(
    () =>
      JSON.stringify({
        items: items.map((it) => ({
          id: it.tire.id,
          q: it.quantity,
          p: it.unitPrice,
        })),
        clientName: clientName.trim(),
        clientDoc: clientDoc.trim(),
        clientPhone: clientPhone.trim(),
        clientVehicle: clientVehicle.trim(),
        notes: notes.trim(),
        discountAmount,
        surchargeAmount,
        delivered: isDelivered,
        payment: currentPaymentDetails,
      }),
    [
      items,
      clientName,
      clientDoc,
      clientPhone,
      clientVehicle,
      notes,
      discountAmount,
      surchargeAmount,
      isDelivered,
      currentPaymentDetails,
    ]
  );

  const activeDocKey = viewedSale ? `sale:${viewedSale.id}` : `draft:${currentDraftSignature}`;
  const hasDownloadedCurrentPdf = downloadedPdfKey === activeDocKey;
  const hasDownloadedCurrentPng = downloadedPngKey === activeDocKey;

  const validateDraftForCheckout = (): string | null => {
    if (items.length === 0) {
      return 'Agregá al menos un neumático al detalle de la venta.';
    }
    if (zeroPricedItems.length > 0) {
      return `Hay ${zeroPricedItems.length} ítem(s) con precio $0. Cargá el precio manual o activá el cálculo automático.`;
    }
    if (isSplitPayment && splitEvaluation.splitsSum <= 0) {
      return 'Ingresá al menos un monto mayor a $0 en el pago dividido.';
    }
    return null;
  };

  const handleOpenAllocationStep = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setFormError(null);

    const validationError = validateDraftForCheckout();
    if (validationError) {
      setFormError(validationError);
      return;
    }

    setIsAllocationModalOpen(true);
  };

  const handleFinalizeSaleWithAllocations = async (
    allocatedItems: SaleItem[],
    allowShortage: boolean,
    deliveredFlag?: boolean
  ) => {
    setFormError(null);
    const effectiveDelivered = deliveredFlag !== undefined ? deliveredFlag : isDelivered;
    const pdfAlreadyDownloadedForDraft =
      downloadedPdfKey === `draft:${currentDraftSignature}`;

    const branchInfo = getBranchSummaryForItems(allocatedItems);
    const now = new Date();
    const salePayload: Sale = {
      id: `vta_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      receiptNumber: nextReceiptNumber || `#VTA-${now.getFullYear()}-0001`,
      createdAt: now.toISOString(),
      dateDisplay: now.toLocaleDateString('es-AR'),
      timeDisplay: now.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' }),
      clientName: clientName.trim() || 'Consumidor Final',
      clientDoc: clientDoc.trim() || undefined,
      clientPhone: clientPhone.trim() || undefined,
      clientVehicle: clientVehicle.trim() || undefined,
      branch: branchInfo.branch,
      branchName: branchInfo.branchName,
      items: allocatedItems,
      totalUnits,
      subtotalAmount: effectiveSubtotalAmount,
      discountAmount,
      surchargeAmount,
      totalAmount: effectiveTotalAmount,
      paymentDetails: currentPaymentDetails,
      operatorUsername: currentUser.username,
      notes: effectiveSaleNotes || undefined,
      status: 'completada',
      delivered: effectiveDelivered,
      deliveredAt: effectiveDelivered ? now.toISOString() : undefined,
      shiftId: activeShift?.id,
      allowStockShortage:
        Boolean(commercialConfig.salesSettings?.allowNegativeStock) || allowShortage,
    };

    setIsSubmitting(true);
    try {
      const committedSale = await onConfirmSale(salePayload);
      setIsAllocationModalOpen(false);
      setViewedSale(committedSale);
      setItems([]);
      setIsDelivered(false);
      onDeselectAll?.();

      let autoDownloadedPdf = false;
      if (!pdfAlreadyDownloadedForDraft) {
        try {
          await exportSaleVectorPdf(committedSale, commercialConfig.businessInfo);
          autoDownloadedPdf = true;
          setDownloadedPdfKey(`sale:${committedSale.id}`);
        } catch {
          // Do not block confirmed sale if automatic PDF export fails
        }
      } else {
        setDownloadedPdfKey(`sale:${committedSale.id}`);
      }

      const pendingUnitsCommitted = committedSale.items
        .filter((it) => it.branch === 'pendiente')
        .reduce((acc, it) => acc + it.quantity, 0);
      const deductedUnitsCommitted = Math.max(0, committedSale.totalUnits - pendingUnitsCommitted);
      const summaryParts = [
        deductedUnitsCommitted > 0 ? `${deductedUnitsCommitted} u. descontadas` : null,
        pendingUnitsCommitted > 0 ? `${pendingUnitsCommitted} u. pendientes de retiro` : null,
      ].filter(Boolean);
      const summaryText =
        summaryParts.length > 0 ? summaryParts.join(' · ') : `${committedSale.totalUnits} u.`;

      setStatusBanner({
        type: 'success',
        text: autoDownloadedPdf
          ? `Venta ${committedSale.receiptNumber} confirmada (${summaryText}) · PDF descargado automáticamente.`
          : `Venta ${committedSale.receiptNumber} confirmada (${summaryText}).`,
      });
      await refreshServerContext();
      scrollContainerRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err: any) {
      setIsAllocationModalOpen(false);
      setFormError(err?.message || 'No se pudo registrar la venta en el servidor.');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Cancel sale handler passed to History
  const handleCancelSaleFromHistory = async (saleId: string, reason?: string) => {
    await onCancelSale(saleId, reason);
    await refreshServerContext();
    if (viewedSale?.id === saleId) {
      setViewedSale((prev) =>
        prev
          ? {
              ...prev,
              status: 'anulada',
              cancelReason: reason,
              cancelledAt: new Date().toISOString(),
              cancelledBy: currentUser.username,
            }
          : null
      );
    }
  };

  // Toggle "Entregados" delivery status from workspace banner or history
  const handleToggleDeliveryFromWorkspace = async (saleId: string, delivered: boolean) => {
    if (!onToggleSaleDelivery) return;
    setIsTogglingViewedDelivery(true);
    try {
      const updated = await onToggleSaleDelivery(saleId, delivered);
      if (viewedSale?.id === saleId) {
        setViewedSale(updated);
      }
      setStatusBanner({
        type: updated.delivered ? 'success' : 'info',
        text: updated.delivered
          ? `${updated.receiptNumber} marcado como ENTREGADOS.`
          : `${updated.receiptNumber} marcado como pendiente de retiro.`,
      });
    } catch (err: any) {
      setStatusBanner({
        type: 'error',
        text: err?.message || 'No se pudo actualizar el estado de entrega.',
      });
    } finally {
      setIsTogglingViewedDelivery(false);
    }
  };

  // Cash Register handlers
  const handleOpenShift = async (params: {
    initialCash: number;
    branch: 'local' | 'santaRosa' | 'america' | 'all';
    notes?: string;
  }) => {
    const res = await openCashShiftInDb(params);
    setActiveShift(res.shift);
    setShifts(res.shifts);
    setStatusBanner({
      type: 'success',
      text: `Caja abierta con ${formatCurrency(res.shift.initialCash)}.`,
    });
  };

  const handleCloseShift = async (params: {
    shiftId: string;
    actualCash: number;
    notes?: string;
  }) => {
    const res = await closeCashShiftInDb(params);
    setActiveShift(null);
    setShifts(res.shifts);
    setStatusBanner({
      type: 'info',
      text: `Turno cerrado. Diferencia registrada: ${formatCurrency(res.shift.difference ?? 0)}.`,
    });
  };

  if (!isOpen) return null;

  const installmentNote = !isSplitPayment ? getInstallmentSummary(singleMethod, totalAmount) : null;
  const hasCustomClientData = Boolean(
    clientName.trim() || clientDoc.trim() || clientPhone.trim() || clientVehicle.trim()
  );

  const clientSummaryParts = [
    clientName.trim() || 'Consumidor Final',
    clientVehicle.trim() || null,
    notes.trim() ? 'Con observaciones' : null,
    isDelivered ? 'Entregados' : null,
  ].filter(Boolean);

  const content = (
    <div
      className={`@container flex flex-col bg-slate-100 text-slate-900 ${
        inline
          ? 'flex-1 min-h-0 h-full border-0 sm:border sm:border-slate-200'
          : 'w-full sm:max-w-[1280px] h-[100dvh] sm:h-[92dvh] sm:rounded-2xl border-0 sm:border sm:border-slate-300 shadow-2xl'
      } overflow-hidden`}
    >
      {/* Clean, Minimal Top Header */}
      <header className="bg-slate-900 text-white px-3 sm:px-5 py-2.5 flex items-center justify-between gap-2 shrink-0">
        <div className="hidden @3xl:flex items-center gap-3 min-w-0">
          <h2 className="text-base font-bold tracking-tight whitespace-nowrap shrink-0">
            Ventas
          </h2>
          <button
            type="button"
            onClick={() => setActiveTab('cash')}
            className={`text-xs font-medium px-2.5 py-1 rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
              activeShift
                ? 'bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25'
                : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
            }`}
          >
            {activeShift
              ? `Caja abierta · ${formatCurrency(activeShift.expectedCash)}`
              : 'Caja cerrada'}
          </button>
        </div>

        <div className="flex items-center justify-between @3xl:justify-end gap-2 w-full @3xl:w-auto min-w-0">
          <div
            role="tablist"
            aria-label="Secciones de ventas"
            className="grid grid-cols-3 @3xl:inline-flex flex-1 @3xl:flex-initial bg-slate-800 rounded-lg p-0.5 min-w-0"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'pos'}
              onClick={() => setActiveTab('pos')}
              className={`min-h-[36px] @3xl:min-h-[32px] px-2.5 @sm:px-3.5 rounded-md text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap min-w-0 ${
                activeTab === 'pos'
                  ? 'bg-emerald-600 text-white'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Receipt className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">Venta</span>
              {totalUnits > 0 && !viewedSale && (
                <span className="font-mono text-[11px] opacity-90 tabular-nums shrink-0">
                  {totalUnits}
                </span>
              )}
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'history'}
              onClick={() => setActiveTab('history')}
              className={`min-h-[36px] @3xl:min-h-[32px] px-2.5 @sm:px-3.5 rounded-md text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap min-w-0 ${
                activeTab === 'history'
                  ? 'bg-sky-600 text-white'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <History className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">Historial</span>
              {salesHistory.length > 0 && (
                <span className="font-mono text-[11px] opacity-90 tabular-nums shrink-0">
                  {salesHistory.length}
                </span>
              )}
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'cash'}
              onClick={() => setActiveTab('cash')}
              className={`min-h-[36px] @3xl:min-h-[32px] px-2.5 @sm:px-3.5 rounded-md text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap min-w-0 ${
                activeTab === 'cash'
                  ? 'bg-indigo-600 text-white'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Wallet className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">Caja</span>
            </button>
          </div>

          {inline && onBackToProducts && (
            <button
              type="button"
              onClick={() => {
                if (!viewedSale) {
                  resetAllSaleOptionsAndDraft([]);
                }
                onBackToProducts();
              }}
              className="min-h-[36px] px-3 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 hover:text-white flex items-center justify-center gap-1.5 cursor-pointer shrink-0 font-semibold text-xs whitespace-nowrap transition-colors"
              title="Volver al Stock"
            >
              <ArrowLeft className="w-4 h-4" />
              <span className="hidden @sm:inline">Stock</span>
            </button>
          )}

          {!inline && onClose && (
            <button
              type="button"
              onClick={handleClose}
              className="min-w-[36px] min-h-[36px] rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white flex items-center justify-center cursor-pointer shrink-0 transition-colors"
              aria-label="Cerrar módulo de ventas"
              title="Cerrar (Esc)"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>
      </header>

      {/* Inline Feedback Banner */}
      {statusBanner && (
        <div
          className={`px-4 py-2 text-xs font-semibold border-b flex items-center justify-between gap-2 shrink-0 ${
            statusBanner.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : statusBanner.type === 'error'
              ? 'bg-rose-50 border-rose-200 text-rose-900'
              : 'bg-sky-50 border-sky-200 text-sky-900'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span className="line-clamp-2 @sm:truncate">{statusBanner.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setStatusBanner(null)}
            className="min-w-[30px] min-h-[30px] rounded-md flex items-center justify-center hover:bg-black/5 cursor-pointer shrink-0"
            aria-label="Cerrar aviso"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Main Scrollable Workspace */}
      <div
        ref={scrollContainerRef}
        className="flex-1 min-h-0 overflow-y-auto p-3 sm:p-5"
      >
        {activeTab === 'pos' ? (
          viewedSale ? (
            /* COMMITTED / INSPECTED RECEIPT VIEW */
            <div className="max-w-3xl mx-auto space-y-4">
              <div className="bg-white border border-slate-200 rounded-xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-2xs">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <strong className="text-sm font-bold text-slate-900">
                      {viewedSale.receiptNumber}
                    </strong>
                    <span
                      className={`text-xs font-semibold ${
                        viewedSale.status === 'anulada' ? 'text-rose-600' : 'text-emerald-700'
                      }`}
                    >
                      {viewedSale.status === 'anulada' ? 'Anulado' : 'Emitido'}
                    </span>
                  </div>
                  <div className="text-xs text-slate-500 truncate mt-0.5 tabular-nums">
                    {viewedSale.clientName} · {formatCurrency(viewedSale.totalAmount)}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {viewedSale.status !== 'anulada' && onToggleSaleDelivery && (
                    <button
                      type="button"
                      disabled={isTogglingViewedDelivery}
                      onClick={() =>
                        handleToggleDeliveryFromWorkspace(viewedSale.id, !viewedSale.delivered)
                      }
                      aria-pressed={Boolean(viewedSale.delivered)}
                      className={`min-h-[38px] px-3 rounded-lg border text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap disabled:opacity-60 transition-colors ${
                        viewedSale.delivered
                          ? 'bg-emerald-50 border-emerald-300 text-emerald-800 hover:bg-emerald-100'
                          : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      <PackageCheck className="w-3.5 h-3.5 shrink-0" />
                      <span>{viewedSale.delivered ? 'Entregados' : 'Marcar entregado'}</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => handleDuplicateSale(viewedSale)}
                    className="min-h-[38px] px-3 rounded-lg bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-700 text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <CopyPlus className="w-3.5 h-3.5" />
                    <span>Duplicar</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleResetDraft}
                    className="min-h-[38px] px-3.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Nueva venta</span>
                  </button>
                </div>
              </div>

              <SaleReceiptView
                sale={viewedSale}
                isDraft={false}
                businessInfo={commercialConfig.businessInfo}
                previewContainerClassName="md:h-[calc(100dvh-250px)] md:min-h-[520px]"
                onError={(msg) => setStatusBanner({ type: 'error', text: msg })}
                onPdfDownloaded={() => setDownloadedPdfKey(activeDocKey)}
                onPngDownloaded={() => setDownloadedPngKey(activeDocKey)}
              />
            </div>
          ) : (
            /* STEP 1: CLEAN SINGLE-COLUMN POS EDITOR */
            <div className="max-w-4xl mx-auto space-y-4">
              {/* Quiet 2-Step Context Bar */}
              <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                <div className="flex items-center gap-2 text-xs">
                  <span className="font-bold text-slate-900">1. Armar venta</span>
                  <span className="text-slate-300" aria-hidden="true">
                    →
                  </span>
                  <span className="text-slate-500">2. Vista previa, stock y descarga</span>
                </div>

                {!activeShift && (
                  <button
                    type="button"
                    onClick={() => setActiveTab('cash')}
                    className="text-xs font-semibold text-amber-800 hover:text-amber-950 flex items-center gap-1 cursor-pointer"
                  >
                    <Lock className="w-3.5 h-3.5 text-amber-600" />
                    <span>Caja cerrada · Abrir</span>
                  </button>
                )}
              </div>

              {/* Primary Card 1: Tires */}
              <SaleItemsEditor
                items={items}
                allTires={allTires}
                paymentMethod={activePaymentMethod}
                estimateMissing={estimateMissing}
                onToggleEstimateMissing={() => setEstimateMissing((v) => !v)}
                onResyncAllPrices={handleResyncAllPrices}
                onAddTire={handleAddTire}
                onUpdateQuantity={handleUpdateQuantity}
                onUpdateUnitPrice={handleUpdateUnitPrice}
                onResetLinePrice={handleResetLinePrice}
                onRemoveItem={handleRemoveItem}
              />

              {/* Primary Card 2: Payment Method */}
              <SalePaymentPanel
                subtotalAmount={subtotalAmount}
                discountAmount={discountAmount}
                surchargeAmount={surchargeAmount}
                totalAmount={totalAmount}
                onChangeDiscount={setDiscountAmount}
                onChangeSurcharge={setSurchargeAmount}
                isSplitPayment={isSplitPayment}
                onToggleSplitPayment={handleToggleSplitPayment}
                singleMethod={singleMethod}
                onSelectSingleMethod={(m) => {
                  setViewedSale(null);
                  setSingleMethod(m);
                  if (m !== singleMethod) {
                    const secondMethod: SinglePaymentMethod =
                      m !== 'efectivo' && m !== 'transferencia' ? m : 'transferencia';
                    setSplits([
                      { id: 'sp_init_1', method: m, amount: 0 },
                      { id: 'sp_init_2', method: secondMethod, amount: 0 },
                    ]);
                  }
                }}
                paymentMeta={paymentMeta}
                onChangePaymentMeta={(patch) =>
                  setPaymentMeta((prev) => ({ ...prev, ...patch }))
                }
                splits={splits}
                onChangeSplits={setSplits}
                splitEvaluation={splitEvaluation}
                getMethodRefTotal={getMethodRefTotal}
              />

              {/* Collapsible Submenu: Client, Notes & Delivery (Hidden by default) */}
              <section className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-2xs">
                <button
                  type="button"
                  onClick={() => setShowClientSubmenu((v) => !v)}
                  aria-expanded={showClientSubmenu}
                  className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-slate-50 cursor-pointer transition-colors"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div
                      className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                        hasCustomClientData || notes.trim() || isDelivered
                          ? 'bg-sky-100 text-sky-700'
                          : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      <User className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-slate-900">
                        Cliente y entrega{' '}
                        <span className="font-normal text-xs text-slate-400">(opcional)</span>
                      </div>
                      <div className="text-xs text-slate-500 truncate">
                        {clientSummaryParts.join(' · ')}
                      </div>
                    </div>
                  </div>
                  <ChevronDown
                    className={`w-4 h-4 text-slate-400 shrink-0 transition-transform ${
                      showClientSubmenu ? 'rotate-180' : ''
                    }`}
                  />
                </button>

                {showClientSubmenu && (
                  <div className="px-4 pb-4 pt-2 border-t border-slate-100 space-y-3 bg-slate-50/40">
                    <div className="grid grid-cols-1 @sm:grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                          Nombre o razón social
                        </label>
                        <input
                          type="text"
                          value={clientName}
                          onChange={(e) => {
                            setViewedSale(null);
                            setClientName(e.target.value);
                          }}
                          placeholder="Consumidor Final"
                          className="w-full min-h-[38px] bg-white border border-slate-200 focus:border-sky-500 rounded-lg px-3 text-xs font-medium outline-hidden"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                          DNI / CUIT
                        </label>
                        <input
                          type="text"
                          value={clientDoc}
                          onChange={(e) => {
                            setViewedSale(null);
                            setClientDoc(e.target.value);
                          }}
                          placeholder="Ej. 30-71234567-8"
                          className="w-full min-h-[38px] bg-white border border-slate-200 focus:border-sky-500 rounded-lg px-3 text-xs font-mono outline-hidden"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                          Teléfono / WhatsApp
                        </label>
                        <input
                          type="tel"
                          inputMode="tel"
                          value={clientPhone}
                          onChange={(e) => {
                            setViewedSale(null);
                            setClientPhone(e.target.value);
                          }}
                          placeholder="Ej. 2954 55-6677"
                          className="w-full min-h-[38px] bg-white border border-slate-200 focus:border-sky-500 rounded-lg px-3 text-xs font-mono outline-hidden"
                        />
                      </div>

                      <div>
                        <label className="flex items-center gap-1 text-[11px] font-semibold text-slate-600 mb-1">
                          <Car className="w-3 h-3 text-slate-400" />
                          <span>Vehículo / patente</span>
                        </label>
                        <input
                          type="text"
                          value={clientVehicle}
                          onChange={(e) => {
                            setViewedSale(null);
                            setClientVehicle(e.target.value);
                          }}
                          placeholder="Ej. Hilux AB123CD"
                          className="w-full min-h-[38px] bg-white border border-slate-200 focus:border-sky-500 rounded-lg px-3 text-xs font-medium outline-hidden"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Observaciones para el comprobante
                      </label>
                      <input
                        type="text"
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                        placeholder="Ej. Retira mañana, incluye alineación..."
                        className="w-full min-h-[38px] bg-white border border-slate-200 focus:border-sky-500 rounded-lg px-3 text-xs font-medium outline-hidden"
                      />
                    </div>

                    <div className="flex items-center justify-between gap-3 pt-1">
                      <div className="flex items-center gap-2 text-xs text-slate-700 font-semibold">
                        <PackageCheck
                          className={`w-4 h-4 ${
                            isDelivered ? 'text-emerald-600' : 'text-slate-400'
                          }`}
                        />
                        <span>Marcar neumáticos como entregados</span>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={isDelivered}
                        onClick={() => {
                          setViewedSale(null);
                          setIsDelivered((prev) => !prev);
                        }}
                        className={`min-h-[32px] px-3 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                          isDelivered
                            ? 'bg-emerald-600 text-white'
                            : 'bg-white border border-slate-300 text-slate-600 hover:bg-slate-100'
                        }`}
                      >
                        {isDelivered ? 'Sí, entregados' : 'No (pendiente)'}
                      </button>
                    </div>
                  </div>
                )}
              </section>

              {/* Inline Errors (shown only when relevant) */}
              {formError && (
                <div className="bg-rose-50 border border-rose-200 rounded-xl px-3.5 py-2.5 text-xs font-semibold text-rose-800 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
                  <span>{formError}</span>
                </div>
              )}

              {zeroPricedItems.length > 0 && (
                <div className="bg-amber-50 border border-amber-200 rounded-xl px-3.5 py-2.5 text-xs text-amber-900">
                  Hay <strong>{zeroPricedItems.length}</strong> neumático(s) con precio $0 para{' '}
                  <strong>{PAYMENT_LABEL_MAP[activePaymentMethod]}</strong>. Editá el precio o activá
                  el cálculo automático en <strong>Precios</strong>.
                </div>
              )}
            </div>
          )
        ) : activeTab === 'history' ? (
          <SaleHistoryPanel
            sales={salesHistory}
            forcedStatusFilterRequest={historyFilterRequest}
            onViewSale={(sale) => {
              setViewedSale(sale);
              setActiveTab('pos');
            }}
            onDuplicateSale={handleDuplicateSale}
            onCancelSale={handleCancelSaleFromHistory}
            onToggleSaleDelivery={
              onToggleSaleDelivery ? handleToggleDeliveryFromWorkspace : undefined
            }
            onStartNewSale={() => {
              handleResetDraft();
              setActiveTab('pos');
            }}
          />
        ) : (
          <CashRegisterPanel
            shifts={shifts}
            activeShift={activeShift}
            suggestedInitialCash={commercialConfig.salesSettings?.suggestedInitialCash ?? 50000}
            operatorUsername={currentUser.username}
            onOpenShift={handleOpenShift}
            onCloseShift={handleCloseShift}
          />
        )}
      </div>

      {/* Clean Unified Bottom Action Dock (Step 1 only) */}
      {activeTab === 'pos' && !viewedSale && (
        <div className="shrink-0 bg-white border-t border-slate-200 px-3 sm:px-5 py-2.5 pb-safe shadow-[0_-4px_20px_rgba(15,23,42,0.06)]">
          <div className="max-w-4xl mx-auto flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-[11px] font-medium text-slate-500 truncate tabular-nums">
                {totalUnits} {totalUnits === 1 ? 'unidad' : 'unidades'} ·{' '}
                {PAYMENT_LABEL_MAP[activePaymentMethod]}
                {installmentNote ? ` · ${installmentNote}` : ''}
                {splitHasMismatch && (
                  <span className="ml-1.5 font-bold text-amber-700">
                    ·{' '}
                    {splitEvaluation.diffAmount < 0
                      ? `Falta ${formatCurrency(Math.abs(splitEvaluation.diffAmount))}`
                      : `Excede ${formatCurrency(Math.abs(splitEvaluation.diffAmount))}`}{' '}
                    (se anotará)
                  </span>
                )}
              </div>
              <div className="font-mono font-extrabold text-xl sm:text-2xl text-emerald-700 tabular-nums leading-tight">
                {formatCurrency(effectiveTotalAmount)}
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {items.length > 0 && (
                <button
                  type="button"
                  onClick={handleResetDraft}
                  disabled={isSubmitting}
                  className="min-h-[44px] w-[44px] sm:w-auto sm:px-3 rounded-xl bg-slate-100 hover:bg-rose-50 text-slate-500 hover:text-rose-600 flex items-center justify-center gap-1.5 text-xs font-semibold cursor-pointer transition-colors"
                  title="Vaciar venta"
                  aria-label="Vaciar venta"
                >
                  <Trash2 className="w-4 h-4" />
                  <span className="hidden sm:inline">Limpiar</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => handleOpenAllocationStep()}
                disabled={!canConfirmSale}
                className="min-h-[46px] px-4 sm:px-6 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-200 disabled:text-slate-400 disabled:cursor-not-allowed text-white font-bold text-xs sm:text-sm flex items-center justify-center gap-2 cursor-pointer transition-colors whitespace-nowrap shadow-xs"
              >
                <span className="sm:hidden">Siguiente</span>
                <span className="hidden sm:inline">Continuar: Vista Previa y Stock</span>
                <ArrowRight className="w-4 h-4 shrink-0" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Step 2: Receipt Preview + Stock Deduction + PDF (A4 2× A5) / Image Download */}
      <SaleStockAllocationModal
        isOpen={isAllocationModalOpen}
        items={items}
        draftSale={draftSalePreview}
        businessInfo={commercialConfig.businessInfo}
        receiptNumber={nextReceiptNumber || `#VTA-${new Date().getFullYear()}-0001`}
        defaultBranch={defaultBranch}
        allowNegativeStock={Boolean(commercialConfig.salesSettings?.allowNegativeStock)}
        isSubmitting={isSubmitting}
        isDelivered={isDelivered}
        onChangeDelivered={(val) => {
          setViewedSale(null);
          setIsDelivered(val);
        }}
        hasDownloadedPdf={hasDownloadedCurrentPdf}
        hasDownloadedPng={hasDownloadedCurrentPng}
        onPdfDownloaded={() => setDownloadedPdfKey(activeDocKey)}
        onPngDownloaded={() => setDownloadedPngKey(activeDocKey)}
        onError={(msg) => setStatusBanner({ type: 'error', text: msg })}
        onClose={() => setIsAllocationModalOpen(false)}
        onConfirm={handleFinalizeSaleWithAllocations}
      />
    </div>
  );

  if (inline) {
    return content;
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-[2px] flex items-center justify-center p-0 sm:p-4 animate-fadeIn"
      role="dialog"
      aria-modal="true"
      aria-label="Módulo de Ventas y Caja"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isSubmitting && !isAllocationModalOpen && onClose) {
          handleClose();
        }
      }}
    >
      {content}
    </div>
  );
};
