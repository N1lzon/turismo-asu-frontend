// Utilidades compartidas para lugares y eventos (horarios, fotos, distancias)
import { formatShortDistance } from './format';

// Las claves de opening_hours vienen en español desde el backend
const DAYS_ES = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const CLOSED = 'Cerrado';
const ALL_DAY = '24 horas';

// Si el lugar tiene horario cargado, un día que no figura es un día cerrado
// (el backend sólo guarda los días que abre). Sin horario: null, no se sabe.
function hoursForDay(place, dayIndex) {
  const hours = place.opening_hours;
  if (!hours || typeof hours !== 'object' || Object.keys(hours).length === 0) return null;
  return hours[DAYS_ES[dayIndex]]?.trim() || CLOSED;
}

// "HH:MM - HH:MM" -> { open, close } en minutos desde medianoche, o null
function parseRange(hours) {
  const parts = hours?.split('-').map((s) => s.trim());
  if (parts?.length !== 2) return null;
  const toMinutes = (hhmm) => {
    const [h, m] = hhmm.split(':').map(Number);
    return Number.isFinite(h) && Number.isFinite(m) ? h * 60 + m : NaN;
  };
  const open = toMinutes(parts[0]);
  const close = toMinutes(parts[1]);
  return Number.isNaN(open) || Number.isNaN(close) ? null : { open, close };
}

// Un tramo cuyo cierre no es posterior a la apertura termina al día siguiente
const crossesMidnight = (range) => range.close <= range.open;

export function getTodayHours(place) {
  return hoursForDay(place, new Date().getDay());
}

// true/false si se puede determinar, null si no hay datos
export function isOpen(place, now = new Date()) {
  if (!place.opening_hours) return null;
  const day = now.getDay();
  const minutes = now.getHours() * 60 + now.getMinutes();

  // Madrugada dentro del horario de ayer (p. ej. un bar de 18:00 a 02:00)
  const yesterday = parseRange(hoursForDay(place, (day + 6) % 7));
  if (yesterday && crossesMidnight(yesterday) && minutes < yesterday.close) return true;

  const today = hoursForDay(place, day);
  if (today == null) return null;
  if (today === CLOSED) return false;
  if (today === ALL_DAY) return true;

  const range = parseRange(today);
  if (!range) return null;
  if (crossesMidnight(range)) return minutes >= range.open;
  return minutes >= range.open && minutes < range.close;
}

// Texto del horario de hoy listo para mostrar, o null si no hay nada que mostrar
export function formatTodayHours(place, t) {
  const today = getTodayHours(place);
  if (!today || today === CLOSED) return null;
  if (today === ALL_DAY) return t('open_24h');
  return t('hours_range', { h: today });
}

// Horario para las tarjetas: el de hoy si hoy abre (aunque ya haya cerrado o
// todavía no abra); si hoy no abre, el del próximo día que sí, precedido por
// el nombre del día ("Martes: 08:00 - 17:00 hs."). null si no hay datos.
export function formatCardHours(place, t, now = new Date()) {
  const today = now.getDay();
  for (let offset = 0; offset < 7; offset++) {
    const dayIndex = (today + offset) % 7;
    const raw = hoursForDay(place, dayIndex);
    if (offset === 0 && raw == null) return null;
    if (!raw || raw === CLOSED) continue;
    const text = raw === ALL_DAY ? t('open_24h') : t('hours_range', { h: raw });
    return offset === 0 ? text : `${t(`day_${dayIndex}`)}: ${text}`;
  }
  return null;
}

// true si abre las 24 horas los siete días
export function isAlwaysOpen(place) {
  return DAYS_ES.every((_, dayIndex) => hoursForDay(place, dayIndex) === ALL_DAY);
}

// Horario de toda la semana, de lunes a domingo:
// [{ dayIndex (0 = domingo), text (listo para mostrar o null), isToday }]
export function getWeeklyHours(place, t) {
  const today = new Date().getDay();
  return [1, 2, 3, 4, 5, 6, 0].map((dayIndex) => {
    const raw = hoursForDay(place, dayIndex);
    let text = null;
    if (raw === CLOSED) text = t('closed_status');
    else if (raw === ALL_DAY) text = t('open_24h');
    else if (raw) text = raw;
    return { dayIndex, text, isToday: dayIndex === today };
  });
}

export function getPhoto(item) {
  if (Array.isArray(item.photos) && item.photos.length > 0) return item.photos[0];
  if (typeof item.photo === 'string') return item.photo;
  return null;
}

// Distancia como frase: "A 350 m" / "A 2,4 km"
export function formatDistance(meters, t, language) {
  const d = formatShortDistance(meters, language);
  return d ? t('dist_away', { d }) : null;
}

// --- Eventos ---

// "YYYY-MM-DD" -> Date local (sin desfase de zona horaria)
function parseLocalDate(ymd) {
  const [y, m, d] = (ymd ?? '').split('-').map(Number);
  return y && m && d ? new Date(y, m - 1, d) : null;
}

function startOfToday() {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate());
}

export function isUpcomingEvent(event) {
  const date = parseLocalDate(event.date);
  return date == null || date >= startOfToday();
}

const LOCALES = { es: 'es-PY', en: 'en-US', pt: 'pt-BR' };

// "Hoy", "Mañana" o p. ej. "sáb, 10 de may."
export function formatEventDate(ymd, t, language) {
  const date = parseLocalDate(ymd);
  if (!date) return ymd ?? '';
  const diffDays = Math.round((date - startOfToday()) / 86400000);
  if (diffDays === 0) return t('today');
  if (diffDays === 1) return t('tomorrow');
  try {
    const text = date.toLocaleDateString(LOCALES[language] ?? 'en-US', {
      weekday: 'short', day: 'numeric', month: 'short',
    });
    return text.charAt(0).toUpperCase() + text.slice(1);
  } catch {
    return ymd;
  }
}

export function formatEventTime(event, t) {
  const start = event.start_time?.slice(0, 5);
  const end = event.end_time?.slice(0, 5);
  if (!start) return null;
  return t('hours_range', { h: end ? `${start} – ${end}` : start });
}
