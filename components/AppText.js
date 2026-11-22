import { Children } from 'react';
import { Text, StyleSheet, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

// Android puede medir el texto más angosto de lo que lo dibuja: si la caja tiene
// justo ese ancho, la última palabra o letra desaparece. En toda la app se usan
// estos componentes en vez del Text de React Native:
//
// - AppText: cuando el ancho lo da el layout (flex: 1 o estirado en una columna).
//   No usarlo suelto en una fila ni dentro de alignItems: 'center'.
// - IconLabel: botón ancho con ícono y texto centrados.
// - FitText: cuando la caja tiene que ajustarse al texto (píldoras, chips).

// 'simple' hace que medir y dibujar partan las líneas en el mismo lugar
export default function AppText(props) {
  return <Text textBreakStrategy="simple" {...props} />;
}

// El ícono va dentro del Text para que este ocupe todo el ancho del botón
export function IconLabel({ icon, iconSize = 16, style, children }) {
  const { color } = StyleSheet.flatten(style) ?? {};
  return (
    <AppText style={[styles.iconLabel, style]}>
      <Ionicons name={icon} size={iconSize} color={color} />
      {/* No separables, para que el ícono no quede solo en una línea */}
      {'  '}
      {children}
    </AppText>
  );
}

// Ancho aproximado de un carácter en negrita, como fracción del tamaño de letra
function charWidth(char) {
  if (/[ilIj.,:;!|'·\s]/.test(char)) return 0.3;
  if (/[frt()-]/.test(char)) return 0.4;
  if (/[mwMW]/.test(char)) return 0.88;
  if (/[A-ZÁÉÍÓÚÑ]/.test(char)) return 0.68;
  return 0.57;
}

// Margen para fuentes de fabricante y el ajuste "Texto en negrita" de Android
const FIT_MARGIN = 1.18;
// En una fila nunca le quita más de esta parte de la pantalla a lo que tiene al lado
const FIT_MAX_SCREEN_RATIO = 0.5;

// Reserva el ancho según los caracteres, sin depender de la medición de Android.
// Es un mínimo: si el texto mide más, la caja crece
export function FitText({ style, children, ...props }) {
  const { width, fontScale } = useWindowDimensions();
  const { fontSize = 14 } = StyleSheet.flatten(style) ?? {};
  const ems = Array.from(Children.toArray(children).join('')).reduce((sum, c) => sum + charWidth(c), 0);
  const minWidth = Math.min(Math.ceil(ems * fontSize * fontScale * FIT_MARGIN), width * FIT_MAX_SCREEN_RATIO);
  return <AppText {...props} style={[styles.fit, style, { minWidth }]}>{children}</AppText>;
}

const styles = StyleSheet.create({
  iconLabel: { alignSelf: 'stretch', textAlign: 'center' },
  fit: { textAlign: 'center' },
});
