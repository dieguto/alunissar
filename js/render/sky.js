// PROTOTYPE - NOT FOR PRODUCTION
// Céu sem ar: Sol, estrelas, Via Láctea e a Terra. Tudo é desenhado no infinito, atrás do que já existe.
//
// A Terra é assada uma vez na placa, em dois mapas: superfície (cor e água) e ar (nuvens, luzes, relevo).
// O ruído é avaliado sobre a esfera, então não há emenda nem polo esticado. No quadro, cada pixel do disco
// vira um ponto da esfera, gira para o sistema da Terra e recebe Sol, mar, nuvem e atmosfera.
'use strict';

(function () {
  const LUA = window.LUA = window.LUA || {};
  const G = LUA.gl, M = LUA.math, V = LUA.v3, { DEG, TAU } = M;

  const START_LONGITUDE = -74 * DEG; // meridiano no meio do disco ao começar: Brasil de frente, já no lado do dia
  const CLOUD_DRIFT = 0.04; // quanto as nuvens andam em relação ao chão, em voltas por volta da Terra
  // Ciclones que torcem as nuvens: longitude, latitude, raio em graus, força (sinal = sentido do giro)
  const STORMS = [
    [-38, -47, 13, -3.4], [-95, -52, 14, -3], [-8, -40, 10, -2.6], [35, -50, 15, -3.2], [80, -46, 13, -3],
    [140, -52, 14, -3.3], [-150, -48, 13, -2.8], [-30, 50, 13, 3.4], [-65, 41, 10, 2.8], [10, 60, 11, 2.7],
    [-155, 46, 14, 3.2], [165, 42, 12, 2.9], [70, 58, 12, 2.4], [-58, 24, 5, 4.6], [128, 19, 5, 5],
    [62, -17, 5, -4.8],
  ];

  const SPHERE = `
#define TAU 6.28318531
vec3 onSphere(vec2 uv) {
  float lon = (uv.x - .5) * TAU, lat = (uv.y - .5) * TAU * .5;
  return vec3(cos(lat) * cos(lon), cos(lat) * sin(lon), sin(lat));
}
vec2 mapUv(vec3 p) {
  return vec2(atan(p.y, p.x) / TAU + .5, asin(clamp(p.z, -1., 1.)) / TAU * 2. + .5);
}
`;
  const FBM = `
#include <noise>
float fbm(vec3 p, int octaves) {
  float sum = 0., k = .5, all = 0.;
  for (int i = 0; i < octaves; i++) {
    sum += k * valueNoise(p);
    all += k;
    p = p * 2.03 + 17.3;
    k *= .5;
  }
  return sum / all;
}
`;
  const BAKE_VS = '#include <fullscreen>';

  const LAND_FS = `
${FBM}${SPHERE}
in vec2 vUv;
uniform sampler2D uGeo, uLife;
out vec4 outColor;
// a imagem tem o norte em cima
vec4 chart(sampler2D map, vec3 p, float lod) {
  vec2 uv = mapUv(p);
  return textureLod(map, vec2(uv.x, 1. - uv.y), lod);
}
void main() {
  vec3 p = onSphere(vUv), jitter = vec3(fbm(p * 15., 6), fbm(p * 15. + 19., 6), fbm(p * 15. + 47., 6)) - .5,
      q = normalize(p + jitter * .042);
  vec4 geo = chart(uGeo, q, 0.);
  float mata = chart(uLife, q, 1.).r;
  float land = smoothstep(.38, .62, geo.r), shelf = chart(uGeo, q, 4.).r, lat = degrees(asin(p.z)), L = abs(lat),
      n = fbm(p * 9. + 5., 6), fine = fbm(p * 70., 5), high = geo.g * (.45 + 1.1 * fine);

  // umidade: faixas de latitude, corrigidas por mata, deserto e acaso
  float wet = .62 - .24 * smoothstep(8., 21., L) + .26 * smoothstep(29., 46., L) + mata * .62 - geo.b * 1.05
      + (n - .5) * .55;
  vec3 c = mix(vec3(.50, .345, .195), vec3(.31, .235, .125), smoothstep(.02, .26, wet));
  c = mix(c, vec3(.165, .165, .062), smoothstep(.2, .44, wet));
  vec3 forest = mix(mix(vec3(.024, .062, .019), vec3(.055, .09, .032), smoothstep(16., 36., L)),
      vec3(.034, .052, .03), smoothstep(46., 58., L));
  c = mix(c, forest, smoothstep(.44, .72, wet));
  c = mix(c, vec3(.23, .175, .125), smoothstep(.25, .8, high) * .75);
  c *= .72 + .56 * fine;
  // começo de março: neve no norte, geleiras e picos
  float snow = smoothstep(47., 63., lat + (n - .5) * 26. + high * 12.) * mix(.92, .5, smoothstep(.5, .75, wet)),
      peak = smoothstep(0., .22, high * 1.05 + L / 75. - 1.28 + (fine - .5) * .3),
      south = smoothstep(-60., -62., lat);
  c = mix(c, vec3(.74, .78, .82) * (.85 + .3 * fine), max(max(snow, peak), south));

  vec3 sea = mix(vec3(.0065, .021, .062), vec3(.012, .036, .06), smoothstep(30., 62., L));
  sea = mix(sea, mix(vec3(.018, .12, .15), vec3(.02, .06, .075), smoothstep(18., 45., L)),
      smoothstep(.1, .5, shelf + (n - .5) * .3) * .8);
  float ice = smoothstep(68., 76., lat + (n - .5) * 34.) * smoothstep(.2, .42, fbm(p * 40. + 9., 5))
      + smoothstep(-66., -70., lat + (n - .5) * 22.);
  sea = mix(sea, vec3(.68, .74, .8), clamp(ice, 0., 1.));
  outColor = vec4(sqrt(mix(sea, c, land)), (1. - land) * (1. - clamp(ice, 0., 1.)));
}`;

  const AIR_FS = `
${FBM}${SPHERE}
in vec2 vUv;
uniform sampler2D uGeo, uLife;
uniform vec4 uStorm[${STORMS.length}];
uniform vec2 uStormShape[${STORMS.length}];
uniform vec3 uClear;
out vec4 outColor;
void main() {
  vec3 p = onSphere(vUv), q = p;
  float eye = 0., lat = degrees(asin(p.z)), L = abs(lat);
  // gira o domínio em volta de cada ciclone: o miolo gira mais e desenha a espiral
  for (int i = 0; i < ${STORMS.length}; i++) {
    vec3 c = uStorm[i].xyz;
    float d = distance(p, c) / uStorm[i].w, a = uStormShape[i].x * exp(-d * d * 1.6), k = cos(a), s = sin(a);
    q = q * k + cross(c, q) * s + c * dot(c, q) * (1. - k);
    eye += exp(-d * d * 2.2) * uStormShape[i].y;
  }
  vec3 s = vec3(q.xy, q.z * 1.75), warp = vec3(fbm(s * 2.3 + 11., 5), fbm(s * 2.3 + 31., 5), fbm(s * 2.3 + 53., 5))
      - .5;
  float body = fbm(s * 3.4 + warp * 3.1, 9), puffs = fbm(p * 62. + warp * 9., 5),
      fields = fbm(s * 6. - warp * 2. + 71., 5);
  float cover = .035 + .075 * exp(-pow((lat - 3.) / 8., 2.)) - .075 * exp(-pow((L - 21.) / 9., 2.))
      + .085 * exp(-pow((L - 53.) / 13., 2.)) + eye * .13 - .085 * exp(-pow(distance(p, uClear) / .34, 2.));
  float thick = smoothstep(-.015, .2, body + (puffs - .5) * .11 - .553 + cover),
      veil = smoothstep(.0, .3, body - .47 + cover) * .16;
  // campos de cúmulos dos trópicos
  float popcorn = smoothstep(.5, .78, puffs) * smoothstep(.47, .62, fields + cover * .5) * .62
      * smoothstep(62., 38., L);
  thick = max(thick, veil);
  vec2 uv = vec2(vUv.x, 1. - vUv.y);
  float town = textureLod(uLife, uv, 0.).g, streets = valueNoise(p * 420.);
  float relief = textureLod(uGeo, uv, 1.).g * (1. - abs(fbm(p * 55., 5) - .5) * 4.);
  outColor = vec4(clamp(thick + popcorn * (1. - thick), 0., 1.), town * (.25 + 1.1 * streets * streets),
      clamp(relief, 0., 1.), 1.);
}`;

  // Coordenadas galácticas: o centro no meio do mapa, o plano na linha do equador.
  const MILKY_FS = `
${FBM}${SPHERE}
in vec2 vUv;
out vec4 outColor;
void main() {
  vec3 p = onSphere(vUv);
  float l = (vUv.x - .5) * TAU, b = (vUv.y - .5) * TAU * .5, core = exp(-l * l / .7);
  float wave = (fbm(p * 5., 4) - .5) * .16, width = mix(.085, .15, core), clumps = .35 + 1.3 * fbm(p * 11. + 3., 6);
  float disk = exp(-abs(b + wave * .4) / width)
      * (.3 + .7 * exp(-l * l / 2.2) + .28 * exp(-pow((l - 1.35) / .35, 2.)) + .2 * exp(-pow((l + 1.25) / .3, 2.)));
  float bulge = exp(-(l * l / .1 + b * b / .035));
  float rift = exp(-pow((b + wave) / (.035 + .05 * core), 2.))
      * smoothstep(.36, .62, fbm(p * vec3(7., 7., 15.) + 21., 6)) * smoothstep(2.6, .4, abs(l - .4));
  float light = (disk * clumps + bulge * .9) * (1. - .86 * rift);
  outColor = vec4(sqrt(light * mix(vec3(.66, .76, 1.), vec3(1., .8, .58), clamp(core * .7 + bulge, 0., 1.)) * .8),
      1.);
}`;

  const SPACE_VS = `
#include <frame>
out vec3 vDir;
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2) * 2. - 1.;
  vDir = uCamZ.xyz + p.x * uCamX.xyz + p.y * uCamY.xyz;
  gl_Position = vec4(p, 1., 1.);
}`;
  const SPACE_FS = `
#include <frame>
#include <output>
${SPHERE}
in vec3 vDir;
uniform sampler2D uMilky;
uniform mat3 uToGalaxy;
uniform float uMilkyLight;
void main() {
  vec3 d = normalize(vDir), m = textureLod(uMilky, mapUv(uToGalaxy * d), 0.).rgb, c = m * m * .075 * uMilkyLight;
  float a = acos(clamp(dot(d, uSun.xyz), -1., 1.)), px = uCamY.w; // ângulo até o Sol
  // o disco fica atrás da Terra no eclipse; o clarão em volta diminui com a parte dele que ainda aparece
  c += vec3(1., .97, .92) * (90. * smoothstep(.00465 + px, .00465 - px, a) + uSunColor.w * (.5 * exp(-a / .012)
      + .05 * exp(-a / .06)));
  // riscos do diafragma da lente
  vec3 side = normalize(cross(uSun.xyz, vec3(0, 1, 0))), up = cross(side, uSun.xyz);
  vec2 q = vec2(dot(d, side), dot(d, up));
  float turn = atan(q.y, q.x), rays = pow(abs(cos(turn * 3. + .35)), 90.) + .5 * pow(abs(cos(turn * 3. + 1.1)), 140.);
  c += vec3(1., .95, .88) * uSunColor.w * rays * .55 * exp(-a / .022);
  outColor = vec4(encode(c), 1.);
}`;

  const STAR_VS = `
#include <frame>
layout(location = 0) in vec3 aDir;
layout(location = 1) in vec3 aColor;
layout(location = 2) in float aFlux;
uniform mat3 uToWorld;
uniform float uStarLight;
out vec3 vColor;
out float vSize;
void main() {
  vec4 c = uViewProj * vec4(uToWorld * aDir, 0.);
  gl_Position = vec4(c.xy, c.w * .999999, c.w);
  // a faixa real de brilho não cabe na tela: comprime
  float e = pow(aFlux, .58) * 2.1 * uStarLight, scale = clamp(.0013 / uCamY.w, .75, 2.2);
  vSize = scale * (3.2 + 2.6 * smoothstep(.12, 2.5, e));
  gl_PointSize = vSize;
  vColor = aColor * e;
}`;
  const STAR_FS = `
#include <output>
in vec3 vColor;
in float vSize;
void main() {
  float d = length(gl_PointCoord - .5) * vSize;
  outColor = vec4(encode(vColor * (exp(-d * d * 1.15) + .05 * max(0., 1. - 2. * d / vSize))), 1.);
}`;

  const EARTH_VS = `
#include <frame>
layout(location = 0) in vec2 aCorner;
uniform vec3 uRight, uUp;
out vec2 vP;
void main() {
  vP = aCorner * 1.3;
  vec4 c = uViewProj * vec4(uEarth.xyz + (vP.x * uRight + vP.y * uUp) * tan(uEarth.w), 0.);
  gl_Position = vec4(c.xy, c.w * .999999, c.w);
}`;
  const EARTH_FS = `
#include <frame>
#include <output>
${SPHERE}
in vec2 vP;
uniform vec3 uRight, uUp;
uniform mat3 uToEarth;
uniform sampler2D uLand, uAir;
uniform float uDrift;
/** Amostra sem emenda: a derivada da longitude dá um salto de uma volta inteira na linha da data. */
vec4 chart(sampler2D map, vec2 uv) {
  vec2 dx = dFdx(uv), dy = dFdy(uv);
  dx.x -= round(dx.x);
  dy.x -= round(dy.x);
  return textureGrad(map, uv, dx, dy);
}
void main() {
  float r = length(vP), px = fwidth(r), disk = smoothstep(px, -px, r - 1.);
  float rc = min(r, .9995), front = sqrt(1. - rc * rc);
  vec2 flatP = vP * (rc / max(r, 1e-4));
  vec3 n = flatP.x * uRight + flatP.y * uUp - front * uEarth.xyz, sun = uSun.xyz, p = uToEarth * n;
  float mu = dot(n, sun), lit = .5 * (mu + sqrt(mu * mu + .003));
  vec2 uv = mapUv(p), sky = uv + vec2(uDrift, 0.);
  vec4 land = chart(uLand, uv), air = chart(uAir, sky), here = chart(uAir, uv);
  // a sombra da nuvem cai para longe do Sol
  vec2 away = mapUv(uToEarth * normalize(n + sun * .012)) - uv;
  away.x -= round(away.x);
  float shade = textureLod(uAir, sky + away, 1.5).r, slope = textureLod(uAir, uv + away * .35, .5).b - here.b;

  vec3 c = land.rgb * land.rgb * (1. - clamp(slope * 1.6, -.4, .6)) * (1. - .5 * shade);
  float glint = max(dot(n, normalize(sun - uEarth.xyz)), 0.);
  c += land.a * vec3(1., .88, .7) * (.16 * pow(glint, 70.) + .045 * pow(glint, 11.)) * (1. - air.r);
  c = mix(c, vec3(.80, .83, .87), air.r * .94);
  float haze = 1. - exp(-.075 / (front + .06)); // o ar é mais grosso para quem olha rente à borda
  c = mix(c, vec3(.17, .39, .92), haze * .8);
  c *= lit * mix(vec3(1., .6, .4), vec3(1.), smoothstep(-.03, .2, mu)) * 1.75;
  c += vec3(1., .6, .27) * here.g * (1. - air.r * .8) * smoothstep(.03, -.12, mu) * .4 + land.rgb * land.rgb * .0015;

  float rim = max(r - 1., 0.), glow = (exp(-rim / .009) * .6 + exp(-rim / .045) * .09) * smoothstep(-.22, .35, mu);
  vec3 halo = vec3(.24, .5, 1.) * glow;

  // eclipse: com o Sol atrás, o ar da borda acende. São todos os nasceres e pores do Sol do mundo ao mesmo tempo
  vec2 behind = vec2(dot(sun, uRight), dot(sun, uUp)) / tan(uEarth.w); // onde ele está, em raios da Terra
  float shut = dot(sun, uEarth.xyz) > 0. ? smoothstep(1.7, .95, length(behind)) : 0., near = distance(flatP, behind);
  vec3 burn = mix(vec3(1., .14, .025), vec3(1., .56, .22), exp(-near * 1.3)) * shut * (.35 + 2.6 * exp(-near * 2.2));
  halo = mix(halo, burn * (exp(-rim / .008) * 2.6 + exp(-rim / .05) * .3) * smoothstep(.3, .1, rim), shut);
  c += burn * (exp((r - 1.) / .006) * 2.4 + exp((r - 1.) / .05) * .1);
  outColor = vec4(mix(encode(halo), encode(c), disk), max(disk, min(glow, 1.) * .5 * (1. - shut)));
}`;

  G.source('space', SPACE_VS, SPACE_FS);
  G.source('star', STAR_VS, STAR_FS);
  G.source('earth', EARTH_VS, EARTH_FS);
  G.source('earthLand', BAKE_VS, LAND_FS);
  G.source('earthAir', BAKE_VS, AIR_FS);
  G.source('milkyWay', BAKE_VS, MILKY_FS);

  class Sky {
    /** @param {LUA.Renderer} renderer usa as direções do Sol e da Terra que ele guarda em `sky` */
    constructor(gl, renderer) {
      this.gl = gl;
      this.tri = G.fullscreen(gl);
      const { sun, earth } = this.fixed = renderer.sky;
      this.axes = LUA.stars.orient(sun, earth);

      const { geo, life } = LUA.earthMap.paint();
      const chart = source => G.texture(gl, { format: 'RGBA8', source, wrap: 'repeat', mips: true });
      const charts = [chart(geo), chart(life)];
      const map = (name, w, h, extra) => this.bake(name, w, h, charts, extra);
      this.land = map('earthLand', 2048, 1024);
      this.air = map('earthAir', 2048, 1024, u => {
        const at = (lon, lat) => LUA.stars.equatorial(lon, lat);
        gl.uniform4fv(u.uStorm, STORMS.flatMap(([lon, lat, r]) => [...at(lon, lat), r * DEG]));
        gl.uniform2fv(u.uStormShape, STORMS.flatMap(([, , r, k]) => [k, r > 6 ? 1 : 1.5]));
        gl.uniform3fv(u.uClear, at(-52, -12));
      });
      this.milky = map('milkyWay', 1024, 512);
      charts.forEach(t => gl.deleteTexture(t));

      this.space = G.program(gl, 'space');
      this.star = G.program(gl, 'star');
      this.earth = G.program(gl, 'earth');
      const { data } = LUA.stars.points(CONFIG.seed);
      this.stars = G.mesh(gl, { verts: data, layout: [3, 3, 1], mode: gl.POINTS });
      this.quad = G.mesh(gl, {
        verts: new Float32Array([-1, -1, 1, -1, 1, 1, -1, 1]),
        layout: [2],
        index: new Uint16Array([0, 1, 2, 0, 2, 3]),
      });
      const seen = V.mul(earth, -1), [x, y] = this.axes.equator;
      this.spin0 = Math.atan2(V.dot(seen, y), V.dot(seen, x)) - START_LONGITUDE;
    }

    /** Desenha um mapa uma única vez em textura e gera as versões menores. */
    bake(name, w, h, charts, extra = () => { }) {
      const { gl } = this;
      const target = G.target(gl, w, h, { format: 'RGBA8', wrap: 'repeat', mips: true, aniso: true });
      const p = G.program(gl, name);
      target.use();
      p.use();
      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.BLEND);
      [p.unit.uGeo, p.unit.uLife].forEach((unit, i) => {
        if (unit !== undefined) G.bind(gl, unit, charts[i]);
      });
      extra(p.u);
      this.tri.draw();
      target.mipmap();
      gl.deleteProgram(p.prog);
      gl.deleteFramebuffer(target.fbo);
      return target.tex;
    }

    /** Matriz mundo -> Terra, com o planeta girado até o instante `time` (s). Linhas = eixos do Equador da Terra. */
    toEarth(time) {
      const a = this.spin0 + TAU * time / (LUA.tune.earth_day * 60);
      const c = Math.cos(a);
      const s = Math.sin(a);
      const [x, y, z] = this.axes.equator;
      const px = V.add(V.mul(x, c), V.mul(y, s)), py = V.sub(V.mul(y, c), V.mul(x, s));
      return [px[0], py[0], z[0], px[1], py[1], z[1], px[2], py[2], z[2]];
    }

    sky(scene) {
      const { gl, space, star, earth, axes } = this, [gx, gy, gz] = axes.galaxy, T = LUA.tune, bright = scene.stars || 1;
      const at = scene.earth || this.fixed.earth, right = V.norm(V.cross(at, [0, 1, 0]));
      space.use();
      G.bind(gl, space.unit.uMilky, this.milky);
      gl.uniform1f(space.u.uMilkyLight, T.milky_way * bright);
      gl.uniformMatrix3fv(space.u.uToGalaxy, false, [gx[0], gy[0], gz[0], gx[1], gy[1], gz[1], gx[2], gy[2], gz[2]]);
      this.tri.draw();

      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      star.use();
      gl.uniformMatrix3fv(star.u.uToWorld, false, axes.equator.flat());
      gl.uniform1f(star.u.uStarLight, T.star_light * bright);
      this.stars.draw();

      // o lado escuro da Terra tapa as estrelas
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      earth.use();
      G.bind(gl, earth.unit.uLand, this.land);
      G.bind(gl, earth.unit.uAir, this.air);
      gl.uniform3fv(earth.u.uRight, right);
      gl.uniform3fv(earth.u.uUp, V.cross(right, at));
      gl.uniformMatrix3fv(earth.u.uToEarth, false, this.toEarth(scene.time));
      gl.uniform1f(earth.u.uDrift, -CLOUD_DRIFT * scene.time / (T.earth_day * 60));
      this.quad.draw();
      gl.disable(gl.BLEND);
    }
  }

  LUA.Sky = Sky;
})();
