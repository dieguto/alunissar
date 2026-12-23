// PROTOTYPE - NOT FOR PRODUCTION
// Vitrine do que o astronauta faz: mortais, quedas, levantar e tudo o que envolve a bandeira dos outros, com o ator
// de verdade e um roteiro de teclas; e as seis nações lado a lado.
//   ?model=stunts&play=back&nation=0&t=segundos   roteiros em SCRIPTS
//   ?model=nations   naves atrás, trajes na frente e a bandeira de cada um
'use strict';

(function () {
  const LUA = window.LUA, { DEG } = LUA.math;
  const silent = () => { };
  const FX = {
    jump: silent, landing: silent, footfall: silent, thud: silent, whirl: silent, drive: silent, unfurl: silent,
    uproot: silent, audio: { play: silent },
  };
  const go = (from, to) => t => t >= from && t < to;
  const any = (...tests) => t => tests.some(f => f(t));

  const SUN = [0.98, 0.2, 0];

  /**
   * Cada roteiro: quando segura cada coisa, um tranco, se houver, e a bandeira: 'front' de pé à frente, 'down' caída à
   * frente, 'back' já nas costas. `acts` são ações num instante. foe: outro astronauta à frente, a `gap` metros e virado
   * para `face` (rad), ou o Caramelo.
   */
  const SCRIPTS = {
    run: { walk: go(0, 5), run: true },
    back: { jump: any(go(0.2, 0.85), go(1.1, 1.2)), stick: t => t > 1 && t < 1.3 ? [0, 1] : [0, 0] },
    front: { jump: any(go(0.2, 0.85), go(1.1, 1.2)), stick: t => t > 1 && t < 1.3 ? [0, -1] : [0, 0] },
    double: { jump: any(go(0.2, 0.85), go(1.0, 3.35)), stick: t => t > 0.95 && t < 1.3 ? [0, 1] : [0, 0] },
    running: { walk: go(0, 6), run: true, jump: any(go(2.6, 3.4), go(3.75, 3.85)) },
    crash: { jump: any(go(0.2, 0.85), go(1.1, 9)), stick: t => t > 1 && t < 1.3 ? [0, -1] : [0, 0], up: 7 },
    tackle: { walk: go(0, 3), run: true, push: { at: 3, vel: [1.6, 0.6, -3], spin: [-2, 0.4, 0.6] }, up: 7 },
    shove: { push: { at: 0.6, vel: [0, 0.7, 2.2], spin: [2, 0, 0.3] }, up: 5 },
    side: { push: { at: 0.6, vel: [2, 0.6, 0], spin: [0.2, 0.3, -2.2] }, up: 5 },
    pull: { flag: 'front', acts: [[0.3, (man, flag) => man.uproot(flag)]], walk: go(2.2, 9), run: true },
    lift: { flag: 'down', acts: [[0.3, (man, flag) => man.lift(flag)]], walk: go(1.6, 9) },
    carry: { flag: 'back', walk: go(0.2, 9), run: true },
    stroll: { flag: 'back', walk: go(0.2, 9) },
    stand: { flag: 'back' },
    carryback: { flag: 'back', jump: any(go(0.2, 0.85), go(1.1, 1.2)), stick: t => t > 1 && t < 1.3 ? [0, 1] : [0, 0] },
    replant: { flag: 'back', acts: [[0.8, man => man.replant(SUN)]] },
    plant: { acts: [[0.3, (man, flag, p) => man.plant(p.design || 0, 3, SUN)]] },
    lose: { flag: 'back', walk: go(0, 3), run: true, push: { at: 3, vel: [1.6, 0.6, -3], spin: [-2, 0.4, 0.6] }, up: 7 },
    push: { walk: go(0, 9), run: true, acts: [[2, man => man.shove()]] },
    cheer: { acts: [[0.2, man => man.cheer()]] },
    face: { foe: { gap: 1.15, face: Math.PI }, acts: [[0.3, (man, flag, p, foe) => man.push(foe)]] },
    behind: { foe: { gap: 1.15, face: 0 }, acts: [[0.3, (man, flag, p, foe) => man.push(foe)]] },
    charge: { foe: { gap: 11, face: Math.PI }, walk: go(0, 9), run: true, acts: [[3.12, (man, flag, p, foe) => man.push(foe)]] },
    dog: { foe: { gap: 1.05, face: 0, dog: true }, acts: [[0.3, (man, flag, p, foe) => man.push(foe)]] },
    miss: { acts: [[0.3, man => man.push()]] },
    aim: { flag: 'back', acts: [[0.3, man => man.aim()]] },
    toss: { flag: 'back', acts: [[0.3, man => man.aim()], [1.3, man => man.hurl()]] },
    dash: { flag: 'back', walk: go(0, 9), run: true, acts: [[2, man => man.aim()], [3, man => man.hurl()]] },
  };

  LUA.showcase = LUA.showcase || {};
  LUA.showcase.stunts = stage => {
    const { terrain } = stage;
    const surface = {
      terrain, ramp: null, height: (x, z) => terrain.height(x, z), normal: (x, z, r) => terrain.normal(x, z, r),
      onRamp: () => false,
    };
    const object = { mesh: LUA.gl.model(stage.gl, LUA.AstronautBody.build()), rig: null, dust: 0.55, dustTop: 0.8, glow: 3 };
    if (LUA.Flags) stage.renderer.add(new LUA.Flags(stage.gl, stage.renderer));
    const other = { ...object }, pet = { mesh: LUA.gl.model(stage.gl, LUA.RobotBody.build()), rig: null, dust: 0.5, dustTop: 0.35, glow: 3 };
    /** Quem está à frente, ou null. */
    const rival = (foe, x, z) => {
      if (!foe) return null;
      const who = new (foe.dog ? LUA.Robot : LUA.Astronaut)({ surface, solids: () => [], fx: FX, object: foe.dog ? pet : other });
      Object.assign(who, foe.dog ? { state: 'free', fold: 0 } : {});
      other.team = LUA.nationLook && LUA.nationLook(CONFIG.nations[1], 'suit');
      return who.place(x, z - foe.gap, foe.face);
    };
    const extra = { flags: [] };
    return {
      objects: [object],
      extra,
      /** Refaz o roteiro do começo até t. */
      update(t, p) {
        const plan = SCRIPTS[p.play || 'back'];
        const man = new LUA.Astronaut({ surface, solids: () => [], fx: FX, object }).place(p.x0 || 0, p.z0 || 0, (p.face || 0) * DEG);
        const dt = 1 / 60, nation = CONFIG.nations[p.nation || 0], flags = [];
        object.team = LUA.nationLook && LUA.nationLook(nation, 'suit');
        if (plan.flag) {
          const pos = man.spot();
          const flag = new LUA.Flag({ pos, yaw: 0.4, design: p.design || 0, seed: 5, standing: true });
          flags.push(flag);
          if (plan.flag === 'back') man.receive(flag);
          if (plan.flag === 'down') {
            flag.knock([0.8, 0, -0.6]);
            for (let k = 0; k < 6; k += dt) flag.update(dt, LUA.tune.gravity);
          }
        }
        const foe = rival(plan.foe, p.x0 || 0, p.z0 || 0), acts = (plan.acts || []).slice();
        stage.objects = foe ? [object, foe.object] : [object];
        for (let now = 0; now < t; now += dt) {
          while (acts.length && now >= acts[0][0]) acts.shift()[1](man, flags[0], p, foe);
          if (man.flag && !flags.includes(man.flag)) flags.push(man.flag);
          const walking = plan.walk && plan.walk(now);
          const stick = plan.stick ? plan.stick(now) : walking ? [0, -1] : [0, 0];
          const press = plan.jump && plan.jump(now) || plan.up && now > plan.up && now < plan.up + 0.1;
          if (plan.push && Math.abs(now - plan.push.at) < dt / 2) man.fall({ ...plan.push, why: 'tackle' });
          man.update(dt, { move: stick, run: !!plan.run && walking, jump: !!press }, LUA.tune.gravity);
          if (foe) {
            if (man.pushing && LUA.push.reaches(man, foe)) LUA.push.strike(man, foe);
            if (foe.live) foe.live(dt, { target: foe.pos }, LUA.tune.gravity); else foe.update(dt, LUA.still, LUA.tune.gravity);
            foe.object.rig = foe.body.rig;
          }
          for (const f of flags) f.update(dt, LUA.tune.gravity);
        }
        extra.flags = flags;
        stage.man = man;
        object.rig = man.body.rig;
        const middle = who => LUA.v3.add(who.body.root.p, LUA.quat.rotate(who.body.root.q, [0, 0.95, 0]));
        const c = foe && foe.body.root ? LUA.v3.lerp(middle(man), middle(foe), 0.5) : middle(man);
        p.x = c[0];
        p.z = c[2];
        p.y = Math.max(p.low || 0.7, c[1] - terrain.height(c[0], c[2]));
      },
    };
  };

  LUA.showcase.nations = stage => {
    const { terrain } = stage, { nations } = CONFIG;
    const hull = LUA.gl.model(stage.gl, LUA.landerModel.build()), suit = LUA.gl.model(stage.gl, LUA.AstronautBody.build());
    const ground = (x, z) => terrain.height(x, z), extra = { flags: [] };
    stage.renderer.add(new LUA.Flags(stage.gl, stage.renderer));
    const objects = nations.flatMap((nation, i) => {
      const x = (i - (nations.length - 1) / 2) * 11, rig = new LUA.Rig(LUA.landerModel.BONES);
      LUA.landerModel.pose(rig, { hatch: 1, bay: 0, legs: [0, 0, 0, 0], probes: 0 })
        .solve(LUA.mat4.trs([x, ground(x, 0) + 3.25, 0], LUA.quat.y(Math.PI)));
      const walker = new LUA.Walker({ terrain, spec: LUA.astronautSpec() }).place(x - 0.6, 9, 0.35);
      const body = new LUA.AstronautBody(ground);
      for (let k = 0; k < 30; k++) body.update(1 / 60, { ...walker, yawRate: 0, action: null, look: { yaw: 0, pitch: 0 } });
      extra.flags.push(new LUA.Flag({
        pos: [x + 0.5, ground(x + 0.5, 9), 9], yaw: 0, design: LUA.nationFlag(nation), seed: 3 + i, standing: true,
      }));
      for (let k = 0; k < 300; k++) extra.flags[i].update(1 / 60, LUA.tune.gravity);
      return [
        { mesh: hull, rig, dust: 0.3, dustTop: 2, glow: 3, team: LUA.nationLook(nation, 'ship') },
        { mesh: suit, rig: body.rig, dust: 0.55, dustTop: 0.8, glow: 3, team: LUA.nationLook(nation, 'suit') },
      ];
    });
    return { objects, extra, update() { } };
  };
})();
