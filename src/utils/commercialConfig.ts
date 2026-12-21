import { useState, useEffect } from 'react';
import { CommercialConfig } from '../types';

export const DEFAULT_COMMERCIAL_CONFIG: CommercialConfig = {
  rates: {
    pampa4RecargoPercent: 10,
    pampa20Sobre4Percent: 20,
    bna3Percent: 12,
    bna6Percent: 22,
    bna12Percent: 42,
    cheque30Percent: 5,
    cheque60Percent: 10,
    cheque90Percent: 18,
    cheque120Percent: 26,
    menonitaPercent: 7,
    mayoristaDiscountPercent: 15,
    bnaRates: {
      3: 4.85,
      6: 8.40,
      9: 11.76,
      12: 14.95,
      15: 17.01,
      18: 19.77,
      20: 21.53,
    },
  },
  businessInfo: {
    companyName: 'COTTA Neumáticos',
    cuit: '30-71234567-8',
    address: 'Av. San Martín 1420, Santa Rosa, La Pampa',
    phone: '(02954) 43-2100',
    whatsapp: '+54 9 2954 55-6677',
    receiptFooterNote: 'Calidad verificada en neumáticos y colocación. Revisar la presión de inflado cada 15 días.',
  },
  salesSettings: {
    invoicePrefix: 'VTA-',
    defaultBranch: 'local',
    allowNegativeStock: false,
    activePaymentMethods: [
      'efectivo',
      'debito',
      'credito_4_pagos',
      'credito_20_pagos',
      'bna_3_pagos',
      'bna_6_pagos',
      'bna_12_pagos',
      'cheque_30',
      'cheque_60',
      'cheque_90',
      'cheque_120',
      'transferencia',
      'menonita',
    ],
    suggestedInitialCash: 50000,
  },
};

const STORAGE_KEY = 'cotta_commercial_config_v1';
const EVENT_KEY = 'cotta-config-changed';

/**
 * Obtiene la configuración comercial actual desde LocalStorage o los valores predeterminados.
 */
export const getCommercialConfig = (): CommercialConfig => {
  if (typeof localStorage === 'undefined') {
    return DEFAULT_COMMERCIAL_CONFIG;
  }
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_COMMERCIAL_CONFIG;
    const parsed = JSON.parse(raw);
    const mergedBusiness = {
      ...DEFAULT_COMMERCIAL_CONFIG.businessInfo,
      ...(parsed.businessInfo || {}),
    };
    if (/garant[ií]a/i.test(mergedBusiness.receiptFooterNote || '')) {
      mergedBusiness.receiptFooterNote = DEFAULT_COMMERCIAL_CONFIG.businessInfo.receiptFooterNote;
    }
    return {
      rates: {
        ...DEFAULT_COMMERCIAL_CONFIG.rates,
        ...(parsed.rates || {}),
        bnaRates: {
          ...DEFAULT_COMMERCIAL_CONFIG.rates.bnaRates,
          ...(parsed.rates?.bnaRates || {}),
        },
      },
      businessInfo: mergedBusiness,
      salesSettings: { ...DEFAULT_COMMERCIAL_CONFIG.salesSettings, ...(parsed.salesSettings || {}) },
    };
  } catch (e) {
    console.error('Error loading commercial config:', e);
    return DEFAULT_COMMERCIAL_CONFIG;
  }
};

export const saveCommercialConfig = (config: CommercialConfig): void => {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
    window.dispatchEvent(new CustomEvent(EVENT_KEY, { detail: config }));
    const token = localStorage.getItem('cotta_admin_token');
    if (token) {
      fetch('/api/commercial-config', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ config }),
      }).catch(() => {});
    }
  } catch (e) {
    console.error('Error saving commercial config:', e);
  }
};

/**
 * Restaura la configuración comercial a los valores predeterminados.
 */
export const resetCommercialConfig = (): CommercialConfig => {
  saveCommercialConfig(DEFAULT_COMMERCIAL_CONFIG);
  return DEFAULT_COMMERCIAL_CONFIG;
};

/**
 * Hook reactivo para suscribirse a cambios en la configuración comercial en tiempo real.
 */
export const useCommercialConfig = (): [CommercialConfig, (newConfig: CommercialConfig) => void] => {
  const [config, setConfig] = useState<CommercialConfig>(getCommercialConfig);

  useEffect(() => {
    const handleUpdate = () => {
      setConfig(getCommercialConfig());
    };

    window.addEventListener(EVENT_KEY, handleUpdate);
    window.addEventListener('storage', handleUpdate);

    return () => {
      window.removeEventListener(EVENT_KEY, handleUpdate);
      window.removeEventListener('storage', handleUpdate);
    };
  }, []);

  const updateConfig = (newConfig: CommercialConfig) => {
    saveCommercialConfig(newConfig);
    setConfig(newConfig);
  };

  return [config, updateConfig];
};
