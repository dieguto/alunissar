// PROTOTYPE - NOT FOR PRODUCTION
// As poses de quem não está de pé: encolhido no mortal, largado na queda, rolando, se levantando e no banco do jipe.
// Aqui não há física: flip.js, tumble.js e ride.js dizem onde o corpo está; este arquivo põe quadril, peito, tornozelos
// e palmas no lugar e a cinemática inversa dobra joelhos e cotovelos. Nenhuma mão ou bota passa para baixo do chão.
//
// Cada pose é descrita por pontos: { hipP, hipQ, chestQ, headQ, ankles, point, palms, elbows, flat }.
'use strict';

(function () {
  const LUA = window.LUA = window.LUA || {};
  const M = LUA.math, V = LUA.v3, Q = LUA.quat;
  const { DEG, lerp, smooth, clamp } = M;
  const { SIDES, NAME, HIPS, CHEST, LEG, ARM } = LUA.AstronautBody.SHAPE;
  const COM = LUA.Tumble.COM;

  const FOLD = { leg: 0.37, arm: 0.3 }; // m: o traje inflado não deixa joelho e cotovelo fecharem mais que isso
  const CLEAR = { palm: 0.045, ankle: 0.1, toe: 0.045, elbow: 0.09, knee: 0.115 }; // m acima do chão
  const WRIST = 1.6; // rad que o punho dobra
  const FINGERTIP = 0.19; // m do punho à ponta dos dedos
  const TWIST = 14; // 1/s: braço e perna giram em volta de si mesmos devagar, nunca de um quadro para outro
  const WHIP = 24; // rad/s: o mais depressa que cotovelo ou joelho dá a volta no próprio membro
  // tempo (s) para passar da pose anterior a cada uma destas
  const SETTLE = { flip: 0.22, tumble: 0.16, roll: 0.3, rise: 0.2, ride: 0.2, free: 0.3 };

  const mix3 = (a, b, k) => V.lerp(a, b, k);
  /** Ponto do lado i a partir da medida do lado direito. */
  const mirror = (p, i) => [p[0] * SIDES[i], p[1], p[2]];
  /** Para onde os dedos apontam com a mão espalmada, no espaço do peito. */
  const FINGERS = i => [SIDES[i] * 0.5, 1, -0.2];

  // ---- escrever uma pose no esqueleto ---------------------------------------------------------------------------
  /** Afasta a ponta da raiz até a menor distância que a junta permite. */
  function unfold(root, tip, min) {
    const d = V.sub(tip, root), l = V.len(d);
    return l >= min ? tip : V.mad(root, l > 1e-4 ? V.mul(d, 1 / l) : [0, -1, 0], min);
  }

  /**
   * Joelho ou cotovelo que ficaria enterrado gira em volta da reta entre a raiz e a ponta até sair do chão.
   * @returns {number[]} para que lado a junta deve apontar
   */
  function lift(root, tip, pole, upper, lower, floor, clear) {
    if (!floor) return pole;
    const mid = LUA.ik2(root, tip, pole, upper, lower).mid, need = floor(mid[0], mid[2]) + clear;
    if (mid[1] >= need) return pole;
    const dir = V.norm(V.sub(tip, root)), up = V.norm(V.reject([0, 1, 0], dir)), now = V.norm(V.reject(pole, dir));
    let lo = 0, hi = 1, best = up;
    for (let k = 0; k < 6; k++) {
      const w = (lo + hi) / 2, side = V.norm(V.add(V.mul(now, 1 - w), V.mul(up, w)));
      if (LUA.ik2(root, tip, side, upper, lower).mid[1] >= need) {
        hi = w;
        best = side;
      } else {
        lo = w;
      }
    }
    return best;
  }

  /**
   * Para que lado da reta raiz-ponta a junta sai, no mundo. Segue o lado pedido, mas parte sempre do lado do quadro
   * anterior: com o membro quase esticado o pedido não quer dizer nada, e sem memória ele viraria do avesso.
   * @param {object} pose traz em `memory` o lado anterior de cada membro, no espaço do osso pai
   */
  function sideOf(pose, key, parentQ, dir, wish) {
    const want = V.reject(wish, dir), sure = Math.min(1, V.len(want) / (V.len(wish) || 1));
    const last = pose.memory[key] && V.reject(Q.rotate(parentQ, pose.memory[key]), dir);
    const known = last && V.len(last) > 0.05;
    if (sure < 1e-3) return known ? V.norm(last) : V.norm(V.reject(Math.abs(dir[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], dir));
    return V.norm(known ? V.damp(V.norm(last), V.norm(want), TWIST * sure, pose.dt) : want);
  }

  /**
   * Fecha o lado da junta para este quadro: em volta da reta raiz-ponta ela não gira mais depressa que um chicote,
   * nem para sair do chão. Guarda o que foi usado.
   */
  function swing(pose, key, parentQ, dir, side) {
    const last = pose.memory[key] && V.reject(Q.rotate(parentQ, pose.memory[key]), dir);
    if (last && V.len(last) > 0.05) {
      const from = V.norm(last), turn = Math.atan2(V.dot(V.cross(from, side), dir), V.dot(from, side));
      const most = WHIP * pose.dt;
      if (Math.abs(turn) > most) side = Q.rotate(Q.axis(dir, Math.sign(turn) * most), from);
    }
    pose.memory[key] = Q.rotate(Q.conj(parentQ), side);
    return side;
  }

  function writeLeg(rig, pose, i) {
    const n = NAME[i], { hipP, hipQ } = pose;
    const hip = V.add(hipP, Q.rotate(hipQ, [LEG.x * SIDES[i], LEG.hip - HIPS[1], 0]));
    const ankle = unfold(hip, pose.ankles[i], FOLD.leg);
    const knee = Q.rotate(hipQ, [SIDES[i] * 0.2, 0, -1]);
    const { mid, end } = LUA.ik2(hip, ankle, knee, LEG.upper, LEG.lower);
    const dir = V.norm(V.sub(ankle, hip));
    const free = sideOf(pose, 'knee' + i, hipQ, dir, knee);
    const side = swing(
      pose, 'knee' + i, hipQ, dir, lift(hip, ankle, free, LEG.upper, LEG.lower, pose.floor, CLEAR.knee - 0.02)
    );
    const across = V.norm(V.cross(dir, side));
    const up = Q.aimHinge(V.sub(mid, hip), across), low = Q.aimHinge(V.sub(end, mid), across);
    let foot = pose.feet ? pose.feet[i] : Q.mul(low, Q.x(-pose.point[i]));
    if (pose.floor) { // a ponta da bota não entra no chão: levanta só o que falta
      const dir = Q.rotate(foot, [0, 0, -1]), toe = V.mad(end, dir, 0.24);
      const least = Math.asin(clamp((pose.floor(toe[0], toe[2]) + CLEAR.toe - end[1]) / 0.24, -1, 1));
      const now = Math.asin(clamp(dir[1], -1, 1));
      if (least > now) foot = Q.mul(Q.axis(V.norm(V.cross(dir, [0, 1, 0])), least - now), foot);
    }
    rig.rot('thigh' + n, Q.mul(Q.conj(hipQ), up))
      .rot('shin' + n, Q.mul(Q.conj(up), low))
      .rot('foot' + n, Q.mul(Q.conj(low), foot));
  }

  /** Direção da mão neste quadro: espalmada no chão os dedos deitam, no ar ela segue o braço. */
  function handOf(pose, shoulder, palm, i) {
    const reach = V.norm(V.sub(palm, shoulder)), out = pose.fingers ? pose.fingers[i] : Q.rotate(pose.chestQ, FINGERS(i));
    const flat = V.norm([out[0] + reach[0] * 0.6, 0, out[2] + reach[2] * 0.6]);
    const wish = V.norm(mix3(reach, flat, pose.flat ? pose.flat[i] : 0)), was = pose.memory['hand' + i];
    return pose.memory['hand' + i] = was ? V.norm(V.damp(was, wish, TWIST, pose.dt)) : wish;
  }

  /** Vai de um giro ao outro sem passar de `most` radianos. */
  function turned(a, b, most) {
    const angle = 2 * Math.acos(Math.min(1, Math.abs(a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3])));
    return angle > most ? Q.slerp(a, b, most / angle) : b;
  }

  /** Dobra um braço até a palma chegar a um ponto. @returns {object} giros no mundo e onde ficou a ponta dos dedos */
  function bendArm(pose, shoulder, palm, hand, i) {
    const { chestQ } = pose, key = 'elbow' + i;
    const wrist = V.mad(unfold(shoulder, palm, FOLD.arm), hand, -ARM.palm), dir = V.norm(V.sub(wrist, shoulder));
    const free = sideOf(pose, key, chestQ, dir, pose.elbows[i]);
    const side = swing(pose, key, chestQ, dir, lift(shoulder, wrist, free, ARM.upper, ARM.lower, pose.floor, CLEAR.elbow));
    const { mid, end } = LUA.ik2(shoulder, wrist, side, ARM.upper, ARM.lower);
    const across = V.norm(V.cross(side, dir));
    const up = Q.aimHinge(V.sub(mid, shoulder), across), low = Q.aimHinge(V.sub(end, mid), across);
    // o punho dobra pelo caminho mais curto, só até onde a luva deixa, e sem dar a volta num quadro
    const back = Q.conj(low), toHand = Q.between([0, -1, 0], Q.rotate(back, hand)), last = pose.memory['wrist' + i];
    let wristQ = turned(Q.id(), toHand, WRIST);
    if (last) wristQ = turned(last, wristQ, WHIP * 0.6 * pose.dt);
    pose.memory['wrist' + i] = wristQ;
    const palmQ = Q.mul(low, wristQ);
    return { up, low, palmQ, tip: V.add(end, Q.rotate(palmQ, [0, -FINGERTIP, 0])) };
  }

  function writeArm(rig, pose, chestP, i) {
    const n = NAME[i], { chestQ, floor } = pose;
    const shoulder = V.add(chestP, Q.rotate(chestQ, V.sub([ARM.x * SIDES[i], ARM.shoulder, 0], CHEST)));
    const palm = pose.palms[i], hand = handOf(pose, shoulder, palm, i), before = { ...pose.memory };
    let arm = bendArm(pose, shoulder, palm, hand, i);
    const under = floor ? floor(arm.tip[0], arm.tip[2]) + CLEAR.palm - arm.tip[1] : 0;
    if (under > 0) { // dedos enterrados: o braço inteiro sobe o que faltou
      Object.assign(pose.memory, before);
      arm = bendArm(pose, shoulder, V.add(palm, [0, under, 0]), hand, i);
    }
    // rede de proteção: mão que passa rente ao ombro inverte o braço inteiro, e isso também leva alguns quadros
    const ease = (bone, q) => {
      const last = pose.memory[bone + n];
      return pose.memory[bone + n] = last ? turned(last, q, WHIP * pose.dt) : q;
    };
    rig.rot('arm' + n, ease('arm', Q.mul(Q.conj(chestQ), arm.up)))
      .rot('fore' + n, ease('fore', Q.mul(Q.conj(arm.up), arm.low)))
      .rot('hand' + n, Q.mul(Q.conj(arm.low), arm.palmQ));
  }

  /**
   * Passa a pose para o esqueleto.
   * @param {LUA.Rig} rig
   * @param {object} pose tudo no mesmo espaço
   * @param {{p: number[], q: number[]}} [root] raiz do corpo nesse espaço; sem ela a pose já está no espaço do corpo
   */
  function write(rig, pose, root = { p: [0, 0, 0], q: Q.id() }) {
    const back = Q.conj(root.q);
    rig.move('hips', V.sub(Q.rotate(back, V.sub(pose.hipP, root.p)), HIPS)).rot('hips', Q.mul(back, pose.hipQ));
    rig.rot('chest', Q.mul(Q.conj(pose.hipQ), pose.chestQ)).rot('head', Q.mul(Q.conj(pose.chestQ), pose.headQ));
    const chestP = V.add(pose.hipP, Q.rotate(pose.hipQ, V.sub(CHEST, HIPS)));
    for (let i = 0; i < 2; i++) {
      writeLeg(rig, pose, i);
      writeArm(rig, pose, chestP, i);
    }
  }

  // ---- mortal ------------------------------------------------------------------------------------------------------
  // tornozelo a partir da junta do quadril, no lado direito
  const LEGS = { open: [0.018, -0.79, 0.03], tuck: [0.05, -0.44, -0.23] };
  const HANDS = { throw: [0.27, 1.93, -0.16], open: [0.62, 1.3, -0.14] };

  /** @returns {{p: number[], q: number[]}} raiz do corpo girada em volta do centro de massa */
  function flipPose(body, dt, s) {
    const { flip } = s, k = smooth(0, 1, flip.tuck), way = flip.back ? 1 : -1;
    // aberto, o corpo arqueia para o lado do giro; fechado, o tronco desce sobre as coxas
    const lean = lerp(-7 * way, 27, k) * DEG;
    const hipQ = Q.x(-lean * 0.45), chestQ = Q.x(-lean);
    const hipP = [0, HIPS[1] - 0.02 * k, 0.05 * k];
    const ankles = SIDES.map((side, i) => {
      const joint = V.add(hipP, Q.rotate(hipQ, [LEG.x * side, LEG.hip - HIPS[1], 0]));
      const open = V.add(LEGS.open, [0, 0, 0.09 * way * (1 - k) + 0.05 * side * (1 - k)]);
      return V.add(joint, mirror(mix3(open, LEGS.tuck, k), i));
    });
    const up = 1 - smooth(0.12, 0.6, flip.age);
    const palms = SIDES.map((side, i) => {
      const free = mix3(HANDS.open, HANDS.throw, up);
      const shin = [ankles[i][0] * side + 0.075, ankles[i][1] + 0.3, ankles[i][2] - 0.21]; // segura a canela pela frente
      return mirror(mix3(free, shin, k), i);
    });
    write(body.rig, {
      memory: body.memory, dt,
      hipP, hipQ, chestQ, ankles, palms,
      headQ: Q.x((flip.back ? 14 * (1 - k) : -6) * DEG - 16 * DEG * k),
      point: [0.5, 0.5],
      elbows: SIDES.map(side => [side * 0.9, -0.35, 0.5]),
    });
    const turn = Q.y(s.yaw), com = V.add(s.pos, Q.rotate(turn, COM)), q = Q.mul(flip.q, turn);
    // os pés ficam guardados como se o corpo estivesse em pé, para a chegada saber onde fincar
    body.feet.forEach((f, i) => {
      const rel = Q.rotate(turn, [LEG.x * SIDES[i] * 1.1, 0, 0]);
      f.carry(V.add(s.pos, rel), s.yaw);
      f.heel = 0;
    });
    body.takeoff = body.takeoff || [[0, 0, 0], [0, 0, 0]];
    return { p: V.sub(com, Q.rotate(q, COM)), q };
  }

  // ---- queda e rolar -------------------------------------------------------------------------------------------------
  // pontos no espaço do corpo, no lado direito: no ar, de bruços e de costas
  const PALM = { air: [0.5, 1.66, -0.32], prone: [0.4, 1.31, -0.25], supine: [0.66, 1.14, 0.2] };
  const ANKLE = { air: [0.17, 0.27, 0.05], prone: [0.14, 0.11, 0.02], supine: [0.17, 0.17, -0.1] };
  const LAG = 10; // 1/s: braços e pernas se atrasam em relação ao tronco que gira

  /** Corpo largado sobre o sólido da queda. @param {{p: number[], q: number[]}} root */
  function sprawl(body, dt, root) {
    const floor = body.groundAt, { q } = root, com = V.add(root.p, Q.rotate(q, COM));
    const facing = Q.rotate(q, [0, 0, -1])[1];
    const low = 1 - smooth(0.45, 1.1, com[1] - floor(com[0], com[2]));
    const prone = low * smooth(0.1, 0.75, -facing), supine = low * smooth(0.1, 0.75, facing);
    const target = (t, i) => mirror(mix3(mix3(t.air, t.prone, prone), t.supine, supine), i);
    const loose = [0, 1, 2, 3].map(k => {
      const i = k % 2, at = k < 2 ? target(PALM, i) : target(ANKLE, i);
      if (k > 1) at[2] += (i ? -0.2 : 0.17) * (1 - low); // no ar as pernas pedalam
      return Q.rotate(q, V.sub(at, COM));
    });
    body.limbs = body.limbs ? body.limbs.map((l, k) => V.damp(l, loose[k], LAG, dt)) : loose;
    const land = (p, clear) => { // não entra no chão, e deitado encosta nele
      const y = floor(p[0], p[2]) + clear;
      return [p[0], Math.max(lerp(p[1], y, Math.max(prone, supine)), y), p[2]];
    };
    const palms = [0, 1].map(i => land(V.add(com, body.limbs[i]), CLEAR.palm));
    const ankles = [2, 3].map(i => land(V.add(com, body.limbs[i]), CLEAR.ankle));
    const flat = palms.map(p => 1 - smooth(0.05, 0.25, p[1] - floor(p[0], p[2])));
    // cotovelos para fora: de bruços sobem para as costas, de costas ficam ao lado do corpo
    const guide = SIDES.map((s, i) => [
      Q.rotate(q, mix3([s * 0.7, -0.6, -0.1], [s, -0.2, 0.55], prone)), Q.rotate(q, FINGERS(i)),
    ]);
    body.guide = body.guide ? body.guide.map((g, i) => g.map((v, k) => V.damp(v, guide[i][k], LAG, dt))) : guide;
    write(body.rig, {
      memory: body.memory, dt,
      hipP: V.add(root.p, Q.rotate(q, HIPS)),
      hipQ: q,
      chestQ: Q.mul(q, Q.x(5 * DEG * prone)),
      headQ: Q.mul(q, Q.x((26 * prone - 14 * supine) * DEG)),
      ankles, palms, flat, floor,
      point: [0, 1].map(() => lerp(0.55, 1.4, prone)),
      elbows: body.guide.map(g => g[0]),
      fingers: body.guide.map(g => g[1]),
    }, root);
    return root;
  }

  // ---- levantar ------------------------------------------------------------------------------------------------------
  const KNEEL = 0.42; // fração do empurrão que vai do chão até ficar de joelhos
  const TOES = { from: 0.06, to: 0.36, high: 0.265, flat: 2.85, tucked: 1.15 }; // a bota deitada vira e apoia a ponta
  const LEAD = 0.06; // m: o ponto de chegada fica isto à frente dos joelhos
  // meia ajoelhada e subida: fração do tempo, quadril (à frente, altura), inclinação do quadril e do peito (graus)
  const CLIMB = [
    { t: KNEEL, a: 0, h: 0.56, pelvis: 26, chest: 34 },
    { t: 0.66, a: 0.03, h: 0.58, pelvis: 22, chest: 31 },
    { t: 0.84, a: 0.04, h: 0.7, pelvis: 17, chest: 24 },
    { t: 1, a: LEAD, h: 0.87, pelvis: 7, chest: 11 },
  ];
  // cada pé vai do chão atrás até embaixo do corpo: primeiro o esquerdo, depois o direito
  const STEPS = [{ from: KNEEL - 0.02, to: 0.63, at: 0.17 }, { from: 0.64, to: 0.85, at: -0.03 }];

  const between = (keys, t) => {
    let i = 0;
    while (i < keys.length - 2 && t > keys[i + 1].t) i++;
    const [a, b] = [keys[i], keys[i + 1]], k = smooth(a.t, b.t, t);
    return Object.fromEntries(Object.keys(a).map(n => [n, lerp(a[n], b[n], k)]));
  };

  /** Quadril e tronco em cada instante, com `a` metros à frente dos joelhos. */
  function trunk(t) {
    if (t >= KNEEL) return between(CLIMB, t);
    // de bruços até ajoelhar: a coxa sobe girando em volta do joelho que está no chão
    const u = smooth(0, KNEEL, t), arc = lerp(9, 90, u) * DEG;
    return {
      a: LEG.upper * Math.cos(arc) + 0.04 * Math.cos(arc),
      h: 0.11 + LEG.upper * Math.sin(arc) + 0.04 * Math.sin(arc),
      pelvis: lerp(87, 26, smooth(0.1, 1, u)),
      chest: lerp(84, 34, smooth(0, 0.85, u)),
    };
  }

  function risePose(body, dt, s) {
    const { rise } = s, t = rise.pushed, floor = body.groundAt;
    const turn = Q.y(rise.yaw), ahead = Q.rotate(turn, [0, 0, -1]), right = Q.rotate(turn, [1, 0, 0]);
    const knees = V.mad(rise.feet, ahead, -LEAD);
    /** Ponto do chão a `a` metros dos joelhos para a frente e `x` para a direita, `h` acima dele. */
    const spot = (a, x, h) => {
      const p = V.mad(V.mad(knees, ahead, a), right, x);
      return [p[0], floor(p[0], p[2]) + h, p[2]];
    };
    const b = trunk(t);
    const hipQ = Q.mul(turn, Q.x(-b.pelvis * DEG)), chestQ = Q.mul(turn, Q.x(-b.chest * DEG));
    const hipP = spot(b.a, 0, b.h);
    const swing = STEPS.map(p => smooth(p.from, p.to, t)), curl = smooth(TOES.from, TOES.to, t);
    // canela presa ao joelho que está no chão: o tornozelo sobe para a ponta da bota passar por baixo
    const high = lerp(CLEAR.ankle, TOES.high, curl) + 0.1 * Math.sin(Math.PI * curl);
    const behind = -Math.sqrt(LEG.lower ** 2 - (high - CLEAR.knee) ** 2);
    const ankles = SIDES.map((side, i) => {
      const k = swing[i], x = side * lerp(0.14, LEG.x * 1.06, k);
      return spot(lerp(behind, STEPS[i].at, k), x, lerp(high, LEG.ankle, k) + 0.06 * Math.sin(Math.PI * k));
    });
    // as mãos empurram até o ombro subir demais, e aí o corpo já vem sozinho
    const press = 1 - smooth(0.1, 0.24, t);
    const chestP = V.add(hipP, Q.rotate(hipQ, V.sub(CHEST, HIPS)));
    const palms = SIDES.map(side => {
      const free = V.add(chestP, Q.rotate(chestQ, V.sub([side * 0.43, 1.12, -0.36], CHEST)));
      const at = mix3(free, spot(0.8, side * 0.4, CLEAR.palm), press);
      return [at[0], Math.max(at[1], floor(at[0], at[2]) + CLEAR.palm), at[2]]; // com o peito baixo, a mão solta não afunda
    });
    write(body.rig, {
      memory: body.memory, dt,
      hipP, hipQ, chestQ, ankles, palms, floor,
      headQ: Q.mul(turn, Q.x(-lerp(b.chest - 26, b.chest * 0.25, smooth(0, KNEEL, t)) * DEG)),
      flat: [press, press],
      feet: swing.map(k => Q.mul(turn, Q.x(-lerp(lerp(TOES.flat, TOES.tucked, curl), 0, k)))),
      elbows: SIDES.map(side => Q.rotate(chestQ, [side, -0.35, 0.5])),
    }, { p: rise.feet, q: turn });
    // deixa os pés plantados para a animação de sempre continuar daqui
    body.feet.forEach((f, i) => {
      const n = ankles[i];
      f.place(n[0], n[2], rise.yaw - SIDES[i] * 0.1);
      f.heel = 0;
    });
    Object.assign(body.smooth, { hip: b.h, lean: b.chest * DEG, move: 0, lope: 0, roll: 0, twist: 0 });
    return { p: rise.feet, q: turn };
  }

  // ---- no banco do jipe ------------------------------------------------------------------------------------------------
  const SIT = { hip: 9 * DEG, chest: 5 * DEG }; // o quanto o corpo encosta para trás
  const HOP = { hip: 0.3, foot: 0.62 };         // m que o quadril e as botas sobem para passar por cima do estribo
  const REINS = [[0.25, 0.7], [0.5, 0.92]];     // em que parte do pulo a mão de fora acha a alça, e a de dentro o manche

  /** Do chão ao lado do jipe até o banco, no espaço do jipe: primeiro chega à porta, depois entra. */
  function hopIn(from, to, door, high, k) {
    const x = lerp(from[0], to[0], smooth(0.2, 0.88, k)), z = lerp(from[2], door, smooth(0, 0.5, k));
    return [x, lerp(from[1], to[1], smooth(0.1, 1, k)) + high * Math.sin(Math.PI * k), lerp(z, to[2], smooth(0.5, 1, k))];
  }

  function ridePose(body, dt, s) {
    const { ride } = s, k = ride.t, { side, beside, lean: [pitch, roll] } = ride, { root } = ride;
    const seat = LUA.RoverBody.seat(side), grips = ride.jeep.body.grips(side), sit = smooth(0.05, 0.95, k);
    const standing = p => V.add(beside.p, Q.rotate(beside.q, p));
    const hipP = hopIn(standing([0, HIPS[1] - 0.04, 0]), seat.hip, seat.hip[2], HOP.hip, k);
    const hipQ = Q.slerp(beside.q, Q.mul(Q.z(roll * 0.3), Q.x(SIT.hip - pitch * 0.3)), sit);
    const chestQ = Q.slerp(beside.q, Q.mul(Q.z(roll), Q.x(SIT.chest - pitch)), sit), chestP = V.add(hipP, Q.rotate(hipQ, V.sub(CHEST, HIPS)));
    const ankles = SIDES.map((foot, i) => hopIn(standing([foot * LEG.x * 1.06, LEG.ankle, 0]), seat.ankles[i], 0.14, HOP.foot, k));
    const palms = SIDES.map((hand, i) => {
      const free = V.add(chestP, Q.rotate(chestQ, V.sub([hand * 0.43, 1.12, -0.36], CHEST)));
      return mix3(free, grips[i], smooth(...REINS[hand === side ? 0 : 1], k));
    });
    const w = body.smooth, look = s.look || { yaw: 0, pitch: 0 };
    w.look[0] = M.damp(w.look[0], clamp(look.yaw, -1.2, 1.2), 12, dt);
    w.look[1] = M.damp(w.look[1], clamp(look.pitch, -0.8, 0.8), 12, dt);
    write(body.rig, {
      memory: body.memory, dt,
      hipP, hipQ, chestQ, ankles, palms,
      headQ: Q.mul(Q.slerp(chestQ, Q.slerp(beside.q, Q.id(), sit), 0.6), Q.euler(w.look[0], w.look[1])),
      feet: SIDES.map(() => Q.slerp(beside.q, Q.id(), sit)),
      flat: [sit, sit],
      fingers: SIDES.map(hand => [-hand * 0.12, 0, -1]),
      elbows: SIDES.map(hand => Q.rotate(chestQ, [hand * 0.75, -0.8, 0.35])),
    });
    // deixa os pés plantados para a animação de sempre continuar daqui, na hora de descer
    const yaw = ride.jeep.rover.yaw;
    body.feet.forEach((f, i) => {
      const n = ride.jeep.rover.point(standing([LEG.x * SIDES[i] * 1.06, 0, 0]));
      f.place(n[0], n[2], yaw - SIDES[i] * 0.1);
      f.heel = 0;
    });
    body.takeoff = null;
    Object.assign(w, { hip: HIPS[1] - 0.04, lean: 0, move: 0, lope: 0, roll: 0, twist: 0, grip: 0 });
    return root;
  }

  // ---- porta de entrada ------------------------------------------------------------------------------------------------
  LUA.Stunts = {
    SETTLE,
    /** Em que situação o corpo está: free, flip, tumble, roll, rise ou ride. */
    kind: s => s.ride ? 'ride' : s.tumble ? 'tumble' : s.rise ? s.rise.rolling ? 'roll' : 'rise' : s.flip ? 'flip' : 'free',

    /**
     * Escreve a pose da situação atual no esqueleto.
     * @param {LUA.AstronautBody} body @param {number} dt @param {object} s o mesmo estado de AstronautBody.update
     * @returns {{p: number[], q: number[]}} raiz do corpo no mundo
     */
    pose(kind, body, dt, s) {
      const lying = kind === 'tumble' || kind === 'roll';
      if (!lying) body.limbs = body.guide = null;
      body.memory = body.memory || {};
      if (kind === 'ride') return ridePose(body, dt, s);
      if (kind === 'flip') return flipPose(body, dt, s);
      if (kind === 'rise') return risePose(body, dt, s);
      return sprawl(body, dt, kind === 'tumble' ? { p: s.tumble.p, q: s.tumble.q } : s.rise.root());
    },
  };
})();
