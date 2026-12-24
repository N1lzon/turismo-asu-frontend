# Jahapa — Frontend

App móvil de turismo para Asunción, Paraguay. Permite explorar lugares turísticos cercanos, buscarlos, ver cómo llegar, seguir rutas sugeridas y crear rutas propias.

**Versión actual:** 1.0.2 · Solo Android (teléfonos y tablets).

## Descargar

El APK de cada versión está en la sección [Releases](https://github.com/N1lzon/turismo-asu-frontend/releases) del repositorio, con el nombre `Jahapa - <versión>.apk`. Para instalarlo hay que permitir la instalación de apps de origen desconocido en el teléfono.

## Stack

- React Native 0.81.5 + Expo ~54 (nueva arquitectura habilitada)
- React Navigation — bottom tabs + native stack
- `expo-location` — ubicación del usuario
- `react-native-webview` + Leaflet (bundle local) — mapa interactivo con marcadores, ruta y ubicación del usuario
- [OSRM](https://router.project-osrm.org) — recorridos y distancias por calle (perfil `driving`) en el mapa y en las listas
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
├── category.js               # Categorías de lugares con su ícono y color
├── place.js                  # Utilidades de lugares: horarios (abierto/cerrado), fotos, distancias
├── placeSearch.js            # Búsqueda local tolerante a tildes, plurales y errores de tipeo
├── osrm.js                   # Recorrido por calle con OSRM (con tope de espera y respaldo en línea recta)
├── routeDistances.js         # Distancia por calle del usuario a cada lugar, la misma en toda la app
├── routePicker.js            # Enlace entre el editor de rutas y Explorar para agregar paradas
├── userRoutes.js             # Rutas del usuario (AsyncStorage) y trazado de rutas en el mapa
├── format.js                 # Formato de distancias y duraciones según el idioma
├── app.json                  # Configuración de Expo
├── eas.json                  # Configuración de EAS Build (development/preview/production)
├── assets/                   # Íconos, logo, splash screen y bundle de Leaflet (JS/CSS embebidos)
├── components/
│   ├── AppText.js            # Text de la app (FitText, IconLabel) que no se corta con fuentes grandes
│   ├── CategoryChips.js      # Chips para filtrar por categoría
│   ├── Dialog.js             # Diálogo compartido por toda la app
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
│   └── index.js              # ThemeProvider + hook useTheme (claro/oscuro y color principal)
└── screens/
    ├── HomeScreen.js         # Lugares cercanos por categoría y rutas (sugeridas y propias)
    ├── SearchScreen.js       # Explorar: búsqueda y filtros (la misma desde Inicio y desde el Mapa)
    ├── MapScreen.js          # Mapa con lugares, "Cómo llegar" y visualización de rutas
    ├── RouteEditorScreen.js  # Editor de rutas personalizadas (drag & drop, swipe)
    ├── PlaceDetailScreen.js  # Detalle de un lugar turístico
    ├── RouteDetailScreen.js  # Detalle de una ruta con sus paradas
    └── OptionsScreen.js      # Ajustes: idioma, tema, borrar datos, acerca de
```

## Pantallas

La app tiene tres pestañas: **Inicio**, **Mapa** y **Ajustes**.

| Pantalla | Descripción |
|---|---|
| `HomeScreen` | Lugares a menos de 2 km, filtrados por categoría (Gastronomía, Lugares, Hospedaje), y la sección Rutas con las rutas sugeridas y "Mis rutas". Doble atrás para salir de la app |
| `SearchScreen` | Explorar: búsqueda de lugares por nombre con filtros de categoría y alcance (cerca o todos). Se usa desde Inicio, desde el Mapa y desde el editor para agregar paradas |
| `MapScreen` | Mapa con pines por categoría, tu ubicación, "Cómo llegar" con distancia y tiempo estimado, y visualización de rutas paso a paso |
| `RouteEditorScreen` | Editor de rutas personalizadas: añadir lugares, reordenar arrastrando, eliminar con swipe y guardar con nombre |
| `PlaceDetailScreen` | Detalle de un lugar: fotos, horario con estado abierto/cerrado, dirección con mapa y acciones (Cómo llegar, Agregar a ruta, Llamar, Sitio web, Compartir) |
| `RouteDetailScreen` | Detalle de una ruta con sus paradas y la distancia total; las sugeridas se pueden guardar en "Mis rutas" |
| `OptionsScreen` | Ajustes: idioma (ES/EN/PT), tema (claro/oscuro/sistema), borrar datos y sección "Acerca de" con la versión |

## Búsqueda

La búsqueda se hace en el teléfono sobre la lista de lugares que ya se descargó, para perdonar lo que un usuario escribe de verdad: ignora tildes y mayúsculas, entiende plurales ("museos", "hoteles"), tolera errores chicos de tipeo ("pizeria", "restorante") y algunas palabras activan directamente una categoría.

## Distancias

Las distancias que muestra la app (Inicio, Explorar, detalle y mapa) son por calle, calculadas con OSRM, así un mismo lugar muestra el mismo número en todas las pantallas. Si OSRM no responde a tiempo se usa la distancia en línea recta.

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

Documentación interactiva disponible en `http://localhost:8000/docs` cuando el backend corre con `ENV=development`.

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
