// PROTOTYPE - NOT FOR PRODUCTION
// Todo número de ajuste mora aqui, cada um com value, min, max e step. O jogo lê ao vivo por
// LUA.tune.<nome>. Os ajustes de "Terreno" e "Céu" só valem ao recarregar a página.
window.CONFIG = {
  seed: 1969, // semente do mundo (ou ?seed= no endereço)

  // ---- Lua -----------------------------------------------------------------------------------
  gravity: { value: 1.62, min: 0.5, max: 9.81, step: 0.01 },          // m/s²: um sexto da Terra
  moon_radius: { value: 174000, min: 20000, max: 1737400, step: 1000 }, // m: um décimo do real, para a curva do horizonte aparecer
  sun_elevation: { value: 10.8, min: 4, max: 40, step: 0.1 },         // graus: o Sol da manhã em que a Apollo 11 pousou

  // ---- Nave ----------------------------------------------------------------------------------
  lander_mass: { value: 4800, min: 2000, max: 15000, step: 100 },     // kg sem combustível
  lander_fuel: { value: 430, min: 50, max: 2000, step: 10 },          // kg: uns 150 s pairando
  lander_thrust: { value: 21500, min: 9000, max: 60000, step: 500 },  // N: 2,5 vezes o peso lunar da nave cheia
  exhaust_speed: { value: 3050, min: 1500, max: 4500, step: 50 },     // m/s do gás que sai: define o consumo
  throttle_rate: { value: 3.2, min: 0.5, max: 10, step: 0.1 },        // 1/s para o motor responder
  rcs_accel: { value: 0.85, min: 0.2, max: 3, step: 0.05 },           // rad/s² dos jatos de atitude
  max_tilt: { value: 30, min: 8, max: 60, step: 1 },                  // graus que o piloto assistido inclina
  drift_speed: { value: 10, min: 2, max: 30, step: 0.5 },             // m/s na horizontal com a assistência
  climb_accel: { value: 2, min: 0.5, max: 5, step: 0.1 },             // m/s² ao segurar subir
  sink_accel: { value: 1.2, min: 0.3, max: 1.6, step: 0.05 },         // m/s² ao segurar descer
  hard_landing: { value: 1.6, min: 0.5, max: 4, step: 0.1 },          // m/s: acima disso o pouso é bruto
  crash_speed: { value: 3.4, min: 1.5, max: 10, step: 0.1 },          // m/s para baixo que quebra as pernas
  crash_slide: { value: 2.4, min: 0.8, max: 8, step: 0.1 },           // m/s de lado que tomba a nave
  start_height: { value: 260, min: 60, max: 1500, step: 10 },         // m acima do chão no começo da descida
  start_distance: { value: 300, min: 0, max: 2000, step: 10 },        // m até a zona de pouso

  // ---- Astronauta (massa com traje: 160 kg) -----------------------------------------------------
  walk_speed: { value: 1.5, min: 0.5, max: 4, step: 0.1 },            // m/s andando; acima de ~0,9 o passo já quer virar salto
  lope_speed: { value: 4.4, min: 1.5, max: 9, step: 0.1 },            // m/s correndo aos saltos
  lope_hop: { value: 0.78, min: 0, max: 2, step: 0.02 },              // m/s para cima em cada passada: 0,19 m de altura, 0,96 s no ar
  stance_time: { value: 0.2, min: 0.05, max: 0.6, step: 0.01 },       // s com os pés no chão entre dois saltos
  grip: { value: 9, min: 1.3, max: 30, step: 0.5 },                   // m/s² empurrando o chão; o atrito real daria 1,3 e parece gelo
  air_grip: { value: 0.6, min: 0, max: 5, step: 0.1 },                // m/s² no ar: quase nada, não há em que se apoiar
  jump_min: { value: 1.5, min: 0.5, max: 4, step: 0.1 },              // m/s: toque rápido, 0,7 m
  jump_max: { value: 2.9, min: 1, max: 6, step: 0.1 },                // m/s: agachado até o fim, 2,6 m
  jump_charge: { value: 0.55, min: 0.1, max: 2, step: 0.05 },         // s agachando até a força máxima

  // ---- Robô (quadrúpede, 62 kg) ------------------------------------------------------------------
  robot_walk: { value: 1.7, min: 0.5, max: 4, step: 0.1 },
  robot_run: { value: 5.2, min: 2, max: 12, step: 0.1 },
  robot_hop: { value: 0.7, min: 0, max: 2, step: 0.02 },              // m/s para cima em cada salto do galope
  robot_stance: { value: 0.16, min: 0.05, max: 0.6, step: 0.01 },     // s com as patas no chão entre dois saltos
  robot_grip: { value: 11, min: 1.3, max: 30, step: 0.5 },
  robot_jump: { value: 2.6, min: 1, max: 6, step: 0.1 },

  // ---- Missão --------------------------------------------------------------------------------
  fence_radius: { value: 3400, min: 300, max: 3900, step: 50 },       // m a partir da zona de pouso: até onde o rádio alcança
  flag_limit: { value: 60, min: 5, max: 200, step: 1 },               // bandeiras de pé ao mesmo tempo; a mais velha sai, as dos locais ficam
  cold_time: { value: 18, min: 5, max: 60, step: 1 },                 // s na sombra de Boitatá até o traje travar
  climb_speed: { value: 0.72, min: 0.3, max: 2, step: 0.02 },         // m/s na escada
  robot_follow: { value: 4.2, min: 2, max: 15, step: 0.1 },           // m que o Caramelo deixa entre ele e o astronauta

  // ---- Câmera --------------------------------------------------------------------------------
  camera_fov: { value: 55, min: 35, max: 90, step: 1 },               // graus na vertical
  camera_distance: { value: 5, min: 2, max: 14, step: 0.1 },          // m atrás do astronauta
  flight_distance: { value: 19, min: 9, max: 60, step: 0.5 },         // m atrás da nave
  mouse_speed: { value: 0.0022, min: 0.0004, max: 0.008, step: 0.0001 }, // rad por pixel
  pad_speed: { value: 2.4, min: 0.5, max: 6, step: 0.1 },             // rad/s com o controle

  // ---- Terreno -------------------------------------------------------------------------------
  mountain_height: { value: 460, min: 0, max: 1200, step: 10 },       // m das serras em volta da planície
  plain_relief: { value: 1, min: 0, max: 3, step: 0.05 },             // ondulação da planície
  crater_density: { value: 0.05, min: 0, max: 0.15, step: 0.005 },    // crateras maiores que D por área, vezes D²
  detail_relief: { value: 1, min: 0, max: 2, step: 0.05 },            // crateras pequenas e lombadas, até 9 m

  // ---- Céu -----------------------------------------------------------------------------------
  earth_elevation: { value: 15, min: 5, max: 80, step: 0.5 },         // graus acima do horizonte
  earth_azimuth: { value: 14, min: -180, max: 180, step: 1 },         // graus à esquerda do norte (-Z)
  earth_radius: { value: 4.6, min: 0.95, max: 15, step: 0.05 },       // graus; o real é 0,95 e fica pequeno demais na tela
  earth_day: { value: 120, min: 1, max: 1440, step: 1 },              // min para a Terra dar uma volta (o real é 1440)
  star_light: { value: 1, min: 0, max: 3, step: 0.05 },
  milky_way: { value: 1, min: 0, max: 3, step: 0.05 },
};

// ---- Relevo desenhado à mão, somado ao sorteado ------------------------------------------------
// crater: d = diâmetro, depth = fundo abaixo do terreno, rim = altura da borda, floor = parte plana do raio
// hill: h = altura, r = raio · flat: aplaina a zona de pouso
window.CONFIG.landforms = [
  { type: 'flat', x: 0, z: 0, r: 70 },
  { type: 'crater', x: -300, z: -345, d: 250, depth: 40, rim: 8, floor: 0.15 },   // Jaci
  { type: 'crater', x: 330, z: -350, d: 136, depth: 29, rim: 5, floor: 0.42 },    // Boitatá: fundo sempre no escuro
  { type: 'hill', x: -370, z: 170, h: 44, r: 150 },                               // Saci
];

// ---- Locais para bandeirar ---------------------------------------------------------------------
// r: a bandeira vale se for fincada a até r metros · robot: só o Caramelo aguenta
window.CONFIG.sites = [
  { id: 'curupira', x: 95, z: -150, r: 17 },
  { id: 'jaci', x: -218, z: -251, r: 20 },
  { id: 'saci', x: -370, z: 170, r: 22 },
  { id: 'sonda', x: 260, z: 170, r: 15 },
  { id: 'boitata', x: 330, z: -350, r: 24, robot: true },
];

// ---- Pedras postas à mão: o bloco rachado de Curupira ------------------------------------------
window.CONFIG.boulders = [
  { x: 93, z: -158, r: 4.6, squash: [1.05, 1, 0.8], lift: 0.42, yaw: 0.5, tilt: [0.1, -0.12] },
  { x: 100.4, z: -157, r: 3.7, squash: [0.75, 1.1, 0.95], lift: 0.4, yaw: 1.9, tilt: [-0.16, 0.2] },
  { x: 87.6, z: -151.6, r: 1.5, squash: [1.1, 0.8, 1], lift: 0.3, yaw: 2.6 },
  { x: 104.8, z: -151, r: 1.1, squash: [1, 0.85, 1.2], lift: 0.25, yaw: 0.9 },
  { x: 97.6, z: -151.8, r: 0.6, squash: [1.2, 0.7, 1], lift: 0.2, yaw: 4 },
];
