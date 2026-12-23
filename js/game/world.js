// PROTOTYPE - NOT FOR PRODUCTION
// Tudo o que existe na Lua do jogo, montado uma vez: relevo, camadas do desenho, nave, tripulação, jipe, sonda e
// bandeiras, mais as naves e os astronautas das outras nações quando há partida. Não sabe de missão, de regras nem
// de teclas; os modos é que mexem nele.
'use strict';

(function () {
  const LUA = window.LUA = window.LUA || {};
  const M = LUA.math, V = LUA.v3, Q = LUA.quat;
  // sonda torta, meio enterrada, com um painel caído ao lado
  const PROBE = { tilt: [0.7, 0.16, -0.2], sink: 0.1, panel: [2.7, 0.02, 1.5] };
  const NEAR_SHIP = 12, FLAGS_PER_FRAME = 6, LOOK_AROUND = 24 * M.DEG;
  const POLE = { r: 0.28, y: 0.5 }; // m: um mastro de pé, para o jipe. Grosso o bastante para não passar entre as rodas dele
  const STIFF = 75; // m: daqui para longe não se vê o pano mexer: uma bandeira tem 16 pixels de largura
  // quem passa entre a câmera e quem ela segue: m da linha de visada até onde some, até onde volta a aparecer inteiro,
  // e que parte do corpo some
  const VEIL = { in: 0.45, out: 1, most: 0.84 };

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
      yield [0.965, 'Montando o jipe'];
      const jeep = world.model(LUA.RoverBody.build());
      yield [0.98, 'Acordando o Caramelo'];
      world.populate({ lander, cockpit, suit, dog, jeep, probe: world.model(LUA.probeModel.build()) });
      yield [0.99, 'Dobrando as bandeiras'];
      for (const design of LUA.flagDesigns.keys()) LUA.Flag.fold(design);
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
        /** Bandeiras que o jato de uma nave derrubou no último quadro. */
        knocked: [],
        marks: [],
        rivals: [],
        crews: [],
        serial: 1,
        turn: 0,
      });
    }

    model(built) { return LUA.gl.model(this.gl, built); }

    /** As pedras deste relevo, com a zona de pouso e os locais varridos. @param {LUA.Terrain} terrain */
    static rocks(terrain) {
      const clear = [
        { x: 0, z: 0, r: 48, max: 0.22 },
        ...CONFIG.sites.map(s => ({ x: s.x, z: s.z, r: 6, max: 0.12 })),
      ];
      return new LUA.Rocks({
        seed: CONFIG.seed,
        terrain,
        landforms: CONFIG.landforms,
        clear,
        placed: CONFIG.boulders,
      });
    }

    addLayers(audio) {
      const { gl, renderer, terrain } = this;
      this.rocks = World.rocks(terrain);
      // as marcas precisam estar prontas antes do chão
      this.tracks = new LUA.Tracks(gl, renderer.ground, terrain.size);
      renderer.layers.unshift(this.tracks);
      renderer.add(new LUA.RockLayer(gl, this.rocks));
      renderer.add(new LUA.Flags(gl, renderer));
      this.dust = renderer.add(new LUA.Dust(gl, terrain, CONFIG.seed));
      renderer.add(new LUA.Plume(gl));
      renderer.add(new LUA.Flares(gl));
      this.fx = new LUA.Effects({ tracks: this.tracks, dust: this.dust, audio, surface: this.surface });
    }

    /** Nave e astronauta de uma nação. */
    crew(nation) {
      const { surface, fx, meshes } = this;
      const ship = new LUA.Ship({
        mesh: meshes.lander,
        cockpit: meshes.cockpit,
        surface,
        rocks: { solids: (x, z, r) => this.fixed(x, z, r) },
        fx,
        earth: this.renderer.sky.earth,
        team: LUA.nationLook(nation, 'ship'),
      });
      const astronaut = new LUA.Astronaut({
        surface,
        fx,
        solids: (x, z, r) => this.solids(x, z, r, astronaut),
        walls: (x, z, r) => [
          ...this.fixed(x, z, r), ...this.hulls(x, z, r + NEAR_SHIP), ...(this.jeep.out && !this.jeep.driver ? this.jeep.spheres() : []),
        ],
        object: { mesh: meshes.suit, dust: 0.55, dustTop: 0.8, glow: 3, team: LUA.nationLook(nation, 'suit'), size: 1.6 },
      });
      return { nation, ship, astronaut, out: false };
    }

    /** As outras nações desta partida. As equipes ficam guardadas de uma partida para outra. */
    invite(nations) {
      this.rivals = nations.map((nation, i) => {
        if (!this.crews[i] || this.crews[i].nation !== nation) this.crews[i] = this.crew(nation);
        const crew = this.crews[i];
        crew.ship.reset();
        crew.out = false;
        return crew;
      });
      return this.rivals;
    }

    get ships() { return [this.ship, ...this.rivals.map(r => r.ship)]; }

    /** Quem está do lado de fora agora. */
    get people() {
      return [
        this.showAstronaut && this.astronaut, this.robot.out && this.robot, ...this.rivals.map(r => r.out && r.astronaut),
      ].filter(Boolean);
    }

    populate({ lander, cockpit, suit, dog, jeep, probe }) {
      const { surface, fx } = this;
      this.meshes = { lander, cockpit, suit };
      /** Quem joga. */
      this.home = this.crew(CONFIG.nations[0]);
      this.ship = this.home.ship;
      this.astronaut = this.home.astronaut;
      this.robot = new LUA.Robot({
        surface,
        fx,
        solids: (x, z, r) => this.solids(x, z, r, this.robot),
        object: { mesh: dog, dust: 0.5, dustTop: 0.35, glow: 3, size: 1.3 },
      });
      this.jeep = new LUA.Jeep({
        surface,
        fx,
        solids: (x, z, r) => [...this.fixed(x, z, r), ...this.hulls(x, z, NEAR_SHIP), ...this.poles(x, z, r)],
        earth: this.renderer.sky.earth,
        object: { mesh: jeep, dust: 0.75, dustTop: 0.9, glow: 0.12, size: 2.6 },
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
        object: { mesh: probe, rig, dust: 0.8, dustTop: 0.5, glow: 0, size: 5 },
        solid: { x: site.x, y: y + 0.8, z: site.z, r: 0.62 },
      };
      this.reset();
    }

    /** Lua limpa: sem bandeiras, visitas, pegadas nem pó no ar, só a marca do tombo da sonda. */
    reset() {
      this.flags = [];
      this.knocked = [];
      this.rivals = [];
      this.marks = [];
      this.jeep.stow();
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
      const list = this.fixed(x, z, r), { jeep } = this;
      list.push(...this.hulls(x, z, NEAR_SHIP));
      if (jeep.out && Math.hypot(jeep.pos[0] - x, jeep.pos[2] - z) < r + 3) list.push(...jeep.spheres());
      for (const who of this.people) {
        if (who !== self && !who.ride && Math.hypot(who.pos[0] - x, who.pos[2] - z) < r + 2) list.push(who.sphere());
      }
      return list;
    }

    /** Cascos das naves a até `r` metros. */
    hulls(x, z, r) {
      const list = [];
      for (const { lander: l } of this.ships) {
        if (Math.hypot(l.pos[0] - x, l.pos[2] - z) < r) list.push(...l.spheres());
      }
      return list;
    }

    /** Mastros de pé a até `r` metros: quem anda passa por eles, o jipe não. */
    poles(x, z, r) {
      return this.flags.filter(f => f.standing && Math.hypot(f.foot[0] - x, f.foot[2] - z) < r + POLE.r)
        .map(({ foot }) => ({ x: foot[0], y: foot[1] + POLE.y, z: foot[2], r: POLE.r }));
    }

    /**
     * O lugar mais plano e sem pedra a até `reach` metros de (x, z).
     * @param {(x: number, z: number) => boolean} [fits] o que mais ele precisa ter
     * @returns {number[]} [x, z]
     */
    flattest(x, z, reach, fits = () => true) {
      let best = null;
      for (let r = 0; r <= reach + 1e-6; r += reach / 7) for (let a = 0; a < (r ? 10 : 1); a++) {
        const px = x + r * Math.cos(a * M.TAU / 10), pz = z + r * Math.sin(a * M.TAU / 10);
        const score = this.terrain.normal(px, pz, 4.5)[1] - r * 0.0006 - Math.max(0, this.bump(px, pz)) * 0.05
          - (this.fixed(px, pz, 6).length ? 1 : 0) - (fits(px, pz) ? 0 : 2);
        if (!best || score > best.score) best = { score, x: px, z: pz };
      }
      return [best.x, best.z];
    }

    /** Quanto o chão sobe entre as pernas de uma nave pousada aqui (m): calombo encosta na barriga dela. */
    bump(x, z) {
      const { terrain } = this, r = 4;
      const around = [[r, 0], [-r, 0], [0, r], [0, -r]].reduce((s, [a, b]) => s + terrain.height(x + a, z + b), 0) / 4;
      return terrain.height(x, z) - around;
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
        || this.hulls(x, z, NEAR_SHIP).some(s => near(s, s.r + 0.3))) {
        return 'ship';
      }
      if (this.terrain.normal(x, z, 0.4)[1] < 0.8) return 'steep';
      if (this.flags.some(f => !f.held && !f.flight && Math.hypot(f.pos[0] - x, f.pos[2] - z) < 0.8)) return 'flag';
      if (near(this.probe.solid, 1)) return 'probe';
      const jeep = this.jeep.out && this.jeep.toward([x, actor.pos[1], z]);
      if (jeep && jeep.far < 0.5) return 'jeep';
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

    /** O jato dos motores empurra e derruba o que está perto. @returns {LUA.Flag[]} as que caíram agora */
    blowFlags() {
      const jets = this.ships.map(({ lander: l }) => ({
        at: l.pos, push: l.throttle * M.sat(1 - Math.max(l.altitude, 0) / 32),
      })).filter(j => j.push > 0);
      return this.flags.filter(f => {
        f.wind = [0, 0, 0];
        for (const { at, push } of jets) {
          const d = [f.pos[0] - at[0], 0, f.pos[2] - at[2]];
          const far = Math.max(V.len(d), 1);
          const power = far < 70 ? push * 34 / (1 + (far / 8) ** 2) : 0;
          if (power > 0.08) f.wind = V.mad(f.wind, d, power / far);
          if (power > 7 && f.knock(d)) return true;
        }
        return false;
      });
    }

    // ---- quadro a quadro ----------------------------------------------------------------------------------
    update(dt, time, near) {
      this.dust.tick(time, near);
      this.fx.tick(dt);
      const g = LUA.tune.gravity;
      for (const s of this.ships) s.update(dt, g);
      this.knocked = this.blowFlags();
      this.waveFlags(dt, g, near);
      this.probe.object.glow = (time * 0.7) % 1 < 0.12 ? 1.5 : 0; // a luz da sonda ainda pisca
    }

    /**
     * Move o pano das bandeiras acordadas. As que alguém tem na mão andam em todo quadro; as outras, se forem muitas,
     * se revezam, com o tempo acumulado de cada uma. Longe de `near` ninguém vê o pano mexer, e ele não gasta conta.
     */
    waveFlags(dt, gravity, near) {
      const waving = [], ground = (x, z) => this.surface.height(x, z);
      for (const f of this.flags) {
        const handled = f.held || f.flight || f.tug || f.glide || !f.done, far = near && V.dist(f.pos, near) > STIFF;
        if (handled && far) f.drag(dt, gravity, ground);
        else if (handled || f.asleep) f.update(dt, gravity, ground);
        else if (!far || !f.calm()) waving.push(f);
        if (f.struck) {
          this.fx.stab(f.struck, f.standing);
          f.struck = null;
        }
      }
      const turns = Math.ceil(waving.length / FLAGS_PER_FRAME);
      this.turn = (this.turn + 1) % Math.max(turns, 1);
      waving.forEach((f, i) => { if (i % turns === this.turn) f.update(dt * turns, gravity, ground); });
    }

    /**
     * Quanto esconder de um corpo para ele não tapar a vista.
     * @param {number[]} p os pés dele @param {number} tall m @param {number[]} eye a câmera @param {number[]} at o que
     * ela segue
     */
    static veil([x, y, z], tall, eye, at) {
      const way = V.sub(at, eye), long = V.len(way), k = V.dot(V.sub([x, at[1], z], eye), way) / (long * long);
      if (k > 1) return 0;
      const on = V.mad(eye, way, Math.max(k, 0)), off = V.dist(on, [x, M.clamp(on[1], y + 0.3, y + tall), z]);
      return VEIL.most * (1 - M.smooth(VEIL.in, VEIL.out, off)) * M.smooth(0.35, 0.8, (1 - k) * long);
    }

    /**
     * Objetos com ossos que aparecem agora.
     * @param {{eye: number[], at: number[], who: LUA.Astronaut|LUA.Robot}|null} [sight] linha de visada que ninguém,
     * fora `who`, deve tapar: quem fica no meio aparece pontilhado
     */
    objects(sight = null) {
      for (const p of this.people) {
        const hide = sight && p !== sight.who ? World.veil(p.pos, p.walker.spec.height, sight.eye, sight.at) : 0;
        p.object.veil = hide;
        if (p.load) p.load.veil = hide;
      }
      const list = [...this.ships.map(s => s.object), this.probe.object];
      if (this.showCabin) list.push(this.ship.cabin);
      if (this.showAstronaut) list.push(this.astronaut.object);
      for (const r of this.rivals) if (r.out) list.push(r.astronaut.object);
      if (this.robot.state !== 'stowed' || this.ship.bay > 0) list.push(this.robot.object);
      if (this.jeep.out) list.push(this.jeep.object);
      return list;
    }

    /** Quem está do lado de fora com o farol aceso, do mais perto de `p` para o mais longe. */
    lit(p) {
      return this.people.filter(who => who.lamp).sort((a, b) => V.dist(a.pos, p) - V.dist(b.pos, p));
    }

    /** Chamas de todas as naves. */
    flames() { return this.ships.flatMap(s => s.flames()); }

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
