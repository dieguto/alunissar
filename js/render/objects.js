// PROTOTYPE - NOT FOR PRODUCTION
// Desenha nave, astronauta, robô e o resto que tem esqueleto. Um só programa para todos: metal, tecido,
// manta térmica amassada e luzes saem dos atributos de cada vértice. A luz indireta vem do chão claro
// em volta, porque não há céu para iluminar.
'use strict';

(function () {
  const LUA = window.LUA = window.LUA || {};
  const G = LUA.gl, MAX_BONES = 32;

  const SKIN = `
layout(location = 0) in vec3 aPos;
layout(location = 5) in vec4 aBone;
uniform mat4 uBones[${MAX_BONES}];
vec3 skin(vec3 p) { return mix((uBones[int(aBone.x)] * vec4(p, 1.)).xyz, (uBones[int(aBone.y)] * vec4(p, 1.)).xyz, aBone.z / 255.); }
vec3 skinDir(vec3 d) { return mix(mat3(uBones[int(aBone.x)]) * d, mat3(uBones[int(aBone.y)]) * d, aBone.z / 255.); }
`;
  const VS = `
#include <frame>
${SKIN}
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec2 aUv;
layout(location = 3) in vec4 aColor;
layout(location = 4) in vec4 aMat;
out vec3 vRel, vRest, vNormal, vRestNormal; out vec2 vUv; out vec4 vColor, vMat;
void main() {
  vRel = skin(aPos); vRest = aPos; vNormal = skinDir(aNormal); vRestNormal = aNormal; vUv = aUv; vColor = aColor; vMat = aMat;
  gl_Position = uViewProj * vec4(bend(vRel), 1.);
}`;

  const FS = `
#include <frame>
#include <noise>
#include <ground>
#include <shadow>
#include <light>
#include <output>
in vec3 vRel, vRest, vNormal, vRestNormal; in vec2 vUv; in vec4 vColor, vMat;
uniform sampler2D uAtlas;
uniform vec4 uBase;        // altura do chão embaixo, poeira (0 a 1), até que altura ela sobe (m), brilho das luzes próprias
uniform vec3 uGroundLight; // luz que o chão em volta devolve
const float SUN_ON_THINGS = .36; // o traje branco no sol é 36 vezes mais claro que o chão rasante: a foto não aguenta

/** Manta térmica: facetas de tamanhos variados, cada uma com a sua inclinação. */
vec3 crumple(vec3 p, float amount) {
  vec3 sum = vec3(0); float scale = 13., weight = 1.;
  for (int o = 0; o < 2; o++) {
    vec3 q = p * scale, c = floor(q); float best = 9.; vec3 id = c;
    for (int k = 0; k < 8; k++) { vec3 g = c + vec3(k & 1, (k >> 1) & 1, (k >> 2) & 1) * sign(fract(q) - .5 + 1e-4), d = g + hash33(g) - q; float l = dot(d, d); if (l < best) { best = l; id = g; } }
    sum += (hash33(id + 7.) - .5) * weight; scale *= 2.7; weight *= .6;
  }
  return sum * amount;
}

void main() {
  vec4 ink = texture(uAtlas, vUv);
  vec3 albedo = mix(pow(vColor.rgb, vec3(2.2)), pow(ink.rgb / max(ink.a, 1e-3), vec3(2.2)), ink.a);
  float metal = vMat.x * (1. - ink.a), rough = mix(vMat.y, max(vMat.y, .45), ink.a), foil = vMat.z * (1. - ink.a * .7), cloth = vMat.w, glow = vColor.a;
  vec3 v = normalize(-vRel), n = normalize(vNormal), l = uSun.xyz; if (!gl_FrontFacing) n = -n;
  vec2 xz = vRel.xz + uEye.xz; float up = vRel.y + uEye.y - uBase.x;

  if (foil > .01) n = normalize(n + crumple(vRest, foil * 1.1));
  if (cloth > .01) { // dobras largas e trama fina
    vec3 q = vRest * 17.; float e = .35, a = valueNoise(q), t = valueNoise(vRest * 420.);
    n = normalize(n + cloth * (.42 * vec3(a - valueNoise(q + vec3(e, 0, 0)), a - valueNoise(q + vec3(0, e, 0)), a - valueNoise(q + vec3(0, 0, e))) / e * .5 + (t - .5) * .16));
    albedo *= 1. - cloth * .12 * t;
  }
  // o pó gruda: sobe das botas para cima, falhado
  float dirt = uBase.y * smoothstep(uBase.z, uBase.z * .25, up) * smoothstep(.15, .75, valueNoise(vRest * 9.) * .6 + valueNoise(vRest * 31.) * .4 + uBase.y * .3);
  dirt = max(dirt, uBase.y * .35 * smoothstep(.55, 1., vRestNormal.y)) * (1. - glow);
  albedo = mix(albedo, vec3(.15, .145, .137), dirt); metal *= 1. - dirt; rough = mix(rough, 1., dirt);

  float nl = max(dot(n, l), 0.), nv = max(dot(n, v), 1e-3), side = dot(normalize(vNormal), l) * (gl_FrontFacing ? 1. : -1.);
  float sun = nl > 0. ? objectShadow(vRel + normalize(vNormal) * (gl_FrontFacing ? .018 : -.018)) * reliefLight(xz, max(up, 0.), texture(uMacroG, macroUv(xz)), .03) * smoothstep(-.02, .06, side) : 0.;
  float light = uSun.w * SUN_ON_THINGS * sun;
  vec3 f0 = mix(vec3(.04), albedo, metal), diffuse = albedo * (1. - metal), fresnel = f0 + (max(vec3(1. - rough), f0) - f0) * pow(1. - nv, 5.);
  vec3 bounce = uGroundLight * (.5 - .5 * n.y) + uFill.rgb * 2. * (.5 + .5 * n.y);
  vec3 color = diffuse * (light * nl + bounce + lamps(vRel, n)) + light * f0 * min(ggx(n, v, l, max(rough, .06)), 24.) + fresnel * environment(reflect(-v, n), rough, uGroundLight);
  color += albedo * glow * uBase.w;
  outColor = vec4(encode(color), 1.);
}`;

  const DEPTH_VS = `
#include <frame>
${SKIN}
uniform int uCascade;
void main() { gl_Position = vec4((uShadowMat[uCascade] * vec4(skin(aPos), 1.)).xyz * 2. - 1., 1.); }`;
  const DEPTH_FS = 'void main() {}';

  class Objects {
    constructor(gl, terrain) {
      this.gl = gl; this.terrain = terrain;
      this.program = G.program(gl, 'object', VS, FS); this.depth = G.program(gl, 'objectDepth', DEPTH_VS, DEPTH_FS);
      G.bind(gl, G.UNITS.uAtlas, G.texture(gl, { format: 'RGBA8', source: LUA.atlas.paint(), mips: true, aniso: true }));
    }
    shadow(scene, cascade) {
      const { gl, depth: p } = this; p.use(); gl.uniform1i(p.u.uCascade, cascade);
      for (const o of scene.objects) { if (o.noShadow) continue; gl.uniformMatrix4fv(p.u.uBones, false, o.rig.palette(scene.camera.eye)); o.mesh.draw(); }
    }
    /** Luz média do chão perto de um ponto: é ela que clareia o lado de sombra. */
    groundLight(x, z, sun) {
      let lit = 0; for (const [dx, dz] of [[0, 0], [2.5, 0], [-2.5, 0], [0, 2.5], [0, -2.5], [6, 4], [-6, -4], [4, -6], [-4, 6]]) lit += this.terrain.sunlight(x + dx, this.terrain.height(x + dx, z + dz) + 0.02, z + dz);
      return sun * 0.021 * lit / 9;
    }
    opaque(scene) {
      const { gl, program: p, terrain } = this; p.use();
      for (const o of scene.objects) {
        const w = o.rig.world[0], x = w[12], z = w[14], g = this.groundLight(x, z, scene.sun.power);
        gl.uniformMatrix4fv(p.u.uBones, false, o.rig.palette(scene.camera.eye));
        gl.uniform4f(p.u.uBase, o.ground === undefined ? terrain.height(x, z) : o.ground, o.dust || 0, o.dustTop || 1, o.glow === undefined ? 1 : o.glow);
        gl.uniform3f(p.u.uGroundLight, g, g * 0.975, g * 0.93);
        if (o.inside) gl.disable(gl.CULL_FACE); o.mesh.draw(); if (o.inside) gl.enable(gl.CULL_FACE);
      }
    }
  }
  LUA.Objects = Objects;
})();
