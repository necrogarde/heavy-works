// The sound effects, made by the browser's own audio tools: no file is loaded, every sound is
// synthesised. An impact is a burst of filtered noise plus a low thump whose pitch and volume
// follow the force of the hit; a roll is a low rumble that swells with the speed; a click is a
// short pluck.
//
// The audio context is only created when the player first does something, because browsers keep
// it suspended until then, and a sound that starts before the context is running is lost.

/** The volume everything is played at. */
const MASTER = 0.5;

/** The sounds the game asks for. */
export const SFX = {
  CLICK: 'click',
  PLACE: 'place',
  REMOVE: 'remove',
  IMPACT: 'impact',
  BREAK: 'break',
  ROLL: 'roll',
  WIN: 'win',
  LOSE: 'lose',
  LAUNCH: 'launch',
  START: 'start',
};

export function createAudio() {
  let context = null;
  let master = null;
  let enabled = true;
  let noiseBuffer = null;
  let rollNode = null;
  let rollGain = null;

  /** The context, made on the first sound so the browser lets it start. */
  function ensure() {
    if (context !== null) return context;
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (AudioContextClass === undefined) return null;
    context = new AudioContextClass();
    master = context.createGain();
    master.gain.value = enabled ? MASTER : 0;
    master.connect(context.destination);

    // One second of white noise, reused by every noise-based sound.
    const length = Math.floor(context.sampleRate);
    noiseBuffer = context.createBuffer(1, length, context.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let index = 0; index < length; index += 1) data[index] = Math.random() * 2 - 1;
    return context;
  }

  function resume() {
    const ctx = ensure();
    if (ctx !== null && ctx.state === 'suspended') ctx.resume();
  }

  /** A short tone: the shape of a simple synth note. */
  function tone(frequency, duration, options = {}) {
    const ctx = ensure();
    if (ctx === null || !enabled) return;
    const now = ctx.currentTime;
    const oscillator = ctx.createOscillator();
    const gain = ctx.createGain();
    oscillator.type = options.type ?? 'sine';
    oscillator.frequency.setValueAtTime(frequency, now);
    if (options.sweep !== undefined) {
      oscillator.frequency.exponentialRampToValueAtTime(Math.max(20, options.sweep), now + duration);
    }
    const volume = options.volume ?? 0.2;
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(volume, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    oscillator.connect(gain);
    gain.connect(master);
    oscillator.start(now);
    oscillator.stop(now + duration + 0.02);
  }

  /** A burst of filtered noise: the crunch of an impact. */
  function noise(duration, options = {}) {
    const ctx = ensure();
    if (ctx === null || !enabled || noiseBuffer === null) return;
    const now = ctx.currentTime;
    const source = ctx.createBufferSource();
    source.buffer = noiseBuffer;
    source.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = options.filterType ?? 'bandpass';
    filter.frequency.setValueAtTime(options.frequency ?? 900, now);
    if (options.sweep !== undefined) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(40, options.sweep), now + duration);
    }
    filter.Q.value = options.q ?? 1.2;
    const gain = ctx.createGain();
    const volume = options.volume ?? 0.2;
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(volume, now + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(master);
    source.start(now);
    source.stop(now + duration + 0.02);
  }

  /** Play a sound by its name, with the force of the event folded in. */
  function play(name, force = 1) {
    if (!enabled) return;
    resume();
    switch (name) {
      case SFX.CLICK:
        tone(880, 0.05, { type: 'triangle', volume: 0.1, sweep: 620 });
        break;
      case SFX.PLACE:
        tone(320, 0.09, { type: 'square', volume: 0.09, sweep: 460 });
        noise(0.06, { frequency: 1400, volume: 0.07 });
        break;
      case SFX.REMOVE:
        tone(300, 0.1, { type: 'square', volume: 0.07, sweep: 180 });
        break;
      case SFX.IMPACT: {
        const strength = Math.max(0.08, Math.min(1, force));
        tone(70 + strength * 60, 0.14 + strength * 0.16, { type: 'sine', volume: 0.08 + strength * 0.2, sweep: 40 });
        noise(0.06 + strength * 0.14, { frequency: 700 + strength * 1400, sweep: 180, volume: 0.05 + strength * 0.22 });
        break;
      }
      case SFX.BREAK:
        noise(0.34, { frequency: 2600, sweep: 300, q: 0.7, volume: 0.24 });
        tone(520, 0.16, { type: 'triangle', volume: 0.1, sweep: 160 });
        break;
      case SFX.ROLL:
        tone(96, 0.1, { type: 'sine', volume: 0.06 * force, sweep: 70 });
        noise(0.09, { frequency: 320, q: 0.6, volume: 0.04 * force });
        break;
      case SFX.LAUNCH:
        tone(180, 0.3, { type: 'sawtooth', volume: 0.12, sweep: 620 });
        noise(0.2, { frequency: 500, sweep: 2400, volume: 0.09 });
        break;
      case SFX.WIN:
        tone(523, 0.16, { type: 'triangle', volume: 0.16 });
        window.setTimeout(() => tone(659, 0.16, { type: 'triangle', volume: 0.16 }), 130);
        window.setTimeout(() => tone(784, 0.34, { type: 'triangle', volume: 0.17 }), 270);
        break;
      case SFX.LOSE:
        tone(330, 0.24, { type: 'sine', volume: 0.14, sweep: 150 });
        window.setTimeout(() => tone(220, 0.4, { type: 'sine', volume: 0.13, sweep: 110 }), 180);
        break;
      case SFX.START:
        tone(392, 0.12, { type: 'triangle', volume: 0.12 });
        window.setTimeout(() => tone(587, 0.26, { type: 'triangle', volume: 0.13 }), 120);
        break;
      default:
        break;
    }
  }

  /** The rolling rumble: its volume follows the speed of the wheels. */
  function setRoll(speed) {
    const ctx = ensure();
    if (ctx === null) return;
    if (rollNode === null) {
      rollNode = ctx.createOscillator();
      rollGain = ctx.createGain();
      rollGain.gain.value = 0;
      rollNode.type = 'sawtooth';
      rollNode.frequency.value = 60;
      rollNode.connect(rollGain);
      rollGain.connect(master);
      rollNode.start();
    }
    const level = Math.min(0.12, Math.max(0, (speed - 120) / 2600) * 0.12);
    rollGain.gain.setTargetAtTime(enabled ? level : 0, ctx.currentTime, 0.08);
    rollNode.frequency.setTargetAtTime(48 + Math.min(120, speed * 0.06), ctx.currentTime, 0.1);
  }

  function stopRoll() {
    if (rollGain !== null && context !== null) rollGain.gain.setTargetAtTime(0, context.currentTime, 0.05);
  }

  /** Turn the sound on or off. */
  function setEnabled(next) {
    enabled = next;
    resume();
    if (master !== null && context !== null) {
      master.gain.setTargetAtTime(enabled ? MASTER : 0, context.currentTime, 0.03);
    }
    if (!enabled) stopRoll();
  }

  function isEnabled() {
    return enabled;
  }

  function toggle() {
    setEnabled(!enabled);
    return enabled;
  }

  return { play, setRoll, stopRoll, setEnabled, isEnabled, toggle, resume };
}
