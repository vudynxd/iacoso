import React from 'react';
import { MobileFlyerModal } from './MobileFlyerModal';
import { Tire } from '../types';

interface SharingModuleProps {
  tires: Tire[];
  selectedTireIds: string[];
  onToggleSelectTire: (id: string) => void;
  onSelectAllVisible: (ids: string[]) => void;
  onDeselectAll: () => void;
  onClearFilters?: () => void;
  onBackToProducts: () => void;
  onOpenPresupuesto: () => void;
  onOpenVenta: () => void;
  onOpenMediosDePago: () => void;
  onOpenExcelManager: () => void;
  onOpenStockManager: () => void;
}

export const SharingModule: React.FC<SharingModuleProps> = ({
  tires,
  selectedTireIds,
  onToggleSelectTire,
  onSelectAllVisible,
  onDeselectAll,
  onClearFilters,
  onBackToProducts,
}) => {
  // Convert selected IDs to Tire objects for the MobileFlyerModal
  const selectedTires = React.useMemo(() => {
    return tires.filter((t) => selectedTireIds.includes(t.id));
  }, [tires, selectedTireIds]);

  return (
    <div className="flex-1 min-h-0 flex flex-col relative w-full h-full">
      <MobileFlyerModal
        isOpen={true}
        onClose={onBackToProducts}
        selectedTires={selectedTires}
        onDeselectTire={onToggleSelectTire}
        onDeselectAll={onDeselectAll}
        onClearFilters={onClearFilters}
        inline={true}
        allTires={tires}
        selectedTireIds={selectedTireIds}
        onToggleSelectTire={onToggleSelectTire}
        onSelectAllVisible={onSelectAllVisible}
      />
    </div>
  );
};
