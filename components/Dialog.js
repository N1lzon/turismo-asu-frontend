import { View, Modal, Pressable, TouchableOpacity, StyleSheet } from 'react-native';
import Text from './AppText';
import { useTheme, DANGER } from '../theme';
import { MODAL_MAX_WIDTH } from '../layout';

// Diálogo centrado sobre un fondo oscuro, el mismo en toda la app. Tocar fuera
// o el botón "atrás" de Android lo cierra.
//
// Dos variantes:
//  - Lista (por defecto): título, filas (DialogItem) y "Cancelar" abajo si se
//    pasa `cancelLabel`. P. ej. elegir idioma o confirmar un borrado.
//  - Confirmación: con `actions` ([{ label, onPress, color, bold }]) los botones
//    van uno al lado del otro al pie. P. ej. "Seguir editando | Descartar".
export default function Dialog({ visible, onClose, title, cancelLabel, actions, style, children }) {
  const { colors } = useTheme();
  const confirm = Array.isArray(actions);

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.overlay} onPress={onClose}>
        {/* Pressable vacío: los toques dentro de la caja no la cierran */}
        <Pressable
          style={[styles.box, !confirm && styles.boxList, { backgroundColor: colors.modalBg }, style]}
          onPress={() => {}}
        >
          {title != null && (
            <Text
              style={confirm
                ? [styles.titleConfirm, { color: colors.text, borderBottomColor: colors.border }]
                : [styles.titleList, { color: colors.textSub, borderBottomColor: colors.modalBorder }]}
            >
              {title}
            </Text>
          )}

          {children}

          {confirm ? (
            <View style={[styles.actions, { borderTopColor: colors.border }]}>
              {actions.map((a) => (
                <TouchableOpacity key={a.label} style={styles.actionBtn} onPress={a.onPress}>
                  <Text style={[styles.actionText, { color: a.color ?? colors.textMuted }, a.bold && styles.bold]}>
                    {a.label}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          ) : cancelLabel != null && (
            <TouchableOpacity style={styles.cancelBtn} onPress={onClose}>
              <Text style={[styles.cancelText, { color: colors.textMuted }]} numberOfLines={1}>{cancelLabel}</Text>
            </TouchableOpacity>
          )}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

// Fila de un diálogo de lista: tocable si recibe `onPress`
export function DialogItem({ onPress, style, children }) {
  const { colors } = useTheme();
  const rowStyle = [styles.item, { borderBottomColor: colors.border }, style];
  return onPress
    ? <TouchableOpacity style={rowStyle} onPress={onPress} activeOpacity={0.7}>{children}</TouchableOpacity>
    : <View style={rowStyle}>{children}</View>;
}

// Fila con la acción destructiva de un diálogo de lista ("Eliminar", "Borrar")
export function DialogDestructive({ label, onPress }) {
  return (
    <DialogItem onPress={onPress}>
      <Text style={styles.destructive}>{label}</Text>
    </DialogItem>
  );
}

// Texto explicativo: en una fila (variante lista) o suelto (confirmación)
export function DialogMessage({ confirm = false, children }) {
  const { colors } = useTheme();
  return (
    <Text style={[confirm ? styles.messageConfirm : styles.messageList, { color: colors.textSub }]}>
      {children}
    </Text>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  box: {
    width: '82%',
    maxWidth: MODAL_MAX_WIDTH,
    borderRadius: 16,
    overflow: 'hidden',
  },
  boxList: { paddingTop: 20, paddingBottom: 8 },

  titleList: {
    fontSize: 15,
    fontWeight: '600',
    textAlign: 'center',
    paddingBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    marginHorizontal: 20,
  },
  titleConfirm: {
    fontSize: 15,
    fontWeight: '600',
    textAlign: 'center',
    paddingVertical: 16,
    paddingHorizontal: 20,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },

  item: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    paddingHorizontal: 24,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  messageList: { flex: 1, fontSize: 13, lineHeight: 18 },
  messageConfirm: { fontSize: 14, lineHeight: 19, paddingHorizontal: 20, paddingVertical: 16 },

  destructive: { flex: 1, textAlign: 'center', fontSize: 16, fontWeight: '600', color: DANGER },

  cancelBtn: { paddingVertical: 14 },
  cancelText: { textAlign: 'center', fontSize: 15 },

  actions: { flexDirection: 'row', borderTopWidth: StyleSheet.hairlineWidth },
  actionBtn: { flex: 1, justifyContent: 'center', paddingHorizontal: 2, paddingVertical: 14 },
  actionText: { textAlign: 'center', fontSize: 15 },
  bold: { fontWeight: '600' },
});
