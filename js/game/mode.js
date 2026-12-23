// PROTOTYPE - NOT FOR PRODUCTION
// Os momentos do jogo. Cada modo lê as teclas, manda no corpo ou na nave de quem joga e escolhe a câmera; o jogo troca
// de um para outro: título -> voo -> escada -> caminhada (astronauta ou robô) -> escada -> voo. Voo que dá errado passa
// pela queda e volta, e o pique-bandeira termina na final.
//   enter(opções) · update(dt) · rest(): o jogo parou · leave() · near: plano de corte da câmera · focus(): centro das sombras
// O que depende do tipo de partida os modos perguntam a `game.rules` (ver solo.js).
'use strict';

(function () {
  const LUA = window.LUA = window.LUA || {};

  class Mode {
    constructor(game) {
      this.game = game;
      this.near = 0.1;
    }

    get world() { return this.game.world; }
    /** Linha de visada que ninguém deve tapar (ver World.objects), ou null. */
    get sight() { return null; }
    enter() { }
    leave() { }
    /** O jogo parou: as teclas que estavam apertadas não valem mais. */
    rest() { }

    look(dt, low, high) { this.game.camera.turn(dt, this.game.glance(dt), [low, high]); }
  }

  LUA.Mode = Mode;
  /** Os modos pelo nome; cada arquivo põe os seus. */
  LUA.modes = {};
  /** Comando de quem fica parado. */
  LUA.still = Object.freeze({ move: [0, 0], run: false, jump: false });
})();
