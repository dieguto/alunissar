// PROTOTYPE - NOT FOR PRODUCTION
// O mundo inteiro sem placa de vídeo, para os testes do pique-bandeira: relevo, pedras, naves, corpos e bandeiras de
// verdade; só o desenho e o som não fazem nada.
'use strict';
const load = require('./load.js');

const LUA = load(
  'js/world/terrain.js', 'js/world/rocks.js', 'js/world/surface.js', 'js/world/eclipse.js', 'js/render/renderer.js',
  'js/actors/flag-designs.js', 'js/actors/nations.js', 'js/actors/foot.js', 'js/actors/walker.js',
  'js/actors/lander-model.js', 'js/actors/astronaut-model.js', 'js/actors/flip.js', 'js/actors/rigid.js', 'js/actors/tumble.js',
  'js/actors/rover.js', 'js/actors/rover-model.js', 'js/actors/ride.js', 'js/actors/jeep.js', 'js/actors/astronaut-stunts.js', 'js/actors/robot-model.js', 'js/actors/probe-model.js', 'js/actors/flag.js',
  'js/actors/lander.js', 'js/actors/ship.js', 'js/actors/push.js', 'js/actors/toss.js', 'js/actors/crew.js',
  'js/game/effects.js', 'js/game/world.js',
  'js/game/match.js', 'js/game/mode.js', 'js/game/chore.js', 'js/game/steer.js', 'js/game/drive.js', 'js/game/party.js', 'js/game/guard.js',
  'js/game/garage.js', 'js/game/chauffeur.js', 'js/game/rival.js', 'js/game/arena.js'
);
const quiet = () => { };
/** Só o mastro: o pano fica como nasceu. */
const rigid = (flag, dt, gravity) => {
  flag.clock(dt, gravity);
  Object.assign(flag, flag.goal(), { glide: null });
};
let terrain = null;

/**
 * Um mundo novo. O relevo é calculado uma vez só.
 * @param {{stiff?: boolean}} [o] stiff: pano duro, para partidas longas em que ninguém olha o pano
 */
function stage({ stiff = false } = {}) {
  terrain = terrain || load.terrain(LUA);
  const world = Object.assign(Object.create(LUA.World.prototype), {
    renderer: { sky: LUA.skyDirections(LUA.tune) }, terrain, size: terrain.size, surface: new LUA.Surface(terrain),
    flags: [], marks: [], rivals: [], crews: [], serial: 1, turn: 0, rocks: LUA.World.rocks(terrain),
    tracks: { stamp: quiet, clear: quiet },
    dust: { clear: quiet, tick: quiet, spray: quiet, step: quiet, blast: quiet, puff: quiet, crash: quiet },
  });
  world.fx = new LUA.Effects({ tracks: world.tracks, dust: world.dust, audio: { play: quiet }, surface: world.surface });
  world.populate({ lander: null, cockpit: null, suit: null, dog: null, jeep: null, probe: null });
  if (stiff) world.waveFlags = (dt, g) => { for (const f of world.flags) rigid(f, dt, g); };
  return world;
}

// ---- uma disputa de dois, de perto
const SPOT = [0, -30], DT = 1 / 60; // um lugar plano
/**
 * Duas nações com a nave longe dali, frente a frente e sem cérebro: quem diz o que cada corpo faz é `orders`. `a` olha
 * para o norte.
 * @param {{gap?: number, face?: number, level?: object, stiff?: boolean}} [o] gap: m entre os dois · face: para onde `b`
 *   olha (π: para `a`) · level: item de CONFIG.levels · jeep: com o jipe no meio da arena
 */
function duel({ gap = 1.05, face = Math.PI, level, stiff = true, jeep = false } = {}) {
  const world = stage({ stiff }), arena = new LUA.Arena({
    world, nations: CONFIG.nations.slice(0, 2), rng: new LUA.math.Rng(4), landed: true, bots: true, level, jeep,
  });
  world.showAstronaut = true;
  const [a, b] = arena.sides, orders = new Map(), G = LUA.tune.gravity;
  for (const s of [a, b]) {
    s.brain.update = (dt, g) => s.body.update(dt, (orders.get(s) || (() => LUA.still))(), g);
    s.crew.out = s.team.out = true;
  }
  a.body.place(...SPOT, 0);
  b.body.place(SPOT[0], SPOT[1] - gap, face);
  const seen = [];
  const run = (seconds, each = () => { }) => {
    for (let t = 0; t < seconds; t += DT) {
      arena.update(DT, G);
      world.waveFlags(DT, G);
      seen.push(...arena.match.events.splice(0));
      if (each(t) === true) return t;
    }
    return null;
  };
  /** Põe alguém em outro lugar, com a bandeira que ele leva. */
  const put = ({ body }, x, z, yaw = 0) => {
    const flag = body.load;
    body.place(x, z, yaw);
    if (flag) body.receive(flag);
  };
  run(0.3);
  return { world, arena, a, b, run, put, seen, orders, pushes: () => seen.filter(e => e.type === 'push') };
}

/** Finca as duas bases, a 60 m e a 120 m dali, para leste. */
function found({ arena, world }) {
  for (const { team, design } of arena.sides) {
    const x = SPOT[0] + 60 * (team.index + 1), z = SPOT[1], pos = [x, world.terrain.height(x, z), z];
    const flag = new LUA.Flag({ pos, yaw: 0, design, seed: 5 + team.index, standing: true });
    flag.piece = Object.assign(arena.match.found(team, x, z), { flag });
    world.flags.push(flag);
  }
}

/** Uma bandeira do outro nas costas de alguém, como se tivesse sido roubada. */
function rob(d, side) {
  const { match } = d.arena;
  found(d);
  const piece = match.pieces.find(p => p.owner !== side.team);
  match.take(side.team, piece);
  side.body.receive(piece.flag);
  return piece.flag;
}

module.exports = { LUA, stage, duel, found, rob, SPOT };
