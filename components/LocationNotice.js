import { useState } from 'react';
import { View, TouchableOpacity, StyleSheet, ActivityIndicator, Linking } from 'react-native';
import Text, { FitText } from './AppText';
import { Ionicons } from '@expo/vector-icons';
import * as Location from 'expo-location';
import { useLocation, LOCATION_STATUS } from '../location';
import { useTranslation } from '../i18n';
import { useTheme, PRIMARY } from '../theme';

// Aviso de que no hay ubicación real: las distancias y "Cómo llegar" se
// calculan desde el centro de Asunción. Ofrece activarla según el motivo.
export default function LocationNotice({ style }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const { ready, hasFix, status, canAskAgain, refresh } = useLocation();
  const [busy, setBusy] = useState(false);

  if (!ready || hasFix) return null;

  const enable = async () => {
    // Permiso denegado para siempre: sólo se puede cambiar desde Ajustes
    if (status === LOCATION_STATUS.DENIED && !canAskAgain) {
      Linking.openSettings().catch(() => {});
      return;
    }
    setBusy(true);
    try {
      // GPS apagado: Android muestra el diálogo para encenderlo
      if (status === LOCATION_STATUS.UNAVAILABLE) {
        await Location.enableNetworkProviderAsync().catch(() => {});
      }
      await refresh();
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={[styles.box, { backgroundColor: colors.card, borderColor: colors.border }, style]}>
      <Ionicons name="navigate-circle-outline" size={24} color={PRIMARY} />
      <View style={styles.texts}>
        <Text style={[styles.title, { color: colors.text }]}>{t('location_off_title')}</Text>
        <Text style={[styles.msg, { color: colors.textSub }]}>{t('location_off_msg')}</Text>
      </View>
      <TouchableOpacity style={styles.btn} onPress={enable} disabled={busy} activeOpacity={0.85}>
        {busy
          ? <ActivityIndicator size="small" color="#fff" />
          : <FitText style={styles.btnText}>{t('location_enable')}</FitText>
        }
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    paddingVertical: 10,
    paddingHorizontal: 12,
  },
  texts: { flex: 1 },
  title: { fontSize: 14, fontWeight: '600' },
  msg: { fontSize: 12.5, marginTop: 1 },
  btn: {
    backgroundColor: PRIMARY,
    borderRadius: 18,
    paddingVertical: 8,
    paddingHorizontal: 14,
    minWidth: 72,
    alignItems: 'center',
  },
  btnText: { color: '#fff', fontSize: 13, fontWeight: '600' },
});
