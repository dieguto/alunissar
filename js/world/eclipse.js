// PROTOTYPE - NOT FOR PRODUCTION
// Eclipse total do Sol visto da Lua: a Terra atravessa o céu, para na frente do Sol e volta para o lugar dela. Tudo sai de
// um número só, o ângulo entre os centros dos dois discos (`gap`): a direção da Terra, a parte do Sol que ainda aparece e,
// por ela, a luz. Não desenha nem sabe de partida; quem chama `update` decide quando o relógio anda.
//
// Licença: vista da Lua, a Terra fica parada no céu e é o Sol que anda, meio grau por hora. Aqui o Sol não pode sair do
// lugar, porque as sombras do relevo foram calculadas para ele. Então quem anda é a Terra, pela mesma eclíptica.
'use strict';

(function () {
  const LUA = window.LUA = window.LUA || {};
  const M = LUA.math, V = LUA.v3, { clamp, lerp, smooth, DEG } = M;
  const SUN = 0.00465;      // rad: raio aparente do Sol, o mesmo do desenho do céu
  const DEEP = 0.35 * DEG;  // quanto o meio da Terra chega perto do meio do Sol
  const DARK = 0.12;        // parte do Sol que ainda aparece quando já se perde gente de vista

  class Eclipse {
    /**
     * @param {{sun: number[], earth: number[], earthRadius: number, wait: number}} o as direções fixas de
     * LUA.skyDirections, e quantos s até a Terra encostar no Sol
     */
    constructor({ sun, earth, earthRadius, wait }) {
      const T = LUA.tune, away = Math.acos(clamp(V.dot(sun, earth), -1, 1));
      const touch = earthRadius + SUN, inside = earthRadius - SUN; // o primeiro contato, e o Sol todo escondido
      const { eclipse_glide: glide, eclipse_fade: fade, eclipse_total: total } = T;
      Object.assign(this, {
        sun, home: earth, radius: earthRadius, clock: 0,
        /** Para onde a Terra vai quando se afasta do Sol: perpendicular a ele, no plano dos dois. */
        side: V.norm(V.mad(earth, sun, -V.dot(sun, earth))),
        /** As fases, em ordem: nome, segundos e o ângulo em cada instante dela, de 0 a 1. */
        phases: [
          ['wait', Math.max(0, wait - glide), () => away],
          ['coming', glide, u => lerp(away, touch, smooth(0, 1, u))],
          ['closing', fade, u => lerp(touch, inside, u)],
          ['total', total, u => lerp(inside, DEEP, Math.sin(Math.PI * u))],
          ['opening', fade, u => lerp(inside, touch, u)],
          ['going', glide, u => lerp(touch, away, smooth(0, 1, u))],
          ['over', Infinity, () => away],
        ],
      });
    }

    update(dt) { this.clock += dt; }

    /** Acaba agora, onde quer que esteja. */
    end() { this.clock = Infinity; }

    /** A fase em curso e quanto dela já passou, de 0 a 1. */
    get now() {
      let t = this.clock;
      for (const [name, time, gap] of this.phases) {
        if (t < time || time === Infinity) return { name, u: time === Infinity ? 0 : t / time, gap };
        t -= time;
      }
      return null; // não chega aqui: a última fase não acaba
    }

    get phase() { return this.now.name; }

    /** Ângulo entre o meio da Terra e o meio do Sol (rad). */
    get gap() {
      const { u, gap } = this.now;
      return gap(u);
    }

    /** Direção da Terra. */
    get earth() {
      const a = this.gap;
      return V.add(V.mul(this.sun, Math.cos(a)), V.mul(this.side, Math.sin(a)));
    }

    /**
     * Parte do disco do Sol que aparece, de 0 a 1. A Terra é tão maior que a borda dela corta o Sol quase em linha reta:
     * é a área de um segmento de círculo.
     */
    get light() {
      const x = clamp((this.gap - this.radius) / SUN, -1, 1);
      return 0.5 + (x * Math.sqrt(1 - x * x) + Math.asin(x)) / Math.PI;
    }

    get dark() { return this.light < DARK; }
  }

  LUA.Eclipse = Eclipse;
})();
