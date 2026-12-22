// PROTOTYPE - NOT FOR PRODUCTION
// Raiz do jogo: o espaço de nomes LUA e a leitura ao vivo dos ajustes de config.js.
'use strict';

(function () {
  const LUA = window.LUA = window.LUA || {};

  /** Lê os ajustes ao vivo: LUA.tune.gravity devolve CONFIG.gravity.value. */
  LUA.tune = new Proxy({}, {
    get(_, key) {
      const item = window.CONFIG[key];
      if (item === undefined) throw new Error('ajuste inexistente em config.js: ' + String(key));
      return item !== null && typeof item === 'object' && 'value' in item ? item.value : item;
    },
  });
})();
