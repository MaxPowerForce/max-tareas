import type { OptionItem } from '../types/models';
import { argbToCss } from '../utils/utils';

interface OptionChipProps {
  option: OptionItem;
}

/** Etiqueta con color de fondo (categoría o lugar). */
export function OptionChip({ option }: OptionChipProps) {
  return (
    <span
      className="option-chip"
      style={{ backgroundColor: argbToCss(option.color) }}
      title={option.name}
    >
      {option.name}
    </span>
  );
}
