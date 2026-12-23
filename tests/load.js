// PROTOTYPE - NOT FOR PRODUCTION
// Carrega os scripts do jogo no Node, na mesma ordem da página, para os testes. Só módulos de lógica:
// nada que precise de tela.
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), v8 = require('v8'), { createHash } = require('crypto');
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

/** Nome de arquivo que muda junto com o código do relevo ou com qualquer número que ele leia. */
function fingerprint(LUA) {
  const { CONFIG } = globalThis, source = ['js/core/math.js', 'js/world/terrain.js']
    .map(f => fs.readFileSync(path.join(root, f), 'utf8')).join('');
  const names = [...source.matchAll(/\bt(?:une)?\.(\w+)/g)].map(m => m[1]).filter(name => CONFIG[name]);
  const read = names.map(name => name + '=' + LUA.tune[name]).join();
  return createHash('sha1').update(source + read + CONFIG.seed + JSON.stringify(CONFIG.landforms)).digest('hex') + '.relevo';
}

/**
 * Terreno pronto, com os números do config. Montá-lo leva alguns segundos; com TERRAIN_CACHE=pasta no ambiente, cada
 * processo de teste reaproveita o que outro já calculou.
 */
module.exports.terrain = function (LUA) {
  const t = new LUA.Terrain({ seed: globalThis.CONFIG.seed, tune: LUA.tune, landforms: globalThis.CONFIG.landforms });
  const dir = process.env.TERRAIN_CACHE, file = dir && path.join(dir, fingerprint(LUA));
  if (file && fs.existsSync(file)) return Object.assign(t, v8.deserialize(fs.readFileSync(file)));
  for (const step of t.build()) void step;
  if (file) { // quem escreve ao mesmo tempo não se atropela: cada um no seu arquivo, e o último nome vale
    fs.writeFileSync(file + process.pid, v8.serialize({ macro: t.macro, detail: t.detail }));
    fs.renameSync(file + process.pid, file);
  }
  return t;
};
