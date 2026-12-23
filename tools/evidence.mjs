// PROTOTYPE - NOT FOR PRODUCTION
// Refaz as fotos de evidence/ jogando o jogo sem janela: node tools/evidence.mjs [1600x900] [18,24]
// Cada roteiro abre um jogo só dele e roda em paralelo com os outros. Um passo é [arquivo, o que fazer antes]. Com os números de
// algumas fotos, só os roteiros em que elas estão são refeitos.
import { fileURLToPath } from 'node:url';
import { openGame } from './player.mjs';
import { callReferee } from './referee.mjs';

const [width, height] = (process.argv[2] || '1600x900').split('x').map(Number), only = (process.argv[3] || '').split(',').filter(Boolean);
const folder = fileURLToPath(new URL('../evidence/', import.meta.url));

const LANDED = 'game.begin({ landed: true }); play.step(1.5);';
const ROBOT = "play.tap('KeyR'); play.step(14, [], g => g.world.robot.out); play.step(1);";
/** Vai andando até o local e finca uma bandeira. */
const visit = id => `{
  const s = game.mission.sites.find(s => s.id === '${id}');
  if (play.go(s.x, s.z, 4) < 0 || !play.plant()) throw new Error('não chegou ou não fincou: ${id}');
}`;

/** Fora do meu círculo, com a bandeira da China nas costas, e o dono dela `far` metros atrás. */
const CHASED = far => `{ const { me, sides: [, , china] } = ref; ref.put(me, me, 14, 2, -1.2); ref.give(me, china);
  ref.put(china, me, 14 - ${far}, 2.6, -1.4); china.prey = me; }`;

/** Partida de quatro no chão, sem a lista de teclas na foto. */
const MATCH = "ref.start(4); game.radio.clear(); document.getElementById('hints').style.display = 'none';";
/** Aponta a câmera só para este quadro: dirigindo, ela logo volta para trás do jipe. */
const PEEK = (yaw, pitch) => `Object.assign(game.camera, { yaw: ${yaw}, pitch: ${pitch} }); play.step(0.02);`;
/** Aponta a câmera, deixa ela assentar e aponta de novo. */
const LOOK = (yaw, pitch) => `{ const aim = { yaw: ${yaw}, pitch: ${pitch} }; Object.assign(game.camera, aim); play.step(0.3);
  Object.assign(game.camera, aim); play.step(0.02); }`;
/** Ao lado da porta esquerda do jipe, com a bandeira que eu estiver levando, e sobe. */
const BOARD = `{ const { me, rules: { arena: { garage } } } = ref, [x, , z] = garage.jeep.door(-1), flag = me.body.load;
  me.body.place(x - 0.5, z, -1.57); if (flag) me.body.receive(flag); play.step(0.3); play.tap('KeyE');
  play.step(5, [], () => me.body.ride && me.body.ride.seated); game.radio.clear(); }`;

const SCRIPTS = [
  // a missão inteira, sem atalho: pouso, quatro locais a pé, a volta à nave e o quinto com o Caramelo
  [
    ['01-titulo', 'play.step(3)'],
    ['02-descida', 'game.begin({ auto: true }); play.step(9)'],
    ['03-poeira-do-pouso', 'play.step(80, [], g => g.world.ship.lander.altitude < 8)'],
    ['04-escada', `play.step(20, [], g => g.world.ship.lander.landed); play.step(1.5);
      play.tap('KeyE'); play.step(4.6)`],
    ['09-missao-cumprida', `play.step(16, [], g => g.modeName === 'walk'); play.step(1);
      ${['curupira', 'iara', 'saci', 'sonda'].map(visit).join('')}
      if (play.go(4, -10, 2) < 0) throw new Error('não voltou à nave');
      ${ROBOT} ${visit('boitata')} play.step(3)`],
  ],
  [
    ['05-bandeira-e-a-terra', `${LANDED} game.world.astronaut.place(-9, -20, 0.3); play.step(0.4);
      play.plant(); play.step(2.6); game.camera.yaw = 0.62; game.camera.pitch = 0.03; play.step(0.6)`],
    ['06-caramelo-sai-da-nave', `game.world.astronaut.place(8, -13, -1.2); play.step(0.5);
      play.tap('KeyR'); play.step(5.2)`],
    ['07-caramelo-segue', `play.step(12, [], g => g.world.robot.out); play.step(1); play.tap('KeyR'); play.step(1);
      play.go(-40, -45, 2, 40); game.camera.yaw += 2.7; game.camera.pitch = -0.06; play.step(1.4, ['KeyS'])`],
  ],
  [
    ['08-boitata-no-escuro', `${LANDED} ${ROBOT} {
        const s = game.mission.sites.find(s => s.robot);
        game.world.robot.place(s.x - 20, s.z + 3, -1.5);
        Object.assign(game.camera, { yaw: -1.5, reach: 3 });
        play.step(1.5); play.tap('KeyL'); play.step(1);
        play.go(s.x, s.z, 6, 30);
      } play.plant(); play.step(1.5)`],
  ],
  // pique-bandeira: a descida, um roubo inteiro e a vitória
  [
    ['10-seis-nacoes-descem', "game.begin({ nations: 6, auto: true }); play.step(3, [], g => g.modeName === 'flight'); play.step(9.5)"],
    ['11-minha-base', 'ref.start(4); game.radio.clear(); game.hud.hideHints(); game.camera.yaw = 0.35; game.camera.pitch = -0.04; play.step(0.8)'],
    ['12-arrancando', `{ const { me, sides: [, , china] } = ref; ref.put(china, china, 5, 5, 0.8); ref.put(me, china, 0.1, 2.1); }
      play.step(0.3); play.tap('KeyF'); play.step(8, [], () => ref.me.body.planting); play.step(0.75)`],
    ['13-correndo-com-ela', `play.step(4, [], () => ref.me.team.load); game.camera.yaw = -1.9; play.step(2.4, ['KeyW', 'ShiftLeft']);
      game.camera.yaw += 1.3; play.step(0.1, ['KeyW', 'ShiftLeft'])`],
    ['17-vitoria', `{ const { me, sides: [, eua] } = ref; ref.put(me, me, 2.4, 2.6, 0.7); play.step(0.3); play.tap('KeyF');
      play.step(8, [], () => !me.team.load); play.step(0.5); ref.give(me, eua); ref.put(me, me, -2.6, 2.4, -0.6); play.step(0.3);
      play.tap('KeyF'); play.step(8, [], () => !me.team.load); play.step(5, [], g => g.modeName === 'finale'); play.step(5.4); }`],
  ],
  // ser pego, levantar e um mortal
  [
    ['14-pego', `ref.start(4); game.radio.clear(); game.hud.hideHints(); ${CHASED(5)}
      game.camera.yaw = -2.6; game.camera.pitch = -0.12; play.step(6, ['KeyD'], () => ref.me.body.fallen); play.step(0.55)`],
    ['15-levantando', "ref.sides[2].prey = null; play.step(9, [], () => ref.me.body.lying); play.tap('Space'); play.step(1.35)"],
    ['16-mortal', `play.step(6, [], () => !ref.me.body.fallen); play.step(1); ref.put(ref.me, ref.me, 3, -3, 0.9);
      Object.assign(game.camera, { yaw: 0.9, pitch: 0.04 }); play.step(0.6, ['Space']); play.step(0.15);
      play.step(0.1, ['Space', 'KeyS']); play.step(0.95)`],
  ],
  [['18-niveis', "document.querySelectorAll('#nations button')[3].click(); document.querySelectorAll('#levels button')[2].click(); play.step(3)"]],
  // a base trancada depois de um ponto, e um empurrão
  [
    ['19-base-trancada', `${MATCH} { const { me, sides: [, , china] } = ref; ref.put(me, me, 2.4, 2.6, 0.7); ref.give(me, china);
      play.step(0.3); play.tap('KeyF'); play.step(8, [], () => !me.team.load); game.camera.yaw = 0.5; game.camera.pitch = -0.32; play.step(5.6); }`],
    ['20-empurrao', `{ const { me, sides: [, eua] } = ref; ref.put(eua, me, 18.05, 3, -1.57); ref.put(me, me, 17, 3, -1.57); ref.give(eua, me);
      ${LOOK(-0.1, -0.08)} game.radio.clear(); play.tap('KeyX'); play.step(1, [], () => eua.body.fallen); play.step(0.22); }`],
  ],
  // o arremesso: a marca de onde ela vai cair, e o voo
  [
    ['21-mirando', `${MATCH} { const { me, sides: [, eua, china] } = ref; ref.put(me, me, 34, 14, 1.1); ref.give(me, eua); ref.put(china, me, 40, 10, 1.1);
      const [x, z] = me.team.base, p = me.body.pos; play.step(0.8); ${LOOK('Math.atan2(p[0] - x, p[2] - z)', -0.12)} }
      game.input.fresh.add('KeyZ'); play.step(1, ['KeyZ'])`],
    ['22-no-ar', 'game.input.held.clear(); play.step(1.5)'],
  ],
  [
    ['23-caramelo-de-guarda', `${MATCH} { const { me, sides: [, eua] } = ref, { robot } = game.world, [x, z] = me.team.base; ref.put(me, me, 6, 5, 0.8); play.step(0.3);
      play.tap('KeyG'); play.step(60, [], () => Math.hypot(robot.pos[0] - x, robot.pos[2] - z) < 3.6 && robot.walker.speed < 0.1); game.radio.clear();
      ref.put(eua, me, 1.4, -1.2, 2); play.step(1.2); ref.give(eua, me);
      eua.brain.update = (dt, g) => eua.body.update(dt, eua.body.fallen ? LUA.still : { move: [0.8, 0.6], run: true, jump: false }, g);
      const p = me.body.pos; ${LOOK('Math.atan2(p[0] - x, p[2] - z) + 0.25', -0.16)} play.step(8, [], () => eua.body.fallen); play.step(0.3); }`],
  ],
  // a Terra na frente do Sol
  [
    ['24-eclipse', `${MATCH} { const { me, sides: [, eua, china, russia] } = ref, { eclipse } = ref.rules.arena, T = LUA.tune;
      eclipse.clock = T.eclipse_wait * 4 + T.eclipse_fade + T.eclipse_total * 0.5; ref.put(me, me, 3, 4, -1.4); ${LOOK(-1.45, 0.1)} }`],
    ['25-farois-no-escuro', `{ const { me, sides: [, eua, china, russia] } = ref; ref.put(eua, me, -14, -22, -0.48); ref.put(china, me, 6, -55, 1.2);
      ref.put(russia, me, 26, -40, 2.6); for (const s of [eua, china, russia]) s.body.lamp = true; ref.put(me, me, 3, 4, 0.2); ${LOOK(0.05, -0.05)} }`],
  ],
  // o jipe: derrapando, com a bandeira nas costas, atropelando, e alguém pulando por cima
  [
    ['26-jipe-derrapa', `${MATCH} ${BOARD} play.step(5, ['KeyW']); play.step(1, ['KeyW', 'KeyA']); play.step(0.9, ['KeyA', 'Space']); game.radio.clear()`],
    ['27-jipe-com-bandeira', `{ const { me, sides: [, eua], rules: { arena: { garage: { jeep } } } } = ref; play.step(6, ['Space'], () => jeep.speed < 0.2);
      ref.give(me, eua); play.step(2.4, ['KeyW']); game.radio.clear(); game.mode.zoom = 0.62; ${LOOK('jeep.rover.yaw + 2.5', -0.06)} game.mode.zoom = 1; }`],
    ['28-atropelando', `{ const { sides: [, , china, russia], rules: { arena: { garage: { jeep } } } } = ref, { rover } = jeep; play.step(6, ['Space'], () => jeep.speed < 0.2);
      rover.place(jeep.pos[0], jeep.pos[2], 0); ref.give(china, russia); china.body.place(jeep.pos[0] + 0.3, jeep.pos[2] - 16, Math.PI); play.step(0.1);
      play.step(6, ['KeyW'], () => china.body.fallen); play.step(0.4, ['KeyW']); ${PEEK(0.95, -0.08)} }`],
    ['29-por-cima-do-jipe', `{ const { sides: [, , , russia], rules: { arena: { garage: { jeep } } } } = ref, { body } = russia; play.step(8, ['Space'], () => jeep.speed < 0.2);
      const gap = () => jeep.pos[2] - body.pos[2]; let crouch = 0; body.place(jeep.pos[0], jeep.pos[2] - 24, Math.PI);
      russia.brain.update = (dt, g) => body.update(dt, { ...LUA.still, jump: gap() < jeep.speed * 1.5 && (crouch += dt) < 0.42 }, g);
      jeep.rover.place(jeep.pos[0], jeep.pos[2], 0); play.step(9, ['KeyW'], () => gap() < 0.9); ${PEEK(1.1, -0.02)} }`],
  ],
].filter(steps => !only.length || steps.some(([name]) => only.some(n => name.startsWith(n))));

const results = await Promise.all(SCRIPTS.map(async steps => {
  const page = await openGame({ width, height });
  await callReferee(page);
  try {
    for (const [name, code] of steps) {
      await page.eval(`${code}; 0`);
      await page.photo(`${folder}${name}.jpg`);
    }
  } finally {
    await page.close();
  }
  return page.errors;
}));
const errors = results.flat();
console.log(errors.length ? errors.join('\n') : `${SCRIPTS.flat().length} fotos em ${folder}`);
process.exitCode = errors.length ? 1 : 0;
