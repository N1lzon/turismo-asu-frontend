import { useRef, useMemo, useEffect, forwardRef, useImperativeHandle } from 'react';
import {
  View, ScrollView, TouchableOpacity,
  StyleSheet, Animated, PanResponder, useWindowDimensions,
} from 'react-native';
import Text, { IconLabel } from './AppText';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from '../i18n';
import { useTheme, PRIMARY } from '../theme';
import { FLOATING_MAX_WIDTH } from '../layout';

// Alto visible cuando el panel está plegado: asa, título y la primera parada
export const SHEET_COLLAPSED_HEIGHT = 172;

// Proporción de la pantalla que ocupa el panel desplegado
const SHEET_RATIO = 0.72;

// Umbral de velocidad para que el gesto decida el destino sin mirar la posición
const FLING_VELOCITY = 0.5;

const clamp = (v, min, max) => Math.min(max, Math.max(min, v));

function StopRow({ place, index, isLast, colors, onPress }) {
  return (
    <TouchableOpacity
      style={[styles.stopRow, !isLast && styles.stopRowGap]}
      onPress={onPress}
      disabled={!onPress}
      activeOpacity={0.6}
    >
      <View style={styles.stopRail}>
        <View style={styles.stopBadge}>
          <Text style={styles.stopBadgeText}>{index + 1}</Text>
        </View>
        {!isLast && (
          <View style={styles.connector}>
            {[0, 1, 2].map((d) => (
              <View key={d} style={[styles.connectorDot, { backgroundColor: colors.borderMid }]} />
            ))}
          </View>
        )}
      </View>

      <View style={styles.stopInfo}>
        <Text style={[styles.stopName, { color: colors.text }]} numberOfLines={1}>{place.name}</Text>
        {place.address && (
          <Text style={[styles.stopSub, { color: colors.textSub }]} numberOfLines={1}>{place.address}</Text>
        )}
      </View>

      {onPress && (
        <View style={styles.stopIcon}>
          <Ionicons name="chevron-forward" size={18} color={colors.chevron} />
        </View>
      )}
    </TouchableOpacity>
  );
}

// Panel inferior con las paradas de la ruta mostrada en el mapa. Por ref expone
// isExpanded() y collapse(), para que el botón Atrás lo pliegue antes de salir.
const RouteSheet = forwardRef(function RouteSheet(
  { title, places, onEdit, onClear, onOpenExternal, onStopPress },
  ref,
) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const { width, height } = useWindowDimensions();
  // En tablets el panel no ocupa todo el ancho: queda centrado
  const sheetWidth = Math.min(width, FLOATING_MAX_WIDTH);

  const sheetHeight = Math.round(height * SHEET_RATIO);
  const collapsedY = Math.max(0, sheetHeight - SHEET_COLLAPSED_HEIGHT);

  const translateY = useRef(new Animated.Value(collapsedY)).current;
  // Posición ya asentada del panel, para saber desde dónde arranca cada gesto
  const restingY = useRef(collapsedY);
  const grabbedY = useRef(collapsedY);

  const snapTo = (target) => {
    restingY.current = target;
    Animated.spring(translateY, {
      toValue: target,
      useNativeDriver: true,
      bounciness: 0,
      speed: 14,
    }).start();
  };

  // Si cambia el alto de la pantalla (al girar la tablet) el panel vuelve a
  // plegarse en la nueva posición, en vez de quedar donde estaba
  const firstLayout = useRef(true);
  useEffect(() => {
    if (firstLayout.current) { firstLayout.current = false; return; }
    restingY.current = collapsedY;
    translateY.setValue(collapsedY);
  }, [collapsedY]);

  useImperativeHandle(ref, () => ({
    isExpanded: () => restingY.current < collapsedY,
    collapse: () => snapTo(collapsedY),
  }));

  const panResponder = useMemo(
    () => PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dy) > 4,
      onPanResponderGrant: () => { grabbedY.current = restingY.current; },
      onPanResponderMove: (_, g) => {
        translateY.setValue(clamp(grabbedY.current + g.dy, 0, collapsedY));
      },
      onPanResponderRelease: (_, g) => {
        // Toque sin arrastre: alterna entre plegado y desplegado
        if (Math.abs(g.dy) < 5) {
          snapTo(restingY.current > 0 ? 0 : collapsedY);
          return;
        }
        if (g.vy > FLING_VELOCITY) return snapTo(collapsedY);
        if (g.vy < -FLING_VELOCITY) return snapTo(0);
        const landed = clamp(grabbedY.current + g.dy, 0, collapsedY);
        snapTo(landed > collapsedY / 2 ? collapsedY : 0);
      },
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [collapsedY],
  );

  return (
    <Animated.View
      style={[
        styles.sheet,
        {
          height: sheetHeight,
          width: sheetWidth,
          left: (width - sheetWidth) / 2,
          backgroundColor: colors.modalBg,
          transform: [{ translateY }],
        },
      ]}
    >
      {/* Sólo esta zona arrastra: así el scroll de abajo no compite con el gesto */}
      <View {...panResponder.panHandlers} style={styles.grabArea}>
        <View style={[styles.handle, { backgroundColor: colors.borderMid }]} />
        <Text style={[styles.title, { color: colors.text }]} numberOfLines={1}>{title}</Text>
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        {places.map((place, i) => (
          <StopRow
            key={`${place.id ?? i}_${i}`}
            place={place}
            index={i}
            isLast={i === places.length - 1}
            colors={colors}
            onPress={onStopPress ? () => onStopPress(place) : undefined}
          />
        ))}

        <TouchableOpacity style={[styles.btn, styles.btnPrimary]} onPress={onEdit} activeOpacity={0.85}>
          <IconLabel icon="pencil" style={styles.btnPrimaryText}>{t('edit_route')}</IconLabel>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.btn, styles.btnOutline, { borderColor: colors.borderMid }]}
          onPress={onClear}
          activeOpacity={0.85}
        >
          <IconLabel icon="close" iconSize={17} style={[styles.btnOutlineText, { color: colors.text }]}>
            {t('clear_route')}
          </IconLabel>
        </TouchableOpacity>

        <TouchableOpacity style={[styles.btn, styles.btnDark]} onPress={onOpenExternal} activeOpacity={0.85}>
          <IconLabel icon="open-outline" style={styles.btnPrimaryText}>{t('open_in')}</IconLabel>
        </TouchableOpacity>
      </ScrollView>
    </Animated.View>
  );
});

export default RouteSheet;

const styles = StyleSheet.create({
  sheet: {
    position: 'absolute',
    bottom: 0,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -3 },
    shadowOpacity: 0.18,
    shadowRadius: 8,
    elevation: 12,
  },

  grabArea: {
    paddingTop: 10,
    paddingHorizontal: 20,
    paddingBottom: 12,
  },
  handle: {
    width: 40, height: 4, borderRadius: 2,
    alignSelf: 'center',
    marginBottom: 14,
  },
  title: { fontSize: 20, fontWeight: '700' },

  content: {
    paddingHorizontal: 20,
    paddingBottom: 28,
  },

  stopRow: { flexDirection: 'row' },
  stopRowGap: { paddingBottom: 6 },
  stopRail: { width: 30, alignItems: 'center' },
  stopBadge: {
    width: 26, height: 26, borderRadius: 13,
    backgroundColor: PRIMARY,
    alignItems: 'center', justifyContent: 'center',
  },
  stopBadgeText: { alignSelf: 'stretch', textAlign: 'center', color: '#fff', fontSize: 12, fontWeight: '700' },
  connector: {
    flex: 1,
    minHeight: 14,
    alignItems: 'center',
    justifyContent: 'space-evenly',
    paddingVertical: 4,
  },
  connectorDot: { width: 3, height: 3, borderRadius: 1.5 },

  stopInfo: { flex: 1, paddingLeft: 10, paddingBottom: 12 },
  stopName: { fontSize: 15.5, fontWeight: '600' },
  stopSub: { fontSize: 13, marginTop: 2 },
  stopIcon: { paddingTop: 4, paddingLeft: 8 },

  btn: {
    justifyContent: 'center',
    borderRadius: 26,
    paddingVertical: 14,
    paddingHorizontal: 12,
    marginTop: 10,
  },
  btnPrimary: { backgroundColor: PRIMARY, marginTop: 6 },
  btnPrimaryText: { color: '#fff', fontSize: 15, fontWeight: '600' },
  btnOutline: { borderWidth: 1, backgroundColor: 'transparent' },
  btnOutlineText: { fontSize: 15, fontWeight: '600' },
  btnDark: { backgroundColor: '#3A3A3A' },
});
