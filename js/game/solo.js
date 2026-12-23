// PROTOTYPE - NOT FOR PRODUCTION
// O passeio de quem vai sozinho: cinco locais para bandeirar, sem relógio nem adversário.
//
// O que muda de um tipo de partida para outro mora em `game.rules`, que é um Solo ou um Contest. Os modos perguntam e
// avisam; quem sabe a regra responde. Os dois atendem pelos mesmos nomes:
//   calm            sem pressa: a base conversa à toa e dá para voltar à nave
//   drop            { height, distance }: de onde a descida começa
//   hints           dicas de tecla no chão, { astronaut, robot, driver }
//   opening(auto)   a descida começou
//   landed(touch)   a nave pousou inteira: { down, slide, fuel, off, far, grade }
//   onFoot(landed)  quem joga está de pé no chão; landed: acabou de descer a escada
//   wreck(why)      { title, text } do cartão de quem quebrou a nave
//   job(me)         o que a tecla F faz agora: { chore }, { why } com uma chave de LUA.text.deny, ou null
//   ride(me)        o que a tecla E faz agora, longe da nave: { chore }, { why } ou null, se já fez ou não há o que fazer
//   designs()       desenhos que a tecla B oferece
//   targets()       corpos que um empurrão pega
//   eclipse         o LUA.Eclipse desta partida, ou null se não vai ter
//   duty            o que o Caramelo está fazendo, uma chave de LUA.text.dog
//   station()       a tecla G: manda ele guardar a base ou voltar, e devolve o que impede · heel(dt, dono): o que ele faz
//                   enquanto ninguém o controla
//   happened(e)     evento do corpo do astronauta · planted(flag): uma bandeira ficou de pé
//   visit(me) · prompts(me) · marks(at) · signs() · board(hud)
//   update(dt)      depois de quem joga, antes do mundo
'use strict';

(function () {
  const LUA = window.LUA = window.LUA || {};
  const AMBER = [1, 0.62, 0.18, 0.85];
  const TALL = { curupira: 8, iara: 5, saci: 5, sonda: 4, boitata: 5 }; // m: altura da etiqueta de cada local
  const RING_SEEN = 220; // m: até onde o anel de um local é desenhado
  const FAR = 60;        // m do alvo: a base comenta que o pouso saiu da zona
  const STIFF = 0.4;     // de 0 a 1: frio que não deixa a mão fechar no mastro

  class Solo {
    /** @param {{game: LUA.Game}} o */
    constructor({ game }) {
      this.game = game;
      this.calm = true;
      this.hints = { astronaut: LUA.text.hints.walk, robot: LUA.text.hints.robot };
    }

    get drop() { return { height: LUA.tune.start_height, distance: LUA.tune.start_distance }; }
    get eclipse() { return null; }

    // ---- Caramelo: sem adversário não há o que guardar
    get duty() { return 'heel'; }
    station() { return 'calm'; }
    heel(dt, owner) { return { target: owner.pos }; }

    // ---- jipe: só na partida
    ride() { return null; }

    // ---- nave
    opening(auto) {
      this.game.radio.say('start');
      this.game.radio.say(auto ? 'auto' : 'release');
    }

    landed({ down, slide, fuel, off, far, grade }) {
      const { radio, hud } = this.game, num = LUA.number;
      this.save();
      radio.say(grade === 'rough' ? 'rough' : 'landedReply');
      if (off > FAR) radio.say('far', { once: true });
      const rows = [['Toque', `${num(down, 1)} m/s`], ['Deriva', `${num(slide, 1)} m/s`]];
      if (!far) rows.push(['Distância do alvo', `${num(off)} m`]);
      rows.push(['Combustível', `${num(fuel / LUA.tune.lander_fuel * 100)}%`]);
      hud.card({ title: LUA.text.landing[grade], rows, seconds: 10 });
    }

    onFoot(landed) {
      const { game } = this;
      if (!landed) return;
      game.radio.say('firstStep', { once: true });
      game.radio.say('turnAround', { once: true, when: () => !game.seesEarth() });
    }

    wreck(why) { return { title: 'Era o simulador', text: `${LUA.text.crash[why]} Respire e tente de novo.` }; }

    // ---- bandeiras
    designs() { return LUA.flagDesigns.map((_, i) => i); }

    job(me) {
      const { game } = this, { world, hud } = game;
      if (me.kind === 'robot' && !me.out) return null;
      const begin = () => {
        world.addFlag(me.plant(game.design, world.serial++, world.renderer.sky.sun));
        hud.flagChoice(LUA.flagDesigns[game.design]);
      };
      const allowed = () => me.kind === 'astronaut' && game.mode.cold > STIFF ? 'cold' : null;
      return { chore: new LUA.Chore({ actor: me, world, begin, allowed }) };
    }

    happened() { }

    planted(flag) {
      const { game } = this, { mission, audio, radio, hud } = game, [x, , z] = flag.pos;
      const { site, first, finished } = mission.plant({ x, z, by: flag.by }), at = mission.siteAt(x, z);
      if (site) {
        const { name, done } = LUA.text.sites[site.id];
        flag.site = site.id;
        audio.play(finished ? 'missionDone' : 'siteDone');
        radio.say(done, { urgent: true });
        hud.toast(`${name}  ${mission.doneCount} de ${mission.sites.length}`, 3.4);
      } else {
        audio.play('flagSet');
        if (first) radio.say('firstFlag', { once: true });
        if (at && at.robot && !at.done) hud.toast(LUA.text.deny.robotSite, 2.6);
      }
      if (finished) this.finish();
      this.save();
    }

    /** Todos os locais com bandeira: mostra os números e deixa a pessoa passear. */
    finish() {
      const { mission, radio, hud } = this.game, s = mission.stats, num = LUA.number;
      radio.say('allDone');
      hud.card({
        title: 'Missão cumprida',
        text: 'As cinco bandeiras vão ficar aí por milhões de anos.',
        seconds: 24,
        rows: [
          ['Tempo', LUA.clockText(s.time)], ['A pé', `${num(s.walked)} m`], ['Com o Caramelo', `${num(s.robot)} m`],
          ['Pulos', num(s.jumps)], ['Mortais', num(s.flips)], ['Tombos', num(s.falls)], ['Bandeiras', num(s.flags)],
          ['Pouso mais macio', s.softest === null ? 'nenhum' : `${num(s.softest, 1)} m/s`],
        ],
      });
    }

    save() {
      const { world, mission, checkpoint, design } = this.game;
      const flags = world.flags.filter(f => !f.fall).map(f => ({
        x: f.pos[0], z: f.pos[2], yaw: f.yaw, design: f.design, by: f.by, site: f.site,
      }));
      LUA.store.write('mission', { ...mission.save(), flags, ship: checkpoint, design });
    }

    // ---- lugares
    visit(me) {
      const { mission, radio, hud } = this.game, site = mission.visit(me.pos[0], me.pos[2]);
      if (!site) return;
      hud.toast(LUA.text.sites[site.id].name, 3);
      if (!(site.robot && me.kind === 'robot')) radio.say(LUA.text.sites[site.id].near, { once: true });
    }

    prompts(me) {
      const { world, mission } = this.game, { robot, ship } = world, list = [], astronaut = me.kind === 'astronaut';
      const at = mission.siteAt(me.pos[0], me.pos[2]), open = at && !at.done;
      if (open && !(at.robot && astronaut) && !me.busy) list.push(['F', 'Fincar bandeira']);
      const handy = robot.state === 'stowed' && ship.near(me.pos) && !mission.stats.robot;
      if (open && at.robot && astronaut || handy) list.push(['R', 'Mandar o Caramelo']);
      return list;
    }

    marks(at) {
      return this.game.mission.sites
        .filter(s => !s.done && Math.hypot(s.x - at[0], s.z - at[2]) < RING_SEEN)
        .map(s => ({ x: s.x, z: s.z, r: s.r, kind: 2, color: AMBER }));
    }

    signs() {
      const { mission, world, modeName, checkpoint } = this.game, arriving = modeName === 'flight' && !checkpoint;
      return mission.sites.map(s => ({
        at: [s.x, world.terrain.height(s.x, s.z), s.z],
        name: LUA.text.sites[s.id].name,
        kind: s.done ? 'done' : 'site',
        label: s.done || arriving ? null : { lift: TALL[s.id], near: s.r + 6 },
      }));
    }

    board(hud) { hud.checklist(this.game.mission.sites); }

    /** Sozinho, o único que dá para empurrar é o Caramelo. */
    targets() {
      const { robot } = this.game.world;
      return robot.out && !robot.daze ? [robot] : [];
    }

    update() {
      const { world, radio } = this.game, { astronaut, robot, fx } = world;
      if (world.knocked.length) radio.say('knocked', { once: true });
      if (!astronaut.pushing || !this.targets().some(b => LUA.push.reaches(astronaut, b))) return;
      LUA.push.strike(astronaut, robot);
      fx.shove(robot.pos, astronaut.pos, false);
    }
  }

  LUA.Solo = Solo;
})();
