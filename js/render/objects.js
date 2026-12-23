// PROTOTYPE - NOT FOR PRODUCTION
// Desenha nave, astronauta, robô e o resto que tem esqueleto. Um só programa para todos: metal, tecido,
// manta térmica amassada e luzes saem dos atributos de cada vértice. A luz indireta vem do chão claro
// em volta, porque não há céu para iluminar.
'use strict';

(function () {
  const LUA = window.LUA = window.LUA || {};
  const G = LUA.gl, MAX_BONES = 32;
  const SIZE = 60; // m: raio de quem não diz o seu (`size`), folgado o bastante para nunca sumir à toa

  /** Centro de um objeto no mundo: a junta do primeiro osso. */
  const center = ({ rig: { world: [w] } }) => [w[12], w[13], w[14]];

  const SKIN = `
layout(location = 0) in vec3 aPos;
layout(location = 5) in vec4 aBone;
uniform mat4 uBones[${MAX_BONES}];
vec3 skin(vec3 p) {
  return mix((uBones[int(aBone.x)] * vec4(p, 1.)).xyz, (uBones[int(aBone.y)] * vec4(p, 1.)).xyz, aBone.z / 255.);
}
vec3 skinDir(vec3 d) {
  return mix(mat3(uBones[int(aBone.x)]) * d, mat3(uBones[int(aBone.y)]) * d, aBone.z / 255.);
}
`;
  const VS = `
#include <frame>
${SKIN}
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec2 aUv;
layout(location = 3) in vec4 aColor;
layout(location = 4) in vec4 aMat;
uniform int uSkip; // um bit por osso que não aparece
uniform bool uTeam; // pintura da nação: sem ela valem as cores do modelo
uniform vec3 uTint[3];
uniform vec4 uTeamUv; // deslocamento no atlas até a bandeira e até o nome da nave
out vec3 vRel, vRest, vNormal, vRestNormal;
out vec2 vUv;
out vec4 vColor, vMat;
void main() {
  vRel = skin(aPos);
  vRest = aPos;
  vNormal = skinDir(aNormal);
  vRestNormal = aNormal;
  int team = uTeam ? int(aBone.w) : 0;
  vUv = aUv + (team == 3 ? uTeamUv.xy : team == 4 ? uTeamUv.zw : vec2(0));
  vColor = vec4(team == 1 ? uTint[0] : team == 2 ? uTint[1] : team == 5 ? uTint[2] : aColor.rgb, aColor.a);
  vMat = aMat;
  gl_Position = uViewProj * vec4(bend(vRel), 1.);
  if ((uSkip >> int(aBone.z < 128. ? aBone.x : aBone.y) & 1) == 1) gl_Position = vec4(0, 0, 2, 1);
}`;

  const FS = `
#include <frame>
#include <noise>
#include <ground>
#include <shadow>
#include <light>
#include <output>
in vec3 vRel, vRest, vNormal, vRestNormal;
in vec2 vUv;
in vec4 vColor, vMat;
uniform sampler2D uAtlas;
uniform vec4 uBase; // altura do chão embaixo, poeira (0 a 1), até que altura ela sobe (m), brilho das luzes próprias
uniform vec3 uGroundLight; // luz que o chão em volta devolve
uniform float uVeil; // parte dos pontos que não aparece, de quem está na frente da câmera
// de frente para a luz, uma peça branca é 30 vezes mais clara que o chão rasante: a foto não aguenta
const float SUN_ON_THINGS = .25;

/** Manta térmica: facetas de vários tamanhos, cada uma com a sua inclinação; 'crease' escurece os vincos. */
vec3 crumple(vec3 p, out float crease) {
  vec3 sum = vec3(0);
  float scale = 12., weight = 1.;
  crease = 1.;
  for (int o = 0; o < 2; o++) {
    vec3 q = p * scale, c = floor(q), id = c;
    float near = 9., next = 9.;
    for (int k = 0; k < 8; k++) {
      vec3 g = c + vec3(k & 1, (k >> 1) & 1, (k >> 2) & 1) * sign(fract(q) - .5 + 1e-4), d = g + hash33(g) - q;
      float l = dot(d, d);
      if (l < near) {
        next = near;
        near = l;
        id = g;
      } else {
        next = min(next, l);
      }
    }
    crease *= 1. - weight * .55 * smoothstep(.13, .0, next - near);
    sum += (hash33(id + 7.) - .5) * weight;
    scale *= 2.9;
    weight *= .7;
  }
  return sum;
}

void main() {
  if (dither() < uVeil) discard;
  vec4 ink = texture(uAtlas, vUv);
  vec3 albedo = mix(pow(vColor.rgb, vec3(2.2)), pow(ink.rgb / max(ink.a, 1e-3), vec3(2.2)), ink.a);
  float metal = vMat.x * (1. - ink.a), rough = mix(vMat.y, max(vMat.y, .45), ink.a);
  float foil = vMat.z * (1. - ink.a * .7), cloth = vMat.w, glow = vColor.a;
  vec3 v = normalize(-vRel), n = normalize(vNormal), l = uSun.xyz;
  if (!gl_FrontFacing) n = -n;
  vec2 xz = vRel.xz + uEye.xz;
  float up = vRel.y + uEye.y - uBase.x;

  if (foil > .01) {
    float crease;
    n = normalize(n + crumple(vRest, crease) * foil * .7);
    albedo *= mix(1., crease, foil);
  }
  if (cloth > .01) { // dobras largas e trama fina
    vec3 q = vRest * 17.;
    float e = .35, a = valueNoise(q), t = valueNoise(vRest * 420.);
    vec3 slope = a - vec3(valueNoise(q + vec3(e, 0, 0)), valueNoise(q + vec3(0, e, 0)), valueNoise(q + vec3(0, 0, e)));
    n = normalize(n + cloth * (.21 / e * slope + (t - .5) * .16));
    albedo *= 1. - cloth * .12 * t;
  }
  // o pó gruda: sobe das botas para cima, falhado
  float dirt = uBase.y * smoothstep(uBase.z, uBase.z * .25, up)
      * smoothstep(.15, .75, valueNoise(vRest * 9.) * .6 + valueNoise(vRest * 31.) * .4 + uBase.y * .3);
  dirt = max(dirt, uBase.y * .35 * smoothstep(.55, 1., vRestNormal.y)) * (1. - glow);
  albedo = mix(albedo, vec3(.15, .145, .137), dirt);
  metal *= 1. - dirt;
  rough = mix(rough, 1., dirt);

  float nl = max(dot(n, l), 0.), nv = max(dot(n, v), 1e-3);
  float side = dot(normalize(vNormal), l) * (gl_FrontFacing ? 1. : -1.);
  float sun = nl > 0. ? objectShadow(vRel + normalize(vNormal) * (gl_FrontFacing ? .018 : -.018))
      * reliefLight(xz, max(up, 0.), texture(uMacroG, macroUv(xz)), .03) * smoothstep(-.02, .06, side) : 0.;
  vec3 light = sunlight() * (SUN_ON_THINGS * sun);
  vec3 f0 = mix(vec3(.04), albedo, metal), diffuse = albedo * (1. - metal);
  vec3 fresnel = f0 + (max(vec3(1. - rough), f0) - f0) * pow(1. - nv, 5.);
  vec3 bounce = uGroundLight * (.5 - .5 * n.y) + uFill.rgb * 2. * (.5 + .5 * n.y);
  vec3 color = diffuse * (light * nl + bounce + lamps(vRel, n, v, 0.) * SUN_ON_THINGS)
      + light * f0 * min(ggx(n, v, l, max(rough, .06)), 24.)
      + fresnel * environment(reflect(-v, n), max(rough, foil * .85), uGroundLight) * (1. - foil * .35);
  // as rugas pequenas demais para desenhar espalham a luz
  color += f0 * foil * (light * (.05 + .3 * nl) + bounce * .7);
  color += albedo * glow * uBase.w;
  outColor = vec4(encode(color), 1.);
}`;

  const DEPTH_VS = `
#include <frame>
${SKIN}
uniform int uCascade;
void main() { gl_Position = vec4((uShadowMat[uCascade] * vec4(skin(aPos), 1.)).xyz * 2. - 1., 1.); }`;
  const DEPTH_FS = 'void main() {}';

  G.source('object', VS, FS);
  G.source('objectDepth', DEPTH_VS, DEPTH_FS);

  class Objects {
    constructor(gl, terrain, renderer) {
      Object.assign(this, { gl, terrain, renderer });
      this.program = G.program(gl, 'object');
      this.depth = G.program(gl, 'objectDepth');
      G.bind(
        gl, G.UNITS.uAtlas, G.texture(gl, { format: 'RGBA8', source: LUA.atlas.paint(), mips: true, aniso: true })
      );
    }

    shadow(scene, cascade) {
      const { gl, depth: p } = this;
      p.use();
      gl.uniform1i(p.u.uCascade, cascade);
      for (const o of scene.objects) {
        if (o.noShadow || !this.renderer.inShadow(scene, cascade, center(o), o.size || SIZE)) continue;
        gl.uniformMatrix4fv(p.u.uBones, false, o.rig.palette(scene.camera.eye));
        o.mesh.draw();
      }
    }

    /** Luz média do chão perto de um ponto: é ela que clareia o lado de sombra. */
    groundLight(x, z, sun) {
      let lit = 0;
      for (const [dx, dz] of [[0, 0], [2.5, 0], [-2.5, 0], [0, 2.5], [0, -2.5], [6, 4], [-6, -4], [4, -6], [-4, 6]]) {
        lit += this.terrain.sunlight(x + dx, this.terrain.height(x + dx, z + dz) + 0.02, z + dz);
      }
      return sun * 0.021 * lit / 9;
    }

    opaque(scene) {
      const { gl, program: p, terrain } = this;
      p.use();
      for (const o of scene.objects) {
        const at = center(o), [x, , z] = at;
        if (!this.renderer.inView(scene, at, o.size || SIZE)) continue;
        const g = this.groundLight(x, z, scene.sun.power), [red, green, blue] = scene.sun.color;
        gl.uniformMatrix4fv(p.u.uBones, false, o.rig.palette(scene.camera.eye));
        gl.uniform4f(
          p.u.uBase, o.ground === undefined ? terrain.height(x, z) : o.ground, o.dust || 0, o.dustTop || 1,
          o.glow === undefined ? 1 : o.glow
        );
        gl.uniform3f(p.u.uGroundLight, g * red, g * green * 0.975, g * blue * 0.93);
        gl.uniform1i(p.u.uSkip, o.skip || 0);
        gl.uniform1f(p.u.uVeil, o.veil || 0);
        gl.uniform1i(p.u.uTeam, o.team ? 1 : 0);
        if (o.team) {
          gl.uniform3fv(p.u.uTint, o.team.tint);
          gl.uniform4fv(p.u.uTeamUv, o.team.uv);
        }
        o.mesh.draw();
      }
    }
  }

  LUA.Objects = Objects;
})();
