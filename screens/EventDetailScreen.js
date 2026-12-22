import {
  View, ScrollView, TouchableOpacity, StyleSheet,
} from 'react-native';
import Text, { IconLabel } from '../components/AppText';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import LeafletMap from '../components/LeafletMap';
import PlacePhoto from '../components/PlacePhoto';
import { goToMap } from '../userRoutes';
import { formatEventDate, formatEventTime } from '../place';
import { useTranslation } from '../i18n';
import { useTheme, PRIMARY } from '../theme';
import { centeredContent } from '../layout';

function InfoRow({ icon, text, colors }) {
  return (
    <View style={styles.infoRow}>
      <Ionicons name={icon} size={18} color={PRIMARY} />
      <Text style={[styles.infoText, { color: colors.text }]}>{text}</Text>
    </View>
  );
}

export default function EventDetailScreen({ route, navigation }) {
  const { event } = route.params;
  const { t, language } = useTranslation();
  const { colors, isDark } = useTheme();

  const time = formatEventTime(event, t);
  const hasLocation = event.lat != null && event.lng != null;

  return (
    <View style={[styles.container, { backgroundColor: colors.bg }]}>
      <SafeAreaView edges={['top']} style={{ backgroundColor: colors.bg }}>
        <View style={[styles.header, { borderBottomColor: colors.border }]}>
          <TouchableOpacity onPress={() => navigation.goBack()} style={styles.headerBtn} accessibilityLabel={t('back')}>
            <Ionicons name="arrow-back" size={22} color={colors.backIcon} />
          </TouchableOpacity>
          <Text style={[styles.headerTitle, { color: colors.text }]} numberOfLines={1}>
            {t('cat_events')}
          </Text>
          {/* Espejo del botón de volver, para que el título quede centrado */}
          <View style={styles.headerBtn} />
        </View>
      </SafeAreaView>

      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <PlacePhoto item={event} style={styles.photo} iconSize={56} icon="calendar" color={PRIMARY} />

        <View style={styles.details}>
          <Text style={[styles.name, { color: colors.text }]}>{event.name}</Text>

          <View style={styles.infoList}>
            <InfoRow icon="calendar-outline" text={formatEventDate(event.date, t, language)} colors={colors} />
            {time && <InfoRow icon="time-outline" text={time} colors={colors} />}
            {event.address && <InfoRow icon="location-outline" text={event.address} colors={colors} />}
          </View>

          {event.description ? (
            <>
              <Text style={[styles.sectionTitle, { color: colors.text }]}>{t('description_title')}</Text>
              <Text style={[styles.description, { color: colors.textSub }]}>{event.description}</Text>
            </>
          ) : null}
        </View>

        {hasLocation && (
          <View style={styles.mapContainer}>
            <LeafletMap
              style={StyleSheet.absoluteFill}
              initialRegion={{
                latitude: event.lat, longitude: event.lng,
                latitudeDelta: 0.006, longitudeDelta: 0.006,
              }}
              markers={[{ id: event.id, lat: event.lat, lng: event.lng, name: event.name }]}
              isDark={isDark}
              interactive={false}
            />
          </View>
        )}
      </ScrollView>

      {hasLocation && (
        <View style={[styles.footer, { borderTopColor: colors.border, backgroundColor: colors.bg }]}>
          <TouchableOpacity
            style={styles.dirBtn}
            onPress={() => goToMap(navigation, { destination: event })}
            activeOpacity={0.85}
          >
            <IconLabel icon="navigate" iconSize={17} style={styles.dirBtnText}>{t('directions')}</IconLabel>
          </TouchableOpacity>
        </View>
      )}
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
  photo: { width: '100%', height: 230 },
  details: { paddingHorizontal: 16, paddingTop: 16 },
  name: { fontSize: 22, fontWeight: '700' },

  infoList: { marginTop: 14, gap: 10 },
  infoRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  infoText: { flex: 1, fontSize: 15 },

  sectionTitle: { fontSize: 16, fontWeight: '700', marginTop: 22, marginBottom: 6 },
  description: { fontSize: 14.5, lineHeight: 21 },

  mapContainer: {
    height: 180,
    marginHorizontal: 16,
    marginTop: 20,
    borderRadius: 14,
    overflow: 'hidden',
  },

  footer: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  dirBtn: {
    backgroundColor: PRIMARY,
    borderRadius: 28,
    paddingVertical: 15,
    paddingHorizontal: 12,
  },
  dirBtnText: { color: '#fff', fontSize: 15, fontWeight: '600' },
});
