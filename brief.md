<!-- PROTOTYPE - NOT FOR PRODUCTION -->
<!-- Question: pousar primeiro, fincar a base e roubar bandeira aos saltos, com a física da Lua, dá vontade de jogar outra? -->
<!-- Date: 2026-12-22 -->
# Game Brief: Alunissar

## Nas suas palavras
**Primeiro pedido.** "build me a moon landing and walking game, you dont need to use the "/prototype" / no game engine just raw code and math runs fully in the browser / quero ser um astronauta que pouso a nave, saio da nave, ando pela lua, controlo o robo pra andar também pela lua e finco bandeiras e vejo o espaço e a terra de fundo"

**Depois de testar.** "jaci é um nome muito ruim, quero algum outro nome brasileiro / quero fazer tipo um pique bandeira, com outras 4 nações chegando, eua, china e russia, o objetivo é pousar e colocar a bandeira primeiro, depois que colocar a bandeira em algum lugar, tem que roubar a bandeira do outro, colocando a sua / melhore também a mecanica de pulo e de corrida que tenha a física da lua e se cair, conseguir se levantar, mas faça a mecanica de poder cair e também conseguir virar um mortal pra trás ou pra frente pulando"

**Suas respostas.**
- Nave: 14-Bis. Robô: quadrúpede, o Caramelo.
- Nações: Brasil, EUA, China, Rússia, Índia e Japão. No menu você escolhe de 1 a 6; com 1 é o passeio sozinho de antes, com cinco locais para bandeirar.
- "cada vez que captura uma bandeira, tem que levar pra sua base que foi a primeira capturada, ganha ponto se levar pra base e finca essa bandeira na base (…) ganha quem juntar a quantidade da metade de times na partida +1"
- "se estiver fora do circulo da base e for "pego" é roubado a bandeira de você"
- Ser pego derruba.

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
| Trocar de corpo | `E` entra e sai da nave, `R` controla o Caramelo ou volta |
| Sempre | mouse olha, roda aproxima, `V` câmera, `L` farol, `P` modo foto, `C` acena ou late, `M` som, `H` painel, `Esc` pausa |

Controle de videogame no padrão do navegador também funciona. Em Opções dá para carregar uma imagem sua como bandeira.

## Pique-bandeira (2 a 6 nações)
1. Todo mundo desce ao mesmo tempo. Onde você finca a primeira bandeira nasce a sua base, um círculo de 8 m de raio.
2. Roubar é arrancar uma bandeira da base de outro (1,5 s com as mãos no mastro), correr com ela nas costas e fincar no seu círculo. Cada uma de pé em casa vale um ponto, e a sua própria conta.
3. Ganha quem tiver **metade das nações + 1** bandeiras de pé em casa: 2 em partida de duas ou três nações, 3 de quatro ou cinco, 4 de seis.
4. Fora do seu círculo, quem leva bandeira pode ser pego por qualquer um: cai, e a bandeira fica com quem pegou. Dentro do seu círculo ninguém derruba você.
5. Sem bandeira nas costas, só o dono do círculo em que você entrou pode pegar você *(regra clássica do pique-bandeira)*.

*Decidi eu:* quem leva corre 14% menos; ao levantar há 2,6 s sem pegar nem ser pego; dá para pular por cima de quem vem; o Caramelo derruba quem leva bandeira, mas não carrega; quem quebra a nave desce de novo e a partida não espera; ninguém ataca antes de todos terem base, ou por 60 s depois da primeira; um dos adversários, sorteado, joga melhor que os outros; adversário que derruba alguém quase sempre corre para a base vazia de quem caiu, em vez de montar guarda.

**Sozinho (1 nação).** Cinco locais: Rochedo Curupira, Cratera Iara, Colina Saci, Sonda Perdida e Sombra de Boitatá *(nomes: decidi eu)*. Em Boitatá o Sol nunca entra, o traje trava em 18 s e só o Caramelo chega. O passeio fica gravado no navegador.

**Pouso.** Acima de 3,4 m/s para baixo, ou 2,4 m/s de lado, a nave quebra.

## Como funciona
**Correr e pular.** A 1,62 m/s² o passo vira salto acima de uns 0,9 m/s (número de Froude 0,5), e correr é uma fila de voos balísticos. O pé só empurra de lado na medida em que empurra para baixo: por toque, a velocidade muda no máximo atrito × (queda + impulso). Por isso arrancar leva duas ou três passadas e parar leva uns 6 m. O corpo se inclina pela aceleração que pede, e tem inércia para se virar.

**Mortal.** No ar o momento angular não muda. O que muda é a inércia: encolhido ela cai 3,6 vezes, e o mesmo giro roda 3,6 vezes mais rápido. Chegou até 28° fora do prumo, fica em pé; até 54°, tropeça; mais que isso, ou ainda encolhido, cai.

**Cair e levantar.** Caindo, o corpo é um sólido solto a 240 Hz, com impulso e atrito em pontos do traje. Para levantar ele rola de bruços, põe os joelhos embaixo e empurra o chão, como nas Apollo.

**Bandeira.** Tecido por Verlet a 480 Hz. Sem ar não há arrasto, então ele balança por muito tempo. Rédeas de cada ponto até o mastro e a vareta (*long range attachments*) seguram o esticão abaixo de 10% mesmo com alguém correndo com ela nas costas.

**Adversários.** Mandam na mesma nave e no mesmo corpo que você, com os mesmos comandos, e correm de 84% a 97% da sua velocidade. A cada meio segundo dão nota a tudo o que podem fazer (roubar, pegar do chão, caçar um ladrão, expulsar um invasor, ficar em casa) pelo valor esperado dividido pelo tempo que leva, e ficam com a melhor. Depois de derrubar alguém, passam uns segundos sem se interessar por quem caiu (`rival_spree`): sem isso, dono e invasor emperravam no mesmo mastro, com até 24 tombos seguidos. Desviam de pedra e de gente olhando 9 m à frente em 23 rumos.

**Nave.** Corpo rígido a 240 Hz. O motor só empurra para cima da própria nave e a massa cai com o combustível (Tsiolkovsky). As pernas são molas com amortecedor. A assistência fecha a malha por cima da mesma física.

**Lua.** Duas camadas de altura somadas: 2048² amostras de 4 m e 1024² de 0,25 m. As crateras seguem N(>D) ∝ D⁻², a distribuição medida na Lua. A física lê a mesma interpolação do vertex shader, então ninguém afunda nem flutua. O Sol fica no eixo +X, e uma varredura por linha guarda a sombra do relevo, usada no desenho e na regra do frio.

**Poeira, céu e som.** Cada grão segue `p0 + v t − g t²/2`, sem nuvem. Estrelas brilhantes nas posições reais; a Terra está 4,8 vezes maior que a de verdade. Todo som é sintetizado, e o que vem de fora do traje chega abafado, como pelos ossos.

## De onde vieram as regras e a física
- Pique-bandeira: [Portal do Professor, MEC](http://portaldoprofessor.mec.gov.br/fichaTecnicaAula.html?aula=28657), [Vamos Brincar](https://vamosbrincar.org.br/brincadeira/pique-bandeira/), [Educação Física na Escola](https://escola.educacaofisicaa.com.br/2015/04/duas-atividades-de-pique-bandeira-para.html).
- Nos jogos: [Battlefield, Capture the Flag](https://battlefield.fandom.com/wiki/Capture_the_Flag), [Block N Load 2, Control the Flag](https://blocknload2.wiki.gg/wiki/Control_The_Flag).
- Passos e parada na Lua: [Apollo 11, passos](https://www.nasa.gov/wp-content/uploads/static/history/alsj/a11/a11.gaits.html), [Apollo 11, mobilidade](https://www.nasa.gov/wp-content/uploads/static/history/alsj/a11/a11.mobility.html), [Apollo 16, tempo e movimento](https://www.nasa.gov/wp-content/uploads/static/history/alsj/a16/A16TimeMotionStudy.pdf).
- Cair e levantar: [Working on the Moon](https://www.nasa.gov/wp-content/uploads/static/history/alsj/WOTM/WOTM-GrabKneelFallRise.html), [o tombo de Charlie Duke](https://www.nasa.gov/history/alsj/UL16panic.html).
- Mortal: [Yeadon, biomecânica do movimento no ar](https://www.lboro.ac.uk/microsites/ssehs/biomechanics/papers/aerial00.pdf).

## Arquivos
| Pasta | O que mora nela |
|---|---|
| `config.js` | todo número de ajuste, lido ao vivo, e a lista de nações |
| `js/core/` | matemática, esqueleto, malhas, atlas e a camada fina de WebGL2 |
| `js/world/` | relevo, sombra, pedras, estrelas, mapa da Terra |
| `js/render/` | uma camada de desenho por arquivo; `renderer.js` conduz o quadro |
| `js/actors/` | nave, astronauta, robô e bandeira: física e modelo. O mortal é `flip.js`, a queda `tumble.js`, e as poses dos dois e de levantar estão em `astronaut-stunts.js` |
| `js/game/` | modos (voo, escada, caminhada, final), câmera, painel, som, textos |
| `dev/`, `tools/`, `tests/` | vitrine de modelos, fotos sem janela, testes |

Cada quadro é `modo.update(dt)`, `regras.update(dt)`, `mundo.update(dt)` e `renderer.draw(cena)`. O que muda entre as partidas mora em `rules`: `solo.js` ou `contest.js`, com os mesmos métodos. No pique-bandeira, `match.js` tem só as regras (testável sem mundo), `arena.js` junta regras e corpos, `rival.js` decide e `steer.js` desvia. Quem joga e os adversários usam o mesmo `chore.js` para tudo o que as mãos fazem.

## O que ajustar
| Para mudar | Mexa em |
|---|---|
| Peso de tudo | `gravity` |
| Corrida | `lope_speed`, `lope_hop`, `traction` (em quantas passadas arranca), `brake_hop` |
| Pulo | `jump_min`, `jump_max`, `jump_charge` |
| Mortal | `flip_spin`, `flip_tuck`, `flip_clean`, `flip_stumble` |
| Cair e levantar | `trip_speed`, `hard_fall`, `fall_drag`, `rise_time` |
| Partida | `arena_side`, `base_ring`, `steal_time`, `carry_pace`, `shield_time` |
| Tranco | `touch_reach`, `touch_height`, `tackle_push` |
| Dificuldade | `rival_pace`, `rival_react`, `rival_grace`, `rival_spree` |
| Pouso | `crash_speed`, `crash_slide`, `lander_fuel`, `match_height`, `match_distance` |
| Caramelo | `robot_walk`, `robot_run`, `robot_hop`, `robot_follow` |
| Terra, relevo e luz | `earth_radius`, `mountain_height`, `crater_density`, `sun_elevation` |

## Testes
```powershell
node --test "tests/*.test.*"
node tools/evidence.mjs
```
O primeiro roda a física no Node, faz os adversários jogarem partidas inteiras entre si e joga o jogo de verdade em um Chrome sem janela. O segundo refaz as fotos de `evidence/`.

**Só uma pessoa confirma:** a sensação da corrida, do mortal e do tranco, se os adversários estão na medida, o som, o mouse preso na janela, o controle de videogame e a foto salva pelo modo foto.
