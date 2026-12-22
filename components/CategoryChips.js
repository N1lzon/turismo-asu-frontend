import { useEffect, useRef } from 'react';
import { ScrollView, TouchableOpacity, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { FitText } from './AppText';
import { PLACE_CATEGORIES } from '../category';
import { useTranslation } from '../i18n';
import { useTheme, PRIMARY } from '../theme';

const ALL = { key: 'all', tKey: 'all_categories', color: PRIMARY };

// Filtro por categoría (Todos / Gastronomía / Lugares / Hospedaje), el mismo en
// el mapa y en Explorar. `background` es el color de los chips inactivos: sobre
// el mapa van flotando, sobre una lista van con el color de superficie.
export default function CategoryChips({ value, onChange, background, style, floating = false }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const options = [ALL, ...PLACE_CATEGORIES];

  // El chip elegido siempre queda a la vista, también cuando lo elige la app
  // (al escribir "hotel" se marca Hospedaje, que puede estar fuera de pantalla)
  const scrollRef = useRef(null);
  const layoutsRef = useRef({});
  const viewWidthRef = useRef(0);
  const scrollXRef = useRef(0);
  const revealActive = () => {
    const box = layoutsRef.current[value];
    const width = viewWidthRef.current;
    if (!box || !width) return;
    const margin = 16;
    const x = scrollXRef.current;
    if (box.x - margin < x) {
      scrollRef.current?.scrollTo({ x: Math.max(0, box.x - margin), animated: true });
    } else if (box.x + box.width + margin > x + width) {
      scrollRef.current?.scrollTo({ x: box.x + box.width + margin - width, animated: true });
    }
  };
  useEffect(revealActive, [value]);

  return (
    <ScrollView
      ref={scrollRef}
      horizontal
      onLayout={(e) => { viewWidthRef.current = e.nativeEvent.layout.width; revealActive(); }}
      onScroll={(e) => { scrollXRef.current = e.nativeEvent.contentOffset.x; }}
      scrollEventThrottle={64}
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={[styles.chips, style]}
      keyboardShouldPersistTaps="handled"
    >
      {options.map((c) => {
        const active = value === c.key;
        return (
          <TouchableOpacity
            key={c.key}
            onLayout={(e) => { layoutsRef.current[c.key] = e.nativeEvent.layout; }}
            style={[
              styles.chip,
              floating && styles.floating,
              { backgroundColor: active ? c.color : (background ?? colors.surface) },
            ]}
            onPress={() => onChange(c.key)}
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
          >
            {c.icon && <Ionicons name={c.icon} size={17} color={active ? '#fff' : c.color} />}
            <FitText style={[styles.chipText, { color: active ? '#fff' : colors.text }]}>{t(c.tKey)}</FitText>
          </TouchableOpacity>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  chips: { paddingHorizontal: 16, paddingTop: 10, paddingBottom: 4, gap: 8 },
  chip: {
    flexDirection: 'row', alignItems: 'center', gap: 5,
    borderRadius: 20, paddingVertical: 9, paddingHorizontal: 15,
  },
  floating: {
    shadowColor: '#000', shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.12, shadowRadius: 3, elevation: 3,
  },
  chipText: { fontSize: 15, fontWeight: '600' },
});
