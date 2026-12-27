// Procedural engine and foley. All continuous voices run on the audio thread.
// The physics tick only steers their pitch, load and spatial mix.
const clamp = (v, low = 0, high = 1) => Math.max(low, Math.min(high, Number(v) || 0));
const aim = (param, value, now, tau = .04) => {
  if (param) param.setTargetAtTime(value, now, tau);
};

function randomGenerator(seed) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 2147483648 - 1;
  };
}

// A second of rolling exhaust pressure at 2400 rpm. The alternating banks
// feed the nearer/farther tips with different delays. Each cylinder fires
// with a slightly different impulse, avoiding a perfectly periodic buzz.
function exhaust(ctx, cylinders) {
  const sampleRate = ctx.sampleRate;
  const output = ctx.createBuffer(2, sampleRate, sampleRate);
  const rand = randomGenerator(7942 + cylinders);
  const strength = Array.from({ length: cylinders }, () => 1 + .17 * rand());
  const step = sampleRate / (20 * cylinders);
  for (let i = 0; i < cylinders * 20; i++) {
    const start = i * step + step * (.04 * rand() + (i & 1 ? .13 : 0));
    const force = strength[i % cylinders] * (1 + .2 * rand()) * (i & 1 ? .75 : 1.2);
    for (let side = 0; side < 2; side++) {
      const opposite = side !== (i & 1);
      const delay = opposite ? .00096 : .00015;
      const offset = Math.round(start + sampleRate * delay) + sampleRate;
      const channel = output.getChannelData(side);
      const amplitude = force * (opposite ? .38 : .64);
      for (let j = 0; j < step * 3; j++) {
        const t = j / sampleRate;
        const pulse = (1 - Math.exp(-t * 9500)) * Math.exp(-t * 468);
        const rebound = .24 * Math.sin(2 * Math.PI * 294 * t) * Math.exp(-t * 270);
        const bark = (.087 * rand() + .14 * Math.sin(2 * Math.PI * 920 * t)) * Math.exp(-t * 450);
        channel[(offset + j) % sampleRate] += amplitude * (pulse + rebound + bark);
      }
    }
  }
  return output;
}

function noise(ctx) {
  const b = ctx.createBuffer(2, Math.round(ctx.sampleRate * 2.53), ctx.sampleRate);
  const rand = randomGenerator(951);
  for (let i = 0; i < 2; i++) {
    const d = b.getChannelData(i);
    for (let j = 0; j < d.length; j++) d[j] = rand();
  }
  return b;
}

export class MotorAudio {
  constructor() {
    this.volume = .72;
    this.failed = this.active = false;
    this.last = Object.create(null);
    this.near = this.doppler = this.pan = this.cut = 0;
  }

  // Device discovery and synthesis can take hundreds of milliseconds.
  // Stage only a suspended context and buffers. No source is started
  // until the first explicit gesture; retry on that gesture on iOS.
  prepare() {
    if (this.ctx || this.staged) return;
    const Audio = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!Audio) return;
    try {
      const ctx = this.staged = new Audio({ latencyHint:'interactive', sampleRate:48000 });
      if (ctx.state === 'running') ctx.suspend().catch(() => {});
      this.warm = [noise(ctx),exhaust(ctx,8),exhaust(ctx,4),exhaust(ctx,6)];
    } catch {
      this.staged?.close?.().catch(()=>{});
      this.staged = null;
      this.warm = null;
    }
  }

  unlock() {
    if (this.failed) return;
    try {
      if (!this.ctx) {
        const Context = globalThis.AudioContext || globalThis.webkitAudioContext;
        if (!Context) { this.failed = true; return; }
        this.ctx = this.staged || new Context({ latencyHint: 'interactive' });
        this.staged = null;
        this._setup();
      }
      if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {});
    } catch {
      this.failed = true;
      this.ctx?.close?.().catch(() => {});
      this.ctx = null;
    }
  }

  setVolume(v) {
    this.volume = clamp(v);
    if (this.master) aim(this.master.gain, this.volume, this.ctx.currentTime, .012);
  }

  _level(to, v = 0) {
    const level = this.ctx.createGain();
    level.gain.value = v;
    level.connect(to);
    return level;
  }

  _filter(to, type, freq, q) {
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    f.connect(to);
    return f;
  }

  _pan(to, x) {
    if (!this.ctx.createStereoPanner) return to;
    const p = this.ctx.createStereoPanner();
    p.pan.value = x;
    p.connect(to);
    return p;
  }

  _loop(to, buffer, type, freq, q, offset = 0) {
    const gain = this._level(to);
    const filter = this._filter(gain, type, freq, q);
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    src.connect(filter);
    src.start(0, offset);
    return { level: gain.gain, rate: src.playbackRate, freq: filter.frequency };
  }

  _osc(to, type) {
    const g = this._level(to);
    const src = this.ctx.createOscillator();
    src.type = type;
    src.connect(g);
    src.start();
    return { level: g.gain, freq: src.frequency };
  }

  _setup() {
    const ctx = this.ctx;
    this.master = this._level(ctx.destination, this.volume);
    const main = this.main = ctx.createDynamicsCompressor();
    main.threshold.value = -13;
    main.knee.value = 7;
    main.ratio.value = 5;
    main.attack.value = .002;
    main.release.value = .15;
    main.connect(this.master);

    const glass=this.cabinFilter=this._filter(main,'lowpass',17300,.1);
    const resonator=this.shellEQ=this._filter(glass,'lowshelf',198,.2);
    const play = this.play = this._level(resonator);
    const world = this.world = this._level(play, 1);
    const wet = this._level(play);
    this.echo = wet.gain;
    for (const side of [-1, 1]) {
      const delay = ctx.createDelay(.25);
      delay.delayTime.value = side < 0 ? .097 : .153;
      const tail = this._filter(this._pan(wet, side * .77), 'lowpass', 3100, 0);
      const feedback = this._level(delay, .42);
      delay.connect(tail);
      tail.connect(feedback);
      world.connect(delay);
    }

    this.air = this.warm?.[0] || noise(ctx);
    const motor = this._filter(world, 'highpass', 36, 0);
    this.engine = this._loop(motor, this.warm?.[1] || exhaust(ctx, 8), 'lowpass', 2900, 1);
    this.block = this._loop(motor, this.warm?.[2] || exhaust(ctx, 4), 'lowpass', 610, 2, .89);
    this.intake = this._loop(world, this.air, 'bandpass', 510, 1.6);
    this.gears = this._osc(world, 'sine');
    this.road = this._loop(world, this.air, 'lowpass', 330, 1, .34);
    this.wind = this._loop(world, this.air, 'bandpass', 1200, .65, .51);
    this.jet = this._loop(world, this.air, 'bandpass', 2900, .9, .93);
    this.scrub = this._loop(world, this.air, 'bandpass', 1140, 8, 1.1);
    this.squeal = this._osc(this._pan(world, -.25), 'triangle');
    this.chirp = this._osc(this._pan(world, .25), 'sine');
    const rivalMix = this._pan(world, 0);
    this.rivalPan = rivalMix.pan;
    const rival = this._filter(rivalMix, 'highpass', 65, 0);
    this.other = this._loop(rival, this.warm?.[3] || exhaust(ctx, 6), 'lowpass', 2100, 1);
    this.warm = null;
  }

  // Short enveloped pitch sweeps for contact, switches and race signals.
  _burst(to, t, length, volume, from, toHz, type = 'noise', pan = 0, peak = .05, q = .8) {
    const ctx = this.ctx;
    const amp = this._level(this._pan(to, pan));
    const a = Math.min(length * .88, Math.max(.002, length * peak));
    amp.gain.setValueAtTime(0, t);
    amp.gain.linearRampToValueAtTime(volume, t + a);
    amp.gain.exponentialRampToValueAtTime(.0001, t + length);
    let src, freq;
    if (type === 'noise') {
      const filter = this._filter(amp, 'bandpass', from, q);
      src = ctx.createBufferSource();
      src.buffer = this.air;
      src.connect(filter);
      freq = filter.frequency;
    } else {
      src = ctx.createOscillator();
      src.type = type;
      src.connect(amp);
      freq = src.frequency;
    }
    freq.setValueAtTime(from, t);
    freq.exponentialRampToValueAtTime(toHz, t + length);
    if (type === 'noise') src.start(t, Math.random() * .73);
    else src.start(t);
    src.stop(t + length + .005);
  }

  cue(name) {
    if (!this.ctx || !this.volume) return;
    const t = this.ctx.currentTime;
    if (t - (this.last[name] ?? -1) < (name === 'hit' ? .14 : .045)) return;
    this.last[name] = t;
    const ui = this.main, road = this.world;
    switch (name) {
      case 'select':
        this._burst(ui, t, .046, .18, 4300, 500);
        this._burst(ui, t, .053, .09, 960, 330, 'sine');
        break;
      case 'confirm':
        this._burst(ui, t, .18, .24, 215, 52, 'sine');
        this._burst(ui, t, .24, .24, 430, 6300, 'noise', 0, .3);
        this._burst(ui, t + .058, .08, .1, 1500, 390, 'triangle');
        break;
      case 'count':
      case 'go': {
        const launch = name === 'go', hz = launch ? 1390 : 695;
        this._burst(ui, t, launch ? .63 : .28, .19, hz, hz, 'sine', 0, .08);
        this._burst(ui, t, .11, .13, hz * 2, hz * 2, 'triangle');
        this._burst(ui, t, .13, .21, 158, 65, 'sine');
        if (launch) this._burst(ui, t, .58, .38, 190, 4000, 'noise', 0, .19);
        break;
      }
      case 'hit':
        this._burst(road, t, .49, .67, 128, 32, 'sine');
        this._burst(road, t, .53, 1.3, 960, 126);
        this._burst(road, t, .17, .49, 6700, 390, 'noise', .35);
        this._burst(road, t + .07, .4, .58, 2200, 490, 'noise', -.35, .02, 3);
        break;
      case 'rewind':
        this._burst(ui,t,1.22,.63,5300,155,'noise',.1,.7,1.6);
        this._burst(ui,t,.91,.16,870,65,'sine',-.2,.28);
        break;
      case 'boost':
        this._burst(road, t, .51, .53, 151, 36, 'sine');
        this._burst(road, t, .92, 1.17, 900, 8700, 'noise', 0, .13);
        this._burst(road, t + .16, .84, .74, 4250, 250, 'noise', .33, .21);
        this._burst(road, t + .03, .64, .15, 425, 2050, 'triangle', 0, .26);
        break;
      case 'pass':
        this._burst(road, t, .63, 1.19, 2650, 120, 'noise', this.pan * .9, .15);
        this._burst(road, t, .46, .23, 439, 95, 'triangle', this.pan);
        break;
      case 'finish':
        this._burst(ui, t, .74, .44, 145, 30, 'sine');
        this._burst(ui, t, 1.45, .51, 590, 4700, 'noise', 0, .18);
        this._burst(ui, t + .16, .44, .2, 2300, 235, 'noise', -.6);
        this._burst(ui, t + .23, .44, .2, 2200, 195, 'noise', .6);
        break;
      case 'record':
        this._burst(ui, t, .32, .38, 570, 7100, 'noise', 0, .6);
        this._burst(ui, t + .19, .1, .24, 2020, 280);
        this._burst(ui, t + .19, .55, .11, 1800, 2070, 'sine');
        break;
    }
  }

  update(dt, s = {}) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    if (!s.active) {
      if (this.active) aim(this.play.gain, 0, t, .018);
      this.active = false;
      return;
    }
    aim(this.cabinFilter.frequency,s.cabin?3450:17300,t,.115);
    aim(this.shellEQ.gain,s.cabin?2.45:0,t,.115);
    const speed = clamp(s.speed / 98);
    const rpm = clamp(s.rpm);
    const gas = s.throttle ? 1 : 0;
    const nitro = s.boost ? 1 : 0;
    const gear = clamp(s.gear, 1, 7);
    const step = clamp(dt, .004, .12);
    const near = clamp(s.near);
    if (!this.active) {
      aim(this.play.gain, 1, t, .05);
      this.gear = gear;
      this.near = near;
      this.gas = gas;
      this.cut = this.doppler = 0;
      this.active = true;
    }
    const shifting = gear !== this.gear;
    const upshift = gear > this.gear;
    if (shifting) {
      this.cut = upshift ? .11 : .07;
      this._burst(this.world, t, .17, .22, 135, 44, 'sine');
      this._burst(this.world, t, .26, .31, 1900, 540);
    }
    if ((upshift || (!gas && this.gas && rpm > .54)) && t - (this.last.pop ?? -1) > .29) {
      this.last.pop = t;
      this._burst(this.world, t + .025, .2, .97, 1200, 163, 'noise', -.28);
      this._burst(this.world, t + .097, .15, .64, 960, 171, 'noise', .28);
    }
    this.gear = gear;
    this.gas = gas;
    this.cut = Math.max(0, this.cut - step);
    const load = this.cut > 0 ? .12 : gas;
    const tremor = .005 * Math.sin(33 * t) + .003 * Math.sin(53 * t);
    const revs = (980 + 7940 * rpm) * (1 + tremor);
    const cutoff = rpm > .984 && gas ? .79 + .21 * Math.sin(87 * t) : 1;
    const duck = Math.min(1, .37 + 1.22 * (t - (this.last.boost ?? -1)),
      .58 + 1.42 * (t - (this.last.pass ?? -1)), s.drift ? .68 : 1);
    const voice = (v, level, hz, tau = .045) => {
      aim(v.level, level, t, tau);
      aim(v.freq, hz, t, tau);
    };
    aim(this.engine.rate, revs / 2400, t, shifting ? .015 : .042);
    voice(this.engine, (.29 + .21 * rpm + .31 * load + .03 * nitro) * cutoff * duck,
      680 + 1540 * rpm + 2300 * load, this.cut ? .012 : .045);
    aim(this.block.rate, revs / 2400, t, shifting ? .015 : .042);
    voice(this.block, (.25 + .29 * load + .15 * rpm) * cutoff * duck, 210 + 340 * rpm, .03);
    voice(this.intake, (.21 + .2 * rpm) * (.27 + load) * duck, 230 + rpm * 1070);
    voice(this.gears, (.004 + .01 * rpm) * (.3 + .7 * speed), 220 + revs * .182);
    voice(this.road, .54 * Math.sqrt(speed), 168 + speed * 240);
    voice(this.wind, speed ** 1.65 * .37, 510 + speed * 1370);
    voice(this.jet, nitro * .38, 1550 + speed * 1400, .065);
    const slip = Math.max(clamp(s.slip), s.drift ? .79 : 0, s.brake ? .24 : 0) * clamp(speed * 5);
    const flex = 41 * Math.sin(t * 21) + 26 * Math.sin(t * 35);
    const pitch = 710 + speed * 340 + flex - slip * 180;
    voice(this.scrub, slip * 1.4, pitch * 1.35, .03);
    voice(this.squeal, .14 * slip ** 1.7, pitch, .024);
    voice(this.chirp, .063 * slip ** 2, pitch * 1.33 - flex, .018);
    this.pan = clamp(s.pan, -1, 1);
    this.doppler += (clamp((near - this.near) / step, -2, 2) - this.doppler) *
      (1 - Math.exp(-step * 9));
    this.near = near;
    aim(this.rivalPan, this.pan, t);
    aim(this.other.rate, (.56 + 2.95 * speed + .39 * rpm + .13 * Math.sin(t * 4)) *
      (1 + this.doppler * .12), t);
    voice(this.other, near * (.28 + .36 * speed), 760 + near * 2700);
    aim(this.echo, s.tunnel ? .49 : 0, t, .135);
  }
}
