import type { Tire, TireSegment } from '../types.ts';

/**
 * Determina de forma determinística si un neumático pertenece al catálogo de
 * Calle (Auto / SUV / Pickup / Utilitario liviano) o de Camión / Transporte Pesado.
 */
export function inferTireSegment(
  tire: Partial<Tire> | {
    segmento?: TireSegment;
    categoria?: string;
    dimensiones?: string;
    rodado?: string;
    modelo?: string;
    descripcion?: string;
    origen?: string;
    marca?: string;
    extendedPrices?: Tire['extendedPrices'];
  }
): TireSegment {
  if (tire.segmento === 'camion' || tire.segmento === 'calle') {
    return tire.segmento;
  }

  const cat = String(tire.categoria || '').toLowerCase();
  if (cat.includes('camion') || cat.includes('camión') || cat.includes('pesado') || cat.includes('tbr')) {
    return 'camion';
  }

  const dim = String(tire.dimensiones || '').toUpperCase().replace(/\s+/g, ' ').trim();
  const rod = String(tire.rodado || '').toUpperCase().trim();
  const text = `${dim} ${tire.modelo || ''} ${tire.descripcion || ''} ${tire.marca || ''} ${tire.origen || ''} ${tire.extendedPrices?.traccion || ''}`.toUpperCase();

  // Rims and compound patterns typical of truck / TBR / commercial heavy duty
  if (
    /\bR?\s*(17\.5|19\.5|20|22\.5|24\.5)\b/.test(dim) ||
    /\bR?(17\.5|19\.5|20|22\.5|24\.5)\b/.test(rod) ||
    /\b215\/75\s*(?:\/|R)?\s*22(?:[.,]5)?\b/.test(dim) ||
    /\b(?:215|235|255|275|295|315|385|425)\/(?:70|75|80|65|55)\s*R?\s*(?:17\.5|19\.5|22(?:\.5)?)\b/.test(dim) ||
    /\b(?:11|12|13)\s*R\s*22(?:[.,]5)?\b/.test(dim) ||
    /\b7[.,]50\s*[*xX\-R]?\s*16\b/.test(dim) ||
    /\b(?:275|295|315)\s*(?:LISA|TACO)\b/.test(text) ||
    /\b9\.00\s*R?\s*20\b/.test(dim) ||
    /\b10\.00\s*R?\s*20\b/.test(dim) ||
    /\b11\.00\s*R?\s*20\b/.test(dim) ||
    /\b12\.00\s*R?\s*20\b/.test(dim) ||
    /\b12\.00\s*R?\s*24\b/.test(dim)
  ) {
    return 'camion';
  }

  // Known heavy-truck tire models / descriptors / TBR brands
  if (
    /\b(?:X\s*MULTI|XZE|XDE|XDY|XZY|X\s*WORKS|AGILIS\s*HD|ST250|DR550|DH550|ROUTE\s*CONTROL|TBR|TRACCION|TRACCIÓN|ARRASTRE|LISA\s*DIRECCION|LISA\s*DIRECCIÓN|MIXTA\s*DIRECCION|CAMION|CAMIÓN)\b/i.test(text) ||
    Boolean(tire.extendedPrices?.traccion)
  ) {
    return 'camion';
  }

  // Extended truck check schedules (0/150 to 0/300 or 10/12 cheque payments)
  if (
    tire.extendedPrices?.cheques &&
    (tire.extendedPrices.cheques['0/180'] ||
      tire.extendedPrices.cheques['0/240'] ||
      tire.extendedPrices.cheques['0/300'] ||
      tire.extendedPrices.cheque10Total ||
      tire.extendedPrices.cheque12Total)
  ) {
    return 'camion';
  }

  return 'calle';
}

export function getSegmentLabel(segment: TireSegment): string {
  return segment === 'camion' ? 'Neumáticos de Camión' : 'Neumáticos de Calle';
}
