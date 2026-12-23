// PROTOTYPE - NOT FOR PRODUCTION
// Vitrine do jipe: parado no chão de verdade, com o volante, as molas e quem dirige na pose que o endereço pedir.
//   ?model=jeep&steer=-1..1&gas=-1..1&travel=m&turn=graus&nation=0   nation: quem dirige; sem ele, vazio
//   side=-1|1   o banco · hop=0..1   a altura do pulo para o banco (1: sentado) · off=1   descendo · ahead e out: rad que o
//   tronco joga para a frente e para o lado · look e nod: para onde a cabeça olha (graus)
'use strict';

(function () {
  const LUA = window.LUA, Q = LUA.quat, { DEG } = LUA.math;
  LUA.showcase = LUA.showcase || {};
  LUA.showcase.jeep = stage => {
    const { terrain } = stage, surface = new LUA.Surface(terrain);
    const rover = new LUA.Rover({ ground: surface }), body = new LUA.RoverBody(), jeep = { rover, body };
    const object = { mesh: LUA.gl.model(stage.gl, LUA.RoverBody.build()), rig: body.rig, dust: 0.45, dustTop: 0.9, glow: 3 };
    const suit = { mesh: LUA.gl.model(stage.gl, LUA.AstronautBody.build()), rig: null, dust: 0.55, dustTop: 0.8, glow: 3 };
    return {
      objects: [object],
      update(t, p) {
        rover.place(p.x0 || 0, p.z0 || 0, (p.face || 0) * DEG);
        const order = { gas: p.gas || 0, steer: p.steer || 0, brake: p.brake || 0, hand: false };
        for (const [i, w] of rover.wheels.entries()) {
          w.steer = (p.lock === undefined ? LUA.tune.jeep_steer : p.lock) * DEG * (p.steer || 0) * (w.front ? 1 : -1);
          w.turn = (p.turn || 0) * DEG;
          if (p.travel !== undefined) w.travel = p.travel * (i % 2 ? -0.6 : 1);
        }
        for (let k = 0; k < 40; k++) body.update(1 / 20, rover, { order, earth: stage.renderer.sky.earth });
        object.team = p.nation === undefined ? null : LUA.nationLook(CONFIG.nations[p.nation], 'jeep');
        this.objects = stage.objects = p.nation === undefined ? [object] : [object, suit];
        if (p.nation === undefined) return;
        suit.team = LUA.nationLook(CONFIG.nations[p.nation], 'suit');
        // refaz o pulo desde o começo, quadro a quadro, até a altura pedida
        const side = p.side || -1, door = rover.point([side * LUA.RoverBody.DOOR[0], 0, LUA.RoverBody.DOOR[2]]);
        const walker = new LUA.Walker({ terrain: surface, spec: LUA.astronautSpec() }).place(door[0], door[2], rover.yaw - side * (p.turned === undefined ? -90 : p.turned) * DEG);
        const driver = new LUA.AstronautBody((x, z) => surface.height(x, z)), look = { yaw: (p.look || 0) * DEG, pitch: (p.nod || 0) * DEG };
        const go = extra => driver.update(1 / 60, { ...walker, yawRate: 0, action: null, look, ...extra });
        for (let k = 0; k < 40; k++) go({});
        const ride = new LUA.Ride(jeep, { side, from: driver.root }), want = p.hop === undefined ? 1 : p.hop;
        const rock = () => { ride.lean = [p.ahead || 0, p.out || 0]; };
        while (ride.t < (p.off ? 1 : want)) { ride.update(1 / 60, LUA.tune.jeep_board); rock(); go({ ride }); }
        for (let k = 0; k < (p.off || want === 1 ? 40 : 0); k++) { ride.update(1 / 60, LUA.tune.jeep_board); rock(); go({ ride }); }
        if (p.off) {
          ride.leave(side);
          while (ride.t > want) { ride.update(1 / 60, LUA.tune.jeep_board); rock(); go({ ride }); }
        }
        suit.rig = driver.rig;
        stage.driver = driver;
      },
    };
  };
})();
