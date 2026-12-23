import { View, Image, StyleSheet } from 'react-native';
import Text from './AppText';
import { Ionicons } from '@expo/vector-icons';
import { getPhoto } from '../place';
import { getCategory } from '../category';

// Foto del lugar o, si no tiene (la gran mayoría), un bloque con el ícono y el
// color de su categoría. `icon` y `color` fuerzan otros (p. ej. para eventos).
// `label` agrega un texto junto al ícono (en las tarjetas grandes), para que
// el bloque se lea como "sin foto" y no como una imagen que no cargó.
export default function PlacePhoto({ item, style, iconSize = 28, icon, color, label }) {
  const photo = getPhoto(item);
  if (photo) return <Image source={{ uri: photo }} style={style} />;

  const category = getCategory(item.category);
  const tint = color ?? category.color;
  return (
    <View style={[style, styles.placeholder, { backgroundColor: `${tint}22` }]}>
      {label ? (
        <View style={styles.badge}>
          <View style={[styles.badgeIcon, { backgroundColor: tint }]}>
            <Ionicons name={icon ?? category.icon} size={iconSize} color="#fff" />
          </View>
          <Text style={[styles.badgeText, { color: tint }]} numberOfLines={1}>{label}</Text>
        </View>
      ) : (
        <Ionicons name={icon ?? category.icon} size={iconSize} color={tint} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  placeholder: { alignItems: 'center', justifyContent: 'center' },
  badge: { alignItems: 'center', gap: 10, paddingHorizontal: 16 },
  badgeIcon: { borderRadius: 999, padding: 16 },
  badgeText: { fontSize: 15, fontWeight: '600', flexShrink: 1 },
});
