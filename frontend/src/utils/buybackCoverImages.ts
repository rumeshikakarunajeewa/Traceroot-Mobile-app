import { ImageSourcePropType } from 'react-native';

export type BuybackCropCategory =
  | 'vegetables'
  | 'fruits'
  | 'spices'
  | 'grains'
  | 'roots';

export const BUYBACK_CROP_CATEGORIES: {
  key: BuybackCropCategory;
  label: string;
}[] = [
  { key: 'vegetables', label: 'Vegetables' },
  { key: 'fruits', label: 'Fruits' },
  { key: 'spices', label: 'Spices' },
  { key: 'grains', label: 'Grains' },
  { key: 'roots', label: 'Roots' },
];

const LOCAL_FALLBACK_IMAGES: Record<BuybackCropCategory, ImageSourcePropType> = {
  vegetables: require('../../assets/images/supplier_tomato_seeds.jpg'),
  fruits: require('../../assets/images/supplier_hero_banner.jpg'),
  spices: require('../../assets/images/supplier_profile_greenhouse.jpg'),
  grains: require('../../assets/images/supplier_seed_sack.jpg'),
  roots: require('../../assets/images/supplier_fertilizer.jpg'),
};

const CATEGORY_DUMMY_URLS: Record<BuybackCropCategory, string> = {
  vegetables:
    'https://images.unsplash.com/photo-1540420773420-3366772f4999?auto=format&fit=crop&w=900&q=80',
  fruits:
    'https://images.unsplash.com/photo-1610832958506-aa56368176cf?auto=format&fit=crop&w=900&q=80',
  spices:
    'https://images.unsplash.com/photo-1596040033229-a9821ebd058d?auto=format&fit=crop&w=900&q=80',
  grains:
    'https://images.unsplash.com/photo-1586201375761-83865001e31c?auto=format&fit=crop&w=900&q=80',
  roots:
    'https://images.unsplash.com/photo-1518977676601-b53f82aba655?auto=format&fit=crop&w=900&q=80',
};

const CROP_KEYWORD_MATCHES: {
  keywords: string[];
  category: BuybackCropCategory;
  coverKey: string;
  imageUrl: string;
}[] = [
  {
    keywords: ['tomato'],
    category: 'vegetables',
    coverKey: 'tomato',
    imageUrl:
      'https://images.unsplash.com/photo-1592924357228-91a4daadcfea?auto=format&fit=crop&w=900&q=80',
  },
  {
    keywords: ['onion', 'shallot', 'garlic'],
    category: 'vegetables',
    coverKey: 'onion',
    imageUrl:
      'https://images.unsplash.com/photo-1618512496248-a07fe83aa8cb?auto=format&fit=crop&w=900&q=80',
  },
  {
    keywords: ['chilli', 'chili', 'pepper', 'capsicum'],
    category: 'spices',
    coverKey: 'chilli',
    imageUrl:
      'https://images.unsplash.com/photo-1588252303782-cb80119abd6d?auto=format&fit=crop&w=900&q=80',
  },
  {
    keywords: ['carrot'],
    category: 'roots',
    coverKey: 'carrot',
    imageUrl:
      'https://images.unsplash.com/photo-1598170845058-32b9d6a5da37?auto=format&fit=crop&w=900&q=80',
  },
  {
    keywords: ['cabbage', 'lettuce', 'spinach', 'kale', 'broccoli', 'leek'],
    category: 'vegetables',
    coverKey: 'leafy',
    imageUrl:
      'https://images.unsplash.com/photo-1598030304671-5aa1d6f21128?auto=format&fit=crop&w=900&q=80',
  },
  {
    keywords: ['cucumber', 'bean', 'okra', 'pumpkin', 'brinjal', 'eggplant', 'gourd'],
    category: 'vegetables',
    coverKey: 'vegetables',
    imageUrl: CATEGORY_DUMMY_URLS.vegetables,
  },
  {
    keywords: ['potato', 'yam', 'cassava', 'manioc', 'beetroot', 'radish', 'ginger', 'turmeric'],
    category: 'roots',
    coverKey: 'roots',
    imageUrl: CATEGORY_DUMMY_URLS.roots,
  },
  {
    keywords: ['rice', 'paddy', 'maize', 'corn', 'millet', 'grain', 'mung', 'cowpea', 'soy', 'lentil'],
    category: 'grains',
    coverKey: 'grains',
    imageUrl: CATEGORY_DUMMY_URLS.grains,
  },
  {
    keywords: ['banana', 'mango', 'papaya', 'pineapple', 'watermelon', 'melon', 'strawberry', 'grape', 'orange', 'lime', 'fruit'],
    category: 'fruits',
    coverKey: 'fruits',
    imageUrl: CATEGORY_DUMMY_URLS.fruits,
  },
  {
    keywords: ['cinnamon', 'cardamom', 'clove', 'nutmeg', 'spice', 'curry', 'coriander', 'cumin'],
    category: 'spices',
    coverKey: 'spices',
    imageUrl: CATEGORY_DUMMY_URLS.spices,
  },
];

export function isBuybackCropCategory(value?: string): value is BuybackCropCategory {
  return (
    value === 'vegetables' ||
    value === 'fruits' ||
    value === 'spices' ||
    value === 'grains' ||
    value === 'roots'
  );
}

export function inferCropCategory(cropName: string, coverImageKey?: string): BuybackCropCategory {
  const lower = (cropName || '').toLowerCase();
  for (const entry of CROP_KEYWORD_MATCHES) {
    if (entry.keywords.some((kw) => lower.includes(kw))) {
      return entry.category;
    }
  }
  if (isBuybackCropCategory(coverImageKey)) {
    return coverImageKey;
  }
  return 'vegetables';
}

export function resolveProgramCoverData(
  cropName: string,
  category?: BuybackCropCategory
): { coverImageKey: string; coverImageUrl: string } {
  const lower = (cropName || '').toLowerCase();
  for (const entry of CROP_KEYWORD_MATCHES) {
    if (entry.keywords.some((kw) => lower.includes(kw))) {
      if (!category || category === entry.category) {
        return {
          coverImageKey: entry.coverKey,
          coverImageUrl: entry.imageUrl,
        };
      }
    }
  }

  const resolvedCategory = category || inferCropCategory(cropName);
  return {
    coverImageKey: resolvedCategory,
    coverImageUrl: CATEGORY_DUMMY_URLS[resolvedCategory],
  };
}

export function getBuybackProgramImageSource(program: {
  cropName?: string;
  coverImageKey?: string;
  coverImageUrl?: string;
}): ImageSourcePropType {
  if (program.coverImageUrl && /^https?:\/\//i.test(program.coverImageUrl)) {
    return { uri: program.coverImageUrl };
  }

  const resolved = resolveProgramCoverData(
    program.cropName || '',
    isBuybackCropCategory(program.coverImageKey) ? program.coverImageKey : undefined
  );
  if (resolved.coverImageUrl) {
    return { uri: resolved.coverImageUrl };
  }

  const fallbackCat = inferCropCategory(program.cropName || '', program.coverImageKey);
  return LOCAL_FALLBACK_IMAGES[fallbackCat];
}

export function getBuybackFallbackSource(
  cropName?: string,
  coverImageKey?: string
): ImageSourcePropType {
  const category = inferCropCategory(cropName || '', coverImageKey);
  return LOCAL_FALLBACK_IMAGES[category];
}
