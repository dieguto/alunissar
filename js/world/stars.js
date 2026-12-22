// PROTOTYPE - NOT FOR PRODUCTION
// Estrelas e orientação do céu. As brilhantes são reais (posição J2000, magnitude e cor); as fracas são
// sorteadas com o mesmo crescimento por magnitude do céu verdadeiro e se juntam no plano da galáxia.
//
// Vistos da Lua, o Sol e a Terra andam sempre na eclíptica. Como o jogo põe os dois rentes ao horizonte,
// o "para cima" do jogador é o polo da eclíptica: ele está perto do polo norte da Lua, onde também existem
// de verdade crateras com o fundo sempre escuro. A Terra fica na longitude 86 (Touro e Gêmeos), posição em
// que o hemisfério sul dela se inclina para a Lua e o Brasil aparece no meio do disco.
'use strict';

(function () {
  const LUA = window.LUA = window.LUA || {};
  const M = LUA.math, V = LUA.v3, { DEG, TAU } = M;
  const OBLIQUITY = 23.44 * DEG, EARTH_LONGITUDE = 86 * DEG;
  const FAINT = { count: 7000, from: 3.6, to: 7.2 };

  // constelação: [[nome, ascensão reta em horas e minutos, declinação em graus, magnitude, índice de cor B-V], ...]
  const BRIGHT = {
    Orion: [
      ['Betelgeuse', 5, 55.2, 7.41, 0.5, 1.85],
      ['Rigel', 5, 14.5, -8.2, 0.13, -0.03],
      ['Bellatrix', 5, 25.1, 6.35, 1.64, -0.22],
      ['Mintaka', 5, 32, -0.3, 2.23, -0.22],
      ['Alnilam', 5, 36.2, -1.2, 1.7, -0.19],
      ['Alnitak', 5, 40.8, -1.94, 1.77, -0.21],
      ['Saiph', 5, 47.8, -9.67, 2.09, -0.17],
      ['Meissa', 5, 35.1, 9.93, 3.33, -0.18],
      ['Hatysa', 5, 35.4, -5.91, 2.77, -0.24],
    ],
    CaoMaior: [
      ['Sirius', 6, 45.1, -16.72, -1.46, 0],
      ['Adhara', 6, 58.6, -28.97, 1.5, -0.21],
      ['Wezen', 7, 8.4, -26.39, 1.84, 0.68],
      ['Mirzam', 6, 22.7, -17.96, 1.98, -0.23],
      ['Aludra', 7, 24.1, -29.3, 2.45, -0.08],
    ],
    CaoMenor: [['Procyon', 7, 39.3, 5.22, 0.34, 0.42], ['Gomeisa', 7, 27.2, 8.29, 2.9, -0.09]],
    Touro: [
      ['Aldebaran', 4, 35.9, 16.51, 0.85, 1.54],
      ['Elnath', 5, 26.3, 28.61, 1.65, -0.13],
      ['Alcyone', 3, 47.5, 24.11, 2.87, -0.09],
      ['Tianguan', 5, 37.6, 21.14, 3, -0.19],
      ['Atlas', 3, 49.2, 24.05, 3.63, -0.08],
      ['Electra', 3, 44.9, 24.11, 3.7, -0.11],
      ['Maia', 3, 45.8, 24.37, 3.87, -0.07],
      ['Merope', 3, 46.3, 23.95, 4.18, -0.06],
      ['Taygeta', 3, 45.2, 24.47, 4.3, -0.11],
      ['Theta Tau', 4, 28.7, 15.87, 3.4, 0.18],
      ['Gamma Tau', 4, 19.8, 15.63, 3.65, 0.99],
      ['Epsilon Tau', 4, 28.6, 19.18, 3.53, 1.01],
      ['Delta Tau', 4, 22.9, 17.54, 3.76, 0.98],
      ['Lambda Tau', 4, 0.7, 12.49, 3.47, -0.12],
    ],
    Cocheiro: [
      ['Capella', 5, 16.7, 46, 0.08, 0.8],
      ['Menkalinan', 5, 59.5, 44.95, 1.9, 0.08],
      ['Theta Aur', 5, 59.7, 37.21, 2.62, -0.08],
      ['Iota Aur', 4, 57, 33.17, 2.69, 1.53],
      ['Epsilon Aur', 5, 2, 43.82, 2.99, 0.54],
      ['Eta Aur', 5, 6.5, 41.23, 3.17, -0.18],
    ],
    Gemeos: [
      ['Pollux', 7, 45.3, 28.03, 1.14, 1],
      ['Castor', 7, 34.6, 31.89, 1.58, 0.03],
      ['Alhena', 6, 37.7, 16.4, 1.92, 0],
      ['Mebsuta', 6, 43.9, 25.13, 2.98, 1.4],
      ['Tejat', 6, 23, 22.51, 2.88, 1.64],
      ['Propus', 6, 14.9, 22.51, 3.28, 1.6],
      ['Wasat', 7, 20.1, 21.98, 3.53, 0.34],
      ['Xi Gem', 6, 45.3, 12.9, 3.36, 0.43],
    ],
    Leao: [
      ['Regulus', 10, 8.4, 11.97, 1.35, -0.11],
      ['Denebola', 11, 49.1, 14.57, 2.14, 0.09],
      ['Algieba', 10, 20, 19.84, 2.28, 1.15],
      ['Zosma', 11, 14.1, 20.52, 2.56, 0.12],
      ['Epsilon Leo', 9, 45.9, 23.77, 2.98, 0.8],
      ['Theta Leo', 11, 14.2, 15.43, 3.34, -0.01],
      ['Zeta Leo', 10, 16.7, 23.42, 3.44, 0.31],
      ['Eta Leo', 10, 7.3, 16.76, 3.52, -0.03],
    ],
    Virgem: [
      ['Spica', 13, 25.2, -11.16, 0.97, -0.23],
      ['Porrima', 12, 41.7, -1.45, 2.74, 0.36],
      ['Vindemiatrix', 13, 2.2, 10.96, 2.83, 0.94],
      ['Zeta Vir', 13, 34.7, -0.6, 3.37, 0.11],
      ['Delta Vir', 12, 55.6, 3.4, 3.38, 1.58],
    ],
    Boieiro: [
      ['Arcturus', 14, 15.7, 19.18, -0.05, 1.23],
      ['Izar', 14, 45, 27.07, 2.37, 0.97],
      ['Muphrid', 13, 54.7, 18.4, 2.68, 0.58],
      ['Gamma Boo', 14, 32.1, 38.31, 3.03, 0.19],
      ['Delta Boo', 15, 15.5, 33.31, 3.47, 0.95],
      ['Beta Boo', 15, 1.9, 40.39, 3.5, 0.97],
    ],
    CoroaBoreal: [
      ['Alphecca', 15, 34.7, 26.71, 2.23, -0.02],
      ['Beta CrB', 15, 27.8, 29.11, 3.68, 0.28],
      ['Gamma CrB', 15, 42.7, 26.3, 3.84, 0],
    ],
    UrsaMaior: [
      ['Dubhe', 11, 3.7, 61.75, 1.79, 1.07],
      ['Merak', 11, 1.8, 56.38, 2.37, -0.02],
      ['Phecda', 11, 53.8, 53.69, 2.44, 0],
      ['Megrez', 12, 15.4, 57.03, 3.31, 0.08],
      ['Alioth', 12, 54, 55.96, 1.77, -0.02],
      ['Mizar', 13, 23.9, 54.93, 2.04, 0.02],
      ['Alkaid', 13, 47.5, 49.31, 1.86, -0.19],
      ['Iota UMa', 8, 59.2, 48.04, 3.14, 0.19],
      ['Theta UMa', 9, 32.9, 51.68, 3.17, 0.46],
      ['Psi UMa', 11, 9.7, 44.5, 3.01, 1.14],
      ['Lambda UMa', 10, 17.1, 42.91, 3.45, 0.03],
      ['Mu UMa', 10, 22.3, 41.5, 3.05, 1.59],
      ['Nu UMa', 11, 18.5, 33.09, 3.48, 1.4],
    ],
    UrsaMenor: [
      ['Polaris', 2, 31.8, 89.26, 1.98, 0.6],
      ['Kochab', 14, 50.7, 74.16, 2.08, 1.47],
      ['Pherkad', 15, 20.7, 71.83, 3.05, 0.05],
    ],
    Cassiopeia: [
      ['Schedar', 0, 40.5, 56.54, 2.23, 1.17],
      ['Caph', 0, 9.2, 59.15, 2.27, 0.34],
      ['Gamma Cas', 0, 56.7, 60.72, 2.47, -0.15],
      ['Ruchbah', 1, 25.8, 60.24, 2.68, 0.13],
      ['Segin', 1, 54.4, 63.67, 3.38, -0.15],
    ],
    Cefeu: [
      ['Alderamin', 21, 18.6, 62.59, 2.51, 0.22],
      ['Errai', 23, 39.3, 77.63, 3.21, 1.03],
      ['Alfirk', 21, 28.7, 70.56, 3.23, -0.22],
    ],
    Perseu: [
      ['Mirfak', 3, 24.3, 49.86, 1.79, 0.48],
      ['Algol', 3, 8.2, 40.96, 2.12, -0.05],
      ['Zeta Per', 3, 54.1, 31.88, 2.85, 0.12],
      ['Epsilon Per', 3, 57.9, 40.01, 2.89, -0.18],
      ['Gamma Per', 3, 4.8, 53.51, 2.93, 0.7],
      ['Delta Per', 3, 42.9, 47.79, 3.01, -0.13],
    ],
    Andromeda: [
      ['Alpheratz', 0, 8.4, 29.09, 2.06, -0.11],
      ['Mirach', 1, 9.7, 35.62, 2.05, 1.58],
      ['Almach', 2, 3.9, 42.33, 2.17, 1.37],
      ['Delta And', 0, 39.3, 30.86, 3.27, 1.28],
    ],
    Pegaso: [
      ['Markab', 23, 4.8, 15.21, 2.48, -0.04],
      ['Scheat', 23, 3.8, 28.08, 2.42, 1.67],
      ['Algenib', 0, 13.2, 15.18, 2.83, -0.23],
      ['Enif', 21, 44.2, 9.88, 2.39, 1.52],
      ['Matar', 22, 43, 30.22, 2.94, 0.86],
      ['Homam', 22, 41.5, 10.83, 3.4, -0.09],
    ],
    Aries: [
      ['Hamal', 2, 7.2, 23.46, 2, 1.15],
      ['Sheratan', 1, 54.6, 20.81, 2.64, 0.13],
      ['Beta Tri', 2, 9.5, 34.99, 3, 0.14],
    ],
    Baleia: [['Diphda', 0, 43.6, -17.99, 2.02, 1.02], ['Menkar', 3, 2.3, 4.09, 2.53, 1.64]],
    Cisne: [
      ['Deneb', 20, 41.4, 45.28, 1.25, 0.09],
      ['Sadr', 20, 22.2, 40.26, 2.2, 0.68],
      ['Aljanah', 20, 46.2, 33.97, 2.46, 1.03],
      ['Fawaris', 19, 45, 45.13, 2.87, -0.03],
      ['Albireo', 19, 30.7, 27.96, 3.08, 1.13],
      ['Zeta Cyg', 21, 12.9, 30.23, 3.2, 0.99],
    ],
    Lira: [
      ['Vega', 18, 36.9, 38.78, 0.03, 0],
      ['Sheliak', 18, 50.1, 33.36, 3.45, 0],
      ['Sulafat', 18, 58.9, 32.69, 3.24, -0.05],
    ],
    Aguia: [
      ['Altair', 19, 50.8, 8.87, 0.77, 0.22],
      ['Tarazed', 19, 46.3, 10.61, 2.72, 1.52],
      ['Alshain', 19, 55.3, 6.41, 3.71, 0.86],
      ['Zeta Aql', 19, 5.4, 13.86, 2.99, 0.01],
      ['Lambda Aql', 19, 6.2, -4.88, 3.43, -0.09],
      ['Delta Aql', 19, 25.5, 3.11, 3.36, 0.32],
      ['Theta Aql', 20, 11.3, -0.82, 3.23, -0.07],
    ],
    Hercules: [
      ['Kornephoros', 16, 30.2, 21.49, 2.77, 0.94],
      ['Zeta Her', 16, 41.3, 31.6, 2.81, 0.65],
      ['Pi Her', 17, 15, 36.81, 3.16, 1.44],
      ['Eta Her', 16, 42.9, 38.92, 3.53, 0.92],
      ['Delta Her', 17, 15, 24.84, 3.14, 0.08],
    ],
    Ofiuco: [
      ['Rasalhague', 17, 34.9, 12.56, 2.07, 0.15],
      ['Sabik', 17, 10.4, -15.72, 2.43, 0.06],
      ['Zeta Oph', 16, 37.2, -10.57, 2.56, 0.02],
      ['Yed Prior', 16, 14.3, -3.69, 2.74, 1.58],
      ['Cebalrai', 17, 43.5, 4.57, 2.77, 1.16],
      ['Kappa Oph', 16, 57.7, 9.38, 3.2, 1.15],
      ['Unukalhai', 15, 44.3, 6.43, 2.65, 1.17],
    ],
    Dragao: [
      ['Eltanin', 17, 56.6, 51.49, 2.23, 1.52],
      ['Rastaban', 17, 30.4, 52.3, 2.79, 0.98],
      ['Eta Dra', 16, 24, 61.51, 2.74, 0.91],
      ['Zeta Dra', 17, 8.8, 65.71, 3.17, -0.12],
      ['Iota Dra', 15, 24.9, 58.97, 3.29, 1.16],
      ['Thuban', 14, 4.4, 64.38, 3.65, -0.05],
    ],
    Escorpiao: [
      ['Antares', 16, 29.4, -26.43, 0.96, 1.83],
      ['Shaula', 17, 33.6, -37.1, 1.63, -0.22],
      ['Sargas', 17, 37.3, -43, 1.87, 0.4],
      ['Dschubba', 16, 0.3, -22.62, 2.32, -0.12],
      ['Larawag', 16, 50.2, -34.29, 2.29, 1.15],
      ['Kappa Sco', 17, 42.5, -39.03, 2.41, -0.22],
      ['Acrab', 16, 5.4, -19.81, 2.62, -0.07],
      ['Lesath', 17, 30.8, -37.3, 2.69, -0.22],
      ['Fang', 15, 58.9, -26.11, 2.89, -0.19],
      ['Paikauhale', 16, 35.9, -28.22, 2.82, -0.25],
      ['Alniyat', 16, 21.2, -25.59, 2.89, 0.13],
      ['Mu Sco', 16, 51.9, -38.05, 3.04, -0.21],
      ['Eta Sco', 17, 12.2, -43.24, 3.33, 0.41],
      ['Iota Sco', 17, 47.6, -40.13, 3.03, 0.51],
      ['Fuyue', 17, 49.9, -37.04, 3.21, 1.17],
    ],
    Sagitario: [
      ['Kaus Australis', 18, 24.2, -34.38, 1.85, -0.03],
      ['Nunki', 18, 55.3, -26.3, 2.02, -0.22],
      ['Ascella', 19, 2.6, -29.88, 2.6, 0.08],
      ['Kaus Media', 18, 21, -29.83, 2.7, 1.38],
      ['Kaus Borealis', 18, 28, -25.42, 2.81, 1.04],
      ['Albaldah', 19, 9.8, -21.02, 2.89, 0.35],
      ['Alnasl', 18, 5.8, -30.42, 2.99, 1],
      ['Phi Sgr', 18, 45.7, -26.99, 3.17, -0.11],
      ['Tau Sgr', 19, 6.9, -27.67, 3.32, 1.19],
      ['Eta Sgr', 18, 17.6, -36.76, 3.11, 1.56],
    ],
    Capricornio: [['Deneb Algedi', 21, 47, -16.13, 2.87, 0.29], ['Dabih', 20, 21, -14.78, 3.08, 0.79]],
    Aquario: [
      ['Sadalsuud', 21, 31.6, -5.57, 2.91, 0.83],
      ['Sadalmelik', 22, 5.8, -0.32, 2.96, 0.98],
      ['Skat', 22, 54.7, -15.82, 3.27, 0.05],
      ['Fomalhaut', 22, 57.7, -29.62, 1.16, 0.09],
    ],
    Grou: [
      ['Alnair', 22, 8.2, -46.96, 1.74, -0.13],
      ['Tiaki', 22, 42.7, -46.88, 2.11, 1.6],
      ['Aldhanab', 21, 53.9, -37.36, 3.01, -0.12],
      ['Ankaa', 0, 26.3, -42.31, 2.38, 1.09],
      ['Alpha Tuc', 22, 18.5, -60.26, 2.86, 1.39],
      ['Peacock', 20, 25.6, -56.74, 1.94, -0.2],
    ],
    Eridano: [
      ['Achernar', 1, 37.7, -57.24, 0.46, -0.16],
      ['Cursa', 5, 7.9, -5.09, 2.79, 0.13],
      ['Zaurak', 3, 58, -13.51, 2.95, 1.59],
      ['Acamar', 2, 58.3, -40.3, 2.88, 0.13],
      ['Beta Hyi', 0, 25.8, -77.25, 2.8, 0.62],
      ['Alpha Hyi', 1, 58.8, -61.57, 2.86, 0.28],
    ],
    Lebre: [
      ['Arneb', 5, 32.7, -17.82, 2.58, 0.21],
      ['Nihal', 5, 28.2, -20.76, 2.84, 0.82],
      ['Phact', 5, 39.6, -34.07, 2.64, -0.12],
      ['Wazn', 5, 51, -35.77, 3.12, 1.16],
    ],
    Popa: [
      ['Naos', 8, 3.6, -40, 2.25, -0.26],
      ['Pi Pup', 7, 17.1, -37.1, 2.7, 1.62],
      ['Tureis', 8, 7.5, -24.3, 2.81, 0.43],
      ['Tau Pup', 6, 49.9, -50.61, 2.93, 1.2],
    ],
    Vela: [
      ['Gamma Vel', 8, 9.5, -47.34, 1.78, -0.22],
      ['Alsephina', 8, 44.7, -54.71, 1.96, 0.04],
      ['Suhail', 9, 8, -43.43, 2.21, 1.66],
      ['Markeb', 9, 22.1, -55.01, 2.5, -0.18],
      ['Mu Vel', 10, 46.8, -49.42, 2.69, 0.9],
    ],
    Carina: [
      ['Canopus', 6, 24, -52.7, -0.72, 0.15],
      ['Avior', 8, 22.5, -59.51, 1.86, 1.28],
      ['Miaplacidus', 9, 13.2, -69.72, 1.68, 0],
      ['Aspidiske', 9, 17.1, -59.28, 2.25, 0.18],
      ['Theta Car', 10, 43, -64.39, 2.76, -0.22],
      ['Upsilon Car', 9, 47.1, -65.07, 2.97, 0.27],
    ],
    CruzeiroDoSul: [
      ['Acrux', 12, 26.6, -63.1, 0.77, -0.24],
      ['Mimosa', 12, 47.7, -59.69, 1.25, -0.23],
      ['Gacrux', 12, 31.2, -57.11, 1.63, 1.59],
      ['Pálida', 12, 15.1, -58.75, 2.8, -0.23],
      ['Intrometida', 12, 21.4, -60.4, 3.59, 1.42],
      ['Alpha Mus', 12, 37.2, -69.14, 2.69, -0.2],
    ],
    Centauro: [
      ['Rigil Kentaurus', 14, 39.6, -60.83, -0.27, 0.71],
      ['Hadar', 14, 3.8, -60.37, 0.61, -0.23],
      ['Menkent', 14, 6.7, -36.37, 2.06, 1.01],
      ['Gamma Cen', 12, 41.5, -48.96, 2.17, -0.01],
      ['Epsilon Cen', 13, 39.9, -53.47, 2.3, -0.22],
      ['Eta Cen', 14, 35.5, -42.16, 2.31, -0.19],
      ['Zeta Cen', 13, 55.5, -47.29, 2.55, -0.22],
      ['Delta Cen', 12, 8.4, -50.72, 2.6, -0.12],
      ['Iota Cen', 13, 20.6, -36.71, 2.75, 0.04],
    ],
    Lobo: [
      ['Alpha Lup', 14, 41.9, -47.39, 2.3, -0.2],
      ['Beta Lup', 14, 58.5, -43.13, 2.68, -0.22],
      ['Gamma Lup', 15, 35.1, -41.17, 2.78, -0.2],
    ],
    TrianguloAustral: [
      ['Atria', 16, 48.7, -69.03, 1.92, 1.44],
      ['Beta TrA', 15, 55.1, -63.43, 2.85, 0.29],
      ['Gamma TrA', 15, 18.9, -68.68, 2.89, 0],
      ['Beta Ara', 17, 25.3, -55.53, 2.85, 1.46],
      ['Alpha Ara', 17, 31.8, -49.88, 2.95, -0.17],
    ],
    Corvo: [
      ['Gienah', 12, 15.8, -17.54, 2.59, -0.11],
      ['Kraz', 12, 34.4, -23.4, 2.65, 0.89],
      ['Algorab', 12, 29.9, -16.52, 2.95, -0.05],
      ['Minkar', 12, 10.1, -22.62, 3, 1.33],
    ],
    Hidra: [['Alphard', 9, 27.6, -8.66, 1.98, 1.44], ['Gamma Hya', 13, 18.9, -23.17, 3, 0.92]],
    Libra: [['Zubeneschamali', 15, 17, -9.38, 2.61, -0.11], ['Zubenelgenubi', 14, 50.9, -16.04, 2.75, 0.15]],
    CaesDeCaca: [['Cor Caroli', 12, 56, 38.32, 2.9, -0.12], ['Alpha Lyn', 9, 21.1, 34.39, 3.13, 1.55]],
  };

  /** Direção equatorial a partir de ascensão reta e declinação em graus. */
  const equatorial = (ra, dec) => {
    const a = ra * DEG, d = dec * DEG;
    return [Math.cos(d) * Math.cos(a), Math.cos(d) * Math.sin(a), Math.sin(d)];
  };

  // Eixos da galáxia em coordenadas equatoriais: centro (Sagitário), leste e polo norte galáctico.
  const GX = equatorial(266.405, -28.936), GZ = equatorial(192.859, 27.128), GY = V.cross(GZ, GX);

  /** Cor linear de uma estrela pelo índice B-V: temperatura (Ballesteros) e corpo negro aproximado. */
  function starColor(bv) {
    const t = 4600 * (1 / (0.92 * bv + 1.7) + 1 / (0.92 * bv + 0.62)) / 1000;
    const warm = M.sat((6.6 - t) / 3.4);
    const cold = M.sat((t - 6.6) / 12);
    return [1 - cold * 0.32, 1 - warm * 0.36 - cold * 0.14, 1 - warm * 0.72];
  }

  /** Catálogo das brilhantes: { nome: { dir (equatorial), mag, bv } }. */
  function catalog() {
    const out = {};
    for (const list of Object.values(BRIGHT)) {
      for (const [name, h, m, dec, mag, bv] of list) out[name] = { dir: equatorial((h + m / 60) * 15, dec), mag, bv };
    }
    return out;
  }

  /**
   * Todas as estrelas prontas para a placa.
   * @param {number} seed
   * @returns {{data: Float32Array, count: number}} por estrela: direção equatorial 3f, cor 3f, fluxo relativo à
   * magnitude 0
   */
  function points(seed) {
    const rng = new M.Rng(seed);
    const list = Object.values(catalog());
    const total = list.length + FAINT.count;
    const rate = 0.47 * Math.LN10;
    const span = Math.exp(rate * (FAINT.to - FAINT.from)) - 1;
    while (list.length < total) {
      const z = rng.range(-1, 1);
      const a = rng.next() * TAU;
      const r = Math.sqrt(1 - z * z);
      const dir = [r * Math.cos(a), r * Math.sin(a), z];
      if (rng.next() > 0.28 + 0.72 * Math.exp(-Math.abs(V.dot(dir, GZ)) / 0.2)) continue; // junta no plano da galáxia
      list.push({ dir, mag: FAINT.from + Math.log(1 + span * rng.next()) / rate, bv: 0.55 + rng.gauss() * 0.42 });
    }
    const data = new Float32Array(list.length * 7);
    list.forEach((s, i) => data.set([...s.dir, ...starColor(s.bv), Math.pow(10, -0.4 * s.mag)], i * 7));
    return { data, count: list.length };
  }

  /**
   * Gira o céu para que a eclíptica passe pelo Sol e pela Terra do jogo.
   * @param {number[]} sun @param {number[]} earth direções no mundo
   * @returns {{equator: number[][], galaxy: number[][], north: number[]}} colunas no mundo dos eixos equatoriais e
   * galácticos; norte da eclíptica
   */
  function orient(sun, earth) {
    const north = V.norm(V.cross(sun, earth)), east = V.cross(north, earth); // leste: para onde a longitude cresce
    const at = lon => V.add(
      V.mul(earth, Math.cos(lon - EARTH_LONGITUDE)), V.mul(east, Math.sin(lon - EARTH_LONGITUDE))
    );
    const x = at(0);
    const y = at(Math.PI / 2);
    const c = Math.cos(OBLIQUITY);
    const s = Math.sin(OBLIQUITY);
    const equator = [x, V.sub(V.mul(y, c), V.mul(north, s)), V.add(V.mul(y, s), V.mul(north, c))];
    const toWorld = v => V.add(V.add(V.mul(equator[0], v[0]), V.mul(equator[1], v[1])), V.mul(equator[2], v[2]));
    return { equator, galaxy: [GX, GY, GZ].map(toWorld), north, toWorld };
  }

  LUA.stars = { BRIGHT, EARTH_LONGITUDE, equatorial, catalog, points, orient, starColor };
})();
