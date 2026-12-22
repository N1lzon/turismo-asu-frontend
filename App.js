import { useEffect, useMemo } from 'react';
import { NavigationContainer, DefaultTheme, DarkTheme } from '@react-navigation/native';
import { StyleSheet } from 'react-native';
import * as SystemUI from 'expo-system-ui';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import Text, { FitText } from './components/AppText';
import { LanguageProvider, useTranslation } from './i18n';
import { ThemeProvider, useTheme, PRIMARY } from './theme';
import { LocationProvider } from './location';
import HomeScreen from './screens/HomeScreen';
import MapScreen from './screens/MapScreen';
import RouteEditorScreen from './screens/RouteEditorScreen';
import OptionsScreen from './screens/OptionsScreen';
import SearchScreen from './screens/SearchScreen';
import PlaceDetailScreen from './screens/PlaceDetailScreen';
import RouteDetailScreen from './screens/RouteDetailScreen';
import EventDetailScreen from './screens/EventDetailScreen';

const Tab = createBottomTabNavigator();
const Stack = createNativeStackNavigator();

const TAB_ICONS = {
  Inicio:   ['home',    'home-outline'   ],
  Mapa:     ['map',     'map-outline'    ],
  Opciones: ['settings', 'settings-outline'],
};

function HomeStack() {
  const { colors } = useTheme();
  return (
    <Stack.Navigator screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }}>
      <Stack.Screen name="Home" component={HomeScreen} />
      <Stack.Screen name="Search" component={SearchScreen} options={{ animation: 'fade' }} />
      <Stack.Screen name="PlaceDetail" component={PlaceDetailScreen} options={{ animation: 'slide_from_right' }} />
      <Stack.Screen name="RouteDetail" component={RouteDetailScreen} options={{ animation: 'slide_from_right' }} />
      <Stack.Screen name="EventDetail" component={EventDetailScreen} options={{ animation: 'slide_from_right' }} />
    </Stack.Navigator>
  );
}

function MapStack() {
  const { colors } = useTheme();
  return (
    <Stack.Navigator screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }}>
      <Stack.Screen name="Map" component={MapScreen} />
      <Stack.Screen name="MapSearch" component={SearchScreen} options={{ animation: 'fade' }} />
      {/* editorKey distingue cada apertura: sin él, abrir el editor con otros
          params reutilizaría una instancia que ya tiene su propio estado */}
      <Stack.Screen
        name="RouteEditor"
        component={RouteEditorScreen}
        options={{ animation: 'slide_from_bottom' }}
        getId={({ params }) => (params?.editorKey != null ? String(params.editorKey) : undefined)}
      />
      <Stack.Screen name="PlaceDetail" component={PlaceDetailScreen} options={{ animation: 'slide_from_right' }} />
    </Stack.Navigator>
  );
}

// La etiqueta de React Navigation se ajusta a su texto y Android la corta
function TabLabel({ color, position, children }) {
  return position === 'beside-icon'
    ? <FitText numberOfLines={1} style={[styles.tabLabelBeside, { color }]}>{children}</FitText>
    : <Text numberOfLines={1} style={[styles.tabLabel, { color }]}>{children}</Text>;
}

function AppTabs() {
  const insets = useSafeAreaInsets();
  const { t } = useTranslation();
  const { colors, isDark } = useTheme();

  const TAB_LABELS = {
    Inicio:   t('tab_home'),
    Mapa:     t('tab_map'),
    Opciones: t('tab_options'),
  };

  return (
    <>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <Tab.Navigator
        screenOptions={({ route }) => ({
          headerShown: false,
          tabBarActiveTintColor: PRIMARY,
          tabBarInactiveTintColor: isDark ? '#666' : '#888',
          tabBarStyle: {
            borderTopWidth: 1,
            borderTopColor: colors.tabBorder,
            height: 60 + insets.bottom,
            paddingBottom: insets.bottom,
            backgroundColor: colors.tabBg,
          },
          // TabLabel recibe el title como children
          title: TAB_LABELS[route.name],
          tabBarLabel: (props) => <TabLabel {...props} />,
          tabBarIcon: ({ focused, color, size }) => {
            const [filledIcon, outlineIcon] = TAB_ICONS[route.name];
            return <Ionicons name={focused ? filledIcon : outlineIcon} size={size} color={color} />;
          },
        })}
      >
        <Tab.Screen name="Inicio"   component={HomeStack}    />
        <Tab.Screen name="Mapa"     component={MapStack}     />
        <Tab.Screen name="Opciones" component={OptionsScreen} />
      </Tab.Navigator>
    </>
  );
}

// Sin esto, durante las transiciones entre pantallas se ve por un instante el
// fondo blanco por defecto (de React Navigation y de la ventana de Android)
// aunque el tema oscuro esté activo
function ThemedNavigation({ children }) {
  const { colors, isDark } = useTheme();

  const navTheme = useMemo(() => {
    const base = isDark ? DarkTheme : DefaultTheme;
    return {
      ...base,
      colors: {
        ...base.colors,
        primary: PRIMARY,
        background: colors.bg,
        card: colors.tabBg,
        border: colors.tabBorder,
        text: colors.text,
      },
    };
  }, [isDark, colors]);

  useEffect(() => {
    SystemUI.setBackgroundColorAsync(colors.bg).catch(() => {});
  }, [colors.bg]);

  return <NavigationContainer theme={navTheme}>{children}</NavigationContainer>;
}

export default function App() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <LanguageProvider>
          <ThemeProvider>
            <LocationProvider>
              <ThemedNavigation>
                <AppTabs />
              </ThemedNavigation>
            </LocationProvider>
          </ThemeProvider>
        </LanguageProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  tabLabel: { alignSelf: 'stretch', textAlign: 'center', fontSize: 10, fontFamily: 'sans-serif-medium' },
  tabLabelBeside: { marginStart: 5, fontSize: 13, fontFamily: 'sans-serif-medium' },
});
