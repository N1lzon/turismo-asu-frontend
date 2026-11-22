// Categorías de lugares del backend, con el ícono y el color que las identifican
// en tarjetas, marcadores del mapa y placeholders de fotos
export const PLACE_CATEGORIES = [
  { key: 'gastronomia', tKey: 'cat_gastronomy', icon: 'restaurant', color: '#E8611A' },
  { key: 'lugares',     tKey: 'cat_places',     icon: 'business',   color: '#2E9E6A' },
  { key: 'hoteles',     tKey: 'cat_lodging',    icon: 'bed',        color: '#3D7BD9' },
];

const FALLBACK = { key: null, tKey: null, icon: 'location', color: '#8A8A8A' };

export function getCategory(key) {
  return PLACE_CATEGORIES.find((c) => c.key === key) ?? FALLBACK;
}
