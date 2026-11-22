import { useState, useEffect, useRef, useCallback, useMemo, memo } from 'react';
import {
  View, FlatList, Modal, Pressable,
  TouchableOpacity, StyleSheet, ActivityIndicator,
  useWindowDimensions, RefreshControl, ToastAndroid,
} from 'react-native';
import Text, { FitText, IconLabel } from '../components/AppText';
import { useLocation } from '../location';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import LeafletMap, { boundsRegion } from '../components/LeafletMap';
import PlacePhoto from '../components/PlacePhoto';
import LocationNotice from '../components/LocationNotice';
import { BASE_URL, apiFetch } from '../config';
import { formatKm } from '../format';
import {
  getPhoto, isOpen, formatTodayHours, formatDistance,
  isUpcomingEvent, formatEventDate, formatEventTime,
} from '../place';
import {
  loadUserRoutes as readUserRoutes, deleteUserRoute as removeUserRoute, withGeometry, goToMap, goToRouteEditor,
} from '../userRoutes';
import { useTranslation } from '../i18n';
import { useTheme } from '../theme';

// Radios (en metros) con los que se piden los lugares cercanos. Se arranca por
// el primero; si trae pocos se pasa al siguiente, y al final de la lista el
// usuario puede pedir "más lejos". Pedir todo de una vez (50 km) bajaba los
// ~1400 lugares, unos 430 KB, para mostrar sólo los primeros.
const NEARBY_RADII = [3000, 10000, 50000];
const MIN_NEARBY_RESULTS = 15;

// Todas las tarjetas de la lista miden lo mismo: la foto/mapa fija más un cuerpo
// con alto mínimo. El mínimo tiene aire de sobra sobre las 4 líneas del caso más
// largo (título + estado + horario + distancia) para que no dependa de las
// métricas de fuente del dispositivo.
const CARD_IMAGE_HEIGHT = 190;
const CARD_BODY_MIN_HEIGHT = 96;
const CARD_HEIGHT = CARD_IMAGE_HEIGHT + CARD_BODY_MIN_HEIGHT;
// Alto del placeholder de los lugares sin foto
const CARD_IMAGE_COMPACT_HEIGHT = 96;

// GET que falla con cualquier respuesta no exitosa o que no sea JSON
async function fetchJson(url) {
  const res = await apiFetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

// Preview no interactiva del trazado de la ruta
function RouteMapPreview({ places, geometry, placeholder }) {
  const { isDark } = useTheme();
  const mapRef = useRef(null);

  useEffect(() => {
    if (geometry?.length > 1) {
      mapRef.current?.fitToCoordinates(geometry, { padding: [24, 24], animate: false });
    }
  }, [geometry]);

  if (!(geometry?.length > 1)) {
    return <View style={[styles.cardMap, { backgroundColor: placeholder }]} />;
  }

  return (
    <View style={styles.cardMap}>
      <LeafletMap
        ref={mapRef}
        style={StyleSheet.absoluteFill}
        initialRegion={boundsRegion(places)}
        routeMarkers={places}
        polylineCoords={geometry}
        isDark={isDark}
        interactive={false}
      />
    </View>
  );
}

function RouteCard({ item, navigation, t, language, onDelete }) {
  const { colors } = useTheme();
  // Memoizado: si cambia la referencia, LeafletMap reinyecta los marcadores
  const places = useMemo(
    () => (item.places ?? []).filter((p) => p.lat != null && p.lng != null),
    [item.places],
  );
  const stops = item.places?.length ?? item.total_places ?? 0;
  const distanceText = formatKm(item.distanceMeters, language);

  return (
    <TouchableOpacity
      style={[styles.card, styles.routeCard, { backgroundColor: colors.card, borderColor: colors.border }]}
      activeOpacity={0.85}
      onPress={() => navigation.navigate('RouteDetail', { routeData: item })}
    >
      <RouteMapPreview places={places} geometry={item.geometry} placeholder={colors.photoPlaceholder} />
      <View style={styles.routeCardBody}>
        <View style={styles.routeCardInfo}>
          <Text style={[styles.routeCardTitle, { color: colors.text }]} numberOfLines={1}>{item.name}</Text>
          <Text style={[styles.routeCardMeta, { color: colors.textSub }]}>
            {t('stops_count', { n: stops })}
            {distanceText ? `   ·   ${distanceText}` : ''}
          </Text>
        </View>
        {onDelete && (
          <TouchableOpacity
            style={styles.routeCardAction}
            onPress={() => onDelete(item.id)}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <Ionicons name="trash-outline" size={19} color="#E8344E" />
          </TouchableOpacity>
        )}
        <Ionicons name="chevron-forward" size={20} color={colors.chevron} />
      </View>
    </TouchableOpacity>
  );
}

// Estado vacío de "Mis rutas": no hay nada que listar, así que la pantalla
// invita a crear la primera
function UserRoutesEmpty({ navigation, t }) {
  const { colors } = useTheme();

  return (
    <View style={styles.emptyState}>
      <View style={[styles.emptyIconTile, { backgroundColor: colors.surface }]}>
        <Ionicons name="map-outline" size={40} color="#E8611A" />
        <Ionicons name="location" size={22} color="#E8611A" style={styles.emptyIconPin} />
      </View>
      <Text style={[styles.emptyTitle, { color: colors.text }]}>{t('routes_mine')}</Text>
      <Text style={[styles.emptySubtitle, { color: colors.textSub }]}>{t('no_user_routes')}</Text>
      <TouchableOpacity
        style={styles.emptyBtn}
        onPress={() => goToRouteEditor(navigation, { editorKey: Date.now() })}
        activeOpacity={0.85}
      >
        <Ionicons name="add" size={19} color="#fff" />
        <FitText style={styles.emptyBtnText}>{t('new_route')}</FitText>
      </TouchableOpacity>
    </View>
  );
}

// Memoizada: la lista puede tener cientos de tarjetas y no deben re-renderizarse
// todas por cambios que no las afectan
const PlaceCard = memo(function PlaceCard({ item, navigation, t }) {
  const { colors } = useTheme();
  const open = isOpen(item);
  const todayHours = formatTodayHours(item, t);

  return (
    <TouchableOpacity
      style={[styles.card, { backgroundColor: colors.card }]}
      onPress={() => navigation.navigate('PlaceDetail', { place: item })}
      activeOpacity={0.85}
    >
      {/* Casi ningún lugar tiene foto: el placeholder es más bajo para no
          llenar la lista de bloques vacíos */}
      <PlacePhoto item={item} style={getPhoto(item) ? styles.cardImg : styles.cardImgCompact} iconSize={40} />
      <View style={styles.cardBody}>
        <View style={styles.cardInfo}>
          <Text style={[styles.cardTitle, { color: colors.text }]}>{item.name}</Text>
          {open !== null && (
            <Text style={[styles.cardStatus, { color: open ? '#E8611A' : colors.closedColor }]}>
              {open ? t('open_status') : t('closed_status')}
            </Text>
          )}
          {todayHours && (
            <Text style={[styles.cardMeta, { color: colors.textSub }]}>{todayHours}</Text>
          )}
          {item.distance_meters != null && (
            <Text style={[styles.cardMeta, { color: colors.textSub }]}>{formatDistance(item.distance_meters, t)}</Text>
          )}
        </View>
        <TouchableOpacity
          style={styles.dirBtn}
          onPress={() => goToMap(navigation, { destination: item })}
        >
          <FitText style={styles.dirBtnText} numberOfLines={1}>{t('directions')}</FitText>
          <Ionicons name="location" size={13} color="#fff" />
        </TouchableOpacity>
      </View>
    </TouchableOpacity>
  );
});

function EventCard({ item, onPress, t, language }) {
  const { colors } = useTheme();
  const time = formatEventTime(item, t);

  return (
    <TouchableOpacity style={[styles.card, { backgroundColor: colors.card }]} onPress={onPress} activeOpacity={0.85}>
      <PlacePhoto item={item} style={styles.cardImg} iconSize={52} icon="calendar" color="#E8611A" />
      <View style={styles.cardBody}>
        <View style={styles.cardInfo}>
          <Text style={[styles.cardTitle, { color: colors.text }]}>{item.name}</Text>
          <Text style={[styles.cardStatus, { color: '#E8611A' }]}>
            {formatEventDate(item.date, t, language)}
            {time ? `  ·  ${time}` : ''}
          </Text>
          {item.description ? (
            <Text style={[styles.cardMeta, { color: colors.textSub }]} numberOfLines={2}>{item.description}</Text>
          ) : null}
          {item.address && (
            <Text style={[styles.cardMeta, { color: colors.textSub }]} numberOfLines={1}>{item.address}</Text>
          )}
        </View>
        <Ionicons name="chevron-forward" size={20} color={colors.chevron} />
      </View>
    </TouchableOpacity>
  );
}

// Estado de error de la lista: mensaje entendible y opción de reintentar
function ErrorState({ onRetry, t }) {
  const { colors } = useTheme();
  return (
    <View style={styles.emptyState}>
      <View style={[styles.emptyIconTile, { backgroundColor: colors.surface }]}>
        <Ionicons name="cloud-offline-outline" size={38} color="#E8611A" />
      </View>
      <Text style={[styles.emptyTitle, { color: colors.text }]}>{t('error_title')}</Text>
      <Text style={[styles.emptySubtitle, { color: colors.textSub }]}>{t('error_subtitle')}</Text>
      <TouchableOpacity style={styles.emptyBtn} onPress={onRetry} activeOpacity={0.85}>
        <Ionicons name="refresh" size={18} color="#fff" />
        <FitText style={styles.emptyBtnText}>{t('retry')}</FitText>
      </TouchableOpacity>
    </View>
  );
}

export default function HomeScreen({ navigation }) {
  const { width: screenWidth } = useWindowDimensions();
  const { t, language } = useTranslation();
  const { colors } = useTheme();
  // "Gastronomía" es una sola palabra y no puede partirse: en pantallas angostas
  // se achica la letra para que entre en su quinto del ancho
  const tabFontSize = Math.min(11, screenWidth / 35);

  const CATEGORIES = [
    { tKey: 'cat_gastronomy', key: 'gastronomia', icon: 'restaurant-outline' },
    { tKey: 'cat_places',     key: 'lugares',     icon: 'location-outline'   },
    { tKey: 'cat_lodging',    key: 'hoteles',      icon: 'business-outline'   },
    { tKey: 'cat_events',     key: 'events',     icon: 'calendar-outline'   },
    { tKey: 'cat_routes',     key: 'routes',     icon: 'map-outline'        },
  ];

  const { location: rawLocation, ready: locationReady } = useLocation();
  const location = useMemo(
    () => ({ lat: rawLocation.latitude, lng: rawLocation.longitude }),
    [rawLocation.latitude, rawLocation.longitude],
  );

  const [activeCategory, setActiveCategory] = useState('gastronomia');
  const [routeSubTab, setRouteSubTab] = useState('presets');
  const [deleteModalId, setDeleteModalId] = useState(null);
  const [items, setItems] = useState([]);
  const [userRoutes, setUserRoutes] = useState([]);
  const [userRoutesLoaded, setUserRoutesLoaded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [refreshing, setRefreshing] = useState(false);
  // Índice en NEARBY_RADII del radio con el que se cargó la lista de lugares
  const [nearbyTier, setNearbyTier] = useState(0);
  const [loadingMore, setLoadingMore] = useState(false);
  // Con el gesto de refrescar se mantiene la lista visible en vez del spinner
  const refreshingRef = useRef(false);
  refreshingRef.current = refreshing;
  // Al cambiar rápido de categoría sólo se aplica la respuesta de la última
  const fetchIdRef = useRef(0);

  const fetchNearby = useCallback(async (tier) => {
    const url = `${BASE_URL}/places/nearby?lat=${location.lat}&lng=${location.lng}`
      + `&radius=${NEARBY_RADII[tier]}&category=${activeCategory}`;
    const data = await fetchJson(url);
    return Array.isArray(data) ? data : [];
  }, [activeCategory, location]);

  const fetchItems = useCallback(async () => {
    const fetchId = ++fetchIdRef.current;
    if (!refreshingRef.current) setLoading(true);
    setLoadingMore(false);
    setError(null);
    try {
      let data;
      let tier = 0;
      if (activeCategory === 'routes') {
        const presets = await fetchJson(`${BASE_URL}/routes/presets`);
        const detailed = await Promise.all(
          presets.map((r) => fetchJson(`${BASE_URL}/routes/presets/${r.id}`))
        );
        // El backend no marca las predefinidas: se marcan acá para distinguirlas
        // de las del usuario (que se pueden editar y borrar)
        data = await Promise.all(detailed.map((r) => withGeometry({ ...r, is_preset: true })));
      } else if (activeCategory === 'events') {
        const events = await fetchJson(`${BASE_URL}/events`);
        data = Array.isArray(events) ? events.filter(isUpcomingEvent) : [];
      } else {
        data = await fetchNearby(tier);
        while (data.length < MIN_NEARBY_RESULTS && tier < NEARBY_RADII.length - 1) {
          tier += 1;
          data = await fetchNearby(tier);
        }
      }
      if (fetchId !== fetchIdRef.current) return;
      setNearbyTier(tier);
      setItems(Array.isArray(data) ? data : []);
    } catch (e) {
      if (fetchId !== fetchIdRef.current) return;
      // El detalle técnico no le sirve al usuario: la pantalla muestra un
      // mensaje genérico con opción de reintentar
      setError(e);
      setItems([]);
    } finally {
      if (fetchId === fetchIdRef.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, [activeCategory, fetchNearby]);

  // "Ver lugares más lejos": vuelve a pedir con el siguiente radio sin vaciar la
  // lista mientras tanto
  const loadFarther = useCallback(async () => {
    const tier = nearbyTier + 1;
    if (tier >= NEARBY_RADII.length || loadingMore) return;
    const fetchId = ++fetchIdRef.current;
    setLoadingMore(true);
    try {
      const data = await fetchNearby(tier);
      if (fetchId !== fetchIdRef.current) return;
      setNearbyTier(tier);
      setItems(data);
    } catch {
      if (fetchId === fetchIdRef.current) ToastAndroid.show(t('error_title'), ToastAndroid.SHORT);
    } finally {
      if (fetchId === fetchIdRef.current) setLoadingMore(false);
    }
  }, [nearbyTier, loadingMore, fetchNearby, t]);

  // No se pide nada hasta tener la ubicación del usuario, para no mostrar
  // lugares calculados desde la ubicación por defecto
  useEffect(() => {
    if (!locationReady) return;
    fetchItems();
  }, [locationReady, fetchItems]);

  const loadUserRoutes = useCallback(async () => {
    const saved = await readUserRoutes();
    // Primero se pinta lo que hay guardado y después llega el trazado: si no,
    // quien tiene rutas vería el estado vacío mientras responde OSRM
    setUserRoutes(saved);
    setUserRoutesLoaded(true);
    setUserRoutes(await Promise.all(saved.map(withGeometry)));
  }, []);

  const onRefresh = useCallback(() => {
    refreshingRef.current = true;
    setRefreshing(true);
    if (activeCategory === 'routes' && routeSubTab === 'user') {
      loadUserRoutes().finally(() => setRefreshing(false));
    } else {
      fetchItems();
    }
  }, [activeCategory, routeSubTab, fetchItems, loadUserRoutes]);

  // Cargar rutas del usuario cuando se activa la pestaña de rutas
  useEffect(() => {
    if (activeCategory === 'routes') loadUserRoutes();
  }, [activeCategory, loadUserRoutes]);

  useFocusEffect(
    useCallback(() => {
      loadUserRoutes();
    }, [loadUserRoutes])
  );

  const deleteUserRoute = (id) => setDeleteModalId(id);

  const confirmDeleteUserRoute = async () => {
    const updated = userRoutes.filter((r) => r.id !== deleteModalId);
    setDeleteModalId(null);
    setUserRoutes(updated);
    // Se borra de lo guardado (no se reescribe la lista en memoria, que lleva
    // además los trazados calculados)
    await removeUserRoute(deleteModalId);
  };

  const isUserTab = activeCategory === 'routes' && routeSubTab === 'user';
  const isPlacesTab = activeCategory !== 'routes' && activeCategory !== 'events';
  const listData = isUserTab ? userRoutes : items;
  const showLoading = (loading || !locationReady) && !isUserTab;
  const canLoadFarther = isPlacesTab && !error && nearbyTier < NEARBY_RADII.length - 1;

  const renderItem = useCallback(({ item }) => {
    if (activeCategory === 'events') {
      return (
        <EventCard
          item={item}
          t={t}
          language={language}
          onPress={() => navigation.navigate('EventDetail', { event: item })}
        />
      );
    }
    if (activeCategory === 'routes') {
      return (
        <RouteCard
          item={item}
          navigation={navigation}
          t={t}
          language={language}
          onDelete={isUserTab ? deleteUserRoute : undefined}
        />
      );
    }
    return <PlaceCard item={item} navigation={navigation} t={t} />;
  }, [activeCategory, isUserTab, navigation, t, language]);

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.bg }]} edges={['top']}>
      <TouchableOpacity
        style={[styles.searchRow, { backgroundColor: colors.surface }]}
        onPress={() => navigation.navigate('Search')}
        activeOpacity={0.7}
      >
        <Ionicons name="search" size={18} color={colors.placeholder} style={{ marginRight: 8 }} />
        <Text style={[styles.searchPlaceholder, { color: colors.placeholder }]}>{t('search_placeholder')}</Text>
      </TouchableOpacity>

      <View style={[styles.tabs, { borderBottomColor: colors.border }]}>
        {CATEGORIES.map((cat) => {
          const active = activeCategory === cat.key;
          return (
            <TouchableOpacity
              key={cat.key}
              style={[styles.tab, { width: screenWidth / CATEGORIES.length }]}
              onPress={() => setActiveCategory(cat.key)}
            >
              <Ionicons name={cat.icon} size={22} color={active ? '#E8611A' : colors.textSub} />
              <Text style={[styles.tabLabel, { color: active ? '#E8611A' : colors.textSub, fontSize: tabFontSize }, active && styles.tabLabelActive]}>
                {t(cat.tKey)}
              </Text>
              {active && <View style={styles.tabUnderline} />}
            </TouchableOpacity>
          );
        })}
      </View>

      {activeCategory === 'routes' && (
        <View style={[styles.routeSubTabs, { borderBottomColor: colors.border }]}>
          {[
            { key: 'presets', label: t('routes_app') },
            { key: 'user',    label: t('routes_mine') },
          ].map((tab) => {
            const active = routeSubTab === tab.key;
            return (
              <TouchableOpacity
                key={tab.key}
                style={styles.routeSubTab}
                onPress={() => setRouteSubTab(tab.key)}
              >
                <Text style={[styles.routeSubTabText, { color: active ? '#E8611A' : colors.textSub }, active && styles.routeSubTabTextActive]}>
                  {tab.label}
                </Text>
                {active && <View style={styles.routeSubTabUnderline} />}
              </TouchableOpacity>
            );
          })}
        </View>
      )}

      {showLoading
        ? <ActivityIndicator style={{ marginTop: 40 }} size="large" color="#E8611A" />
        : (
          <FlatList
            data={listData}
            keyExtractor={(item) => String(item.id)}
            renderItem={renderItem}
            contentContainerStyle={[styles.list, listData.length === 0 && styles.listEmpty]}
            showsVerticalScrollIndicator={false}
            // Las tarjetas son altas: con pocas por tanda se dibuja rápido la
            // primera pantalla y el resto a medida que se scrollea
            initialNumToRender={3}
            maxToRenderPerBatch={4}
            windowSize={7}
            // Sólo en lugares: con los WebView de las rutas podría dejar mapas en blanco
            removeClippedSubviews={isPlacesTab}
            ListHeaderComponent={isPlacesTab ? <LocationNotice style={styles.locationNotice} /> : null}
            ListFooterComponent={
              canLoadFarther && listData.length > 0 ? (
                <TouchableOpacity
                  style={[styles.moreBtn, { borderColor: colors.borderMid }]}
                  onPress={loadFarther}
                  disabled={loadingMore}
                  activeOpacity={0.85}
                >
                  {loadingMore
                    ? <ActivityIndicator size="small" color="#E8611A" />
                    : (
                      <IconLabel icon="expand-outline" iconSize={17} style={[styles.moreBtnText, { color: colors.text }]}>
                        {t('load_farther', { d: formatKm(NEARBY_RADII[nearbyTier + 1], language) })}
                      </IconLabel>
                    )
                  }
                </TouchableOpacity>
              ) : null
            }
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                onRefresh={onRefresh}
                colors={['#E8611A']}
                tintColor="#E8611A"
                progressBackgroundColor={colors.card}
              />
            }
            ListEmptyComponent={
              isUserTab
                ? (userRoutesLoaded ? <UserRoutesEmpty navigation={navigation} t={t} /> : null)
                : error
                  ? <ErrorState onRetry={fetchItems} t={t} />
                  : (
                    <Text style={[styles.emptyText, { color: colors.textMuted }]}>
                      {activeCategory === 'events' ? t('no_events') : t('no_results')}
                    </Text>
                  )
            }
          />
        )
      }

      <Modal
        visible={deleteModalId !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setDeleteModalId(null)}
      >
        <Pressable style={styles.modalOverlay} onPress={() => setDeleteModalId(null)}>
          <Pressable style={[styles.modalBox, { backgroundColor: colors.modalBg }]} onPress={() => {}}>
            <Text style={[styles.modalTitle, { color: colors.textSub, borderBottomColor: colors.modalBorder }]}>
              {t('delete_route_title')}
            </Text>
            <View style={[styles.modalItem, { borderBottomColor: colors.border }]}>
              <Text style={[styles.modalMsg, { color: colors.textSub }]}>{t('delete_route_confirm')}</Text>
            </View>
            <TouchableOpacity
              style={[styles.modalItem, { borderBottomColor: colors.border }]}
              onPress={confirmDeleteUserRoute}
              activeOpacity={0.7}
            >
              <Text style={styles.modalDestructiveText}>{t('delete')}</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.modalCancelBtn} onPress={() => setDeleteModalId(null)}>
              <Text style={[styles.modalCancelText, { color: colors.textMuted }]}>{t('cancel')}</Text>
            </TouchableOpacity>
          </Pressable>
        </Pressable>
      </Modal>

    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: 16,
    marginTop: 10,
    marginBottom: 6,
    borderRadius: 24,
    paddingHorizontal: 14,
    height: 44,
  },
  searchPlaceholder: { flex: 1, fontSize: 15 },
  tabs: {
    flexDirection: 'row',
    borderBottomWidth: 1,
  },
  tab: {
    alignItems: 'center',
    paddingVertical: 10,
    position: 'relative',
  },
  tabLabel: {
    marginTop: 3,
    alignSelf: 'stretch',
    textAlign: 'center',
  },
  tabLabelActive: { fontWeight: '600' },
  tabUnderline: {
    position: 'absolute',
    bottom: 0, left: 6, right: 6,
    height: 2,
    backgroundColor: '#E8611A',
    borderRadius: 1,
  },
  routeSubTabs: {
    flexDirection: 'row',
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  routeSubTab: {
    flex: 1,
    paddingVertical: 10,
    position: 'relative',
  },
  routeSubTabText: {
    alignSelf: 'stretch',
    textAlign: 'center',
    fontSize: 13,
    fontWeight: '500',
  },
  routeSubTabTextActive: { fontWeight: '700' },
  routeSubTabUnderline: {
    position: 'absolute',
    bottom: 0, left: 20, right: 20,
    height: 2,
    backgroundColor: '#E8611A',
    borderRadius: 1,
  },
  list: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 20,
    gap: 12,
  },
  card: {
    borderRadius: 14,
    overflow: 'hidden',
  },
  cardImg: {
    width: '100%',
    height: CARD_IMAGE_HEIGHT,
  },
  cardImgCompact: {
    width: '100%',
    height: CARD_IMAGE_COMPACT_HEIGHT,
  },
  routeCard: {
    height: CARD_HEIGHT,
    borderWidth: StyleSheet.hairlineWidth,
  },
  // El mapa toma el alto que le deja el cuerpo, así la tarjeta cierra en CARD_HEIGHT
  cardMap: {
    width: '100%',
    flex: 1,
  },
  routeCardBody: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 14,
    gap: 10,
  },
  routeCardInfo: { flex: 1 },
  routeCardTitle: { fontSize: 16, fontWeight: '600' },
  routeCardMeta: { fontSize: 12.5, marginTop: 3 },
  routeCardAction: { padding: 2 },
  cardBody: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    padding: 10,
    paddingTop: 8,
    minHeight: CARD_BODY_MIN_HEIGHT,
  },
  cardInfo: { flex: 1, marginRight: 10 },
  cardTitle: { fontSize: 17, fontWeight: '600' },
  cardStatus: { fontSize: 13, marginTop: 2, fontWeight: '500' },
  cardMeta: { fontSize: 12, marginTop: 1 },
  dirBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#E8611A',
    borderRadius: 20,
    paddingVertical: 9,
    paddingHorizontal: 14,
    gap: 5,
    flexShrink: 0,
  },
  dirBtnText: { color: '#fff', fontSize: 13, fontWeight: '500', flexShrink: 0 },
  emptyText: { textAlign: 'center', marginTop: 60, fontSize: 14 },
  locationNotice: { marginBottom: 2 },
  moreBtn: {
    justifyContent: 'center', paddingHorizontal: 12,
    borderWidth: 1, borderRadius: 24, paddingVertical: 12, minHeight: 46,
  },
  moreBtnText: { fontSize: 14.5, fontWeight: '600' },

  // Estado vacío de "Mis rutas"
  listEmpty: { flexGrow: 1, justifyContent: 'center' },
  emptyState: { alignItems: 'center', paddingHorizontal: 32, paddingBottom: 40 },
  emptyIconTile: {
    width: 76, height: 76, borderRadius: 20,
    alignItems: 'center', justifyContent: 'center',
    marginBottom: 16,
  },
  emptyIconPin: { position: 'absolute', top: 12, left: 18 },
  emptyTitle: { alignSelf: 'stretch', textAlign: 'center', fontSize: 18, fontWeight: '700', marginBottom: 6 },
  emptySubtitle: { alignSelf: 'stretch', textAlign: 'center', fontSize: 13.5, lineHeight: 19, marginBottom: 20 },
  emptyBtn: {
    flexDirection: 'row', alignItems: 'center',
    backgroundColor: '#E8611A', borderRadius: 24,
    paddingVertical: 12, paddingHorizontal: 22, gap: 6,
  },
  emptyBtnText: { color: '#fff', fontSize: 15, fontWeight: '600' },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalBox: {
    width: '82%',
    borderRadius: 16,
    paddingTop: 20,
    paddingBottom: 8,
    overflow: 'hidden',
  },
  modalTitle: {
    fontSize: 15,
    fontWeight: '600',
    textAlign: 'center',
    paddingBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    marginHorizontal: 20,
  },
  modalItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    paddingHorizontal: 24,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  modalMsg: {
    fontSize: 13,
    lineHeight: 18,
    flex: 1,
  },
  modalDestructiveText: {
    flex: 1,
    textAlign: 'center',
    fontSize: 16,
    color: '#E8344E',
    fontWeight: '600',
  },
  modalCancelBtn: {
    paddingVertical: 14,
  },
  modalCancelText: { textAlign: 'center', fontSize: 15 },
});
