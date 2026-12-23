<!-- PROTOTYPE - NOT FOR PRODUCTION -->
# Alunissar

Pouse o 14-Bis na Lua, finque a sua bandeira e roube as dos outros aos saltos. WebGL 2 e JavaScript puros: sem engine, sem biblioteca e sem arquivo de imagem ou som.

*Land on the Moon, plant your flag and steal the others in a low-gravity capture the flag. Raw WebGL 2 and JavaScript, no engine or library.*

![O Brasil vence com três bandeiras em casa](evidence/17-vitoria.jpg)

<sub>O Brasil vence com três bandeiras em casa</sub>

<table>
<tr><td width="50%"><img src="evidence/16-mortal.jpg" alt="Mortal em gravidade lunar"><br><sub>Mortal em gravidade lunar</sub></td><td width="50%"><img src="evidence/13-correndo-com-ela.jpg" alt="Correndo com a bandeira roubada"><br><sub>Correndo com a bandeira roubada</sub></td></tr>
<tr><td width="50%"><img src="evidence/07-caramelo-segue.jpg" alt="Caramelo, o robô quadrúpede"><br><sub>Caramelo, o robô quadrúpede</sub></td></tr>
</table>

## A ideia

Um pique-bandeira na Lua, de 1 a 6 nações: Brasil, EUA, China, Rússia, Índia e Japão. A primeira bandeira que você finca vira a sua base. Depois é arrancar as dos rivais e voltar para casa sem ser pego. Ganha quem juntar metade das nações mais uma. Com uma nação só, vira um passeio de exploração com cinco locais e o robô Caramelo.

## O que eu estava testando

Se a física da Lua é divertida por si só: pousar, correr aos saltos, dar mortal, cair e levantar com um sexto da gravidade. E se pousar primeiro e roubar bandeira dá vontade de jogar outra partida.

## Como rodar

Abra `index.html` com dois cliques, num Chrome, Edge ou Firefox atual com aceleração de hardware. Não precisa instalar nada, nem de servidor ou internet. Precisa de WebGL 2. `?seed=7` sorteia outro terreno.

## Como jogar

| Quando | Teclas |
|---|---|
| Nave | `Espaço` sobe, `Shift` desce, `WASD` empurra, `Q` `E` gira, `T` piloto automático |
| A pé | `WASD` anda, `Shift` corre aos saltos, `Espaço` pula |
| Mortal | `Espaço` de novo no ar, com `W` para a frente ou `S` para trás |
| Mãos | `F` finca, arranca ou pega a bandeira; clique ou `X` empurra; botão direito ou `Z` mira e arremessa |
| Jipe | `E` sobe e desce, `WASD` dirige, `Espaço` é o freio de mão |
| Caramelo | `G` manda guardar a base, `R` põe você no comando dele |
| Trocar de corpo | `E` entra e sai da nave |
| Sempre | mouse olha, `V` câmera, `P` foto, `M` som, `Esc` pausa |

1. Desça a menos de 3,4 m/s, ou a nave quebra.
2. Finque a bandeira: nasce o seu círculo.
3. Arranque a de um rival (1,5 s com as mãos no mastro) e corra para casa.
4. Fora do seu círculo, quem for pego ou empurrado pode cair e perder a bandeira.
5. Marcou, a base fica trancada por alguns segundos.
6. Há um jipe só, no meio da arena, de quem chegar primeiro. Ele atropela.
7. No meio da partida vem um eclipse: com o farol apagado (`L`), os rivais quase não enxergam você.

Os rivais têm três níveis: fácil, normal e difícil.

## Como funciona

- **Correr na Lua:** a 1,62 m/s², cada passada é um voo balístico, e o pé só empurra de lado na medida em que empurra para baixo.
- **Mortal:** o momento angular é constante no ar; encolher o corpo reduz a inércia e acelera o giro.
- **Empurrão:** os dois corpos levam o mesmo impulso, e cai quem não consegue pôr o pé embaixo do próprio peso a tempo.
- **Arremesso:** sem ar, a parábola inteira se resolve quando a bandeira sai da mão.
- **Jipe:** quatro molas e pneus que seguram no máximo atrito × peso. Com um sexto do peso, a curva é longa e a freada também.
- **Bandeira:** tecido simulado por Verlet a 480 Hz, sem ar para frear.
- **Terreno:** crateras com a distribuição de tamanhos medida na Lua.
- **Rivais:** usam o mesmo corpo e os mesmos comandos de quem joga, e escolhem o plano pelo valor esperado.

Regras completas, fontes da NASA, tabela de ajustes e mapa dos arquivos: [brief.md](brief.md).

## Testes

```powershell
node --test "tests/*.test.*"
```

## Estado

Protótipo jogável. As regras de pique-bandeira e a movimentação nasceram do que faltou na primeira versão jogada.

---

Desenvolvido com [Claude Code](https://claude.com/claude-code).
