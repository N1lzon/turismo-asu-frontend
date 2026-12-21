import { forwardRef, useImperativeHandle, useRef, useEffect, useCallback, useMemo } from 'react';
import { StyleSheet } from 'react-native';
import { WebView } from 'react-native-webview';
import { LEAFLET_JS, LEAFLET_CSS } from '../assets/leafletBundle';
import { getCategory } from '../category';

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
function buildMarkers(markers, routeMarkers, withPlacePopups) {
  return [
    ...markers
      .filter((m) => m.lat != null && m.lng != null)
      .map((m) => ({
        id: String(m.id), lat: m.lat, lng: m.lng,
        color: m.category ? getCategory(m.category).color : '#E8611A',
        ...(withPlacePopups ? { title: m.name, description: m.address } : {}),
      })),
    ...routeMarkers
      .filter((m) => m.lat != null && m.lng != null)
      .map((m, i) => ({ id: `r${m.id ?? i}_${i}`, lat: m.lat, lng: m.lng, title: `${i + 1}. ${m.name}`, label: i + 1 })),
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

function pinIcon(color){
  return L.divIcon({
    html:'<div style="width:18px;height:18px;border-radius:50%;background:'+(color||'#E8611A')+';border:2.5px solid #fff;box-shadow:0 2px 5px rgba(0,0,0,.35)"></div>',
    className:'',iconSize:[18,18],iconAnchor:[9,9],popupAnchor:[0,-12]
  });
}

function numberedIcon(n){
  return L.divIcon({
    html:'<div style="width:32px;height:32px;border-radius:50%;background:#E8611A;border:2px solid #fff;display:flex;align-items:center;justify-content:center;color:#fff;font-size:13px;font-weight:700;box-shadow:0 2px 4px rgba(0,0,0,.3)">'+n+'</div>',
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
      map.fitBounds(bounds,{padding:d.padding||[80,50],animate:d.animate!==false});
    }
  } else if(d.type==='setMarkers'){
    Object.values(markersMap).forEach(function(m){m.remove();});
    markersMap={};
    (d.markers||[]).forEach(function(m){
      if(m.lat==null||m.lng==null)return;
      var icon=m.label!=null?numberedIcon(m.label):pinIcon(m.color);
      var mk=L.marker([m.lat,m.lng],{icon:icon}).addTo(map);
      if(m.title)mk.bindPopup('<b>'+m.title+'</b>'+(m.description?'<br/>'+m.description:''));
      mk.on('click',function(){postRN({type:'markerPress',id:m.id});});
      markersMap[m.id]=mk;
    });
  } else if(d.type==='setPolyline'){
    if(polylineLayer){polylineLayer.remove();polylineLayer=null;}
    if(d.coords&&d.coords.length>1){
      polylineLayer=L.polyline(d.coords.map(function(c){return[c.latitude,c.longitude];}),{color:'#E8611A',weight:4}).addTo(map);
    }
  } else if(d.type==='setUserLocation'){
    if(userLayer){userLayer.remove();}
    userLayer=L.circleMarker([d.lat,d.lng],{radius:8,fillColor:'#4285F4',fillOpacity:1,color:'#fff',weight:2.5}).addTo(map);
  } else if(d.type==='setDark'){
    document.body.classList.toggle('dark',!!d.dark);
  } else if(d.type==='clearUserLocation'){
    if(userLayer){userLayer.remove();userLayer=null;}
  } else if(d.type==='invalidateSize'){
    map.invalidateSize({animate:false});
  }
}

map.on('click',function(){postRN({type:'mapPress'});});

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
  },
  ref,
) {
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
      markers: buildMarkers(markersRef.current, routeMarkersRef.current, !onMarkerPressRef.current),
    });
    send({ type: 'setPolyline', coords: polylineCoordsRef.current });
    if (userLocationPropRef.current) {
      send({ type: 'setUserLocation', lat: userLocationPropRef.current.latitude, lng: userLocationPropRef.current.longitude });
    }
  }, [send]);

  useImperativeHandle(ref, () => ({
    animateToRegion: (region) => send({ type: 'animateToRegion', region }),
    fitToCoordinates: (coords, options) =>
      send({ type: 'fitToCoordinates', coords, padding: options?.padding, animate: options?.animate }),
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
    send({ type: 'setMarkers', markers: buildMarkers(markers, routeMarkers, !hasMarkerHandler) });
  }, [markers, routeMarkers, hasMarkerHandler, send]);

  useEffect(() => {
    send({ type: 'setPolyline', coords: polylineCoords });
  }, [polylineCoords, send]);

  useEffect(() => {
    if (userLocation) {
      send({ type: 'setUserLocation', lat: userLocation.latitude, lng: userLocation.longitude });
    } else {
      send({ type: 'clearUserLocation' });
    }
  }, [userLocation, send]);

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
