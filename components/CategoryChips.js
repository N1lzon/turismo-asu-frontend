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

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={[styles.chips, style]}
      keyboardShouldPersistTaps="handled"
    >
      {options.map((c) => {
        const active = value === c.key;
        return (
          <TouchableOpacity
            key={c.key}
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
