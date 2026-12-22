// PROTOTYPE - NOT FOR PRODUCTION
// Tudo o que o jogo diz. `who`: base (Alcântara, no rádio) ou crew (quem joga, a bordo do 14-Bis).
'use strict';

(function () {
  const LUA = window.LUA = window.LUA || {};

  const base = text => ({ who: 'base', text }), crew = text => ({ who: 'crew', text });
  const cap = s => s[0].toUpperCase() + s.slice(1);
  /** "A China roubou", "Os EUA roubaram". @param {object} n item de CONFIG.nations */
  const did = (n, one, many) => `${cap(n.by)} ${n.many ? many : one}`;
  const flags = n => `${n} ${n === 1 ? 'bandeira' : 'bandeiras'}`;
  /** Uma bandeira do jeito que quem joga a chama. @param {{owner: object}} piece @param {object} me o time de quem joga */
  const named = (piece, me) => piece.owner === me ? 'a sua bandeira' : `a bandeira ${piece.owner.nation.of}`;
  const list = names => names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} e ${names[names.length - 1]}`;

  LUA.text = {
    ship: '14-Bis',
    zone: 'Zona de pouso',
    speakers: { base: 'Alcântara', crew: '14-Bis' },

    sites: {
      curupira: {
        name: 'Rochedo Curupira',
        near: base('Esse bloco rolou da serra há milhões de anos e rachou ao parar. Finque uma perto dele.'),
        done: base('Curupira marcado. Leve essa foto para os geólogos, eles vão chorar.'),
      },
      iara: {
        name: 'Cratera Iara',
        near: base('Cuidado na borda: são quarenta metros até o fundo.'),
        done: base('Bandeira na borda da Iara. Quase cabe um Maracanã aí dentro.'),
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
      start: base('14-Bis, aqui é Alcântara. A zona de pouso está à frente, no círculo âmbar. Sem pressa.'),
      release: base('Se soltar os controles, a nave freia sozinha.'),
      manual: base('Controle manual. Agora a nave só obedece à sua mão.'),
      assist: base('Assistência ligada. Pode soltar que ela segura.'),
      auto: base('Piloto automático no comando. Aproveite a vista.'),
      autoOff: base('O comando é seu de novo.'),
      m100: base('Cem metros.'),
      m30: base('Trinta metros. Vai levantar poeira.'),
      fuel60: base('Sessenta segundos de combustível.'),
      fuel30: base('Trinta segundos. Escolha um lugar e desça.'),
      dry: crew('Acabou o combustível. Segura firme.'),
      contact: crew('Luz de contato.'),
      landed: crew('Motor desligado. O 14-Bis pousou.'),
      landedReply: base('Recebido, 14-Bis. Tem gente aqui voltando a respirar.'),
      rough: base('Pousou inteira, mas as pernas reclamaram.'),
      far: base('Isso não é a zona de pouso, mas é Lua do mesmo jeito.'),
      firstStep: crew('Pé no chão. A poeira é fina como talco.'),
      turnAround: base('Agora vire para trás. A Terra está ali.'),
      earth: base('Olhe bem para ela. Todo mundo que você conhece está ali.'),
      robotOn: base('Caramelo ligado. Ele leva bandeiras nas costas e não sente frio.'),
      robotHere: crew('Caramelo, vem!'),
      firstFlag: base('Bandeira de pé. Sem ar para frear, o pano balança até cansar.'),
      knocked: base('O jato derrubou uma bandeira. Com a da Apollo 11 foi igual.'),
      cold: base('A temperatura do traje está despencando. Saia da sombra.'),
      rescued: base('Puxamos você de volta pelo cabo. Lá dentro, só o Caramelo.'),
      fence: base('Daqui para a frente o rádio não alcança. Volte um pouco.'),
      aboard: crew('Escotilha fechada, tanques cheios outra vez.'),
      stowed: base('O Caramelo correu na frente e já está no porão.'),
      lift: base('Decolagem autorizada.'),
      allDone: base('Cinco de cinco. Missão cumprida, 14-Bis. Fique o quanto quiser.'),
      dark: base('Está escuro aí. O farol liga no L.'),

      race: base('14-Bis, tem mais gente descendo. Pouse no círculo âmbar, saia e finque a bandeira.'),
      raceLanded: base('Os outros já estão no chão. Finque a sua bandeira: onde ela ficar vira a sua base.'),
      plantFirst: base('Afaste-se da nave e finque a bandeira. Onde ela ficar vira a sua base.'),
      carry: base('Pegou. Volte para o seu círculo: fora dele, quem encostar em você toma a bandeira.'),
      robbed: base('Quem leva bandeira corre menos que você. Encoste antes que ela chegue à base dele.'),
      scored: base('Mais uma de pé. Dentro do seu círculo ninguém derruba você.'),
      chase: base('Levante e vá atrás: com a bandeira nas costas ele corre menos que você.'),
      trespass: base('No círculo dos outros quem derruba é o dono. Fora dele, sem bandeira, ninguém pega você.'),
      robotRace: base('O Caramelo não carrega bandeira, mas derruba quem estiver levando uma.'),
    },

    /** Tela de título: a partida em uma frase. @param {object[]} nations as escolhidas, a de quem joga na frente */
    lead: nations => nations.length === 1
      ? 'Sozinho e sem pressa: pouse o 14-Bis, passeie e deixe cinco bandeiras pela Lua.'
      : `${nations[0].name} contra ${list(nations.slice(1).map(n => n.name))}. Finque a sua bandeira, roube as dos outros e `
        + `leve para a sua base: ganha quem juntar ${LUA.Match.goal(nations.length)}.`,
    /** Quantas nações, para quem ouve a tela. */
    contenders: n => n === 1 ? 'Sozinho' : `${n} nações`,

    match: {
      base: 'Sua base',
      loose: 'No chão',
      raided: n => `${n.name} na sua base`,
      founded: 'Aqui é a sua base',
      goal: n => base(`Esse círculo é seu. Roube as bandeiras dos outros e finque aqui: com ${n} de pé a partida é nossa.`),
      first: n => base(`${did(n, 'já fincou', 'já fincaram')} a primeira. Escolha um lugar e finque a sua.`),
      took: owner => `Bandeira ${owner.of} nas suas costas`,
      recovered: 'Você recuperou a sua bandeira',
      robbed: (n, own) => `${did(n, 'levou', 'levaram')} ${own ? 'a sua bandeira' : 'uma bandeira da sua base'}`,
      score: (n, goal) => `${n} de ${goal} na sua base`,
      close: n => base(`Atenção: falta uma bandeira para ${n.by} ${n.many ? 'ganharem' : 'ganhar'}.`),
      dropped: 'Você deixou a bandeira cair',
      /** Quem joga pegou alguém. @param {object|null} piece a bandeira que ia nas costas @param {boolean} kept ficou com ela */
      tackled: (victim, piece, kept, me) => !piece ? `Você derrubou ${victim.by}`
        : kept ? `Você ${piece.owner === me ? 'recuperou' : 'tomou'} ${named(piece, me)}` : `${cap(named(piece, me))} caiu no chão`,
      /** Quem joga foi pego. */
      floored: (n, load, kept) => `${did(n, 'derrubou', 'derrubaram')} você${kept
        ? ` e ${n.many ? 'ficaram' : 'ficou'} com a bandeira` : load ? ' e a bandeira caiu' : ''}`,
      spare: 'Alcântara já mandou a reserva, e os outros não esperam.',
      /** O que a tecla F faz agora. */
      keys: {
        found: () => 'Fincar a bandeira e marcar a sua base',
        plant: () => 'Fincar na sua base',
        take: (piece, me) => `Arrancar ${named(piece, me)}${piece.owner === me ? ' de volta' : ''}`,
        lift: (piece, me) => `Pegar ${named(piece, me)}`,
        dog: 'Chamar o Caramelo',
      },
    },
    final: {
      title: n => did(n, 'venceu', 'venceram'),
      text: (n, clock) => `${cap(flags(n))} de pé na base em ${clock}.`,
      flags,
      again: 'Jogar de novo',
      home: 'Tela inicial',
    },

    stunts: {
      /** @param {number} turns voltas inteiras @param {boolean} back para trás */
      flip: (turns, back) => `${['Mortal', 'Duplo mortal', 'Triplo mortal'][Math.min(turns, 3) - 1]} ${back
        ? 'para trás' : 'para a frente'}`,
      stumble: 'Quase caiu',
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
      chosen: 'A sua bandeira já está de pé',
      crowded: 'Perto demais da base de outra nação',
      outside: 'Leve até o seu círculo para fincar',
      noBase: 'Primeiro finque a sua: ela vira a base',
      full: 'Você já leva uma bandeira',
      mine: 'Essa já está na sua base',
      taken: 'Alguém já levou',
      busy: 'Tem alguém arrancando essa',
      none: 'Nenhuma bandeira ao alcance',
      dog: 'O Caramelo derruba, mas não carrega bandeira',
      far: 'Não deu para alcançar',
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
    /** Quando não dá para continuar. A partida de sozinho está gravada; o pique-bandeira não. */
    broken: {
      boot: 'Não deu para abrir a Lua',
      play: 'O jogo parou',
      loading: err => `Algo quebrou ao montar a Lua: ${err.message}`,
      loop: err => `Algo quebrou no meio da partida: ${err.message}. Recarregue a página.`,
      gpu: 'A placa de vídeo reiniciou. Recarregue a página: a missão gravada continua lá.',
    },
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
        ['Espaço no ar', 'mortal, com W ou S'], ['F', 'finca bandeira'], ['R', 'Caramelo'],
      ],
      robot: [
        ['WASD', 'anda'], ['Shift', 'galopa'], ['Espaço', 'pula'], ['F', 'finca bandeira'],
        ['R', 'volta ao astronauta'],
      ],
      contest: [
        ['WASD', 'anda'], ['Shift', 'corre aos saltos'], ['Espaço', 'pula, até por cima dos outros'],
        ['Espaço no ar', 'mortal, com W ou S'], ['F', 'finca, arranca ou pega bandeira'], ['R', 'Caramelo'],
      ],
      tackler: [
        ['WASD', 'anda'], ['Shift', 'galopa'], ['Espaço', 'pula'], ['Encostar', 'derruba quem leva bandeira'],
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
