import { useState, useMemo } from 'react';
import {
  View, Image, StyleSheet,
  TouchableOpacity, Linking, Alert,
} from 'react-native';
import Text, { FitText } from '../components/AppText';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useTranslation } from '../i18n';
import { useTheme, PRIMARY, DANGER } from '../theme';
import { centeredContent } from '../layout';
import Dialog, { DialogItem, DialogMessage, DialogDestructive } from '../components/Dialog';
import appConfig from '../app.json';

const REPO_URL = 'https://github.com/N1lzon/turismo-asu-frontend';
const DEVS = [
  { username: 'N1lzon',  avatar: 'https://github.com/N1lzon.png'  },
  { username: 'JoMaiky', avatar: 'https://github.com/JoMaiky.png' },
];

const LOGO = require('../assets/logo.png');

// La versión sale de la configuración de la app (la misma que usa el build), así
// no hay que acordarse de cambiarla también acá
const APP_VERSION = appConfig.expo.version;

// Android puede medir el texto más angosto de lo que se dibuja y cortarlo. Por
// eso las etiquetas ocupan todo el ancho disponible (ver estilos) en vez de
// ajustarse a su contenido
const SINGLE_LINE = { numberOfLines: 1 };

// Misma clave que usan HomeScreen y RouteEditorScreen para las rutas del usuario
const USER_ROUTES_KEY = '@user_routes';

const LANGUAGES = [
  { code: 'es', nativeName: 'Español' },
  { code: 'en', nativeName: 'English' },
  { code: 'pt', nativeName: 'Português' },
];

export default function OptionsScreen() {
  const { t, language, setLanguage, resetLanguage } = useTranslation();
  const { colors, themeMode, setThemeMode, resetTheme } = useTheme();
  const [langModalVisible,  setLangModalVisible]  = useState(false);
  const [themeModalVisible, setThemeModalVisible] = useState(false);
  const [aboutModalVisible, setAboutModalVisible] = useState(false);
  const [clearModalVisible, setClearModalVisible] = useState(false);
  const styles = useMemo(() => getStyles(colors), [colors]);

  const THEMES = [
    { mode: 'system', label: t('theme_system'), icon: 'phone-portrait-outline' },
    { mode: 'light',  label: t('theme_light'),  icon: 'sunny-outline'          },
    { mode: 'dark',   label: t('theme_dark'),   icon: 'moon-outline'           },
  ];

  // Cada fila muestra el valor actual (idioma, tema) para no tener que abrirla
  // para saber cómo está configurada la app
  const OPTIONS = [
    {
      key: 'language', icon: 'language-outline', label: t('opt_language'),
      value: LANGUAGES.find((l) => l.code === language)?.nativeName,
      onPress: () => setLangModalVisible(true),
    },
    {
      key: 'theme', icon: 'contrast-outline', label: t('opt_theme'),
      value: themeMode === 'system' ? t('theme_system_short') : THEMES.find((m) => m.mode === themeMode)?.label,
      onPress: () => setThemeModalVisible(true),
    },
    { key: 'clear', icon: 'trash-outline', label: t('opt_clear_data'), danger: true, onPress: () => setClearModalVisible(true) },
    { key: 'about', icon: 'information-circle-outline', label: t('opt_about'), onPress: () => setAboutModalVisible(true) },
  ];

  // No hace falta reiniciar la app: idioma y tema se aplican al instante y la
  // lista de "Mis rutas" se vuelve a leer al enfocar Inicio
  async function handleClearConfirm() {
    setClearModalVisible(false);
    try {
      await Promise.all([
        AsyncStorage.removeItem(USER_ROUTES_KEY),
        resetLanguage(),
        resetTheme(),
      ]);
      Alert.alert(t('data_cleared'));
    } catch {
      Alert.alert(t('data_clear_error'));
    }
  }

return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <View style={styles.logoContainer}>
          <Image source={LOGO} style={styles.logo} />
        </View>
        <Text style={styles.appName}>Jahapa</Text>
        <Text style={styles.version} {...SINGLE_LINE}>{t('version', { v: APP_VERSION })}</Text>
      </View>

      <View style={styles.listCard}>
        {OPTIONS.map((item, index) => (
          <TouchableOpacity
            key={item.key}
            style={[styles.item, index < OPTIONS.length - 1 && styles.itemBorder]}
            activeOpacity={0.6}
            onPress={item.onPress}
            accessibilityRole="button"
            accessibilityLabel={item.value ? `${item.label}: ${item.value}` : item.label}
          >
            <Ionicons
              name={item.icon}
              size={21}
              color={item.danger ? DANGER : PRIMARY}
              style={styles.itemIcon}
            />
            <Text style={[styles.itemText, item.danger && styles.itemDanger]} {...SINGLE_LINE}>{item.label}</Text>
            {item.value && (
              <Text style={styles.itemValue} {...SINGLE_LINE}>{item.value}</Text>
            )}
            <Ionicons name="chevron-forward" size={16} color={colors.chevron} />
          </TouchableOpacity>
        ))}
      </View>

      {/* ── Borrar datos ── */}
      <Dialog
        visible={clearModalVisible}
        onClose={() => setClearModalVisible(false)}
        title={t('clear_data_title')}
        cancelLabel={t('cancel')}
      >
        <DialogItem><DialogMessage>{t('clear_data_msg')}</DialogMessage></DialogItem>
        <DialogDestructive label={t('clear_data_confirm')} onPress={handleClearConfirm} />
      </Dialog>

      {/* ── Idioma ── */}
      <Dialog
        visible={langModalVisible}
        onClose={() => setLangModalVisible(false)}
        title={t('select_language')}
        cancelLabel={t('cancel')}
      >
        {LANGUAGES.map((lang) => {
          const selected = language === lang.code;
          return (
            <DialogItem
              key={lang.code}
              style={styles.between}
              onPress={() => { setLanguage(lang.code); setLangModalVisible(false); }}
            >
              <Text style={[styles.modalItemText, selected && styles.modalItemActive]}>{lang.nativeName}</Text>
              {selected && <Ionicons name="checkmark" size={18} color={PRIMARY} />}
            </DialogItem>
          );
        })}
      </Dialog>

      {/* ── Tema ── */}
      <Dialog
        visible={themeModalVisible}
        onClose={() => setThemeModalVisible(false)}
        title={t('select_theme')}
        cancelLabel={t('cancel')}
      >
        {THEMES.map((item) => {
          const selected = themeMode === item.mode;
          return (
            <DialogItem
              key={item.mode}
              style={styles.between}
              onPress={() => { setThemeMode(item.mode); setThemeModalVisible(false); }}
            >
              <View style={styles.rowLeft}>
                <Ionicons name={item.icon} size={18} color={selected ? PRIMARY : colors.textSub} style={{ marginRight: 10 }} />
                <Text style={[styles.modalItemText, selected && styles.modalItemActive]}>{item.label}</Text>
              </View>
              {selected && <Ionicons name="checkmark" size={18} color={PRIMARY} />}
            </DialogItem>
          );
        })}
      </Dialog>

      {/* ── Acerca de ── */}
      <Dialog
        visible={aboutModalVisible}
        onClose={() => setAboutModalVisible(false)}
        title="turismo-asu-frontend"
        cancelLabel={t('cancel')}
      >
        {/* Descripción + badge */}
        <DialogItem>
          <View style={{ flex: 1, gap: 8 }}>
            <Text style={styles.aboutDesc}>{t('about_description')}</Text>
            <View style={styles.aboutBadge}>
              <FitText style={styles.aboutBadgeText} {...SINGLE_LINE}>{t('about_stack')}</FitText>
            </View>
          </View>
        </DialogItem>

        {/* Desarrolladores */}
        <Text style={styles.sectionLabel}>{t('about_devs')}</Text>
        {DEVS.map((dev) => (
          <DialogItem
            key={dev.username}
            style={styles.between}
            onPress={() => Linking.openURL(`https://github.com/${dev.username}`)}
          >
            <View style={styles.rowLeft}>
              <Image source={{ uri: dev.avatar }} style={styles.devAvatar} />
              <Text style={styles.modalItemText}>{dev.username}</Text>
            </View>
            <Ionicons name="chevron-forward" size={16} color={colors.chevron} />
          </DialogItem>
        ))}

        {/* Ver en GitHub */}
        <DialogItem style={styles.between} onPress={() => Linking.openURL(REPO_URL)}>
          <View style={styles.rowLeft}>
            <Ionicons name="logo-github" size={18} color={PRIMARY} style={{ marginRight: 10 }} />
            <Text style={[styles.modalItemText, { color: PRIMARY }]} {...SINGLE_LINE}>{t('about_view_github')}</Text>
          </View>
          <Ionicons name="open-outline" size={16} color={PRIMARY} />
        </DialogItem>
      </Dialog>
    </SafeAreaView>
  );
}

function getStyles(colors) {
  return StyleSheet.create({
    container: {
      flex: 1,
      ...centeredContent,
      backgroundColor: colors.bg,
    },
    header: {
      alignItems: 'center',
      paddingTop: 40,
      paddingBottom: 36,
    },
    logoContainer: {
      width: 120,
      height: 120,
      borderRadius: 60,
      overflow: 'hidden',
      marginBottom: 14,
    },
    logo: {
      width: '100%',
      height: '100%',
      resizeMode: 'cover',
    },
    appName: {
      fontSize: 18,
      fontWeight: '500',
      color: colors.text,
      marginBottom: 2,
      alignSelf: 'stretch',
      textAlign: 'center',
    },
    version: {
      fontSize: 14,
      color: colors.textSub,
      alignSelf: 'stretch',
      textAlign: 'center',
    },

    // Lista principal
    listCard: {
      marginHorizontal: 16,
      backgroundColor: colors.card,
      borderRadius: 14,
      overflow: 'hidden',
    },
    item: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingVertical: 15,
      paddingHorizontal: 16,
    },
    itemBorder: {
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.borderMid,
    },
    itemIcon: {
      marginRight: 14,
    },
    itemText: {
      flex: 1,
      fontSize: 16,
      color: colors.text,
    },
    itemDanger: {
      color: DANGER,
    },
    // Valor actual a la derecha: puede achicarse, la etiqueta no
    itemValue: {
      flexShrink: 1,
      maxWidth: '50%',
      fontSize: 15,
      color: colors.textSub,
      marginLeft: 8,
      marginRight: 6,
      textAlign: 'right',
    },

    // Filas de los diálogos: texto a la izquierda, marca o flecha a la derecha
    between: { justifyContent: 'space-between' },
    rowLeft: {
      flexDirection: 'row',
      alignItems: 'center',
      flex: 1,
      marginRight: 8,
    },
    modalItemText: {
      flex: 1,
      fontSize: 16,
      color: colors.text,
    },
    modalItemActive: {
      color: PRIMARY,
      fontWeight: '600',
    },
    // About — elementos propios
    aboutDesc: {
      fontSize: 13,
      color: colors.textSub,
      lineHeight: 18,
    },
    aboutBadge: {
      alignSelf: 'flex-start',
      backgroundColor: colors.surface,
      borderRadius: 20,
      paddingHorizontal: 10,
      paddingVertical: 3,
    },
    aboutBadgeText: {
      flexShrink: 0,
      fontSize: 11,
      color: colors.textSub,
      fontWeight: '500',
    },
    sectionLabel: {
      fontSize: 11,
      fontWeight: '600',
      color: colors.textMuted,
      textTransform: 'uppercase',
      letterSpacing: 0.8,
      paddingHorizontal: 24,
      paddingTop: 14,
      paddingBottom: 6,
    },
    devAvatar: {
      width: 34,
      height: 34,
      borderRadius: 17,
      backgroundColor: colors.photoPlaceholder,
      marginRight: 12,
    },
  });
}
