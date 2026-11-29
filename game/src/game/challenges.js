// The challenges: the objectives the player tries to reach, beyond the free sandbox. Each one
// states what must be built and what must happen, watches the simulation for it, and reports the
// progress as a number, so the HUD can show a bar and a countdown.
//
// A challenge is not about the pieces being pretty: it is about the pieces working together in a
// way the player can predict. "Stand 8 seconds" means the tower must not fall. "Roll 300 units"
// means the wheels must grip. "Topple the stack" means the counterweight must be heavier than
// what it balances.

/** The kinds of challenge, so the game knows how to watch for each. */
export const GOAL_KINDS = {
  STAND: 'stand',
  DISTANCE: 'distance',
  TOPPLE: 'topple',
  LIFT: 'lift',
  SURVIVE: 'survive',
  COUNT: 'count',
};

/**
 * The challenges. Each has:
 *   name        the title in the panel
 *   brief       what the player has to do
 *   kind        how it is watched
 *   target      the number to reach
 *   limit       the seconds allowed, or 0 for no limit
 *   hint        the piece to use
 */
export const CHALLENGES = [
  {
    id: 'tower',
    name: 'The Tower',
    brief: 'Build a tower that stands for 8 seconds without falling.',
    detail: 'Stack blocks and plates. Nothing may fall over before the clock runs out.',
    kind: GOAL_KINDS.STAND,
    target: 8,
    limit: 20,
    hint: 'Stack wide plates over narrow blocks.',
    starts: 1,
  },
  {
    id: 'roller',
    name: 'The Long Haul',
    brief: 'Roll a vehicle 320 units along the ground.',
    detail: 'A wheel on a chassis. The tyres must grip, and the chassis must not tip over.',
    kind: GOAL_KINDS.DISTANCE,
    target: 320,
    limit: 30,
    hint: 'A motor above a wheel drives it. Add parts to keep the chassis level.',
    starts: 2,
  },
  {
    id: 'topple',
    name: 'Topple',
    brief: 'Knock the stack of blocks over within 25 seconds.',
    detail: 'A heavy weight must fall on the tower. Aim it, and give it somewhere to go.',
    kind: GOAL_KINDS.TOPPLE,
    target: 1,
    limit: 25,
    hint: 'A weight on a beam makes a good wrecking ball.',
    starts: 3,
  },
  {
    id: 'bridge',
    name: 'The Bridge',
    brief: 'Carry a 90 unit gap with a build that holds.',
    detail: 'Two piers and a span. The span must not touch the ground.',
    kind: GOAL_KINDS.LIFT,
    target: 1,
    limit: 40,
    hint: 'Beams carry: put them end to end.',
    starts: 4,
  },
  {
    id: 'drop',
    name: 'The Drop',
    brief: 'Land a ball in the target zone after falling 200 units.',
    detail: 'The zone is the ring on the ground. The ball has to end up inside it.',
    kind: GOAL_KINDS.COUNT,
    target: 1,
    limit: 30,
    hint: 'A plate makes a shelf to drop from.',
    starts: 5,
  },
];

/** A challenge's state: the progress so far, and whether it is won or lost. */
export function createChallengeState(challenge) {
  return {
    challenge,
    progress: 0,
    best: 0,
    won: false,
    lost: false,
    elapsed: 0,
    /** The value the HUD shows: the progress, or the time left. */
    value: 0,
  };
}

/**
 * Watch a challenge through the simulation. `world` is the simulated world, `context` holds what
 * the challenge needs to know (the goal zone, the stack, the target ball).
 */
export function updateChallenge(state, world, context, dt) {
  const challenge = state.challenge;
  if (state.won || state.lost) return state;
  state.elapsed += dt;

  switch (challenge.kind) {
    case GOAL_KINDS.STAND: {
      // The tower stands if it is still tall and nothing has fallen far.
      const tower = context.tower;
      if (tower === null) break;
      const fallen = tower.fallen;
      state.progress = fallen ? 0 : Math.min(challenge.target, state.elapsed);
      if (fallen) {
        state.progress = 0;
        if (state.elapsed > 1.2) state.lost = true;
      } else if (state.elapsed >= challenge.target) {
        state.won = true;
      }
      break;
    }
    case GOAL_KINDS.DISTANCE: {
      const vehicle = context.vehicle;
      if (vehicle === null) break;
      const distance = Math.max(0, vehicle.x - context.startX);
      state.progress = Math.min(challenge.target, distance);
      state.best = Math.max(state.best, distance);
      if (distance >= challenge.target) state.won = true;
      else if (context.tipped) state.lost = true;
      break;
    }
    case GOAL_KINDS.TOPPLE: {
      const stack = context.stack;
      if (stack === null) break;
      if (stack.toppled) {
        state.progress = challenge.target;
        state.won = true;
      }
      break;
    }
    case GOAL_KINDS.LIFT: {
      const span = context.span;
      if (span === null) break;
      if (span.holding) {
        state.progress = challenge.target;
        state.won = true;
      } else if (span.collapsed) {
        state.lost = true;
      }
      break;
    }
    case GOAL_KINDS.COUNT: {
      const ball = context.ball;
      const zone = context.zone;
      if (ball === null || zone === null) break;
      const inside = Math.hypot(ball.x - zone.x, ball.y - zone.y) < zone.radius;
      if (inside && ball.speed < 90) {
        state.progress = challenge.target;
        state.won = true;
      }
      break;
    }
    case GOAL_KINDS.SURVIVE: {
      state.progress = Math.min(challenge.target, state.elapsed);
      if (state.elapsed >= challenge.target) state.won = true;
      break;
    }
    default:
      break;
  }

  if (challenge.limit > 0 && state.elapsed >= challenge.limit && !state.won) state.lost = true;
  return state;
}

/** How far along the challenge is, from 0 to 1. */
export function progressRatio(state) {
  if (state.challenge.target <= 0) return 0;
  return Math.min(1, state.progress / state.challenge.target);
}

/** The number the HUD shows for a challenge: the progress, or the seconds left. */
export function challengeValue(state) {
  const challenge = state.challenge;
  if (challenge.kind === GOAL_KINDS.STAND || challenge.kind === GOAL_KINDS.SURVIVE) {
    return Math.max(0, challenge.target - state.elapsed);
  }
  if (challenge.limit > 0 && challenge.kind !== GOAL_KINDS.DISTANCE) {
    return Math.max(0, challenge.limit - state.elapsed);
  }
  return state.progress;
}

/** The unit of the number the HUD shows. */
export function challengeUnit(state) {
  const challenge = state.challenge;
  if (challenge.kind === GOAL_KINDS.STAND || challenge.kind === GOAL_KINDS.SURVIVE) return 's';
  if (challenge.kind === GOAL_KINDS.DISTANCE) return 'u';
  if (challenge.kind === GOAL_KINDS.LIFT) return '';
  return '';
}
