// PROTOTYPE - NOT FOR PRODUCTION
// Tela de título: a nave pousada, o astronauta e o Caramelo olhando a Terra.
'use strict';

(function () {
  const LUA = window.LUA = window.LUA || {};
  const V = LUA.v3;

  class Title extends LUA.Mode {
    enter() {
      const { ship, astronaut, robot } = this.world;
      this.near = 0.2;
      this.clock = 0;
      ship.reset();
      ship.lander.settle(0, 0, Math.PI - 0.6);
      ship.hatch = ship.want.hatch = 1;
      this.world.showAstronaut = true;
      astronaut.place(-2.1, 7.1, 0.24);
      robot.stow([-2.9, 0, 7.9], 0.1);
      robot.state = 'free';
      robot.fold = 0;
      robot.idle = 60;
      robot.place(-2.9, 7.9, 0.1);
      this.flag = this.world.raise({ x: -1.45, z: 6.5, yaw: 0.35, design: 0, by: 'astronaut' });
    }

    leave() {
      this.world.flags = this.world.flags.filter(f => f !== this.flag);
      this.world.robot.state = 'stowed';
      this.world.showAstronaut = false;
    }

    focus() { return this.world.astronaut.pos; }

    update(dt) {
      this.clock += dt;
      const { astronaut, robot, terrain } = this.world;
      const { camera } = this.game;
      const sway = Math.sin(this.clock * 0.09);
      astronaut.update(dt, LUA.still, LUA.tune.gravity);
      robot.live(dt, {}, LUA.tune.gravity);
      const eye = [-1.1 + sway * 0.7, 0, 15 - Math.abs(sway) * 0.3];
      eye[1] = terrain.height(eye[0], eye[2]) + 1.25;
      const a = 0.342 - sway * 0.015;
      camera.still(dt, eye, V.add(eye, [-Math.sin(a), 0.13, -Math.cos(a)]), 38, astronaut.pos);
    }
  }

  LUA.modes.title = Title;
})();
