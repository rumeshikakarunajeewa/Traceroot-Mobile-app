export const STAGES = [
  { key: "planting", label: "Planting" },
  { key: "vegetative_growth", label: "Vegetative growth" },
  { key: "flowering", label: "Flowering" },
  { key: "crop_maturity", label: "Crop maturity" },
  { key: "harvesting", label: "Harvesting" },
] as const;

export const STAGE_OPTIONS = [{ value: "", label: "All stages" }, ...STAGES.map((s) => ({ value: s.key, label: s.label }))];

export function osmLink(lat: unknown, lng: unknown): string | null {
  const la = Number(lat);
  const ln = Number(lng);
  if (!Number.isFinite(la) || !Number.isFinite(ln) || (la === 0 && ln === 0)) return null;
  return `https://www.openstreetmap.org/?mlat=${la}&mlon=${ln}#map=16/${la}/${ln}`;
}
