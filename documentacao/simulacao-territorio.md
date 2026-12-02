# Simulação de redistribuição de carteira

Para fórmulas, arquitetura, fontes SQL, agrupamento executivo, limites e manutenção, consulte o [guia técnico completo](simulador-carteiras-guia-tecnico.md), revisado em 02/12/2026.

No Território de Atuação, aplique os filtros de Gestão/Comercial III e abra **Simular redistribuição**. Os gerentes marcados no mapa são os participantes iniciais. Gerentes sem sede válida ou sem agência de vínculo único ficam indisponíveis.

A janela permite escolher os critérios, o peso entre equilíbrio e proximidade (60% por padrão), a preservação da carteira atual (25%), um raio máximo e a sugestão de outra agência da carteira como sede. O cálculo roda em Web Worker e pode ser cancelado.

O ícone **?** no cabeçalho abre **Como funciona a redistribuição**, disponível também antes do primeiro cálculo e no modo foco. A ajuda mostra os ajustes atuais e explica a base de lojas, a média dos dois meses, os critérios/P75/ponto de equilíbrio, prioridade e preservação, distâncias e sede, coordenadas suspeitas, consolidação e o índice de equilíbrio. As explicações ficam em tópicos expansíveis. Fechar a ajuda retorna à mesma tela e preserva a configuração e o resultado.

O card **Índice de equilíbrio** também tem seu próprio **?**. Ele abre uma explicação contextual com a escala de 0 a 100, os valores atuais e simulados, a variação em pontos e a fórmula em um tópico expansível. Explica as dimensões consideradas e a comparação global dos participantes, ou por Gestão nos modos legados que restringem transferências. A leitura deve considerar também raio, carga e quantidade de gerências. Fechar essa explicação mantém o resultado.

Esse índice compara o conjunto de carteiras e não existe como uma nota individual por loja. No Excel, fica em **Resumo**. A classificação individual **Ativo no ponto de equilíbrio (média mensal)** fica na aba **Lojas**, além das quantidades comparadas em **Gerentes**.

Os indicadores de carregamento giram em um elemento HTML com animação própria de transformação. Com preferência por movimento reduzido, a rotação é mais lenta; apenas a pulsação decorativa dos esqueletos é desligada, mantendo a indicação de consulta em andamento.

## Dados e regras

- A unidade transferida é a agência inteira, acompanhada de todas as lojas Tradicional/Ilha ativas no mês anterior. Sem redução habilitada, nenhum participante fica sem agência. Uma gerência absorvida fica sem carteira apenas na proposta.
- Os filtros e o perfil autenticado limitam a consulta no servidor. Agências compartilhadas com outras supervisões não são transferidas.
- Produção é a média dos dois meses anteriores ao atual. As consultas por loja reutilizam `fetchProductionHeatmapStores`, a mesma fonte do Mapa de Produção: base materializada por competência, com fallback para a origem se o mês não estiver materializado. Crédito usa o valor monetário (`vlrCred`); negócios e contábeis usam `qtdTrxNegocio` e `qtdTrxContabil`, incluindo a regra vigente de consórcio em negócios.
- O histórico de quatro meses do mapa não é somado à média. Ajustes negativos presentes no mapa são preservados. O universo continua sendo o de lojas ativas do Território, com o escopo de acesso e filtros atuais.
- A média divide o total por dois, incluindo valores zero retornados pelo mapa. Uma loja retornada em apenas um dos meses recebe zero no outro mês e gera uma observação. Se um dos meses estiver completamente ausente, apenas Lojas ativas fica disponível.
- Loja boa tem produção positiva igual ou superior ao percentil 75 do critério entre as lojas participantes com produção positiva. Empates são incluídos.
- O cálculo equilibra o volume e o número de lojas boas dos critérios selecionados. Para Lojas ativas, equilibra a quantidade.
- **Ativos no ponto de equilíbrio** equilibra a média mensal da quantidade de lojas que atingiram **200 transações contábeis OU 5 transações de negócio** em cada um dos dois meses. A regra vem de `shared/storeBreakEven.js`, compartilhada com o painel de produção da loja. Primeiro classifica cada mês, depois tira a média: uma loja que atingiu em um dos dois meses contribui com 0,5; em ambos, com 1. Não aplica a regra às transações já médias e não usa P75 para esse critério. Só considera o universo de lojas Tradicional/Ilha ativas já autorizado. Se a carga antiga não trouxer a classificação mensal, o critério fica indisponível até atualizar os dados, sem estimar a partir das médias.
- Distâncias são calculadas em linha reta (Haversine), da sede a cada loja. Na interface flexível atual, raio em branco é orientativo e pode aumentar; raio preenchido é obrigatório. O limite pela maior distância atual existe apenas no modo legado estrito.
- Lojas sem coordenadas continuam nos totais e na produção; na interface flexível podem acompanhar a agência, sem participar das distâncias. O bloqueio da agência/sede nesses casos pertence ao modo legado estrito.
- Uma sede sugerida deve ser uma agência da carteira resultante e respeitar o raio sede → lojas, se obrigatório. **Distância máxima da troca (km)** é opcional, aparece ao permitir mudança de sede e limita em linha reta a sede original → proposta. Em branco, não adiciona restrição; 0 mantém a localização. A origem não muda nas rodadas de redução.
- A busca local é determinística, com transferências e trocas. Não garante o ótimo global; pode retornar a distribuição original ou informar que não encontrou solução para o limite configurado.
- O índice de equilíbrio é a média do índice de Jain das dimensões selecionadas, multiplicada por 100.

## Resultados

### Consolidação e qualidade de coordenadas

**Permitir redução de gerências** começa desligado. Ao ativar, informe um máximo de gerentes ou a redução percentual. O percentual arredonda a equipe restante para baixo, com mínimo de 1: 46 com 10% gera alvo de 41. A interface atual permite transferir agências entre Gestões, sem mínimo por Gestão ou teto implícito de lojas. Raio e limite de troca de sede preenchidos continuam obrigatórios. Vínculos compartilhados impedem a absorção do responsável. O domínio ainda mantém modos estritos de compatibilidade com capacidade/tolerância; esses controles não são a interface atual.

A busca avalia a transferência de agências inteiras, respeitando as restrições ativas. Testa planos de consolidação e otimiza as carteiras restantes; não prova o mínimo global de gerências. Se um máximo explícito não for alcançado, retorna erro informando a equipe maior encontrada; não apresenta a meta como cumprida. A simulação não exclui pessoas nem altera cadastros. Lojas boas e produção continuam sendo equilibradas; baixa produção não é apresentada como prova de necessidade de atenção. O índice de equilíbrio, isoladamente, não comprova capacidade de atendimento.

**Desconsiderar coordenadas suspeitas** começa ligado na janela. A detecção exige pelo menos 20 lojas com posição válida na carteira e sinaliza no máximo 10% delas. Usa o centro mediano das posições e um limiar conservador: o maior entre 100 km, Q3 + 3×IQR, mediana + 6×1,4826×MAD e três vezes a mediana das distâncias. Havendo agências com posição válida, a loja também precisa estar a mais de 100 km de todas elas. Uma parcela remota maior que 10% é preservada integralmente. O município cadastrado não é usado para concluir que uma coordenada está errada.

Os sinais são **suspeitas para revisão**, não erros confirmados. Com a opção ligada, essas mesmas lojas ficam fora das distâncias antes/depois, do raio máximo permitido e da escolha de sede. Quantidades, produção, vínculos e posições no mapa são mantidos. Desligar a opção mantém a sinalização e inclui novamente os pontos em todos os cálculos de distância. O tratamento vale para a simulação e sua prévia, sem modificar os indicadores da carteira real fora dessa jornada.

No Resumo, a revisão lista as lojas, o isolamento observado e a distância à agência mais próxima; há paginação e comparação de média, máxima e mínima com todos os pontos e com os usados no cálculo. A gerência absorvida permanece disponível no detalhamento para consultar todas as agências cedidas. Sua sede não aparece na proposta; o atalho do modo foco abre **Comparar** no mapa principal.

Antes de simular, clicar no **texto ou ícone de Desconsiderar coordenadas suspeitas** abre a listagem no painel da direita. A chave continua controlando a inclusão nas distâncias e também abre a revisão. Há busca por loja, código, agência ou gerente, filtros por gerência/agência e páginas de 20 lojas. Os filtros atualizam o mapa da revisão. Selecione lojas e use **Filtrar selecionadas no mapa** para restringir os marcadores; **Mostrar todas filtradas** restaura os pontos encontrados. **Localizar no mapa** enquadra a posição real de uma loja com zoom; **Enquadrar lojas** mostra o conjunto. Agências vinculadas aparecem em azul e lojas sinalizadas em vermelho. **Voltar à simulação** retorna à configuração ou ao resultado existente. A revisão funciona mesmo antes do primeiro cálculo.

O Excel registra a quantidade de gerências atuais/simuladas, a situação de cada gerência, os parâmetros e o limite opcional de troca de sede em linha reta. Referências de capacidade por Gestão aparecem somente nos modos estritos aplicáveis. Se houver suspeitas, inclui a aba **Coordenadas** para revisão e colunas de distâncias com todos os pontos e distâncias consideradas. A aba **Lojas** informa a sinalização e o uso no cálculo. Os cabeçalhos e valores numéricos continuam centralizados.

Resumo antes/depois, resultados por gerente, movimentações de agências, sugestões de sede e comparação geográfica. **Exportar Excel** cria as abas Resumo, Gerentes, Movimentações, Sedes e Lojas, com parâmetros e observações.

No Excel, **Gerentes** tem uma linha por gerência e colunas atuais e simuladas lado a lado para agências, lojas, produção, lojas boas, distâncias e lojas com coordenadas. A identificação e o cabeçalho ficam congelados para facilitar a rolagem horizontal. **Resumo** também informa as quantidades atuais e simuladas de gerentes, agências e lojas participantes. Contagens são exibidas sem casas decimais.

Na aba **Mapa**, a comparação usa a base geográfica Mapbox em toda a largura da janela, com zoom e arraste. **Comparar mudanças** mostra agências transferidas e as afetadas por mudança de sede. Ao selecionar uma agência, somente suas ligações são desenhadas: atual em laranja tracejado e proposta em azul contínuo. O painel informa responsáveis, distância média antes/depois e quantidade de lojas. As distâncias são da sede às lojas; as linhas do mapa ligam a sede à agência.

Há filtro por gerência, pesquisa por agência ou responsável, lista paginada de 20 registros e opção para exibir as lojas da agência. **Carteira atual** e **Proposta simulada** usam as cores das gerências; o filtro considera a carteira correspondente ao modo escolhido. **Visão geral** afasta o mapa e remove as ligações individuais. Coordenadas ausentes são informadas sem inventar posições; sedes coincidentes são identificadas. O botão **Detalhar gerência proposta** abre o modo foco.

Na aba **Gerentes**, a visão de gestão agrupa Carteira, Produção e Distâncias, com variações explícitas, busca, ordenação e filtros por tipo de mudança. A identidade da gerência permanece fixa na rolagem horizontal; em telas pequenas, a comparação se adapta a cartões.

Ao clicar no nome da gerência, a janela inteira entra em **modo foco**: os filtros gerais são substituídos por indicadores e navegação da carteira. A sequência é **Gerência → Agência → Loja**, com atalhos para voltar a cada nível. As agências são classificadas como recebidas, cedidas ou mantidas. A lista de lojas tem busca, filtro de lojas boas e páginas de 25 registros; o detalhe mostra a produção mensal média, as distâncias e os critérios P75 selecionados.

**Ver gerência no mapa** abre a prévia apenas da gerência em foco. As buscas da visão de gestão são preservadas ao retornar do detalhamento.

**Visualizar no mapa** abre a prévia temporária no mapa principal e minimiza a lista de gerências. O controle **Visualização** alterna entre **Atual**, **Proposta** e **Comparar**, preservando a câmera. As duas primeiras opções exibem os respectivos vínculos, contornos e sedes. **Comparar** reúne as duas carteiras do escopo selecionado, sem duplicar pontos de negócio; contornos laranja e azul destacam as transferências, e sedes mantidas aparecem uma vez em roxo. Sedes movidas são exibidas nas posições reais de antes e depois. Lojas e agências conservam suas coordenadas.

**Ligações às agências** é opcional e começa desligada. **Gerências** reabre a lista com o mesmo controle de visualização. **Encerrar prévia** restaura a carteira, a seleção e a opção de pontos anteriores. Alterar os filtros encerra a prévia. A operação continua sem gravar vínculos.

**Organizar gerentes** é uma segunda etapa, que agrupa os gerentes mantidos em K carteiras de Gestão ou Comercial III, preservando as agências, lojas, produção e sedes já simuladas. O botão **Exportar Excel das carteiras** gera Resumo, Carteiras executivas, Gerentes por carteira, Estados - sedes e Estados - operação. A organização prioriza vizinhança geográfica e ajusta cargas; não garante igualdade de lojas nem o ótimo global. Cada nível é um estudo independente.

**Explorar estados** separa a leitura por UF da sede do gerente da leitura por UF cadastrada da operação. Fechar os detalhes por X ou Esc preserva a prévia do mapa e seus filtros. **Voltar à simulação** e **Encerrar prévia** têm propósitos distintos. A camada de agências começa desabilitada nas ações da jornada; as lojas são os pontos habilitados por padrão.

A simulação não possui operação de gravação de carteira. O endpoint de preparação é `GET /api/map/territorios-atuacao/simulacao`; é necessário reiniciar a API após instalar esta alteração.

## Verificação

- `npm run test:territory-markers`: regras, conservação dos totais, distâncias, prévia e Excel.
- `npm run test:territory-production`: equivalência de indicadores, média mensal, escolha de cache/fonte por competência, acesso e regressões do mapa.
- `npm run validate:territory-production`: comparação com o serviço do mapa e com a base materializada no SQL real.
- `node --experimental-strip-types scripts/validate-territory-simulation.mjs`: SQL real, autorização e limites. Um argumento numérico define o máximo de participantes (padrão: 8).
- `npm run test:territory-ui`: janela real, Worker, erros, exportação, prévia/restauração no Mapbox e telas de 320 a 1440 px. Aceita o caminho do módulo Playwright como primeiro argumento.
