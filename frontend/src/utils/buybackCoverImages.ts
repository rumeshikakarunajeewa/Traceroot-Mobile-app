import { ImageSourcePropType } from 'react-native';

export type SuppliedCoverKey =
  | 'seeds'
  | 'fertilizer'
  | 'pesticides'
  | 'fungicide'
  | 'compost';

export const SUPPLIED_CATEGORY_LABELS: Record<SuppliedCoverKey, string> = {
  seeds: 'Seeds',
  fertilizer: 'Fertilizer',
  pesticides: 'Pesticides',
  fungicide: 'Fungicide',
  compost: 'Compost',
};

export const SUPPLIED_CATEGORY_IMAGES: Record<SuppliedCoverKey, ImageSourcePropType> = {
  seeds: require('../../assets/images/buyback_cover_seeds.jpg'),
  fertilizer: require('../../assets/images/buyback_cover_fertilizer.jpg'),
  pesticides: require('../../assets/images/buyback_cover_pesticides.jpg'),
  fungicide: require('../../assets/images/buyback_cover_fungicide.jpg'),
  compost: require('../../assets/images/buyback_cover_compost.jpg'),
};

export function normalizeSuppliedCategoryKey(label?: string): SuppliedCoverKey | null {
  const lower = (label || '').trim().toLowerCase();
  if (!lower) return null;
  if (lower === 'seeds' || lower.includes('seed')) return 'seeds';
  if (lower === 'fertilizer' || lower.includes('fert') || lower.includes('npk')) {
    return 'fertilizer';
  }
  if (lower === 'pesticides' || lower.includes('pesticide') || lower.includes('bio')) {
    return 'pesticides';
  }
  if (lower === 'fungicide' || lower.includes('fungi')) return 'fungicide';
  if (lower === 'compost' || lower.includes('compost') || lower.includes('humus')) {
    return 'compost';
  }
  return null;
}

export function inferSuppliedCoverKey(
  includedInputs?: string[],
  coverImageKey?: string
): SuppliedCoverKey {
  const explicitKey = normalizeSuppliedCategoryKey(coverImageKey);
  if (explicitKey) return explicitKey;

  if (Array.isArray(includedInputs)) {
    for (const input of includedInputs) {
      const matched = normalizeSuppliedCategoryKey(input);
      if (matched) return matched;
    }
  }

  return 'seeds';
}

export function getBuybackProgramImageSource(program: {
  includedInputs?: string[];
  coverImageKey?: string;
}): ImageSourcePropType {
  const key = inferSuppliedCoverKey(program.includedInputs, program.coverImageKey);
  return SUPPLIED_CATEGORY_IMAGES[key];
}
