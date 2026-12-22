// PROTOTYPE - NOT FOR PRODUCTION
// As regras da missão, sem tela nem som: quais locais já têm bandeira, a nota do pouso e os números do fim.
'use strict';

(function () {
  const LUA = window.LUA = window.LUA || {};

  const RENAMED = { jaci: 'iara' }; // locais que mudaram de nome depois que alguém já tinha partida gravada

  class Mission {
    /** @param {Array<{id: string, x: number, z: number, r: number, robot?: boolean}>} sites */
    constructor(sites) {
      this.sites = sites.map(s => ({ ...s, done: false, visited: false }));
      this.stats = {
        time: 0, walked: 0, robot: 0, flags: 0, jumps: 0, flips: 0, falls: 0, landings: 0, softest: null, crashes: 0,
      };
      this.finished = false;
    }

    get doneCount() { return this.sites.filter(s => s.done).length; }

    /** Local que contém o ponto, ou null. */
    siteAt(x, z, margin = 0) {
      return this.sites.find(s => Math.hypot(s.x - x, s.z - z) <= s.r + margin) || null;
    }

    /** Marca a chegada a um local. Devolve o local só na primeira vez. */
    visit(x, z, margin = 28) {
      const site = this.siteAt(x, z, margin);
      if (!site || site.visited) return null;
      site.visited = true;
      return site;
    }

    /**
     * Uma bandeira ficou de pé.
     * @param {{x: number, z: number, by: 'astronaut'|'robot'}} flag
     * @returns {{site: object|null, first: boolean, finished: boolean}} site: local recém-cumprido · first:
     * primeira bandeira da missão
     */
    plant({ x, z, by }) {
      this.stats.flags++;
      const at = this.siteAt(x, z), fresh = at && !at.done && (!at.robot || by === 'robot') ? at : null;
      if (fresh) fresh.done = fresh.visited = true;
      const finished = !this.finished && this.sites.every(s => s.done);
      if (finished) this.finished = true;
      return { site: fresh, first: this.stats.flags === 1, finished };
    }

    /**
     * Nota de um pouso.
     * @param {{down: number, slide: number, tilt: number}} touch
     * @param {number} off distância ao alvo (m)
     * @param {number} hard limite do pouso bruto (m/s)
     * @returns {'perfect'|'good'|'rough'}
     */
    rate(touch, off, hard) {
      this.stats.landings++;
      if (this.stats.softest === null || touch.down < this.stats.softest) this.stats.softest = touch.down;
      if (touch.down > hard || touch.slide > hard * 0.75) return 'rough';
      return off < 14 && touch.slide < 0.5 ? 'perfect' : 'good';
    }

    save() {
      return {
        stats: { ...this.stats },
        done: this.sites.filter(s => s.done).map(s => s.id),
        finished: this.finished,
      };
    }

    load(data) {
      Object.assign(this.stats, data.stats);
      const done = data.done.map(id => RENAMED[id] || id);
      for (const s of this.sites) s.done = s.visited = done.includes(s.id);
      this.finished = !!data.finished;
      return this;
    }
  }

  LUA.Mission = Mission;
})();
