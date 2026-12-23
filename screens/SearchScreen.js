import { useRef, useEffect, useState, useMemo, useCallback } from 'react';
import {
  View, TextInput, FlatList,
  TouchableOpacity, StyleSheet, ActivityIndicator, Keyboard, StatusBar,
} from 'react-native';
import Text, { FitText, IconLabel } from '../components/AppText';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import PlacePhoto from '../components/PlacePhoto';
import CategoryChips from '../components/CategoryChips';
import LocationNotice from '../components/LocationNotice';
import { BASE_URL, apiFetch } from '../config';
import { parseQuery, searchPlaces } from '../placeSearch';
import { formatShortDistance } from '../format';
import { getCategory, PLACE_CATEGORIES } from '../category';
import { useLocation } from '../location';
import { useRouteDistances } from '../routeDistances';
import { goToMap } from '../userRoutes';
import { toggleRoutePlace, isInRoute, routePlaceCount } from '../routePicker';
import { useTranslation } from '../i18n';
import { useTheme, PRIMARY } from '../theme';
import { centeredContent } from '../layout';

// Al abrir se precargan los lugares a esta distancia (lo mismo que Inicio).
// Al tocar un filtro se cargan todos: el backend devuelve los ~1200 lugares en
// unos 60 KB comprimidos y ~0,2 s, así que conviene pedirlos de una vez y
// filtrar acá (cambiar de categoría es instantáneo) en vez de por tandas.
const NEARBY_RADIUS = 2000;
// Radio que cubre todos los lugares cargados (el más lejano está a ~14 km)
const ALL_RADIUS = 50000;

// Tandas de dibujo de la lista: con ~1200 filas se dibujan de a poco mientras
// se scrollea, así la primera pantalla aparece sin esperar a las demás
const LIST_INITIAL = 10;
const LIST_BATCH = 10;

// "Ver en mapa" lleva como mucho esta cantidad de lugares (los más cercanos):
// con más, los marcadores se tapan entre sí y el mapa se pone lento
const MAP_MAX_PLACES = 200;

// La búsqueda es local (sobre todos los lugares ya cargados): basta una pausa
// corta para no recalcular en cada letra
const MIN_QUERY_LENGTH = 2;
const SEARCH_DEBOUNCE_MS = 150;

// Peor coincidencia primero en el orden: nombre exacto o plural, nombre con
// error de tipeo, dirección
const matchTier = (score) => (score <= 1 ? 0 : score < 3 ? 1 : 2);


// Explorar: listado de lugares con filtro por categoría, orden y búsqueda por
// nombre. Es la misma pantalla desde Inicio y desde el Mapa. El editor de rutas
// la abre con `pickForRoute` para elegir paradas: tocar un lugar lo agrega (o
// lo quita) de la ruta en vez de abrir su detalle.
export default function SearchScreen({ navigation, route }) {
  const { t, language } = useTranslation();
  const { colors } = useTheme();
  const { location, ready: locationReady, hasFix } = useLocation();
  const [query, setQuery] = useState('');
  const [searchText, setSearchText] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => setSearchText(query.trim()), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [query]);
  const clear = useCallback(() => { setQuery(''); setSearchText(''); }, []);
  const inputRef = useRef(null);

  // "Ver la lista completa" de Inicio abre Explorar con la categoría elegida y
  // ya con todos los lugares
  const initialCategory = route?.params?.category ?? null;
  const [category, setCategory] = useState(initialCategory ?? 'all');
  // 'nearby': sólo los cercanos (al abrir). 'all': todos (al tocar un filtro)
  const [scope, setScope] = useState(initialCategory ? 'all' : 'nearby');
  const [sort, setSort] = useState('near');
  const [places, setPlaces] = useState({ nearby: null, all: null });
  const [placesLoading, setPlacesLoading] = useState(false);
  const [placesError, setPlacesError] = useState(false);
  const requestIdRef = useRef(0);

  const pickForRoute = route?.params?.pickForRoute === true;
  // Cambia con cada lugar agregado o quitado, para redibujar las marcas
  const [pickVersion, setPickVersion] = useState(0);
  const togglePick = (place) => {
    toggleRoutePlace(place);
    setPickVersion((v) => v + 1);
  };
  const stopCount = pickForRoute ? routePlaceCount() : 0;
  // Con edge-to-edge Android no achica la pantalla al abrir el teclado: se deja
  // abajo el espacio que éste tapa, así la lista y el botón "Listo" quedan
  // encima. La superposición se mide (debajo puede estar la barra de pestañas)
  const bodyRef = useRef(null);
  const [keyboardInset, setKeyboardInset] = useState(0);
  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', (e) => {
      const keyboardTop = e.endCoordinates.screenY;
      // measureInWindow no cuenta la barra de estado; el teclado sí (pantalla)
      bodyRef.current?.measureInWindow((x, y, w, h) => {
        const bottom = y + h + (StatusBar.currentHeight ?? 0);
        setKeyboardInset(Math.max(0, bottom - keyboardTop));
      });
    });
    const hide = Keyboard.addListener('keyboardDidHide', () => setKeyboardInset(0));
    return () => { show.remove(); hide.remove(); };
  }, []);

  const isSearching = searchText.length >= MIN_QUERY_LENGTH;
  // Qué se escribió: la categoría que nombra ("hotel", "comida", "museo"...) y
  // las palabras a buscar en el nombre o la dirección
  const parsed = useMemo(() => (isSearching ? parseQuery(searchText) : null), [isSearching, searchText]);
  // Buscar necesita todos los lugares, no sólo los cercanos
  const activeScope = isSearching ? 'all' : scope;

  // Si lo escrito nombra una categoría se marca su filtro; al dejar de
  // nombrarla se vuelve a "Todos" (salvo que el usuario haya elegido otro)
  const detectedCategory = parsed?.category ?? null;
  const autoCategoryRef = useRef(null);
  useEffect(() => {
    if (detectedCategory) {
      setCategory((current) => {
        if (current !== detectedCategory) autoCategoryRef.current = detectedCategory;
        return detectedCategory;
      });
    } else if (autoCategoryRef.current) {
      const auto = autoCategoryRef.current;
      autoCategoryRef.current = null;
      setCategory((current) => (current === auto ? 'all' : current));
    }
  }, [detectedCategory]);

  // Sólo se abre el teclado si se entró a buscar; si se llegó desde "Ver la
  // lista completa" lo primero es la lista
  useEffect(() => {
    if (initialCategory) return undefined;
    const timeout = setTimeout(() => inputRef.current?.focus(), 50);
    return () => clearTimeout(timeout);
  }, []);

  // Si la ubicación cambia, las distancias guardadas ya no sirven
  useEffect(() => {
    setPlaces({ nearby: null, all: null });
  }, [location.latitude, location.longitude]);

  const loadPlaces = useCallback(async () => {
    const requestId = ++requestIdRef.current;
    setPlacesLoading(true);
    setPlacesError(false);
    const radius = activeScope === 'all' ? ALL_RADIUS : NEARBY_RADIUS;
    try {
      const res = await apiFetch(
        `${BASE_URL}/places/nearby?lat=${location.latitude}&lng=${location.longitude}&radius=${radius}`,
      );
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      if (requestId !== requestIdRef.current) return;
      const list = Array.isArray(json)
        ? json.filter((p) => p.distance_meters == null || p.distance_meters <= radius)
        : [];
      setPlaces((prev) => ({ ...prev, [activeScope]: list }));
    } catch {
      if (requestId !== requestIdRef.current) return;
      setPlacesError(true);
    } finally {
      if (requestId === requestIdRef.current) setPlacesLoading(false);
    }
  }, [activeScope, location.latitude, location.longitude]);

  // Se pide recién con la ubicación resuelta (o descartada), y una sola vez
  // por alcance: después cambiar de filtro no vuelve a ir al backend
  useEffect(() => {
    if (locationReady && places[activeScope] == null) loadPlaces();
  }, [locationReady, activeScope, places, loadPlaces]);

  // Tocar cualquier filtro (también "Todos") pasa a mostrar todos los lugares
  const changeCategory = (key) => {
    autoCategoryRef.current = null;
    setCategory(key);
    setScope('all');
  };

  // Se busca en todos los lugares y después se filtra por categoría, así se
  // sabe si el filtro es lo único que esconde resultados
  const searchMatches = useMemo(() => {
    if (!isSearching || places.all == null) return [];
    return searchPlaces(places.all, parsed.terms);
  }, [isSearching, places.all, parsed]);
  const searchFiltered = useMemo(
    () => (category === 'all' ? searchMatches : searchMatches.filter((r) => r.place.category === category)),
    [searchMatches, category],
  );

  const browseFiltered = useMemo(() => {
    const list = places[scope] ?? [];
    return category === 'all' ? list : list.filter((p) => p.category === category);
  }, [places, scope, category]);

  // Lo que se va a listar, antes de ordenarlo
  const ranked = useMemo(
    () => (isSearching ? searchFiltered : browseFiltered.map((place) => ({ place, score: 0 }))),
    [isSearching, searchFiltered, browseFiltered],
  );
  // Distancia por la calle (la misma de "Cómo llegar" y del detalle). Mientras
  // llega se ordena con la línea recta
  const rankedPlaces = useMemo(() => ranked.map((r) => r.place), [ranked]);
  const distanceOf = useRouteDistances(rankedPlaces, location, hasFix);
  const metersOf = useCallback(
    (p) => distanceOf(p) ?? p.distance_meters ?? Infinity,
    [distanceOf],
  );

  // Al buscar van primero las mejores coincidencias; dentro de cada grupo, el
  // orden elegido (más cerca o por nombre)
  const items = useMemo(() => {
    const byOrder = sort === 'name'
      ? (a, b) => (a.name ?? '').localeCompare(b.name ?? '', language)
      : (a, b) => metersOf(a) - metersOf(b);
    return [...ranked]
      .sort((a, b) => matchTier(a.score) - matchTier(b.score) || byOrder(a.place, b.place))
      .map((r) => r.place);
  }, [ranked, sort, language, metersOf]);

  const loading = placesLoading || !locationReady || places[activeScope] == null;
  const showSpinner = loading && items.length === 0 && !placesError;

  const openOnMap = () => {
    const nearest = [...items]
      .filter((p) => p.lat != null && p.lng != null)
      .sort((a, b) => metersOf(a) - metersOf(b))
      .slice(0, MAP_MAX_PLACES);
    if (nearest.length === 0) return;
    goToMap(navigation, { showPlaces: nearest, showCategory: category });
  };

  const renderItem = ({ item }) => {
    const itemCategory = getCategory(item.category);
    // Sin ubicación real la distancia sería desde el centro: no se muestra
    const distance = formatShortDistance(distanceOf(item), language);
    const picked = pickForRoute && isInRoute(item.id);

    return (
      <TouchableOpacity
        style={[styles.item, { borderBottomColor: colors.border }]}
        onPress={() => (pickForRoute ? togglePick(item) : navigation.navigate('PlaceDetail', { place: item }))}
        activeOpacity={0.7}
        accessibilityState={pickForRoute ? { selected: picked } : undefined}
      >
        <PlacePhoto item={item} style={styles.itemPhoto} iconSize={26} />
        <View style={styles.itemInfo}>
          <Text style={[styles.itemName, { color: colors.text }]} numberOfLines={2}>{item.name}</Text>
          {itemCategory.tKey && (
            <View style={styles.itemCategory}>
              <Ionicons name={itemCategory.icon} size={15} color={itemCategory.color} />
              <Text style={[styles.itemMeta, { color: colors.textSub }]} numberOfLines={1}>{t(itemCategory.tKey)}</Text>
            </View>
          )}
          {item.address && (
            <Text style={[styles.itemMeta, { color: colors.textSub }]} numberOfLines={1}>{item.address}</Text>
          )}
        </View>
        {distance && (
          <View style={styles.distance}>
            <FitText style={styles.distanceText} numberOfLines={1}>{distance}</FitText>
          </View>
        )}
        {pickForRoute && (
          <Ionicons
            name={picked ? 'checkmark-circle' : 'add-circle-outline'}
            size={30}
            color={picked ? colors.openColor : PRIMARY}
          />
        )}
      </TouchableOpacity>
    );
  };

  const countText = isSearching
    ? t(items.length === 1 ? 'count_results_one' : 'count_results', { n: items.length })
    : scope === 'nearby'
      ? t(items.length === 1 ? 'count_within_one' : 'count_within', { n: items.length, d: `${NEARBY_RADIUS / 1000} km` })
      : t(items.length === 1 ? 'count_places_one' : 'places_count', { n: items.length });

  const sortOptions = [
    { key: 'near', label: t('sort_nearest') },
    { key: 'name', label: t('sort_name') },
  ];

  const listHeader = (
    <View>
      <LocationNotice style={styles.locationNotice} />
      {items.length > 0 && (
        <Text style={[styles.count, { color: colors.textSub }]}>{countText}</Text>
      )}
    </View>
  );

  // Elegir una categoría desde "sin resultados" borra lo escrito
  const browseCategory = (key) => {
    clear();
    changeCategory(key);
  };

  // Sin resultados nunca es un callejón sin salida: si el filtro es lo que los
  // esconde se ofrece buscar en todas las categorías; si no, se sugieren las
  // categorías para seguir explorando
  const renderEmpty = () => {
    if (placesError) {
      return (
        <View style={styles.empty}>
          <Text style={[styles.emptyTitle, { color: colors.text }]}>{t('error_title')}</Text>
          <Text style={[styles.emptyText, { color: colors.textSub, marginTop: 6 }]}>{t('error_subtitle')}</Text>
          <TouchableOpacity style={styles.emptyBtn} onPress={loadPlaces} activeOpacity={0.85}>
            <FitText style={styles.emptyBtnText}>{t('retry')}</FitText>
          </TouchableOpacity>
        </View>
      );
    }
    if (isSearching) {
      if (category !== 'all' && searchMatches.length > 0) {
        return (
          <View style={styles.empty}>
            <Text style={[styles.emptyText, { color: colors.textMuted }]}>{t('no_results_short')}</Text>
            <TouchableOpacity style={styles.emptyBtn} onPress={() => changeCategory('all')} activeOpacity={0.85}>
              <FitText style={styles.emptyBtnText}>{t('search_all_categories')}</FitText>
            </TouchableOpacity>
          </View>
        );
      }
      return (
        <View style={styles.empty}>
          <Text style={[styles.emptyTitle, { color: colors.text }]}>{t('no_results_for', { q: searchText })}</Text>
          <Text style={[styles.emptyText, { color: colors.textSub, marginTop: 6 }]}>{t('no_results_hint')}</Text>
          <View style={styles.suggestions}>
            {PLACE_CATEGORIES.map((c) => (
              <TouchableOpacity
                key={c.key}
                style={[styles.suggestion, { borderColor: colors.borderMid }]}
                onPress={() => browseCategory(c.key)}
                activeOpacity={0.8}
              >
                <Ionicons name={c.icon} size={18} color={c.color} />
                <FitText style={[styles.suggestionText, { color: colors.text }]} numberOfLines={1}>{t(c.tKey)}</FitText>
              </TouchableOpacity>
            ))}
          </View>
        </View>
      );
    }
    return (
      <View style={styles.empty}>
        <Text style={[styles.emptyText, { color: colors.textMuted }]}>{t('no_results')}</Text>
      </View>
    );
  };

  // Al final de los cercanos se ofrece ver todos
  const listFooter = !isSearching && scope === 'nearby' && !placesError && !loading ? (
    <TouchableOpacity
      style={[styles.moreBtn, { borderColor: colors.borderMid }]}
      onPress={() => setScope('all')}
      activeOpacity={0.8}
    >
      <IconLabel icon="list-outline" style={[styles.moreBtnText, { color: colors.text }]}>
        {t('see_all_places')}
      </IconLabel>
    </TouchableOpacity>
  ) : null;

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.bg }]} edges={['top']}>
      <View style={[styles.header, { backgroundColor: colors.surface }]}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn} accessibilityLabel={t('back')}>
          <Ionicons name="arrow-back" size={22} color={colors.backIcon} />
        </TouchableOpacity>
        <TextInput
          ref={inputRef}
          style={[styles.input, { color: colors.text }]}
          placeholder={t('search_placeholder')}
          placeholderTextColor={colors.placeholder}
          value={query}
          onChangeText={setQuery}
          returnKeyType="search"
          autoCorrect={false}
        />
        {loading && items.length > 0 && (
          <ActivityIndicator size="small" color={PRIMARY} style={styles.headerSpinner} />
        )}
        {query.length > 0 && (
          <TouchableOpacity onPress={clear} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }} accessibilityLabel={t('clear_search')}>
            <Ionicons name="close-circle" size={18} color={colors.textMuted} />
          </TouchableOpacity>
        )}
      </View>

      <View>
        <CategoryChips value={category} onChange={changeCategory} style={styles.chips} />
      </View>

      <View style={styles.toolbar}>
        <View style={[styles.segment, { borderColor: colors.borderMid }]}>
          {sortOptions.map((o) => {
            const active = sort === o.key;
            return (
              <TouchableOpacity
                key={o.key}
                style={[styles.segmentBtn, active && styles.segmentBtnActive]}
                onPress={() => setSort(o.key)}
                activeOpacity={0.8}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
              >
                <FitText style={[styles.segmentText, { color: active ? '#fff' : colors.textSub }]}>{o.label}</FitText>
              </TouchableOpacity>
            );
          })}
        </View>
        <View style={{ flex: 1 }} />
        {!pickForRoute && (
        <TouchableOpacity
          style={[styles.mapBtn, { borderColor: colors.borderMid }]}
          onPress={openOnMap}
          disabled={items.length === 0}
          activeOpacity={0.8}
        >
          <Ionicons name="map-outline" size={16} color={items.length === 0 ? colors.textMuted : PRIMARY} />
          <FitText style={[styles.mapBtnText, { color: items.length === 0 ? colors.textMuted : colors.text }]}>
            {t('view_on_map')}
          </FitText>
        </TouchableOpacity>
        )}
      </View>

      <View ref={bodyRef} style={styles.body} collapsable={false}>
      <View style={[styles.body, { marginBottom: keyboardInset }]}>
      {showSpinner
        ? <ActivityIndicator style={{ marginTop: 40 }} size="large" color={PRIMARY} />
        : (
          <FlatList
            data={items}
            keyExtractor={(item) => String(item.id)}
            renderItem={renderItem}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            contentContainerStyle={styles.list}
            ListHeaderComponent={listHeader}
            ListEmptyComponent={renderEmpty}
            ListFooterComponent={listFooter}
            initialNumToRender={LIST_INITIAL}
            maxToRenderPerBatch={LIST_BATCH}
            windowSize={9}
            removeClippedSubviews
            extraData={pickVersion}
          />
        )
      }

      {/* Al elegir paradas: volver al editor con lo elegido (recién con al
          menos una; sin ninguna se vuelve con la flecha) */}
      {pickForRoute && stopCount > 0 && (
        <View style={[styles.pickBar, { borderTopColor: colors.border, backgroundColor: colors.bg }]}>
          <TouchableOpacity style={styles.pickBtn} onPress={() => navigation.goBack()} activeOpacity={0.85}>
            <Ionicons name="checkmark" size={20} color="#fff" />
            <FitText style={styles.pickBtnText} numberOfLines={1}>
              {`${t('done')} · ${t(stopCount === 1 ? 'stops_count_one' : 'stops_count', { n: stopCount })}`}
            </FitText>
          </TouchableOpacity>
        </View>
      )}
      </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, ...centeredContent },
  body: { flex: 1 },
  header: {
    flexDirection: 'row', alignItems: 'center',
    marginHorizontal: 12, marginTop: 10,
    borderRadius: 24, paddingHorizontal: 12, height: 44,
  },
  backBtn: { marginRight: 6 },
  headerSpinner: { marginRight: 8 },
  input: { flex: 1, fontSize: 15 },
  chips: { paddingHorizontal: 12, paddingTop: 10, paddingBottom: 2 },
  toolbar: {
    flexDirection: 'row', alignItems: 'center',
    paddingHorizontal: 12, paddingTop: 10, paddingBottom: 4,
  },
  segment: {
    flexDirection: 'row', borderWidth: 1, borderRadius: 18, padding: 2,
  },
  segmentBtn: { borderRadius: 16, paddingVertical: 6, paddingHorizontal: 12 },
  segmentBtnActive: { backgroundColor: PRIMARY },
  segmentText: { fontSize: 13, fontWeight: '600' },
  mapBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 5,
    borderWidth: 1, borderRadius: 18, paddingVertical: 7, paddingHorizontal: 12,
  },
  mapBtnText: { fontSize: 13, fontWeight: '600' },
  list: { paddingHorizontal: 16, paddingTop: 2, paddingBottom: 20 },
  locationNotice: { marginTop: 8 },
  count: { fontSize: 12, marginTop: 8, marginBottom: 2 },
  item: {
    flexDirection: 'row', alignItems: 'center',
    paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth, gap: 12,
  },
  itemPhoto: { width: 64, height: 64, borderRadius: 12, flexShrink: 0 },
  itemInfo: { flex: 1 },
  itemName: { fontSize: 17, fontWeight: '600' },
  itemCategory: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 3 },
  itemMeta: { fontSize: 14, marginTop: 2, flexShrink: 1 },
  distance: { alignItems: 'center', flexShrink: 0, minWidth: 62 },
  distanceText: { color: PRIMARY, fontSize: 17, fontWeight: '700' },
  empty: { alignItems: 'center', marginTop: 50, paddingHorizontal: 24 },
  emptyTitle: { fontSize: 16, fontWeight: '600', textAlign: 'center' },
  emptyText: { textAlign: 'center', fontSize: 14 },
  emptyBtn: {
    marginTop: 16, backgroundColor: PRIMARY, borderRadius: 20,
    paddingVertical: 10, paddingHorizontal: 18,
  },
  suggestions: { marginTop: 16, alignSelf: 'stretch', gap: 8 },
  suggestion: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    borderWidth: 1, borderRadius: 22, paddingVertical: 10, paddingHorizontal: 16,
  },
  suggestionText: { fontSize: 15, fontWeight: '600' },
  emptyBtnText: { color: '#fff', fontSize: 14, fontWeight: '600' },
  moreBtn: {
    marginTop: 16, borderWidth: 1, borderRadius: 20,
    paddingVertical: 10, paddingHorizontal: 16,
  },
  moreBtnText: { fontSize: 14, fontWeight: '500' },
  pickBar: { paddingHorizontal: 16, paddingVertical: 12, borderTopWidth: StyleSheet.hairlineWidth },
  pickBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
    backgroundColor: PRIMARY, borderRadius: 26, paddingVertical: 14,
  },
  pickBtnText: { color: '#fff', fontSize: 16, fontWeight: '600' },
});
