import { useState, useEffect, useRef } from 'react';
import {
  View, ScrollView, TouchableOpacity, StyleSheet, Animated,
  Linking, Share, Modal, Pressable, ToastAndroid, Alert,
} from 'react-native';
import Text from '../components/AppText';
import LeafletMap from '../components/LeafletMap';
import PlacePhoto from '../components/PlacePhoto';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BASE_URL, apiFetch } from '../config';
import { haversineMeters } from '../osrm';
import { toAbsoluteUrl } from '../format';
import { getCategory } from '../category';
import { useLocation } from '../location';
import { isOpen, formatTodayHours, formatDistance, getWeeklyHours, isAlwaysOpen } from '../place';
import { loadUserRoutes, addPlaceToUserRoute, goToMap, goToRouteEditor } from '../userRoutes';
import { useTranslation } from '../i18n';
import { useTheme } from '../theme';
import { MODAL_MAX_WIDTH, centeredContent } from '../layout';

function ActionButton({ icon, label, onPress, primary, colors }) {
  return (
    <TouchableOpacity style={styles.action} onPress={onPress} activeOpacity={0.8}>
      <View style={[
        styles.actionIcon,
        primary ? styles.actionIconPrimary : { borderColor: colors.borderMid },
      ]}>
        <Ionicons name={icon} size={20} color={primary ? '#fff' : '#E8611A'} />
      </View>
      <Text style={[styles.actionLabel, { color: colors.text }]} numberOfLines={2}>{label}</Text>
    </TouchableOpacity>
  );
}

function InfoRow({ icon, text, colors }) {
  return (
    <View style={styles.infoRow}>
      <Ionicons name={icon} size={19} color="#E8611A" />
      <Text style={[styles.infoText, { color: colors.text }]}>{text}</Text>
    </View>
  );
}

// Selector de ruta para agregar el lugar: una nueva o una de "Mis rutas"
function AddToRouteModal({ visible, onClose, onNewRoute, onPickRoute, routes, colors, t }) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.modalOverlay} onPress={onClose}>
        <Pressable style={[styles.modalBox, { backgroundColor: colors.modalBg }]} onPress={() => {}}>
          <Text style={[styles.modalTitle, { color: colors.textSub, borderBottomColor: colors.modalBorder }]}>
            {t('add_to_route')}
          </Text>
          <ScrollView style={styles.modalList}>
            <TouchableOpacity
              style={[styles.modalItem, { borderBottomColor: colors.border }]}
              onPress={onNewRoute}
              activeOpacity={0.7}
            >
              <Ionicons name="add-circle-outline" size={20} color="#E8611A" />
              <Text style={[styles.modalItemText, { color: '#E8611A' }]}>{t('new_route')}</Text>
            </TouchableOpacity>
            {routes.map((r) => (
              <TouchableOpacity
                key={r.id}
                style={[styles.modalItem, { borderBottomColor: colors.border }]}
                onPress={() => onPickRoute(r)}
                activeOpacity={0.7}
              >
                <Ionicons name="map-outline" size={19} color={colors.textSub} />
                <Text style={[styles.modalItemText, { color: colors.text }]} numberOfLines={1}>{r.name}</Text>
                <Text style={[styles.modalItemMeta, { color: colors.textMuted }]}>
                  {t(r.places?.length === 1 ? 'stops_count_one' : 'stops_count', { n: r.places?.length ?? 0 })}
                </Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
          <TouchableOpacity style={styles.modalCancelBtn} onPress={onClose}>
            <Text style={[styles.modalCancelText, { color: colors.textMuted }]}>{t('cancel')}</Text>
          </TouchableOpacity>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

export default function PlaceDetailScreen({ route, navigation }) {
  const { t, language } = useTranslation();
  const { colors, isDark } = useTheme();
  const { location, hasFix } = useLocation();

  // Desde la búsqueda o el mapa el lugar llega con pocos campos: se completa
  // con el detalle del backend sin perder lo que ya se tenía (p. ej. distancia)
  const [place, setPlace] = useState(route.params.place);
  const [routePickerVisible, setRoutePickerVisible] = useState(false);
  const [userRoutes, setUserRoutes] = useState([]);

  // El nombre ya está en grande debajo de la foto: el título de la cabecera
  // aparece recién cuando ese nombre sale de la pantalla al scrollear
  const scrollY = useRef(new Animated.Value(0)).current;
  const [detailsY, setDetailsY] = useState(0);
  const [nameBottom, setNameBottom] = useState(0);
  const titleAt = detailsY + nameBottom;
  const titleOpacity = titleAt > 0
    ? scrollY.interpolate({ inputRange: [titleAt - 24, titleAt], outputRange: [0, 1], extrapolate: 'clamp' })
    : 0;

  useEffect(() => {
    let cancelled = false;
    const { id } = route.params.place;
    if (id == null) return undefined;
    apiFetch(`${BASE_URL}/places/${id}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((detail) => {
        if (!cancelled && detail) setPlace((prev) => ({ ...prev, ...detail }));
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [route.params.place]);

  const category = getCategory(place.category);
  const open = isOpen(place);
  const todayHours = formatTodayHours(place, t);
  const hasMap = place.lat != null && place.lng != null;

  // Sin ubicación real la distancia sería desde el centro: mejor no mostrarla
  const distanceMeters = !hasFix || !hasMap
    ? null
    : place.distance_meters ?? haversineMeters(location.latitude, location.longitude, place.lat, place.lng);
  const distance = formatDistance(distanceMeters, t, language);

  const weekly = place.opening_hours ? getWeeklyHours(place, t) : null;
  // Si abre 24 horas todos los días no tiene sentido listar los siete
  const alwaysOpen = weekly != null && isAlwaysOpen(place);
  const website = toAbsoluteUrl(place.website);
  const phone = place.phone?.replace(/[^\d+]/g, '');

  const openUrl = (url) => Linking.openURL(url).catch(() => Alert.alert(t('open_external_error')));

  const share = () => {
    const lines = [place.name, place.address];
    if (hasMap) lines.push(`https://www.google.com/maps/search/?api=1&query=${place.lat},${place.lng}`);
    Share.share({ message: lines.filter(Boolean).join('\n') }).catch(() => {});
  };

  const openRoutePicker = async () => {
    setUserRoutes(await loadUserRoutes());
    setRoutePickerVisible(true);
  };

  const addToNewRoute = () => {
    setRoutePickerVisible(false);
    goToRouteEditor(navigation, { initialPlaces: [place], editorKey: Date.now() });
  };

  const addToRoute = async (userRoute) => {
    setRoutePickerVisible(false);
    try {
      const added = await addPlaceToUserRoute(userRoute.id, place);
      ToastAndroid.show(
        t(added ? 'added_to_route' : 'already_in_route', { name: userRoute.name }),
        ToastAndroid.SHORT,
      );
    } catch {
      ToastAndroid.show(t('save_error'), ToastAndroid.SHORT);
    }
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.bg }]}>
      <SafeAreaView edges={['top']} style={{ backgroundColor: colors.bg }}>
        <View style={[styles.header, { borderBottomColor: colors.border }]}>
          <TouchableOpacity onPress={() => navigation.goBack()} style={styles.headerBtn} accessibilityLabel={t('back')}>
            <Ionicons name="arrow-back" size={22} color={colors.backIcon} />
          </TouchableOpacity>
          <Animated.Text
            style={[styles.headerTitle, { color: colors.text, opacity: titleOpacity }]}
            numberOfLines={1}
            importantForAccessibility="no"
          >
            {place.name}
          </Animated.Text>
          {/* Espejo del botón de volver, para que el título quede centrado */}
          <View style={styles.headerBtn} />
        </View>
      </SafeAreaView>

      <Animated.ScrollView
        contentContainerStyle={styles.scroll}
        showsVerticalScrollIndicator={false}
        scrollEventThrottle={16}
        onScroll={Animated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }], { useNativeDriver: true })}
      >
        <PlacePhoto item={place} style={styles.photo} iconSize={56} />

        <View style={styles.details} onLayout={(e) => setDetailsY(e.nativeEvent.layout.y)}>
          <Text
            style={[styles.name, { color: colors.text }]}
            onLayout={(e) => setNameBottom(e.nativeEvent.layout.y + e.nativeEvent.layout.height)}
          >
            {place.name}
          </Text>

          {category.tKey && (
            <View style={[styles.chip, { backgroundColor: `${category.color}22` }]}>
              <Ionicons name={category.icon} size={13} color={category.color} />
              <Text style={[styles.chipText, { color: category.color }]} numberOfLines={1}>{t(category.tKey)}</Text>
            </View>
          )}

          {(open !== null || todayHours) && (
            <Text style={[styles.statusLine, { color: colors.textSub }]}>
              {open !== null && (
                <Text style={{ color: open ? colors.openColor : colors.closedColor, fontWeight: '600' }}>
                  {open ? t('open_status') : t('closed_status')}
                </Text>
              )}
              {open !== null && todayHours ? '  ·  ' : ''}
              {todayHours}
            </Text>
          )}
          {distance && (
            <Text style={[styles.metaText, { color: colors.textSub }]}>{distance}</Text>
          )}

          <View style={styles.actions}>
            {hasMap && (
              <ActionButton
                icon="navigate" label={t('directions')} primary colors={colors}
                onPress={() => goToMap(navigation, { destination: place })}
              />
            )}
            <ActionButton icon="add-circle-outline" label={t('add_to_route_short')} colors={colors} onPress={openRoutePicker} />
            {phone ? (
              <ActionButton icon="call" label={t('call')} colors={colors} onPress={() => openUrl(`tel:${phone}`)} />
            ) : null}
            {website && (
              <ActionButton icon="globe-outline" label={t('website')} colors={colors} onPress={() => openUrl(website)} />
            )}
            <ActionButton icon="share-social-outline" label={t('share')} colors={colors} onPress={share} />
          </View>

          {/* Teléfono y web ya tienen su botón arriba ("Llamar", "Sitio web"):
              acá sólo va la dirección, con el mapa debajo */}
          {place.address && (
            <View style={[styles.section, { borderTopColor: colors.border }]}>
              <InfoRow icon="location-outline" text={place.address} colors={colors} />
            </View>
          )}

          {hasMap ? (
            // Debajo de la dirección, para ubicarla de un vistazo. No es interactivo:
            // tocarlo abre el lugar en la pantalla de mapa
            <TouchableOpacity
              style={styles.mapContainer}
              activeOpacity={0.85}
              onPress={() => goToMap(navigation, { focus: place })}
            >
              <LeafletMap
                style={StyleSheet.absoluteFill}
                initialRegion={{
                  latitude: place.lat, longitude: place.lng,
                  latitudeDelta: 0.006, longitudeDelta: 0.006,
                }}
                markers={[{ id: place.id, lat: place.lat, lng: place.lng, name: place.name, category: place.category }]}
                isDark={isDark}
                interactive={false}
              />
            </TouchableOpacity>
          ) : (
            <View style={[styles.mapContainer, styles.noMap, { backgroundColor: colors.noMapBg }]}>
              <Ionicons name="map-outline" size={28} color={colors.noMapText} />
              <Text style={[styles.noMapText, { color: colors.noMapText }]}>{t('location_unavailable')}</Text>
            </View>
          )}

          {weekly && (
            <View style={[styles.section, { borderTopColor: colors.border }]}>
              <Text style={[styles.sectionTitle, { color: colors.text }]}>{t('weekly_hours')}</Text>
              {alwaysOpen ? (
                <Text style={[styles.hoursAlways, { color: colors.textSub }]}>{t('open_24_7')}</Text>
              ) : weekly.map(({ dayIndex, text, isToday }) => (
                <View key={dayIndex} style={styles.hoursRow}>
                  <Text style={[
                    styles.hoursDay,
                    { color: isToday ? '#E8611A' : colors.text },
                    isToday && styles.hoursToday,
                  ]}>
                    {t(`day_${dayIndex}`)}
                  </Text>
                  <Text style={[
                    styles.hoursText,
                    { color: isToday ? '#E8611A' : colors.textSub },
                    isToday && styles.hoursToday,
                  ]}>
                    {text ?? '—'}
                  </Text>
                </View>
              ))}
            </View>
          )}

        </View>

      </Animated.ScrollView>

      <AddToRouteModal
        visible={routePickerVisible}
        onClose={() => setRoutePickerVisible(false)}
        onNewRoute={addToNewRoute}
        onPickRoute={addToRoute}
        routes={userRoutes}
        colors={colors}
        t={t}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },

  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 4,
    paddingVertical: 4,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  headerBtn: { width: 52, height: 44, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { flex: 1, textAlign: 'center', fontSize: 17, fontWeight: '600' },

  scroll: { paddingBottom: 24, ...centeredContent },
  photo: { width: '100%', height: 210 },
  details: { paddingHorizontal: 16, paddingTop: 14 },
  name: { fontSize: 22, fontWeight: '700' },

  chip: {
    flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start',
    minWidth: 136, gap: 5, borderRadius: 12, paddingVertical: 4, paddingHorizontal: 10, marginTop: 8,
  },
  chipText: { flexGrow: 1, textAlign: 'center', fontSize: 12.5, fontWeight: '600' },

  statusLine: { fontSize: 14.5, marginTop: 10 },
  metaText: { fontSize: 14, marginTop: 3 },

  actions: { flexDirection: 'row', marginHorizontal: -12, marginTop: 18 },
  action: { flex: 1, alignItems: 'center', gap: 6 },
  actionIcon: {
    width: 46, height: 46, borderRadius: 23, borderWidth: 1,
    alignItems: 'center', justifyContent: 'center',
  },
  actionIconPrimary: { backgroundColor: '#E8611A', borderColor: '#E8611A' },
  actionLabel: { alignSelf: 'stretch', textAlign: 'center', fontSize: 12, fontWeight: '500' },

  section: {
    borderTopWidth: StyleSheet.hairlineWidth,
    marginTop: 18,
    paddingTop: 14,
    gap: 12,
  },
  sectionTitle: { fontSize: 16, fontWeight: '700' },
  infoRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  infoText: { flex: 1, fontSize: 14.5 },

  hoursRow: { flexDirection: 'row', gap: 8, marginTop: -4 },
  hoursDay: { flex: 1, fontSize: 14.5 },
  hoursText: { flex: 1.3, textAlign: 'right', fontSize: 14.5 },
  hoursToday: { fontWeight: '700' },
  hoursAlways: { fontSize: 14.5, marginTop: -4 },

  mapContainer: {
    height: 170,
    marginTop: 16,
    borderRadius: 14,
    overflow: 'hidden',
  },
  noMap: { alignItems: 'center', justifyContent: 'center', gap: 8 },
  noMapText: { alignSelf: 'stretch', textAlign: 'center', fontSize: 13 },

  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalBox: {
    width: '82%',
    maxWidth: MODAL_MAX_WIDTH,
    maxHeight: '70%',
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
  modalList: { flexGrow: 0 },
  modalItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 14,
    paddingHorizontal: 24,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  modalItemText: { flex: 1, fontSize: 15.5, fontWeight: '500' },
  modalItemMeta: { minWidth: 76, textAlign: 'right', fontSize: 12.5 },
  modalCancelBtn: { paddingVertical: 14 },
  modalCancelText: { textAlign: 'center', fontSize: 15 },
});
