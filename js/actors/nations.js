// PROTOTYPE - NOT FOR PRODUCTION
// Quem está na Lua. Todas as naves são a mesma malha, e todos os trajes também: a nação só troca, no shader, as
// cores marcadas no modelo e a posição no atlas da bandeirinha e do nome (ver `team` em mesh.js e objects.js).
'use strict';

(function () {
  const LUA = window.LUA = window.LUA || {};
  const looks = new Map();
  // o jipe vazio não é de ninguém: só nele o Brasil também precisa dizer as suas cores
  const HOME = { suit: ['#128a47', '#f2c200'], pack: '#1f4f9c' };

  const rgb = hex => [16, 8, 0].map(k => (parseInt(hex.slice(1), 16) >> k & 255) / 255);
  /** Do decalque do Brasil, que está na malha, até o de outra nação. */
  const shift = (from, to) => LUA.atlas.rect(to).slice(0, 2).map((v, i) => v - LUA.atlas.rect(from)[i]);

  /**
   * Pintura para `object.team`.
   * @param {object} nation um item de CONFIG.nations @param {'ship'|'suit'|'jeep'} kind
   * @returns {{tint: Float32Array, uv: Float32Array}|null} null: as cores do próprio modelo
   */
  LUA.nationLook = function (nation, kind) {
    if (!nation.suit && kind !== 'jeep') return null;
    const key = kind + nation.id;
    if (!looks.has(key)) {
      const { suit, pack } = nation.suit ? nation : HOME, colors = kind === 'ship' ? [...nation.foil, pack] : [...suit, pack];
      looks.set(key, {
        tint: Float32Array.from(colors.flatMap(rgb)),
        uv: Float32Array.from([...shift('brasil', nation.id), ...shift('nave-brasil', 'nave-' + nation.id)]),
      });
    }
    return looks.get(key);
  };

  /** Cor da nação de 0 a 1, para anéis e marcas no chão. @param {number} [alpha] */
  LUA.nationColor = (nation, alpha = 1) => [...rgb(nation.color).map(v => v ** 2.2), alpha];

  /** Desenho da bandeira de uma nação em LUA.flagDesigns. */
  LUA.nationFlag = nation => LUA.flagDesigns.findIndex(d => d.id === nation.id);
})();
