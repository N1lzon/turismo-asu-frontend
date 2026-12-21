import { useState, useRef, useEffect } from 'react';
import {
  View, TextInput, FlatList,
  TouchableOpacity, StyleSheet, ActivityIndicator,
  Keyboard, PanResponder, ScrollView, Modal, Pressable, ToastAndroid,
} from 'react-native';
import Text, { FitText, IconLabel } from '../components/AppText';
import { Swipeable } from 'react-native-gesture-handler';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import PlacePhoto from '../components/PlacePhoto';
import { usePlaceSearch } from '../search';
import { upsertUserRoute } from '../userRoutes';
import { useTranslation } from '../i18n';
import { useTheme } from '../theme';
import { MODAL_MAX_WIDTH, centeredContent } from '../layout';

const ITEM_HEIGHT = 64;
// Tiempo que queda disponible "Deshacer" tras quitar un lugar
const UNDO_TIMEOUT_MS = 4000;

const placeIds = (places) => places.map((p) => p.id).join(',');

function DeleteBackground() {
  return (
    <View style={deleteStyle.bg}>
      <Ionicons name="trash-outline" size={22} color="#fff" />
    </View>
  );
}
const deleteStyle = StyleSheet.create({
  bg: { width: 80, backgroundColor: '#E8344E', justifyContent: 'center', alignItems: 'center' },
});

function DragHandle({ itemId, indexRef, callbacks }) {
  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onPanResponderGrant: () => {
        callbacks.current.start(itemId, indexRef.current);
      },
      onPanResponderMove: (_, { dy }) => {
        callbacks.current.move(dy);
      },
      onPanResponderRelease: (_, { dy }) => {
        callbacks.current.end(dy);
      },
      onPanResponderTerminate: (_, { dy }) => {
        callbacks.current.end(dy);
      },
    })
  ).current;

  return (
    <View
      {...panResponder.panHandlers}
      style={dragHandleStyle.wrap}
      hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
    >
      <Ionicons name="reorder-three-outline" size={28} color="#999" />
    </View>
  );
}
const dragHandleStyle = StyleSheet.create({ wrap: { padding: 10 } });

function RouteItem({ item, displayIndex, isDragging, callbacks }) {
  const { colors } = useTheme();
  const swipeRef = useRef(null);

  const indexRef = useRef(displayIndex);
  useEffect(() => { indexRef.current = displayIndex; }, [displayIndex]);

  return (
    <Swipeable
      ref={swipeRef}
      renderLeftActions={() => <DeleteBackground />}
      leftThreshold={60}
      friction={1.5}
      onSwipeableOpen={(dir) => {
        if (dir === 'left') {
          swipeRef.current?.close();
          callbacks.current.delete(item.id);
        }
      }}
    >
      <View style={[
        styles.routeItem,
        { backgroundColor: colors.card, borderBottomColor: colors.border },
        isDragging && { opacity: 0.6 },
      ]}>
        <Text style={[styles.routeIdx, { color: colors.textMuted }]}>{displayIndex + 1}</Text>
        <View style={styles.routeInfo}>
          <Text style={[styles.routeName, { color: colors.text }]} numberOfLines={1}>{item.name}</Text>
          {item.address && (
            <Text style={[styles.routeAddr, { color: colors.textSub }]} numberOfLines={1}>{item.address}</Text>
          )}
        </View>
        <DragHandle itemId={item.id} indexRef={indexRef} callbacks={callbacks} />
      </View>
    </Swipeable>
  );
}

export default function RouteEditorScreen({ route, navigation }) {
  const { t } = useTranslation();
  const { colors } = useTheme();

  const existingRouteId   = route?.params?.existingRouteId   ?? null;
  const existingRouteName = route?.params?.existingRouteName ?? '';
  // Pestaña desde la que se abrió el editor, para que el mapa ofrezca volver
  const returnTo          = route?.params?.returnTo          ?? null;

  const {
    query, setQuery, results: searchResults, loading, searched, tooShort, clear: clearSearch,
  } = usePlaceSearch();
  const [routePlaces, setRoutePlaces] = useState(route?.params?.initialPlaces ?? []);
  const [draggingId, setDraggingId] = useState(null);
  const [dropIdx, setDropIdx] = useState(null);
  const [saveModalVisible, setSaveModalVisible] = useState(false);
  const [routeName, setRouteName] = useState(existingRouteName);
  // Último lugar quitado, para poder deshacerlo: { place, index }
  const [removed, setRemoved] = useState(null);
  // Salida pendiente de confirmar porque hay cambios sin guardar
  const [pendingLeave, setPendingLeave] = useState(null);

  // Hay cambios si la lista de paradas ya no es la que se recibió al abrir
  const initialIdsRef = useRef(placeIds(routePlaces));
  const dirty = placeIds(routePlaces) !== initialIdsRef.current;
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;
  // Guardar y "Ver en mapa" salen a propósito: no se pide confirmación
  const leavingRef = useRef(false);

  useEffect(() => navigation.addListener('beforeRemove', (e) => {
    if (leavingRef.current || !dirtyRef.current) return;
    e.preventDefault();
    Keyboard.dismiss();
    setPendingLeave(e.data.action);
  }), [navigation]);

  const discardAndLeave = () => {
    const action = pendingLeave;
    setPendingLeave(null);
    leavingRef.current = true;
    navigation.dispatch(action);
  };

  useEffect(() => {
    if (!removed) return undefined;
    const timer = setTimeout(() => setRemoved(null), UNDO_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [removed]);

  const undoRemove = () => {
    if (!removed) return;
    const { place, index } = removed;
    setRoutePlaces((prev) => {
      if (prev.some((p) => p.id === place.id)) return prev;
      const next = [...prev];
      next.splice(Math.min(index, next.length), 0, place);
      return next;
    });
    setRemoved(null);
  };

  const routeRef = useRef(routePlaces);
  useEffect(() => { routeRef.current = routePlaces; }, [routePlaces]);

  const dragState = useRef({ id: null, fromIndex: null });

  const callbacks = useRef({
    start: (itemId, fromIndex) => {
      dragState.current = { id: itemId, fromIndex };
      setDraggingId(itemId);
      setDropIdx(fromIndex);
    },
    move: (dy) => {
      const { fromIndex } = dragState.current;
      if (fromIndex === null) return;
      const len = routeRef.current.length;
      const newDrop = Math.max(0, Math.min(len - 1, Math.round(fromIndex + dy / ITEM_HEIGHT)));
      setDropIdx(newDrop);
    },
    end: (dy) => {
      const { fromIndex } = dragState.current;
      if (fromIndex === null) return;
      const items = routeRef.current;
      const toIndex = Math.max(0, Math.min(items.length - 1, Math.round(fromIndex + dy / ITEM_HEIGHT)));
      if (toIndex !== fromIndex) {
        const next = [...items];
        const [moved] = next.splice(fromIndex, 1);
        next.splice(toIndex, 0, moved);
        setRoutePlaces(next);
      }
      dragState.current = { id: null, fromIndex: null };
      setDraggingId(null);
      setDropIdx(null);
    },
    delete: (itemId) => {
      const index = routeRef.current.findIndex((p) => p.id === itemId);
      if (index === -1) return;
      setRemoved({ place: routeRef.current[index], index });
      setRoutePlaces((prev) => prev.filter((p) => p.id !== itemId));
    },
  });

  function getDisplayItems() {
    if (draggingId === null || dropIdx === null) return routePlaces;
    const from = routePlaces.findIndex((p) => p.id === draggingId);
    if (from === -1 || from === dropIdx) return routePlaces;
    const next = [...routePlaces];
    const [moved] = next.splice(from, 1);
    next.splice(dropIdx, 0, moved);
    return next;
  }

  const displayItems = getDisplayItems();
  const isSearching = query.trim().length > 0;
  const hasPlaces = routePlaces.length > 0;

  const addPlace = (place) => {
    if (routePlaces.some((p) => p.id === place.id)) return;
    setRoutePlaces((prev) => [...prev, place]);
    clearSearch();
    Keyboard.dismiss();
  };

  // Abre el modal para nombrar y guardar la ruta localmente
  const saveRoute = () => {
    if (routePlaces.length === 0) return;
    setRouteName(existingRouteName || t('my_route'));
    setSaveModalVisible(true);
  };

  const handleSave = async () => {
    const name = routeName.trim();
    if (!name) return;

    let saved;
    try {
      saved = await upsertUserRoute({ id: existingRouteId ?? undefined, name, places: routePlaces });
    } catch {
      ToastAndroid.show(t('save_error'), ToastAndroid.SHORT);
      return;
    }
    setSaveModalVisible(false);
    ToastAndroid.show(t('route_saved'), ToastAndroid.SHORT);
    leavingRef.current = true;
    // El mapa (debajo en el stack) pasa a mostrar la versión recién guardada
    navigation.popTo('Map', { routeData: saved, returnTo });
  };

  // Muestra la ruta en el mapa sin guardarla
  const viewOnMap = () => {
    if (routePlaces.length === 0) return;
    // Si se está editando una ruta guardada se conserva su identidad, para que
    // "Editar" desde el mapa siga apuntando a ella; si no, es un borrador
    const routeData = existingRouteId != null
      ? { id: existingRouteId, name: existingRouteName, places: routePlaces, is_preset: false }
      : { id: Date.now(), name: t('new_route'), places: routePlaces, is_preset: false, is_draft: true };
    leavingRef.current = true;
    navigation.popTo('Map', { routeData, returnTo });
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.bg }]} edges={['top']}>

      {/* Cabecera */}
      <View style={[styles.header, { borderBottomColor: colors.border }]}>
        <TouchableOpacity
          onPress={() => (returnTo ? navigation.popTo('Map', { returnTo }) : navigation.goBack())}
          style={styles.headerBtn}
          accessibilityLabel={t('back')}
        >
          <Ionicons name="arrow-back" size={22} color={colors.backIcon} />
        </TouchableOpacity>
        <Text style={[styles.headerTitle, { color: colors.text }]}>
          {existingRouteId != null ? t('edit_route') : t('new_route')}
        </Text>
        <TouchableOpacity onPress={saveRoute} style={styles.headerBtnRight} disabled={!hasPlaces}>
          <FitText numberOfLines={1} style={[styles.saveText, !hasPlaces && { opacity: 0.3 }]}>{t('save')}</FitText>
        </TouchableOpacity>
      </View>

      {/* Barra de búsqueda */}
      <View style={[styles.searchBar, { backgroundColor: colors.surface }]}>
        <Ionicons name="search" size={18} color={colors.placeholder} style={{ marginRight: 8 }} />
        <TextInput
          style={[styles.searchInput, { color: colors.text }]}
          placeholder={t('search_placeholder')}
          placeholderTextColor={colors.placeholder}
          value={query}
          onChangeText={setQuery}
          returnKeyType="search"
          autoCorrect={false}
        />
        {loading && searchResults.length > 0 && (
          <ActivityIndicator size="small" color="#E8611A" style={{ marginRight: 8 }} />
        )}
        {query.length > 0 && (
          <TouchableOpacity onPress={clearSearch} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }} accessibilityLabel={t('clear_search')}>
            <Ionicons name="close-circle" size={18} color={colors.textMuted} />
          </TouchableOpacity>
        )}
      </View>

      {/* Resultados de búsqueda */}
      {isSearching ? (
        loading && searchResults.length === 0
          ? <ActivityIndicator style={{ marginTop: 40 }} size="large" color="#E8611A" />
          : (
            <FlatList
              data={searchResults}
              keyExtractor={(item) => String(item.id)}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={{ paddingBottom: 24 }}
              ListEmptyComponent={
                tooShort || searched ? (
                  <Text style={[styles.emptyText, { color: colors.textMuted, marginTop: 40 }]}>
                    {tooShort ? t('search_min_chars') : t('no_results_short')}
                  </Text>
                ) : null
              }
              renderItem={({ item }) => {
                const already = routePlaces.some((p) => p.id === item.id);
                return (
                  <TouchableOpacity
                    style={[styles.resultItem, { backgroundColor: colors.card, borderBottomColor: colors.border }]}
                    onPress={() => addPlace(item)}
                    activeOpacity={already ? 1 : 0.7}
                    disabled={already}
                  >
                    <PlacePhoto item={item} style={styles.resultPhoto} iconSize={20} />
                    <View style={styles.resultInfo}>
                      <Text style={[styles.resultName, { color: already ? colors.textMuted : colors.text }]} numberOfLines={1}>
                        {item.name}
                      </Text>
                      {item.address && (
                        <Text style={[styles.resultAddr, { color: colors.textSub }]} numberOfLines={1}>{item.address}</Text>
                      )}
                    </View>
                    <Ionicons
                      name={already ? 'checkmark-circle' : 'add-circle-outline'}
                      size={22}
                      color={already ? colors.textMuted : '#E8611A'}
                    />
                  </TouchableOpacity>
                );
              }}
            />
          )
      ) : (
        <ScrollView
          scrollEnabled={!draggingId}
          contentContainerStyle={
            displayItems.length === 0
              ? styles.emptyContainer
              : { paddingBottom: hasPlaces ? 80 : 24 }
          }
        >
          {displayItems.length === 0 ? (
            <>
              <Ionicons name="map-outline" size={44} color={colors.textMuted} />
              <Text style={[styles.emptyText, { color: colors.textMuted, marginTop: 12 }]}>{t('route_empty')}</Text>
            </>
          ) : (
            <>
              <View style={styles.helpRow}>
                <Ionicons name="hand-left-outline" size={15} color={colors.textMuted} />
                <Text style={[styles.helpText, { color: colors.textMuted }]}>{t('editor_help')}</Text>
              </View>
              {displayItems.map((item, index) => (
                <RouteItem
                  key={item.id}
                  item={item}
                  displayIndex={index}
                  isDragging={item.id === draggingId}
                  callbacks={callbacks}
                />
              ))}
            </>
          )}
        </ScrollView>
      )}

      {/* Botón "Ver en mapa" fijo abajo */}
      {hasPlaces && !isSearching && (
        <View style={[styles.viewMapBar, { borderTopColor: colors.border, backgroundColor: colors.bg }]}>
          <TouchableOpacity style={styles.viewMapBtn} onPress={viewOnMap}>
            <IconLabel icon="map-outline" iconSize={18} style={styles.viewMapBtnText}>{t('view_on_map')}</IconLabel>
          </TouchableOpacity>
        </View>
      )}

      {/* Aviso con "Deshacer" tras quitar un lugar */}
      {removed && (
        <View style={[styles.snackbar, { bottom: hasPlaces && !isSearching ? 84 : 16 }]}>
          <Text style={styles.snackbarText} numberOfLines={1}>
            {t('place_removed', { name: removed.place.name })}
          </Text>
          <TouchableOpacity onPress={undoRemove} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
            <FitText style={styles.snackbarAction}>{t('undo')}</FitText>
          </TouchableOpacity>
        </View>
      )}

      {/* Confirmación al salir con cambios sin guardar */}
      <Modal
        visible={pendingLeave !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setPendingLeave(null)}
      >
        <Pressable style={styles.modalOverlay} onPress={() => setPendingLeave(null)}>
          <Pressable style={[styles.modalBox, { backgroundColor: colors.modalBg }]} onPress={() => {}}>
            <Text style={[styles.modalTitle, { color: colors.text, borderBottomColor: colors.border }]}>
              {t('discard_changes_title')}
            </Text>
            <Text style={[styles.modalMsg, { color: colors.textSub }]}>{t('discard_changes_msg')}</Text>
            <View style={[styles.modalBtns, { borderTopColor: colors.border }]}>
              <TouchableOpacity style={styles.modalCancelBtn} onPress={() => setPendingLeave(null)}>
                <Text style={[styles.modalCancelText, { color: colors.textMuted }]}>{t('keep_editing')}</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.modalConfirmBtn} onPress={discardAndLeave}>
                <Text style={[styles.modalConfirmText, { color: '#E8344E' }]}>{t('discard')}</Text>
              </TouchableOpacity>
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      {/* Modal de guardado */}
      <Modal
        visible={saveModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setSaveModalVisible(false)}
      >
        <Pressable style={styles.modalOverlay} onPress={() => setSaveModalVisible(false)}>
          <Pressable style={[styles.modalBox, { backgroundColor: colors.modalBg }]} onPress={() => {}}>
            <Text style={[styles.modalTitle, { color: colors.text, borderBottomColor: colors.border }]}>
              {t('save_route_title')}
            </Text>
            <TextInput
              style={[styles.modalInput, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surface }]}
              placeholder={t('route_name_placeholder_input')}
              placeholderTextColor={colors.placeholder}
              value={routeName}
              onChangeText={setRouteName}
              autoFocus
              returnKeyType="done"
              onSubmitEditing={handleSave}
            />
            <View style={[styles.modalBtns, { borderTopColor: colors.border }]}>
              <TouchableOpacity style={styles.modalCancelBtn} onPress={() => setSaveModalVisible(false)}>
                <Text style={[styles.modalCancelText, { color: colors.textMuted }]}>{t('cancel')}</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.modalConfirmBtn} onPress={handleSave}>
                <Text style={styles.modalConfirmText}>{t('save')}</Text>
              </TouchableOpacity>
            </View>
          </Pressable>
        </Pressable>
      </Modal>

    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, ...centeredContent },

  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 4,
    paddingVertical: 4,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  headerBtn: { width: 52, height: 44, alignItems: 'center', justifyContent: 'center' },
  headerBtnRight: { minWidth: 64, height: 44, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
  headerTitle: { flex: 1, textAlign: 'center', fontSize: 17, fontWeight: '600' },
  saveText: { color: '#E8611A', fontSize: 16, fontWeight: '600' },

  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: 16,
    marginVertical: 10,
    borderRadius: 24,
    paddingHorizontal: 14,
    height: 44,
  },
  searchInput: { flex: 1, fontSize: 15 },

  resultItem: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    paddingHorizontal: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 12,
  },
  resultPhoto: { width: 48, height: 48, borderRadius: 10, flexShrink: 0 },
  resultInfo: { flex: 1 },
  resultName: { fontSize: 15, fontWeight: '500' },
  resultAddr: { fontSize: 12, marginTop: 2 },

  routeItem: {
    flexDirection: 'row',
    alignItems: 'center',
    height: ITEM_HEIGHT,
    paddingLeft: 16,
    paddingRight: 4,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  routeIdx: { width: 22, fontSize: 14, fontWeight: '700', marginRight: 14, textAlign: 'center' },
  routeInfo: { flex: 1, marginRight: 4 },
  routeName: { fontSize: 15, fontWeight: '500' },
  routeAddr: { fontSize: 12, marginTop: 2 },

  helpRow: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    paddingHorizontal: 16, paddingTop: 2, paddingBottom: 8,
  },
  helpText: { flex: 1, fontSize: 12.5 },

  snackbar: {
    position: 'absolute', left: 16, right: 16,
    flexDirection: 'row', alignItems: 'center', gap: 12,
    backgroundColor: '#323232', borderRadius: 10,
    paddingVertical: 12, paddingHorizontal: 16,
    elevation: 6,
  },
  snackbarText: { flex: 1, color: '#fff', fontSize: 14 },
  snackbarAction: { color: '#FF9A5C', fontSize: 14, fontWeight: '700' },

  emptyContainer: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  emptyText: { alignSelf: 'stretch', textAlign: 'center', fontSize: 14, paddingHorizontal: 32 },

  // Barra inferior "Ver en mapa"
  viewMapBar: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  viewMapBtn: {
    backgroundColor: '#333',
    borderRadius: 28,
    paddingVertical: 14,
    paddingHorizontal: 12,
  },
  viewMapBtnText: { color: '#fff', fontSize: 15, fontWeight: '600' },

  // Modal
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
    overflow: 'hidden',
  },
  modalTitle: {
    fontSize: 15,
    fontWeight: '600',
    textAlign: 'center',
    paddingVertical: 16,
    paddingHorizontal: 20,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  modalMsg: {
    fontSize: 14,
    lineHeight: 19,
    paddingHorizontal: 20,
    paddingVertical: 16,
  },
  modalInput: {
    marginHorizontal: 20,
    marginVertical: 16,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 15,
  },
  modalBtns: {
    flexDirection: 'row',
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  modalCancelBtn: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: 2,
    paddingVertical: 14,
  },
  modalCancelText: { textAlign: 'center', fontSize: 15 },
  modalConfirmBtn: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: 2,
    paddingVertical: 14,
  },
  modalConfirmText: { textAlign: 'center', fontSize: 15, fontWeight: '600', color: '#E8611A' },
});
