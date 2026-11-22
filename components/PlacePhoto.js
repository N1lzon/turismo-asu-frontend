import { View, Image, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { getPhoto } from '../place';
import { getCategory } from '../category';

// Foto del lugar o, si no tiene (la gran mayoría), un bloque con el ícono y el
// color de su categoría. `icon` y `color` fuerzan otros (p. ej. para eventos).
export default function PlacePhoto({ item, style, iconSize = 28, icon, color }) {
  const photo = getPhoto(item);
  if (photo) return <Image source={{ uri: photo }} style={style} />;

  const category = getCategory(item.category);
  const tint = color ?? category.color;
  return (
    <View style={[style, styles.placeholder, { backgroundColor: `${tint}22` }]}>
      <Ionicons name={icon ?? category.icon} size={iconSize} color={tint} />
    </View>
  );
}

const styles = StyleSheet.create({
  placeholder: { alignItems: 'center', justifyContent: 'center' },
});
