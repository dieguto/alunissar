<!-- PROTOTYPE - NOT FOR PRODUCTION -->
<!-- Question: pousar, descer a escada e andar na Lua dá a sensação de estar lá, a ponto de querer ir até a próxima bandeira? -->
<!-- Date: 2026-12-22 -->
# Game Brief: Alunissar

## Nas suas palavras
"build me a moon landing and walking game, you dont need to use the "/prototype" / no game engine just raw code and math runs fully in the browser / quero ser um astronauta que pouso a nave, saio da nave, ando pela lua, controlo o robo pra andar também pela lua e finco bandeiras e vejo o espaço e a terra de fundo"

- Robô: quadrúpede, com pernas por cinemática inversa, que pisa no relevo e leva bandeiras nas costas.
- Objetivo: pontos para bandeirar, marcados na bússola; em um deles só o robô entra.

O que está marcado *(decidi eu)* não foi perguntado a você.

**Em uma frase:** pouse a Jaci, desça a escada e deixe cinco bandeiras na Lua, com a Terra parada no céu.

**Rodar:** abra `index.html`. Não tem servidor, biblioteca, imagem nem arquivo de som, e nada é pedido à rede. Precisa de WebGL2. `?seed=7` sorteia outro terreno.

**Pergunta:** pousar, descer a escada e andar dá a sensação de estar lá, a ponto de querer ir até a próxima bandeira?

## Controles
| | Teclado e mouse |
|---|---|
| Nave | `Espaço` sobe, `Shift` desce, `WASD` empurra, `Q` `E` gira, `T` piloto automático, `G` liga e desliga a assistência |
| A pé | `WASD` anda, `Shift` corre aos saltos, `Espaço` pula (segure para ir mais alto), `F` finca, `B` troca a bandeira |
| Trocar de corpo | `E` entra e sai da nave, `R` controla o Caramelo ou volta |
| Sempre | mouse olha, roda aproxima, `V` câmera, `L` farol, `P` modo foto, `C` acena ou late, `M` som, `H` painel, `Esc` pausa |

Controle de videogame no padrão do navegador também funciona. Em Opções dá para carregar uma imagem sua como bandeira.

## Objetivo e derrota
- Cinco locais: Rochedo Curupira, Cratera Jaci, Colina Saci, Sonda Perdida e Sombra de Boitatá *(nomes: decidi eu)*. Em Boitatá o Sol nunca entra, o traje trava em 18 s e só o Caramelo chega.
- Pouso acima de 3,4 m/s para baixo, ou 2,4 m/s de lado, quebra a nave. Tentar de novo volta ao último pouso. Antes do primeiro, volta ao alto da descida, e aí o piloto automático pode assumir.
- Terminada a missão, o passeio continua. Dá para decolar e pousar em outro lugar. A partida fica gravada no navegador.

## Como funciona
**Lua.** Duas camadas de altura somadas: 2048² amostras de 4 m (serras e crateras até 650 m, B-spline cúbica) e 1024² de 0,25 m (crateras de 0,9 a 9 m). As crateras seguem N(>D) ∝ D⁻², a distribuição medida na Lua. A física lê os mesmos números e a mesma interpolação do vertex shader, então ninguém afunda nem flutua. As duas camadas se repetem: 8 km em linha reta dão a volta.

**Sombra.** O Sol fica parado no eixo +X. Uma varredura por linha guarda a altura da sombra do relevo, e ela serve ao desenho, à temperatura do traje e às regras. Nave e gente usam dois mapas de sombra de 2048².

**Nave.** Corpo rígido a 240 Hz. O motor só empurra para cima da própria nave e a massa cai com o combustível (Tsiolkovsky). Os jatos só giram. As pernas são molas com amortecedor. A assistência fecha a malha por cima da mesma física: soltar tudo freia e segura a altura.

**Andar.** A 1,62 m/s² o passo vira salto acima de uns 0,9 m/s (número de Froude 0,5). Correr é uma fila de voos balísticos, e só há aceleração com o pé no chão. Nenhuma animação é gravada: cada pé tem apoio fixo no mundo e a cinemática inversa resolve o resto, igual para as quatro patas do Caramelo.

**Bandeira.** Tecido por Verlet a 480 Hz, com distâncias fixas entre pontos. Sem ar não há arrasto, então ele balança por muito tempo. O jato da nave derruba as que estiverem perto.

**Poeira.** Cada grão segue `p0 + v t − g t²/2`, calculado inteiro na placa. Não existe nuvem. As pegadas ficam até o jogo guardar 24 mil marcas; aí somem as mais antigas.

**Céu.** Estrelas brilhantes nas posições reais e a Terra com os continentes de verdade, desenhados por código. O tamanho dela está exagerado (4,6° de raio, o real é 0,95°).

**Som.** Tudo sintetizado. Na Lua não há ar: o rádio e a respiração chegam limpos, e passos e motor chegam abafados, como pelos ossos.

## Arquivos
| Pasta | O que mora nela |
|---|---|
| `config.js` | todo número de ajuste, lido ao vivo |
| `js/core/` | matemática, esqueleto, malhas, atlas e a camada fina de WebGL2 |
| `js/world/` | relevo, sombra, pedras, estrelas, mapa da Terra |
| `js/render/` | uma camada de desenho por arquivo; `renderer.js` conduz o quadro |
| `js/actors/` | nave, astronauta, robô, bandeira: física e modelo |
| `js/game/` | missão, modos (voo, escada, caminhada), câmera, painel, som, textos |
| `dev/`, `tools/`, `tests/` | vitrine de modelos, fotos sem janela, testes |

O laço é `modo.update(dt)` seguido de `renderer.draw(cena)`. Cada modo lê as teclas, manda nos corpos e escolhe a câmera. O mundo não sabe de missão nem de teclado.

## O que ajustar
| Para mudar | Mexa em |
|---|---|
| Peso de tudo | `gravity` |
| Pouso mais fácil ou mais duro | `crash_speed`, `crash_slide`, `lander_fuel`, `lander_thrust` |
| Resposta da nave com assistência | `drift_speed`, `max_tilt`, `rcs_accel` |
| Jeito de andar | `walk_speed`, `lope_speed`, `lope_hop`, `stance_time`, `grip` |
| Pulo | `jump_min`, `jump_max`, `jump_charge` |
| Caramelo | `robot_walk`, `robot_run`, `robot_hop`, `robot_follow` |
| Terra no céu | `earth_radius`, `earth_elevation`, `earth_azimuth`, `earth_day` |
| Relevo e luz | `mountain_height`, `crater_density`, `detail_relief`, `sun_elevation` |

## Testes
```powershell
node --test "tests/*.test.*"
node tools/evidence.mjs
```
O primeiro roda a física no Node e joga o jogo de verdade em um Chrome sem janela. O segundo refaz as fotos de `evidence/`; a do cartão final sai de uma missão inteira jogada por script, com o piloto automático no pouso.

**Só uma pessoa confirma:** a sensação do voo e da caminhada, o som, o mouse preso na janela, o controle de videogame e a foto salva pelo modo foto.
