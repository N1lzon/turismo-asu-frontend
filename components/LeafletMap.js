import { forwardRef, useImperativeHandle, useRef, useEffect, useCallback, useMemo } from 'react';
import { StyleSheet } from 'react-native';
import { WebView } from 'react-native-webview';
import { LEAFLET_JS, LEAFLET_CSS } from '../assets/leafletBundle';
import { getCategory } from '../category';
import { PRIMARY } from '../theme';
import { useTranslation } from '../i18n';

function regionToZoom(region) {
  return Math.max(1, Math.min(18, Math.round(Math.log2(360 / region.latitudeDelta))));
}

// initialRegion que contiene todos los puntos ({ lat, lng }) dados, con aire.
// El encuadre exacto lo termina de ajustar fitToCoordinates.
export function boundsRegion(points) {
  const lats = points.map((p) => p.lat);
  const lngs = points.map((p) => p.lng);
  const minLat = Math.min(...lats), maxLat = Math.max(...lats);
  const minLng = Math.min(...lngs), maxLng = Math.max(...lngs);
  return {
    latitude: (minLat + maxLat) / 2,
    longitude: (minLng + maxLng) / 2,
    latitudeDelta: Math.max((maxLat - minLat) * 1.6, 0.008),
    longitudeDelta: Math.max((maxLng - minLng) * 1.6, 0.008),
  };
}

// Marcadores tal como los espera el WebView. Los lugares sólo llevan popup si la
// pantalla no gestiona el toque por su cuenta (p. ej. con una tarjeta propia).
// Con `destinationMode` la única marca de la ruta es el destino de "Cómo
// llegar": va como un pin grande con el ícono del lugar en vez de un número.
function buildMarkers(markers, routeMarkers, withPlacePopups, destinationMode) {
  return [
    ...markers
      .filter((m) => m.lat != null && m.lng != null)
      .map((m) => ({
        id: String(m.id), lat: m.lat, lng: m.lng,
        color: m.category ? getCategory(m.category).color : PRIMARY,
        icon: m.category ?? null,
        ...(withPlacePopups ? { title: m.name, description: m.address } : {}),
      })),
    ...routeMarkers
      .filter((m) => m.lat != null && m.lng != null)
      .map((m, i) => (destinationMode
        ? {
          id: `r${m.id ?? i}_${i}`, lat: m.lat, lng: m.lng, title: m.name, destination: true,
          color: m.category ? getCategory(m.category).color : PRIMARY, icon: m.category ?? null,
        }
        : { id: `r${m.id ?? i}_${i}`, lat: m.lat, lng: m.lng, title: `${i + 1}. ${m.name}`, label: i + 1 })),
  ];
}

// Siempre los tiles de OpenStreetMap: el modo oscuro se logra invirtiendo sus
// colores con CSS (los oscuros de CARTO ahora exigen API key). Así el tema se
// cambia en caliente sin recargar el mapa.
const TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';

// Fondo del mapa mientras cargan los tiles. El WebView también lo usa como
// fondo propio: si no, en tema oscuro se ve blanco un instante al abrirse.
const MAP_BG_LIGHT = '#f2efe9';
const MAP_BG_DARK = '#1b1b1b';

function buildHtml(isDark, lat, lng, zoom, interactive) {
  // En modo preview (tarjetas) el mapa es sólo una imagen: sin gestos, para que
  // el scroll de la lista y el tap de la tarjeta no se los coma el mapa
  const mapOpts = interactive
    ? ''
    : ',dragging:false,touchZoom:false,doubleClickZoom:false,scrollWheelZoom:false,boxZoom:false,keyboard:false,tap:false';

  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no"/>
<style>${LEAFLET_CSS}
*{margin:0;padding:0;box-sizing:border-box}
html,body,#map{width:100%;height:100%;overflow:hidden}
html,body,#map{background:${MAP_BG_LIGHT}}
body.dark,body.dark #map{background:${MAP_BG_DARK}}
/* Crédito chico y discreto, legible en ambos temas */
.leaflet-control-attribution{font:10px/1.4 sans-serif;padding:1px 5px;background:rgba(255,255,255,.75)!important;color:#555}
body.dark .leaflet-control-attribution{background:rgba(0,0,0,.6)!important;color:#bbb}
body.dark .leaflet-tile-pane{filter:invert(1) hue-rotate(180deg) brightness(.9) contrast(.85) saturate(.6)}
/* Marcador de lugar: círculo del color de la categoría con su ícono */
.pin{width:28px;height:28px;border-radius:50%;border:2px solid #fff;display:flex;align-items:center;justify-content:center;box-shadow:0 2px 5px rgba(0,0,0,.35)}
.pin svg{width:15px;height:15px;fill:#fff}
/* Con el mapa alejado se achican, para que no se tapen tanto entre sí */
.far .pin{transform:scale(.78)}
/* Ubicación del usuario: punto azul con halo que late, distinto de cualquier lugar */
.me{position:relative;width:44px;height:44px}
.me-halo{position:absolute;inset:0;border-radius:50%;background:rgba(66,133,244,.35);animation:mePulse 2s ease-out infinite}
.me-dot{position:absolute;left:13px;top:13px;width:18px;height:18px;border-radius:50%;background:#4285F4;border:3px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.4)}
.me-label{position:absolute;left:50%;bottom:36px;transform:translateX(-50%);white-space:nowrap;background:#4285F4;color:#fff;font:700 12px/1 sans-serif;padding:4px 8px;border-radius:10px;border:2px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.35)}
/* Destino de "Cómo llegar": pin en forma de gota con el ícono del lugar */
.dest{width:38px;height:38px;border-radius:50% 50% 50% 0;transform:rotate(-45deg);border:3px solid #fff;display:flex;align-items:center;justify-content:center;box-shadow:-2px 2px 6px rgba(0,0,0,.4)}
.dest svg{transform:rotate(45deg);width:20px;height:20px;fill:#fff}
@keyframes mePulse{0%{transform:scale(.4);opacity:1}100%{transform:scale(1);opacity:0}}
</style>
</head>
<body class="${isDark ? 'dark' : ''}">
<div id="map"></div>
<script>${LEAFLET_JS}</script>
<script>
var map=L.map('map',{zoomControl:false,attributionControl:false${mapOpts}});
// Crédito que exige la licencia de OpenStreetMap (ODbL), en todos los mapas
L.control.attribution({prefix:false,position:'bottomleft'}).addTo(map);
L.tileLayer('${TILE_URL}',{maxZoom:19,attribution:'© OpenStreetMap'}).addTo(map);
map.setView([${lat},${lng}],${zoom});

var markersMap={};
var polylineLayer=null;
var userLayer=null;

function postRN(obj){
  try{window.ReactNativeWebView.postMessage(JSON.stringify(obj));}catch(e){}
}

// Íconos de categoría (trazos de Material Icons, en una grilla de 24x24): los
// mismos que en las listas, para reconocer en el mapa qué es cada lugar
var ICONS={
  gastronomia:'M11 9H9V2H7v7H5V2H3v7c0 2.12 1.66 3.84 3.75 3.97V22h2.5v-9.03C11.34 12.84 13 11.12 13 9V2h-2v7zm5-3v8h2.5v8H21V2c-2.76 0-5 2.24-5 4z',
  lugares:'M17 11V3H7v4H3v14h8v-4h2v4h8V11h-4zM7 19H5v-2h2v2zm0-4H5v-2h2v2zm0-4H5V9h2v2zm4 4H9v-2h2v2zm0-4H9V9h2v2zm0-4H9V5h2v2zm4 8h-2v-2h2v2zm0-4h-2V9h2v2zm0-4h-2V5h2v2zm4 12h-2v-2h2v2zm0-4h-2v-2h2v2z',
  hoteles:'M7 13c1.66 0 3-1.34 3-3S8.66 7 7 7s-3 1.34-3 3 1.34 3 3 3zm12-6h-8v7H3V5H1v15h2v-3h18v3h2v-9c0-2.21-1.79-4-4-4z',
  _:'M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5a2.5 2.5 0 0 1 0-5 2.5 2.5 0 0 1 0 5z'
};
var pinCache={};
function pinIcon(color,icon){
  var key=(color||'')+'|'+(icon||'');
  if(pinCache[key])return pinCache[key];
  var path=ICONS[icon]||ICONS._;
  return pinCache[key]=L.divIcon({
    html:'<div class="pin" style="background:'+(color||'${PRIMARY}')+'"><svg viewBox="0 0 24 24"><path d="'+path+'"/></svg></div>',
    className:'',iconSize:[28,28],iconAnchor:[14,14],popupAnchor:[0,-16]
  });
}

// Con una etiqueta ("Tú") para que nadie lo confunda con un lugar
function meIcon(label){
  var tag=label?'<div class="me-label">'+label+'</div>':'';
  return L.divIcon({
    html:'<div class="me"><div class="me-halo"></div><div class="me-dot"></div>'+tag+'</div>',
    className:'',iconSize:[44,44],iconAnchor:[22,22]
  });
}

// La punta de la gota (girada 45°) queda a ~46 px del borde superior
function destinationIcon(color,icon){
  var path=ICONS[icon]||ICONS._;
  return L.divIcon({
    html:'<div class="dest" style="background:'+(color||'${PRIMARY}')+'"><svg viewBox="0 0 24 24"><path d="'+path+'"/></svg></div>',
    className:'',iconSize:[38,38],iconAnchor:[19,46],popupAnchor:[0,-44]
  });
}

function numberedIcon(n){
  return L.divIcon({
    html:'<div style="width:32px;height:32px;border-radius:50%;background:${PRIMARY};border:2px solid #fff;display:flex;align-items:center;justify-content:center;color:#fff;font-size:13px;font-weight:700;box-shadow:0 2px 4px rgba(0,0,0,.3)">'+n+'</div>',
    className:'',iconSize:[32,32],iconAnchor:[16,16],popupAnchor:[0,-18]
  });
}

function handleMessage(e){
  var d;
  try{d=JSON.parse(e.data);}catch(err){return;}
  if(d.type==='animateToRegion'){
    var z=Math.max(1,Math.min(18,Math.round(Math.log2(360/d.region.latitudeDelta))));
    map.setView([d.region.latitude,d.region.longitude],z,{animate:true,duration:0.5});
  } else if(d.type==='fitToCoordinates'){
    if(d.coords&&d.coords.length>0){
      var bounds=d.coords.map(function(c){return[c.latitude,c.longitude];});
      var e=d.edgePadding;
      // Márgenes por lado: así lo que tapa el mapa (buscador, tarjetas) no cubre puntos
      var opts=e?{paddingTopLeft:[e.left||0,e.top||0],paddingBottomRight:[e.right||0,e.bottom||0]}:{padding:d.padding||[80,50]};
      opts.animate=d.animate!==false;
      map.fitBounds(bounds,opts);
    }
  } else if(d.type==='setMarkers'){
    Object.values(markersMap).forEach(function(m){m.remove();});
    markersMap={};
    (d.markers||[]).forEach(function(m){
      if(m.lat==null||m.lng==null)return;
      var icon=m.destination?destinationIcon(m.color,m.icon):m.label!=null?numberedIcon(m.label):pinIcon(m.color,m.icon);
      var mk=L.marker([m.lat,m.lng],{icon:icon,zIndexOffset:m.destination?500:0}).addTo(map);
      if(m.title)mk.bindPopup('<b>'+m.title+'</b>'+(m.description?'<br/>'+m.description:''));
      mk.on('click',function(){postRN({type:'markerPress',id:m.id});});
      markersMap[m.id]=mk;
    });
  } else if(d.type==='setPolyline'){
    if(polylineLayer){polylineLayer.remove();polylineLayer=null;}
    if(d.coords&&d.coords.length>1){
      polylineLayer=L.polyline(d.coords.map(function(c){return[c.latitude,c.longitude];}),{color:'${PRIMARY}',weight:4}).addTo(map);
    }
  } else if(d.type==='setUserLocation'){
    if(userLayer){userLayer.remove();}
    // Por encima de los lugares y sin capturar toques (no tapa un lugar cercano)
    userLayer=L.marker([d.lat,d.lng],{icon:meIcon(d.label),zIndexOffset:1000,interactive:false,keyboard:false}).addTo(map);
  } else if(d.type==='setDark'){
    document.body.classList.toggle('dark',!!d.dark);
  } else if(d.type==='clearUserLocation'){
    if(userLayer){userLayer.remove();userLayer=null;}
  } else if(d.type==='invalidateSize'){
    map.invalidateSize({animate:false});
  }
}

map.on('click',function(){postRN({type:'mapPress'});});

function updateFar(){map.getContainer().classList.toggle('far',map.getZoom()<15);}
map.on('zoomend',updateFar);
updateFar();

// Sólo interesan los movimientos hechos por el usuario (arrastre o pellizco),
// no los de animateToRegion/fitToCoordinates: se marca el toque y se avisa al
// terminar el movimiento que le siga
var userTouching=false,userMoved=false;
var container=map.getContainer();
container.addEventListener('touchstart',function(){userTouching=true;userMoved=false;},{passive:true});
container.addEventListener('touchend',function(){userTouching=false;},{passive:true});
map.on('movestart',function(){if(userTouching)userMoved=true;});
map.on('moveend',function(){
  if(!userMoved)return;
  userMoved=false;
  var c=map.getCenter();
  postRN({type:'userMove',lat:c.lat,lng:c.lng,radius:Math.round(map.distance(c,map.getBounds().getNorthEast()))});
});

document.addEventListener('message',handleMessage);
window.addEventListener('message',handleMessage);
map.whenReady(function(){postRN({type:'ready'});});
</script>
</body>
</html>`;
}

const LeafletMap = forwardRef(function LeafletMap(
  {
    style, initialRegion, markers = [], routeMarkers = [], polylineCoords = [],
    userLocation, isDark, onMarkerPress, onMapPress, onUserMove, interactive = true,
    destinationMode = false,
  },
  ref,
) {
  const { t } = useTranslation();
  const userLabel = t('you');
  const userLabelRef = useRef(userLabel);
  userLabelRef.current = userLabel;
  const destinationModeRef = useRef(destinationMode);
  destinationModeRef.current = destinationMode;
  const webRef = useRef(null);
  const isReady = useRef(false);
  const queue = useRef([]);

  // Always-current prop refs for use inside stable callbacks
  const markersRef = useRef(markers);
  const routeMarkersRef = useRef(routeMarkers);
  const polylineCoordsRef = useRef(polylineCoords);
  const userLocationPropRef = useRef(userLocation);
  const syncTimerRef = useRef(null);
  const onMarkerPressRef = useRef(onMarkerPress);
  const onMapPressRef = useRef(onMapPress);
  const onUserMoveRef = useRef(onUserMove);
  const isDarkRef = useRef(isDark);

  markersRef.current = markers;
  routeMarkersRef.current = routeMarkers;
  polylineCoordsRef.current = polylineCoords;
  userLocationPropRef.current = userLocation;
  onMarkerPressRef.current = onMarkerPress;
  onMapPressRef.current = onMapPress;
  onUserMoveRef.current = onUserMove;
  isDarkRef.current = isDark;

  const send = useCallback((msg) => {
    const js = `handleMessage({data:${JSON.stringify(JSON.stringify(msg))}});true;`;
    if (isReady.current) {
      webRef.current?.injectJavaScript(js);
    } else {
      queue.current.push(js);
    }
  }, []);

  // Re-send all current state to WebView (used to recover from lost messages)
  const syncAll = useCallback(() => {
    send({ type: 'setDark', dark: !!isDarkRef.current });
    send({
      type: 'setMarkers',
      markers: buildMarkers(markersRef.current, routeMarkersRef.current, !onMarkerPressRef.current, destinationModeRef.current),
    });
    send({ type: 'setPolyline', coords: polylineCoordsRef.current });
    if (userLocationPropRef.current) {
      send({
        type: 'setUserLocation',
        lat: userLocationPropRef.current.latitude,
        lng: userLocationPropRef.current.longitude,
        label: userLabelRef.current,
      });
    }
  }, [send]);

  useImperativeHandle(ref, () => ({
    animateToRegion: (region) => send({ type: 'animateToRegion', region }),
    fitToCoordinates: (coords, options) =>
      send({
        type: 'fitToCoordinates', coords,
        padding: options?.padding, edgePadding: options?.edgePadding,
        animate: options?.animate ?? options?.animated,
      }),
    invalidateSize: () => {
      send({ type: 'invalidateSize' });
      // After focus, re-sync all state with a short delay so that any
      // route-related useEffects in the parent have had time to run
      if (syncTimerRef.current) clearTimeout(syncTimerRef.current);
      syncTimerRef.current = setTimeout(() => {
        syncTimerRef.current = null;
        syncAll();
      }, 400);
    },
  }), [send, syncAll]);

  // Cleanup pending sync timer on unmount
  useEffect(() => () => { if (syncTimerRef.current) clearTimeout(syncTimerRef.current); }, []);

  const hasMarkerHandler = !!onMarkerPress;
  useEffect(() => {
    send({ type: 'setMarkers', markers: buildMarkers(markers, routeMarkers, !hasMarkerHandler, destinationMode) });
  }, [markers, routeMarkers, hasMarkerHandler, destinationMode, send]);

  useEffect(() => {
    send({ type: 'setPolyline', coords: polylineCoords });
  }, [polylineCoords, send]);

  useEffect(() => {
    if (userLocation) {
      send({ type: 'setUserLocation', lat: userLocation.latitude, lng: userLocation.longitude, label: userLabel });
    } else {
      send({ type: 'clearUserLocation' });
    }
  }, [userLocation, userLabel, send]);

  // El tema puede cambiar con la app abierta (ajuste del sistema o de Opciones)
  useEffect(() => {
    send({ type: 'setDark', dark: !!isDark });
  }, [isDark, send]);

  const handleWebMessage = useCallback((e) => {
    try {
      const data = JSON.parse(e.nativeEvent.data);
      if (data.type === 'ready') {
        isReady.current = true;
        queue.current.forEach((js) => webRef.current?.injectJavaScript(js));
        queue.current = [];
      } else if (data.type === 'markerPress') {
        onMarkerPressRef.current?.(data.id);
      } else if (data.type === 'mapPress') {
        onMapPressRef.current?.();
      } else if (data.type === 'userMove') {
        onUserMoveRef.current?.({ latitude: data.lat, longitude: data.lng, radius: data.radius });
      }
    } catch {}
  }, []);

  const html = useMemo(
    () => buildHtml(isDark, initialRegion.latitude, initialRegion.longitude, regionToZoom(initialRegion), interactive),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  return (
    <WebView
      ref={webRef}
      style={[StyleSheet.absoluteFill, { backgroundColor: isDark ? MAP_BG_DARK : MAP_BG_LIGHT }, style]}
      source={{ html }}
      originWhitelist={['*']}
      javaScriptEnabled
      domStorageEnabled
      onMessage={handleWebMessage}
      scrollEnabled={interactive}
      // Sin interacción los toques deben llegar a la tarjeta que hay debajo
      pointerEvents={interactive ? 'auto' : 'none'}
    />
  );
});

export default LeafletMap;
