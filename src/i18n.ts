// Localisation: English (default) and Spanish.
// UI strings go through t(key, vars); faction/unit/building names are patched in place
// on FACTIONS / DIFFICULTY so every `def.name` in the game follows the current language.
import { BuildingKind, Cost, DIFFICULTY, Difficulty, Faction, FACTIONS, ResType, UnitKind } from './config';

export type Lang = 'en' | 'es';
export const LANGS: Lang[] = ['en', 'es'];
export const LANG_NAMES: Record<Lang, string> = { en: 'English', es: 'Español' };

type Dict = Record<string, string>;

const EN: Dict = {
  // menu
  'menu.title': 'TURTLE ISLAND',
  'menu.subtitle': 'Clash of Worlds',
  'menu.difficulty': 'Difficulty',
  'menu.start': 'START BATTLE',
  'menu.hintTouch': 'Map: Great River Valley  •  Tap to select & command  •  Drag to pan  •  Pinch to zoom',
  'menu.hintMouse': 'Map: Great River Valley  •  Click to select & command  •  Drag to box-select  •  WASD / right-drag to pan  •  Wheel to zoom',
  // intro
  'intro.nativeFoe': 'Strangers have come from across the sea…\nThe {foe} has raised its {center}.',
  'intro.conquerorFoe': 'Beyond the river lies the land of the {foe}.\nTheir {center} stands in your way.',
  'intro.valley': 'The Great River Valley.\nOnly three fords cross the water.',
  'intro.skip': 'Skip ▸▸',
  // resources
  'res.food': 'food', 'res.wood': 'wood', 'res.gold': 'gold',
  'res.abbr.food': 'F', 'res.abbr.wood': 'W', 'res.abbr.gold': 'G',
  'res.tree': 'Tree', 'res.bush': 'Berry Bush', 'res.gold_mine': 'Gold Mine', 'res.bison': 'Guanaco',
  // HUD
  'ui.goal': '{me} — destroy the enemy {center} to win!',
  'ui.menu': 'Menu',
  'ui.cost': 'Cost: {cost}',
  'ui.nextIdle': 'Next idle gatherer (.)',
  'ui.selectArmy': 'Select whole army',
  'ui.goHome': 'Go to your town (H)',
  'ui.boxSelect': 'Box select: drag on the map to select many units',
  'ui.tapSelect': 'Tap a unit or building',
  'ui.clickSelect': 'Click a unit or building',
  'ui.needs': ' (needs {name})',
  'ui.stop': 'Stop', 'ui.stopDesc': 'Stop current action',
  'ui.deselect': 'Deselect',
  'ui.stats': 'HP {hp} · Attack {atk} · Armor {arm}',
  'ui.range': ' · Range {r}',
  'ui.cancelUnit': 'Cancel {name}',
  'ui.cancelDesc': 'Tap to cancel and get a refund',
  'ui.hp': 'HP {hp}/{max}',
  'ui.gathering': 'Gathering {what}',
  'ui.farmFood': 'food (farm)',
  'ui.returning': 'Carrying resources home',
  'ui.building': 'Building {name}',
  'ui.fighting': 'Fighting', 'ui.moving': 'Moving', 'ui.idle': 'Idle',
  'ui.atkArm': 'Attack {atk} · Armor {arm}',
  'ui.atkRange': 'Attack {atk} · Range {r}',
  'ui.construction': 'Under construction {p}%',
  'ui.waitHousing': 'Waiting for housing…',
  'ui.training': 'Training {name}',
  'ui.rallyTouch': 'Tap the map to set a rally point',
  'ui.rallyMouse': 'Right-click the map to set a rally point',
  'ui.houses': 'Houses {n} people',
  'ui.farmed': 'Being farmed', 'ui.needsGatherer': 'Needs a gatherer',
  'ui.dropoff': 'Resource drop-off',
  'ui.units': '{n} units · HP {hp}/{max}',
  'ui.helpTouchA': 'Drag to pan · pinch to zoom',
  'ui.helpMouseA': 'Drag: select · Right-drag/WASD: pan · Wheel: zoom',
  'ui.helpTouchB': 'Tap units, then tap the map to command them',
  'ui.helpMouseB': 'Left/right-click the map to command selected units',
  'ui.placeArmed': 'Tap the {name} again (or ✔) to build',
  'ui.placeTouch': 'Tap the map to place the {name}',
  'ui.placeMouse': 'Click to place the {name} · Shift: place several · Esc: cancel',
  'ui.buildHere': 'Build here', 'ui.cancel': 'Cancel',
  // overlays
  'quality.low': 'Quality: Low', 'quality.high': 'Quality: High',
  'pause.title': 'Paused',
  'pause.helpTouch': 'Tap: select / command   •   Drag: pan   •   Pinch: zoom\nDouble-tap a unit: select all of that type\n⬚ button: box-select mode   •   Minimap: jump',
  'pause.helpMouse': 'Left-click: select / command   •   Left-drag: box select\nRight-click: command / rally   •   Right-drag or WASD: pan\nWheel: zoom   •   Double-click: select type   •   H: home   •   .: idle gatherer',
  'pause.resume': 'Resume', 'pause.soundOn': 'Sound: On', 'pause.soundOff': 'Sound: Off',
  'gfx.high': 'Graphics: High', 'gfx.low': 'Graphics: Low',
  'pause.restart': 'Restart', 'pause.menu': 'Main Menu', 'pause.lang': 'Español',
  'end.stats': 'Time {time}   •   Units trained {trained}\nEnemies defeated {killed}   •   Losses {lost}   •   Resources gathered {gathered}',
  'end.winNative': 'Victory! The homeland is safe.', 'end.winConq': 'Victory! The colony stands.',
  'end.loseNative': 'Defeat. Your Great Lodge has fallen.', 'end.loseConq': 'Defeat. Your Fort has fallen.',
  'end.again': 'Play Again',
  // game messages
  'msg.notFinished': 'Building not finished',
  'msg.queueFull': 'Queue is full',
  'msg.notEnough': 'Not enough {res}',
  'msg.bldAttacked': 'Your {name} is under attack!',
  'msg.attacked': 'You are under attack!',
  'msg.completed': '{name} completed',
  'msg.popLimit': 'Population limit reached',
  'msg.buildHouses': 'Build more {name}s to raise population',
  'msg.requires': 'Requires {name}',
  'msg.cannotBuild': 'Cannot build there',
  'msg.noIdle': 'No idle gatherers',
  'msg.noArmy': 'You have no soldiers',
  'msg.enemyMarch': 'Enemy forces are marching on your lands!',
};

const ES: Dict = {
  'menu.title': 'ISLA TORTUGA',
  'menu.subtitle': 'Choque de Mundos',
  'menu.difficulty': 'Dificultad',
  'menu.start': 'INICIAR BATALLA',
  'menu.hintTouch': 'Mapa: Valle del Gran Río  •  Toca para seleccionar y dar órdenes  •  Arrastra para mover  •  Pellizca para hacer zoom',
  'menu.hintMouse': 'Mapa: Valle del Gran Río  •  Clic para seleccionar y dar órdenes  •  Arrastra para seleccionar en grupo  •  WASD / arrastrar con clic derecho para mover  •  Rueda para zoom',
  'intro.nativeFoe': 'Unos extraños han llegado desde el otro lado del mar…\nLa {foe} ha levantado su {center}.',
  'intro.conquerorFoe': 'Más allá del río se extiende la tierra de la {foe}.\nSu {center} se interpone en tu camino.',
  'intro.valley': 'El Valle del Gran Río.\nSolo tres vados cruzan el agua.',
  'intro.skip': 'Saltar ▸▸',
  'res.food': 'comida', 'res.wood': 'madera', 'res.gold': 'oro',
  'res.abbr.food': 'C', 'res.abbr.wood': 'M', 'res.abbr.gold': 'O',
  'res.tree': 'Árbol', 'res.bush': 'Arbusto de bayas', 'res.gold_mine': 'Mina de oro', 'res.bison': 'Guanaco',
  'ui.goal': '{me}: ¡destruye la base enemiga ({center}) para ganar!',
  'ui.menu': 'Menú',
  'ui.cost': 'Coste: {cost}',
  'ui.nextIdle': 'Siguiente recolector inactivo (.)',
  'ui.selectArmy': 'Seleccionar todo el ejército',
  'ui.goHome': 'Ir a tu poblado (H)',
  'ui.boxSelect': 'Selección en grupo: arrastra sobre el mapa para seleccionar varias unidades',
  'ui.tapSelect': 'Toca una unidad o edificio',
  'ui.clickSelect': 'Haz clic en una unidad o edificio',
  'ui.needs': ' (requiere {name})',
  'ui.stop': 'Detener', 'ui.stopDesc': 'Detener la acción actual',
  'ui.deselect': 'Deseleccionar',
  'ui.stats': 'Vida {hp} · Ataque {atk} · Armadura {arm}',
  'ui.range': ' · Alcance {r}',
  'ui.cancelUnit': 'Cancelar {name}',
  'ui.cancelDesc': 'Toca para cancelar y recuperar los recursos',
  'ui.hp': 'Vida {hp}/{max}',
  'ui.gathering': 'Recolectando {what}',
  'ui.farmFood': 'comida (cultivo)',
  'ui.returning': 'Llevando recursos a casa',
  'ui.building': 'Construyendo: {name}',
  'ui.fighting': 'Luchando', 'ui.moving': 'Moviéndose', 'ui.idle': 'Inactivo',
  'ui.atkArm': 'Ataque {atk} · Armadura {arm}',
  'ui.atkRange': 'Ataque {atk} · Alcance {r}',
  'ui.construction': 'En construcción {p}%',
  'ui.waitHousing': 'Esperando vivienda…',
  'ui.training': 'Entrenando: {name}',
  'ui.rallyTouch': 'Toca el mapa para fijar un punto de reunión',
  'ui.rallyMouse': 'Clic derecho en el mapa para fijar un punto de reunión',
  'ui.houses': 'Aloja a {n} personas',
  'ui.farmed': 'En cultivo', 'ui.needsGatherer': 'Necesita un recolector',
  'ui.dropoff': 'Punto de entrega de recursos',
  'ui.units': '{n} unidades · Vida {hp}/{max}',
  'ui.helpTouchA': 'Arrastra para mover · pellizca para zoom',
  'ui.helpMouseA': 'Arrastrar: seleccionar · Clic derecho/WASD: mover · Rueda: zoom',
  'ui.helpTouchB': 'Toca unidades y luego el mapa para darles órdenes',
  'ui.helpMouseB': 'Clic izquierdo/derecho en el mapa para dar órdenes',
  'ui.placeArmed': 'Toca otra vez (o ✔) para construir: {name}',
  'ui.placeTouch': 'Toca el mapa para colocar: {name}',
  'ui.placeMouse': 'Clic para colocar: {name} · Mayús: colocar varios · Esc: cancelar',
  'ui.buildHere': 'Construir aquí', 'ui.cancel': 'Cancelar',
  'quality.low': 'Calidad: Baja', 'quality.high': 'Calidad: Alta',
  'pause.title': 'Pausa',
  'pause.helpTouch': 'Toca: seleccionar / ordenar   •   Arrastra: mover   •   Pellizca: zoom\nDoble toque en una unidad: seleccionar todas las de ese tipo\nBotón ⬚: modo selección en grupo   •   Minimapa: saltar',
  'pause.helpMouse': 'Clic izquierdo: seleccionar / ordenar   •   Arrastrar: selección en grupo\nClic derecho: ordenar / reunión   •   Arrastrar con clic derecho o WASD: mover\nRueda: zoom   •   Doble clic: seleccionar tipo   •   H: inicio   •   .: recolector inactivo',
  'pause.resume': 'Continuar', 'pause.soundOn': 'Sonido: Sí', 'pause.soundOff': 'Sonido: No',
  'gfx.high': 'Gráficos: Altos', 'gfx.low': 'Gráficos: Bajos',
  'pause.restart': 'Reiniciar', 'pause.menu': 'Menú principal', 'pause.lang': 'English',
  'end.stats': 'Tiempo {time}   •   Unidades entrenadas {trained}\nEnemigos derrotados {killed}   •   Bajas {lost}   •   Recursos recolectados {gathered}',
  'end.winNative': '¡Victoria! La tierra natal está a salvo.', 'end.winConq': '¡Victoria! La colonia resiste.',
  'end.loseNative': 'Derrota. Tu Gran Casa Comunal ha caído.', 'end.loseConq': 'Derrota. Tu Fuerte ha caído.',
  'end.again': 'Jugar de nuevo',
  'msg.notFinished': 'El edificio no está terminado',
  'msg.queueFull': 'La cola está llena',
  'msg.notEnough': 'No hay suficiente {res}',
  'msg.bldAttacked': '¡Están atacando: {name}!',
  'msg.attacked': '¡Te están atacando!',
  'msg.completed': 'Construcción terminada: {name}',
  'msg.popLimit': 'Límite de población alcanzado',
  'msg.buildHouses': 'Construye más viviendas ({name}) para aumentar la población',
  'msg.requires': 'Requiere: {name}',
  'msg.cannotBuild': 'No se puede construir ahí',
  'msg.noIdle': 'No hay recolectores inactivos',
  'msg.noArmy': 'No tienes soldados',
  'msg.enemyMarch': '¡Las fuerzas enemigas marchan sobre tus tierras!',
};

const DICTS: Record<Lang, Dict> = { en: EN, es: ES };

// ---- faction / unit / building text (Spanish; English comes from config.ts)
type NameDesc = { name: string; desc: string };
interface FactionText {
  name: string; tagline: string; bonus: string;
  units: Record<UnitKind, NameDesc>;
  buildings: Record<BuildingKind, NameDesc>;
}

const FACTIONS_ES: Record<Faction, FactionText> = {
  native: {
    name: 'Alianza de las Primeras Naciones',
    tagline: 'Defiende la tierra de tus ancestros.',
    bonus: 'Unidades rápidas, edificios baratos, hábiles cazadores y recolectores.',
    units: {
      villager: { name: 'Recolector', desc: 'Recolecta comida, madera y oro. Construye edificios.' },
      melee: { name: 'Guerrero', desc: 'Luchador veloz con tomahawk. Fuerte contra unidades a distancia, aceptable contra caballos.' },
      ranged: { name: 'Arquero', desc: 'Arquero de largo alcance. Fuerte contra infantería y caballería.' },
      cavalry: { name: 'Jinete', desc: 'Veloz asaltante a caballo. Fuerte contra unidades a distancia y recolectores.' },
    },
    buildings: {
      center: { name: 'Gran Casa Comunal', desc: 'Corazón de tu nación. Entrena recolectores y almacena todos los recursos. Si cae, pierdes.' },
      house: { name: 'Ruka', desc: 'Refugio para 5 personas más.' },
      camp: { name: 'Depósito', desc: 'Punto de entrega de comida, madera y oro.' },
      farm: { name: 'Campo de las Tres Hermanas', desc: 'Maíz, frijoles y calabaza: comida inagotable. Lo trabaja un recolector.' },
      barracks: { name: 'Casa de Guerra', desc: 'Entrena guerreros y arqueros.' },
      stable: { name: 'Corral de Caballos', desc: 'Entrena jinetes. Requiere una Casa de Guerra.' },
      tower: { name: 'Atalaya', desc: 'Puesto de vigilancia que dispara flechas a los enemigos.' },
    },
  },
  conqueror: {
    name: 'Expedición Colonial',
    tagline: 'Conquistadores extranjeros en busca de oro y tierras.',
    bonus: 'Tropas con armadura, armas de fuego, sólidos edificios de piedra, mineros eficientes.',
    units: {
      villager: { name: 'Colono', desc: 'Recolecta comida, madera y oro. Construye edificios.' },
      melee: { name: 'Piquero', desc: 'Infantería con armadura. Letal contra la caballería.' },
      ranged: { name: 'Mosquetero', desc: 'Lento al recargar, pero cada disparo golpea fuerte.' },
      cavalry: { name: 'Lancero', desc: 'Caballería pesada con armadura. Fuerte contra unidades a distancia.' },
    },
    buildings: {
      center: { name: 'Fuerte', desc: 'Bastión colonial. Entrena colonos y almacena todos los recursos. Si cae, pierdes.' },
      house: { name: 'Cabaña', desc: 'Vivienda para 5 personas más.' },
      camp: { name: 'Almacén', desc: 'Punto de entrega de comida, madera y oro.' },
      farm: { name: 'Campo de Trigo', desc: 'Comida inagotable. La trabaja un colono.' },
      barracks: { name: 'Cuartel', desc: 'Entrena piqueros y mosqueteros.' },
      stable: { name: 'Establo', desc: 'Entrena lanceros. Requiere un Cuartel.' },
      tower: { name: 'Torre de Vigilancia', desc: 'Torre de piedra con tiradores.' },
    },
  },
};

const DIFF_ES: Record<Difficulty, string> = { easy: 'Fácil', normal: 'Normal', hard: 'Difícil' };

/** Snapshot of the English text in config.ts, taken before anything is patched. */
function snapshot(): { factions: Record<Faction, FactionText>; diff: Record<Difficulty, string> } {
  const factions = {} as Record<Faction, FactionText>;
  for (const f of Object.keys(FACTIONS) as Faction[]) {
    const d = FACTIONS[f];
    const pick = <K extends string>(o: Record<K, NameDesc>) =>
      Object.fromEntries(Object.entries<NameDesc>(o).map(([k, v]) => [k, { name: v.name, desc: v.desc }])) as Record<K, NameDesc>;
    factions[f] = { name: d.name, tagline: d.tagline, bonus: d.bonus, units: pick(d.units), buildings: pick(d.buildings) };
  }
  const diff = {} as Record<Difficulty, string>;
  for (const k of Object.keys(DIFFICULTY) as Difficulty[]) diff[k] = DIFFICULTY[k].label;
  return { factions, diff };
}
const ORIGINAL = snapshot();

function applyDataText(l: Lang) {
  const facs = l === 'es' ? FACTIONS_ES : ORIGINAL.factions;
  for (const f of Object.keys(FACTIONS) as Faction[]) {
    const d = FACTIONS[f], s = facs[f];
    d.name = s.name; d.tagline = s.tagline; d.bonus = s.bonus;
    for (const k of Object.keys(d.units) as UnitKind[]) Object.assign(d.units[k], s.units[k]);
    for (const k of Object.keys(d.buildings) as BuildingKind[]) Object.assign(d.buildings[k], s.buildings[k]);
  }
  for (const k of Object.keys(DIFFICULTY) as Difficulty[]) DIFFICULTY[k].label = l === 'es' ? DIFF_ES[k] : ORIGINAL.diff[k];
}

// ---- current language
function detect(): Lang {
  const saved = localStorage.getItem('ti_lang');
  if (saved === 'en' || saved === 'es') return saved;
  return (navigator.language || 'en').toLowerCase().startsWith('es') ? 'es' : 'en';
}

let current: Lang = 'en';

export function getLang(): Lang { return current; }

export function setLang(l: Lang, persist = true) {
  current = l;
  if (persist) localStorage.setItem('ti_lang', l);
  document.documentElement.lang = l;
  applyDataText(l);
}

/** Translate a key, filling {placeholders} from vars. Falls back to English, then the key. */
export function t(key: string, vars?: Record<string, string | number>): string {
  let s = DICTS[current][key] ?? EN[key] ?? key;
  if (vars) s = s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m));
  return s;
}

export const resName = (r: ResType) => t(`res.${r}`);

/** Compact cost label for buttons, e.g. "50F 25W" / "50C 25M". */
export function costShort(c: Cost): string {
  return (['food', 'wood', 'gold'] as ResType[]).filter((k) => c[k]).map((k) => `${c[k]}${t(`res.abbr.${k}`)}`).join(' ');
}

/** Long cost label for tooltips, e.g. "50 food 25 wood". */
export function costLong(c: Cost): string {
  return (['food', 'wood', 'gold'] as ResType[]).filter((k) => c[k]).map((k) => `${c[k]} ${resName(k)}`).join(' ');
}

setLang(detect(), false);
