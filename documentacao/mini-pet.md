# Expressinho — primeira versão

Companheiro em pixel art inspirado nas cinco referências fornecidas pelo usuário. Fica no mapa autenticado (`src/pages/Index.tsx`) e passeia livremente em duas dimensões pela área disponível. O foco desta versão é desktop.

- Caminha horizontalmente com aceleração e frenagem suaves, em passeios de até 360 pixels separados por pausas de 30 a 55 segundos. Salta ou escala as barras e os cards visíveis, inclusive quando o hub está expandido, sem usar áreas ocultas como plataformas.
- Para quando o mouse se aproxima ou recebe foco pelo teclado.
- Dorme somente depois de dois minutos sem mouse, teclado ou rolagem na aplicação. Acorda ao receber uma nova interação; se estiver no ar, termina a aterrissagem antes de dormir. Pausas dos passeios não acionam sono nem ocultação automática.
- As falas automáticas usam os indicadores disponíveis, com intervalo mínimo de dois minutos e sem repetir a mesma observação durante a sessão. Sem contexto de indicadores, não emite cumprimentos automáticos.
- Segurar e arrastar reposiciona o personagem. Ao soltar, ele cai até a primeira plataforma visível abaixo ou até a linha normal de caminhada. O gesto não abre a conversa; um clique simples continua abrindo. Com movimento reduzido, a aterrissagem é imediata.
- Clicar no personagem abre uma saudação, os insights disponíveis e os controles de pausa/visibilidade.
- **Pausar passeio** e **Minimizar Expressinho** são lembrados neste navegador. O retrato do personagem traz o Expressinho de volta.
- Clique fora ou Escape fecha o balão. O mapa continua recebendo cliques fora do personagem e do balão.
- Respeita movimento reduzido, pausa em abas ocultas e remove timers/eventos ao sair do mapa. Sem som ou chamadas de IA. Os insights usam os dados autorizados de Meu desempenho.
- Se o sistema pedir movimento reduzido, o balão explica por que o Expressinho está parado. **Ativar movimento do Expressinho** habilita o passeio somente do Expressinho e lembra a escolha; **Usar movimento do sistema** volta a respeitar a preferência. Não altera configurações do Windows ou do navegador.

## Insights de Meu desempenho

Ao abrir **Meu desempenho**, o Expressinho usa o indicador, o mês e a visão selecionados no painel. Uma seção no painel e a conversa do personagem mostram o percentual da meta, o saldo restante e, quando existe uma base válida, o ritmo mensal necessário por dia útil. **Próximo insight** alterna as observações. Indicadores de posição não recebem projeções de ritmo; ausência de meta ou histórico aparece como indisponibilidade, sem conclusões inventadas.

Durante o passeio nessa seção, os balões priorizam esses insights e permanecem até oito segundos. As falas automáticas continuam separadas por pelo menos dois minutos. Alterar o indicador, mês ou visão limpa a fala anterior; fechar a seção ou falhar a consulta remove os insights. São cálculos locais sobre os mesmos dados autorizados do painel, sem novas APIs ou envio a serviços de IA. A integração usa o escopo pessoal do supervisor, sem atribuir resultados da equipe ao usuário.

Validação: `rtk npm run test:expressinho-insights`, testes desktop de integração e teste autônomo com relógio virtual (incluindo o limite de falas).

## Arquivos

- `src/components/mini-pet/MiniPet.tsx`: comportamento e interações.
- `src/components/mini-pet/miniPet.css`: sprites, passos, pulo e balão.
- `src/lib/miniPet.ts`: destinos em duas dimensões, posição livre e detecção contínua de colisão ao longo dos caminhos.
- `public/mini-pet/mini-igor-sprites.png`: atlas original RGBA transparente, 1536 × 1024, quatro colunas e duas linhas. As poses de parado, dois acenos e descanso estão na linha inferior.
- `public/mini-pet/expressinho-walk-v2.png`: atlas dedicado à caminhada, RGBA transparente, 1254 × 1254, quatro colunas e três linhas com 12 quadros. As poses de parado/aceno/descanso continuam no atlas original.

## Caminhada v2

A passada tem 12 quadros com contato do calcanhar, apoio, flexão do joelho, pé levantado e troca das pernas. O ciclo avança pela distância realmente percorrida: um ciclo de dois passos corresponde a 48 pixels, em vez de um temporizador independente. Ao pausar, os quadros também param; a velocidade do passeio determina a cadência. Caminhada para a esquerda usa espelhamento.

O quadro de caminhada é renderizado em 66 × 88 px dentro da área de interação de 72 × 96 px para combinar com o tamanho das outras poses. Pequenos deslocamentos por linha compensam a posição da sola no atlas e alinham o contato com o chão. Se a arte for regenerada, conferir novamente esses deslocamentos em `WALK_ROW_OFFSETS`.

`rtk npm run test:expressinho-walk -- CAMINHO_DO_PLAYWRIGHT/index.mjs` verifica que os 12 quadros aparecem no passeio, as pernas/sapatos mudam entre quadros, a fase acompanha a distância e as pausas/movimento reduzido funcionam. A sequência renderizada e uma gravação desktop ficam em `.mini-pet-walk.local`.

Arte criada pela ferramenta integrada **image_gen**, tendo o atlas original como referência. O resultado foi salvo como um novo arquivo no projeto. Prompt da nova caminhada:

> Use case: identity-preserve.
> Asset type: production 2D game sprite animation atlas, transparent PNG.
> Reference image: existing Expressinho sprite sheet. Preserve EXACT character identity and polished pixel-art rendering: thick dark swept-up hair, trimmed beard, friendly mature face, navy blue rolled-sleeve shirt, brown belt, beige trousers, dark brown shoes. Use the side-facing top row for the character design.
> Primary request: replace the weak four-pose walk with a genuinely animated, highly readable TWELVE-FRAME WALK CYCLE facing RIGHT. No idle or other animations in this new image.
> Composition: ONE SQUARE transparent image, ideally 1536x1536. EXACT regular grid FOUR columns by THREE rows = 12 cells, each cell 384x512. Reading order left-to-right, top-to-bottom is frame 1 through 12. No gaps between cells, no grid, no labels, no text, no ground, no shadows, no background. Every character entirely inside its own cell.
> Registration: same character size and scale as reference, body about 84% of cell height. Pelvis horizontally at 50% of every cell. Ground-contact baseline at 94% of every cell. Identical head design and head orientation in all cells; only subtle natural 1–2% vertical pelvis/head bob. Never translate the character to a different side of the cell.
> Animation: authentic relaxed GAME WALK, clearly alternate near and far legs. Far leg and far arm are slightly darker for visual separation. Obvious negative space between thighs/shoes during contact; planted foot sole flat on ground, heel-first landing; lifted shoe noticeably off ground with bent knee during passing. Arms swing in opposition to legs. No straight stiff sliding feet. No giant marching motion. Frame 12 seamlessly connects to frame 1.
> 12 distinct consecutive phases:
> 1 near leg forward heel contact, far leg stretched back toe contact, far arm forward, near arm back.
> 2 weight descends onto near foot, rear far heel lifts, knees flex.
> 3 near foot flat under front hip, far knee begins swinging forward with shoe raised.
> 4 near leg supporting under pelvis; far bent knee passes in front, shoe lifted clearly.
> 5 torso rises slightly; far leg extends forward in air; near supporting heel begins to lift.
> 6 far heel almost landing in front, near leg extends behind at toe.
> 7 opposite contact: FAR leg forward heel contact, NEAR leg back toe contact, near arm forward, far arm back.
> 8 weight descends onto far foot, rear near heel lifts, knees flex.
> 9 far foot flat, near knee begins swinging forward with shoe raised.
> 10 far leg supporting under pelvis; near bent knee passes in front, shoe lifted clearly.
> 11 torso rises slightly; near leg extends forward in air; far heel starts to lift.
> 12 near heel almost landing in front, far leg behind at toe, ready for frame 1.
> Constraints: visibly different leg/shoe silhouettes in all phases, same two arms and two legs only, no malformed limbs, same identity throughout, true alpha transparency. A professional animator's sprite sheet ready for a game, not twelve repeated illustrations.

Prompt de acabamento das bordas:

> Use case: precise-object-edit. Input image is the edit target: the 12-frame Expressinho walking atlas. Preserve the SAME 4-column by 3-row square layout, exact registration of every sprite in its cell, all 12 ordered walking poses, character identity, scale, clothes and pixel art. Change ONLY the edges: completely remove every red, yellow-green or other bright chroma-key halo/fringe/noise around silhouettes and in the negative space between legs and arms. Replace all those unwanted colored fringe pixels with true alpha transparency. Finish edges with the existing clean dark brown/navy pixel outlines belonging to the character, with no bright colored outline, no residual background spill. Keep all character body pixels and all genuine clothing colors. Background MUST be entirely alpha transparent, not black, checkerboard, red or white. Full atlas must remain a usable seamless 12-frame walk, FOUR equal columns by THREE equal rows, no labels or grid. Clean export-ready sprite sheet.

## Validação

```sh
rtk npm run test:mini-pet
rtk npm run test:mini-pet-ui -- CAMINHO_DO_PLAYWRIGHT/index.mjs
rtk npm run test:mini-pet-app -- CAMINHO_DO_PLAYWRIGHT/index.mjs
rtk npm run build
```

O argumento Playwright é opcional quando o pacote já está disponível no projeto. Os testes de navegador usam Vite local e dados simulados, sem depender do backend. As capturas ficam em `.mini-pet-ui.local` e `.mini-pet-app.local`, ignoradas pelo Git.

## Origem da arte

Gerada pela ferramenta integrada **image_gen**, usando as referências 1–4 para o personagem/estilo e a foto 5 para a aparência. As fotos pessoais não foram copiadas para o site. Prompt utilizado:

> Use case: stylized-concept. Asset type: production sprite atlas for a small friendly website companion. Use images 1–4 as character/style references, image 5 only as reference for the user's likeness (dark voluminous swept-up hair, neatly trimmed beard, warm smile). Create ONE transparent PNG sprite sheet, landscape aspect ratio 3:2, ideally 1536x1024. EXACT regular grid: 4 columns by 2 rows, 8 equal-sized cells. NO labels, NO grid lines, NO background or checkerboard, true alpha transparency. In every cell the SAME cute polished pixel-art chibi adult man, navy blue long-sleeve button shirt with rolled cuffs, beige chinos, brown belt and brown shoes. Match supplied character design closely, mature friendly face, large head, attractive crisp pixel art. Keep same scale and identical head/torso proportions for ALL frames, full body entirely within its cell. Character centered horizontally in EACH cell, body fills about 58% cell width and 84% cell height, feet baseline at 92% of cell height. Small transparent padding around every character. TOP ROW: 4 consecutive genuinely distinct frames of a smooth right-facing side-view walking cycle, arms swinging in opposition to alternating legs: right foot forward contact; legs crossing passing; left foot forward contact; opposite passing pose. Preserve head height and body width across these four frames. BOTTOM ROW left to right: (1) front-facing relaxed idle smiling arms resting down; (2) front-facing friendly hello waving one raised hand; (3) front-facing same hello pose with raised hand tilted slightly outward for a two-frame wave; (4) front-facing relaxed idle with eyes softly closed for resting. Each sprite isolated, no shadows baked behind it, no props, no confetti, no text, no speech bubbles, no floor. The result must be immediately usable with CSS background-position using exactly four equal columns and two equal rows.
