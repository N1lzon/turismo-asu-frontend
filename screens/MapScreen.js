import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import {
  View, TouchableOpacity,
  StyleSheet, ActivityIndicator, Linking, Alert, BackHandler, ToastAndroid,
} from 'react-native';
import Text, { FitText, IconLabel } from '../components/AppText';
import LeafletMap from '../components/LeafletMap';
import RouteSheet, { SHEET_COLLAPSED_HEIGHT } from '../components/RouteSheet';
import PlacePhoto from '../components/PlacePhoto';
import CategoryChips from '../components/CategoryChips';
import { useLocation } from '../location';
import { useRouteDistance, rememberRouteDistance } from '../routeDistances';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { BASE_URL, apiFetch } from '../config';
import { fetchRouteOrStraight, walkingSeconds } from '../osrm';
import { formatShortDistance, formatDuration } from '../format';
import { isOpen, formatTodayHours, formatDistance } from '../place';
import { getCategory } from '../category';
import { useTranslation } from '../i18n';
import { useTheme, PRIMARY } from '../theme';
import { FLOATING_MAX_WIDTH } from '../layout';

const ASUNCION = {
  latitude: -25.2867,
  longitude: -57.647,
  latitudeDelta: 0.05,
  longitudeDelta: 0.05,
};

// Radio de los cercanos al abrir el mapa o al centrar en el usuario (el mismo
// que Inicio y Explorar)
const NEARBY_RADIUS = 2000;
// Límites del radio de "Buscar en esta zona": con el mapa muy alejado se
// bajarían cientos de lugares y los marcadores taparían todo
const AREA_MIN_RADIUS = 500;
const AREA_MAX_RADIUS = 3000;

// Márgenes al encuadrar: arriba el buscador; abajo lo que tape cada modo (la
// tarjeta de "Cómo llegar" es más alta)
const FIT_PADDING = { top: 90, right: 50, bottom: 120, left: 50 };
const DESTINATION_FIT_BOTTOM = 230;

// Nombre visible de cada pestaña, para el botón que vuelve a la de origen
const TAB_LABEL_KEYS = { Inicio: 'tab_home', Opciones: 'tab_options' };

const clamp = (v, min, max) => Math.min(max, Math.max(min, v));

// Tarjeta inferior con el lugar tocado en el mapa
function PlacePreviewCard({ place, userLoc, onClose, onDetails, onDirections }) {
  const { t, language } = useTranslation();
  const { colors } = useTheme();
  const open = isOpen(place);
  const hours = formatTodayHours(place, t);
  // Por la calle, como en las listas; sólo si hay una ubicación real
  const distance = formatDistance(useRouteDistance(place, userLoc, userLoc != null), t, language);
  const meta = [hours, distance].filter(Boolean).join('  ·  ');

  return (
    <View style={[styles.previewCard, { backgroundColor: colors.modalBg }]}>
      <TouchableOpacity style={styles.previewTop} onPress={onDetails} activeOpacity={0.8}>
        <PlacePhoto item={place} style={styles.previewPhoto} iconSize={26} />
        <View style={styles.previewInfo}>
          <Text style={[styles.previewName, { color: colors.text }]} numberOfLines={2}>{place.name}</Text>
          {open !== null && (
            <Text style={[styles.previewStatus, { color: open ? colors.openColor : colors.closedColor }]}>
              {open ? t('open_status') : t('closed_status')}
            </Text>
          )}
          {meta ? (
            <Text style={[styles.previewMeta, { color: colors.textSub }]} numberOfLines={2}>{meta}</Text>
          ) : null}
        </View>
        <TouchableOpacity
          onPress={onClose}
          hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
          style={styles.previewClose}
          accessibilityLabel={t('close')}
        >
          <Ionicons name="close" size={20} color={colors.textSub} />
        </TouchableOpacity>
      </TouchableOpacity>

      <View style={styles.previewBtns}>
        <TouchableOpacity
          style={[styles.previewBtn, styles.previewBtnOutline, { borderColor: colors.borderMid }]}
          onPress={onDetails}
          activeOpacity={0.85}
        >
          <IconLabel icon="information-circle-outline" iconSize={19} style={[styles.previewBtnText, { color: colors.text }]}>
            {t('view_details')}
          </IconLabel>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.previewBtn, styles.previewBtnPrimary]}
          onPress={onDirections}
          activeOpacity={0.85}
        >
          <IconLabel icon="navigate" style={[styles.previewBtnText, { color: '#fff' }]}>{t('directions')}</IconLabel>
        </TouchableOpacity>
      </View>
    </View>
  );
}

// "Cómo llegar" a un único destino: distancia, tiempos estimados y la app de
// mapas como acción principal (la navegación paso a paso es cosa de ella)
function DestinationCard({ place, info, fromCenter, onClose, onDetails, onOpenMaps }) {
  const { t, language } = useTranslation();
  const { colors } = useTheme();
  const category = getCategory(place.category);

  const walk = info ? formatDuration(walkingSeconds(info.distanceMeters, { straight: info.straight }), t) : null;
  const drive = info ? formatDuration(info.durationSeconds, t) : null;

  return (
    <View style={[styles.previewCard, { backgroundColor: colors.modalBg }]}>
      <View style={styles.previewTop}>
        <PlacePhoto item={place} style={styles.destPhoto} iconSize={24} />
        <View style={styles.previewInfo}>
          <Text style={[styles.previewName, { color: colors.text }]} numberOfLines={2}>{place.name}</Text>
          {category.tKey && (
            <Text style={[styles.previewMeta, { color: colors.textSub }]}>{t(category.tKey)}</Text>
          )}
        </View>
        <TouchableOpacity
          onPress={onClose}
          hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
          style={styles.previewClose}
          accessibilityLabel={t('close')}
        >
          <Ionicons name="close" size={20} color={colors.textSub} />
        </TouchableOpacity>
      </View>

      {info ? (
        <View style={styles.destStats}>
          <FitText style={[styles.destDistance, { color: colors.text }]}>{formatShortDistance(info.distanceMeters, language)}</FitText>
          {walk && (
            <View style={styles.destStat}>
              <Ionicons name="walk" size={16} color={colors.textSub} />
              <Text numberOfLines={1} style={[styles.destStatText, { color: colors.textSub }]}>{walk}</Text>
            </View>
          )}
          {drive && (
            <View style={styles.destStat}>
              <Ionicons name="car" size={16} color={colors.textSub} />
              <Text numberOfLines={1} style={[styles.destStatText, { color: colors.textSub }]}>{drive}</Text>
            </View>
          )}
        </View>
      ) : (
        <View style={styles.destStats}>
          <ActivityIndicator size="small" color={PRIMARY} />
          <Text style={[styles.destStatText, { color: colors.textSub }]}>{t('calculating')}</Text>
        </View>
      )}

      {fromCenter && (
        <View style={styles.destNote}>
          <Ionicons name="information-circle-outline" size={15} color={colors.textMuted} />
          <Text style={[styles.destNoteText, { color: colors.textMuted }]}>{t('from_city_center')}</Text>
        </View>
      )}

      <View style={styles.previewBtns}>
        <TouchableOpacity
          style={[styles.previewBtn, styles.previewBtnOutline, { borderColor: colors.borderMid, flex: 0.8 }]}
          onPress={onDetails}
          activeOpacity={0.85}
        >
          <Text style={[styles.previewBtnText, { color: colors.text }]}>{t('view_details')}</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.previewBtn, styles.previewBtnPrimary, { flex: 1.4 }]}
          onPress={onOpenMaps}
          activeOpacity={0.85}
        >
          <IconLabel icon="navigate" style={[styles.previewBtnText, { color: '#fff' }]}>{t('open_google_maps')}</IconLabel>
        </TouchableOpacity>
      </View>
    </View>
  );
}

export default function MapScreen({ route, navigation }) {
  const mapRef = useRef(null);
  const sheetRef = useRef(null);
  const { t } = useTranslation();
  const { colors, isDark } = useTheme();
  const [region, setRegion] = useState(ASUNCION);
  const [places, setPlaces] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedPlace, setSelectedPlace] = useState(null);
  const [routePolyline, setRoutePolyline] = useState([]);
  const [routePlaces, setRoutePlaces] = useState([]);
  const [currentRouteData, setCurrentRouteData] = useState(null);
  // "Cómo llegar" a un único lugar, con su distancia y tiempos una vez resueltos
  const [destination, setDestination] = useState(null);
  const [destinationInfo, setDestinationInfo] = useState(null);
  const [categoryFilter, setCategoryFilter] = useState('all');
  // Zona a la que el usuario movió el mapa, mientras no la haya buscado
  const [pendingArea, setPendingArea] = useState(null);
  const [locating, setLocating] = useState(false);
  const {
    location: userLocation,
    locationRef: userLocationRef,
    ready: locationReady,
    hasFix,
    refresh: refreshLocation,
  } = useLocation();
  // Último routeData cargado. Se compara por referencia: cada navegación trae un
  // objeto nuevo (p. ej. la misma ruta recién editada) y hay que volver a pintarla
  const lastLoadedRouteRef = useRef(null);
  const didInitRef = useRef(false);
  const locatingRef = useRef(false);
  // Sólo se aplica la última carga (cercanos o trazado), así una respuesta
  // lenta no pisa lo que el usuario pidió después
  const nearbyRequestRef = useRef(0);
  const routeRequestRef = useRef(0);

  // Espejos para consultar el estado desde efectos y callbacks sin recrearlos
  const routePlacesRef = useRef(routePlaces);
  routePlacesRef.current = routePlaces;
  const selectedPlaceRef = useRef(selectedPlace);
  selectedPlaceRef.current = selectedPlace;

  const showingRoute = routePlaces.length > 0;

  // Centrado inicial + carga de cercanos: una sola vez, cuando la ubicación ya
  // está resuelta. Las actualizaciones posteriores (botón de centrar) no deben
  // repetir esto, o pisarían el zoom y los marcadores de la ruta en curso.
  useEffect(() => {
    if (!locationReady || didInitRef.current) return;
    didInitRef.current = true;

    const hasRoute = routePlacesRef.current.length > 0
      || route?.params?.routeData?.places?.length > 0
      || route?.params?.destination != null
      || route?.params?.focus != null
      || route?.params?.showPlaces != null;
    if (hasRoute) return;

    const loc = userLocationRef.current;
    if (loc) {
      const userRegion = { ...loc, latitudeDelta: 0.05, longitudeDelta: 0.05 };
      setRegion(userRegion);
      mapRef.current?.animateToRegion(userRegion, 500);
      fetchNearby(loc.latitude, loc.longitude);
    } else {
      fetchNearby(ASUNCION.latitude, ASUNCION.longitude);
    }
  }, [locationReady]);

  useFocusEffect(
    useCallback(() => {
      mapRef.current?.invalidateSize();
      const routeData = route?.params?.routeData;
      if (routeData?.places?.length > 0 && lastLoadedRouteRef.current !== routeData) {
        lastLoadedRouteRef.current = routeData;
        setSelectedPlace(null);
        setDestination(null);
        setDestinationInfo(null);
        setPendingArea(null);
        setRoutePlaces(routeData.places);
        setCurrentRouteData(routeData);
        setPlaces([]);
        loadRouteOnMap(routeData.places);
      }
    }, [route?.params?.routeData])
  );

  useEffect(() => {
    const dest = route?.params?.destination;
    if (dest?.lat != null) {
      navigation.setParams({ destination: null });
      routeToDestination(dest);
    }
  }, [route?.params?.destination]);

  // Lugar a enfocar (desde el mapa del detalle): sin ruta ni indicaciones
  useEffect(() => {
    const place = route?.params?.focus;
    if (place?.lat != null) {
      navigation.setParams({ focus: null });
      showPlace(place);
    }
  }, [route?.params?.focus]);

  // Lista que viene de Explorar ("Ver en mapa"): se muestran esos lugares con
  // el mismo filtro de categoría, encuadrados en pantalla
  useEffect(() => {
    const list = route?.params?.showPlaces;
    if (!list) return;
    navigation.setParams({ showPlaces: null, showCategory: null });
    const withCoords = list.filter((p) => p.lat != null && p.lng != null);
    if (withCoords.length === 0) return;
    showPlaceList(withCoords, route?.params?.showCategory ?? 'all');
  }, [route?.params?.showPlaces]);

  // Pestaña desde la que se llegó al mapa, si fue desde otra. Se olvida al
  // salir de la pestaña Mapa, para que el botón no quede colgado la próxima vez
  const returnTo = route?.params?.returnTo ?? null;
  const returnLabel = t(route?.params?.returnBack ? 'back' : (TAB_LABEL_KEYS[returnTo] ?? 'back'));
  useEffect(() => {
    const tabNavigation = navigation.getParent();
    if (!tabNavigation) return undefined;
    return tabNavigation.addListener('blur', () => {
      if (route?.params?.returnTo) navigation.setParams({ returnTo: null, returnBack: false });
    });
  }, [navigation, route?.params?.returnTo]);

  const goBackToOrigin = () => {
    // Igual que con el botón Atrás: la ruta o el destino no quedan en el mapa
    if (routePlacesRef.current.length > 0) clearRouteRef.current();
    navigation.setParams({ returnTo: null, returnBack: false });
    navigation.navigate(returnTo);
  };

  // Botón Atrás de Android: primero cierra la tarjeta del lugar o pliega el
  // panel de la ruta; recién después deja que la navegación siga su curso. Si
  // había una ruta o un destino en pantalla se descarta al salir, para que no
  // siga ahí la próxima vez que se abra el mapa.
  useFocusEffect(
    useCallback(() => {
      const sub = BackHandler.addEventListener('hardwareBackPress', () => {
        if (selectedPlaceRef.current) {
          setSelectedPlace(null);
          return true;
        }
        if (sheetRef.current?.isExpanded()) {
          sheetRef.current.collapse();
          return true;
        }
        if (routePlacesRef.current.length > 0) clearRouteRef.current();
        return false;
      });
      return () => sub.remove();
    }, [])
  );

  const fitTo = (points, { bottom = FIT_PADDING.bottom } = {}) => {
    setTimeout(() => {
      mapRef.current?.invalidateSize();
      mapRef.current?.fitToCoordinates(
        points.map((p) => ({ latitude: p.lat, longitude: p.lng })),
        { edgePadding: { ...FIT_PADDING, bottom }, animated: true },
      );
    }, 300);
  };

  const routeToDestination = async (dest) => {
    const requestId = ++routeRequestRef.current;
    setSelectedPlace(null);
    setCurrentRouteData(null);
    lastLoadedRouteRef.current = null;
    setPendingArea(null);
    setPlaces([]);
    setRoutePolyline([]);
    setRoutePlaces([dest]);
    setDestination(dest);
    setDestinationInfo(null);
    setLoading(true);

    // Sin ubicación real se calcula desde el centro, y la tarjeta lo avisa
    const userLoc = userLocationRef.current ?? ASUNCION;
    const pts = [{ lat: userLoc.latitude, lng: userLoc.longitude }, { lat: dest.lat, lng: dest.lng }];
    const resolved = await fetchRouteOrStraight(pts, { overview: 'full' });
    if (requestId !== routeRequestRef.current) return;

    setLoading(false);
    if (resolved) {
      setRoutePolyline(resolved.geometry);
      // Así la lista y el detalle muestran exactamente esta distancia
      if (userLocationRef.current && resolved.durationSeconds != null) {
        rememberRouteDistance(userLocationRef.current, dest, resolved.distanceMeters);
      }
      setDestinationInfo({
        distanceMeters: resolved.distanceMeters,
        durationSeconds: resolved.durationSeconds,
        straight: resolved.durationSeconds == null,
      });
    }
    fitTo(pts, { bottom: DESTINATION_FIT_BOTTOM });
  };

  const loadRouteOnMap = async (pts) => {
    const requestId = ++routeRequestRef.current;
    const validPts = pts.filter((p) => p.lat != null && p.lng != null);
    setRoutePolyline([]);
    if (validPts.length < 2) {
      setLoading(false);
      if (validPts.length === 1) fitTo(validPts);
      return;
    }

    const userLoc = userLocationRef.current;
    const osrmPts = userLoc
      ? [{ lat: userLoc.latitude, lng: userLoc.longitude }, ...validPts]
      : validPts;

    setLoading(true);
    const resolved = await fetchRouteOrStraight(osrmPts, { overview: 'full' });
    if (requestId !== routeRequestRef.current) return;
    setLoading(false);
    if (resolved) setRoutePolyline(resolved.geometry);
    fitTo(osrmPts);
  };

  const clearRoute = () => {
    routeRequestRef.current++;
    setLoading(false);
    setRoutePolyline([]);
    setRoutePlaces([]);
    setCurrentRouteData(null);
    setDestination(null);
    setDestinationInfo(null);
    lastLoadedRouteRef.current = null;
    navigation.setParams({ routeData: null });
    // Al salir del modo ruta vuelven los cercanos de donde esté el usuario
    const loc = userLocationRef.current ?? ASUNCION;
    fetchNearby(loc.latitude, loc.longitude);
  };

  const clearRouteRef = useRef(clearRoute);
  clearRouteRef.current = clearRoute;

  const openUrl = (url) => Linking.openURL(url).catch(() => Alert.alert(t('open_external_error')));

  const openRouteInExternalApp = () => {
    const stops = routePlaces.map((p) => `${p.lat},${p.lng}`).join('/');
    openUrl(`https://www.google.com/maps/dir/${stops}`);
  };

  // Google Maps arma el recorrido desde la ubicación del teléfono
  const openDestinationInMaps = () => {
    openUrl(`https://www.google.com/maps/dir/?api=1&destination=${destination.lat},${destination.lng}`);
  };

  // include: lugar que tiene que quedar en el mapa aunque el backend no lo traiga
  const fetchNearby = async (lat, lng, radius = NEARBY_RADIUS, include = null) => {
    const requestId = ++nearbyRequestRef.current;
    setLoading(true);
    let data = [];
    try {
      const res = await apiFetch(`${BASE_URL}/places/nearby?lat=${lat}&lng=${lng}&radius=${radius}`);
      const json = res.ok ? await res.json() : [];
      data = Array.isArray(json) ? json : [];
    } catch {
      data = [];
    }
    if (include && !data.some((p) => String(p.id) === String(include.id))) data = [include, ...data];
    if (requestId !== nearbyRequestRef.current) return;
    // Si mientras tanto se abrió una ruta, los cercanos ya no corresponden
    if (routePlacesRef.current.length === 0) setPlaces(data);
    setLoading(false);
  };

  const searchPendingArea = () => {
    if (!pendingArea) return;
    setSelectedPlace(null);
    fetchNearby(
      pendingArea.latitude,
      pendingArea.longitude,
      clamp(pendingArea.radius, AREA_MIN_RADIUS, AREA_MAX_RADIUS),
    );
    setPendingArea(null);
  };

  const handleUserMove = useCallback((area) => {
    if (routePlacesRef.current.length === 0) setPendingArea(area);
  }, []);

  const centerMapOn = (loc) =>
    mapRef.current?.animateToRegion({ ...loc, latitudeDelta: 0.01, longitudeDelta: 0.01 }, 500);

  const centerOnUser = async () => {
    // Con una ruta en pantalla el botón sólo mueve la cámara: no se vuelve a
    // pedir el GPS, así la ruta y el punto azul quedan como están
    if (routePlacesRef.current.length > 0 && userLocationRef.current) {
      centerMapOn(userLocationRef.current);
      return;
    }

    if (locatingRef.current) return;
    locatingRef.current = true;
    setLocating(true);
    // Centra con el fix rápido y vuelve a centrar cuando llega el preciso
    const loc = await refreshLocation(centerMapOn);
    locatingRef.current = false;
    setLocating(false);
    if (!loc) {
      ToastAndroid.show(t('location_off_title'), ToastAndroid.SHORT);
      return;
    }
    // Los cercanos sólo se refrescan fuera del modo ruta, para no tapar la ruta
    if (routePlacesRef.current.length === 0) {
      setPendingArea(null);
      fetchNearby(loc.latitude, loc.longitude);
    }
  };

  // Deja el mapa sólo con el lugar seleccionado y los cercanos alrededor,
  // descartando cualquier ruta o destino que estuviera en pantalla
  const showPlace = (place) => {
    routeRequestRef.current++;
    lastLoadedRouteRef.current = null;
    setRoutePolyline([]);
    setRoutePlaces([]);
    setCurrentRouteData(null);
    setDestination(null);
    setDestinationInfo(null);
    setPendingArea(null);
    setCategoryFilter('all');
    navigation.setParams({ routeData: null });
    // El lugar se muestra ya, sin esperar a que lleguen los cercanos
    setPlaces([place]);
    setSelectedPlace(place);
    const placeRegion = {
      latitude: place.lat, longitude: place.lng,
      latitudeDelta: 0.01, longitudeDelta: 0.01,
    };
    setRegion(placeRegion);
    setTimeout(() => {
      mapRef.current?.invalidateSize();
      mapRef.current?.animateToRegion(placeRegion, 500);
    }, 300);
    fetchNearby(place.lat, place.lng, NEARBY_RADIUS, place);
  };

  // Deja el mapa con exactamente estos lugares (sin ruta ni destino)
  const showPlaceList = (list, category) => {
    routeRequestRef.current++;
    nearbyRequestRef.current++;
    lastLoadedRouteRef.current = null;
    setLoading(false);
    setRoutePolyline([]);
    setRoutePlaces([]);
    setCurrentRouteData(null);
    setDestination(null);
    setDestinationInfo(null);
    setPendingArea(null);
    setSelectedPlace(null);
    navigation.setParams({ routeData: null });
    setCategoryFilter(category);
    setPlaces(list);
    if (list.length === 1) {
      const only = { latitude: list[0].lat, longitude: list[0].lng, latitudeDelta: 0.01, longitudeDelta: 0.01 };
      setTimeout(() => {
        mapRef.current?.invalidateSize();
        mapRef.current?.animateToRegion(only, 500);
      }, 300);
    } else {
      fitTo(list);
    }
  };

  const focusPlace = (place) => {
    setSelectedPlace(place);
    mapRef.current?.animateToRegion({
      latitude: place.lat, longitude: place.lng,
      latitudeDelta: 0.01, longitudeDelta: 0.01,
    }, 500);
  };

  const visiblePlaces = useMemo(
    () => (categoryFilter === 'all' ? places : places.filter((p) => p.category === categoryFilter)),
    [places, categoryFilter],
  );

  const handleMarkerPress = useCallback((id) => {
    const place = visiblePlaces.find((p) => String(p.id) === String(id));
    if (place) focusPlace(place);
  }, [visiblePlaces]);

  const changeCategory = (key) => {
    setCategoryFilter(key);
    if (selectedPlace && key !== 'all' && selectedPlace.category !== key) setSelectedPlace(null);
  };

  const openRouteEditor = () => navigation.navigate('RouteEditor', {
    initialPlaces: routePlaces,
    editorKey: Date.now(),
    // Sólo las rutas guardadas del usuario se editan en el lugar; predefinidas y
    // borradores se guardan como una ruta nueva
    ...(currentRouteData && !currentRouteData.is_preset && !currentRouteData.is_draft
      ? { existingRouteId: currentRouteData.id, existingRouteName: currentRouteData.name }
      : {}),
  });

  const openPlace = (place) => navigation.navigate('PlaceDetail', { place });

  const userLoc = hasFix ? userLocation : null;

  const locateButton = (
    <TouchableOpacity
      style={[styles.locateBtn, { backgroundColor: colors.mapSearchBg }]}
      onPress={centerOnUser}
      disabled={locating}
      accessibilityLabel={t('center_on_me')}
    >
      {locating
        ? <ActivityIndicator size="small" color={PRIMARY} />
        : <Ionicons name={hasFix ? 'locate' : 'locate-outline'} size={25} color={PRIMARY} />
      }
    </TouchableOpacity>
  );

  return (
    <View style={styles.container}>
      <LeafletMap
        ref={mapRef}
        style={StyleSheet.absoluteFill}
        initialRegion={region}
        markers={visiblePlaces}
        routeMarkers={routePlaces}
        destinationMode={destination != null}
        polylineCoords={routePolyline}
        userLocation={userLoc}
        isDark={isDark}
        onMarkerPress={handleMarkerPress}
        onMapPress={() => setSelectedPlace(null)}
        onUserMove={handleUserMove}
      />

      <SafeAreaView edges={['top']} style={styles.searchWrapper} pointerEvents="box-none">
        <View style={styles.topRow}>
          {/* Se llegó desde otra pestaña (p. ej. "Cómo llegar" en Inicio): se
              ofrece volver ahí, porque la pestaña resaltada cambió sola */}
          {returnTo && (
            <TouchableOpacity
              style={[styles.backPill, { backgroundColor: colors.mapSearchBg }]}
              onPress={goBackToOrigin}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityLabel={returnLabel}
            >
              <Ionicons name="arrow-back" size={18} color={PRIMARY} />
              {/* Dice a dónde vuelve ("Inicio"): "Volver" solo no aclaraba que se
                  cambió de pestaña */}
              <FitText style={[styles.backPillText, { color: colors.text }]}>{returnLabel}</FitText>
            </TouchableOpacity>
          )}
          <TouchableOpacity
            style={[styles.searchRow, { backgroundColor: colors.mapSearchBg }]}
            onPress={() => navigation.navigate('MapSearch')}
            activeOpacity={0.8}
          >
            <Ionicons name="search" size={18} color={colors.placeholder} style={{ marginRight: 8 }} />
            <Text style={[styles.searchPlaceholder, { color: colors.placeholder }]} numberOfLines={1}>{t('search_placeholder')}</Text>
          </TouchableOpacity>
        </View>

        {!showingRoute && (
          <CategoryChips value={categoryFilter} onChange={changeCategory} background={colors.mapSearchBg} floating />
        )}

        <View style={styles.topCenter} pointerEvents="box-none">
          {loading ? (
            <View style={[styles.loadingPill, { backgroundColor: colors.mapSearchBg }]}>
              <ActivityIndicator color={PRIMARY} />
            </View>
          ) : pendingArea && !showingRoute ? (
            <TouchableOpacity
              style={[styles.areaBtn, { backgroundColor: colors.mapSearchBg }]}
              onPress={searchPendingArea}
              activeOpacity={0.85}
            >
              <Ionicons name="search" size={18} color={PRIMARY} />
              <FitText style={styles.areaBtnText}>{t('search_this_area')}</FitText>
            </TouchableOpacity>
          ) : null}
        </View>
      </SafeAreaView>

      {showingRoute && !destination ? (
        <>
          {/* El botón de centrar queda por encima del panel plegado */}
          <View style={[styles.locateFloating, { bottom: SHEET_COLLAPSED_HEIGHT + 16 }]}>
            {locateButton}
          </View>

          <RouteSheet
            ref={sheetRef}
            title={currentRouteData?.name ?? t('new_route')}
            places={routePlaces}
            onEdit={openRouteEditor}
            onClear={clearRoute}
            onOpenExternal={openRouteInExternalApp}
            onStopPress={openPlace}
          />
        </>
      ) : (
        <View style={styles.bottomRow} pointerEvents="box-none">
          <View style={styles.rightBtns}>
            {locateButton}
            {!selectedPlace && !destination && (
              <TouchableOpacity style={styles.newRouteBtn} onPress={openRouteEditor}>
                <Ionicons name="add" size={22} color="#fff" />
                <FitText style={styles.newRouteBtnText}>{t('new_route')}</FitText>
              </TouchableOpacity>
            )}
          </View>

          {destination ? (
            <DestinationCard
              place={destination}
              info={destinationInfo}
              fromCenter={!userLocationRef.current}
              onClose={clearRoute}
              onDetails={() => openPlace(destination)}
              onOpenMaps={openDestinationInMaps}
            />
          ) : selectedPlace && (
            <PlacePreviewCard
              place={selectedPlace}
              userLoc={userLoc}
              onClose={() => setSelectedPlace(null)}
              onDetails={() => openPlace(selectedPlace)}
              onDirections={() => routeToDestination(selectedPlace)}
            />
          )}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  searchWrapper: {
    position: 'absolute',
    top: 0, left: 0, right: 0,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: 16,
    marginTop: 10,
    gap: 8,
  },
  backPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    height: 44,
    borderRadius: 22,
    paddingHorizontal: 14,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.12,
    shadowRadius: 4,
    elevation: 4,
  },
  backPillText: { fontSize: 15, fontWeight: '600' },
  searchRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 24,
    paddingHorizontal: 14,
    height: 44,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.12,
    shadowRadius: 4,
    elevation: 4,
  },
  searchPlaceholder: {
    flex: 1,
    fontSize: 15,
  },


  topCenter: { alignItems: 'center', marginTop: 8 },
  loadingPill: { borderRadius: 20, padding: 8, elevation: 4 },
  areaBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    borderRadius: 24, paddingVertical: 11, paddingHorizontal: 19,
    shadowColor: '#000', shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15, shadowRadius: 4, elevation: 4,
  },
  areaBtnText: { color: PRIMARY, fontSize: 15.5, fontWeight: '600' },

  bottomRow: {
    position: 'absolute', bottom: 24, left: 16, right: 16,
    gap: 12,
  },
  rightBtns: { alignItems: 'flex-end', gap: 10, marginRight: 4 },

  previewCard: {
    width: '100%',
    maxWidth: FLOATING_MAX_WIDTH,
    alignSelf: 'center',
    borderRadius: 18,
    padding: 12,
    shadowColor: '#000', shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.2, shadowRadius: 8, elevation: 8,
  },
  previewTop: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  previewPhoto: { width: 72, height: 72, borderRadius: 12 },
  previewInfo: { flex: 1, paddingTop: 2 },
  previewName: { fontSize: 16, fontWeight: '700' },
  previewStatus: { fontSize: 13, fontWeight: '600', marginTop: 3 },
  previewMeta: { fontSize: 12.5, marginTop: 2 },
  previewClose: { padding: 2 },
  previewBtns: { flexDirection: 'row', gap: 10, marginTop: 12 },
  previewBtn: {
    flex: 1, justifyContent: 'center',
    borderRadius: 26, paddingVertical: 14, paddingHorizontal: 8,
  },
  previewBtnOutline: { borderWidth: 1 },
  previewBtnPrimary: { backgroundColor: PRIMARY },
  previewBtnText: { textAlign: 'center', fontSize: 15, fontWeight: '600' },

  destPhoto: { width: 52, height: 52, borderRadius: 12 },
  destStats: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', rowGap: 6, marginTop: 12 },
  destDistance: { textAlign: 'left', fontSize: 18, fontWeight: '700', marginRight: 14 },
  // Cada tiempo ocupa una parte fija del ancho libre en vez de ajustarse a su
  // texto: en algunos Android el texto se mide de menos y se cortaba ("10 mi")
  destStat: { flex: 1, minWidth: 100, flexDirection: 'row', alignItems: 'center' },
  destStatText: { flex: 1, fontSize: 14, marginLeft: 4 },
  destNote: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 8 },
  destNoteText: { fontSize: 12, flex: 1 },

  locateFloating: { position: 'absolute', right: 20 },
  locateBtn: {
    width: 54, height: 54, borderRadius: 27,
    alignItems: 'center', justifyContent: 'center',
    shadowColor: '#000', shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15, shadowRadius: 4, elevation: 4,
  },
  newRouteBtn: {
    flexDirection: 'row', alignItems: 'center',
    backgroundColor: PRIMARY, borderRadius: 32,
    paddingVertical: 17, paddingHorizontal: 32, gap: 7,
    shadowColor: '#000', shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.2, shadowRadius: 5, elevation: 5,
  },
  newRouteBtnText: { color: '#fff', fontSize: 17, fontWeight: '600' },
});
