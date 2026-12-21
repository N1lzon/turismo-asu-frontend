// Formatea metros como "3,2 km". Coma decimal salvo en inglés.
export function formatKm(meters, language) {
  if (meters == null) return null;
  const km = (meters / 1000).toFixed(1);
  return `${language === 'en' ? km : km.replace('.', ',')} km`;
}

// Distancia corta: "350 m" o "2,4 km"
export function formatShortDistance(meters, language) {
  if (meters == null) return null;
  return meters < 1000 ? `${Math.round(meters)} m` : formatKm(meters, language);
}

// Formatea segundos como "8 min" o "1 h 25 min"
export function formatDuration(seconds, t) {
  if (seconds == null) return null;
  const minutes = Math.max(1, Math.round(seconds / 60));
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  const text = minutes < 60
    ? t('duration_min', { m: minutes })
    : m === 0 ? t('duration_h', { h }) : t('duration_h_min', { h, m });
  // Espacios no separables: en Android el texto a veces se parte en el espacio
  // y la unidad ("min") queda en una segunda línea invisible
  return text.replace(/ /g, ' ');
}

// Dominio legible de una URL: "https://www.ejemplo.com.py/menu" -> "ejemplo.com.py"
export function formatDomain(url) {
  if (!url) return null;
  return url.replace(/^[a-z]+:\/\//i, '').replace(/^www\./i, '').split(/[/?#]/)[0] || url;
}

// URL abrible: el backend a veces guarda la web sin protocolo
export function toAbsoluteUrl(url) {
  if (!url) return null;
  return /^[a-z]+:\/\//i.test(url) ? url : `https://${url}`;
}
