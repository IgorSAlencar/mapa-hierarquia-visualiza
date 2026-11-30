# Simulação de redistribuição de carteira

No Território de Atuação, aplique os filtros de Gestão/Comercial III e abra **Simular redistribuição**. Os gerentes marcados no mapa são os participantes iniciais. Gerentes sem sede válida ou sem agência de vínculo único ficam indisponíveis.

A janela permite escolher os critérios, o peso entre equilíbrio e proximidade (60% por padrão), a preservação da carteira atual (25%), um raio máximo e a sugestão de outra agência da carteira como sede. O cálculo roda em Web Worker e pode ser cancelado.

## Dados e regras

- A unidade transferida é a agência inteira, acompanhada de todas as lojas Tradicional/Ilha ativas no mês anterior. Nenhum participante fica sem agência.
- Os filtros e o perfil autenticado limitam a consulta no servidor. Agências compartilhadas com outras supervisões não são transferidas.
- Produção é a média dos dois meses anteriores ao atual. As consultas por loja reutilizam `fetchProductionHeatmapStores`, a mesma fonte do Mapa de Produção: base materializada por competência, com fallback para a origem se o mês não estiver materializado. Crédito usa o valor monetário (`vlrCred`); negócios e contábeis usam `qtdTrxNegocio` e `qtdTrxContabil`, incluindo a regra vigente de consórcio em negócios.
- O histórico de quatro meses do mapa não é somado à média. Ajustes negativos presentes no mapa são preservados. O universo continua sendo o de lojas ativas do Território, com o escopo de acesso e filtros atuais.
- A média divide o total por dois, incluindo valores zero retornados pelo mapa. Uma loja retornada em apenas um dos meses recebe zero no outro mês e gera uma observação. Se um dos meses estiver completamente ausente, apenas Lojas ativas fica disponível.
- Loja boa tem produção positiva igual ou superior ao percentil 75 do critério entre as lojas participantes com produção positiva. Empates são incluídos.
- O cálculo equilibra o volume e o número de lojas boas dos critérios selecionados. Para Lojas ativas, equilibra a quantidade.
- Distâncias são calculadas em linha reta (Haversine), da sede a cada loja. Sem raio informado, o limite é a maior distância atual dos participantes.
- Uma agência com loja sem coordenadas permanece com o gerente original; a sede desse gerente também é preservada.
- Uma sede sugerida deve ser uma agência da carteira resultante e respeitar o limite de distância.
- A busca local é determinística, com transferências e trocas. Não garante o ótimo global; pode retornar a distribuição original ou informar que não encontrou solução para o limite configurado.
- O índice de equilíbrio é a média do índice de Jain das dimensões selecionadas, multiplicada por 100.

## Resultados

Resumo antes/depois, resultados por gerente, movimentações de agências, sugestões de sede e esquema geográfico. **Exportar Excel** cria as abas Resumo, Gerentes, Movimentações, Sedes e Lojas, com parâmetros e observações.

Na aba **Gerentes**, a visão de gestão agrupa Carteira, Produção e Distâncias, com variações explícitas, busca, ordenação e filtros por tipo de mudança. A identidade da gerência permanece fixa na rolagem horizontal; em telas pequenas, a comparação se adapta a cartões.

Ao clicar no nome da gerência, a janela inteira entra em **modo foco**: os filtros gerais são substituídos por indicadores e navegação da carteira. A sequência é **Gerência → Agência → Loja**, com atalhos para voltar a cada nível. As agências são classificadas como recebidas, cedidas ou mantidas. A lista de lojas tem busca, filtro de lojas boas e páginas de 25 registros; o detalhe mostra a produção mensal média, as distâncias e os critérios P75 selecionados.

**Ver gerência no mapa** abre a prévia apenas da gerência em foco. As buscas da visão de gestão são preservadas ao retornar do detalhamento.

**Visualizar no mapa** aplica uma prévia temporária com contornos municipais, pontos, sedes e linhas até as agências. **Voltar à carteira atual** restaura a visualização anterior. Alterar os filtros encerra a prévia.

A simulação não possui operação de gravação de carteira. O endpoint de preparação é `GET /api/map/territorios-atuacao/simulacao`; é necessário reiniciar a API após instalar esta alteração.

## Verificação

- `npm run test:territory-markers`: regras, conservação dos totais, distâncias, prévia e Excel.
- `npm run test:territory-production`: equivalência de indicadores, média mensal, escolha de cache/fonte por competência, acesso e regressões do mapa.
- `npm run validate:territory-production`: comparação com o serviço do mapa e com a base materializada no SQL real.
- `node --experimental-strip-types scripts/validate-territory-simulation.mjs`: SQL real, autorização e limites. Um argumento numérico define o máximo de participantes (padrão: 8).
- `npm run test:territory-ui`: janela real, Worker, erros, exportação, prévia/restauração no Mapbox e telas de 320 a 1440 px. Aceita o caminho do módulo Playwright como primeiro argumento.
