import { useRef, useState, useEffect, useMemo, useCallback } from 'react';
import {
  View, ScrollView, TouchableOpacity,
  StyleSheet, useWindowDimensions, Modal, Pressable, ToastAndroid,
} from 'react-native';
import Text, { FitText, IconLabel } from '../components/AppText';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import LeafletMap, { boundsRegion } from '../components/LeafletMap';
import { fetchRouteOrStraight } from '../osrm';
import { formatKm, formatShortDistance } from '../format';
import { useLocation } from '../location';
import {
  loadUserRoutes, upsertUserRoute, deleteUserRoute, withGeometry, goToMap, goToRouteEditor,
} from '../userRoutes';
import { useTranslation } from '../i18n';
import { useTheme } from '../theme';
import { MODAL_MAX_WIDTH, centeredContent } from '../layout';

// Proporción de la pantalla que ocupa el mapa
const MAP_RATIO = 0.32;

export default function RouteDetailScreen({ route, navigation }) {
  const { t, language } = useTranslation();
  const { colors, isDark } = useTheme();
  const { height } = useWindowDimensions();
  const { location, hasFix } = useLocation();
  const mapRef = useRef(null);

  const [routeData, setRouteData] = useState(route.params.routeData);
  const [copied, setCopied] = useState(false);
  const [deleteModalVisible, setDeleteModalVisible] = useState(false);
  // Las predefinidas vienen del backend; todo lo demás es del usuario
  const isOwn = !routeData.is_preset;

  // Una ruta propia puede haberse editado (o borrado) desde el editor: al volver
  // se relee de lo guardado
  useFocusEffect(
    useCallback(() => {
      if (!isOwn) return undefined;
      let cancelled = false;
      (async () => {
        const saved = (await loadUserRoutes()).find((r) => r.id === routeData.id);
        if (cancelled) return;
        if (!saved) {
          // Un borrador nunca estuvo guardado; una ruta guardada que ya no está, se borró
          if (!routeData.is_draft) navigation.goBack();
          return;
        }
        const samePlaces = saved.places.map((p) => p.id).join() === (routeData.places ?? []).map((p) => p.id).join();
        if (samePlaces && saved.name === routeData.name) return;
        const resolved = await withGeometry(saved);
        if (!cancelled) setRouteData(resolved);
      })();
      return () => { cancelled = true; };
    }, [isOwn, routeData, navigation])
  );

  // Sólo las paradas ubicables: así la numeración de la lista coincide con la
  // de los marcadores del mapa
  const places = useMemo(
    () => (routeData.places ?? []).filter((p) => p.lat != null && p.lng != null),
    [routeData.places],
  );

  // Tramos del recorrido tal como lo haría el usuario: ubicación actual → parada
  // 1, parada 1 → 2, etc. stopDistances[i] es lo que hay que recorrer para llegar
  // a la parada i. Sin ubicación real la primera parada queda sin distancia.
  const [stopDistances, setStopDistances] = useState(null);

  useEffect(() => {
    let cancelled = false;
    const stops = places.map((p) => ({ lat: p.lat, lng: p.lng }));
    const points = hasFix ? [{ lat: location.latitude, lng: location.longitude }, ...stops] : stops;
    fetchRouteOrStraight(points).then((resolved) => {
      if (cancelled) return;
      const legs = (resolved?.legs ?? []).map((leg) => leg.distanceMeters);
      setStopDistances(hasFix ? legs : [null, ...legs]);
    });
    return () => { cancelled = true; };
  }, [places, hasFix, location.latitude, location.longitude]);

  const totalMeters = stopDistances?.some((d) => d != null)
    ? stopDistances.reduce((acc, d) => acc + (d ?? 0), 0)
    : null;

  const geometry = routeData.geometry;
  const hasMap = geometry?.length > 1;

  useEffect(() => {
    if (hasMap) {
      mapRef.current?.fitToCoordinates(geometry, { padding: [40, 30], animate: false });
    }
  }, [geometry, hasMap]);

  const totalDistance = formatKm(totalMeters, language);
  const startTime = routeData.start_time?.slice(0, 5);

  const copyToMyRoutes = async () => {
    try {
      await upsertUserRoute({ name: routeData.name, places: routeData.places ?? [] });
      setCopied(true);
      ToastAndroid.show(t('route_copied'), ToastAndroid.SHORT);
    } catch {
      ToastAndroid.show(t('save_error'), ToastAndroid.SHORT);
    }
  };

  const editRoute = () => goToRouteEditor(navigation, {
    initialPlaces: routeData.places ?? [],
    existingRouteId: routeData.id,
    existingRouteName: routeData.name,
    editorKey: Date.now(),
  });

  const confirmDelete = async () => {
    setDeleteModalVisible(false);
    try {
      await deleteUserRoute(routeData.id);
      ToastAndroid.show(t('route_deleted'), ToastAndroid.SHORT);
      navigation.goBack();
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
          <Text style={[styles.headerTitle, { color: colors.text }]} numberOfLines={1}>
            {routeData.name}
          </Text>
          {/* Espejo del botón de volver, para que el título quede centrado */}
          <View style={styles.headerBtn} />
        </View>
      </SafeAreaView>

      <View style={{ height: Math.round(height * MAP_RATIO) }}>
        {hasMap ? (
          <LeafletMap
            ref={mapRef}
            style={StyleSheet.absoluteFill}
            initialRegion={boundsRegion(places)}
            routeMarkers={places}
            polylineCoords={geometry}
            isDark={isDark}
            interactive={false}
          />
        ) : (
          <View style={[StyleSheet.absoluteFill, styles.noMap, { backgroundColor: colors.noMapBg }]}>
            <Ionicons name="map-outline" size={28} color={colors.noMapText} />
            <Text style={[styles.noMapText, { color: colors.noMapText }]}>{t('location_unavailable')}</Text>
          </View>
        )}
      </View>

      <ScrollView contentContainerStyle={styles.list} showsVerticalScrollIndicator={false}>
        {routeData.description ? (
          <Text style={[styles.description, { color: colors.textSub }]}>{routeData.description}</Text>
        ) : null}

        <View style={styles.metaRow}>
          <View style={styles.metaItem}>
            <Ionicons name="flag-outline" size={15} color="#E8611A" />
            <FitText style={[styles.metaText, { color: colors.textSub }]}>{t(places.length === 1 ? 'stops_count_one' : 'stops_count', { n: places.length })}</FitText>
          </View>
          {totalDistance && (
            <View style={styles.metaItem}>
              <Ionicons name="resize-outline" size={15} color="#E8611A" />
              <FitText style={[styles.metaText, { color: colors.textSub }]}>{totalDistance}</FitText>
            </View>
          )}
          {startTime && (
            <View style={styles.metaItem}>
              <Ionicons name="time-outline" size={15} color="#E8611A" />
              <FitText style={[styles.metaText, { color: colors.textSub }]}>{t('starts_at', { time: startTime })}</FitText>
            </View>
          )}
        </View>

        <Text style={[styles.sectionTitle, { color: colors.text }]}>{t('route_stops_title')}</Text>

        {places.map((place, i) => (
          <TouchableOpacity
            key={`${place.id}_${i}`}
            style={[
              styles.stopRow,
              i < places.length - 1 && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
            ]}
            onPress={() => navigation.navigate('PlaceDetail', { place })}
            activeOpacity={0.6}
          >
            <View style={styles.stopBadge}>
              <Text style={styles.stopBadgeText}>{i + 1}</Text>
            </View>
            <View style={styles.stopInfo}>
              <Text style={[styles.stopName, { color: colors.text }]} numberOfLines={1}>{place.name}</Text>
              {place.address && (
                <Text style={[styles.stopAddr, { color: colors.textSub }]} numberOfLines={1}>{place.address}</Text>
              )}
            </View>
            <FitText style={[styles.stopDist, { color: colors.textSub }]}>
              {formatShortDistance(stopDistances?.[i], language) ?? ''}
            </FitText>
            <Ionicons name="chevron-forward" size={18} color={colors.chevron} />
          </TouchableOpacity>
        ))}
      </ScrollView>

      <View style={[styles.footer, { borderTopColor: colors.border, backgroundColor: colors.bg }]}>
        <View style={styles.secondaryBtns}>
          {isOwn ? (
            <>
              <TouchableOpacity
                style={[styles.secondaryBtn, { borderColor: colors.borderMid }]}
                onPress={editRoute}
                activeOpacity={0.85}
              >
                <IconLabel icon="pencil" style={[styles.secondaryBtnText, { color: colors.text }]}>{t('edit')}</IconLabel>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.secondaryBtn, { borderColor: colors.borderMid }]}
                onPress={() => setDeleteModalVisible(true)}
                activeOpacity={0.85}
              >
                <IconLabel icon="trash-outline" style={[styles.secondaryBtnText, { color: '#E8344E' }]}>{t('delete')}</IconLabel>
              </TouchableOpacity>
            </>
          ) : (
            <TouchableOpacity
              style={[styles.secondaryBtn, { borderColor: colors.borderMid }, copied && { opacity: 0.5 }]}
              onPress={copyToMyRoutes}
              disabled={copied}
              activeOpacity={0.85}
            >
              <IconLabel icon={copied ? 'checkmark' : 'copy-outline'} style={[styles.secondaryBtnText, { color: colors.text }]}>
                {copied ? t('route_copied_short') : t('copy_to_my_routes')}
              </IconLabel>
            </TouchableOpacity>
          )}
        </View>
        <TouchableOpacity
          style={styles.mapBtn}
          onPress={() => goToMap(navigation, { routeData })}
        >
          <IconLabel icon="map" iconSize={17} style={styles.mapBtnText}>{t('view_on_map')}</IconLabel>
        </TouchableOpacity>
      </View>

      <Modal
        visible={deleteModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setDeleteModalVisible(false)}
      >
        <Pressable style={styles.modalOverlay} onPress={() => setDeleteModalVisible(false)}>
          <Pressable style={[styles.modalBox, { backgroundColor: colors.modalBg }]} onPress={() => {}}>
            <Text style={[styles.modalTitle, { color: colors.textSub, borderBottomColor: colors.modalBorder }]}>
              {t('delete_route_title')}
            </Text>
            <View style={[styles.modalItem, { borderBottomColor: colors.border }]}>
              <Text style={[styles.modalMsg, { color: colors.textSub }]}>{t('delete_route_confirm')}</Text>
            </View>
            <TouchableOpacity
              style={[styles.modalItem, { borderBottomColor: colors.border }]}
              onPress={confirmDelete}
              activeOpacity={0.7}
            >
              <Text style={styles.modalDestructiveText}>{t('delete')}</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.modalCancelBtn} onPress={() => setDeleteModalVisible(false)}>
              <Text style={[styles.modalCancelText, { color: colors.textMuted }]}>{t('cancel')}</Text>
            </TouchableOpacity>
          </Pressable>
        </Pressable>
      </Modal>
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

  noMap: { alignItems: 'center', justifyContent: 'center', gap: 8 },
  noMapText: { alignSelf: 'stretch', textAlign: 'center', fontSize: 13 },

  list: { paddingHorizontal: 16, paddingTop: 14, paddingBottom: 20, ...centeredContent },
  description: { fontSize: 14.5, lineHeight: 21, marginBottom: 10 },
  metaRow: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 16, rowGap: 6, marginBottom: 16 },
  metaItem: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  metaText: { textAlign: 'left', fontSize: 13.5 },
  sectionTitle: { fontSize: 16, fontWeight: '700', marginBottom: 6 },

  stopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    gap: 12,
  },
  stopBadge: {
    width: 26, height: 26, borderRadius: 13,
    backgroundColor: '#E8611A',
    alignItems: 'center', justifyContent: 'center',
    flexShrink: 0,
  },
  stopBadgeText: { alignSelf: 'stretch', textAlign: 'center', color: '#fff', fontSize: 12, fontWeight: '700' },
  stopInfo: { flex: 1 },
  stopName: { fontSize: 15, fontWeight: '600' },
  stopAddr: { fontSize: 12.5, marginTop: 2 },
  stopDist: { fontSize: 13, flexShrink: 0 },

  footer: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    gap: 10,
  },
  secondaryBtns: { flexDirection: 'row', gap: 10 },
  secondaryBtn: {
    flex: 1,
    justifyContent: 'center',
    borderWidth: 1,
    borderRadius: 24,
    paddingVertical: 11,
    paddingHorizontal: 8,
  },
  secondaryBtnText: { fontSize: 14.5, fontWeight: '600' },
  mapBtn: {
    backgroundColor: '#E8611A',
    borderRadius: 28,
    paddingVertical: 15,
    paddingHorizontal: 12,
  },
  mapBtnText: { color: '#fff', fontSize: 15, fontWeight: '600' },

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
  modalMsg: { fontSize: 13, lineHeight: 18, flex: 1 },
  modalDestructiveText: { flex: 1, textAlign: 'center', fontSize: 16, color: '#E8344E', fontWeight: '600' },
  modalCancelBtn: { paddingVertical: 14 },
  modalCancelText: { textAlign: 'center', fontSize: 15 },
});
