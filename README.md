# Jahapa — Frontend

App móvil de turismo para Asunción, Paraguay. Permite explorar lugares turísticos, ver eventos, seguir rutas predeterminadas y crear rutas personalizadas.

**Versión actual:** 1.0.2 · Solo Android (teléfonos y tablets).

## Descargar

El APK de cada versión está en la sección [Releases](https://github.com/N1lzon/turismo-asu-frontend/releases) del repositorio, con el nombre `Jahapa - <versión>.apk`. Para instalarlo hay que permitir la instalación de apps de origen desconocido en el teléfono.

## Stack

- React Native 0.81.5 + Expo ~54 (nueva arquitectura habilitada)
- React Navigation — bottom tabs + native stack
- `expo-location` — ubicación del usuario
- `react-native-webview` + Leaflet (bundle local) — mapa interactivo con marcadores, ruta y ubicación del usuario
- [OSRM](https://router.project-osrm.org) — cálculo de rutas reales (driving) entre puntos en el mapa
- `@react-native-async-storage/async-storage` — rutas del usuario y preferencias guardadas localmente
- `expo-localization` — detección del idioma del dispositivo
- `expo-system-ui` — tema claro/oscuro según el sistema en Android
- Gradle (Android Studio) o EAS Build — generación del APK

## Estructura del proyecto

```
turismo-asu-frontend/
├── App.js                    # Navegación principal (bottom tabs + stacks)
├── index.js                  # Entry point de Expo
├── config.js                 # BASE_URL del backend
├── location.js               # LocationProvider + hook useLocation (ubicación del usuario)
├── layout.js                 # Anchos máximos para que la app se vea bien en tablets
├── app.json                  # Configuración de Expo
├── eas.json                  # Configuración de EAS Build (development/preview/production)
├── assets/                   # Íconos, logo, splash screen y bundle de Leaflet (JS/CSS embebidos)
├── components/
│   ├── AppText.js            # Text de la app (FitText, IconLabel) que no se corta con fuentes grandes
│   ├── LeafletMap.js         # Mapa Leaflet embebido en WebView (markers, ruta, ubicación)
│   ├── LocationNotice.js     # Aviso cuando la ubicación está desactivada
│   ├── PlacePhoto.js         # Foto del lugar o placeholder con el ícono de su categoría
│   └── RouteSheet.js         # Panel deslizable con los pasos de una ruta en el mapa
├── i18n/
│   ├── index.js              # LanguageProvider + hook useTranslation
│   └── locales/
│       ├── es.js             # Español
│       ├── en.js             # Inglés
│       └── pt.js             # Portugués
├── theme/
│   └── index.js              # ThemeProvider + hook useTheme (claro/oscuro)
└── screens/
    ├── HomeScreen.js         # Lista de lugares/eventos/rutas con buscador y categorías
    ├── MapScreen.js          # Mapa con marcadores de lugares y eventos
    ├── RouteEditorScreen.js  # Editor de rutas personalizadas (drag & drop, swipe)
    ├── PlaceDetailScreen.js  # Detalle de un lugar turístico
    ├── EventDetailScreen.js  # Detalle de un evento
    ├── RouteDetailScreen.js  # Detalle de una ruta con sus paradas
    ├── SearchScreen.js       # Búsqueda de lugares (la misma desde Inicio y desde el Mapa)
    └── OptionsScreen.js      # Ajustes: idioma, tema, borrar datos, acerca de
```

## Pantallas

| Pantalla | Descripción |
|---|---|
| `HomeScreen` | Lista de lugares cercanos con buscador y filtro por categoría (Gastronomía, Lugares, Hospedaje, Rutas). En la pestaña Rutas muestra rutas predeterminadas y rutas del usuario |
| `SearchScreen` | Búsqueda de lugares por nombre, usada tanto desde Inicio como desde el Mapa |
| `MapScreen` | Mapa con marcadores de lugares y eventos, navegación a destino y visualización de rutas |
| `RouteEditorScreen` | Editor de rutas personalizadas: añadir lugares, reordenar arrastrando, eliminar con swipe y guardar con nombre |
| `PlaceDetailScreen` | Detalle completo de un lugar turístico (fotos, horarios, contacto) |
| `EventDetailScreen` | Detalle de un evento |
| `RouteDetailScreen` | Detalle de una ruta con la lista de sus paradas |
| `OptionsScreen` | Ajustes de la app: idioma (ES/EN/PT), tema (claro/oscuro), borrar datos y sección "Acerca de" |

## Internacionalización

La app detecta automáticamente el idioma del dispositivo (español, inglés o portugués). El usuario puede cambiarlo desde Opciones. La preferencia se persiste con AsyncStorage.

## Tablets

En pantallas anchas el contenido no se estira de borde a borde: queda en una columna centrada con un ancho máximo (definido en `layout.js`), así la app se ve igual que en un teléfono. El mapa sí ocupa toda la pantalla, y sus paneles flotantes quedan centrados. En teléfonos no cambia nada.

## Temas

Soporta tema claro y oscuro. Por defecto sigue el tema del sistema; el usuario puede sobreescribirlo desde Opciones.

## Backend

El frontend consume una API REST hecha con FastAPI. Repositorio: `turismo-asu-backend`.

Endpoints principales:

| Método | Endpoint | Descripción |
|--------|----------|-------------|
| `GET` | `/places/nearby?lat=&lng=&radius=&category=` | Lugares cercanos ordenados por distancia |
| `GET` | `/places/search?q=` | Búsqueda por nombre (mín. 2 chars) |
| `GET` | `/places/{id}` | Detalle de un lugar |
| `GET` | `/routes/presets` | Lista de rutas predeterminadas |
| `GET` | `/routes/presets/{id}` | Detalle de una ruta con sus lugares en orden |
| `GET` | `/events` | Todos los eventos |
| `GET` | `/events/{id}` | Detalle de un evento |
| `POST` | `/events` | Crear un evento |
| `DELETE` | `/events/{id}` | Eliminar un evento |

Documentación interactiva disponible en `http://localhost:8000/docs` cuando el backend está corriendo.

## Requisitos

- Node.js 18+
- App **Expo Go** instalada en el celular

## Configuración

En `config.js`, ajustar la URL base del backend:

```js
export const BASE_URL = 'https://turismo.nilsoncasco.xyz';

export const apiFetch = (url, options = {}) => fetch(url, options);
```

Para desarrollo local (celular y PC en la misma red Wi-Fi) o con túnel, reemplazar `BASE_URL` por la IP local (`http://192.168.x.x:8000`) o la URL del túnel correspondiente.

## Instalación y ejecución

### 1. Clonar e instalar dependencias

```bash
git clone <url-del-repo>
cd turismo-asu-frontend
npm install
```

### 2. (Opcional) Levantar el backend localmente

Por defecto `config.js` apunta al backend de producción (`https://turismo.nilsoncasco.xyz`), así que este paso solo es necesario para desarrollo contra un backend local.

En el directorio del backend:

```bash
uvicorn app.main:app --reload
```

### 3. (Opcional) Crear un túnel para dispositivo físico

```bash
npx localtunnel --port 8000
```

Copiar la URL que imprime y pegarla en `config.js` como `BASE_URL`.

> El túnel es efímero — la URL cambia cada vez que se reinicia. Actualizar `config.js` cada vez que cambie.

### 4. Iniciar Expo

```bash
npx expo start
```

Escanear el QR con la app **Expo Go** desde el celular, o presionar `a` para abrir el emulador Android.

## Generar el APK

### Localmente con Gradle (Android Studio)

Requiere el SDK de Android (lo instala Android Studio en `~/Android/Sdk`) y **Java 21**. El JDK que trae Android Studio es más nuevo y Gradle 8.14 no lo soporta.

```bash
# Genera la carpeta android/ (está en .gitignore)
npx expo prebuild --platform android --no-install
git checkout package.json   # prebuild cambia los scripts "android"/"ios"

cd android
JAVA_HOME=/usr/lib/jvm/java-21-openjdk ANDROID_HOME=~/Android/Sdk ./gradlew assembleRelease
```

El APK queda en `android/app/build/outputs/apk/release/app-release.apk`.

Notas:

- La primera compilación tarda varios minutos. Si Gradle se queda trabado sin avanzar, subir la memoria en `android/gradle.properties`: `org.gradle.jvmargs=-Xmx4096m -XX:MaxMetaspaceSize=1536m`.
- Antes de cada release, subir `versionCode` (y `versionName`) en `android/app/build.gradle`, además de `version` en `app.json`. Si no, Android no lo instala como actualización.
- Si se regenera la carpeta con `npx expo prebuild --clean`, hay que repetir esos dos ajustes.
- El APK sale firmado con la clave de debug: sirve para instalarlo directo, no para publicarlo en Play Store.

### Probar en una tablet sin tener una

Desde Android Studio → **Device Manager** se crea un dispositivo virtual tipo tablet (p. ej. *Pixel Tablet*). Con el emulador abierto, `npx expo start` y presionar `a`.

### Con EAS Build

```bash
npx eas-cli build --platform android --profile preview
```

Perfiles disponibles en `eas.json`:

| Perfil | Uso |
|---|---|
| `development` | Development client, distribución interna |
| `preview` | Build de prueba, distribución interna |
| `production` | Build final, con auto-incremento de versión |
