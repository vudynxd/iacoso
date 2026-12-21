import React from 'react';
import { PresupuestoModal } from './PresupuestoModal';
import { Tire } from '../types';

interface PresupuestosModuleProps {
  tires: Tire[];
  selectedTireIds: string[];
  onToggleSelectTire: (id: string) => void;
  onSelectAllVisible: (ids: string[]) => void;
  onDeselectAll: () => void;
  onClearFilters?: () => void;
  onBackToProducts: () => void;
}

export const PresupuestosModule: React.FC<PresupuestosModuleProps> = ({
  tires,
  selectedTireIds,
  onToggleSelectTire,
  onSelectAllVisible,
  onDeselectAll,
  onClearFilters,
  onBackToProducts,
}) => {
  // Convert selected IDs to Tire objects for the PresupuestoModal
  const selectedTires = React.useMemo(() => {
    return tires.filter((t) => selectedTireIds.includes(t.id));
  }, [tires, selectedTireIds]);

  return (
    <div className="flex-1 min-h-0 flex flex-col relative w-full h-full">
      <PresupuestoModal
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
