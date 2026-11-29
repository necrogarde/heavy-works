// The palette: the pieces the player can build with, and the toolbar that lets them pick one.
// Each piece knows its size, its material, how it behaves and what it is for; the toolbar shows
// them as a strip of buttons with an icon and a name.
//
// A piece is described once here and turned into a body by the build mode, so the palette and the
// simulation never disagree about what a "beam" is.

import { MATERIALS } from '../render/materials.js';

export const PIECE_KINDS = {
  BLOCK: 'block',
  BEAM: 'beam',
  PLATE: 'plate',
  WHEEL: 'wheel',
  SPRING: 'spring',
  MOTOR: 'motor',
  RAIL: 'rail',
  GLASS: 'glass',
  MAGNET: 'magnet',
  WEIGHT: 'weight',
  BALL: 'ball',
};

/**
 * The pieces, in the order they appear in the toolbar.
 *   size       the box's size, in world units
 *   material   the material it is made of
 *   behaviour  what it does once the simulation runs
 */
export const PIECES = [
  {
    kind: PIECE_KINDS.BLOCK,
    name: 'Block',
    hint: 'A solid wooden block. The basic building unit.',
    width: 68,
    height: 44,
    material: 'wood',
    behaviour: 'plain',
    icon: 'block',
  },
  {
    kind: PIECE_KINDS.BEAM,
    name: 'Beam',
    hint: 'A long steel beam. Spans gaps and holds weight.',
    width: 156,
    height: 24,
    material: 'steel',
    behaviour: 'plain',
    icon: 'beam',
  },
  {
    kind: PIECE_KINDS.PLATE,
    name: 'Plate',
    hint: 'A thin wide plate. Good for floors and roofs.',
    width: 112,
    height: 14,
    material: 'steel',
    behaviour: 'plain',
    icon: 'plate',
  },
  {
    kind: PIECE_KINDS.WHEEL,
    name: 'Wheel',
    hint: 'A rubber wheel. Rolls on the ground and rolls things over.',
    width: 48,
    height: 48,
    material: 'rubber',
    behaviour: 'wheel',
    icon: 'wheel',
  },
  {
    kind: PIECE_KINDS.BALL,
    name: 'Ball',
    hint: 'A heavy steel ball. Rolls, and pushes hard.',
    width: 36,
    height: 36,
    material: 'steel',
    behaviour: 'wheel',
    icon: 'ball',
  },
  {
    kind: PIECE_KINDS.SPRING,
    name: 'Spring',
    hint: 'A spring launcher. Pull it back to fire what it holds.',
    width: 68,
    height: 26,
    material: 'copper',
    behaviour: 'spring',
    icon: 'spring',
  },
  {
    kind: PIECE_KINDS.MOTOR,
    name: 'Motor',
    hint: 'A motor. Turns whatever it is bolted to, always the same way.',
    width: 42,
    height: 42,
    material: 'copper',
    behaviour: 'motor',
    icon: 'motor',
  },
  {
    kind: PIECE_KINDS.RAIL,
    name: 'Rail',
    hint: 'A rail. A smooth track that holds a rolling body.',
    width: 144,
    height: 16,
    material: 'copper',
    behaviour: 'rail',
    icon: 'rail',
  },
  {
    kind: PIECE_KINDS.GLASS,
    name: 'Glass',
    hint: 'Glass panel. Light and springy, but it shatters.',
    width: 72,
    height: 72,
    material: 'glass',
    behaviour: 'plain',
    icon: 'glass',
  },
  {
    kind: PIECE_KINDS.MAGNET,
    name: 'Magnet',
    hint: 'A magnet. Pulls metal pieces towards it.',
    width: 40,
    height: 40,
    material: 'neon',
    behaviour: 'magnet',
    icon: 'magnet',
  },
  {
    kind: PIECE_KINDS.WEIGHT,
    name: 'Weight',
    hint: 'A lead weight. Heavy: use it to press things down.',
    width: 46,
    height: 46,
    material: 'copper',
    behaviour: 'plain',
    icon: 'weight',
    heavy: true,
  },
];

/** The piece of a kind. */
export function pieceOf(kind) {
  return PIECES.find((piece) => piece.kind === kind) ?? PIECES[0];
}

/**
 * The toolbar: the strip of pieces the player picks from. It keeps the selected kind, and the
 * index of the key that selects each one (the number keys, for a fast builder).
 */
export function createPalette() {
  const state = {
    selected: PIECE_KINDS.BLOCK,
    hovered: -1,
    open: true,
  };

  function select(kind) {
    if (!pieceOf(kind)) return;
    state.selected = kind;
  }

  function selectIndex(index) {
    if (index >= 0 && index < PIECES.length) select(PIECES[index].kind);
  }

  /** The piece kind a number key (1 to 9) picks, or null. */
  function keyToKind(key) {
    const index = Number.parseInt(key, 10) - 1;
    if (index < 0 || index >= PIECES.length) return null;
    return PIECES[index].kind;
  }

  return {
    state,
    select,
    selectIndex,
    keyToKind,
    pieces: PIECES,
    materials: MATERIALS,
  };
}
