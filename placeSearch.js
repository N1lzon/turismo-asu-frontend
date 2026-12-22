// Búsqueda de lugares en el teléfono, sobre la lista completa que ya descarga
// Explorar (~1200 lugares, unos 60 KB). Se hace acá y no en el backend para
// perdonar lo que un usuario poco habituado escribe de verdad:
//  - sin tildes ni mayúsculas: "cafe" encuentra "Café"
//  - en plural: "hoteles", "museos"
//  - con errores chicos de tipeo: "pizeria", "restorante"
//  - con frases: "hoteles baratos", "donde comer"
// y además reconoce palabras de categoría ("hotel", "comida", "museo") para
// activar el filtro correspondiente.

// Minúsculas, sin tildes ni signos: "Café Martínez!" -> "cafe martinez"
export function normalize(text) {
  return (text ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9ñ\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// Singular aproximado para comparar: "museos" -> "museo", "hoteles" -> "hotel",
// "pizzas" -> "pizza". No es una gramática completa, pero alcanza para nombres
function stem(word) {
  if (word.length > 4 && word.endsWith('es')) return word.slice(0, -2);
  if (word.length > 3 && word.endsWith('s')) return word.slice(0, -1);
  return word;
}

// Palabras que no aportan a la búsqueda ("donde comer barato" -> "comer")
const STOPWORDS = new Set([
  'a', 'al', 'de', 'del', 'el', 'la', 'las', 'lo', 'los', 'un', 'una', 'unos', 'unas',
  'y', 'o', 'en', 'con', 'para', 'por', 'que', 'mi', 'me', 'se',
  'donde', 'quiero', 'busco', 'buscar', 'ver', 'hay', 'algun', 'alguna', 'algo',
  'cerca', 'cercano', 'cercana', 'aqui', 'aca',
  'barato', 'barata', 'economico', 'economica', 'bueno', 'buena', 'mejor', 'lindo', 'linda',
  'abierto', 'abierta',
  // inglés y portugués básicos (la app está en los tres idiomas)
  'the', 'near', 'me', 'cheap', 'best', 'perto', 'onde', 'um', 'uma', 'do', 'da', 'no', 'na',
]);

// Palabras que indican una categoría. Las "generales" sólo activan el filtro
// ("hotel" muestra todo el hospedaje, no sólo los que se llaman "Hotel"). Las
// "específicas" además filtran por nombre ("museo" muestra los museos, dentro
// de Lugares). Todas en singular y sin tildes: se comparan con stem().
const CATEGORY_WORDS = {
  gastronomia: {
    general: [
      'comida', 'comer', 'restaurante', 'restaurant', 'resto', 'restoran', 'gastronomia',
      'almuerzo', 'almorzar', 'cena', 'cenar', 'desayuno', 'desayunar', 'merienda', 'merendar',
      'food', 'eat', 'gastronomy', 'jantar', 'almoco', 'lanche',
    ],
    specific: [
      'pizza', 'pizzeria', 'sushi', 'hamburguesa', 'hamburgueseria', 'burger', 'cafe', 'cafeteria',
      'bar', 'pub', 'cerveceria', 'cerveza', 'heladeria', 'helado', 'parrilla', 'parrillada', 'asado',
      'panaderia', 'confiteria', 'pasteleria', 'torta', 'lomiteria', 'lomito', 'empanada',
      'chipa', 'chiperia', 'taco', 'mexicano', 'chino', 'china', 'japones', 'arabe', 'coreano',
      'peruano', 'italiano', 'vegetariano', 'vegano', 'pasta', 'pollo', 'mariscos', 'pescado',
      'brunch', 'boliche', 'discoteca', 'rotiseria', 'bodega', 'vino',
    ],
  },
  hoteles: {
    general: [
      'hotel', 'hospedaje', 'alojamiento', 'dormir', 'hostal', 'hostel', 'posada', 'motel',
      'pension', 'habitacion', 'apart', 'aparthotel', 'resort',
      'lodging', 'sleep', 'hospedagem', 'pousada',
    ],
    specific: [],
  },
  lugares: {
    general: [
      'lugar', 'turismo', 'turistico', 'turistica', 'atraccion', 'visitar', 'pasear', 'paseo',
      'conocer', 'recorrer', 'sightseeing', 'attraction', 'passeio',
    ],
    specific: [
      'museo', 'museu', 'museum', 'plaza', 'praça', 'parque', 'park', 'iglesia', 'church', 'igreja',
      'catedral', 'basilica', 'santuario', 'capilla', 'teatro', 'cine', 'cultural',
      'galeria', 'arte', 'monumento', 'palacio', 'panteon', 'mercado', 'feria', 'shopping',
      'costanera', 'playa', 'jardin', 'botanico', 'zoologico', 'zoo', 'biblioteca', 'estadio',
      'mirador', 'historico', 'historia', 'oratorio', 'puerto', 'estacion',
    ],
  },
};

// Índice: palabra (en singular) -> { category, specific }
const KEYWORDS = new Map();
for (const [category, { general, specific }] of Object.entries(CATEGORY_WORDS)) {
  for (const w of general) KEYWORDS.set(stem(normalize(w)), { category, specific: false });
  for (const w of specific) KEYWORDS.set(stem(normalize(w)), { category, specific: true });
}

// Distancia de edición (cuántas letras cambiar, agregar o quitar), con tope:
// apenas supera `max` deja de calcular
function editDistance(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  // Damerau (OSA): dos letras invertidas ("hotle") cuentan como un solo error
  let prev2 = null;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let rowMin = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        cur[j] = Math.min(cur[j], prev2[j - 2] + 1);
      }
      rowMin = Math.min(rowMin, cur[j]);
    }
    if (rowMin > max) return max + 1;
    prev2 = prev;
    prev = cur;
  }
  return prev[b.length];
}

// Errores tolerados según el largo de la palabra: las cortas tienen que estar
// bien escritas (si no, "bar" encontraría "bas", "mar", etc.)
const allowedTypos = (word) => (word.length >= 7 ? 2 : word.length >= 4 ? 1 : 0);

// Qué tan bien coincide una palabra buscada con un texto ya separado en
// palabras: 0 = contenida tal cual, 1 = en otra forma (plural/singular o
// comienzo de palabra), 2 = con un error de tipeo, null = no coincide.
// Las palabras cortas sólo valen al comienzo de una palabra ("bar" no tiene
// que encontrar "Ubaldo")
function matchWord(token, text, words, withTypos) {
  const t = stem(token);
  if (token.length <= 3) {
    return words.some((w) => w.startsWith(token)) ? 0 : null;
  }
  if (text.includes(token)) return 0;
  if (text.includes(t)) return 1;
  const typos = withTypos ? allowedTypos(t) : 0;
  let best = null;
  for (const w of words) {
    const ws = stem(w);
    if (ws.startsWith(t)) return 1;
    if (typos > 0 && editDistance(t, ws, typos) <= typos) best = 2;
  }
  return best;
}

// Prepara los lugares una vez (normalizar ~1200 nombres en cada tecla sería
// trabajo repetido): se cachea por lista
const prepared = new WeakMap();
function prepare(places) {
  let list = prepared.get(places);
  if (!list) {
    list = places.map((place) => {
      const name = normalize(place.name);
      const address = normalize(place.address);
      return { place, name, nameWords: name.split(' '), address, addressWords: address.split(' ') };
    });
    prepared.set(places, list);
  }
  return list;
}

// Palabra de categoría que corresponde a `token`, aunque tenga un error de
// tipeo ("restorante" -> "restaurante")
function findKeyword(token) {
  const t = stem(token);
  const exact = KEYWORDS.get(t);
  if (exact) return exact;
  // Uno de tolerancia, dos en palabras largas ("restorante"): con más se
  // confundirían palabras distintas ("hospital" no es "hostal")
  const typos = t.length >= 9 ? 2 : allowedTypos(t) > 0 ? 1 : 0;
  if (typos === 0) return null;
  let best = null;
  let bestDistance = typos + 1;
  for (const [word, keyword] of KEYWORDS) {
    const d = editDistance(t, word, typos);
    if (d < bestDistance) { best = keyword; bestDistance = d; }
  }
  return best;
}

// Interpreta lo que escribió el usuario: la categoría que nombra (si nombra
// alguna) y las palabras que hay que buscar en el nombre
export function parseQuery(query) {
  const tokens = normalize(query).split(' ')
    .filter((w) => w.length > 0 && !STOPWORDS.has(w) && !STOPWORDS.has(stem(w)));
  let category = null;
  const terms = [];
  for (const token of tokens) {
    const keyword = findKeyword(token);
    if (keyword) {
      category = category ?? keyword.category;
      if (keyword.specific) terms.push(token);
    } else {
      terms.push(token);
    }
  }
  return { category, terms };
}

// Busca `terms` en los lugares. Cada lugar tiene que contener todas las
// palabras (en el nombre o, peor puntuado, en la dirección). Devuelve
// [{ place, score }] con el score de la palabra que peor coincide: 0 exacta,
// 1 plural o prefijo, 2 con error de tipeo, 3 o más sólo en la dirección.
export function searchPlaces(places, terms) {
  if (terms.length === 0) return places.map((place) => ({ place, score: 0 }));
  const results = [];
  for (const p of prepare(places)) {
    let score = 0;
    for (const term of terms) {
      const inName = matchWord(term, p.name, p.nameWords, true);
      if (inName != null) { score = Math.max(score, inName); continue; }
      const inAddress = matchWord(term, p.address, p.addressWords, false);
      if (inAddress != null) { score = Math.max(score, 3 + inAddress); continue; }
      score = null;
      break;
    }
    if (score != null) results.push({ place: p.place, score });
  }
  return results;
}
