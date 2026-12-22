// PROTOTYPE - NOT FOR PRODUCTION
// Quem anda: junta a física (Walker), o corpo animado e os efeitos, e conhece o gesto de fincar bandeira.
// O astronauta e o robô são o mesmo tipo de ator com números e corpos diferentes; o robô ainda sabe sair do
// porão sozinho e seguir o astronauta quando ninguém o controla.
'use strict';

(function () {
  const LUA = window.LUA = window.LUA || {};
  const M = LUA.math;
  const V = LUA.v3;
  const Q = LUA.quat;
  const { clamp, sat, DEG } = M;
  const STILL = { move: [0, 0], run: false, jump: false };

  class Actor {
    /**
     * @param {{surface: LUA.Surface, solids: Function, fx: LUA.Effects, body: object, spec: object, object: object,
     * kind: 'astronaut'|'robot', print: string, reach: number}} o
     *   print: nome do carimbo da pegada · reach: a que distância à frente fica o mastro (m)
     */
    constructor({ surface, solids, fx, body, spec, object, kind, print, reach }) {
      Object.assign(this, { surface, fx, body, object, kind, print, reach });
      this.walker = new LUA.Walker({ terrain: surface, spec, solids });
      this.flag = null;
      this.gesture = null;
      this.effort = 0;
      this.lamp = false;
      this.active = false;
      this.looking = { yaw: 0, pitch: 0 };
      object.rig = body.rig;
      this.headBones = body.rig.mask(...(kind === 'robot' ? ['neck', 'head', 'eyes'] : ['head']));
    }

    get pos() { return this.walker.pos; }
    get yaw() { return this.walker.yaw; }
    get ahead() { return this.toward(this.yaw); }
    get busy() { return !!this.flag; }
    toward(yaw) { return Q.rotate(Q.y(yaw), [0, 0, -1]); }

    place(x, z, yaw) {
      this.walker.place(x, z, yaw);
      this.body.reset();
      this.flag = null;
      this.gesture = null;
      this.effort = 0;
      this.animate(1 / 60);
      return this;
    }

    // ---- bandeira ----------------------------------------------------------------------------------------
    /** Onde o mastro entraria com o corpo virado para `yaw`. */
    spot(yaw = this.yaw) {
      const p = V.mad(this.pos, this.toward(yaw), this.reach);
      return [p[0], this.surface.terrain.height(p[0], p[2]), p[2]];
    }

    /**
     * Começa a fincar. A vareta gira até ±35° para o pano pegar sol do lado de quem finca.
     * @param {number} design índice em LUA.flagDesigns @param {number} seed @param {number[]} sun direção do Sol
     * @returns {LUA.Flag} a bandeira nova, já no mundo e ainda dobrada
     */
    plant(design, seed, sun) {
      const facing = turn => {
        const n = Q.rotate(Q.y(this.yaw + turn), [0, 0, 1]);
        return n[0] * sun[0] + n[2] * sun[2];
      };
      let turn = 0;
      for (let a = -35; a <= 35; a += 5) if (facing(a * DEG) > facing(turn)) turn = a * DEG;
      this.flag = new LUA.Flag({ pos: this.spot(), yaw: this.yaw + turn, design, seed, by: this.kind });
      this.pushes = 0;
      this.opened = false;
      this.gesture = null;
      return this.flag;
    }

    /**
     * Acompanha o gesto: um baque a cada empurrão e o farfalhar quando a vareta abre.
     * @returns {LUA.Flag|null} a bandeira, no quadro em que o gesto termina
     */
    follow() {
      const f = this.flag;
      if (!f) return null;
      if (f.pushes > this.pushes) {
        this.pushes = f.pushes;
        this.fx.drive(f.pos);
      }
      if (!this.opened && f.swing() > 0.05) {
        this.opened = true;
        this.fx.audio.play('unfurl');
      }
      if (!f.done) return null;
      this.flag = null;
      return f;
    }

    // ---- quadro a quadro ---------------------------------------------------------------------------------
    /**
     * @param {number} dt
     * @param {{move: number[], run: boolean, jump: boolean, face?: number}} command
     * @param {number} gravity
     * @returns {LUA.Flag|null} bandeira que acabou de ficar de pé
     */
    update(dt, command, gravity) {
      const w = this.walker, planted = this.follow(), before = w.leapt;
      w.update(dt, this.busy ? STILL : command, gravity);
      if (w.leapt && !before) this.fx.jump(this.print, w.pos, w.vel);
      if (w.impact) this.fx.landing(this.print, w.pos, w.impact, w.vel);
      this.effort = M.damp(
        this.effort, sat(w.speed / w.spec.run) * 0.9 + (w.grounded ? 0 : 0.1), w.speed > 2 ? 0.12 : 0.07, dt
      );
      if (this.gesture) {
        this.gesture.t += dt / this.gesture.time;
        if (this.gesture.t >= 1 || w.speed > 0.5) this.gesture = null;
      }
      this.animate(dt);
      return planted;
    }

    /** Só o corpo, sem física: a escada e a tela de título usam direto. */
    animate(dt, action = null) {
      const w = this.walker, f = this.flag;
      const doing = action || (f ? { type: 'plant', t: f.progress, grips: f.grips() } : this.gesture);
      const steps = this.body.update(dt, {
        ...w,
        yawRate: w.yawRate,
        look: this.looking,
        effort: this.effort,
        action: doing,
        ...this.mood(),
      });
      for (const s of steps) this.fx.footfall(this.print, s, w.vel);
    }

    mood() { return {}; }

    /** Vira a cabeça para um ponto do mundo, até onde o pescoço deixa. */
    lookAt(p) {
      const d = V.sub(p, this.body.head().pos);
      this.looking = {
        yaw: clamp(M.angle(this.yaw, Math.atan2(-d[0], -d[2])), -1.2, 1.2),
        pitch: clamp(Math.atan2(d[1], Math.hypot(d[0], d[2])), -0.7, 0.7),
      };
    }

    lookAhead() { this.looking = { yaw: 0, pitch: 0 }; }

    /** Em primeira pessoa a câmera fica no lugar da cabeça: só ela some, e a sombra continua inteira. */
    behindEyes(on) { this.object.skip = on ? this.headBones : 0; }

    /** Farol da cabeça, para a lista de lanternas da cena. */
    beam() {
      const h = this.body.head();
      return {
        pos: V.mad(h.pos, h.fwd, 0.16),
        dir: h.fwd,
        cos: Math.cos(30 * DEG),
        reach: 52,
        soft: 26,
        color: this.kind === 'robot' ? [74, 80, 90] : [78, 71, 60],
      };
    }

    /** Esfera que os outros não atravessam. */
    sphere() {
      const s = this.walker.spec;
      return { x: this.pos[0], y: this.pos[1] + s.height * 0.5, z: this.pos[2], r: s.radius * 0.9 };
    }
  }

  class Astronaut extends Actor {
    constructor(o) {
      super({
        ...o,
        body: new LUA.AstronautBody((x, z) => o.surface.height(x, z)),
        spec: LUA.astronautSpec(),
        kind: 'astronaut',
        print: 'boot',
        reach: 0.44,
      });
    }

    wave() {
      if (!this.busy && this.walker.grounded) this.gesture = { type: 'wave', t: 0, time: 3 };
    }
  }

  class Robot extends Actor {
    constructor(o) {
      super({
        ...o,
        body: new LUA.RobotBody((x, z) => o.surface.height(x, z)),
        spec: LUA.robotSpec(),
        kind: 'robot',
        print: 'paw',
        reach: 0.92,
      });
      this.state = 'stowed';
      this.fold = 1;
      this.idle = 0;
      this.stuck = 0;
      this.happy = 0;
      this.solidsOut = this.walker.solids;
    }

    get out() { return this.state === 'free'; }

    /** Guarda no porão. @param {number[]} at piso do porão, no mundo @param {number} yaw direção da saída */
    stow(at, yaw) {
      this.state = 'stowed';
      this.fold = 1;
      this.idle = 0;
      this.home = { at, yaw };
      this.walker.place(at[0], at[2], yaw);
      this.walker.pos[1] = at[1];
      this.body.reset();
      this.flag = null;
      this.animate(1 / 60);
    }

    /** Acorda, levanta e desce a rampa sozinho. */
    leave() {
      if (this.state !== 'stowed') return;
      this.state = 'waking';
      this.walker.solids = () => [];
      this.fx.audio.play('robotOn');
    }

    bark() {
      this.fx.audio.play('bark');
      this.happy = 2.2;
    }

    mood() {
      return {
        fold: this.fold,
        flags: this.flag ? 5 : 6,
        mood: this.happy > 0 ? 'happy' : this.idle > 3.5 ? 'rest' : undefined,
      };
    }

    /** Comando de quem ainda está saindo do porão. */
    exit(dt) {
      this.fold = Math.max(0, this.fold - dt / 1.1);
      const r = this.surface.ramp;
      if (!r || this.fold > 0.15) return STILL;
      const along = (this.pos[0] - r.hinge[0]) * r.dir[0] + (this.pos[2] - r.hinge[2]) * r.dir[1];
      if (along > r.run + 1.5) {
        this.state = 'free';
        this.walker.solids = this.solidsOut;
        return STILL;
      }
      return { move: V.mul(r.dir, 0.62), run: false, jump: false, face: this.home.yaw };
    }

    /** Comando de quem segue o astronauta: chega perto, para, e senta depois de um tempo. @param {number[]} target */
    heel(dt, target) {
      const dx = target[0] - this.pos[0];
      const dz = target[2] - this.pos[2];
      const far = Math.hypot(dx, dz);
      const near = LUA.tune.robot_follow;
      const moving = this.walker.speed > 0.3;
      if (far < (moving ? near * 0.8 : near * 1.5)) {
        this.stuck = 0;
        return STILL;
      }
      // parado querendo andar: tem pedra na frente, contorna
      this.stuck = moving ? Math.max(0, this.stuck - dt) : this.stuck + dt;
      const side = this.stuck > 0.4 ? 1.1 : 0;
      const a = Math.atan2(dz, dx) + side;
      const pace = clamp((far - near * 0.6) / 4, 0.35, 1);
      if (this.stuck > 1.6) this.stuck = 0;
      return { move: [Math.cos(a) * pace, Math.sin(a) * pace], run: far > near * 3, jump: false };
    }

    /** @param {{command?: object, target?: number[]}} o comando de quem joga, ou o ponto a seguir */
    live(dt, { command, target }, gravity) {
      this.happy = Math.max(0, this.happy - dt);
      if (this.state === 'stowed') {
        this.animate(dt);
        return null;
      }
      const order = this.state === 'waking' ? this.exit(dt) : command || (target ? this.heel(dt, target) : STILL);
      this.idle = this.walker.speed > 0.1 || this.busy || command && Math.hypot(...command.move) > 0
        ? 0
        : this.idle + dt;
      return this.update(dt, order, gravity);
    }
  }

  LUA.Astronaut = Astronaut;
  LUA.Robot = Robot;
})();
