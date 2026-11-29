// The interface: the piece toolbar, the objective panel, the timer and the counters. It draws on
// the same canvas as the scene, on top of it, so the whole game is one surface and nothing
// flickers between two.
//
// The toolbar is a strip of slots down the left of the field; the selected slot is lit and the
// name of the piece is written under it. The objective panel sits at the top right.

import { FONT } from './scene.js';
import { PALETTE } from './materials.js';
import { PIECES } from '../game/palette.js';
import { CHALLENGES } from '../game/challenges.js';
import { challengeUnit, challengeValue, progressRatio } from '../game/challenges.js';

/** Where the toolbar sits, in field coordinates. */
export const TOOLBAR = { x: 16, y: 70, slot: 46, size: 36, gap: 3 };

/** Where the objective panel sits: below the top bar, on the right. */
export const PANEL = { x: 928, y: 70, width: 336, height: 128 };

/** The card of a challenge in the list, in field coordinates, so the pointer can pick it. */
export function challengeCardRect(index) {
  return { x: 404, y: 196 + index * 78, w: 472, h: 68 };
}

/** A font cache: the canvas font string is only rebuilt when the size changes. */
function createTextDrawer(context) {
  const fonts = new Map();
  return function text(value, x, y, size, color, align = 'left', weight = '600') {
    const key = `${size}|${weight}`;
    if (!fonts.has(key)) fonts.set(key, `${weight} ${size}px ${FONT}`);
    context.font = fonts.get(key);
    context.fillStyle = color;
    context.textAlign = align;
    context.textBaseline = 'alphabetic';
    context.fillText(value, x, y);
  };
}

/** A rounded rectangle, drawn with a path so the corners are soft. */
function roundedRect(context, x, y, width, height, radius) {
  const r = Math.min(radius, width * 0.5, height * 0.5);
  context.beginPath();
  context.moveTo(x + r, y);
  context.lineTo(x + width - r, y);
  context.quadraticCurveTo(x + width, y, x + width, y + r);
  context.lineTo(x + width, y + height - r);
  context.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
  context.lineTo(x + r, y + height);
  context.quadraticCurveTo(x, y + height, x, y + height - r);
  context.lineTo(x, y + r);
  context.quadraticCurveTo(x, y, x + r, y);
  context.closePath();
}

/**
 * The icon of a piece, drawn small: a shape that says what the piece is without a picture.
 */
function drawPieceIcon(context, piece, x, y, size, color) {
  const half = size * 0.5;
  context.save();
  context.translate(x, y);
  context.strokeStyle = color;
  context.fillStyle = color;
  context.lineWidth = 1.6;
  if (piece.icon === 'block') {
    context.fillRect(-half * 0.62, -half * 0.62, size * 0.62, size * 0.62);
  } else if (piece.icon === 'beam') {
    context.fillRect(-half, -half * 0.24, size, size * 0.48);
  } else if (piece.icon === 'plate') {
    context.fillRect(-half, -half * 0.12, size, size * 0.24);
  } else if (piece.icon === 'wheel' || piece.icon === 'ball') {
    context.beginPath();
    context.arc(0, 0, half * 0.8, 0, Math.PI * 2);
    context.stroke();
    context.beginPath();
    context.arc(0, 0, half * 0.24, 0, Math.PI * 2);
    context.fill();
  } else if (piece.icon === 'spring') {
    context.beginPath();
    for (let index = 0; index <= 16; index += 1) {
      const t = index / 16;
      const px = -half + t * size;
      const py = Math.sin(t * Math.PI * 4) * half * 0.5;
      if (index === 0) context.moveTo(px, py);
      else context.lineTo(px, py);
    }
    context.stroke();
  } else if (piece.icon === 'motor') {
    context.beginPath();
    context.arc(0, 0, half * 0.66, -Math.PI * 0.6, Math.PI * 1.3);
    context.stroke();
  } else if (piece.icon === 'rail') {
    context.beginPath();
    context.moveTo(-half, 0);
    context.lineTo(half, 0);
    context.stroke();
    context.beginPath();
    context.moveTo(-half * 0.6, half * 0.5);
    context.lineTo(half * 0.6, half * 0.5);
    context.stroke();
  } else if (piece.icon === 'glass') {
    context.strokeRect(-half * 0.7, -half * 0.7, size * 0.7, size * 0.7);
    context.beginPath();
    context.moveTo(-half * 0.7, half * 0.7);
    context.lineTo(half * 0.7, -half * 0.7);
    context.stroke();
  } else if (piece.icon === 'magnet') {
    context.beginPath();
    context.arc(0, half * 0.2, half * 0.62, Math.PI, 0);
    context.stroke();
    context.beginPath();
    context.moveTo(-half * 0.62, -half * 0.42);
    context.lineTo(-half * 0.62, half * 0.2);
    context.stroke();
    context.beginPath();
    context.moveTo(half * 0.62, -half * 0.42);
    context.lineTo(half * 0.62, half * 0.2);
    context.stroke();
  } else if (piece.icon === 'weight') {
    context.beginPath();
    context.moveTo(-half * 0.66, half * 0.6);
    context.lineTo(-half * 0.44, -half * 0.6);
    context.lineTo(half * 0.44, -half * 0.6);
    context.lineTo(half * 0.66, half * 0.6);
    context.closePath();
    context.stroke();
  }
  context.restore();
}

/**
 * Break a line of text into the lines that fit a width, at the spaces. The measure is a rough
 * one: a character of the font is about 0.52 of its size across.
 */
function wrapText(value, size, width) {
  const perChar = size * 0.52;
  const limit = Math.max(6, Math.floor(width / perChar));
  const words = value.split(' ');
  const lines = [];
  let line = '';
  for (const word of words) {
    if (line === '') {
      line = word;
    } else if (line.length + 1 + word.length <= limit) {
      line += ` ${word}`;
    } else {
      lines.push(line);
      line = word;
    }
  }
  if (line !== '') lines.push(line);
  return lines;
}

/**
 * The interface. It knows how to draw the toolbar, the objective panel, the top bar with the
 * timer, the buttons, and the big panels (the title, the pause, the result).
 */
export function createHud(context) {
  const text = createTextDrawer(context);

  /** The piece toolbar down the left of the field. */
  function drawToolbar(state, selected) {
    const x = TOOLBAR.x;
    const y = TOOLBAR.y;
    const slot = TOOLBAR.slot;
    const size = TOOLBAR.size;

    // The strip's backing.
    const stripHeight = PIECES.length * slot + 34;
    context.save();
    context.fillStyle = 'rgba(12, 18, 30, 0.78)';
    roundedRect(context, x - 7, y - 28, size + 14, stripHeight, 12);
    context.fill();
    context.strokeStyle = PALETTE.panelEdge;
    context.lineWidth = 1;
    context.stroke();
    context.restore();

    text('PIECES', x + 2, y - 9, 9, PALETTE.muted, 'left', '700');
    text(`${selected + 1}`, x + size - 2, y - 9, 9, PALETTE.accent, 'right', '700');

    for (let index = 0; index < PIECES.length; index += 1) {
      const piece = PIECES[index];
      const slotY = y + index * slot;
      const isSelected = index === selected;
      const isHovered = index === state.hovered;

      context.save();
      context.fillStyle = isSelected ? 'rgba(255, 196, 107, 0.2)' : 'rgba(30, 40, 58, 0.55)';
      roundedRect(context, x, slotY, size, size, 7);
      context.fill();
      if (isSelected) {
        context.strokeStyle = PALETTE.accent;
        context.lineWidth = 2;
        roundedRect(context, x, slotY, size, size, 7);
        context.stroke();
      } else if (isHovered) {
        context.strokeStyle = 'rgba(255, 255, 255, 0.3)';
        context.lineWidth = 1.4;
        roundedRect(context, x, slotY, size, size, 7);
        context.stroke();
      }
      context.restore();

      drawPieceIcon(context, piece, x + size * 0.5, slotY + size * 0.48, size * 0.5, isSelected ? PALETTE.accent : PALETTE.text);

      // The key number in the corner of the slot.
      text(`${index + 1}`, x + size - 3, slotY + 10, 9, isSelected ? PALETTE.accent : 'rgba(147, 163, 189, 0.7)', 'right', '700');

      // The name of the piece, under the slot.
      text(piece.name, x + size * 0.5, slotY + size + 11, 9, isSelected ? PALETTE.accent : PALETTE.muted, 'center', '600');
    }
  }

  /** The panel at the top right: the challenge, its progress and its clock. */
  function drawObjective(state) {
    if (state === null) return;
    const challenge = state.challenge;
    const x = PANEL.x;
    const y = PANEL.y;
    const width = PANEL.width;
    const height = PANEL.height;

    context.save();
    context.fillStyle = PALETTE.panel;
    roundedRect(context, x, y, width, height, 12);
    context.fill();
    context.strokeStyle = state.won ? PALETTE.good : state.lost ? PALETTE.danger : PALETTE.panelEdge;
    context.lineWidth = 1.5;
    context.stroke();
    context.restore();

    // The name of the challenge and its brief.
    text('OBJECTIVE', x + 16, y + 22, 10, PALETTE.muted, 'left', '700');
    text(challenge.name, x + 16, y + 46, 19, state.won ? PALETTE.good : PALETTE.text, 'left', '700');

    // The progress bar.
    const ratio = progressRatio(state);
    const barX = x + 16;
    const barY = y + 58;
    const barWidth = width - 32;
    const barHeight = 8;
    context.save();
    context.fillStyle = 'rgba(255, 255, 255, 0.1)';
    roundedRect(context, barX, barY, barWidth, barHeight, 4);
    context.fill();
    const fillColor = state.won ? PALETTE.good : state.lost ? PALETTE.danger : PALETTE.accent;
    context.fillStyle = fillColor;
    roundedRect(context, barX, barY, Math.max(4, barWidth * ratio), barHeight, 4);
    context.fill();
    context.restore();

    // The number and the clock.
    const value = challengeValue(state);
    const unit = challengeUnit(state);
    const valueText = unit === '' ? String(Math.round(value)) : `${value.toFixed(unit === 's' ? 1 : 0)}${unit}`;
    text(valueText, x + 16, y + 92, 24, fillColor, 'left', '700');
    text(state.won ? 'OBJECTIVE MET' : state.lost ? 'FAILED' : `TARGET ${challenge.target}${challenge.limit ? ` · ${Math.max(0, challenge.limit - state.elapsed).toFixed(0)}s LEFT` : ''}`, x + width - 16, y + 88, 11, state.won ? PALETTE.good : state.lost ? PALETTE.danger : PALETTE.muted, 'right', '700');

    // The hint for the challenge, in small type.
    text(challenge.hint, x + 16, y + 114, 11, PALETTE.muted, 'left', '500');
  }

  /** The top bar: the mode, the timer and the buttons. */
  function drawTopBar(state) {
    context.save();
    context.fillStyle = 'rgba(8, 12, 21, 0.72)';
    context.fillRect(0, 0, 1280, 52);
    context.fillStyle = 'rgba(140, 170, 210, 0.16)';
    context.fillRect(0, 51, 1280, 1);
    context.restore();

    text('HEAVY WORKS', 20, 33, 20, PALETTE.text, 'left', '800');
    // The mode badge, a small lit lozenge so the two modes read at a glance.
    const badgeX = 176;
    const badgeWidth = state.mode === 'build' ? 62 : 54;
    context.save();
    context.fillStyle = state.mode === 'build' ? 'rgba(255, 196, 107, 0.18)' : 'rgba(110, 231, 168, 0.16)';
    roundedRect(context, badgeX, 13, badgeWidth, 26, 6);
    context.fill();
    context.restore();
    text(state.mode === 'build' ? 'BUILD' : 'RUN', badgeX + badgeWidth * 0.5, 31, 12, state.mode === 'build' ? PALETTE.accent : PALETTE.good, 'center', '800');

    if (state.mode === 'run') {
      text(`${state.elapsed.toFixed(1)}s`, badgeX + badgeWidth + 16, 31, 14, PALETTE.muted, 'left', '700');
      text(`${state.pieces} pieces`, badgeX + badgeWidth + 70, 31, 12, PALETTE.muted, 'left', '600');
    } else {
      text(`${state.pieces} pieces placed`, badgeX + badgeWidth + 16, 31, 12, PALETTE.muted, 'left', '600');
    }

    // The buttons on the right.
    drawButton(context, text, 1000, 10, 82, 32, 'GOALS', PALETTE.muted, state.hoverButton === 'goals');
    drawButton(context, text, 1092, 10, 82, 32, 'RESET', PALETTE.muted, state.hoverButton === 'reset');
    drawButton(context, text, 1180, 10, 82, 32, state.mode === 'build' ? 'PLAY ▶' : '■ STOP', state.mode === 'build' ? PALETTE.accent : PALETTE.danger, state.hoverButton === 'play');
  }

  /** One of the buttons in the top bar. */
  function drawButton(context2, text2, x, y, width, height, label, color, hovered) {
    context2.save();
    context2.fillStyle = hovered ? 'rgba(255, 255, 255, 0.16)' : 'rgba(255, 255, 255, 0.07)';
    roundedRect(context2, x, y, width, height, 7);
    context2.fill();
    context2.strokeStyle = 'rgba(140, 170, 210, 0.3)';
    context2.lineWidth = 1;
    context2.stroke();
    context2.restore();
    text2(label, x + width * 0.5, y + height * 0.5 + 5, 13, color, 'center', '700');
  }

  /** The big panel in the middle of the screen: the title, the pause, the result. */
  function drawPanel(title, lines, prompt, accent = PALETTE.accent) {
    const width = 660;
    const height = 260;
    const x = (1280 - width) * 0.5;
    const y = (720 - height) * 0.5 - 20;

    context.save();
    context.fillStyle = 'rgba(10, 15, 26, 0.9)';
    roundedRect(context, x, y, width, height, 18);
    context.fill();
    context.strokeStyle = accent;
    context.lineWidth = 2;
    context.stroke();
    context.restore();

    text(title, 640, y + 62, 40, accent, 'center', '800');
    for (let index = 0; index < lines.length; index += 1) {
      text(lines[index], 640, y + 104 + index * 26, 16, PALETTE.text, 'center', '500');
    }
    if (prompt !== null) text(prompt, 640, y + height - 34, 15, PALETTE.muted, 'center', '600');
  }

  /** The title screen: the name of the game and what it is. */
  function drawTitle(challenges) {
    context.save();
    context.fillStyle = 'rgba(6, 10, 18, 0.55)';
    context.fillRect(0, 0, 1280, 720);
    context.restore();

    // The name of the game, big.
    context.save();
    context.textAlign = 'center';
    context.fillStyle = PALETTE.text;
    context.font = `800 76px ${FONT}`;
    context.fillText('HEAVY WORKS', 640, 236);
    context.font = `600 20px ${FONT}`;
    context.fillStyle = PALETTE.accent;
    context.fillText('a physics sandbox of parts, weight and force', 640, 272);
    context.restore();

    // The strip of challenges, so the goals are visible from the start.
    const count = challenges.length;
    const cardWidth = 236;
    const gap = 14;
    const total = count * cardWidth + (count - 1) * gap;
    let x = (1280 - total) * 0.5;
    for (const challenge of challenges) {
      context.save();
      context.fillStyle = 'rgba(14, 21, 34, 0.9)';
      roundedRect(context, x, 320, cardWidth, 140, 12);
      context.fill();
      context.strokeStyle = PALETTE.panelEdge;
      context.lineWidth = 1;
      context.stroke();
      context.restore();

      text(`#${challenge.starts}`, x + 14, 344, 12, PALETTE.muted, 'left', '700');
      text(challenge.name.toUpperCase(), x + 38, 344, 14, PALETTE.accent, 'left', '800');
      text(challenge.limit ? `${challenge.limit}s` : 'free', x + cardWidth - 14, 344, 11, PALETTE.muted, 'right', '600');

      // The brief, wrapped to the card.
      const briefLines = wrapText(challenge.brief, 12, cardWidth - 28);
      for (let index = 0; index < briefLines.length && index < 3; index += 1) {
        text(briefLines[index], x + 14, 366 + index * 17, 12, PALETTE.text, 'left', '500');
      }
      const hintLines = wrapText(challenge.hint, 11, cardWidth - 28);
      const hintY = 366 + Math.min(3, briefLines.length) * 17 + 6;
      for (let index = 0; index < hintLines.length && index < 2; index += 1) {
        text(hintLines[index], x + 14, hintY + index * 15, 11, PALETTE.muted, 'left', '500');
      }
      x += cardWidth + gap;
    }

    text('Click to start  ·  1-11 choose a piece  ·  R rotate  ·  right click delete  ·  P play/stop  ·  M mute', 640, 512, 15, PALETTE.text, 'center', '600');
    text('Build anything you like in the sandbox, or take one of the objectives and beat it.', 640, 540, 13, PALETTE.muted, 'center', '500');

    // The button that opens the list of objectives, so the goals are one click away.
    context.save();
    context.fillStyle = 'rgba(255, 196, 107, 0.12)';
    roundedRect(context, 545, 570, 190, 40, 10);
    context.fill();
    context.strokeStyle = PALETTE.accent;
    context.lineWidth = 1.5;
    context.stroke();
    context.restore();
    text('TAKE AN OBJECTIVE', 640, 596, 14, PALETTE.accent, 'center', '800');
  }

  /** The list of challenges, for the panel that picks one. */
  function drawChallengeList(challenges, selected) {
    context.save();
    context.fillStyle = 'rgba(8, 13, 23, 0.94)';
    roundedRect(context, 380, 112, 520, 486, 16);
    context.fill();
    context.strokeStyle = PALETTE.panelEdge;
    context.lineWidth = 1.5;
    context.stroke();
    context.restore();

    text('CHOOSE AN OBJECTIVE', 640, 150, 22, PALETTE.text, 'center', '800');
    text('or press ESC to stay in the sandbox', 640, 172, 13, PALETTE.muted, 'center', '500');

    for (let index = 0; index < challenges.length; index += 1) {
      const challenge = challenges[index];
      const y = 196 + index * 78;
      const isSelected = index === selected;
      context.save();
      context.fillStyle = isSelected ? 'rgba(255, 196, 107, 0.13)' : 'rgba(255, 255, 255, 0.04)';
      roundedRect(context, 404, y, 472, 68, 10);
      context.fill();
      if (isSelected) {
        context.strokeStyle = PALETTE.accent;
        context.lineWidth = 1.5;
        context.stroke();
      }
      context.restore();
      text(`${challenge.starts}. ${challenge.name}`, 420, y + 26, 17, isSelected ? PALETTE.accent : PALETTE.text, 'left', '700');
      text(challenge.brief, 420, y + 48, 13, PALETTE.muted, 'left', '500');
    }

    text('ENTER to start  ·  ESC for the sandbox', 640, 578, 13, PALETTE.muted, 'center', '600');
  }

  /** The little panel that says which piece is in hand and what it does. */
  function drawHint(piece) {
    if (piece === null) return;
    context.save();
    context.fillStyle = 'rgba(10, 15, 26, 0.82)';
    roundedRect(context, 700, 664, 400, 42, 10);
    context.fill();
    context.strokeStyle = 'rgba(140, 170, 210, 0.18)';
    context.lineWidth = 1;
    context.stroke();
    context.restore();
    text(piece.name, 718, 690, 14, PALETTE.accent, 'left', '700');
    text(piece.hint, 782, 690, 12, PALETTE.muted, 'left', '500');
  }

  return { drawToolbar, drawObjective, drawTopBar, drawPanel, drawTitle, drawChallengeList, drawHint, roundedRect, text };
}
