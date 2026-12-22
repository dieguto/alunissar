// PROTOTYPE - NOT FOR PRODUCTION
// Todo número de ajuste mora aqui, cada um com value, min, max e step. O jogo lê ao vivo por
// LUA.tune.<nome>. Os ajustes de "Terreno" e "Céu" só valem ao recarregar a página.
window.CONFIG = {
  seed: 1969, // semente do mundo (ou ?seed= no endereço)

  // ---- Lua -----------------------------------------------------------------------------------
  gravity: { value: 1.62, min: 0.5, max: 9.81, step: 0.01 },          // m/s²: um sexto da Terra
  moon_radius: { value: 174000, min: 20000, max: 1737400, step: 1000 }, // m: um décimo do real, para a curva do horizonte aparecer
  sun_elevation: { value: 10.8, min: 4, max: 40, step: 0.1 },         // graus: o Sol da manhã em que a Apollo 11 pousou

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
  robot_grip: { value: 11, min: 1.3, max: 30, step: 0.5 },
  robot_jump: { value: 2.6, min: 1, max: 6, step: 0.1 },

  // ---- Terreno -------------------------------------------------------------------------------
  mountain_height: { value: 460, min: 0, max: 1200, step: 10 },       // m das serras em volta da planície
  plain_relief: { value: 1, min: 0, max: 3, step: 0.05 },             // ondulação da planície
  crater_density: { value: 0.05, min: 0, max: 0.15, step: 0.005 },    // crateras maiores que D por área, vezes D²
  detail_relief: { value: 1, min: 0, max: 2, step: 0.05 },            // crateras pequenas e lombadas, até 9 m

  // ---- Céu -----------------------------------------------------------------------------------
  earth_elevation: { value: 15, min: 5, max: 80, step: 0.5 },         // graus acima do horizonte
  earth_azimuth: { value: 14, min: -180, max: 180, step: 1 },         // graus à esquerda do norte (-Z)
  earth_radius: { value: 4.6, min: 0.95, max: 15, step: 0.05 },       // graus; o real é 0,95 e fica pequeno demais na tela
  earth_day: { value: 40, min: 1, max: 1440, step: 1 },               // min para a Terra dar uma volta (o real é 1440)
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
