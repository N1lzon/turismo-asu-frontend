// Enlace entre el editor de rutas y Explorar cuando éste se abre para elegir
// paradas: el editor registra qué hacer al tocar un lugar y Explorar lo llama.
// Así cada lugar se agrega al instante (y se ve en el editor al volver, salga
// como salga de Explorar) sin pasar funciones por los parámetros de navegación.

let picker = null;

// `toggle(place)` agrega o quita el lugar y devuelve si quedó en la ruta;
// `has(id)` dice si ya está. Devuelve la función para desregistrarlo.
export function registerRoutePicker(handlers) {
  picker = handlers;
  return () => {
    if (picker === handlers) picker = null;
  };
}

export function toggleRoutePlace(place) {
  return picker ? picker.toggle(place) : false;
}

export function isInRoute(id) {
  return picker ? picker.has(id) : false;
}

export function routePlaceCount() {
  return picker ? picker.count() : 0;
}
