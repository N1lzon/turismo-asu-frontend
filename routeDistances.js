import { useEffect, useCallback, useMemo, useSyncExternalStore } from 'react';
import { haversineMeters } from './osrm';

// Distancia por las calles desde el usuario hasta cada lugar. Es la misma que
// usa "Cómo llegar", así Inicio, Explorar, el detalle y el mapa muestran el
// mismo número para un lugar (antes unos mostraban la línea recta y otros el
// camino). Se calcula con el servicio "table" de OSRM, que devuelve en una sola
// consulta la distancia a cientos de lugares, y se guarda mientras el usuario
// no se mueva.

const TABLE_URL = 'https://router.project-osrm.org/table/v1/driving';
// OSRM acepta unos 300 puntos por consulta (más allá la URL es demasiado larga)
const CHUNK_SIZE = 250;
const TIMEOUT_MS = 8000;
// El OSRM público pide no más de una consulta por segundo
const REQUEST_GAP_MS = 1000;
// Moverse menos que esto no cambia lo que se muestra; más, se recalcula todo
const MOVE_TOLERANCE_M = 50;

// OSRM no respondió para ese lugar: se usa la línea recta
const FAILED = -1;

let origin = null;
let distances = new Map();
let queue = [];
let running = false;
let version = 0;
const listeners = new Set();

function emit() {
  version += 1;
  listeners.forEach((listener) => listener());
}

function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function straightLine(place, from) {
  if (place.distance_meters != null) return place.distance_meters;
  if (!from || place.lat == null || place.lng == null) return null;
  return haversineMeters(from.lat, from.lng, place.lat, place.lng);
}

function setOrigin(lat, lng) {
  if (origin && haversineMeters(origin.lat, origin.lng, lat, lng) <= MOVE_TOLERANCE_M) return;
  origin = { lat, lng };
  distances = new Map();
  queue = [];
  emit();
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function fetchChunk(from, places) {
  const coords = [from, ...places].map((p) => `${p.lng.toFixed(5)},${p.lat.toFixed(5)}`).join(';');
  const url = `${TABLE_URL}/${coords}?sources=0&annotations=distance`;
  try {
    const json = await Promise.race([
      fetch(url).then((res) => res.json()),
      new Promise((_, reject) => setTimeout(() => reject(new Error('osrm timeout')), TIMEOUT_MS)),
    ]);
    const row = json.code === 'Ok' ? json.distances?.[0] : null;
    if (!row) throw new Error('osrm table');
    return places.map((_, i) => row[i + 1] ?? FAILED);
  } catch {
    return places.map(() => FAILED);
  }
}

// Las consultas van de a una; lo último pedido (lo que se está viendo) primero
async function runQueue() {
  if (running) return;
  running = true;
  while (queue.length > 0) {
    const from = origin;
    const chunk = queue.shift().filter((p) => !distances.has(p.id));
    if (chunk.length === 0) continue;
    const result = await fetchChunk(from, chunk);
    // Si el usuario se movió mientras tanto, la respuesta ya no sirve
    if (from === origin) {
      chunk.forEach((p, i) => distances.set(p.id, result[i]));
      emit();
    }
    if (queue.length > 0) await sleep(REQUEST_GAP_MS);
  }
  running = false;
}

function request(from, places) {
  const pending = new Set(queue.flat().map((p) => p.id));
  const todo = places
    .filter((p) => p.id != null && p.lat != null && p.lng != null && !distances.has(p.id) && !pending.has(p.id))
    // Los más cercanos primero: son los que se ven arriba de la lista
    .sort((a, b) => (straightLine(a, from) ?? Infinity) - (straightLine(b, from) ?? Infinity));
  if (todo.length === 0) return;
  const chunks = [];
  for (let i = 0; i < todo.length; i += CHUNK_SIZE) chunks.push(todo.slice(i, i + CHUNK_SIZE));
  queue = [...chunks, ...queue];
  runQueue();
}

// Guarda una distancia ya calculada por otra vía (la ruta de "Cómo llegar")
export function rememberRouteDistance(location, place, meters) {
  if (place?.id == null || meters == null || !location) return;
  setOrigin(location.latitude, location.longitude);
  distances.set(place.id, meters);
  emit();
}

// Pide las distancias de `places` y devuelve `distanceOf(place)`: la distancia
// por la calle; mientras se calcula, undefined; si OSRM falla, la línea recta.
// Con `enabled` en false (sin ubicación real) devuelve siempre null.
export function useRouteDistances(places, location, enabled = true) {
  const current = useSyncExternalStore(subscribe, () => version);
  const lat = location?.latitude;
  const lng = location?.longitude;

  useEffect(() => {
    if (!enabled || lat == null || lng == null || !places?.length) return;
    setOrigin(lat, lng);
    request(origin, places);
  }, [enabled, lat, lng, places]);

  const distanceOf = useCallback((place) => {
    if (!enabled || !place) return null;
    const meters = distances.get(place.id);
    if (meters === undefined) return place.lat == null || place.lng == null ? null : undefined;
    if (meters === FAILED) return straightLine(place, origin);
    return meters;
    // `current` cambia con cada distancia nueva: así quien la usa se redibuja
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, current]);

  return distanceOf;
}

// La de un solo lugar (el detalle, la tarjeta del mapa)
export function useRouteDistance(place, location, enabled = true) {
  // Lista estable mientras sea el mismo lugar, para no volver a pedirla
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const places = useMemo(() => (place ? [place] : null), [place?.id]);
  const distanceOf = useRouteDistances(places, location, enabled);
  return distanceOf(place);
}
