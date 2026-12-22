import { useState, useEffect, useRef, useCallback, useMemo, memo } from 'react';
import {
  View, FlatList, Modal, Pressable,
  TouchableOpacity, StyleSheet, ActivityIndicator,
  useWindowDimensions, RefreshControl,
} from 'react-native';
import Text, { FitText } from '../components/AppText';
import { useLocation } from '../location';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import LeafletMap, { boundsRegion } from '../components/LeafletMap';
import PlacePhoto from '../components/PlacePhoto';
import LocationNotice from '../components/LocationNotice';
import { BASE_URL, apiFetch } from '../config';
import { formatKm } from '../format';
import {
  isOpen, formatCardHours, formatDistance,
} from '../place';
import {
  loadUserRoutes as readUserRoutes, deleteUserRoute as removeUserRoute, withGeometry, goToMap, goToRouteEditor,
} from '../userRoutes';
import { useTranslation } from '../i18n';
import { useTheme } from '../theme';
import { MODAL_MAX_WIDTH, CONTENT_MAX_WIDTH, centeredContent } from '../layout';

// Las pestañas de lugares sólo muestran lo que está a esta distancia (en
// metros) de la ubicación del usuario
const NEARBY_RADIUS = 2000;

// Todas las tarjetas de la lista miden lo mismo: la foto/mapa fija más un cuerpo
// con alto mínimo. El mínimo tiene aire de sobra sobre las 4 líneas del caso más
// largo (título + estado + horario + distancia) para que no dependa de las
// métricas de fuente del dispositivo.
const CARD_IMAGE_HEIGHT = 190;
const CARD_BODY_MIN_HEIGHT = 96;
const CARD_HEIGHT = CARD_IMAGE_HEIGHT + CARD_BODY_MIN_HEIGHT;

const CATEGORIES = [
  { tKey: 'cat_gastronomy', key: 'gastronomia', icon: 'restaurant-outline' },
  { tKey: 'cat_places',     key: 'lugares',     icon: 'business-outline'   },
  { tKey: 'cat_lodging',    key: 'hoteles',     icon: 'bed-outline'        },
  { tKey: 'cat_routes',     key: 'routes',      icon: 'map-outline'        },
];

// Deslizar horizontalmente cambia de pestaña. El gesto se activa recién tras
// moverse SWIPE_ACTIVATE_X en horizontal y se descarta si antes se movió
// SWIPE_FAIL_Y en vertical, para no pelear con el scroll de la lista.
const SWIPE_ACTIVATE_X = 25;
const SWIPE_FAIL_Y = 15;
// Para cambiar de pestaña hace falta recorrer esta distancia o soltar rápido
const SWIPE_MIN_DISTANCE = 60;
const SWIPE_MIN_VELOCITY = 500;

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
            {t(stops === 1 ? 'stops_count_one' : 'stops_count', { n: stops })}
            {distanceText ? `   ·   ${distanceText}` : ''}
          </Text>
        </View>
        {onDelete && (
          <TouchableOpacity
            style={styles.routeCardAction}
            onPress={() => onDelete(item.id)}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            accessibilityLabel={t('delete')}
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
const PlaceCard = memo(function PlaceCard({ item, navigation, t, language }) {
  const { colors } = useTheme();
  const open = isOpen(item);
  const todayHours = formatCardHours(item, t);

  return (
    <TouchableOpacity
      style={[styles.card, styles.placeCard, { backgroundColor: colors.card }]}
      onPress={() => navigation.navigate('PlaceDetail', { place: item })}
      activeOpacity={0.85}
    >
      {/* Todas las tarjetas miden CARD_HEIGHT: la foto (o su placeholder)
          ocupa lo que deja el cuerpo, como el mapa en las de rutas */}
      <PlacePhoto item={item} style={styles.cardImg} iconSize={40} />
      <View style={styles.cardBody}>
        <View style={styles.cardInfo}>
          <Text style={[styles.cardTitle, { color: colors.text }]}>{item.name}</Text>
          {open !== null && (
            <Text style={[styles.cardStatus, styles.cardOpenStatus, { color: open ? colors.openColor : colors.closedColor }]}>
              {open ? t('open_status') : t('closed_status')}
            </Text>
          )}
          {todayHours && (
            <Text style={[styles.cardMeta, { color: colors.textSub }]}>{todayHours}</Text>
          )}
          {item.distance_meters != null && (
            <Text style={[styles.cardMeta, { color: colors.textSub }]}>{formatDistance(item.distance_meters, t, language)}</Text>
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
  // se achica la letra para que entre en su cuarto del ancho
  // En tablets el contenido queda en una columna centrada, como en un teléfono:
  // en teléfonos contentWidth es igual al ancho de la pantalla
  const contentWidth = Math.min(screenWidth, CONTENT_MAX_WIDTH);
  const tabFontSize = Math.min(12, contentWidth / 30);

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
  // Con el gesto de refrescar se mantiene la lista visible en vez del spinner
  const refreshingRef = useRef(false);
  refreshingRef.current = refreshing;
  // Al cambiar rápido de categoría sólo se aplica la respuesta de la última
  const fetchIdRef = useRef(0);

  const fetchNearby = useCallback(async () => {
    const url = `${BASE_URL}/places/nearby?lat=${location.lat}&lng=${location.lng}`
      + `&radius=${NEARBY_RADIUS}&category=${activeCategory}`;
    const data = await fetchJson(url);
    // Por las dudas se descarta lo que el backend devuelva más allá del límite
    return Array.isArray(data)
      ? data.filter((p) => p.distance_meters == null || p.distance_meters <= NEARBY_RADIUS)
      : [];
  }, [activeCategory, location]);

  const fetchItems = useCallback(async () => {
    const fetchId = ++fetchIdRef.current;
    if (!refreshingRef.current) setLoading(true);
    setError(null);
    try {
      let data;
      if (activeCategory === 'routes') {
        const presets = await fetchJson(`${BASE_URL}/routes/presets`);
        const detailed = await Promise.all(
          presets.map((r) => fetchJson(`${BASE_URL}/routes/presets/${r.id}`))
        );
        // El backend no marca las predefinidas: se marcan acá para distinguirlas
        // de las del usuario (que se pueden editar y borrar)
        data = await Promise.all(detailed.map((r) => withGeometry({ ...r, is_preset: true })));
      } else {
        data = await fetchNearby();
      }
      if (fetchId !== fetchIdRef.current) return;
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

  // Tocar la pestaña que ya está activa vuelve al principio de la lista
  const listRef = useRef(null);
  const scrollToTop = () => listRef.current?.scrollToOffset({ offset: 0, animated: true });

  const isUserTab = activeCategory === 'routes' && routeSubTab === 'user';
  const isPlacesTab = activeCategory !== 'routes';
  const listData = isUserTab ? userRoutes : items;
  const showLoading = (loading || !locationReady) && !isUserTab;

  // Las sub-pestañas de rutas cuentan como dos páginas más: deslizando se pasa
  // de "Hospedaje" a "Rutas de la app" y de ahí a "Mis rutas"
  const swipeTo = useCallback((dir) => {
    if (activeCategory === 'routes') {
      if (dir > 0 && routeSubTab === 'presets') { setRouteSubTab('user'); return; }
      if (dir < 0 && routeSubTab === 'user') { setRouteSubTab('presets'); return; }
    }
    const next = CATEGORIES.findIndex((c) => c.key === activeCategory) + dir;
    if (next < 0 || next >= CATEGORIES.length) return;
    if (CATEGORIES[next].key === 'routes') setRouteSubTab('presets');
    setActiveCategory(CATEGORIES[next].key);
  }, [activeCategory, routeSubTab]);

  const swipeGesture = useMemo(() => Gesture.Pan()
    .runOnJS(true)
    .activeOffsetX([-SWIPE_ACTIVATE_X, SWIPE_ACTIVATE_X])
    .failOffsetY([-SWIPE_FAIL_Y, SWIPE_FAIL_Y])
    .onEnd((e) => {
      const fastEnough = Math.abs(e.velocityX) > SWIPE_MIN_VELOCITY;
      if (Math.abs(e.translationX) < SWIPE_MIN_DISTANCE && !fastEnough) return;
      // Deslizar hacia la izquierda avanza a la pestaña de la derecha
      swipeTo(e.translationX < 0 ? 1 : -1);
    }), [swipeTo]);

  // En "Mis rutas" el botón para crear otra queda siempre a mano (el estado
  // vacío ya trae el suyo)
  let listHeader = isPlacesTab ? <LocationNotice style={styles.locationNotice} /> : null;
  if (isUserTab && userRoutes.length > 0) {
    listHeader = (
      <TouchableOpacity
        style={[styles.newRouteBtn, { borderColor: '#E8611A' }]}
        onPress={() => goToRouteEditor(navigation, { editorKey: Date.now() })}
        activeOpacity={0.7}
      >
        <Ionicons name="add-circle-outline" size={21} color="#E8611A" />
        <FitText style={styles.newRouteText}>{t('new_route')}</FitText>
      </TouchableOpacity>
    );
  }

  const renderItem = useCallback(({ item }) => {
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
    return <PlaceCard item={item} navigation={navigation} t={t} language={language} />;
  }, [activeCategory, isUserTab, navigation, t, language]);

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.bg }]} edges={['top']}>
      <View style={styles.content}>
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
              style={[styles.tab, { width: contentWidth / CATEGORIES.length }]}
              onPress={() => (active ? scrollToTop() : setActiveCategory(cat.key))}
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

      <GestureDetector gesture={swipeGesture}>
      <View style={styles.swipeArea}>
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
                onPress={() => (active ? scrollToTop() : setRouteSubTab(tab.key))}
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
            ref={listRef}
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
            ListHeaderComponent={listHeader}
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
                      {t('no_results')}
                    </Text>
                  )
            }
          />
        )
      }
      </View>
      </GestureDetector>
      </View>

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
  content: { flex: 1, ...centeredContent },
  swipeArea: { flex: 1 },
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
  placeCard: { height: CARD_HEIGHT },
  cardImg: {
    width: '100%',
    flex: 1,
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
  cardOpenStatus: { fontSize: 15, fontWeight: '600' },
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
  newRouteBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    borderWidth: 1.5, borderStyle: 'dashed', borderRadius: 14,
    paddingVertical: 13, gap: 7,
  },
  newRouteText: { color: '#E8611A', fontSize: 16, fontWeight: '600' },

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
    maxWidth: MODAL_MAX_WIDTH,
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
