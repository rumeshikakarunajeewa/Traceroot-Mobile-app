const cropImageMap: { matches: string[]; url: string }[] = [
  {
    matches: ['tomato'],
    url: 'https://images.unsplash.com/photo-1592924357228-91a4daadcfea?auto=format&fit=crop&w=800&q=80',
  },
  {
    matches: ['cucumber'],
    url: 'https://images.unsplash.com/photo-1449300079323-02e209d9d3a6?auto=format&fit=crop&w=800&q=80',
  },
  {
    matches: ['chilli', 'chili', 'pepper', 'capsicum'],
    url: 'https://images.unsplash.com/photo-1588252303782-cb80119abd6d?auto=format&fit=crop&w=800&q=80',
  },
  {
    matches: ['carrot'],
    url: 'https://images.unsplash.com/photo-1598170845058-32b9d6a5c7c7?auto=format&fit=crop&w=800&q=80',
  },
  {
    matches: ['rice', 'paddy'],
    url: 'https://images.unsplash.com/photo-1536657464919-892534f60d6e?auto=format&fit=crop&w=800&q=80',
  },
  {
    matches: ['cabbage'],
    url: 'https://images.unsplash.com/photo-1598030304671-5aa1d6f21128?auto=format&fit=crop&w=800&q=80',
  },
  {
    matches: ['lettuce', 'spinach', 'kale'],
    url: 'https://images.unsplash.com/photo-1622206151226-18ca2c9ab4a1?auto=format&fit=crop&w=800&q=80',
  },
  {
    matches: ['banana'],
    url: 'https://images.unsplash.com/photo-1571771894821-ce9b6c11b08e?auto=format&fit=crop&w=800&q=80',
  },
  {
    matches: ['broccoli'],
    url: 'https://images.unsplash.com/photo-1459411621453-7b03977f4bfc?auto=format&fit=crop&w=800&q=80',
  },
  {
    matches: ['potato'],
    url: 'https://images.unsplash.com/photo-1518977676601-b53f82aba655?auto=format&fit=crop&w=800&q=80',
  },
];

const genericTomatoImage = 'photo-1592924357228-91a4daadcfea';
const genericProduceImage =
  'https://images.unsplash.com/photo-1595974482597-4b8da8879bc5?auto=format&fit=crop&w=800&q=80';

export function getCropImageUrl(cropName?: string, preferredUrl?: string | null): string {
  const name = cropName?.trim().toLowerCase() || '';
  const cropImage = cropImageMap.find(({ matches }) =>
    matches.some((match) => name.includes(match))
  )?.url;
  const preferredImage = preferredUrl?.trim();
  const isLegacyGenericImage = preferredImage?.includes(genericTomatoImage);

  if (preferredImage && !isLegacyGenericImage) {
    return preferredImage;
  }

  return (
    cropImage ||
    (isLegacyGenericImage ? genericProduceImage : preferredImage) ||
    genericProduceImage
  );
}
