import { useRef, useEffect } from 'react';
import {
  View, TextInput, FlatList,
  TouchableOpacity, StyleSheet, ActivityIndicator, useWindowDimensions,
} from 'react-native';
import Text, { FitText } from '../components/AppText';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import PlacePhoto from '../components/PlacePhoto';
import { usePlaceSearch } from '../search';
import { formatDistance } from '../place';
import { haversineMeters } from '../osrm';
import { getCategory } from '../category';
import { useLocation } from '../location';
import { goToMap } from '../userRoutes';
import { useTranslation } from '../i18n';
import { useTheme } from '../theme';
import { centeredContent } from '../layout';

// Búsqueda de lugares, la misma desde Inicio y desde el Mapa
export default function SearchScreen({ navigation }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const { location, hasFix } = useLocation();
  const { query, setQuery, results: items, loading, searched, tooShort, clear } = usePlaceSearch();
  const inputRef = useRef(null);
  // En pantallas angostas el botón va sin texto, o no entra el nombre del lugar
  const compact = useWindowDimensions().width < 360;

  useEffect(() => {
    const timeout = setTimeout(() => inputRef.current?.focus(), 50);
    return () => clearTimeout(timeout);
  }, []);

  const renderItem = ({ item }) => {
    const category = getCategory(item.category);
    const hasCoords = item.lat != null && item.lng != null;
    // La búsqueda no trae distancia: se calcula, pero sólo con ubicación real
    const distance = hasFix && hasCoords
      ? formatDistance(haversineMeters(location.latitude, location.longitude, item.lat, item.lng), t)
      : null;
    const meta = [category.tKey && t(category.tKey), distance].filter(Boolean).join('  ·  ');

    return (
      <TouchableOpacity
        style={[styles.item, { borderBottomColor: colors.border }]}
        onPress={() => navigation.navigate('PlaceDetail', { place: item })}
        activeOpacity={0.75}
      >
        <PlacePhoto item={item} style={styles.itemPhoto} iconSize={22} />
        <View style={styles.itemInfo}>
          <Text style={[styles.itemName, { color: colors.text }]} numberOfLines={2}>{item.name}</Text>
          {meta ? (
            <Text style={[styles.itemMeta, { color: colors.textSub }]} numberOfLines={2}>{meta}</Text>
          ) : null}
          {item.address && (
            <Text style={[styles.itemMeta, { color: colors.textSub }]} numberOfLines={1}>{item.address}</Text>
          )}
        </View>
        {hasCoords && (
          <TouchableOpacity
            style={styles.dirBtn}
            accessibilityLabel={t('directions')}
            onPress={() => goToMap(navigation, { destination: item })}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <Ionicons name="navigate" size={13} color="#fff" />
            {!compact && <FitText style={styles.dirBtnText}>{t('directions')}</FitText>}
          </TouchableOpacity>
        )}
      </TouchableOpacity>
    );
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.bg }]} edges={['top']}>
      <View style={[styles.header, { backgroundColor: colors.surface }]}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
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
          <ActivityIndicator size="small" color="#E8611A" style={styles.headerSpinner} />
        )}
        {query.length > 0 && (
          <TouchableOpacity onPress={clear} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
            <Ionicons name="close-circle" size={18} color={colors.textMuted} />
          </TouchableOpacity>
        )}
      </View>

      {loading && items.length === 0
        ? <ActivityIndicator style={{ marginTop: 40 }} size="large" color="#E8611A" />
        : (
          <FlatList
            data={items}
            keyExtractor={(item) => String(item.id)}
            renderItem={renderItem}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.list}
            ListEmptyComponent={
              query.trim() && tooShort
                ? <Text style={[styles.emptyText, { color: colors.textMuted }]}>{t('search_min_chars')}</Text>
                : searched
                  ? <Text style={[styles.emptyText, { color: colors.textMuted }]}>{t('no_results_short')}</Text>
                  : null
            }
          />
        )
      }
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, ...centeredContent },
  header: {
    flexDirection: 'row', alignItems: 'center',
    marginHorizontal: 12, marginTop: 10, marginBottom: 8,
    borderRadius: 24, paddingHorizontal: 12, height: 44,
  },
  backBtn: { marginRight: 6 },
  headerSpinner: { marginRight: 8 },
  input: { flex: 1, fontSize: 15 },
  list: { paddingHorizontal: 16, paddingTop: 6, paddingBottom: 20 },
  item: {
    flexDirection: 'row', alignItems: 'center',
    paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth, gap: 8,
  },
  itemPhoto: { width: 52, height: 52, borderRadius: 10, flexShrink: 0 },
  itemInfo: { flex: 1 },
  itemName: { fontSize: 15, fontWeight: '500' },
  itemMeta: { fontSize: 12, marginTop: 2 },
  dirBtn: {
    flexDirection: 'row', alignItems: 'center',
    backgroundColor: '#E8611A', borderRadius: 16,
    paddingVertical: 7, paddingHorizontal: 8, gap: 2, flexShrink: 0,
  },
  dirBtnText: { color: '#fff', fontSize: 12, fontWeight: '500' },
  emptyText: { textAlign: 'center', marginTop: 60, fontSize: 14 },
});
