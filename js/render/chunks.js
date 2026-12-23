// PROTOTYPE - NOT FOR PRODUCTION
// Trechos de GLSL usados por vários shaders: o bloco do quadro, o chão, as sombras, a luz e a saída.
//
// Tudo é desenhado relativo ao olho (posição do mundo menos a câmera), para o float de 32 bits não
// tremer longe da origem. `bend` curva o mundo para baixo com a distância: é o horizonte da Lua.
'use strict';

(function () {
  const LUA = window.LUA = window.LUA || {};
  const C = LUA.gl.chunks, T = LUA.terrain;
  const f = x => Number.isInteger(x) ? x + '.0' : String(x);

  C.frame = `
layout(std140) uniform Frame {
  mat4 uViewProj; // relativo ao olho -> recorte
  mat4 uShadowMat[2]; // relativo ao olho -> mapa de sombra, de 0 a 1 (perto, longe)
  vec4 uEye; // xyz olho no mundo, w tempo em segundos
  vec4 uCamX; // direita da câmera na borda da tela, w = 1 / (2 raio da Lua)
  vec4 uCamY; // cima da câmera na borda da tela, w = ângulo de um pixel
  vec4 uCamZ; // frente da câmera
  vec4 uSun; // xyz direção do Sol, w intensidade
  vec4 uEarth; // xyz direção da Terra, w raio aparente em radianos
  vec4 uFill; // rgb luz fraca que chega na sombra, w tangente da altura do Sol
  vec4 uLampPos[3]; // lanternas: xyz relativo ao olho, w alcance em m
  vec4 uLampDir[3]; // xyz direção, w cosseno da borda do cone (-2 ilumina para todo lado)
  vec4 uLampColor[3]; // rgb intensidade a 1 m
  vec4 uSunColor; // rgb cor da luz do Sol, w parte do disco dele que aparece
};
/** A luz que vem do lado do Sol: a dele ou, no eclipse, a que sobra em volta da Terra. */
vec3 sunlight() { return uSun.w * uSunColor.rgb; }
vec3 bend(vec3 rel) {
  rel.y -= dot(rel.xz, rel.xz) * uCamX.w;
  return rel;
}
`;

  C.noise = `
float hash13(vec3 p) {
  p = fract(p * vec3(.1031, .1030, .0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.x + p.y) * p.z);
}
vec3 hash33(vec3 p) {
  p = fract(p * vec3(.1031, .1030, .0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.xxy + p.yxx) * p.zyx);
}
float valueNoise(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3. - 2. * f);
  return mix(mix(mix(hash13(i), hash13(i + vec3(1, 0, 0)), f.x),
      mix(hash13(i + vec3(0, 1, 0)), hash13(i + vec3(1, 1, 0)), f.x), f.y),
  mix(mix(hash13(i + vec3(0, 0, 1)), hash13(i + vec3(1, 0, 1)), f.x),
      mix(hash13(i + vec3(0, 1, 1)), hash13(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
`;

  // Mesmas contas de terrain.js: B-spline cúbica na camada macro, bilinear no detalhe.
  C.ground = `
#define MACRO_N ${T.MACRO_N}
#define MACRO_CELL ${f(T.MACRO_CELL)}
#define DETAIL_N ${T.DETAIL_N}
#define DETAIL_CELL ${f(T.DETAIL_CELL)}
uniform sampler2D uMacroG, uMacroS, uDetailG, uDetailS;
vec2 macroUv(vec2 xz) { return (xz / MACRO_CELL + .5) / float(MACRO_N); }
vec2 detailUv(vec2 xz) { return (xz / DETAIL_CELL + .5) / float(DETAIL_N); }
/** Parte do Sol que o relevo deixa passar a 'up' metros do chão; 'big' é a amostra de uMacroG neste ponto. */
float reliefLight(vec2 xz, float up, vec4 big, float soft) {
  vec2 s = texture(uMacroS, macroUv(xz)).rg;
  float far = smoothstep(-1., 1., (up - s.r) / s.g), local = uFill.w - big.r;
  vec4 d = texture(uDetailS, detailUv(xz));
  float rise = local < ${f(T.SLOPES[1])}
  ? mix(d.x, d.y, clamp((local - ${f(T.SLOPES[0])}) / ${f(T.SLOPES[1] - T.SLOPES[0])}, 0., 1.))
  : local < ${f(T.SLOPES[2])} ? mix(d.y, d.z, (local - ${f(T.SLOPES[1])}) / ${f(T.SLOPES[2] - T.SLOPES[1])})
  : mix(d.z, d.w, clamp((local - ${f(T.SLOPES[2])}) / ${f(T.SLOPES[3] - T.SLOPES[2])}, 0., 1.));
  return far * smoothstep(-soft, soft, up - rise * big.b) * smoothstep(0., .02, local + up);
}
`;
  C.groundHeight = `
uniform sampler2D uMacroH, uDetailH;
vec4 bspline(float t) {
  float s = 1. - t, t2 = t * t, t3 = t2 * t;
  return vec4(s * s * s, 3. * t3 - 6. * t2 + 4., -3. * t3 + 3. * t2 + 3. * t + 1., t3) / 6.;
}
float macroHeight(vec2 xz) {
  vec2 p = xz / MACRO_CELL, b = floor(p);
  ivec2 i = ivec2(b);
  vec4 wx = bspline(p.x - b.x), wz = bspline(p.y - b.y);
  float sum = 0.;
  for (int j = 0; j < 4; j++) {
    vec4 h = vec4(texelFetch(uMacroH, (i + ivec2(-1, j - 1)) & (MACRO_N - 1), 0).r,
        texelFetch(uMacroH, (i + ivec2(0, j - 1)) & (MACRO_N - 1), 0).r,
    texelFetch(uMacroH, (i + ivec2(1, j - 1)) & (MACRO_N - 1), 0).r,
        texelFetch(uMacroH, (i + ivec2(2, j - 1)) & (MACRO_N - 1), 0).r);
    sum += wz[j] * dot(wx, h);
  }
  return sum;
}
float detailLevel(vec2 xz, int l) {
  vec2 p = (xz / DETAIL_CELL + .5) / float(1 << l) - .5, b = floor(p), t = p - b;
  ivec2 i = ivec2(b);
  int m = (DETAIL_N >> l) - 1;
  return mix(mix(texelFetch(uDetailH, i & m, l).r, texelFetch(uDetailH, (i + ivec2(1, 0)) & m, l).r, t.x),
  mix(texelFetch(uDetailH, (i + ivec2(0, 1)) & m, l).r, texelFetch(uDetailH, (i + ivec2(1, 1)) & m, l).r, t.x), t.y);
}
/** Altura do chão. 'lod' 0 é o que a física usa;
subir borra o detalhe que a malha já não resolve. */
float groundHeight(vec2 xz, float lod) {
  lod = clamp(lod, 0., 9.);
  int l = int(lod);
  float d = detailLevel(xz, l), t = lod - float(l);
  if (t > 0.) d = mix(d, detailLevel(xz, l + 1), t);
  return macroHeight(xz) + d * textureLod(uMacroG, macroUv(xz), 0.).b;
}
`;

  C.shadow = `
uniform sampler2DShadow uShadowNear, uShadowFar;
float tap4(sampler2DShadow map, vec3 p, float r) {
  return .25 * (texture(map, p + vec3(-r, -r, 0)) + texture(map, p + vec3(r, -r, 0))
      + texture(map, p + vec3(-r, r, 0)) + texture(map, p + vec3(r, r, 0)));
}
/** Sombra dos objetos: mapa fino em volta do foco, mapa largo no resto, nada além dele. */
float objectShadow(vec3 rel) {
  vec3 a = (uShadowMat[0] * vec4(rel, 1.)).xyz, ea = abs(a - .5);
  if (max(ea.x, ea.y) < .49 && ea.z < .5) return tap4(uShadowNear, a, .7 / 2048.);
  vec3 b = (uShadowMat[1] * vec4(rel, 1.)).xyz, eb = abs(b - .5);
  if (max(eb.x, eb.y) < .49 && eb.z < .5) return mix(tap4(uShadowFar, b, .6 / 2048.), 1.,
      smoothstep(.42, .49, max(eb.x, eb.y)));
  return 1.;
}
`;

  C.light = `
const float PI = 3.14159265;
/**
* Reflexão do pó lunar: Lommel-Seeliger, com fase que devolve a luz para onde ela veio e o pico de
* oposição de Hapke. É por isso que a Lua cheia parece um disco chapado e que há um clarão em volta da
* sombra da própria cabeça.
*/
float regolith(float mu0, float mu, float cosPhase) {
  float g = acos(clamp(cosPhase, -.9999, .9999)), phase = .36 + .72 * exp(-1.6 * g), surge = 1.
      + .5 / (1. + tan(g * .5) / .055);
  return mu0 / (mu0 + max(mu, .09) + .05) * phase * surge;
}
/** Brilho especular GGX, já multiplicado por n.l. */
float ggx(vec3 n, vec3 v, vec3 l, float rough) {
  vec3 h = normalize(v + l);
  float a = max(rough * rough, .002), a2 = a * a, nh = max(dot(n, h), 0.), nl = max(dot(n, l), 0.),
      nv = max(dot(n, v), 1e-3), d = nh * nh * (a2 - 1.) + 1., k = a * .5;
  return a2 / (PI * d * d) * .25 / ((nl * (1. - k) + k) * (nv * (1. - k) + k)) * nl;
}
/**
* Soma das lanternas. Com dusty = 1, chão de pó, que devolve a luz para quem ilumina e por isso não apaga de
* raspão, como apagaria uma superfície comum.
*/
vec3 lamps(vec3 rel, vec3 n, vec3 v, float dusty) {
  vec3 sum = vec3(0);
  for (int i = 0; i < 3; i++) {
    vec3 to = uLampPos[i].xyz - rel;
    float d2 = dot(to, to), d = sqrt(d2) + 1e-4;
    vec3 l = to / d;
    float cone = uLampDir[i].w < -1. ? 1.
        : smoothstep(uLampDir[i].w, mix(uLampDir[i].w, 1., .45), dot(-l, uLampDir[i].xyz)),
        reach = clamp(1. - d / max(uLampPos[i].w, .01), 0., 1.);
    float nl = max(dot(n, l), 0.), back = mix(nl, regolith(nl, max(dot(n, v), 0.), dot(l, v)), dusty);
    sum += uLampColor[i].rgb * cone * reach * reach * back / (d2 + uLampColor[i].w);
  }
  return sum;
}
/**
* O que uma superfície lisa reflete: chão claro embaixo, espaço preto em cima e a Terra no lugar dela, tão clara quanto a
* parte dela que está de dia vista daqui.
*/
vec3 environment(vec3 r, float rough, vec3 groundLight) {
  float soft = mix(.015, .8, rough), size = uEarth.w + rough * .5,
      seen = smoothstep(cos(size * 1.15), cos(size * .85), dot(r, uEarth.xyz)) * (.8 - .8 * dot(uSun.xyz, uEarth.xyz));
  return groundLight * smoothstep(soft, -soft, r.y) * mix(1.25, 1., rough)
      + vec3(.35, .55, .95) * seen * .35 * (uEarth.w * uEarth.w) / (size * size);
}
`;

  // A cor vai para o alvo já comprimida (x / (1 + max)), para o antialias da borda clara contra o céu preto sair
  // certo.
  C.output = `
layout(location = 0) out vec4 outColor;
/** Um número de 0 a 1 para cada ponto da tela, sem formar desenho: com ele dá para sumir com parte dos pontos. */
float dither() { return fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))); }
vec3 encode(vec3 c) {
  c = max(c, 0.);
  c /= 1. + max(c.r, max(c.g, c.b));
#ifdef LDR
  c = sqrt(c);
#endif
  return c;
}
`;
  C.decode = `
vec3 decode(vec3 c) {
#ifdef LDR
  c *= c;
#endif
  return c / max(1. - max(c.r, max(c.g, c.b)), .0025);
}
`;
  C.fullscreen = `
out vec2 vUv;
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  vUv = p;
  gl_Position = vec4(p * 2. - 1., 1., 1.);
}
`;
})();
