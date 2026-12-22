// PROTOTYPE - NOT FOR PRODUCTION
// Céu: os contornos da Terra conferem com lugares conhecidos e o mapa das estrelas não sai espelhado.
'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const LUA = require('./load')('js/world/earth-map.js', 'js/world/stars.js');
const { DEG } = LUA.math, V = LUA.v3, stars = LUA.stars;

/** Um ponto no meio de cada mar: longitude, latitude. */
const OCEAN = {
  'Atlântico Sul': [-20, -25], 'Atlântico Norte': [-40, 35], 'Golfo do México': [-90, 25],
  'Mar do Caribe': [-75, 15], 'Pacífico Norte': [-150, 35], 'Pacífico Sul': [-120, -30],
  'Pacífico Oeste': [160, 15], 'Índico': [78, -15], 'Mar da Arábia': [63, 15], 'Golfo de Bengala': [88, 14],
  'Mar Vermelho': [38, 21], 'Golfo Pérsico': [51.5, 27], 'Mar Negro': [34, 43.3], 'Mar Cáspio': [51, 42],
  'Mediterrâneo': [18, 35], 'Tirreno': [12, 40], 'Adriático': [15.5, 43], 'Egeu': [25, 38.8],
  'Mar do Norte': [3, 56], 'Báltico': [19.5, 57], 'Golfo da Biscaia': [-4, 45], 'Baía de Hudson': [-85, 60],
  'Mar da China': [114, 14], 'Mar do Japão': [134, 40], 'Mar Amarelo': [123.5, 36], 'Mar de Okhotsk': [150, 55],
  'Mar de Bering': [-178, 58], 'Golfo da Califórnia': [-110.9, 27], 'Canal de Moçambique': [41.5, -20],
  'Mar da Tasmânia': [160, -40], 'Baía Australiana': [130, -34], 'Mar de Weddell': [-45, -72],
  'Mar de Ross': [-175, -76],
};
/** Ângulo entre duas estrelas do catálogo, em graus. */
const sky = stars.catalog(), apart = (a, b) => Math.acos(V.dot(sky[a].dir, sky[b].dir)) / DEG;

test('cada metrópole do mapa cai em terra', () => {
  const wet = LUA.earthMap.CITIES.filter(([, lon, lat]) => !LUA.earthMap.isLand(lon, lat)).map(c => c[0]);
  assert.deepEqual(wet, []);
});

test('cada mar conhecido cai na água', () => {
  assert.deepEqual(
    Object.entries(OCEAN).filter(([, [lon, lat]]) => LUA.earthMap.isLand(lon, lat)).map(([name]) => name), []
  );
});

test('distâncias conhecidas entre estrelas', () => {
  for (const [a, b, want] of [
    ['Betelgeuse', 'Rigel', 18.6], ['Acrux', 'Gacrux', 6], ['Castor', 'Pollux', 4.5], ['Dubhe', 'Merak', 5.4],
    ['Rigil Kentaurus', 'Hadar', 4.4], ['Vega', 'Altair', 34.2], ['Mintaka', 'Alnitak', 2.7],
  ]) {
    assert.ok(Math.abs(apart(a, b) - want) < 0.3, `${a} a ${b}: ${apart(a, b).toFixed(2)} graus, esperado ${want}`);
  }
});

test('Sol e Terra ficam na eclíptica e o céu não sai espelhado', () => {
  const e = 10.8 * DEG;
  const el = 15 * DEG;
  const az = 14 * DEG;
  const sun = [Math.cos(e), Math.sin(e), 0];
  const earth = [-Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)];
  const { equator: [x, y, z], north, toWorld } = stars.orient(sun, earth);
  assert.ok(Math.abs(V.dot(north, sun)) < 1e-9 && Math.abs(V.dot(north, earth)) < 1e-9);
  assert.ok(north[1] > 0.9, 'norte da eclíptica para cima');
  assert.ok(Math.abs(V.dot(z, north) - Math.cos(23.44 * DEG)) < 1e-9, 'eixo da Terra inclinado 23,44 graus');
  assert.ok(V.dist(V.cross(x, y), z) < 1e-9, 'base de mão direita, sem espelho');
  // Regulus, Spica e Aldebaran andam a menos de 6 graus da eclíptica
  for (const name of ['Regulus', 'Spica', 'Aldebaran', 'Antares']) {
    assert.ok(Math.abs(Math.asin(V.dot(toWorld(sky[name].dir), north)) / DEG) < 6, name);
  }
  // com o norte para cima, o leste fica à esquerda de quem olha o céu: Gêmeos à esquerda da Terra, Touro à direita
  const right = V.norm(V.cross(earth, north)), side = name => V.dot(toWorld(sky[name].dir), right);
  assert.ok(side('Pollux') < 0 && side('Aldebaran') > 0);
});

test('as estrelas fracas são reproduzíveis e mais numerosas que as brilhantes', () => {
  const a = stars.points(1969), b = stars.points(1969);
  assert.deepEqual(a.data, b.data);
  let faint = 0;
  for (let i = 0; i < a.count; i++) if (a.data[i * 7 + 6] < 10 ** (-0.4 * 6)) faint++;
  assert.ok(faint / a.count > 0.5, `${faint} de ${a.count}`);
});
