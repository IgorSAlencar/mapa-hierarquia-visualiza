# Planejamento dos roteiros da equipe

Disponível em **Navegar → Roteiros da equipe** e no atalho da abertura de
**Montar meu roteiro**, para Gerente Comercial III (`coordenador`), Gerente de
Gestão (`gerente_area`) e administrador. O fluxo individual continua disponível.

## Operação

- A lista de gerentes vem de `/api/roteiros/responsaveis`, respeitando o escopo
  autenticado. Busca por nome, funcional ou supervisão, filtro por GC III e
  filtro por situação não apagam o planejamento nem a seleção.
- A agenda comum define data e saída, sem limite de término ou desvio máximo. Alterá-la
  invalida os cálculos e recalcula as linhas preenchidas. Após uma tentativa de
  salvamento, ela fica bloqueada para preservar o conteúdo de uma repetição.
- Cada linha aceita origem por agência, loja ou endereço; destino por agência,
  município, endereço ou raio. Ao completar o percurso, a sugestão é calculada
  automaticamente, com no máximo dois gerentes em cálculo simultâneo.
- As agências, a busca de lojas de origem e as oportunidades são consultadas
  com a `chaveSupervisao` do gerente da linha. A revisão só oferece lojas desse
  mesmo recorte. A identificação mostra nome, região e nome da coordenação.
- Origem e destino carregam as carteiras das agências correspondentes e as
  lojas até 20 km do percurso viário, como na jornada individual. A carteira
  da agência pode incluir lojas fora desse corredor; duplicatas são removidas.
  O modo por raio mantém seu limite geográfico.
- O resultado mostra lojas, distância, duração e situação. **Ver e editar**
  permite buscar, adicionar, remover e reordenar até 12 lojas. Aplicar alterações
  recalcula por estrada e atualiza os horários antes de liberar o salvamento.
- **Ver no mapa** recolhe a tabela e abre uma revisão lateral no mapa principal,
  com origem, destino e percurso viário acima do mapa-base. As lojas reutilizam
  os marcadores padrão, incluindo hover e card de detalhes ao clicar. As lojas
  selecionadas usam a camada laranja do planejador individual, com numeração;
  início e fim ficam azuis. Lojas próximas usam o cinza do corredor da jornada,
  e os mesmos indicadores de prioridade aparecem acima dos marcadores. A ordem
  também é exibida na lista lateral. As lojas próximas ficam sempre visíveis,
  usando as demais oportunidades da base do gerente no recorte consultado.
  Essas lojas usam a camada temporária do planejador: abrir a prévia não ativa
  nem altera o botão geral **Mostrar lojas**, e não há botão adicional para
  habilitar lojas próximas. As lojas das agências preservam a identificação
  de origem/destino da jornada individual.
  É possível clicar nas lojas, buscar, incluir, retirar e reordenar as visitas.
  A prévia recalcula o percurso; **Aplicar e voltar à tabela** atualiza somente
  o rascunho. Voltar com mudanças pede confirmação de descarte. Busca, filtros
  e planejamento dos demais gerentes são preservados. No celular, a revisão
  ocupa até metade do mapa e pode ser recolhida.
- **Confirmar e salvar** inclui todas as linhas selecionadas, inclusive fora do
  filtro atual (indicado no rodapé). Linhas incompletas selecionadas bloqueiam a
  confirmação. Cada sucesso permanece identificado na tabela; uma nova tentativa
  envia apenas as pendências.
- **Ver roteiros salvos** abre o fluxo existente de Visitas e Roteiros. Ao sair
  com linhas não salvas, o painel pede confirmação de descarte.

## Regras e integração

`routePlannerModel.ts` compartilha com o planejador individual a conversão dos
indicadores, montagem das paradas, horários e enriquecimento viário.
`plannerRouteScope.ts` compartilha o corredor e o cálculo de proximidade;
`plannerMarkerStyle.ts` centraliza a paleta dos marcadores selecionados.
`teamRoutePlanning.ts` usa `suggestRoute` com `constraints: 'none'`, sem teto de
agenda ou desvio, e estima 40 minutos por visita. O planejador individual mantém
seus limites de agenda, margem e desvio. Lojas encerradas, sem chave ou com indicadores incompletos não entram
nas oportunidades; uma loja usada como origem não vira uma visita sugerida.
No planejamento por raio, a lista de edição também respeita o raio.

A prioridade **Lojas sem visita** informa que o histórico está indisponível e
permite seleção manual, seguindo a limitação já existente no motor de sugestões.
Uma falha viária nunca torna um roteiro aproximado apto ao salvamento.
Resultados de cálculos substituídos são descartados.

O salvamento usa `saveRouteVersion` e `/api/roteiros`, mantendo validação do
responsável e das lojas no servidor, criação das visitas, histórico e notificações
conforme a configuração existente. Cada linha conserva uma chave de idempotência
ao repetir uma tentativa. Não há transação única para o lote: sucessos e erros
são apresentados por gerente. Nenhuma tabela, migração ou contrato de API novo.

## Verificação

- `npm run test:team-routes`: regras de acesso, datas, elegibilidade, raio,
  cancelamento, cálculo, edição e testes existentes de sugestões e atribuição.
- `npm run test:team-routes-ui -- <caminho/opcional/playwright/index.mjs>`:
  navegador com APIs simuladas, sem gravação no banco. Verifica perfis, atalho,
  cálculo automático, edição, filtros, desktop/celular, falha parcial, repetição
  idempotente e encaminhamento para visitas. Capturas em `.team-route-ui.local`.
  A revisão usa Mapbox real com estilo local, verificando clique no mapa,
  escopo, numeração, edição, limpeza das camadas e restauração do contexto.
- `npm run build` e ESLint dos arquivos envolvidos.

O teste de interface usa o painel real em um harness React. Não substitui a
homologação autenticada com os dados e integrações de produção.
