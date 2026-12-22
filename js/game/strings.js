// PROTOTYPE - NOT FOR PRODUCTION
// Tudo o que o jogo diz. `who`: base (Alcântara, no rádio) ou jaci (quem joga).
'use strict';

(function () {
  const LUA = window.LUA = window.LUA || {};

  const base = text => ({ who: 'base', text }), jaci = text => ({ who: 'jaci', text });

  LUA.text = {
    speakers: { base: 'Alcântara', jaci: 'Jaci' },

    sites: {
      curupira: {
        name: 'Rochedo Curupira',
        near: base('Esse bloco rolou da serra há milhões de anos e rachou ao parar. Finque uma perto dele.'),
        done: base('Curupira marcado. Leve essa foto para os geólogos, eles vão chorar.'),
      },
      jaci: {
        name: 'Cratera Jaci',
        near: base('Cuidado na borda: são quarenta metros até o fundo.'),
        done: base('Bandeira na borda da Jaci. Quase cabe um Maracanã aí dentro.'),
      },
      saci: {
        name: 'Colina Saci',
        near: base('A subida cansa menos do que parece. Aí você pesa um sexto.'),
        done: base('Saci marcado. Agora olhe para trás: dá para ver a nave inteira daí de cima.'),
      },
      sonda: {
        name: 'Sonda Perdida',
        near: base('Tem metal na sua frente. Não é nosso.'),
        done: base('Sonda achada. Estava sem dar notícia há mais de cinquenta anos, e a luz ainda pisca.'),
      },
      boitata: {
        name: 'Sombra de Boitatá',
        near: base('Aí dentro o Sol nunca entra: 230 graus abaixo de zero. O traje não aguenta, mande o Caramelo.'),
        done: base('O Caramelo fincou no escuro. Nunca bateu Sol nesse chão.'),
      },
    },

    radio: {
      start: base('Jaci, aqui é Alcântara. A zona de pouso está à frente, no círculo âmbar. Sem pressa.'),
      release: base('Se soltar os controles, a nave freia sozinha.'),
      manual: base('Controle manual. Agora a nave só obedece à sua mão.'),
      assist: base('Assistência ligada. Pode soltar que ela segura.'),
      auto: base('Piloto automático no comando. Aproveite a vista.'),
      autoOff: base('O comando é seu de novo.'),
      m100: base('Cem metros.'),
      m30: base('Trinta metros. Vai levantar poeira.'),
      fuel60: base('Sessenta segundos de combustível.'),
      fuel30: base('Trinta segundos. Escolha um lugar e desça.'),
      dry: jaci('Acabou o combustível. Segura firme.'),
      contact: jaci('Luz de contato.'),
      landed: jaci('Motor desligado. A Jaci pousou.'),
      landedReply: base('Recebido, Jaci. Tem gente aqui voltando a respirar.'),
      rough: base('Pousou inteira, mas as pernas reclamaram.'),
      far: base('Isso não é a zona de pouso, mas é Lua do mesmo jeito.'),
      firstStep: jaci('Pé no chão. A poeira é fina como talco.'),
      turnAround: base('Agora vire para trás. A Terra está ali.'),
      earth: base('Olhe bem para ela. Todo mundo que você conhece está ali.'),
      robotOn: base('Caramelo ligado. Ele leva bandeiras nas costas e não sente frio.'),
      robotHere: jaci('Caramelo, vem!'),
      firstFlag: base('Bandeira de pé. Sem ar para frear, o pano balança até cansar.'),
      knocked: base('O jato derrubou uma bandeira. Com a da Apollo 11 foi igual.'),
      cold: base('A temperatura do traje está despencando. Saia da sombra.'),
      rescued: base('Puxamos você de volta pelo cabo. Lá dentro, só o Caramelo.'),
      fence: base('Daqui para a frente o rádio não alcança. Volte um pouco.'),
      aboard: jaci('Escotilha fechada, tanques cheios outra vez.'),
      stowed: base('O Caramelo correu na frente e já está no porão.'),
      lift: base('Decolagem autorizada.'),
      allDone: base('Cinco de cinco. Missão cumprida, Jaci. Fique o quanto quiser.'),
      dark: base('Está escuro aí. O farol liga no L.'),
    },

    landing: { perfect: 'Pouso de manual', good: 'Bom pouso', rough: 'Pouso bruto' },
    crash: {
      forte: 'A nave bateu forte demais no chão.',
      lado: 'A nave tocou o chão escorregando de lado e tombou.',
      tombo: 'A nave tombou.',
      perna: 'As pernas não aguentaram.',
      casco: 'O casco bateu no chão.',
      pedra: 'A nave acertou uma pedra.',
    },
    deny: {
      air: 'Espere voltar ao chão',
      steep: 'Inclinado demais para fincar',
      flag: 'Perto demais de outra bandeira',
      ship: 'Perto demais da nave',
      probe: 'Perto demais da sonda',
      rock: 'Tem pedra aqui',
      cold: 'As mãos não fecham de frio. Mande o Caramelo.',
      robotSite: 'Aqui só o Caramelo chega',
    },
    views: {
      chase: 'Câmera de fora',
      belly: 'Câmera da barriga',
      window: 'Janela do piloto',
      third: 'Câmera de fora',
      first: 'Pelo visor',
      snout: 'Câmera do Caramelo',
    },
    modes: { assist: 'ASSISTIDO', manual: 'MANUAL', auto: 'AUTOMÁTICO' },
    noWebgl: 'O jogo desenha com WebGL2 e este navegador não oferece. Atualize o navegador ou ligue a '
      + 'aceleração de vídeo nas configurações dele.',

    /** Dicas de tecla na primeira vez que cada parte começa. */
    hints: {
      flight: [['Espaço', 'sobe'], ['Shift', 'desce'], ['WASD', 'empurra'], ['Q E', 'gira'], ['T', 'pousa sozinha']],
      manual: [
        ['Espaço', 'motor'], ['W S', 'arfagem'], ['A D', 'rolagem'], ['Q E', 'guinada'], ['G', 'volta a assistência'],
      ],
      walk: [
        ['WASD', 'anda'], ['Shift', 'corre aos saltos'], ['Espaço', 'pula, segure para ir mais alto'],
        ['F', 'finca bandeira'], ['R', 'Caramelo'],
      ],
      robot: [
        ['WASD', 'anda'], ['Shift', 'galopa'], ['Espaço', 'pula'], ['F', 'finca bandeira'],
        ['R', 'volta ao astronauta'],
      ],
      photo: [
        ['Mouse', 'gira'], ['WASD', 'desloca'], ['Roda', 'zoom'], ['Enter', 'salva a foto'], ['P', 'sai'],
      ],
    },
  };

  /** Número no formato brasileiro. */
  LUA.number = (n, digits = 0) => n.toLocaleString('pt-BR', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
  /** Segundos em mm:ss. */
  LUA.clockText = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
})();
