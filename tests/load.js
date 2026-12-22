// PROTOTYPE - NOT FOR PRODUCTION
// Carrega os scripts do jogo no Node, na mesma ordem da página, para os testes. Só módulos de lógica:
// nada que precise de tela.
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const root = path.resolve(__dirname, '..');

/**
 * @param {...string} files caminhos relativos à pasta do jogo; config e núcleo entram sempre.
 * @returns {object} LUA
 */
module.exports = function load(...files) {
  globalThis.window = globalThis;
  const core = [
    'config.js', 'js/core/boot.js', 'js/core/math.js', 'js/core/rig.js', 'js/core/atlas.js', 'js/core/mesh.js',
  ];
  for (const f of [...core, ...files]) {
    vm.runInThisContext(fs.readFileSync(path.join(root, f), 'utf8'), { filename: path.join(root, f) });
  }
  return globalThis.LUA;
};

/** Terreno pronto, com os números do config. */
module.exports.terrain = function (LUA) {
  const t = new LUA.Terrain({ seed: globalThis.CONFIG.seed, tune: LUA.tune, landforms: globalThis.CONFIG.landforms });
  for (const step of t.build()) void step;
  return t;
};
