<!-- PROTOTYPE - NOT FOR PRODUCTION -->
<!-- Question: pousar primeiro, fincar a base e roubar bandeira aos saltos, com a física da Lua, dá vontade de jogar outra? -->
<!-- Date: 2026-12-22 -->
# Game Brief: Alunissar

## Objetivo
**Primeira versão.** Pousar a nave, sair dela, andar pela Lua, controlar um robô e fincar bandeiras, com o espaço e a Terra ao fundo. Só código e matemática, rodando inteiro no navegador.

**Segunda versão, depois do teste.** Um pique-bandeira entre nações, com pulo e corrida na física da Lua, queda, levantar e mortal para a frente ou para trás.

**Terceira versão, depois do segundo teste.** Um botão para empurrar, além do contato. Níveis de dificuldade, com adversários que andam e correm na sua velocidade. A base trancada por um tempo depois de cada bandeira trazida. Arremesso da bandeira, Caramelo de guarda, eclipse no meio da partida e jipe lunar.

**Regras definidas.**
- Nave: 14-Bis. Robô: quadrúpede, o Caramelo.
- Nações: Brasil, EUA, China, Rússia, Índia e Japão. No menu você escolhe de 1 a 6; com 1 é um passeio sozinho, com cinco locais para bandeirar.
- A primeira bandeira fincada vira a base. Cada bandeira capturada vale ponto quando é levada e fincada na base. Ganha quem juntar metade das nações mais uma.
- Quem for pego fora do círculo da base cai e perde a bandeira.
- No empurrão a física decide. Os dois são jogados em sentidos opostos: parado e de frente, quem leva só recua uns passos; correndo, de costas ou no meio do pulo, cai e larga a bandeira no chão para quem pegar primeiro.
- Os adversários andam e correm na mesma velocidade que você, em qualquer nível.
- Quem acaba de trazer uma bandeira não pode ser roubado por um tempo.

O que está marcado *(decidi eu)* não foi perguntado a você.

**Em uma frase:** pouse o 14-Bis, finque a sua bandeira, roube as dos outros aos saltos e leve para casa antes que levem a sua.

**Rodar:** abra `index.html`. Não tem servidor, biblioteca, imagem nem arquivo de som, e nada é pedido à rede. Precisa de WebGL2. `?seed=7` sorteia outro terreno.

## Controles
| | Teclado e mouse |
|---|---|
| Nave | `Espaço` sobe, `Shift` desce, `WASD` empurra, `Q` `E` gira, `T` piloto automático, `G` liga e desliga a assistência |
| A pé | `WASD` anda, `Shift` corre aos saltos, `Espaço` pula (segure para ir mais alto) |
| Mortal | `Espaço` de novo no ar. `W` vira para a frente, `S` para trás; sem direção, parado, vira para trás. Um toque fecha uma volta sozinho; segurar encolhe o corpo e gira mais rápido até você soltar |
| Depois da queda | `Espaço` ou qualquer direção levanta |
| Mãos | `F` finca, arranca ou pega do chão; empurrar uma direção no meio desiste. `B` troca o desenho, até a sua base existir |
| Empurrar | clique ou `X`: os dois braços em quem estiver mais perto, no rumo em que você anda ou olha |
| Arremessar | segure o botão direito ou `Z` para mirar e ganhar força; solte para jogar. A marca no chão mostra onde ela cai. `X` desiste |
| Caramelo | `G` manda ele guardar a base ou voltar; `R` põe você no comando dele, e de novo devolve |
| Jipe | `E` ao lado dele sobe, desce ou desvira. `W` `S` aceleram e freiam, `A` `D` viram, `Espaço` é o freio de mão, `V` põe a câmera no visor |
| Trocar de corpo | `E` entra e sai da nave |
| Sempre | mouse olha, roda aproxima, `V` câmera, `L` farol, `P` modo foto, `C` acena ou late, `M` som, `H` painel, `Esc` pausa |

Controle de videogame no padrão do navegador também funciona: os botões de ombro empurram (esquerdo) e arremessam (direito). Em Opções dá para carregar uma imagem sua como bandeira.

## Pique-bandeira (2 a 6 nações)
1. Todo mundo desce ao mesmo tempo. Onde você finca a primeira bandeira nasce a sua base, um círculo de 8 m de raio.
2. Roubar é arrancar uma bandeira da base de outro (1,5 s com as mãos no mastro), correr com ela nas costas e fincar no seu círculo. Cada uma de pé em casa vale um ponto, e a sua própria conta.
3. Ganha quem tiver **metade das nações + 1** bandeiras de pé em casa: 2 em partida de duas ou três nações, 3 de quatro ou cinco, 4 de seis.
4. Trouxe uma bandeira, a sua base **tranca por 20 s**: ninguém arranca nada dali, nem a sua nem as outras. O segundo aro no chão se desfaz e o fio embaixo do placar encurta até ela destrancar.
5. Fora do seu círculo, quem leva bandeira pode ser pego por qualquer um: cai, e a bandeira fica com quem pegou. Se quem pegou já leva outra, ou ainda não fincou a base, ela fica no chão. Dentro do seu círculo ninguém pega você.
6. Sem bandeira nas costas, só o dono do círculo em que você entrou pode pegar você *(regra clássica do pique-bandeira)*.
7. **Empurrar** vale em qualquer lugar, até contra o dono dentro do círculo dele. A bandeira de quem cai fica no chão.
8. **Arremessar** manda a bandeira a até 40 m, com 7 s no ar. No ar e no chão ela é de quem pegar primeiro, e cair dentro de um círculo não é estar fincada nele.

**Caramelo de guarda.** Ele senta ao lado das suas bandeiras, late quando alguém entra e corre atrás de quem sair com uma, até 28 m da base. Derruba, mas não carrega. Depois de cada investida passa 25 s recarregando e só late.

**Eclipse.** Uma vez por partida a Terra cobre o Sol, e por 76 s só os faróis aparecem. Com o seu apagado (`L`), os adversários só veem você a menos de 9 m.

**Jipe.** Há um só, no meio da arena, de quem chegar primeiro. Vai a 11 m/s, contra 4,4 de quem corre. Dá para dirigir com a bandeira nas costas, mas é preciso descer para fincar, arrancar ou arremessar, e enquanto isso qualquer um leva o jipe. Chegando a 3 m/s ou mais ele atropela, até o dono dentro do próprio círculo. Parado ou devagar, um empurrão ou o contato de quem pode pegar você tira você do banco; uma batida forte em pedra, nave ou mastro também. E dá para pular por cima dele.

**Níveis.** O corpo deles é igual ao seu em todos: andam, correm, descem a escada e carregam bandeira nas mesmas velocidades. O nível mexe só na pressa e na cabeça *(os números: decidi eu)*.

| | Fácil | Normal | Difícil |
|---|---|---|---|
| Descida da nave, em relação ao piloto automático | metade | 72% | igual |
| Escada | sem pressa | sem pressa | com pressa |
| Fôlego | corre 7 s, anda 7 s | corre 18 s, anda 5 s | não cansa |
| Tempo entre duas decisões | 1,5 s | 0,6 s | 0,35 s |
| Descanso em casa depois de cada ponto | 60% maior | normal | metade |
| Um deles, sorteado, quase não descansa | não | sim | sim |
| Ousadia de cada um, sorteada | 0 a 0,4 | 0,2 a 0,8 | 0,5 a 1 |
| Empurra quem chega perto | 25% das vezes | 60% | 90% |
| Arremessa quando vai ser pego | 15% das vezes | 50% | 85% |
| Vai buscar o jipe quando compensa | 35% das vezes | 70% | sempre |
| Vitórias do computador jogando no seu lugar, com 2 e com 4 nações | 75% e 68% | 62% e 31% | 43% e 13% |

A última linha vem de 16 a 32 partidas por caso, com um jogador médio de computador. Serve para comparar os níveis entre si; quanto **você** ganha só jogando.

*Decidi eu:* quem leva corre 14% menos; ao levantar há 2,6 s em que ninguém pega você nem você pega ninguém, mas o jipe atropela mesmo assim; a base tranca inteira, e não só a bandeira nova; quem arremessou espera 1 s para poder pegar a própria bandeira no ar; dá para pular por cima de quem vem; o Caramelo salta para o lado quando o seu jipe vai passar por ele, mas o dos outros o atropela; o eclipse começa 28 s por nação depois da sua primeira bandeira; o jipe tombado se desvira sozinho em 6 s se ninguém o quiser; quem quebra a nave desce de novo e a partida não espera; ninguém ataca antes de todos terem base, ou por 60 s depois da primeira; adversário que derruba alguém quase sempre corre para a base vazia de quem caiu, em vez de montar guarda.

**Sozinho (1 nação).** Cinco locais: Rochedo Curupira, Cratera Iara, Colina Saci, Sonda Perdida e Sombra de Boitatá *(nomes: decidi eu)*. Em Boitatá o Sol nunca entra, o traje trava em 18 s e só o Caramelo chega. O passeio fica gravado no navegador.

**Pouso.** Acima de 3,4 m/s para baixo, ou 2,4 m/s de lado, a nave quebra.

## Como funciona
**Correr e pular.** A 1,62 m/s² o passo vira salto acima de uns 0,9 m/s (número de Froude 0,5), e correr é uma fila de voos balísticos. O pé só empurra de lado na medida em que empurra para baixo: por toque, a velocidade muda no máximo atrito × (queda + impulso). Por isso arrancar leva duas ou três passadas e parar leva uns 6 m. O corpo se inclina pela aceleração que pede, e tem inércia para se virar.

**Mortal.** No ar o momento angular não muda. O que muda é a inércia: encolhido ela cai 3,6 vezes, e o mesmo giro roda 3,6 vezes mais rápido. Chegou até 28° fora do prumo, fica em pé; até 54°, tropeça; mais que isso, ou ainda encolhido, cai.

**Cair e levantar.** Caindo, o corpo é um sólido solto a 240 Hz, com impulso e atrito em pontos do traje. Para levantar ele rola de bruços, põe os joelhos embaixo e empurra o chão, como nas Apollo.

**Empurrar.** Com a luva pressurizada um soco quase não tem força, então são os dois braços: 115 N·s, mais o que a aproximação traz, `J = 115 + (1 + e)·v·m₁m₂/(m₁ + m₂)`. Os dois corpos levam o mesmo J, cada um para o seu lado. Quem leva cai se o ponto de captura, `v·√(h/g)`, ficar mais longe do que as pernas buscam: 1,05 m para quem vê o empurrão vir, 0,35 m para quem está de costas, de lado ou correndo. Com a gravidade da Lua esse ponto fica 2,5 vezes mais longe que na Terra, e por isso um empurrão que aqui faria alguém dar um passo lá derruba.

**Arremessar.** Sem ar, o voo inteiro se resolve quando a bandeira sai da mão: parábola para o centro de massa e giro constante para o mastro, na medida para ele chegar quase de pé e cravar. A marca que você vê no chão e o voo são a mesma conta. A sua velocidade soma com a do braço.

**Jipe.** Um sólido rígido a 120 Hz em cima de quatro molas, com as medidas do que foi na Apollo 15 e as quatro rodas esterçando. A mola diz com que força a roda aperta o chão, e o pneu devolve no máximo atrito × aperto, somando o que segura de lado com o que empurra para a frente. Com o peso da Lua isso é pouco: a 11 m/s a curva mais fechada tem 47 m de raio, e para parar são 23 m. Quem pede mais derrapa, e o freio de mão solta a traseira.

**Atropelar.** O jipe e a pessoa dividem o impulso, e o jipe perde velocidade na batida. O impulso sai em cunha, como no limpa-trilhos de uma locomotiva, e joga a pessoa para o lado e para cima. Um impulso reto a deixaria deitada na frente das rodas até o jipe frear. A linha dele passa pelo centro de massa, então a batida freia o jipe sem o fazer rodar.

**Eclipse.** Um número só, o ângulo entre os centros dos dois discos, dá a parte do Sol que aparece e, por ela, a luz. O escuro é vermelho porque a luz que sobra passou pelo ar em volta da Terra, como em um pôr do sol. Licença: visto da Lua quem anda é o Sol, e aqui anda a Terra, porque a sombra do relevo foi calculada para o Sol parado.

**Bandeira.** Tecido por Verlet a 480 Hz. Sem ar não há arrasto, então ele balança por muito tempo. Rédeas de cada ponto até o mastro e a vareta (*long range attachments*) seguram o esticão abaixo de 10% mesmo com alguém correndo com ela nas costas. Assentar as pregas de um pano novo custa 50 ms, então elas são assentadas na carga e cada bandeira leva uma cópia, girada com o mastro. A mais de 75 m de você o pano não entra na conta.

**Adversários.** Mandam na mesma nave e no mesmo corpo que você, com os mesmos comandos, e andam e correm na sua velocidade em qualquer nível. A cada decisão dão nota a tudo o que podem fazer (roubar, pegar do chão, caçar um ladrão, expulsar um invasor, ficar em casa) pelo valor esperado dividido pelo tempo que leva, e ficam com a melhor. Depois de derrubar alguém, passam uns segundos sem se interessar por quem caiu (`rival_spree`): sem isso, dono e invasor emperravam no mesmo mastro, com até 24 tombos seguidos. Desviam de pedra e de gente olhando 9 m à frente em 23 rumos. Para o jipe a conta é de segundos: correr até a porta, subir, dirigir e andar o resto, contra ir a pé. Eles aceitam perder um pouco na primeira viagem para ficar com ele nas próximas.

**Nave.** Corpo rígido a 240 Hz. O motor só empurra para cima da própria nave e a massa cai com o combustível (Tsiolkovsky). As pernas são molas com amortecedor. A assistência fecha a malha por cima da mesma física.

**Lua.** Duas camadas de altura somadas: 2048² amostras de 4 m e 1024² de 0,25 m. As crateras seguem N(>D) ∝ D⁻², a distribuição medida na Lua. A física lê a mesma interpolação do vertex shader, então ninguém afunda nem flutua. O Sol fica no eixo +X, e uma varredura por linha guarda a sombra do relevo, usada no desenho e na regra do frio.

**Poeira, céu e som.** Cada grão segue `p0 + v t − g t²/2`, sem nuvem. Estrelas brilhantes nas posições reais; a Terra está 4,8 vezes maior que a de verdade. Todo som é sintetizado, e o que vem de fora do traje chega abafado, como pelos ossos.

## De onde vieram as regras e a física
- Pique-bandeira: [Portal do Professor, MEC](http://portaldoprofessor.mec.gov.br/fichaTecnicaAula.html?aula=28657), [Vamos Brincar](https://vamosbrincar.org.br/brincadeira/pique-bandeira/), [Educação Física na Escola](https://escola.educacaofisicaa.com.br/2015/04/duas-atividades-de-pique-bandeira-para.html).
- Nos jogos: [Battlefield, Capture the Flag](https://battlefield.fandom.com/wiki/Capture_the_Flag), [Block N Load 2, Control the Flag](https://blocknload2.wiki.gg/wiki/Control_The_Flag).
- Passos e parada na Lua: [Apollo 11, passos](https://www.nasa.gov/wp-content/uploads/static/history/alsj/a11/a11.gaits.html), [Apollo 11, mobilidade](https://www.nasa.gov/wp-content/uploads/static/history/alsj/a11/a11.mobility.html), [Apollo 16, tempo e movimento](https://www.nasa.gov/wp-content/uploads/static/history/alsj/a16/A16TimeMotionStudy.pdf).
- Cair e levantar: [Working on the Moon](https://www.nasa.gov/wp-content/uploads/static/history/alsj/WOTM/WOTM-GrabKneelFallRise.html), [o tombo de Charlie Duke](https://www.nasa.gov/history/alsj/UL16panic.html).
- Mortal: [Yeadon, biomecânica do movimento no ar](https://www.lboro.ac.uk/microsites/ssehs/biomechanics/papers/aerial00.pdf).
- Empurrão: [Hof, Gazendam e Sinke, a condição de estabilidade dinâmica](https://braceworks.ca/wp-content/uploads/2016/05/hof-condition-for-dynamic-stability.pdf).
- Jipe: [NASA, o jipe das Apollo](https://nssdc.gsfc.nasa.gov/planetary/lunar/apollo_lrv.html) e o [manual de sistemas do da Apollo 17](https://www.nasa.gov/wp-content/uploads/static/history/alsj/LRVSysHndbkA17.pdf).

## Arquivos
| Pasta | O que mora nela |
|---|---|
| `config.js` | todo número de ajuste, lido ao vivo, a lista de nações e a dos níveis |
| `js/core/` | matemática, esqueleto, malhas, atlas e a camada fina de WebGL2 |
| `js/world/` | relevo, sombra, pedras, estrelas, mapa da Terra e a conta do eclipse |
| `js/render/` | uma camada de desenho por arquivo; `renderer.js` conduz o quadro |
| `js/actors/` | nave, astronauta, robô, bandeira e jipe: física e modelo. O mortal é `flip.js`, a queda `tumble.js`, o empurrão `push.js`, o arremesso `toss.js`, o jipe `rover.js` e quem está no banco `ride.js`. `rigid.js` é o sólido rígido da queda e do jipe. As poses estão em `astronaut-model.js` e `astronaut-stunts.js` |
| `js/game/` | modos (voo, escada, caminhada e volante, final), regras, adversários, câmera, painel, som, textos |
| `dev/`, `tools/`, `tests/` | vitrine de modelos, fotos sem janela, testes |

Cada quadro é `modo.update(dt)`, `regras.update(dt)`, `mundo.update(dt)` e `renderer.draw(cena)`. O que muda entre as partidas mora em `rules`: `solo.js` ou `contest.js`, com os mesmos métodos. No pique-bandeira, `match.js` tem só as regras (testável sem mundo) e `arena.js` junta regras e corpos. `guard.js` é o Caramelo de guarda e `garage.js` as regras do jipe. `rival.js` decide, `steer.js` desvia, `chauffeur.js` diz quando vale ir de jipe e `drive.js` pisa nos pedais. Quem joga e os adversários usam o mesmo `chore.js` para tudo o que as mãos fazem e o mesmo manche para dirigir.

## O que ajustar
| Para mudar | Mexa em |
|---|---|
| Peso de tudo | `gravity` |
| Corrida | `lope_speed`, `lope_hop`, `traction` (em quantas passadas arranca), `brake_hop` |
| Pulo | `jump_min`, `jump_max`, `jump_charge` |
| Mortal | `flip_spin`, `flip_tuck`, `flip_clean`, `flip_stumble` |
| Cair e levantar | `trip_speed`, `hard_fall`, `fall_drag`, `rise_time` |
| Partida | `arena_side`, `base_ring`, `lock_time`, `steal_time`, `carry_pace`, `shield_time` |
| Tranco | `touch_reach`, `touch_height`, `tackle_push` |
| Dificuldade | `CONFIG.levels` (a tabela lá de cima), `rival_grace`, `rival_spree` |
| Empurrão | `push_impulse`, `push_reach`, `push_rest`, `brace_seen`, `brace_blind` |
| Arremesso | `throw_speed`, `throw_charge`, `throw_least`, `catch_reach`, `free_time` |
| Caramelo de guarda | `guard_range`, `guard_charge`, `robot_daze` |
| Eclipse | `eclipse_wait`, `eclipse_total`, `eclipse_glow`, `dark_sight` |
| Jipe | `jeep_top`, `jeep_accel`, `jeep_grip`, `jeep_tail` (quanto a traseira solta), `jeep_spring`, `jeep_board` |
| Atropelar | `jeep_hit` (a partir de que velocidade), `jeep_wedge` (para o lado), `jeep_lift` (para cima), `jeep_buck` |
| Pouso | `crash_speed`, `crash_slide`, `lander_fuel`, `match_height`, `match_distance` |
| Caramelo | `robot_walk`, `robot_run`, `robot_hop`, `robot_follow` |
| Terra, relevo e luz | `earth_radius`, `mountain_height`, `crater_density`, `sun_elevation` |

## Testes
```powershell
node --test "tests/*.test.*"
node tools/evidence.mjs
```
O primeiro roda a física no Node, faz os adversários jogarem partidas inteiras entre si e joga o jogo de verdade em um Chrome sem janela. Com a variável `TERRAIN_CACHE` apontando para uma pasta, cada processo aproveita o relevo que outro já calculou. O segundo refaz as fotos de `evidence/`; `node tools/evidence.mjs 1600x900 24,26` refaz só as duas.

**Só uma pessoa confirma:** a sensação da corrida, do mortal, do empurrão, do arremesso e do jipe, se os níveis estão na medida, o som, o mouse preso na janela, o controle de videogame e a foto salva pelo modo foto.
