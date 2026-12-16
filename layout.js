// Medidas para que la app se vea bien en tablets: en pantallas anchas el
// contenido no se estira de borde a borde sino que queda centrado con un ancho
// máximo cómodo de leer.

// Ancho máximo del contenido de las pantallas (detalle, búsqueda, opciones...)
export const CONTENT_MAX_WIDTH = 720;
// Ancho máximo de los diálogos
export const MODAL_MAX_WIDTH = 440;
// Ancho máximo de las tarjetas y paneles que flotan sobre el mapa
export const FLOATING_MAX_WIDTH = 560;

// Contenido centrado con ancho máximo (para estilos de contenedor)
export const centeredContent = {
  width: '100%',
  maxWidth: CONTENT_MAX_WIDTH,
  alignSelf: 'center',
};
