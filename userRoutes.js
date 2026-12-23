// Rutas del usuario (guardadas en el dispositivo) y utilidades comunes a todas
// las rutas: trazado y navegación al mapa
import AsyncStorage from '@react-native-async-storage/async-storage';
import { fetchRouteOrStraight } from './osrm';

export const USER_ROUTES_KEY = '@user_routes';

// Sólo los campos del lugar que hacen falta para mostrar y trazar la ruta
function slimPlace(p) {
  return {
    id: p.id, name: p.name, category: p.category, address: p.address,
    photos: p.photos, opening_hours: p.opening_hours, lat: p.lat, lng: p.lng,
  };
}

export async function loadUserRoutes() {
  try {
    const stored = await AsyncStorage.getItem(USER_ROUTES_KEY);
    const parsed = stored ? JSON.parse(stored) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function saveUserRoutes(routes) {
  await AsyncStorage.setItem(USER_ROUTES_KEY, JSON.stringify(routes));
}

// Crea la ruta o reemplaza la que tenga el mismo id. Devuelve la ruta guardada.
export async function upsertUserRoute({ id, name, places }) {
  const route = {
    id: id ?? Date.now(),
    name,
    places: places.map(slimPlace),
    is_preset: false,
    created_at: new Date().toISOString(),
  };
  const existing = await loadUserRoutes();
  const idx = existing.findIndex((r) => r.id === route.id);
  const updated = idx !== -1
    ? existing.map((r, i) => (i === idx ? { ...route, created_at: r.created_at ?? route.created_at } : r))
    : [...existing, route];
  await saveUserRoutes(updated);
  return route;
}

export async function deleteUserRoute(id) {
  const existing = await loadUserRoutes();
  await saveUserRoutes(existing.filter((r) => r.id !== id));
}

// Agrega el lugar al final de la ruta. false si ya estaba.
export async function addPlaceToUserRoute(routeId, place) {
  const existing = await loadUserRoutes();
  const route = existing.find((r) => r.id === routeId);
  if (!route) return false;
  if ((route.places ?? []).some((p) => p.id === place.id)) return false;
  await saveUserRoutes(existing.map((r) => (
    r.id === routeId ? { ...r, places: [...(r.places ?? []), slimPlace(place)] } : r
  )));
  return true;
}

// Geometrías de rutas ya resueltas, para no repegarle a OSRM en cada foco
const geometryCache = new Map();

// Añade a la ruta su trazado, distancia total y tramos
export async function withGeometry(route) {
  const places = (route.places ?? []).filter((p) => p.lat != null && p.lng != null);
  if (places.length < 2) return route;

  const key = places.map((p) => p.id).join('-');
  if (geometryCache.has(key)) return { ...route, ...geometryCache.get(key) };

  const resolved = await fetchRouteOrStraight(places.map((p) => ({ lat: p.lat, lng: p.lng })));
  if (resolved) geometryCache.set(key, resolved);
  return { ...route, ...(resolved ?? {}) };
}

// Pestaña en la que está la pantalla (las pantallas viven en un stack dentro
// de una pestaña), o null si no se puede saber
function currentTab(navigation) {
  const state = navigation.getParent()?.getState();
  return state?.routes?.[state.index]?.name ?? null;
}

// Si se sale de otra pestaña, el mapa lo recuerda para ofrecer volver. El botón
// dice el nombre de la pestaña ("← Inicio") sólo si se vuelve a su pantalla
// principal; si se vuelve a un detalle, o se pasó por el editor de rutas, dice
// "← Volver" (`returnBack`)
function withReturnTo(navigation, params, { back = false } = {}) {
  const tab = currentTab(navigation);
  if (!tab || tab === 'Mapa') return params;
  const atTabRoot = (navigation.getState()?.index ?? 0) === 0;
  return { ...params, returnTo: tab, returnBack: back || !atTabRoot };
}

// Lleva al mapa (tab "Mapa") con los params dados. `pop` hace que vuelva a la
// pantalla Map que ya está en el stack en vez de apilar otra encima.
export function goToMap(navigation, params) {
  navigation.navigate('Mapa', { screen: 'Map', params: withReturnTo(navigation, params), pop: true });
}

// Abre el editor de rutas en el tab Mapa. initial: false deja Map debajo en el
// stack; si no, RouteEditor queda como única ruta y al volver atrás el tab
// Mapa sigue mostrando el editor.
export function goToRouteEditor(navigation, params) {
  navigation.navigate('Mapa', { screen: 'RouteEditor', params: withReturnTo(navigation, params, { back: true }), initial: false });
}
