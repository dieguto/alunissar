// PROTOTYPE - NOT FOR PRODUCTION
// Tudo o que existe na Lua do jogo, montado uma vez: relevo, camadas do desenho, nave, tripulação, sonda e
// bandeiras. Não sabe de missão nem de teclas; os modos é que mexem nele.
'use strict';

(function () {
  const LUA = window.LUA = window.LUA || {};
  const M = LUA.math, V = LUA.v3, Q = LUA.quat;
  // sonda torta, meio enterrada, com um painel caído ao lado
  const PROBE = { tilt: [0.7, 0.16, -0.2], sink: 0.1, panel: [2.7, 0.02, 1.5] };
  const NEAR_SHIP = 12, FLAGS_PER_FRAME = 6, LOOK_AROUND = 24 * M.DEG;

  class World {
    /**
     * Monta o mundo em fatias, para a barra de carregamento andar.
     * @param {HTMLCanvasElement} canvas @param {LUA.Audio} audio
     * @yields {[number, string, boolean?]} fração pronta, o que está sendo feito e se é só espera pela placa
     * @returns {World}
     */
    static *create(canvas, audio) {
      const gl = LUA.gl.context(canvas);
      if (!gl) throw new Error('WebGL2 indisponível');
      LUA.gl.warm(gl); // a placa compila os programas enquanto o relevo é calculado aqui
      const terrain = new LUA.Terrain({ seed: CONFIG.seed, tune: LUA.tune, landforms: CONFIG.landforms });
      for (const k of terrain.build()) yield [k * 0.6, 'Peneirando a poeira lunar'];
      for (let k = 0; (k = LUA.gl.warmth(gl)) < 1;) yield [0.6 + 0.15 * k, 'Acendendo as estrelas', true];
      yield [0.75, 'Acendendo as estrelas'];
      const world = new World(new LUA.Renderer(canvas, terrain), terrain);
      yield [0.82, 'Espalhando pedras'];
      world.addLayers(audio);
      yield [0.88, 'Abastecendo a nave'];
      const lander = world.model(LUA.landerModel.build()), cockpit = world.model(LUA.landerModel.buildCockpit());
      yield [0.94, 'Vestindo o traje'];
      const suit = world.model(LUA.AstronautBody.build()), dog = world.model(LUA.RobotBody.build());
      yield [0.98, 'Acordando o Caramelo'];
      world.populate({ lander, cockpit, suit, dog, probe: world.model(LUA.probeModel.build()) });
      return world;
    }

    constructor(renderer, terrain) {
      Object.assign(this, {
        renderer,
        terrain,
        gl: renderer.gl,
        size: terrain.size,
        surface: new LUA.Surface(terrain),
        flags: [],
        marks: [],
        serial: 1,
        turn: 0,
      });
    }

    model(built) { return LUA.gl.model(this.gl, built); }

    addLayers(audio) {
      const { gl, renderer, terrain } = this;
      const clear = [
        { x: 0, z: 0, r: 48, max: 0.22 },
        ...CONFIG.sites.map(s => ({ x: s.x, z: s.z, r: 6, max: 0.12 })),
      ];
      this.rocks = new LUA.Rocks({
        seed: CONFIG.seed,
        terrain,
        landforms: CONFIG.landforms,
        clear,
        placed: CONFIG.boulders,
      });
      // as marcas precisam estar prontas antes do chão
      this.tracks = new LUA.Tracks(gl, renderer.ground, terrain.size);
      renderer.layers.unshift(this.tracks);
      renderer.add(new LUA.RockLayer(gl, this.rocks));
      renderer.add(new LUA.Flags(gl, renderer));
      this.dust = renderer.add(new LUA.Dust(gl, terrain, CONFIG.seed));
      renderer.add(new LUA.Plume(gl));
      this.fx = new LUA.Effects({ tracks: this.tracks, dust: this.dust, audio, surface: this.surface });
    }

    populate({ lander, cockpit, suit, dog, probe }) {
      const { surface, rocks, fx } = this, solids = self => (x, z, r) => this.solids(x, z, r, self);
      this.ship = new LUA.Ship({
        mesh: lander,
        cockpit,
        surface,
        rocks: { solids: (x, z, r) => this.fixed(x, z, r) },
        fx,
        earth: this.renderer.sky.earth,
      });
      this.astronaut = new LUA.Astronaut({
        surface,
        fx,
        solids: solids('astronaut'),
        object: { mesh: suit, dust: 0.55, dustTop: 0.8, glow: 3 },
      });
      this.robot = new LUA.Robot({
        surface,
        fx,
        solids: solids('robot'),
        object: { mesh: dog, dust: 0.5, dustTop: 0.35, glow: 3 },
      });
      this.showAstronaut = false;
      this.showCabin = false;

      const site = CONFIG.sites.find(s => s.id === 'sonda');
      const y = this.terrain.height(site.x, site.z) - PROBE.sink;
      const rig = new LUA.Rig(LUA.probeModel.BONES);
      const q = Q.euler(...PROBE.tilt);
      const [px, py, pz] = PROBE.panel;
      const ground = this.terrain.height(site.x + px, site.z + pz) - y + py;
      const back = Q.conj(q);
      rig.move('panel', Q.rotate(back, [px, ground, pz]))
        .rot('panel', Q.mul(back, Q.euler(1.1, 0.08, 0.12)))
        .solve(LUA.mat4.trs([site.x, y, site.z], q));
      this.probe = {
        at: [site.x, y, site.z],
        object: { mesh: probe, rig, dust: 0.8, dustTop: 0.5, glow: 0 },
        solid: { x: site.x, y: y + 0.8, z: site.z, r: 0.62 },
      };
      this.reset();
    }

    /** Lua limpa: sem bandeiras, pegadas nem pó no ar, só a marca do tombo da sonda. */
    reset() {
      this.flags = [];
      this.marks = [];
      this.dust.clear();
      this.tracks.clear();
      this.tracks.stamp('crater', this.probe.at[0] + 0.4, this.probe.at[2] + 0.2, 0, 0.9, 2.1);
    }

    // ---- o que barra o caminho ----------------------------------------------------------------------------
    /** Pedras e a sonda. */
    fixed(x, z, r) {
      const list = this.rocks.solids(x, z, r), p = this.probe && this.probe.solid;
      if (p && Math.hypot(p.x - x, p.z - z) < r + p.r + 0.5) list.push(p);
      return list;
    }

    solids(x, z, r, self) {
      const list = this.fixed(x, z, r);
      const ship = this.ship.lander;
      const other = self === 'astronaut' ? this.robot.out && this.robot : this.showAstronaut && this.astronaut;
      if (Math.hypot(ship.pos[0] - x, ship.pos[2] - z) < NEAR_SHIP) list.push(...ship.spheres());
      if (other) list.push(other.sphere());
      return list;
    }

    // ---- bandeiras ----------------------------------------------------------------------------------------
    /**
     * O que impede de fincar com o corpo virado para `yaw`: uma chave de LUA.text.deny, ou null se dá.
     * @param {LUA.Astronaut|LUA.Robot} actor
     */
    deny(actor, yaw = actor.yaw) {
      const [x, , z] = actor.spot(yaw), near = (a, r) => Math.hypot(a.x - x, a.z - z) < r;
      if (!actor.walker.grounded || actor.busy) return 'air';
      if (this.surface.onRamp(x, z)
        || this.surface.onRamp(actor.pos[0], actor.pos[2])
        || this.ship.lander.spheres().some(s => near(s, s.r + 0.3))) {
        return 'ship';
      }
      if (this.terrain.normal(x, z, 0.4)[1] < 0.8) return 'steep';
      if (this.flags.some(f => Math.hypot(f.pos[0] - x, f.pos[2] - z) < 0.8)) return 'flag';
      if (near(this.probe.solid, 1)) return 'probe';
      const stones = [...this.rocks.near(0, x, z, 6), ...this.rocks.near(1, x, z, 1), ...this.rocks.placed];
      return stones.some(s => near(s, s.r * 0.95)) ? 'rock' : null;
    }

    /** Rumo mais próximo do atual em que dá para fincar. Se em volta tudo estiver tomado, o próprio rumo atual. */
    clearing(actor) {
      for (let turn = 0; turn <= Math.PI; turn += LOOK_AROUND) {
        for (const yaw of [actor.yaw + turn, actor.yaw - turn]) if (!this.deny(actor, yaw)) return yaw;
      }
      return actor.yaw;
    }

    /** Põe a bandeira no mundo. Passando do limite, sai a mais velha que não marca um local. */
    addFlag(flag) {
      this.flags.push(flag);
      if (this.flags.length > LUA.tune.flag_limit) {
        const i = this.flags.findIndex(f => !f.site);
        if (i >= 0) this.flags.splice(i, 1);
      }
      return flag;
    }

    /** Bandeira que já estava de pé. */
    raise({ x, z, yaw, design, by, site }) {
      const flag = this.addFlag(
        new LUA.Flag({
          pos: [x, this.terrain.height(x, z), z],
          yaw,
          design: Math.min(design, LUA.flagDesigns.length - 1),
          seed: this.serial++,
          by,
          standing: true,
        })
      );
      flag.site = site;
      this.tracks.stamp('hole', x, z, 0, 0.8);
      return flag;
    }

    /** O jato do motor empurra e derruba o que está perto. @returns {number} quantas caíram agora */
    blowFlags() {
      const l = this.ship.lander, low = Math.max(l.altitude, 0), push = l.throttle * M.sat(1 - low / 32);
      let fallen = 0;
      for (const f of this.flags) {
        const d = [f.pos[0] - l.pos[0], 0, f.pos[2] - l.pos[2]];
        const far = Math.max(V.len(d), 1);
        const power = far < 70 ? push * 34 / (1 + (far / 8) ** 2) : 0;
        f.wind = power > 0.08 ? V.mul(d, power / far) : [0, 0, 0];
        if (power > 7 && f.knock(d)) fallen++;
      }
      return fallen;
    }

    // ---- quadro a quadro ----------------------------------------------------------------------------------
    update(dt, time, near) {
      this.dust.tick(time, near);
      const g = LUA.tune.gravity;
      this.ship.update(dt, g);
      this.waveFlags(dt, g);
      this.probe.object.glow = (time * 0.7) % 1 < 0.12 ? 1.5 : 0; // a luz da sonda ainda pisca
    }

    /** Move o pano das bandeiras acordadas. Se forem muitas elas se revezam, com o tempo acumulado de cada uma. */
    waveFlags(dt, gravity) {
      const awake = this.flags.filter(f => !f.asleep), turns = Math.ceil(awake.length / FLAGS_PER_FRAME);
      this.turn = (this.turn + 1) % Math.max(turns, 1);
      awake.forEach((f, i) => { if (i % turns === this.turn) f.update(dt * turns, gravity); });
      for (const f of this.flags) if (f.asleep) f.update(dt, gravity);
    }

    /** Objetos com ossos que aparecem agora. */
    objects() {
      const list = [this.ship.object, this.probe.object];
      if (this.showCabin) list.push(this.ship.cabin);
      if (this.showAstronaut) list.push(this.astronaut.object);
      if (this.robot.state !== 'stowed' || this.ship.bay > 0) list.push(this.robot.object);
      return list;
    }

    /** Quanto sol chega perto de um ponto, de 0 a 1. */
    daylight(p) {
      let sum = 0;
      for (const [dx, dz] of [[0, 0], [7, 0], [-7, 0], [0, 7], [0, -7]]) {
        const x = p[0] + dx, z = p[2] + dz;
        sum += this.terrain.sunlight(x, this.terrain.height(x, z) + 0.6, z);
      }
      return sum / 5;
    }
  }

  LUA.World = World;
})();
