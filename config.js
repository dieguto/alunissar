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
  lope_hop: { value: 0.88, min: 0, max: 2, step: 0.02 },              // m/s para cima em cada passada: 0,24 m de altura, 1,1 s no ar
  brake_hop: { value: 0.5, min: 0.1, max: 2, step: 0.02 },            // m/s para cima nas passadas curtas de quem arranca, vira ou freia
  stance_time: { value: 0.2, min: 0.05, max: 0.6, step: 0.01 },       // s com os pés no chão entre dois saltos
  traction: { value: 1.35, min: 0.2, max: 4, step: 0.05 },            // atrito da sola: a bota no pó real dá uns 0,8; é ele que diz em quantas passadas se arranca
  grip: { value: 3.4, min: 0.8, max: 30, step: 0.1 },                 // m/s² andando, com um pé sempre no chão
  air_grip: { value: 0.15, min: 0, max: 5, step: 0.05 },              // m/s² no ar: quase nada, não há em que se apoiar
  jump_min: { value: 1.5, min: 0.5, max: 4, step: 0.1 },              // m/s: toque rápido, 0,7 m
  jump_max: { value: 2.9, min: 1, max: 6, step: 0.1 },                // m/s: agachado até o fim, 2,6 m
  jump_charge: { value: 0.55, min: 0.1, max: 2, step: 0.05 },         // s agachando até a força máxima

  body_mass: { value: 160, min: 60, max: 300, step: 5 },              // kg com o traje e a mochila

  // ---- Empurrão ------------------------------------------------------------------------------------
  push_impulse: { value: 115, min: 0, max: 400, step: 5 },            // N·s que os dois braços dão: 0,7 m/s para cada um
  push_bounce: { value: 0.2, min: 0, max: 1, step: 0.05 },            // fração da velocidade de aproximação que volta
  push_reach: { value: 1.2, min: 0.8, max: 2.5, step: 0.05 },         // m entre os corpos: os braços chegam antes do contato
  push_rest: { value: 1, min: 0, max: 5, step: 0.1 },                 // s entre dois empurrões
  brace_seen: { value: 1.05, min: 0, max: 3, step: 0.05 },            // m que as pernas buscam para se segurar, vendo o empurrão vir
  brace_blind: { value: 0.35, min: 0, max: 3, step: 0.05 },           // m de quem está de costas, de lado ou correndo

  // arremessar a bandeira: a velocidade de quem corre ou pula soma com a do braço
  throw_speed: { value: 8, min: 2, max: 20, step: 0.5 },              // m/s que o braço dá: parado, 40 m de distância, 10 de altura e 7 s no ar
  throw_least: { value: 0.35, min: 0.1, max: 1, step: 0.05 },         // fração dessa força para quem só toca no botão
  throw_charge: { value: 0.8, min: 0.1, max: 3, step: 0.05 },         // s segurando até a força toda
  free_time: { value: 0.5, min: 0.1, max: 5, step: 0.1 },             // s para arrancar uma bandeira que caiu cravada longe de qualquer base
  catch_reach: { value: 0.9, min: 0, max: 3, step: 0.05 },            // m do peito ao mastro em que dá para pegar uma no ar

  // ---- Mortal, queda e levantar ------------------------------------------------------------------
  flip_spin: { value: 0.7, min: 0.2, max: 1.2, step: 0.02 },         // fração de uma volta que o corpo aberto completa sozinho durante o voo
  flip_tuck: { value: 3.6, min: 1.5, max: 6, step: 0.1 },             // vezes mais rápido encolhido: a inércia de 14 cai para 4 kg·m²
  flip_clean: { value: 28, min: 5, max: 90, step: 1 },                // graus fora do prumo que ainda são chegada limpa
  flip_stumble: { value: 54, min: 10, max: 120, step: 1 },            // até aqui tropeça e segura; mais que isso, cai
  trip_speed: { value: 3, min: 1, max: 12, step: 0.1 },               // m/s contra pedra ou nave que derruba
  hard_fall: { value: 5.4, min: 2, max: 15, step: 0.1 },              // m/s de queda que as pernas não seguram: 9 m de altura
  fall_rub: { value: 0.8, min: 0.1, max: 2, step: 0.05 },             // atrito do traje deitado no pó
  fall_drag: { value: 4.5, min: 0, max: 10, step: 0.1 },              // 1/s: o pó cede e freia quem escorrega
  fall_brace: { value: 3, min: 0, max: 8, step: 0.1 },                // 1/s: braços e pernas abertos param de rolar o corpo
  rise_time: { value: 2.5, min: 0.6, max: 6, step: 0.1 },             // s para levantar, vindo de costas

  // ---- Robô (quadrúpede, 62 kg) ------------------------------------------------------------------
  robot_walk: { value: 1.7, min: 0.5, max: 4, step: 0.1 },
  robot_run: { value: 5.2, min: 2, max: 12, step: 0.1 },
  robot_hop: { value: 0.7, min: 0, max: 2, step: 0.02 },              // m/s para cima em cada salto do galope
  robot_stance: { value: 0.16, min: 0.05, max: 0.6, step: 0.01 },     // s com as patas no chão entre dois saltos
  robot_grip: { value: 11, min: 1.3, max: 30, step: 0.5 },
  robot_air: { value: 0.6, min: 0, max: 5, step: 0.05 },              // m/s² no ar
  robot_mass: { value: 62, min: 20, max: 200, step: 1 },              // kg
  robot_daze: { value: 3, min: 0, max: 10, step: 0.1 },               // s no chão depois de um empurrão
  robot_jump: { value: 2.6, min: 1, max: 6, step: 0.1 },

  // ---- Jipe lunar (o da Apollo 15 andava a 13 km/h; o recorde, da 17, é de 18) -------------------
  jeep_mass: { value: 210, min: 80, max: 800, step: 5 },              // kg vazio, com as baterias
  jeep_top: { value: 11, min: 2, max: 20, step: 0.5 },                // m/s: 40 km/h, 2,5 vezes quem corre
  jeep_back: { value: 3, min: 1, max: 10, step: 0.5 },                // m/s de ré
  jeep_accel: { value: 2.2, min: 0.3, max: 6, step: 0.1 },            // m/s² que os motores pedem às rodas
  jeep_brake: { value: 4, min: 0.5, max: 12, step: 0.1 },             // m/s² que o freio pede: quem decide é o atrito
  jeep_grip: { value: 1.6, min: 0.2, max: 4, step: 0.05 },            // atrito da roda de malha com garras no pó
  jeep_slide: { value: 0.75, min: 0.2, max: 1, step: 0.05 },          // fração desse atrito que sobra na roda que escorrega
  jeep_tail: { value: 0.86, min: 0.5, max: 1.2, step: 0.01 },         // vezes o atrito das rodas de trás: abaixo de 1 a traseira sai primeiro
  jeep_drift: { value: 60, min: 5, max: 90, step: 1 },                // graus de derrapagem em que o volante para de pedir mais
  jeep_steer: { value: 23, min: 5, max: 45, step: 1 },                // graus que cada par de rodas vira: a volta fecha em 5,5 m
  jeep_spring: { value: 7, min: 2, max: 20, step: 0.5 },              // rad/s: o ritmo em que ele balança nas molas
  jeep_damp: { value: 0.55, min: 0, max: 2, step: 0.05 },             // amortecedor: 1 não balança nada
  jeep_trim: { value: 0.9, min: 0, max: 6, step: 0.1 },               // 1/s: no ar, o quanto ele volta a ficar nivelado sozinho
  jeep_board: { value: 0.9, min: 0.2, max: 4, step: 0.05 },           // s para pular do chão até o banco
  jeep_reach: { value: 3, min: 1, max: 8, step: 0.1 },                // m até a porta em que a tecla manda subir
  jeep_hit: { value: 3, min: 0.5, max: 12, step: 0.1 },               // m/s com que ele se aproxima de quem derruba: menos que isso, só empurra
  jeep_wedge: { value: 30, min: 0, max: 80, step: 1 },                // graus do rumo dele em que a frente joga, no mínimo, quem pega
  jeep_lift: { value: 0.16, min: 0, max: 1, step: 0.01 },             // m/s para cima que cada m/s da batida dá a quem ele pega
  jeep_buck: { value: 4.5, min: 1, max: 15, step: 0.1 },              // m/s de uma batida em pedra, nave ou mastro que jogam quem dirige longe
  jeep_right: { value: 1.2, min: 0.2, max: 6, step: 0.1 },            // s para desvirar o jipe
  jeep_wait: { value: 6, min: 0, max: 60, step: 1 },                  // s tombado e sozinho até ele mesmo se desvirar
  jeep_distance: { value: 7.4, min: 3, max: 20, step: 0.1 },          // m da câmera até o jipe

  // ---- Missão --------------------------------------------------------------------------------
  fence_radius: { value: 3400, min: 300, max: 3900, step: 50 },       // m a partir da zona de pouso: até onde o rádio alcança
  flag_limit: { value: 60, min: 5, max: 200, step: 1 },               // bandeiras de pé ao mesmo tempo; a mais velha sai, as dos locais ficam
  cold_time: { value: 18, min: 5, max: 60, step: 1 },                 // s na sombra de Boitatá até o traje travar
  climb_speed: { value: 0.72, min: 0.3, max: 2, step: 0.02 },         // m/s na escada
  climb_hurry: { value: 1.9, min: 1, max: 4, step: 0.1 },             // vezes mais rápido para quem desce com pressa
  robot_follow: { value: 4.2, min: 2, max: 15, step: 0.1 },           // m que o Caramelo deixa entre ele e o astronauta

  // ---- Pique-bandeira ------------------------------------------------------------------------
  arena_side: { value: 90, min: 60, max: 400, step: 5 },             // m entre as zonas de pouso vizinhas
  base_ring: { value: 8, min: 3, max: 25, step: 0.5 },                // m: raio do círculo da base, onde o dono está a salvo
  base_gap: { value: 36, min: 20, max: 200, step: 1 },                // m entre duas bases, no mínimo
  lock_time: { value: 20, min: 0, max: 120, step: 1 },                // s que a base fica trancada depois de cada bandeira trazida
  steal_time: { value: 1.5, min: 0.3, max: 5, step: 0.1 },            // s para arrancar uma bandeira do chão
  carry_pace: { value: 0.86, min: 0.4, max: 1.2, step: 0.01 },        // vezes a velocidade de quem corre sem nada
  touch_reach: { value: 0.98, min: 0.7, max: 3, step: 0.01 },         // m entre dois corpos que contam como pegar
  touch_height: { value: 1.3, min: 0.5, max: 4, step: 0.1 },          // m: quem passa por cima disso não é pego
  tackle_push: { value: 1.2, min: 0, max: 6, step: 0.1 },             // m/s a mais em quem é pego, no rumo do tranco
  tackle_lift: { value: 0.3, min: 0, max: 2, step: 0.05 },            // m/s para cima: tira os pés do chão
  shield_time: { value: 2.6, min: 0, max: 10, step: 0.1 },            // s sem poder ser pego nem pegar depois de levantar
  guard_range: { value: 28, min: 8, max: 80, step: 1 },               // m da base até onde o Caramelo de guarda persegue um ladrão
  guard_charge: { value: 25, min: 1, max: 120, step: 1 },             // s recarregando depois de cada investida
  eclipse_wait: { value: 28, min: 5, max: 200, step: 1 },             // s por nação em campo, da minha primeira bandeira até a Terra encostar no Sol
  eclipse_glide: { value: 26, min: 5, max: 120, step: 1 },            // s que a Terra leva para atravessar o céu, na ida e na volta
  eclipse_fade: { value: 7, min: 1, max: 60, step: 0.5 },             // s para o Sol sumir ou aparecer inteiro
  eclipse_total: { value: 76, min: 5, max: 400, step: 1 },            // s de escuro
  eclipse_glow: { value: 0.055, min: 0, max: 0.3, step: 0.005 },       // luz que sobra em volta da Terra, em partes da do Sol
  eclipse_eye: { value: 2.2, min: 1, max: 6, step: 0.1 },             // vezes que o olho se abre no escuro
  dark_sight: { value: 9, min: 0, max: 60, step: 0.5 },               // m em que os adversários enxergam quem está de farol apagado
  rival_grace: { value: 60, min: 0, max: 300, step: 5 },              // s que eles esperam por quem ainda não fincou a base antes de atacar
  rival_spree: { value: 16, min: 0, max: 60, step: 1 },               // s de contra-ataque: derrubou alguém, corre para a base vazia dele
  match_height: { value: 170, min: 60, max: 1000, step: 10 },         // m acima do chão no começo da descida da partida
  match_distance: { value: 190, min: 0, max: 1500, step: 10 },        // m até a zona de pouso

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
  { type: 'crater', x: -300, z: -345, d: 250, depth: 40, rim: 8, floor: 0.15 },   // Iara
  { type: 'crater', x: 330, z: -350, d: 136, depth: 29, rim: 5, floor: 0.42 },    // Boitatá: fundo sempre no escuro
  { type: 'hill', x: -370, z: 170, h: 44, r: 150 },                               // Saci
];

// ---- Locais para bandeirar ---------------------------------------------------------------------
// r: a bandeira vale se for fincada a até r metros · robot: só o Caramelo aguenta
window.CONFIG.sites = [
  { id: 'curupira', x: 95, z: -150, r: 17 },
  { id: 'iara', x: -218, z: -251, r: 20 },
  { id: 'saci', x: -370, z: 170, r: 22 },
  { id: 'sonda', x: 260, z: 170, r: 15 },
  { id: 'boitata', x: 330, z: -350, r: 24, robot: true },
];

// ---- Nações do pique-bandeira, na ordem em que entram na partida ---------------------------------
// ship: nome pintado na nave e nas costas · color: anel da base, bússola e placar · suit: faixas do traje · pack:
// mochila · foil: as duas mantas térmicas da nave. O primeiro da lista é quem joga, com as cores do próprio modelo.
window.CONFIG.nations = [
  { id: 'brasil', name: 'Brasil', by: 'o Brasil', of: 'do Brasil', ship: '14-BIS', color: '#3ccf72' },
  {
    id: 'eua', name: 'EUA', by: 'os EUA', of: 'dos EUA', many: true, ship: 'EAGLE', color: '#5a92ff',
    suit: ['#1f4f9c', '#b31942'], pack: '#54709f', foil: ['#c9a44c', '#5e4420'],
  },
  {
    id: 'china', name: 'China', by: 'a China', of: 'da China', ship: 'CHANG’E', color: '#ff4b3e',
    suit: ['#c8102e', '#ffde00'], pack: '#a63a34', foil: ['#e2b43a', '#a9791e'],
  },
  {
    id: 'russia', name: 'Rússia', by: 'a Rússia', of: 'da Rússia', ship: 'LUNA', color: '#dfe8f5',
    suit: ['#d52b1e', '#0039a6'], pack: '#3d444c', foil: ['#a3ada0', '#626d64'],
  },
  {
    id: 'india', name: 'Índia', by: 'a Índia', of: 'da Índia', ship: 'VIKRAM', color: '#ff9f3d',
    suit: ['#ff9933', '#138808'], pack: '#c27a35', foil: ['#e58f2c', '#a4551a'],
  },
  {
    id: 'japao', name: 'Japão', by: 'o Japão', of: 'do Japão', ship: 'SLIM', color: '#ff94b8',
    suit: ['#bc002d', '#f2a7bd'], pack: '#b9808f', foil: ['#d6d0c0', '#a08f6a'],
  },
];

// ---- Níveis de dificuldade -----------------------------------------------------------------------
// O corpo dos adversários é igual ao de quem joga em qualquer nível: andam, correm, descem a escada e carregam bandeira
// nas mesmas velocidades. O nível mexe só na pressa e na cabeça deles.
// descent: fração da velocidade do piloto automático na descida · hurried: desce a escada com pressa · react: s entre
// duas decisões · sprint e breath: s correndo até cansar e s andando até recuperar (0: não cansa) · rest: vezes o
// descanso em casa depois de cada ponto · ace: um deles, sorteado, quase não descansa · daring: ousadia sorteada para
// cada nação, de 0 a 1 · push: chance de empurrar quem chega perto · toss: chance de arremessar a bandeira quando vai ser
// pego · drive: chance de ir buscar o jipe quando ele encurta o caminho
window.CONFIG.levels = [
  {
    id: 'easy', descent: 0.5, hurried: false, react: 1.5, sprint: 7, breath: 7, rest: 1.6, ace: false, daring: [0, 0.4],
    push: 0.25, toss: 0.15, drive: 0.35,
  },
  {
    id: 'normal', descent: 0.72, hurried: false, react: 0.6, sprint: 18, breath: 5, rest: 1, ace: true, daring: [0.2, 0.8],
    push: 0.6, toss: 0.5, drive: 0.7,
  },
  {
    id: 'hard', descent: 1, hurried: true, react: 0.35, sprint: 0, breath: 0, rest: 0.5, ace: true, daring: [0.5, 1],
    push: 0.9, toss: 0.85, drive: 1,
  },
];

// ---- Pedras postas à mão: o bloco rachado de Curupira ------------------------------------------
window.CONFIG.boulders = [
  { x: 93, z: -158, r: 4.6, squash: [1.05, 1, 0.8], lift: 0.42, yaw: 0.5, tilt: [0.1, -0.12] },
  { x: 100.4, z: -157, r: 3.7, squash: [0.75, 1.1, 0.95], lift: 0.4, yaw: 1.9, tilt: [-0.16, 0.2] },
  { x: 87.6, z: -151.6, r: 1.5, squash: [1.1, 0.8, 1], lift: 0.3, yaw: 2.6 },
  { x: 104.8, z: -151, r: 1.1, squash: [1, 0.85, 1.2], lift: 0.25, yaw: 0.9 },
  { x: 97.6, z: -151.8, r: 0.6, squash: [1.2, 0.7, 1], lift: 0.2, yaw: 4 },
];
