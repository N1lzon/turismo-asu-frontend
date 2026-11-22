import { createContext, useContext, useState, useEffect, useRef, useCallback, useMemo } from 'react';
import * as Location from 'expo-location';

const DEFAULT = { latitude: -25.2867, longitude: -57.647 };

// TEMPORAL, sólo para pruebas: ubicación simulada (poner en null para usar el GPS)
const MOCK_LOCATION = __DEV__ ? { latitude: -25.309577, longitude: -57.593437 } : null;

// Tope de espera del GPS al arrancar: pasado esto se sigue con lo que haya
const FIX_TIMEOUT_MS = 8000;
// Antigüedad máxima aceptada para la última posición conocida
const LAST_KNOWN_MAX_AGE_MS = 5 * 60 * 1000;
// Si el fix preciso queda a menos de esto del que ya teníamos, no se actualiza
// (evita que las pantallas vuelvan a pedir datos por unos pocos metros)
const MIN_UPDATE_METERS = 50;

function metersBetween(a, b) {
  const R = 6371000;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(b.latitude - a.latitude);
  const dLng = toRad(b.longitude - a.longitude);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.latitude)) * Math.cos(toRad(b.latitude)) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

function withTimeout(promise, ms) {
  return Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(() => reject(new Error('location timeout')), ms)),
  ]);
}

const toLatLng = (pos) => ({ latitude: pos.coords.latitude, longitude: pos.coords.longitude });

// Estado de la ubicación del usuario:
// - 'pending': todavía se está resolviendo
// - 'granted': hay una posición real
// - 'denied': el usuario no dio permiso
// - 'unavailable': hay permiso pero el GPS está apagado o no respondió
export const LOCATION_STATUS = {
  PENDING: 'pending',
  GRANTED: 'granted',
  DENIED: 'denied',
  UNAVAILABLE: 'unavailable',
};

class LocationError extends Error {
  constructor(status, canAskAgain = true) {
    super(`location ${status}`);
    this.status = status;
    this.canAskAgain = canAskAgain;
  }
}

// Resuelve la ubicación en dos pasos y avisa por cada fix conseguido: primero la
// última posición conocida (instantánea) y después la precisa. Lanza un
// LocationError si no hay permiso o si el GPS no responde dentro del tope de
// espera (a menos que ya se haya conseguido el fix rápido).
async function resolvePosition(onFix) {
  if (MOCK_LOCATION) {
    onFix(MOCK_LOCATION, true);
    return;
  }

  const { status, canAskAgain } = await Location.requestForegroundPermissionsAsync();
  if (status !== 'granted') throw new LocationError(LOCATION_STATUS.DENIED, canAskAgain);

  let gotFix = false;
  try {
    const last = await Location.getLastKnownPositionAsync({ maxAge: LAST_KNOWN_MAX_AGE_MS });
    if (last) {
      gotFix = true;
      onFix(toLatLng(last), false);
    }
    const precise = await withTimeout(
      Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }),
      FIX_TIMEOUT_MS,
    );
    gotFix = true;
    onFix(toLatLng(precise), true);
  } catch {
    if (!gotFix) throw new LocationError(LOCATION_STATUS.UNAVAILABLE);
  }
}

const LocationContext = createContext({
  location: DEFAULT,
  locationRef: { current: null },
  ready: false,
  status: LOCATION_STATUS.PENDING,
  hasFix: false,
  canAskAgain: true,
  refresh: async () => null,
});

export function LocationProvider({ children }) {
  const [location, _setLocation] = useState(DEFAULT);
  // false hasta que se resuelve la ubicación inicial (o se agota el intento)
  const [ready, setReady] = useState(false);
  const [status, setStatus] = useState(LOCATION_STATUS.PENDING);
  const [canAskAgain, setCanAskAgain] = useState(true);
  // null mientras no haya una posición real: así nadie la confunde con DEFAULT
  const locationRef = useRef(null);

  const setLocation = useCallback((loc) => {
    locationRef.current = loc;
    _setLocation(loc);
  }, []);

  const handleError = useCallback((e) => {
    // Si ya había una posición real (de un intento anterior) se la conserva
    if (locationRef.current && e?.status === LOCATION_STATUS.UNAVAILABLE) return;
    setStatus(e?.status ?? LOCATION_STATUS.UNAVAILABLE);
    setCanAskAgain(e?.canAskAgain ?? true);
  }, []);

  useEffect(() => {
    let cancelled = false;

    resolvePosition((loc, isPrecise) => {
      if (cancelled) return;
      setStatus(LOCATION_STATUS.GRANTED);
      // El fix rápido ya alcanza para dejar de bloquear las pantallas
      if (!isPrecise) {
        setLocation(loc);
        setReady(true);
        return;
      }
      // El preciso sólo se aplica si mueve la aguja, para no disparar refetches
      if (!locationRef.current || metersBetween(locationRef.current, loc) > MIN_UPDATE_METERS) {
        setLocation(loc);
      }
    })
      // Sin permiso, GPS apagado o lento: se sigue con la ubicación por defecto
      // y las pantallas avisan con el estado
      .catch((e) => { if (!cancelled) handleError(e); })
      .finally(() => { if (!cancelled) setReady(true); });

    return () => { cancelled = true; };
  }, [setLocation, handleError]);

  // Vuelve a pedir la ubicación (botón de centrar, "Activar ubicación"). Avisa
  // con cada fix por `onFix` y devuelve la última posición real, o null.
  const refresh = useCallback(async (onFix) => {
    try {
      await resolvePosition((loc) => {
        setStatus(LOCATION_STATUS.GRANTED);
        setLocation(loc);
        onFix?.(loc);
      });
    } catch (e) {
      handleError(e);
    }
    return locationRef.current;
  }, [setLocation, handleError]);

  const hasFix = status === LOCATION_STATUS.GRANTED;

  const contextValue = useMemo(
    () => ({ location, locationRef, ready, status, hasFix, canAskAgain, refresh }),
    [location, ready, status, hasFix, canAskAgain, refresh],
  );

  return (
    <LocationContext.Provider value={contextValue}>
      {children}
    </LocationContext.Provider>
  );
}

export function useLocation() {
  return useContext(LocationContext);
}
