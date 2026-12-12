import { FROST_MOTION } from './card-frost-motion';

/** What the app is waiting for the server to confirm, if anything. */
export type FrostPending = 'freeze' | 'unfreeze' | null;

/** Shader inputs, shared by the ice layer and the card's own materials. Mutated in place every frame. */
export interface FrostUniforms {
  /** How far the ice has spread, from the edges (0) to the whole card (1). */
  uFrost: { value: number };
  /** How far the cracks have run out from where the ice breaks. */
  uCrack: { value: number };
  /** How far the ice has melted, thinnest first. */
  uMelt: { value: number };
  /** How far the card's own colours have shifted to icy blue: follows the ice, a little behind. */
  uChill: { value: number };
}

/** Haptic moments; the card component maps them to expo-haptics. */
export type FrostCue = 'crackle' | 'frozen' | 'crack' | 'shatter' | 'thawed' | 'reverted';

/** Particle bursts the scene should start (see card-frost-particles.ts). */
export type FrostBurst = 'mist' | 'motes' | 'glints' | 'shards' | 'droplets' | 'steam';

type ChannelName = 'frost' | 'crack' | 'melt';
type Ease = (t: number) => number;

interface Channel {
  from: number;
  to: number;
  start: number;
  duration: number;
  ease: Ease;
}

interface Scheduled {
  at: number;
  run: () => void;
}

type Phase =
  | 'clear'
  | 'awaiting-freeze'
  | 'freezing'
  | 'frozen'
  | 'awaiting-thaw'
  | 'thawing'
  | 'reverting';

const F = FROST_MOTION.freeze;
const T = FROST_MOTION.thaw;
const R = FROST_MOTION.revert;
const ms = (value: number) => value / 1000;

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const easeOutCubic: Ease = (t) => 1 - (1 - t) ** 3;
const easeInCubic: Ease = (t) => t * t * t;
const easeInOutSine: Ease = (t) => -(Math.cos(Math.PI * t) - 1) / 2;
/** Ice growth: quick at first, slowing as the last gaps close. */
const easeOutQuad: Ease = (t) => 1 - (1 - t) * (1 - t);
const linear: Ease = (t) => t;

const now = () => performance.now() / 1000;

/** A card frozen from the start (or shown frozen in the wheel): full ice, resting cracks. */
export function frozenUniforms(): FrostUniforms {
  return { uFrost: { value: 1 }, uCrack: { value: F.restCrack }, uMelt: { value: 0 }, uChill: { value: 1 } };
}

/**
 * The card's ice, driven by the server's answer: like CardMotion, written from the JS thread and
 * read every frame by the scene, which renders only while `step` says something is moving.
 *
 * `sync(frozen, pending)` is called whenever either changes. The visible state can only get ahead
 * of the server by a fixed hold (the edges ice over, or the first cracks run) and finishes only
 * once the server has confirmed; a failure plays the hold back.
 */
export class CardFrost {
  readonly uniforms: FrostUniforms = {
    uFrost: { value: 0 },
    uCrack: { value: 0 },
    uMelt: { value: 0 },
    uChill: { value: 0 },
  };

  private channels: Record<ChannelName, Channel> = {
    frost: still(0),
    crack: still(0),
    melt: still(0),
  };
  private scheduled: Scheduled[] = [];
  private phase: Phase = 'clear';
  private lastPending: FrostPending = null;
  private synced = false;
  private bursts: FrostBurst[] = [];
  private requestFrame: () => void = noop;
  private cueListener: (cue: FrostCue) => void = noop;
  private reduceMotion = false;

  setReduceMotion(reduceMotion: boolean): void {
    this.reduceMotion = reduceMotion;
  }

  /** Called by the scene with its invalidate(), since the canvas only renders on demand. */
  attachRenderer(requestFrame: () => void): () => void {
    this.requestFrame = requestFrame;
    requestFrame();
    return () => {
      if (this.requestFrame === requestFrame) this.requestFrame = noop;
    };
  }

  onCue(listener: (cue: FrostCue) => void): () => void {
    this.cueListener = listener;
    return () => {
      if (this.cueListener === listener) this.cueListener = noop;
    };
  }

  /** Bursts started since the last call; the particle system takes them once. */
  takeBursts(): FrostBurst[] {
    if (this.bursts.length === 0) return EMPTY;
    const taken = this.bursts;
    this.bursts = [];
    return taken;
  }

  /** Whether any ice is showing (the scene hides the ice layer otherwise). */
  get visible(): boolean {
    return this.uniforms.uFrost.value > 0.001 || this.phase !== 'clear';
  }

  /**
   * The server's status and the request in flight. The first call places the ice without
   * animating: a card that is already frozen opens frozen.
   */
  sync(frozen: boolean, pending: FrostPending): void {
    const t = now();
    const previousPending = this.lastPending;
    this.lastPending = pending;

    if (!this.synced) {
      this.synced = true;
      if (frozen) this.place('frozen', 1, F.restCrack, 0);
      else this.place('clear', 0, 0, 0);
      return;
    }

    if (pending === 'freeze') {
      if (this.phase !== 'awaiting-freeze') this.startFreeze(t);
    } else if (pending === 'unfreeze') {
      if (this.phase !== 'awaiting-thaw') this.startThaw(t);
    } else if (frozen) {
      if (previousPending === 'unfreeze' && this.phase === 'awaiting-thaw') this.heal(t);
      else if (this.phase !== 'frozen' && this.phase !== 'freezing') this.completeFreeze(t);
    } else if (this.phase !== 'clear' && this.phase !== 'thawing' && this.phase !== 'reverting') {
      // Active, with ice showing: a failed freeze retreats; anything else (a confirmed unfreeze,
      // or the card unfrozen elsewhere) breaks and melts.
      if (previousPending === 'freeze' && this.phase === 'awaiting-freeze') this.revertFreeze(t);
      else this.completeThaw(t);
    }
    this.requestFrame();
  }

  /** Advances to `time` (seconds). Returns whether anything is still moving. */
  step(time: number = now()): boolean {
    // Run due events in order; an event may schedule more.
    for (;;) {
      const due = this.scheduled.findIndex((event) => event.at <= time);
      if (due < 0) break;
      const [event] = this.scheduled.splice(due, 1);
      event.run();
    }

    const previousFrost = this.uniforms.uFrost.value;
    const frost = this.read('frost', time);
    const crack = this.read('crack', time);
    const melt = this.read('melt', time);
    this.uniforms.uFrost.value = frost;
    this.uniforms.uCrack.value = crack;
    this.uniforms.uMelt.value = melt;
    // The colours shift a little behind the ice and return as it melts.
    this.uniforms.uChill.value = clamp01((frost - 0.08) / 0.85) ** 0.9 * (1 - easeOutCubic(melt));

    if (!this.reduceMotion && frost > previousFrost) {
      for (const at of F.crackleAt) if (previousFrost < at && frost >= at) this.cue('crackle');
    }

    return this.scheduled.length > 0 || this.isMoving(time);
  }

  // ─── transitions ────────────────────────────────────────────────────────────────────────

  private startFreeze(t: number): void {
    this.scheduled = [];
    // Freezing again while the last thaw plays: keep what ice is left rather than jump.
    if (this.phase === 'thawing') {
      const left = clamp01(1 - this.read('melt', t) * 1.15) * this.read('frost', t);
      this.place('clear', left, 0, 0);
    }
    this.phase = 'awaiting-freeze';
    const from = this.read('frost', t);
    this.tween('crack', t, 0, this.dur(R.healMs), easeOutCubic);
    this.tween('melt', t, 0, this.dur(R.healMs), easeOutCubic);
    if (from < F.holdFrost) {
      const share = (F.holdFrost - from) / F.holdFrost;
      const hold = this.dur(F.holdMs * Math.max(0.35, share));
      this.tween('frost', t, F.holdFrost, hold, easeOutCubic);
      this.burst('mist', 'motes');
      // Then creep on while the server takes its time.
      this.at(t + hold, () => {
        if (this.phase === 'awaiting-freeze') this.tween('frost', t + hold, F.creepFrost, this.dur(F.creepMs), easeOutQuad);
      });
    }
  }

  private completeFreeze(t: number): void {
    this.scheduled = [];
    this.phase = 'freezing';
    const from = this.read('frost', t);
    // Already past the hold (or a status change from elsewhere): scale the time by what is left.
    const share = clamp01((1 - from) / (1 - F.holdFrost));
    const duration = this.dur(Math.max(500, F.completeMs * share));
    if (from < 0.05) this.burst('mist', 'motes');
    this.tween('frost', t, 1, duration, easeOutQuad);
    this.tween('melt', t, 0, this.dur(200), easeOutCubic);
    const crackStart = t + duration * F.crackDelayShare;
    this.at(crackStart, () => this.tween('crack', crackStart, F.restCrack, this.dur(F.crackMs), easeOutCubic));
    this.at(t + duration, () => {
      this.phase = 'frozen';
      this.burst('glints');
      this.cue('frozen');
    });
  }

  private revertFreeze(t: number): void {
    this.scheduled = [];
    this.phase = 'reverting';
    const duration = this.dur(R.revertMs);
    this.tween('frost', t, 0, duration, easeInCubic);
    this.tween('crack', t, 0, duration, easeInCubic);
    this.cue('reverted');
    this.at(t + duration, () => this.place('clear', 0, 0, 0));
  }

  private startThaw(t: number): void {
    this.scheduled = [];
    // Unfreezing while the ice is still forming: finish forming the cracks over what is there.
    this.phase = 'awaiting-thaw';
    this.tween('crack', t, T.holdCrack, this.dur(T.holdCrackMs), easeOutCubic);
    this.burst('shards');
    this.cue('crack');
  }

  private heal(t: number): void {
    this.scheduled = [];
    this.phase = 'frozen';
    this.tween('frost', t, 1, this.dur(R.healMs), easeOutCubic);
    this.tween('crack', t, F.restCrack, this.dur(R.healMs), easeInOutSine);
    this.cue('reverted');
  }

  private completeThaw(t: number): void {
    this.scheduled = [];
    this.phase = 'thawing';
    this.tween('crack', t, 1, this.dur(T.breakMs), easeOutCubic);
    this.burst('shards');
    this.cue('shatter');
    const meltStart = t + this.dur(T.meltDelayMs);
    const melt = this.dur(T.meltMs);
    this.at(meltStart, () => {
      this.tween('melt', meltStart, 1, melt, easeInOutSine);
      this.burst('droplets', 'steam');
    });
    this.at(meltStart + melt, () => {
      this.place('clear', 0, 0, 0);
      this.cue('thawed');
    });
  }

  // ─── plumbing ──────────────────────────────────────────────────────────────────────────

  private place(phase: Phase, frost: number, crack: number, melt: number): void {
    this.phase = phase;
    this.channels = { frost: still(frost), crack: still(crack), melt: still(melt) };
    this.step(now());
    this.requestFrame();
  }

  /** Seconds for a step of `durationMs`; with Reduce Motion every step is the short cross-fade. */
  private dur(durationMs: number): number {
    return ms(this.reduceMotion ? FROST_MOTION.reducedMs : durationMs);
  }

  /** Animates a channel from its value at `start` to `to` over `duration` seconds. */
  private tween(name: ChannelName, start: number, to: number, duration: number, ease: Ease): void {
    const from = this.read(name, start);
    this.channels[name] = { from, to, start, duration, ease: this.reduceMotion ? linear : ease };
  }

  private read(name: ChannelName, time: number): number {
    const c = this.channels[name];
    if (c.duration <= 0 || time >= c.start + c.duration) return c.to;
    if (time <= c.start) return c.from;
    return c.from + (c.to - c.from) * c.ease((time - c.start) / c.duration);
  }

  private isMoving(time: number): boolean {
    return (Object.keys(this.channels) as ChannelName[]).some((name) => {
      const c = this.channels[name];
      return time < c.start + c.duration;
    });
  }

  private at(time: number, run: () => void): void {
    this.scheduled.push({ at: time, run });
    this.requestFrame();
  }

  private burst(...kinds: FrostBurst[]): void {
    if (!this.reduceMotion) this.bursts.push(...kinds);
  }

  private cue(cue: FrostCue): void {
    if (this.reduceMotion && cue === 'crackle') return;
    this.cueListener(cue);
  }
}

const noop = () => {};
const EMPTY: FrostBurst[] = [];

function still(value: number): Channel {
  return { from: value, to: value, start: 0, duration: 0, ease: linear };
}
