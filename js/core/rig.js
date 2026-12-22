// PROTOTYPE - NOT FOR PRODUCTION
// Esqueleto e cinemática inversa. Todo modelo é desenhado em pose de repouso, no espaço do corpo, e
// os ossos só dizem onde fica cada junta: em repouso nenhum osso tem rotação. Assim a matriz que vai
// para a placa é mundo(osso) * translação(-junta), sem guardar matrizes inversas.
'use strict';

(function () {
  const LUA = window.LUA = window.LUA || {};
  const V = LUA.v3, Q = LUA.quat, M4 = LUA.mat4;

  class Rig {
    /**
     * @param {Array<{name: string, parent?: string, at: number[]}>} bones o pai vem antes do filho; `at` é a junta
     * no espaço do corpo
     */
    constructor(bones) {
      this.names = new Map(bones.map((b, i) => [b.name, i]));
      this.parent = bones.map(b => b.parent === undefined ? -1 : this.index(b.parent));
      this.at = bones.map(b => b.at);
      this.q = bones.map(() => Q.id());
      this.t = bones.map(() => [0, 0, 0]);
      this.s = bones.map(() => 1);
      this.world = bones.map(() => M4.id());
      this.data = new Float32Array(bones.length * 16);
    }

    index(name) {
      const i = this.names.get(name);
      if (i === undefined) throw new Error('osso inexistente: ' + name);
      return i;
    }

    /** Um bit por osso, para o desenho pular (`skip` do objeto). */
    mask(...names) { return names.reduce((bits, name) => bits | 1 << this.index(name), 0); }

    /** Rotação local do osso (em relação ao pai). */
    rot(name, q) {
      this.q[this.index(name)] = q;
      return this;
    }

    /** Deslocamento local da junta, somado à posição de repouso. */
    move(name, t) {
      this.t[this.index(name)] = t;
      return this;
    }

    /** Escala do osso e dos filhos; 0 esconde a peça. */
    size(name, s) {
      this.s[this.index(name)] = s;
      return this;
    }

    /** Volta à pose de repouso. */
    reset() {
      for (let i = 0; i < this.q.length; i++) {
        this.q[i] = Q.id();
        this.t[i] = [0, 0, 0];
        this.s[i] = 1;
      }
      return this;
    }

    /** Resolve a hierarquia. @param {number[]} body matriz corpo -> mundo */
    solve(body) {
      for (let i = 0; i < this.at.length; i++) {
        const p = this.parent[i], from = p < 0 ? [0, 0, 0] : this.at[p];
        const local = M4.trs(V.add(V.sub(this.at[i], from), this.t[i]), this.q[i], this.s[i]);
        this.world[i] = M4.mul(p < 0 ? body : this.world[p], local);
      }
      return this;
    }

    /** Onde está no mundo um ponto do modelo (em pose de repouso) preso a este osso. */
    point(name, p) {
      const i = this.index(name);
      return M4.point(this.world[i], V.sub(p, this.at[i]));
    }

    /** Direção no mundo de um vetor do modelo preso a este osso. */
    dir(name, d) { return M4.dir(this.world[this.index(name)], d); }

    /** Rotação do osso no mundo. @param {string|number} bone nome ou número */
    turn(bone) {
      const w = this.world[typeof bone === 'number' ? bone : this.index(bone)];
      return Q.basis([w[0], w[1], w[2]], [w[4], w[5], w[6]], [w[8], w[9], w[10]]);
    }

    /** Matrizes prontas para o shader, relativas ao olho: as contas grandes ficam em precisão dupla aqui. */
    palette(eye) {
      for (let i = 0; i < this.world.length; i++) {
        const w = this.world[i], a = this.at[i], o = i * 16;
        for (let k = 0; k < 12; k++) this.data[o + k] = w[k];
        for (let r = 0; r < 3; r++) {
          this.data[o + 12 + r] = w[12 + r] - (w[r] * a[0] + w[4 + r] * a[1] + w[8 + r] * a[2]) - eye[r];
        }
        this.data[o + 15] = 1;
      }
      return this.data;
    }
  }

  LUA.Rig = Rig;

  /**
   * Troca de animação sem tranco. No instante da troca guarda a diferença entre a pose que estava na tela e a
   * primeira da animação nova, e daí em diante soma essa diferença cada vez menor. Só a nova precisa rodar.
   */
  class Settle {
    /** @param {Rig} rig o primeiro osso é a raiz */
    constructor(rig) {
      this.rig = rig;
      this.k = 0;
      this.time = 1;
      this.old = null;
    }

    /** Guarda a pose da tela; a diferença é medida no próximo apply. @param {number} time s até sumir */
    start(time) {
      const { rig } = this, w = rig.world[0];
      this.old = {
        p: [w[12], w[13], w[14]],
        q: rig.turn(0),
        local: rig.q.slice(),
      };
      this.time = time;
      this.k = 1;
    }

    /** Esquece a diferença: o corpo mudou de lugar de propósito. */
    drop() {
      this.old = null;
      this.k = 0;
    }

    /** Corrige a pose recém-escrita, antes de resolver. @param {number[]} p @param {number[]} q raiz do corpo no mundo */
    apply(dt, p, q) {
      if (!this.k) return;
      const { rig, old } = this;
      const at = V.add(p, Q.rotate(q, V.add(rig.at[0], rig.t[0]))), turn = Q.mul(q, rig.q[0]);
      if (old) {
        this.gap = {
          p: V.sub(old.p, at),
          q: Q.mul(old.q, Q.conj(turn)),
          local: rig.q.map((now, i) => Q.mul(old.local[i], Q.conj(now))),
        };
        this.old = null;
      }
      this.k = Math.max(0, this.k - dt / this.time);
      const k = this.k * this.k * (3 - 2 * this.k), part = d => Q.slerp(Q.id(), d, k);
      const back = Q.conj(q);
      const world = V.mad(at, this.gap.p, k);
      rig.t[0] = V.sub(Q.rotate(back, V.sub(world, p)), rig.at[0]);
      for (let i = 1; i < rig.q.length; i++) rig.q[i] = Q.mul(part(this.gap.local[i]), rig.q[i]);
      rig.q[0] = Q.mul(back, Q.mul(part(this.gap.q), turn));
    }
  }

  LUA.Settle = Settle;

  /**
   * Cinemática inversa de dois ossos pela lei dos cossenos.
   * @param {number[]} root raiz (quadril, ombro) @param {number[]} target onde a ponta deve chegar
   * @param {number[]} pole para que lado o joelho dobra @param {number} l1 @param {number} l2 comprimentos
   * @returns {{mid: number[], end: number[], reached: boolean}} posições do joelho e da ponta
   */
  LUA.ik2 = function (root, target, pole, l1, l2) {
    const to = V.sub(target, root);
    const far = V.len(to);
    const max = (l1 + l2) * 0.9995;
    const min = Math.abs(l1 - l2) * 1.0005 + 1e-6;
    const d = Math.min(max, Math.max(min, far)), dir = far > 1e-6 ? V.mul(to, 1 / far) : [0, -1, 0];
    let side = V.reject(pole, dir);
    if (V.len(side) < 1e-5) side = V.reject(Math.abs(dir[1]) < 0.9 ? [0, 1, 0] : [0, 0, -1], dir);
    side = V.norm(side);
    const along = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
    const off = Math.sqrt(Math.max(0, l1 * l1 - along * along));
    return {
      mid: V.mad(V.mad(root, dir, along), side, off),
      end: V.mad(root, dir, d),
      reached: Math.abs(d - far) < 1e-4,
    };
  };
})();
