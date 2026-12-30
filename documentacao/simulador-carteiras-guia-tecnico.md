# Simulador de carteiras: regras, cálculos e manutenção

Referência técnica e funcional do **Território de Atuação**, revisada em **06/12/2026** a partir do código do projeto. Destina-se a desenvolvedores, analistas de negócio e assistentes de IA. Descreve o comportamento implementado, inclusive limitações; não define metas de negócio ainda não aprovadas.

O código é a fonte executável. Ao modificar uma regra, atualizar este documento, a ajuda da aplicação, os testes e os parâmetros exportados. As validações locais com dados sintéticos não substituem a conferência das fontes e dos resultados no SQL Server do ambiente do usuário.

## 1. Leitura rápida para uma IA que está chegando ao projeto

1. Existem **dois problemas de otimização diferentes**: redistribuir agências entre gerentes comerciais e organizar os gerentes resultantes em carteiras de Gestão **ou** Comercial III.
2. Na primeira etapa, a unidade transferida é a **agência inteira**. Todas as suas lojas participantes acompanham a transferência. Não há transferência independente de uma loja.
3. Na segunda etapa, a unidade transferida é o **gerente comercial com toda a carteira já simulada**. Agências, lojas, produção e sedes da primeira etapa permanecem iguais.
4. O universo de lojas é **Tradicional e Ilha ativas na competência analisada**. Não ampliar para outros tipos de posto sem decisão explícita de negócio.
5. A produção é a **média de dois meses**, usando a mesma fonte por loja do Mapa de Produção. Não somar o histórico de quatro meses do mapa.
6. O simulador usa **distância em linha reta**. Rotas de carro no mapa e no Excel são informações complementares, consultadas no Mapbox.
7. Na interface atual, reduzir a equipe permite atravessar Gestões; lojas e distância não têm um teto implícito de capacidade. Um raio explicitamente informado é obrigatório.
8. A mudança de sede pode receber um **limite opcional em linha reta**, sempre relativo à sede original cadastrada, inclusive durante as sucessivas reduções.
9. O índice de equilíbrio compara cargas de um conjunto. Não é nota de loja, capacidade operacional, eficiência comprovada nem garantia de solução ideal.
10. O resultado é um **estudo temporário e somente de leitura**. Não existe operação de aplicação das novas carteiras no banco nem exclusão real de gerentes.
11. Preservar a sessão ao explorar detalhes e voltar do mapa. Não recriar a simulação por causa de refetch, mudança de referência de objeto ou foco da janela.
12. Não publicar `.env`, capturas de dados reais ou artefatos de `tmp/`. Nunca colocar credenciais neste guia.

## 2. Vocabulário e hierarquia

| Conceito da interface | Nome interno / origem | Significado |
|---|---|---|
| Ger. Gestão | `areaManagerKey`, `areaRegion`, `TB_COORD_GA` | Região de gestão; a pessoa responsável é um campo separado |
| Ger. Comercial III | `coordinatorKey`, `coordinatorRegion`, `TB_COORD_COORDENADOR` | Coordenação comercial; não confundir descrição da região com nome do coordenador |
| Ger. Comercial | `key`, `name`, `CHAVE_SUPERVISAO`, `DESC_SUPERVISAO` | Gerência/supervisão comercial cuja carteira será distribuída |
| Gerente comercial | `person` | Pessoa responsável pela supervisão |
| Agência | `SimulationAgency`, `id`, `COD_AG` | Bloco indivisível de transferência na primeira etapa |
| Loja | `SimulationStore`, `id`, `CHAVE_LOJA` | Unidade com produção, município e eventual coordenada |
| Sede | `manager.seat`, `seatAgencyId`, `seatAgencyName`, `seatUf` | Agência/local de referência do gerente |
| Absorvida | `removedManagerKeys` | Gerência retirada da proposta; pessoa e cadastro originais não são excluídos |
| Nova carteira executiva | `executiveProposal.groups` | Agrupamento dos gerentes mantidos, no nível executivo escolhido |

O nome de uma região não é o nome do funcionário. No Excel, a ordem de identificação é **Ger. Gestão → Ger. Comercial III → Ger. Comercial → Gerente comercial**.

## 3. Jornada e arquitetura

```mermaid
flowchart TD
  F[Filtros de Gestão e Comercial III + autorização] --> B[GET preparação: estrutura, lojas, produção e malha]
  B --> I[SimulationData congelado na sessão]
  I --> P[Parâmetros + participantes]
  P --> W[Worker: redistribuição e eventual redução]
  W --> R[SimulationResult + prévia geográfica]
  R --> D[Resumo, gerência, agência e loja]
  R --> M[Mapa principal: Atual / Proposta / Comparar]
  R --> A[Impacto regional e estados]
  R --> E[Worker: organizar gerentes em K carteiras]
  E --> X[executiveProposal anexada ao mesmo resultado]
  R --> XL[Excel completo]
  X --> XE[Excel das carteiras executivas]
```

### 3.1 Backend e acesso

- `GET /api/map/territorios-atuacao`: território de referência.
- `GET /api/map/territorios-atuacao/simulacao`: preparação dos dados da simulação.
- Rotas em `server/routes/mapRoutes.js`; regras de autorização e filtros no servidor.
- A jornada é disponibilizada a administrador, Ger. Gestão e coordenador, conforme as verificações do projeto. Filtros da interface não substituem autorização SQL.
- Gestão e coordenação admitem seleção múltipla. Valores são normalizados em chaves positivas, deduplicadas e ordenadas. O normalizador aceita o formato legado e listas separadas por vírgula; limita a quantidade de entradas a 200.
- A preparação consulta dados, não grava vínculos de carteira. O cálculo matemático ocorre no navegador, em Worker.

O serviço de território mantém cache de cinco minutos, com chave que inclui competência, identidade/perfil/escopo e filtros. Remove entradas expiradas e limita a 30 entradas. A malha municipal é carregada uma vez; uma falha permite nova tentativa. A preparação da simulação traz seu próprio retrato do território para manter dados e geometria da sessão consistentes.

### 3.2 Frontend e sessão

`CompararAreasPanel.tsx` coordena filtros, seleção, sessão, prévia e retorno. `TerritorySimulationDialog.tsx` guarda o `SimulationData` utilizado no cálculo e o resultado. A consulta da simulação é desabilitada depois que o retrato foi aceito na sessão; não refaz automaticamente por foco ou reconexão.

O Worker principal recebe `{ input, options, base }`; envia mensagens de progresso e, por fim, `{ result, preview }` ou `{ error }`. Cancelar termina o Worker. Callbacks de uma instância antiga não devem substituir a sessão atual.

**Explorar estados** abre detalhes sem destruir a prévia. Fechar por X ou Esc devolve o usuário ao mesmo mapa, com modo e filtros preservados. **Encerrar prévia** é uma ação diferente: restaura o estado anterior do mapa. Alterar os filtros de escopo invalida o estudo daquele escopo.

## 4. Fontes SQL, competência e universo de lojas

### 4.1 Competência

`previousTerritoryPeriod(now)` usa o mês anterior ao mês corrente no fuso `America/Sao_Paulo`. `previousSimulationPeriod(period)` obtém o mês imediatamente anterior a essa competência, inclusive na virada de ano.

Exemplo ilustrativo: em dezembro de 2026, o território analisa novembro de 2026 e a produção média usa outubro e novembro de 2026. Para reproduzir um resultado, registrar a competência efetivamente recebida, não apenas a data em que o usuário abriu a tela.

### 4.2 Fontes e responsabilidades

| Informação | Fonte / mecanismo |
|---|---|
| Hierarquia, agência e supervisão | `MESU..CONS_DISTRIBUICAO_ENTIDADES` |
| Pessoa e sede da supervisão | `TESTE..TB_COORD_SUP` |
| Pessoas dos níveis superiores | `TESTE..TB_COORD_COORDENADOR`, `TESTE..TB_COORD_GA` |
| Cadastro de lojas e tipo de posto | `DATALAKE..DL_BRADESCO_EXPRESSO` |
| Atividade por competência | `DATAWAREHOUSE..TB_INDICADORES_BE`, `QTD_ATIVOS > 0` |
| Coordenada da loja | `TESTE..TB_COORD_BE_IGOR` |
| Nome, UF e coordenada da agência | `TESTE..TB_COORD_AG_IGOR` |
| Produção por loja | `fetchProductionHeatmapStores`, mesma função do Mapa de Produção |
| Malha de municípios | `server/data/municipios-ibge.geojson` |

`fetchTerritorySnapshot` monta uma estrutura autorizada e, a partir dela, o recorte filtrado. O universo de lojas exige `TIPO_POSTO` igual a `Tradicional` ou `Ilha`, vínculo com agência do recorte e `QTD_ATIVOS > 0` na competência. Os indicadores de atividade e o período devem existir; não substituir silenciosamente por outro mês.

Uma agência pode estar vinculada a mais de uma supervisão. A verificação de quantidade de responsáveis consulta a distribuição das agências participantes e não apenas os responsáveis que ficaram visíveis depois do filtro. Assim, filtrar uma das supervisões não torna um vínculo compartilhado artificialmente único.

### 4.3 Preparação dos objetos

`prepareTerritorySimulation`:

1. Monta os gerentes e preserva separadamente chaves, nomes de região e nomes de pessoas.
2. Consolida as posições de sede; uma supervisão com posições distintas fica sem uma sede única para a simulação.
3. Monta as agências por código, seus proprietários originais e o indicador `locked` de vínculo compartilhado.
4. Deduplica lojas por combinação agência/loja no recorte preparado.
5. Anexa produção média e quantidade de meses encontrados.
6. Anexa coordenadas e UF cadastradas sem inventar posição para dados ausentes.
7. Entrega a malha da área autorizada com a origem de cada atribuição. Municípios de lojas ativas em que outra equipe lidera também podem vir para o cálculo de raio, com `coverage: null` e sem direito de pintar a área.

Os raios e os contornos dependem de dados diferentes: uma loja pode compor o total e ter produção sem ter uma geometria municipal utilizável. Uma posição válida não comprova que o município cadastrado esteja correto.

## 5. Produção: mesma fonte do mapa, média de dois meses

O repositório usa os períodos disponíveis do mapa e consulta, em paralelo, os dois meses e três indicadores, com `includeHistory: false`:

| Critério interno | Indicador do Mapa de Produção | Unidade |
|---|---|---|
| `credit` | `vlrCred` | reais |
| `business` | `qtdTrxNegocio` | quantidade de transações de negócio |
| `accounting` | `qtdTrxContabil` | quantidade de transações contábeis |

O mapa utiliza sua base materializada por competência quando disponível e fallback para a origem. A regra de negócios, inclusive o tratamento de consórcio, é centralizada nesse caminho e em `server/domain/productionMetrics.js`. Não duplicar uma definição aproximada no simulador.

Para loja `s`, produto `p` e meses `t-1`, `t`:

```text
produção_média[s,p] = (produção[s,p,t-1] + produção[s,p,t]) / 2
```

- Ausência de registro da loja em um mês contribui com zero; o divisor continua sendo dois.
- `months` registra quantos meses tiveram algum dos indicadores retornado; lojas com menos de dois meses geram observação.
- A disponibilidade global exige presença de dados dos dois meses. Se faltar uma competência inteira, o critério Lojas ativas continua utilizável; os produtos ficam indisponíveis.
- Valores negativos de ajuste são preservados nos volumes. Apenas certas classificações e pesos usam a parte positiva, conforme descrito abaixo.
- `averageSimulationProduction` deduplica valores idênticos por loja/mês/métrica usando conjuntos antes da soma. Não confundir esse mecanismo com uma autorização para somar duplicidades do cadastro.
- O histórico adicional mostrado em outras telas do mapa não entra nessa média.

## 6. Ponto de equilíbrio e classificação de lojas boas

### 6.1 Ativos no ponto de equilíbrio

A regra compartilhada em `shared/storeBreakEven.js` é mensal:

```text
atingiu[s,t] = 1 se contábeis[s,t] >= 200 OU negócios[s,t] >= 5; senão 0
ativo_equilíbrio_médio[s] = (atingiu[s,t-1] + atingiu[s,t]) / 2
```

Uma loja contribui com 0, 0,5 ou 1. Exemplo: atingir em outubro e não em novembro produz 0,5. O total de uma carteira é a soma dessas contribuições, portanto pode ter casas decimais.

**Classificar cada mês antes de tirar a média.** Aplicar `200 OU 5` às transações já médias produz outra regra e está incorreto para esta jornada. Ponto de equilíbrio não usa P75. Payload antigo sem a classificação mensal não deve ser convertido por estimativa a partir da média: `simulationBreakEvenAvailable` exige dados válidos para todas as lojas recebidas.

### 6.2 Lojas boas por produto: P75

Para crédito, negócios ou contábeis selecionados, a busca calcula um corte com as lojas participantes de agências não bloqueadas e **produção positiva** naquele produto:

```text
v = valores positivos ordenados
posição = (quantidade(v) - 1) × 0,75
P75 = interpolação linear entre floor(posição) e ceil(posição)
boa[s,p] = produção_média[s,p] > 0 E produção_média[s,p] >= P75[p]
```

Empates entram; por isso pode haver mais de 25% de lojas classificadas como boas. Se não há produção positiva, o corte interno é `Infinity` e nenhuma loja é boa. O Excel trata cortes não finitos como ausentes. Um produto selecionado gera **duas dimensões** de equilíbrio: volume e quantidade de lojas boas.

## 7. Parâmetros da primeira etapa

| Parâmetro | Valor inicial na interface | Efeito |
|---|---|---|
| `managerKeys` | Gerentes selecionados no mapa e elegíveis | Equipe participante; pelo menos dois para iniciar |
| `metrics` | `stores`, `credit`, `business` | Dimensões que serão equilibradas |
| `priority` | 60 | Peso relativo do equilíbrio, de 0 a 100 |
| `preserve` | 25 | Penalização de mudanças em relação ao vínculo original |
| `radiusKm` | `null`, campo vazio | Raio sede → lojas; preenchido deve ser positivo |
| `relocate` | `false` | Permite sugerir uma agência da carteira como sede |
| `maximumSeatMoveKm` | `null`, campo vazio | Limite sede original → sede proposta, em linha reta; aceita zero |
| `ignoreCoordinateOutliers` | `true` | Exclui suspeitas somente das distâncias |
| `reduceManagers` | `false` | Autoriza absorção de gerências na proposta |
| `maximumManagers` ou `reductionPercent` | Sem preenchimento | Tamanho máximo desejado quando há redução |
| `flexibleConsolidation` | `true` na interface atual | Sem teto implícito de lojas; raio vazio orientativo |
| `allowCrossGestao` | `true` na interface atual | Permite transferências entre Gestões |
| `productiveProximity` | `true` na interface atual | Prioriza proximidade das lojas produtivas |

Ainda existem opções de compatibilidade no domínio: `minimumManagers`, `storeTolerancePercent`, `protectedManagerKeys` e os modos estritos. Não remover nem reinterpretar sem revisar consumidores e testes. A interface atual exige máximo **ou** redução percentual quando a redução está ligada; ela não expõe o antigo conjunto de mínimo/tolerância.

## 8. Distâncias, pesos produtivos e restrições

### 8.1 Haversine e unidade

As posições são sempre `[longitude, latitude]`, em graus. `straightLineKm` aplica Haversine com raio terrestre `6371,0088 km` e limita erros de arredondamento no arco:

```text
h = sin²((lat1-lat2)/2) + cos(lat1) × cos(lat2) × sin²((lon1-lon2)/2)
distância_km = 2 × 6371,0088 × asin(sqrt(clamp(h, 0, 1)))
```

Os argumentos trigonométricos são convertidos para radianos. Isso é distância geográfica direta; não é distância rodoviária nem tempo de atendimento.

### 8.2 Peso de proximidade das lojas produtivas

Considere `N` lojas de agências elegíveis selecionadas. Para cada produto selecionado, exceto `stores`, calcula-se o total da produção positiva. Só participam produtos cujo total positivo é maior que zero. Ponto de equilíbrio pode participar desse peso quando selecionado.

```text
M = produtos selecionados com total positivo > 0
participação[s,p] = max(produção[s,p], 0) / soma_s max(produção[s,p], 0)
peso[s] = 0,05 + 0,95 × N × média_p_em_M(participação[s,p])
```

Sem produtos utilizáveis, ou com `productiveProximity` desligado, o peso é 1. Crédito e transações são normalizados separadamente; não se somam reais diretamente com quantidades. Lojas ativas não dilui o peso dos produtos.

Uma loja de produção baixa ou zero mantém o piso 0,05. Uma loja mais produtiva pesa mais na escolha de sede e na parcela de proximidade. **Esse peso não relaxa um raio obrigatório:** todas as posições consideradas precisam respeitá-lo, inclusive as de baixa produtividade.

### 8.3 Raio de atendimento: sede → lojas

- `radiusKm` preenchido: limite obrigatório para a maior distância considerada de cada agência à sede do responsável.
- Campo vazio e `flexibleConsolidation = true`: raio orientativo; máxima e média podem aumentar.
- Campo vazio no modo legado estrito: usa a maior distância original medida entre os participantes como limite.
- O máximo não é ponderado pela produção.
- Lojas sem posição não entram nas distâncias; na interface flexível podem acompanhar sua agência, preservando totais e produção. No modo estrito, há bloqueios adicionais para lojas sem coordenadas.
- Lojas sinalizadas e efetivamente excluídas por `ignoreCoordinateOutliers` não entram na média, no máximo, na escolha de sede ou no raio obrigatório.

O resultado mantém `radiusAdvisory` para distinguir a referência numérica de um limite obrigatório. Não interpretar `result.radiusKm` sozinho: com raio orientativo, ele guarda a referência original finita utilizada nos relatórios/normalizações.

### 8.4 Limite da troca: sede original → sede proposta

Com `relocate = true`, `maximumSeatMoveKm` restringe **a posição da sede**, independentemente do raio até as lojas:

```text
Haversine(sede_cadastrada_original[gerente], agência_candidata.position) <= maximumSeatMoveKm + 1e-7
```

Em branco/`null`/ausente, não acrescenta restrição e preserva o comportamento anterior. Zero permite somente a localização original, com tolerância numérica. Isso não é uma regra de identidade do código de agência: duas agências coincidentes podem ter códigos diferentes. Um valor negativo ou não finito, com mudança habilitada, é rejeitado.

A origem é sempre `input.managers[].seat`, inclusive se o gerente já recebeu uma sugestão numa rodada anterior. **Não comparar apenas a última sede intermediária com a próxima**, pois permitiria ultrapassar o limite por sucessivos saltos pequenos.

O filtro vale na escolha normal de sede, nos planos de consolidação e na validação final do resultado. Uma candidata continua precisando pertencer à carteira resultante e respeitar o raio sede → lojas, quando houver. Um limite baixo pode tornar inviável o tamanho de equipe solicitado.

O Excel completo registra o parâmetro no Resumo. A distância de carro apresentada na aba Sedes pode ser maior que esse número: são métricas diferentes. A opção não acrescenta consultas ao Mapbox ao cálculo.

### 8.5 Indicadores de distância

Por gerente, média simples = soma das distâncias consideradas / quantidade de lojas medidas. Máxima e mínima são os extremos desse conjunto. Sem posições utilizáveis, o indicador individual é ausente, não um zero medido.

A média geral é ponderada pela quantidade de lojas medidas de cada gerente; não é a média simples das médias dos gerentes. A média produtiva divide a soma `distância × peso produtivo` pela soma dos pesos das lojas medidas. Os indicadores tradicionais continuam disponíveis para mostrar o impacto que uma otimização produtiva pode causar nas lojas mais distantes.

## 9. Busca de redistribuição: cálculo executável

Implementação principal: `src/lib/territorySimulation.ts`, função interna `simulateTerritoriesBase`.

### 9.1 Construção do problema

1. Validar disponibilidade, critérios, pesos, raios, limite de troca e participantes.
2. Ordenar e deduplicar gerentes por chave; ordenar agências elegíveis pelo código em ordem numérica `pt-BR`.
3. Excluir agências `locked` da lista transferível. O resultado analítico da simulação contém esse universo elegível, que pode ser menor que o total geral do território.
4. Registrar dono original, dono corrente, sede original e sede corrente. Em uma redução, o estado corrente pode vir de um plano anterior, mas a referência original permanece a mesma.
5. Montar vetores por agência para as dimensões selecionadas.

Exemplo de dimensões: `[stores, credit, credit:good, business, business:good]`. As dimensões são igualmente consideradas depois das normalizações; selecionar crédito cria duas dimensões, enquanto lojas cria uma. Não apresentar isso como pesos de produto configuráveis iguais a um terço para cada opção da interface.

Para dimensão `d`, carga de gerente `L[g,d]` é a soma dos vetores das agências sob sua responsabilidade. O alvo é o total da dimensão dividido pela quantidade de gerentes mantidos; no modo estrito sem atravessar Gestão, utiliza-se o total e a equipe mantida de cada Gestão.

### 9.2 Avaliação de uma transferência

Se uma agência com vetor `V` sai de `a` e entra em `b`, o algoritmo compara a variação dos desvios quadráticos:

```text
Δequilíbrio = soma_d [
  (L[a,d]-V[d]-alvo[a,d])² + (L[b,d]+V[d]-alvo[b,d])²
  - (L[a,d]-alvo[a,d])² - (L[b,d]-alvo[b,d])²
] / normalizador[d]

normalizador[d] = max(escala[d]² × número_original_de_gerentes × dimensões_ativas, 1e-12)
escala[d] = soma_agências abs(V[agência,d]) / número_original_de_gerentes

Δtotal = (priority/100) × Δequilíbrio
  + (1-priority/100) × Δdistância_ponderada / max(1, soma_ponderada_original)
  + (preserve/100) × 0,5 × Δquantidade_agências_fora_do_dono_original / quantidade_agências
  + 0,15 × ΔB_lojas
```

Dimensões sem carga útil são ignoradas nessa comparação. Cada parcela é normalizada para não deixar reais dominarem contagens só por escala.

Uma transferência só é candidata se o destino está ativo, o raio obrigatório é respeitado e as restrições do modo corrente permitem. A origem não fica sem sua última agência por uma transferência simples. No modo estrito, verifica capacidade e coordenadas; na interface flexível, não há teto implícito de lojas.

Normalmente aceita a melhor variação menor que `-1e-9`. Se a alocação atual viola o raio obrigatório, pode aceitar uma alternativa de custo maior para tentar corrigir a inviabilidade. Preservação é penalização, não um veto a qualquer mudança.

### 9.3 Trocas de agências e mudança de sede

Na primeira passada ou quando as transferências não melhoraram, testa trocas de pares de agências. Isso permite melhorar uma equipe em que participantes tenham apenas uma agência, sem deixá-los vazios.

Depois, se `relocate` está ligado, avalia as posições de agências da carteira resultante de cada gerente. Escolhe uma candidata que diminua a soma ponderada das distâncias até as lojas; se a sede sugerida anterior saiu da carteira ou viola o raio, pode ser necessário escolher outra candidata viável. O novo limite de troca é aplicado antes de calcular todas as distâncias da candidata.

Uma sede original pode continuar como referência mesmo que não haja uma nova sugestão de agência. Toda agência explicitamente sugerida em `seatAgencies` precisa pertencer ao gerente no resultado final. Posição ausente não é substituída por centro de município.

### 9.4 Limites da busca

- Até 18 passadas por execução normal.
- Durante etapas intermediárias de redução flexível, até quatro passadas.
- Trocas de pares limitadas às primeiras 400 agências candidatas, ou 160 em etapas intermediárias.
- Determinístico para os mesmos dados, opções e implementação; não usa sorteio.
- Para quando deixa de melhorar ou atinge o limite de passadas.
- É uma busca local com limites de custo. **Não prova ótimo global nem inviabilidade matemática de todas as combinações possíveis.** Uma mensagem de falha significa que a busca implementada não encontrou uma proposta que atendesse às regras.

A validação final verifica raio, sede sugerida pertencente à carteira e limite original → proposta. As quantidades e produções dos participantes são conservadas; agências não são divididas para fabricar uma solução.

### 9.5 Preferência suave pela quantidade de lojas

Toda simulação adiciona uma preferência automática por carteiras entre 80% e 120% da média global, inclusive sem selecionar `stores`. A pontuação existente de produção, lojas boas, proximidade produtiva e preservação mantém seus pesos. A nova parcela é aditiva, não tem precedência absoluta e não muda o índice de Jain exibido.

```text
N = quantidade de gerentes mantidos na etapa
média = total de lojas elegíveis dos participantes / N
excesso[g] = max(0, 0,8 - lojas[g]/média, lojas[g]/média - 1,2)
B_lojas = soma_g excesso[g]² / N
penalização = 0,15 × B_lojas
```

O total inclui apenas agências elegíveis dos gerentes selecionados; agências compartilhadas e gerentes não participantes ficam fora. Lojas sem coordenadas ou desconsideradas nas distâncias continuam nas quantidades. A referência é global mesmo com várias Gestões, e é recalculada a cada redução. A faixa usa valores não arredondados; a apresentação arredonda apenas para leitura.

Transferências e trocas comparam a variação da pontuação completa. Podem aumentar o desvio da faixa se compensarem em produção ou proximidade. Dentro da faixa, essa parcela é zero; o critério `stores`, quando selecionado, continua equilibrando quantidades pelo cálculo existente. A escolha de sede permanece baseada nas distâncias ponderadas e restrições atuais.

A faixa não é capacidade obrigatória: não cria erro, veto de redução, novas rodadas ou repetição até convergir. Os limites da busca e os bloqueios obrigatórios existentes são preservados. O modo estrito legado continua com sua capacidade separada (§10.2). Um resultado fora da faixa é apresentado com observação, sem alegar inviabilidade matemática.

`SimulationResult.storeBalance` é um diagnóstico opcional por compatibilidade, preenchido em novas simulações: tolerância de 20%, coeficiente 0,15 e retratos antes/depois com média, limites, menor/maior carteira e chaves abaixo/acima da faixa. O retrato proposto exclui gerentes absorvidos. Resumo e Excel compartilham os indicadores; o resumo permite consultar as gerências propostas fora da faixa e o Excel identifica a situação de cada gerência.

## 10. Redução da equipe: lógica e compatibilidade

### 10.1 Interface atual: flexível, entre Gestões

O usuário informa um máximo de gerentes ou uma redução percentual. Percentual é convertido assim:

```text
alvo = max(1, floor(total_participantes × (1 - percentual/100) + 1e-9))
redução_efetiva = 100 × (total_participantes - gerentes_mantidos) / total_participantes
```

Com 46 e 10%, o alvo é 41 e a redução efetiva é aproximadamente 10,87%. Não chamar esse percentual de aumento de produtividade comprovado. `0 <= percentual < 100`; máximo deve ser inteiro válido. Se ambos chegarem ao domínio e divergirem, o cálculo rejeita.

`consolidationPlans` tenta retirar um gerente de cada vez e distribuir suas agências inteiras entre receptores elegíveis. Não absorve gerentes protegidos nem responsáveis envolvidos em vínculos compartilhados. Os receptores podem estar em outra Gestão, conforme `allowCrossGestao`.

Agências de saída são ordenadas da maior quantidade de lojas para a menor. Para cada receptora, considera a sede corrente e, se permitido, agências da carteira ampliada como candidatas. Respeita o raio explícito e o limite de troca a partir da sede original.

A avaliação flexível produtiva combina a carga ponderada das lojas e a distância ponderada até a sede candidata, usando a prioridade configurada. Isso gera planos aproximados de evacuação; a redistribuição completa é otimizada novamente depois de aceitar um plano.

Para uma receptora com a carteira existente mais as agências recebidas até aquele momento:

```text
alvo_lojas_receptora = total_lojas_elegíveis_participantes / quantidade_gerentes_mantidos
L = soma dos pesos produtivos das lojas não excluídas da carteira ampliada
W = soma desses pesos apenas nos pontos que têm coordenada medida
D = soma das distâncias medidas × pesos até a sede candidata
score_receptora = (priority/100) × L / max(1, alvo_lojas_receptora)
  + (1-priority/100) × D / max(1, W × max(1, current.radiusKm))
  + 0,15 × Δexcesso_receptora² / quantidade_gerentes_mantidos
```

Sem `productiveProximity`, a referência da primeira parcela é a quantidade distinta de lojas, sem o peso de prioridade dessa fórmula produtiva. `current.radiusKm` fornece uma escala finita do cenário, mesmo quando o raio é orientativo; não o transformar em limite obrigatório por engano. A carga `L` pode incluir lojas sem posição, enquanto `W` e `D` usam apenas pontos medidos. Os pontos suspeitos excluídos são retirados desses agregados de distância/carga auxiliar. Os volumes comerciais completos continuam conservados e entram na otimização principal seguinte.

Escolhe-se a receptora/candidata de menor score para cada agência de saída. A nova parcela usa a quantidade completa de lojas elegíveis da receptora, inclusive as excluídas das distâncias. O custo do plano soma os componentes originais dos scores e, uma única vez, a penalização final de toda a equipe mantida (§9.5). Evita favorecer uma remoção apenas por seu ponto de partida ou pela quantidade de agências recebidas. Isso é uma aproximação sequencial com a ordem das agências, não uma solução simultânea exata para todos os receptores.

Os planos são ordenados por custo, com desempate pela chave da gerência removida. No modo flexível, tenta os planos produzidos; no estrito, considera até oito. Se um plano é inviável, tenta outro. Erros inesperados devem ser propagados, não disfarçados como inviabilidade.

Se um máximo explícito foi solicitado e a busca só conseguiu equipe maior, retorna erro informando isso. Não publicar uma alternativa maior como se tivesse atingido o alvo. Gerências absorvidas permanecem consultáveis como cedentes no detalhamento; saem das sedes propostas e da contagem de equipe mantida.

### 10.2 Modo estrito ainda existente no domínio

Quando `flexibleConsolidation` não está ativo, existe capacidade calculada por Gestão, ou globalmente se `allowCrossGestao` estiver ativo:

```text
alvo_lojas = lojas_distintas_do_grupo_no_escopo / gerências_restantes_do_grupo
teto_lojas = ceil(alvo_lojas × (1 + tolerância_percentual/100))
```

Gerentes não selecionados mantêm carteiras e entram na referência de capacidade. A média é recalculada após redução. Há restrições adicionais para coordenadas ausentes. Esse comportamento é compatibilidade do domínio, **não** a descrição dos controles hoje visíveis na interface.

## 11. Coordenadas suspeitas

Detecção em `territorySimulationCoordinates.ts`, baseada na carteira **original elegível**, antes da redistribuição. Deduplica lojas com posição por ID e exige pelo menos 20 lojas por gerente.

1. Centro = mediana das longitudes e mediana das latitudes.
2. Calcula distância de cada loja ao centro.
3. Obtém mediana, Q1, Q3, IQR e MAD dessas distâncias.
4. Usa o limiar:

```text
limiar_km = max(100, Q3 + 3×IQR, mediana + 6×1,4826×MAD, 3×mediana)
```

5. A distância precisa ser maior que o limiar. Havendo agências com posição, a loja também precisa estar a mais de 100 km de todas elas.
6. Se os candidatos ultrapassam `floor(total_lojas × 0,10)`, não exclui um subconjunto arbitrário: preserva o conjunto remoto todo.

É sinalização conservadora, não prova de erro. Não usa o município cadastrado para decretar que o ponto está errado. Ao ligar a exclusão, fixa a mesma lista de IDs para antes/depois e sucessivas reduções. As lojas continuam nos totais, na produção e nas posições reais do mapa. A normalização produtiva é construída sobre o universo elegível; a exclusão apenas retira os pontos das medições e agregados de distância.

A revisão permite pesquisar, filtrar gerente/agência, selecionar lojas e restringir os marcadores do mapa. `simulationDistanceAudit` permite confrontar distâncias completas e consideradas. Não corrigir coordenadas ou apagar lojas automaticamente.

## 12. Índice de equilíbrio: fórmula e interpretação

Para uma dimensão com cargas `x1...xn`:

```text
Jain = (soma_i xi)² / (n × soma_i xi²)
índice = 100 × média(Jain das dimensões utilizáveis)
```

Exemplo com lojas: `[100,100]` dá 100; `[150,50]` dá 80; `[200,0]` dá 50. Um único gerente com carga diferente de zero dá 100 por definição, o que não demonstra capacidade de atendimento.

Crédito e transações contribuem com volume **e** quantidade de boas; lojas e ponto de equilíbrio contribuem com uma dimensão cada. O índice não inclui diretamente distância, quantidade de agências, quantidade de gerentes subordinados ou preservação da carteira. Essas informações precisam ser lidas junto com ele.

Dimensões com soma de quadrados zero são descartadas. No cálculo primário, se não restar dimensão, a convenção é 100; em relatórios regionais e executivos pode resultar `null`. Não substituir uma ausência analítica por uma medição real. Ajustes negativos preservados podem produzir uma leitura menos intuitiva do índice; não apresentar Jain como medida validada de qualidade comercial nesses casos.

No modo atual entre Gestões, compara globalmente os participantes antes e os mantidos depois. No modo estrito sem atravessar Gestão, combina índices por Gestão com pesos estáveis ligados ao universo original de lojas. Esse índice não existe por loja. O indicador individual exportado de ponto de equilíbrio é outro conceito.

## 13. Segunda etapa: organizar gerentes em carteiras executivas

Implementação: `territoryExecutivePortfolios.ts`; execução em Worker próprio. A entrada utiliza `result.after`, `activeManagerKeys` e sedes propostas. O retrato enviado ao Worker executivo remove listas de lojas e geometrias, pois essa etapa usa os totais já calculados.

### 13.1 O que pode mudar

Escolhe-se **Ger. Gestão ou Ger. Comercial III** e uma quantidade inteira `K` entre 1 e a quantidade de gerentes mantidos. A hierarquia atual é referência de comparação; não limita a nova composição. Organizar um nível não reconstrói automaticamente o outro e não nomeia pessoas para novos cargos.

Cada gerente comercial é um bloco indivisível. O resultado é anexado como `executiveProposal`, sem modificar atribuições de agências, lojas, produção ou sedes da simulação principal. Remover essa organização não elimina o cenário principal.

### 13.2 Equipe mínima e construção geográfica

A versão `balanced-geographic-states-v2` usa `territoryExecutiveGrouping.ts`. A árvore geográfica identifica separações, mas seus cortes não ficam congelados: um núcleo isolado com um gerente não deve virar uma carteira de Gestão quando há equipe para formar grupos maiores.

Para `N` gerentes e `K` carteiras:

```text
média_equipe = N/K
mínimo_equipe = max(N >= 2K ? 2 : 1, floor(média_equipe × 0,5))
máximo_equipe = min(N, ceil(média_equipe × 1,5))
```

Com 48 gerentes e quatro carteiras, a referência é 12 e a faixa obrigatória vai de seis a 18 por carteira. O mínimo é um piso de viabilidade, não a meta de equilíbrio. Se `N < 2K`, a quantidade solicitada pode exigir equipes unitárias e o resultado traz um alerta explícito.

1. Calcula distâncias Haversine entre sedes propostas e constrói uma árvore geradora mínima por Prim.
2. Usa `max(150, min(600, 4 × mediana_das_ligações)) km` para identificar núcleos separados. A mediana é o elemento central do vetor ordenado.
3. A rede de vizinhança contém a árvore, as quatro sedes mais próximas de cada gerente e ligações dentro desse limiar.
4. Experimenta oito direções de ordenação espacial, versões que mantêm UFs próximas juntas e dois percursos por vizinho mais próximo. Gerentes sem coordenadas entram ao final de cada ordem e são avaliados pela carga.
5. Para cada ordem, programação dinâmica escolhe conjuntamente os `K` grupos, respeitando a faixa de equipe, conectividade na rede e o teto opcional entre sedes. Assim, cortes iniciais não prendem grupos muito pequenos.
6. Faz até 12 melhorias por movimentos e trocas entre gerentes vizinhos, mantendo as mesmas restrições.

UF é a da **sede proposta**, usando a mesma regra da distribuição por estado. O custo favorece UFs inteiras, mas permite dividir estados maiores em porções geográficas para equilibrar a carga. A hierarquia atual não limita a busca. O Worker preserva os metadados de sede/UF mesmo sem as listas de lojas.

Conectividade nessa rede não garante contiguidade municipal, distância rodoviária ou ausência de barreiras físicas. A busca é determinística, mas não garante o ótimo global nem encontrar toda solução viável.

### 13.3 Função de custo executiva

As dimensões de produção continuam sendo as selecionadas na primeira etapa, inclusive volume e lojas boas. **Quantidade de gerentes e carga de lojas entram sempre**, mesmo sem selecionar Lojas ativas. O índice Jain exibido continua usando apenas os critérios selecionados, sem misturar a pontuação interna da busca.

Para cada grupo, com `r = qtd_gerentes/(N/K)`:

```text
equipe = 0,55 × (r - 1)² + 2 × max(0, 0,65-r, r-1,5)²
produtos = média_dimensões((carga[d] - total[d]/K) / escala[d])²
lojas = (lojas_grupo / média_lojas - 1)²
geografia = 0,9 × média_pares(distância²) / diâmetro_global²
  + 0,6 × (maior_distância_do_grupo / diâmetro_global)²
mistura_UF = 0,65 × (1 - maior_equipe_UF / equipe_com_UF)
  + 0,12 × (quantidade_UFs - 1)

custo_grupo = equipe + 0,65 × produtos + 0,6 × lojas + geografia + mistura_UF
  + 4 × max(0, núcleos_distintos - 1)
  + 0,5 × max(0, componentes_na_árvore - 1)
custo_total = soma(custo_grupo)
```

`escala[d]` é a soma dos valores absolutos dividida por `K`; dimensões sem escala útil são ignoradas. Sem lojas, a parcela de lojas é zero. Sem UF conhecida, a mistura de UF é zero. Pares sem coordenadas não entram no custo geográfico. O diâmetro tem piso de 1 km. Esses coeficientes são preferências internas fixas; não representam porcentagens operacionais nem dependem do controle `priority` da primeira etapa.

O limite opcional `maximumSpanKm` é a maior distância **entre duas sedes conhecidas do mesmo grupo**. É obrigatório durante toda a busca e na validação final. Se o teto não puder ser combinado com a equipe mínima na busca, o redesenho é recusado, com mensagem para revisar limite/quantidade; a organização anterior fica preservada. Não há relaxamento silencioso para gerar equipes unitárias.

### 13.4 Resultado, índice e alertas executivos

Cada grupo contém membros, totais, estados, origens organizacionais, maior distância entre sedes, distância média a uma referência e alertas. A referência é uma sede existente com menor soma de distâncias às outras sedes do grupo; **não cria uma sede executiva cadastrada**.

O índice executivo é Jain sobre as cargas agregadas dos grupos. O antes agrupa os mesmos gerentes e a mesma produção simulada pela hierarquia atual; o depois agrupa pelos novos grupos. Não é o mesmo antes/depois da distribuição de agências.

São sinalizados, entre outros: equilíbrio menor que o agrupamento anterior, mais núcleos que carteiras, grande dispersão, sede sem posição, produto mais de 50% acima da média e carteira mais de 50% acima da média de lojas. Esses alertas, em geral, não bloqueiam o resultado. A faixa de equipe é obrigatória; lojas e produção recebem preferências de equilíbrio, sem garantia de uma faixa rígida. Os limites aplicados ficam registrados na interface e no Excel.

## 14. Estados: sede e operação são duas leituras diferentes

`simulationStateDistribution` resolve UF atual pelo cadastro da sede e, quando disponível, pelo cadastro da agência original. Havendo conflito entre UFs válidas, apresenta desconhecida. Para uma sede sugerida, usa a UF da **agência proposta**; não herda a UF anterior quando falta a nova. Gerência absorvida não ocupa sede na proposta.

Os marcadores de Ger. Comercial e de sedes mostram `DESC_SUPERVISAO/UF`. O sufixo é apresentação; não altera nomes de regiões nas bases. Na Proposta, é a UF da sede proposta. Sem informação válida, não inventa sufixo. Estados e rótulos não devem ser inferidos das lojas mais próximas.

`executiveStateDistribution` oferece duas bases:

| Base | O que agrega | Cuidados |
|---|---|---|
| UF da sede do gerente (`seat`) | Carteira inteira atribuída à UF da sede atual/proposta | Responde se a sede do gerente mudou de estado, não onde cada loja está fisicamente |
| UF cadastrada da operação (`operation`) | Agência pela sua UF; loja pelo prefixo IBGE do município válido de sete dígitos | Um gerente ou grupo pode atuar em vários estados; não somar os headcounts entre UFs |

Lojas/agências não mudam de localização física nesta simulação. Na base operação, os totais físicos por UF permanecem; os responsáveis podem mudar. UF desconhecida fica em categoria própria. Código municipal inconsistente continua sendo uma questão cadastral, não uma geocodificação confirmada.

## 15. Análise de impacto regional

`territoryRegionalImpact.ts` agrega resultados por **hierarquia original** de Gestão, Comercial III e supervisão. Não substitui essa hierarquia automaticamente por `executiveProposal`; a interface informa essa diferença e oferece navegação para o novo desenho.

Inclui equipe antes/depois, agências, lojas, produção, lojas boas, raios, maior carteira, gerências absorvidas, recebidas/cedidas, mudanças de sede e coordenadas sinalizadas. Identifica recorte parcial quando nem toda a região participa; não completar com produção de não participantes sem declarar outra base.

A classificação compara média/máxima de distância e, quando há mais de um gerente dos dois lados, equilíbrio. Usa tolerância de 0,05 nas comparações; aumentar a média de qualquer gerente também gera ponto de atenção. Sem equipes mantidas, classifica como carteira redistribuída. Há categorias de melhoria, resultado misto, atenção, estável e comparação insuficiente.

Reduzir a equipe a um gerente não é, por si só, evidência de equilíbrio melhor. Ausência de capacidade medida no modo flexível não significa capacidade ilimitada comprovada.

## 16. Mapa, contornos e rotas

A mancha usa a supervisão comercial como equivalente da regional. `territoryRepository.js` cruza `COD_AG_LOJA` com a hierarquia vigente ou a prévia de 2027. A apuração nacional usa contagens agregadas para manter as divisas ao filtrar a tela. O servidor devolve somente as áreas e vínculos autorizados. Sem indicadores da competência, a mancha fica indisponível.

1. Cada município fica com a supervisão com mais lojas distintas Tradicional ou Ilha com `QTD_ATIVOS > 0`. O menor código vence empates. As hachuras identificam municípios com lojas ativas de mais de uma supervisão visível.
2. Na ausência de lojas ativas vinculadas, vale a mesma disputa pelo histórico. Cada loja entra uma vez se foi inaugurada, encerrada no Bacen, teve equipamento retirado ou teve bloqueio elegível. As três condições com data consideram até o último dia da competência. Os códigos aceitos são 3, 32, 45, 66, 110, 130, 131, 107, 117, 77 e 92.
3. Sem dados, o município herda a supervisão do vizinho já atribuído com a maior divisa. O cálculo avança em rodadas simultâneas. Para uma ilha sem fronteira terrestre, vale a menor distância entre vértices da malha na mesma UF.

`coverageSummary` separa as quatro origens da cor. Os cartões, raios e cálculos da simulação mantêm o critério de atividade da competência. Uma supervisão pode atender municípios e não liderar nenhum. Nas simulações, a transferência da agência muda os votos no município de origem e acompanha os municípios que herdaram sua cor. A malha mantém o perímetro autorizado.

Na Visão atual e na Prévia 2027, a engrenagem de **Mostrar lojas no mapa** controla só os marcadores. Por padrão, aparecem lojas com `QTD_ATIVOS > 0` pelo menos uma vez entre o mês atual e os três anteriores e sem encerramento efetivo na data de São Paulo. O modo geral inclui lojas sem atividade e encerradas. Os dois modos respeitam os tipos selecionados e as agências autorizadas da região. A quantidade de pontos pode diferir do total do cartão.

`shared/territoryGeometry.js` recupera ilhas pela diferença simétrica dos anéis e dissolve os limites internos com arcos compartilhados da malha IBGE. O rótulo usa `polylabel` na maior parte da área. A cobertura de multiplicadores preserva vínculos compartilhados e só completa lacunas cercadas inteiramente pelo mesmo multiplicador.

Ao trocar o nível, o mapa une as supervisões visíveis de cada grupo e recalcula um rótulo por território. Isso vale para Comercial III e Gestão na estrutura atual, Líder e Sênior na prévia de 2027 e grupos executivos do simulador. A hachura indica compartilhamento entre grupos distintos no nível exibido. A seleção individual destaca temporariamente o contorno da supervisão. A fusão preserva o vencedor de cada município e os totais das carteiras.

Na camada de nomes, todas as regiões concorrem por espaço desde a visão nacional. O zoom ajusta o tamanho da fonte e a quebra de linhas. O Mapbox evita sobreposições e prioriza a parte principal das regiões maiores. Quando o nome fica oculto, basta manter o ponteiro sobre a mancha para ler o texto completo. A legenda também permite consultar e isolar cada região.

Na visão atual e na prévia de 2027, um clique na legenda isola uma região. Use **Shift + clique** para adicionar ou remover outras regiões no mesmo nível. **Mostrar todas** restaura o conjunto marcado no painel lateral. A troca de nível ou de visão limpa a seleção da legenda.

O painel reutiliza os dados disponíveis por uma hora a partir da consulta, sem atualização periódica. A chave distingue usuário, permissões, visão, competência e filtros. O React Query mantém os dados em memória e o IndexedDB guarda até oito resultados para reaberturas e recargas da página. Se o navegador bloquear o IndexedDB, o cache em memória continua funcionando. Login, saída e expiração da sessão limpam o cache. As camadas por origem ficam apenas em memória e acompanham a versão da mancha.

Selecione uma supervisão pelo mapa ou pelo cartão, ou um conjunto de regiões pela legenda. O painel passa a mostrar os indicadores da seleção. **Voltar à lista** recupera a busca e as marcações anteriores. Se abrir uma supervisão dentro de um grupo, **Voltar à seleção** recupera o grupo.

Abra **Camadas da mancha** para consultar a quantidade e o percentual de municípios de cada origem. **Só ativas** mostra em verde os municípios atribuídos por liderança nas lojas ativas. Marque **Histórico da carteira** para adicionar os municípios em laranja. **Vizinhança** mostra em roxo as atribuições geográficas estimadas, inclusive ilhas. O tracejado mantém o perímetro completo como referência. **Todas** restaura as três origens e fechar o controle restaura as cores das regiões. **Como funciona?** explica os critérios.

Os números e a barra medem municípios, sem ponderação pela área em km². Cada município conta uma vez, mesmo quando mais de uma supervisão tem lojas nele. Os pontos de loja continuam independentes da cor da mancha. O parâmetro `camadas` em `/api/map/territorios-atuacao` solicita os polígonos por origem só para as chaves selecionadas dentro do escopo autorizado. A consulta reutiliza os vencedores do cálculo original.

A **Visão geral** resume os quatro indicadores do escopo e separa os municípios da mancha pelas três origens. Expanda **Como são calculados os totais?** para consultar os critérios.

**Exibir todos os pontos** liga ou desliga lojas e agências juntas. Os botões do mapa alteram cada camada separadamente. O interruptor permanece ligado enquanto pelo menos uma das duas estiver ativa e a descrição indica quais estão visíveis. As camadas acompanham as regiões selecionadas na legenda ou a gerência em foco. As sedes comerciais têm controle independente.

Para reproduzir a base fictícia, execute [22_territorios_historico_local.sql](../create_table/22_territorios_historico_local.sql) no banco TESTE local. O script acrescenta somente as colunas ausentes de `DL_BRADESCO_EXPRESSO` e preenche somente as que criou. Os valores sintéticos são para desenvolvimento. Valide com `npm run validate:territories` e `npm run test:territory-markers`.

`Atual` mostra donos e sedes originais; `Proposta`, donos e sedes propostos; `Comparar` reúne as duas situações sem duplicar pontos de negócio. Lojas/agências mantêm suas coordenadas. Cores das sedes nas visões individuais seguem a região/carteira; a comparação mantém convenções próprias para distinguir os lados e sedes coincidentes.

O botão de ocultar áreas remove contornos e mantém marcadores. Agências começam desabilitadas nessa jornada; lojas são a camada de pontos habilitada por padrão quando a ação pede exibir pontos. Selecionar uma gerência deve restringir seus pontos, não ativar a listagem inteira. Seleções gerais e foco individual são estados diferentes.

`territorySeatRoutes.ts` compara posições originais e propostas e solicita Directions driving pelo caminho existente em `mapboxDirections.ts`, com cache por coordenadas ordenadas e concorrência limitada a três na carga de rotas. Converte metros para km e desenha a geometria real de carro. Se a consulta falhar ou devolver dados inválidos, calcula a distância em linha reta e usa o segmento entre as sedes. A propriedade `distanceSource` identifica `driving` ou `straight-line`; rótulos, listas, totais regionais e Excel informam o método usado. Sem coordenadas válidas, a distância permanece não calculável. O sentido importa: origem → destino; não trocar os pontos para aproveitar um cache reverso.

Essas distâncias são usadas na visualização e nos relatórios. Não participam da função de otimização nem da validação de `maximumSeatMoveKm`. A alternativa em linha reta é identificada explicitamente e pode ser substituída pela distância de carro em uma nova tentativa bem-sucedida.

## 17. Exportações Excel

### 17.1 Exportação completa da simulação

`buildTerritorySimulationWorkbook` / `downloadTerritorySimulation`:

- **Resumo**: indicadores antes/depois, parâmetros, períodos, limites e observações, inclusive limite de troca de sede em linha reta.
- **Gerentes**: identificação e métricas atuais/simuladas lado a lado; gerências absorvidas permanecem identificadas.
- **Movimentações**: agência, origem/destino, hierarquia e lojas que a acompanham.
- **Sedes**: sede mantida/trocada/absorvida, códigos/nomes das agências, coordenadas analíticas e distância de carro ou em linha reta, com o método na situação da rota.
- **Lojas**: identificação, agência, donos antes/depois, produtos, classificações e uso nas distâncias.
- **Coordenadas**, quando aplicável: revisão dos pontos sinalizados.
- Abas executivas adicionais quando existe organização de gerentes.

O download completo pode consultar as rotas de trocas de sede para preencher km de carro. Isso não é uma nova execução do otimizador.

### 17.2 Exportação da organização executiva

Botão **Exportar Excel das carteiras** dentro de Organizar gerentes. `buildExecutiveDistributionWorkbook` cria somente:

1. Resumo: estrutura atual aplicada ao cenário simulado × novas carteiras; equipe, agências, lojas, produtos, médias e extremos por carteira.
2. Carteiras executivas: uma linha por grupo, totais, UFs, dispersão, origem e alertas.
3. Gerentes por carteira: origem organizacional, novo grupo e quantidades/produção.
4. Estados - sedes.
5. Estados - operação.

Exporta **toda a organização gerada**, mesmo quando uma carteira ou UF está em foco na tela. Não recalcula a simulação, não exporta todas as lojas e não consulta rotas de carro. Usa a última `executiveProposal` gerada, não uma quantidade apenas digitada mas ainda não calculada.

### 17.3 Formatação e ausências

Cabeçalhos e colunas numéricas centralizados; identificação legível, filtros e linhas/colunas congeladas conforme a aba. Contagens inteiras e médias mensais fracionárias não devem receber o mesmo arredondamento indiscriminadamente. Falta de produção/rota/UF é ausente ou texto explicativo, nunca zero artificial. Os nomes de região devem continuar distintos dos nomes das pessoas.

## 18. Estruturas de dados importantes

| Estrutura | Campos e uso |
|---|---|
| `SimulationData` | Períodos, disponibilidade, gerentes, agências/lojas, municípios, território base |
| `SimulationOptions` | Critérios, pesos, participantes, limites e modos de compatibilidade |
| `SimulationResult.assignments` | `agencyId → managerKey`; só o universo participante elegível |
| `SimulationResult.seats` | `managerKey → [lng,lat]` dos gerentes mantidos |
| `seatAgencies` | Sugestões explícitas de agência sede; conferir propriedade final |
| `before`, `after` | Estatísticas comparáveis dos gerentes participantes; absorvidos com carteira proposta vazia |
| `activeManagerKeys`, `removedManagerKeys` | Situação na proposta, sem alterar cadastro |
| `coordinateOutliers`, `excludedDistanceStoreIds` | Sinalização versus exclusão efetiva das distâncias |
| `thresholds` | P75 dos produtos selecionados, fixo no estudo |
| `executiveProposal` | Anotação opcional com grupos, atribuições, índice, parâmetros e alertas |
| `TerritoryMapState` | Estado de apresentação, seleção, filtros de pontos, câmera e comparação |

Não usar o número de markers renderizados para reconstruir totais comerciais: uma loja pode não ter posição, estar fora do filtro visual ou pertencer a um município sem geometria.

## 19. Arquivos para localizar antes de alterar uma regra

| Área | Arquivos principais |
|---|---|
| Preparação e acesso | `server/routes/mapRoutes.js`, `server/services/territoryService.js`, `server/repositories/territoryRepository.js`, `server/auth/scopeSql.js` |
| Território de referência | `server/domain/territory.js`, `src/lib/territoryApi.ts` |
| Produção preparada | `server/domain/territorySimulation.js`, `server/domain/productionMetrics.js`, `server/repositories/mapDataRepository.js` |
| Ponto de equilíbrio | `shared/storeBreakEven.js` |
| Redistribuição primária | `src/lib/territorySimulation.ts`, `src/lib/territorySimulation.worker.ts` |
| Redução | `src/lib/territorySimulationConsolidation.ts`, `src/lib/territorySimulationPriority.ts` |
| Distâncias/qualidade | `src/lib/territorySimulationCoordinates.ts`, `src/lib/territorySimulationDistances.ts`, `src/lib/territoryCoordinateReview.ts` |
| Organização executiva | `src/lib/territoryExecutivePortfolios.ts`, respectivo `.worker.ts`, `territoryExecutiveStates.ts`, `territoryExecutiveMap.ts` |
| Configuração/ajuda | `TerritorySimulationDialog.tsx`, `TerritorySimulationHelp.tsx`, `TerritoryBalanceHelp.tsx` em `src/components/navigator/` |
| Organização na interface | `TerritoryExecutivePortfolios.tsx`, `TerritoryExecutiveMapSummary.tsx` |
| Sessão e mapa | `CompararAreasPanel.tsx`, `src/hooks/useTerritoryMap.ts`, `useTerritoryOverlayPoints.ts`, `territorySimulationMap.ts`, `territorySimulationPresentation.ts` |
| Navegação gerência/agência/loja | `TerritorySimulationManagement.tsx`, `territorySimulationManagement.ts`, hooks `useTerritorySimulationManagementState.ts` e `useTerritorySimulationComparisonState.ts` |
| Resumo/estados/impacto | `territorySimulationSummary.ts`, `territorySimulationStates.ts`, `territoryRegionalImpact.ts` e componentes correspondentes |
| Exportações | `territorySimulationExport.ts`, `territoryExecutiveExport.ts`, `territoryRegionalImpactExport.ts` |
| Sufixo /UF de marcadores | `commercialSeatLabel.ts`, `AgencyInfoPopup.tsx`, `mapDataService.js`, `mapDataRepository.js` |
| Rotas de carro | `territorySeatRoutes.ts`, `mapboxDirections.ts`, `src/hooks/useTerritorySeatRoutes.ts` |

## 20. Desempenho e limites de escala

O custo cresce com gerentes, agências, lojas e, principalmente, candidatos durante reduções grandes. Reduzir de 46 para poucos gerentes exige sucessivas tentativas, não uma divisão simples por média.

`SimulationDistances` pré-agrega pontos, pesos, carga e falta de posição por agência. Memoriza soma ponderada/máxima por coordenada de sede em linhas de `Float64Array`, reaproveitadas nas rodadas do mesmo estudo. O orçamento de referência é 64 MiB, sujeito à necessidade mínima de uma linha; remove linhas antigas ao atingir o limite. O cache não pode ser compartilhado entre estudos com pesos, lojas ou exclusões diferentes.

A consolidação reutiliza agregados da carteira receptora para evitar recalcular todas as lojas em cada alternativa. O Worker mantém a interface responsiva e emite progresso por fase/redução, não uma porcentagem matemática do espaço de busca. O contador de tempo e Cancelar devem continuar funcionando.

Paginação limita o DOM em listagens; não significa reduzir a base do cálculo. A organização executiva usa dados resumidos para não copiar milhares de lojas e polígonos para outro Worker.

## 21. Invariantes e cuidados obrigatórios de manutenção

Antes de aprovar uma mudança, conferir:

- Mesmos dados/opções produzem resultado determinístico; sem mutação do `SimulationData` original.
- Agências inteiras; cada elegível tem um responsável no resultado; nenhuma loja/produção é descartada para viabilizar uma redução.
- Agências compartilhadas permanecem fora da transferência; não enfraquecer o bloqueio ao aplicar filtros.
- Gerência mantida possui agência elegível; absorvida aparece como tal e não como cadastro excluído.
- Sede sugerida pertence à carteira final. Limite de troca usa sede original, não a intermediária.
- Raio explícito é verificado até para lojas de baixa produção; suspeitas só ficam de fora quando a opção está ligada.
- Valores ausentes, produção zero e ajuste negativo são casos distintos.
- Lojas no mapa, nas contagens e na preparação seguem o universo autorizado Tradicional/Ilha; filtros visuais não alteram silenciosamente os totais.
- Organização executiva não muda a simulação principal; limites e índices das duas etapas não são intercambiáveis.
- Análise regional pela hierarquia original continua identificada; novas carteiras ficam em sua própria leitura.
- Voltar de detalhe/estado/mapa mantém resultado, seleção, tab e filtros, enquanto a sessão/escopo continuar válido.
- Alterações de cálculo acompanham ajuda, documentação, Excel e testes. Não manter mensagens de erro/ajuda que recomendem um controle já removido.
- Seguir `AGENTS.md` e `C:\Users\Igor\.codex\RTK.md`; neste ambiente, comandos de shell usam o prefixo `rtk`.

## 22. Testes e reprodução

Os comandos abaixo são executados na raiz. Testes de UI local usam fixtures; não precisam do banco real. Ajustar caminhos de Playwright/Chromium ao ambiente e não confundir sucesso com fixtures com validação do servidor do usuário.

```powershell
rtk npm run test:territory-markers
rtk npm run test:territory-production
rtk proxy node --experimental-strip-types --experimental-test-module-mocks --test server/repositories/commercialSeatUf.test.js
rtk npm run build
```

`test:territory-markers` inclui regras de conservação, redução, limite de mudança de sede, organização executiva, índices, coordenadas, mapa e exportações. Os testes de `territorySimulationSeatLimit.test.ts` cobrem vazio, zero, limite positivo, inválidos, consolidação sem deslocamento encadeado e conflito com raio obrigatório.

Para um fluxo desktop isolado com Playwright disponível:

```powershell
rtk proxy node scripts/test-territory-ui.mjs CAMINHO_PLAYWRIGHT CAMINHO_CHROMIUM executive-portfolios-only
rtk proxy node --experimental-strip-types scripts/test-territory-executive-balance-ui.mjs CAMINHO_PLAYWRIGHT CAMINHO_CHROMIUM
rtk proxy node scripts/test-territory-ui.mjs CAMINHO_PLAYWRIGHT CAMINHO_CHROMIUM seat-move-limit-only
```

Executar um teste de UI por vez: o harness compartilha `.territory-ui.local`. Não alterar componentes de produção enquanto o Vite do teste está rodando, para não provocar reset por HMR. A preferência atual do usuário é validar desktop; não ampliar para mobile sem necessidade da mudança.

O benchmark `scripts/benchmark-territory-simulation.mjs` usa dados sintéticos para comparar custo, não para provar ganho de produtividade operacional. O teste `scripts/test-territory-executive-flow.mjs` verifica geração dos dois níveis executivos, navegação até loja, retorno ao mapa/estados, cores, filtros e downloads reais de Excel.

### Validação no servidor do banco

Somente em ambiente com acesso e autorização:

```powershell
rtk npm run validate:territory-production
rtk proxy node --experimental-strip-types scripts/validate-territory-simulation.mjs 8
```

Para investigar um resultado, salvar competência e filtros, opções, participantes e totais de origem. Conferir:

1. Fonte/competência de atividade e produtos, confronto com o Mapa de Produção.
2. Vínculos compartilhados, lojas sem posição, suspeitas e UFs desconhecidas.
3. Distinção entre contagem de todo o território e universo elegível do estudo.
4. Total conservado e carga por gerente, além do índice global.
5. Comparação de média simples, média produtiva, máxima, quantidade de lojas e trocas de sede.
6. Se houve redução, o alvo inteiro e o total realmente mantido.
7. No agrupamento executivo, os produtos selecionados, K, núcleos geográficos, alertas e carga de cada grupo.
8. Se o Excel baixado corresponde ao mesmo resultado e à mesma organização exibida.

Não anexar payloads de produção reais ao Git. A indisponibilidade do SQL local é uma limitação de validação, não justificativa para inventar dados ou afirmar que o banco real foi conferido.

## 23. Limitações conhecidas e decisões que exigem negócio

- Busca local não prova solução ideal, nem quantidade mínima ideal de gerentes.
- Mais igualdade de produção pode competir com proximidade e preservação; é necessário avaliar impacto individual e regional.
- Redução de equipe não estabelece capacidade de visitas, carga horária, infraestrutura ou qualidade do atendimento.
- Quantidade de gerentes por carteira executiva tem penalização, mas não uma faixa obrigatória de igualdade.
- Quantidade de agências não é um critério independente selecionável de equilíbrio.
- Geografia baseada nas sedes não garante carteira contígua por municípios nem rotas rodoviárias curtas.
- Uma loja com baixa produção não é automaticamente uma loja que precisa de atenção, assim como uma de alta produção não dispensa atendimento.
- Coordenadas e municípios podem estar incorretos; o detector apenas sinaliza um padrão de isolamento.
- Cortes P75 dependem do universo selecionado. Comparar estudos com filtros diferentes exige declarar essa mudança de referência.
- Um índice alto com equipe pequena pode coexistir com carteiras enormes e pior atendimento. Sempre acompanhar quantidades, distâncias e dispersão.
- Acrescentar teto de carga, tempo de carro na otimização, restrições por UF ou uma hierarquia completa de dois níveis são mudanças de negócio e de algoritmo; não presumir que já existem.

## 24. Exemplo de leitura completa

Exemplo didático, não resultado de banco real: selecionar 46 gerentes, Lojas ativas e Crédito, prioridade 60 e preservação 25. Pedir redução de 10%, autorizar mudança de sede e limitar a troca a 80 km, deixando raio de atendimento em branco.

1. A preparação entrega o universo autorizado Tradicional/Ilha e médias dos dois meses.
2. O equilíbrio considera quantidade de lojas, crédito e número de lojas boas de crédito.
3. O alvo inteiro da equipe é 41. As agências são os blocos de redistribuição.
4. A proximidade usa peso produtivo do crédito e um piso para todas as lojas. O raio vazio não bloqueia lojas distantes.
5. Uma sede sugerida só passa se estiver em agência da carteira final e a até 80 km em linha reta da sede original. Não é 80 km de carro nem 80 km até cada loja.
6. Se a busca não chega a 41 respeitando restrições, informa a falha em vez de apresentar um alvo atingido fictício.
7. Se houver resultado, comparar carga, distâncias, estados e movimentações por gerente; não concluir pelo índice sozinho.
8. Organizar os 41 mantidos em quatro carteiras de Gestão é outro cálculo. O algoritmo busca grupos geográficos e carga parecida sem alterar as agências já distribuídas.
9. O Excel das carteiras registra esses quatro grupos e seus membros; o Excel completo mantém também lojas, movimentações e sedes do cenário principal.

Essa sequência deve continuar identificável na interface, na documentação e nos dados exportados, para que uma futura alteração melhore o estudo sem mudar silenciosamente o significado do que já foi construído.
