// PROTOTYPE - NOT FOR PRODUCTION
// O mundo inteiro sem placa de vídeo, para os testes do pique-bandeira: relevo, pedras, naves, corpos e bandeiras de
// verdade; só o desenho e o som não fazem nada.
'use strict';
const load = require('./load.js');

const LUA = load(
  'js/world/terrain.js', 'js/world/rocks.js', 'js/world/surface.js', 'js/render/renderer.js',
  'js/actors/flag-designs.js', 'js/actors/nations.js', 'js/actors/foot.js', 'js/actors/walker.js',
  'js/actors/lander-model.js', 'js/actors/astronaut-model.js', 'js/actors/flip.js', 'js/actors/tumble.js',
  'js/actors/astronaut-stunts.js', 'js/actors/robot-model.js', 'js/actors/probe-model.js', 'js/actors/flag.js',
  'js/actors/lander.js', 'js/actors/ship.js', 'js/actors/crew.js', 'js/game/effects.js', 'js/game/world.js',
  'js/game/match.js', 'js/game/mode.js', 'js/game/chore.js', 'js/game/steer.js', 'js/game/party.js', 'js/game/rival.js',
  'js/game/arena.js'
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
  world.populate({ lander: null, cockpit: null, suit: null, dog: null, probe: null });
  if (stiff) world.waveFlags = (dt, g) => { for (const f of world.flags) rigid(f, dt, g); };
  return world;
}

module.exports = { LUA, stage };
