// PROTOTYPE - NOT FOR PRODUCTION
// Todo som é sintetizado aqui, sem arquivo. Na Lua não há ar: o que se ouve é o que chega por dentro do
// traje. Por isso há dois caminhos: `suit` (respiração, ventilador, rádio, avisos), claro e perto; e
// `touch` (passos, motor, mastro entrando no chão), que passa por um filtro grave porque vem pelos ossos.
'use strict';

(function () {
  const LUA = window.LUA = window.LUA || {};
  const M = LUA.math, { clamp, sat, lerp } = M;

  const NOTE = n => 440 * 2 ** ((n - 69) / 12);
  // acordes longos, sem pressa: ré menor com nona, si bemol com sétima maior, fá, dó com quarta
  const CHORDS = [[38, 57, 60, 64, 65], [34, 58, 62, 65, 69], [41, 57, 60, 64, 67], [36, 55, 60, 65, 67]];
  const BELLS = [69, 72, 74, 76, 79, 81, 84];
  const CHORD_TIME = 11;
  // duas ressonâncias da garganta (Hz) para cada vogal
  const VOWELS = {
    a: [750, 1250], á: [780, 1300], ã: [620, 1150], â: [640, 1180],
    e: [460, 1850], é: [560, 1800], ê: [420, 1950], i: [300, 2250], í: [290, 2300],
    o: [470, 900], ó: [560, 950], ô: [420, 830], õ: [450, 880], u: [330, 760], ú: [320, 740],
  };

  class Audio {
    /**
     * @param {{volume: () => number, music: () => number, context?: () => BaseAudioContext}} o volumes de 0 a 1,
     * lidos ao vivo
     */
    constructor({ volume, music, context = () => new (window.AudioContext || window.webkitAudioContext)() }) {
      Object.assign(this, {
        volume,
        musicVolume: music,
        make: context,
        ctx: null,
        muted: false,
        breath: { at: 0, out: false },
        next: { chord: 0, bell: 0 },
        chord: 0,
        rng: new M.Rng(77),
        beat: 0,
        silent: false,
      });
    }

    get ready() { return !!this.ctx; }

    /** Liga o áudio. O navegador só deixa depois de um clique ou tecla. */
    start() {
      if (this.ctx) {
        if (this.ctx.state === 'suspended' && this.ctx.resume && !this.silent) this.ctx.resume();
        return this;
      }
      const c = this.ctx = this.make();
      const gain = (to, v) => {
        const g = c.createGain();
        g.gain.value = v;
        g.connect(to);
        return g;
      };
      const limit = c.createDynamicsCompressor();
      limit.threshold.value = -9;
      limit.knee.value = 6;
      limit.ratio.value = 14;
      limit.attack.value = 0.003;
      limit.release.value = 0.2;
      limit.connect(c.destination);
      this.master = gain(limit, this.muted ? 0 : this.volume());
      this.suit = gain(this.master, 1);
      this.band = gain(this.master, 0.0001);
      const bone = c.createBiquadFilter();
      bone.type = 'lowpass';
      bone.frequency.value = 950;
      bone.connect(this.master);
      this.touch = gain(bone, 1);
      this.noise = c.createBuffer(1, c.sampleRate * 3, c.sampleRate);
      const d = this.noise.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = this.rng.next() * 2 - 1;

      // eco longo para a música: duas linhas que se realimentam
      const wet = gain(this.band, 0.55);
      this.pad = gain(this.band, 0.8);
      for (const [time, back] of [[0.61, 0.58], [0.87, 0.52]]) {
        const delay = c.createDelay(2), feed = gain(delay, back), dull = c.createBiquadFilter();
        delay.delayTime.value = time;
        dull.type = 'lowpass';
        dull.frequency.value = 1500;
        this.pad.connect(delay);
        delay.connect(dull);
        dull.connect(feed);
        dull.connect(wet);
      }

      this.loops = {
        fan: this.loop({ type: 'bandpass', freq: 420, q: 0.6, bus: this.suit }),
        hum: this.drone([[98, 'triangle', 0.6], [196.4, 'sine', 0.25]], this.suit, 400),
        engine: this.loop({ type: 'lowpass', freq: 150, q: 0.7, bus: this.touch }),
        roar: this.drone([[41, 'sawtooth', 0.5], [43.3, 'sawtooth', 0.4]], this.touch, 130),
        jets: this.loop({ type: 'bandpass', freq: 1500, q: 0.8, bus: this.touch }),
        motor: this.drone([[90, 'sawtooth', 0.3], [181, 'triangle', 0.5], [270, 'sine', 0.2]], this.touch, 900),
        whine: this.drone([[58, 'sawtooth', 0.22], [116.6, 'triangle', 0.5], [233.5, 'sine', 0.3]], this.touch, 700),
        rumble: this.loop({ type: 'lowpass', freq: 130, q: 0.6, bus: this.touch }),
        cabin: this.loop({ type: 'lowpass', freq: 520, q: 0.3, bus: this.suit }),
        cold: this.loop({ type: 'highpass', freq: 3800, q: 0.4, bus: this.suit }),
      };
      return this;
    }

    /** Ruído contínuo filtrado, começando mudo. */
    loop({ type, freq, q, bus }) {
      const c = this.ctx;
      const s = c.createBufferSource();
      const f = c.createBiquadFilter();
      const g = c.createGain();
      s.buffer = this.noise;
      s.loop = true;
      f.type = type;
      f.frequency.value = freq;
      f.Q.value = q;
      g.gain.value = 0;
      s.connect(f).connect(g).connect(bus);
      s.start(0, this.rng.next() * 2);
      return { gain: g.gain, freq: f.frequency };
    }

    /** Osciladores contínuos, começando mudos. voices = [Hz, forma, volume] */
    drone(voices, bus, cut) {
      const c = this.ctx, f = c.createBiquadFilter(), g = c.createGain();
      f.type = 'lowpass';
      f.frequency.value = cut;
      g.gain.value = 0;
      const osc = voices.map(([hz, type, v]) => {
        const o = c.createOscillator(), w = c.createGain();
        o.type = type;
        o.frequency.value = hz;
        w.gain.value = v;
        o.connect(w).connect(f);
        o.start();
        return { hz, freq: o.frequency };
      });
      f.connect(g).connect(bus);
      return { gain: g.gain, freq: f.frequency, osc };
    }

    setMuted(m) {
      this.muted = m;
      if (this.ctx) this.master.gain.setTargetAtTime(m ? 0 : this.volume(), this.ctx.currentTime, 0.03);
    }

    /** Congela ou retoma tudo, para a pausa e a janela em segundo plano. */
    pause(on) {
      this.silent = on;
      if (this.ctx && this.ctx.suspend) {
        if (on) this.ctx.suspend(); else this.ctx.resume();
      }
    }

    // ---- peças de som ------------------------------------------------------------------------------------
    envelope(bus, at, attack, dur, gain) {
      const g = this.ctx.createGain(), p = g.gain;
      p.setValueAtTime(0.0001, at);
      p.exponentialRampToValueAtTime(Math.max(gain, 0.0002), at + attack);
      p.exponentialRampToValueAtTime(0.0001, at + Math.max(dur, attack + 0.01));
      g.connect(bus);
      return g;
    }

    /** Nota: freq -> to em `dur` segundos. */
    tone({ freq, to = freq, type = 'sine', dur = 0.2, gain = 0.1, attack = 0.005, wait = 0, bus = this.suit }) {
      const at = this.ctx.currentTime + wait, o = this.ctx.createOscillator();
      o.type = type;
      o.frequency.setValueAtTime(freq, at);
      if (to !== freq) o.frequency.exponentialRampToValueAtTime(Math.max(to, 1), at + dur);
      o.connect(this.envelope(bus, at, attack, dur, gain));
      o.start(at);
      o.stop(at + dur + 0.05);
    }

    /** Sopro ou batida de ruído filtrado. */
    burst({
      freq, to = freq, type = 'lowpass', q = 0.8, dur = 0.15, gain = 0.2, attack = 0.004, wait = 0, bus = this.touch,
    }) {
      const at = this.ctx.currentTime + wait;
      const s = this.ctx.createBufferSource();
      const f = this.ctx.createBiquadFilter();
      s.buffer = this.noise;
      s.loop = true;
      f.type = type;
      f.Q.value = q;
      f.frequency.setValueAtTime(freq, at);
      if (to !== freq) f.frequency.exponentialRampToValueAtTime(Math.max(to, 10), at + dur);
      s.connect(f).connect(this.envelope(bus, at, attack, dur, gain));
      s.start(at, this.rng.next() * 2.5);
      s.stop(at + dur + 0.05);
    }

    /** Toca um som de EFFECTS. @param {string} name @param {{strength?: number}} [o] de 0 a 1 */
    play(name, o = {}) {
      if (!this.ctx || this.ctx.state === 'closed') return;
      const effect = EFFECTS[name];
      if (!effect) throw new Error('som inexistente: ' + name);
      effect(this, { strength: 0.5, ...o });
    }

    /**
     * Fala do rádio: não tem palavras, mas segue as vogais do texto, com o filtro de telefone e o chiado.
     * @returns {number} duração em segundos
     */
    voice(text, pitch = 118) {
      const c = this.ctx;
      const vowels = [...text.toLowerCase()].reduce((list, ch) => {
        if (VOWELS[ch]) list.push(VOWELS[ch]); else if (/[.,!?:;]/.test(ch) && list.length) list.push(null);
        return list;
      }, []).slice(0, 60);
      const step = 0.118;
      const start = c.currentTime + 0.3;
      const total = vowels.length * step;
      const o = c.createOscillator();
      const mix = c.createGain();
      const high = c.createBiquadFilter();
      const low = c.createBiquadFilter();
      const out = c.createGain();
      o.type = 'sawtooth';
      high.type = 'highpass';
      high.frequency.value = 380;
      low.type = 'lowpass';
      low.frequency.value = 2900;
      out.gain.value = 0.2;
      const forms = [0, 1].map(k => {
        const f = c.createBiquadFilter(), g = c.createGain();
        f.type = 'bandpass';
        f.Q.value = 7;
        g.gain.value = k ? 0.6 : 1;
        o.connect(f).connect(g).connect(mix);
        return f.frequency;
      });
      mix.gain.setValueAtTime(0.0001, start);
      vowels.forEach((v, i) => {
        const t = start + i * step;
        if (!v) {
          mix.gain.setTargetAtTime(0.0001, t, 0.02);
          return;
        }
        forms.forEach((f, k) => f.setTargetAtTime(v[k], t, 0.018));
        o.frequency.setTargetAtTime(
          pitch * (1 + 0.1 * Math.sin(i * 1.7) + 0.06 * Math.sin(i * 0.6) - 0.08 * i / vowels.length), t, 0.03
        );
        mix.gain.setTargetAtTime(0.55 + 0.3 * Math.sin(i * 2.3), t, 0.014);
        mix.gain.setTargetAtTime(0.12, t + step * 0.68, 0.016);
      });
      mix.gain.setTargetAtTime(0.0001, start + total, 0.03);
      mix.connect(high).connect(low).connect(out).connect(this.suit);
      o.start(start);
      o.stop(start + total + 0.3);
      this.burst({
        type: 'bandpass',
        freq: 1700,
        q: 0.5,
        dur: total + 0.5,
        gain: 0.012,
        attack: 0.05,
        wait: 0.2,
        bus: this.suit,
      });
      return total + 0.4;
    }

    // ---- contínuo ----------------------------------------------------------------------------------------
    /**
     * Ajusta os sons contínuos ao momento.
     * @param {number} dt
     * @param {{mode: 'title'|'flight'|'walk'|'robot', throttle?: number, rcs?: number, alarm?: number, effort?:
     * number, cold?: number, robotSpeed?: number, near?: number, jeep?: {speed: number, gas: number, near: number}|null}} s
     *   near: 0 a 1, quão perto do ouvido está o robô ou o jipe · alarm: 0 nada, 1 atenção, 2 perigo
     */
    update(dt, s) {
      if (!this.ctx) return;
      const now = this.ctx.currentTime;
      const set = (p, v, t = 0.08) => p.setTargetAtTime(v, now, t);
      const L = this.loops;
      const flight = s.mode === 'flight';
      const walk = s.mode === 'walk';
      const robot = s.mode === 'robot';
      set(this.master.gain, this.muted ? 0 : this.volume(), 0.05);
      set(this.band.gain, Math.max(this.musicVolume() * 0.5, 0.0001), 0.3);
      const thrust = s.throttle || 0;
      set(L.engine.gain, flight || thrust ? thrust ** 0.7 * 0.9 : 0, 0.06);
      set(L.engine.freq, 90 + 210 * thrust);
      set(L.roar.gain, thrust * 0.22, 0.06);
      set(L.jets.gain, sat(s.rcs || 0) * 0.16, 0.02);
      set(L.cabin.gain, flight ? 0.05 : 0, 0.3);
      set(L.fan.gain, walk ? 0.028 : 0, 0.3);
      set(L.hum.gain, walk ? 0.012 : robot ? 0.02 : 0, 0.3);
      set(L.cold.gain, sat(s.cold || 0) * 0.05, 0.4);
      const v = s.robotSpeed || 0, near = s.near === undefined ? (robot ? 1 : 0) : s.near;
      set(L.motor.gain, near * (0.012 + 0.05 * sat(v / 5)) * (v > 0.05 || robot ? 1 : 0), 0.08);
      set(L.motor.freq, 420 + 260 * v);
      for (const o of L.motor.osc) set(o.freq, o.hz * (1 + 0.32 * v), 0.07);
      this.drive(set, s.jeep || { speed: 0, gas: 0, near: 0 });
      if (walk) this.breathe(now, s.effort || 0);
      if (s.alarm) this.alarm(dt, s.alarm); else this.beat = 0;
      this.music(now, s);
    }

    /** O jipe: quatro motores elétricos que sobem de tom com a velocidade, e a malha das rodas raspando no chão. */
    drive(set, { speed, gas, near }) {
      const { whine, rumble } = this.loops, pace = sat(speed / 11);
      set(whine.gain, near * (0.018 + 0.05 * pace + 0.03 * Math.abs(gas)), 0.1);
      set(whine.freq, 340 + 90 * speed);
      for (const o of whine.osc) set(o.freq, o.hz * (1 + 0.24 * speed), 0.07);
      set(rumble.gain, near * 0.5 * pace, 0.12);
      set(rumble.freq, 90 + 16 * speed);
    }

    breathe(now, effort) {
      const b = this.breath;
      if (now < b.at) return;
      const period = lerp(2.1, 0.85, effort), dur = period * (b.out ? 1.05 : 0.8);
      const air = b.out
        ? { freq: 760, to: 430, q: 1.1, gain: lerp(0.028, 0.085, effort), attack: dur * 0.25 }
        : { freq: 900, to: 1500, q: 1.3, gain: lerp(0.018, 0.06, effort), attack: dur * 0.55 };
      this.burst({ type: 'bandpass', dur, bus: this.suit, ...air });
      b.at = now + dur * (b.out ? 1.25 : 1.02);
      b.out = !b.out;
    }

    alarm(dt, level) {
      this.beat -= dt;
      if (this.beat > 0) return;
      this.beat = level > 1 ? 0.28 : 0.9;
      this.tone({ freq: level > 1 ? 1180 : 780, type: 'square', dur: level > 1 ? 0.12 : 0.18, gain: 0.03 });
      if (level > 1) this.tone({ freq: 880, type: 'square', dur: 0.1, gain: 0.025, wait: 0.14 });
    }

    /** Acordes que respiram e, de vez em quando, um sino. */
    music(now, s) {
      if (this.musicVolume() < 0.01) {
        this.next.chord = Math.min(this.next.chord, now + 1);
        return;
      }
      const n = this.next;
      const voice = (hz, type, gain, at, dur, attack, detune = 0) => {
        const o = this.ctx.createOscillator(), g = this.ctx.createGain();
        o.type = type;
        o.frequency.value = hz;
        o.detune.value = detune;
        g.gain.setValueAtTime(0, at);
        g.gain.linearRampToValueAtTime(gain, at + attack);
        g.gain.setValueAtTime(gain, at + Math.max(attack, dur * 0.5));
        g.gain.linearRampToValueAtTime(0, at + dur);
        o.connect(g).connect(this.pad);
        o.start(at);
        o.stop(at + dur + 0.1);
      };
      if (now >= n.chord - 0.4) {
        const at = Math.max(now + 0.05, n.chord), notes = CHORDS[this.chord++ % CHORDS.length];
        notes.forEach((m, i) => {
          voice(NOTE(m), i ? 'triangle' : 'sine', i ? 0.045 : 0.16, at + i * 0.35, CHORD_TIME + 4, 4.2, -5);
          voice(NOTE(m), i ? 'sine' : 'triangle', i ? 0.05 : 0.05, at + i * 0.35, CHORD_TIME + 4, 5, 6);
        });
        n.chord = at + CHORD_TIME;
      }
      if (now >= n.bell) {
        if (n.bell) {
          const m = this.rng.pick(BELLS);
          voice(NOTE(m), 'sine', 0.05, now + 0.05, 3.5, 0.02);
          voice(NOTE(m + 12), 'sine', 0.014, now + 0.05, 1.8, 0.01);
        }
        n.bell = now + this.rng.range(3, s.mode === 'flight' ? 14 : 9);
      }
    }
  }

  /** Notas em sequência, uma a cada `gap` segundos. */
  const run = (a, notes, gap, tone) => notes.forEach((m, i) => {
    a.tone({ freq: NOTE(m), type: 'triangle', ...tone, wait: i * gap });
  });

  /** Receitas dos sons curtos. */
  const EFFECTS = {
    step: (a, { strength: s }) => {
      a.tone({ freq: 74, to: 46, dur: 0.1, gain: 0.16 * s, bus: a.touch });
      a.burst({ freq: 420, to: 120, dur: 0.15, gain: 1.3 * s });
      a.burst({ type: 'bandpass', freq: 1300, to: 700, q: 0.7, dur: 0.09, gain: 0.5 * s, wait: 0.014 });
    },
    jump: (a, { strength: s }) => {
      a.burst({ freq: 260, to: 600, dur: 0.18, gain: 0.8 * s });
      a.burst({ type: 'bandpass', freq: 700, to: 1200, q: 1, dur: 0.3, gain: 0.05 * s, attack: 0.08, bus: a.suit });
    },
    land: (a, { strength: s }) => {
      a.tone({ freq: 88, to: 38, dur: 0.24, gain: 0.55 * s, bus: a.touch });
      a.burst({ freq: 420, to: 80, dur: 0.26, gain: 0.55 * s });
    },
    thud: (a, { strength: s }) => {
      a.tone({ freq: 62, to: 30, dur: 0.3, gain: 0.7 * s, bus: a.touch });
      a.burst({ freq: 520, to: 70, dur: 0.34, gain: 0.8 * s });
      a.burst({ type: 'bandpass', freq: 900, to: 420, q: 0.8, dur: 0.3, gain: 0.06 * s, attack: 0.03, bus: a.suit });
    },
    helmet: (a, { strength: s }) => { // o policarbonato do capacete no pó
      a.tone({ freq: 720, to: 540, type: 'triangle', dur: 0.09, gain: 0.16 * s, bus: a.suit });
      a.tone({ freq: 1480, to: 1300, dur: 0.05, gain: 0.05 * s, bus: a.suit });
    },
    whirl: (a, { strength: s }) => {
      a.burst({ type: 'bandpass', freq: 520, to: 1300, q: 0.9, dur: 0.55, gain: 0.07 * s, attack: 0.18, bus: a.suit });
    },
    robotStep: (a, { strength: s }) => {
      a.tone({ freq: 310, to: 150, type: 'triangle', dur: 0.045, gain: 0.12 * s, bus: a.touch });
      a.burst({ freq: 700, to: 200, dur: 0.05, gain: 0.2 * s });
    },
    robotOn: a => {
      run(a, [62, 69, 74, 81], 0.085, { dur: 0.16, gain: 0.07 });
      a.tone({ freq: 90, to: 260, type: 'sawtooth', dur: 0.7, gain: 0.08, attack: 0.1, bus: a.touch });
    },
    robotOff: a => run(a, [81, 74, 67], 0.08, { dur: 0.15, gain: 0.055 }),
    bark: a => {
      for (const w of [0, 0.17]) {
        a.tone({ freq: 520, to: 880, type: 'square', dur: 0.06, gain: 0.035, wait: w });
        a.tone({ freq: 880, to: 340, type: 'square', dur: 0.09, gain: 0.04, wait: w + 0.055 });
      }
    },
    drill: (a, { strength: s }) => {
      a.burst({ freq: 340, to: 140, dur: 0.22, gain: 0.4 * s });
      a.tone({ freq: 150, to: 80, type: 'triangle', dur: 0.18, gain: 0.25 * s, bus: a.touch });
      a.tone({ freq: 1240, to: 1180, dur: 0.12, gain: 0.03 * s, bus: a.touch });
    },
    unfurl: (a, { strength: s }) => {
      a.burst({ type: 'bandpass', freq: 500, to: 1500, q: 0.6, dur: 0.5, gain: 0.14 * s, attack: 0.12, bus: a.suit });
      a.burst({ type: 'bandpass', freq: 1100, to: 600, q: 0.8, dur: 0.3, gain: 0.08 * s, wait: 0.4, bus: a.suit });
    },
    flagSet: a => run(a, [62, 69, 74, 78], 0.09, { dur: 1.1, gain: 0.06, attack: 0.02 }),
    contact: a => {
      a.tone({ freq: 660, type: 'square', dur: 0.1, gain: 0.05 });
      a.tone({ freq: 990, type: 'square', dur: 0.24, gain: 0.05, wait: 0.11 });
    },
    touchdown: (a, { strength: s }) => {
      a.tone({ freq: 64, to: 24, dur: 0.7, gain: 0.9 * lerp(0.4, 1, s), bus: a.touch });
      a.burst({ freq: 700, to: 60, dur: 0.6, gain: 0.6 * lerp(0.3, 1, s) });
      a.tone({ freq: 210, to: 160, type: 'triangle', dur: 0.4, gain: 0.12, wait: 0.05, bus: a.touch });
    },
    crash: a => {
      a.tone({ freq: 90, to: 18, dur: 1.6, gain: 1, bus: a.touch });
      a.burst({ freq: 2400, to: 60, dur: 1.5, gain: 1 });
      for (let i = 0; i < 7; i++) {
        a.burst(
          { type: 'bandpass', freq: 500 + i * 190, to: 200, q: 4, dur: 0.25, gain: 0.35, wait: 0.08 + i * 0.11 }
        );
      }
    },
    hatch: a => {
      a.burst({ type: 'highpass', freq: 1800, to: 700, dur: 0.9, gain: 0.05, attack: 0.05, bus: a.suit });
      a.tone({ freq: 130, to: 84, type: 'triangle', dur: 0.25, gain: 0.3, wait: 0.1, bus: a.touch });
      a.burst({ freq: 500, to: 150, dur: 0.18, gain: 0.35, wait: 0.7 });
    },
    ladder: a => {
      a.tone({ freq: 420, to: 390, type: 'triangle', dur: 0.12, gain: 0.09, bus: a.touch });
      a.burst({ freq: 600, to: 200, dur: 0.07, gain: 0.16 });
    },
    ramp: a => {
      a.tone({ freq: 70, to: 105, type: 'sawtooth', dur: 2.2, gain: 0.12, attack: 0.2, bus: a.touch });
      a.burst({ freq: 300, to: 90, dur: 0.3, gain: 0.45, wait: 2.2 });
    },
    ui: a => a.tone({ freq: 1320, dur: 0.06, gain: 0.06 }),
    uiBack: a => a.tone({ freq: 880, dur: 0.07, gain: 0.06 }),
    scan: a => {
      a.tone({ freq: 1500, to: 2100, dur: 0.09, gain: 0.03 });
      a.tone({ freq: 2100, dur: 0.12, gain: 0.03, wait: 0.12 });
    },
    siteDone: a => run(a, [62, 66, 69, 74, 78, 81], 0.12, { dur: 1.8, gain: 0.055, attack: 0.015 }),
    missionDone: a => {
      const chords = [[50, 57, 62, 66], [55, 59, 62, 67], [57, 61, 64, 69], [62, 66, 69, 74, 78]];
      chords.forEach((chord, i) => {
        const dur = i === chords.length - 1 ? 4.5 : 1.3;
        for (const m of chord) a.tone({ freq: NOTE(m), type: 'triangle', dur, gain: 0.05, attack: 0.03, wait: i * 0.8 });
      });
    },
    // pique-bandeira
    alarm: a => { // tem alguém na minha base
      for (const w of [0, 0.22, 0.44]) {
        a.tone({ freq: 1046, type: 'square', dur: 0.09, gain: 0.035, wait: w });
        a.tone({ freq: 784, type: 'square', dur: 0.1, gain: 0.035, wait: w + 0.1 });
      }
    },
    warning: a => run(a, [69, 68, 69, 68], 0.16, { type: 'square', dur: 0.15, gain: 0.028 }),
    point: a => run(a, [62, 69, 74, 78], 0.08, { dur: 1.2, gain: 0.06, attack: 0.01 }),
    tag: (a, { strength: s }) => { // o tranco de um corpo no outro
      a.tone({ freq: 118, to: 42, dur: 0.2, gain: 1.4 * s, bus: a.touch });
      a.burst({ freq: 800, to: 120, dur: 0.16, gain: 1.4 * s });
    },
    eclipse: a => { // um acorde grave que cresce e some
      [38, 45, 50, 53].forEach((m, i) => a.tone({
        freq: NOTE(m), to: NOTE(m) * 0.994, type: 'triangle', dur: 6.5, gain: 0.06, attack: 2.2, wait: i * 0.35,
      }));
    },
    defeat: a => {
      [[57, 60, 64], [55, 58, 62], [50, 53, 57, 62]].forEach((chord, i) => {
        const dur = i === 2 ? 3.4 : 1.2;
        for (const m of chord) a.tone({ freq: NOTE(m), type: 'triangle', dur, gain: 0.045, attack: 0.03, wait: i * 0.7 });
      });
    },
    // tons de Quindar das transmissões da Apollo
    radioIn: a => a.tone({ freq: 2525, dur: 0.25, gain: 0.02, attack: 0.003 }),
    radioOut: a => a.tone({ freq: 2475, dur: 0.25, gain: 0.016, attack: 0.003 }),
    shutter: a => {
      a.burst({ type: 'highpass', freq: 2200, dur: 0.03, gain: 0.12, bus: a.suit });
      a.burst({ type: 'bandpass', freq: 1400, q: 1, dur: 0.06, gain: 0.1, wait: 0.07, bus: a.suit });
    },
  };
  Audio.effects = Object.keys(EFFECTS);
  LUA.Audio = Audio;
})();
