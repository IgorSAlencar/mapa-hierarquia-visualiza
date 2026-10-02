# Equipe agora

A aba **Equipe** de **Visitas e Roteiros** está disponível para ADMIN, Ger. Gestão e Ger. Comercial III. O painel abre em **Do dia**.
A localização é uma **previsão pela agenda**, atualizada a cada 60 segundos, ao retornar
à janela e após alterações locais de roteiros/visitas. Não representa presença medida.

## Operação

- Gerentes sem visita ou antes da primeira visita aparecem na sede cadastrada em `TB_COORD_SUP`.
- Durante a visita, o ponto usa as coordenadas da parada. A duração vem do roteiro;
  registros antigos sem duração usam 40 minutos.
- Entre visitas, permanece na última loja com indicação de deslocamento previsto.
- Ao terminar a última visita, retorna à sede como previsão.
- Agenda sobreposta, horário inválido ou coordenadas ausentes aparecem como posição
  indisponível na lista. Falhas na atualização preservam o último resultado e mostram
  que os dados estão desatualizados.
- Filtros de gerência, Ger. Comercial III, busca de Ger. Comercial e situação atualizam
  a lista e o mapa. Os contadores respeitam a hierarquia e a busca; cada contador filtra sua situação.
- Cada GC usa o mesmo estilo de marcador da estrutura comercial, sem bolhas de agrupamento.
  GCs em visita recebem aro verde no mapa. O panorama lista as gerências com visitas
  em andamento e permite focar seus GCs em visita.
  Clique no marcador ou na lista para abrir detalhes e acessar o roteiro. Pontos
  coincidentes oferecem todos os gerentes naquele local.
- Minimizar mantém o acompanhamento ativo; mudar de aba ou fechar interrompe as consultas.

## API e dados

`GET /api/roteiros/equipe-agora` exige sessão de gestor. Os filtros opcionais
`chaveGerenciaArea`, `chaveCoordenacao` e `chaveSupervisao` são validados contra o
escopo autorizado no servidor. A interface carrega o escopo autorizado em lote e
aplica filtros localmente, sem o limite de 15 gerentes da comparação de roteiros.

A resposta contém `generatedAt` (UTC), `date`, `timeZone`, `counts` e `items`.
Cada item identifica responsável/supervisão, sede, posição `[longitude, latitude]`
ou `null`, situação (`seat`, `visit`, `travel`, `unavailable`), motivo, visita atual,
próxima visita e identificadores para abrir o roteiro. Os horários `startsAtLocal`
e `endsAtLocal` são civis no fuso informado, sem sufixo UTC.

A consulta usa a versão mais recente de cada roteiro por responsável/data original,
filtra cancelamentos depois de escolher essa versão e inclui o episódio atual de
visitas reagendadas, mesmo quando o roteiro original é de outra data. Respeita a
flag existente `VISITS_TREATMENT_ENABLED`; quando desligada, lê as paradas legadas.
Não há migração de banco, nova tabela, worker ou cadastro de polos.

## Validação

- `npm run test:team-now`: domínio, consulta com banco simulado e agrupamento de pontos.
- `npm run test:team-now-sql`: somente leitura do banco configurado, valida os três
  perfis gestores, autenticação HTTP, filtros, modo legado e tratativas.
- `npm run test:team-now-ui -- <caminho-opcional-playwright/index.mjs>`: navegador com
  API simulada e camada Mapbox real, incluindo marcadores sem cluster e seleção de pontos coincidentes,
  atualização automática, falhas, cancelamento de requisições e troca de abas.
- `npm test` inclui os testes unitários da feature; `npm run build` verifica o bundle.

Os testes de interface salvam capturas em `.team-now-ui.local/` (ignorado pelo Git).
