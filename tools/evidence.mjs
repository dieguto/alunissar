// PROTOTYPE - NOT FOR PRODUCTION
// Refaz as fotos de evidence/ jogando o jogo sem janela: node tools/evidence.mjs [1600x900]
// Cada roteiro abre um jogo só dele e roda em paralelo com os outros. Um passo é [arquivo, o que fazer antes].
import { fileURLToPath } from 'node:url';
import { openGame } from './player.mjs';
import { callReferee } from './referee.mjs';

const [width, height] = (process.argv[2] || '1600x900').split('x').map(Number);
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
];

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
