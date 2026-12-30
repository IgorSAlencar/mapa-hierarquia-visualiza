# Gestão de equipe

## Acesso e experiência

O ícone de usuário ao lado do nome, no cabeçalho do mapa, abre `/equipe`.
A página é independente do mapa e segue o vermelho Bradesco `#CC092F`, branco
e cinzas da guideline do projeto, com cores secundárias para as situações.

- **Visão geral:** totais por pessoa e seleção compacta de regiões de Ger. Gestão
  e Ger. Comercial III, com quantidade de pessoas e indicação de ausências.
  Ao selecionar um Ger. Comercial III, a tabela detalha sua equipe diretamente,
  sem cartões individuais de Ger. Comercial.
- **Administradores** abre ao clicar no avatar de uma conta administradora,
  no rodapé da barra lateral ou no topo da página pelo celular. A lista permite
  buscar por nome, funcional ou e-mail. Para conceder acesso, selecione
  **Adicionar administrador**, informe o código funcional e clique em
  **Consultar**. Se a funcional não existir no MESU, o formulário se expande
  para preencher o nome completo e, opcionalmente, o e-mail. Confira a pessoa
  antes de clicar em **Confirmar cadastro**.
  O perfil passa a valer no próximo login. A opção **Minha jornada e agência sede**
  aparece no rodapé do painel quando o administrador possui vínculo gerencial
  ativo. Para os demais perfis, o avatar continua abrindo a jornada diretamente.
  Para revogar o acesso de outra pessoa, clique em **Remover**, confira os dados
  e confirme em **Remover acesso**. É possível cancelar antes da confirmação.
- A tabela da **Visão geral** reúne a listagem da equipe com pesquisa por nome,
  matrícula ou região, filtros de cargo/situação e paginação. A região aparece
  abaixo do nome, sem repetir cargo e funcional ou manter uma coluna de região
  duplicada. Para administradores, a hierarquia superior usa linhas compactas de
  **Gestão** e **GC III** com o nome da região correspondente; o nome do responsável
  e os detalhes aparecem ao passar o mouse ou focar cada linha. Não há aba separada Minha equipe.
- **Jornada do funcionário** abre pela lista ou pelo organograma nos três níveis
  de gestão. Exibe os dados do funcionário, a agência sede, a situação e o
  histórico de acompanhamento. As ações de alteração de sede e de gestão dos
  registros seguem as permissões do vínculo. Em telas pequenas, role o conteúdo
  para ver o histórico abaixo dos dados do funcionário.
  A consulta individual busca o e-mail pelo vínculo e lê as datas de admissão
  e início no departamento, o celular e o endereço em `MESU..FUNCIONARIOS`
  pelo `COD_FUNC`. Esses dados ficam em `profile` na resposta individual e não
  integram a listagem ou a exportação. Para preparar os dados fictícios de teste
  local, use `create_table/23_funcionarios_local.sql` e depois
  `create_table/24_contatos_funcionarios_local.sql`.
- **Organograma:** abre uma tela dedicada, ocupando toda a janela, com a
  estrutura de Ger. Gestão → Ger. Comercial III → Ger. Comercial, o botão
  **Voltar** e os controles de exibição. A entrada mostra uma linha de cartões
  de Ger. Gestão e outra de Ger. Comercial III, ligadas conforme a hierarquia,
  em tamanho legível (100%), com rolagem horizontal. Os supervisores ficam ocultos
  nessa visão inicial. Clicar na faixa vermelha acima do cartão abre somente o
  organograma daquela gestão ou daquele Ger. Comercial III, com seus ramos
  expandidos, rolagem interna e sem paginação. O clique no cartão da pessoa abre
  a jornada. **Voltar** percorre as seleções anteriores antes de sair do organograma.
  A seleção respeita o escopo autorizado da API. Os filtros de nome, cargo e
  situação da lista não ocultam pessoas nesta visão. **Voltar** restaura a visão
  anterior e seus filtros. Os cartões têm uma cápsula branca mais baixa que o
  avatar circular com iniciais e arco vermelho, que sobressai acima e abaixo.
  A faixa sob o nome exibe o cargo dos gestores e a região dos gerentes comerciais
  (supervisores). A situação e as datas ficam abaixo da cápsula. Selecionar uma
  pessoa abre a mesma jornada individual, respeitando suas permissões de consulta
  e atualização. Vínculos superiores indisponíveis recebem um marcador estrutural,
  sem inferir nomes, situações ou vagas.
  Cada equipe distribui seus gerentes em até **quatro colunas** de cartões,
  mantendo a ligação com o gestor. **Ocultar situações** remove da exibição os
  estados, períodos e retornos; **Mostrar situações** os restaura. A jornada
  individual continua disponível. O organograma da região inicia ajustado à tela e oferece
  zoom de 15% a 200%, botões de aumentar/diminuir, clique no percentual para 100%,
  **Ajustar à tela** e zoom com a **rolagem do mouse**, sem Ctrl, no ponto do cursor. Arrastar o
  fundo move a estrutura nos dois eixos; os cartões continuam abrindo a jornada
  por clique.
  **Fundo branco / Fundo pontilhado** alterna o fundo e guarda a preferência neste
  navegador. **Exportar / imprimir** abre uma prévia em A4 ou A3, paisagem ou
  retrato. O JPEG usa 300 dpi (A4 paisagem: 3508 × 2480 pixels; A3 paisagem:
  4961 × 3508), inclusive nos metadados. O PowerPoint preserva cápsulas, círculos,
  arcos, conexões e caixas de texto como elementos editáveis; o fundo pontilhado
  é uma textura de alta resolução. O tamanho físico do slide corresponde ao papel
  escolhido. **Imprimir** prepara uma página com esse mesmo enquadramento e abre
  o diálogo nativo do navegador. **PDF** baixa diretamente um documento de uma
  página em A4/A3, em alta resolução (300 dpi), sem precisar do diálogo de impressão.
  As saídas incluem toda a hierarquia aberta,
  independentemente do zoom e da posição da tela, respeitando situações ocultas
  e o fundo escolhido; controles de navegação não entram na saída.
- **Vínculos anteriores:** passagens encerradas, preservadas após a troca do
  responsável na estrutura comercial.
- **Acompanhar:** situação, períodos, retorno e histórico individual.
- **Excluir registro:** ação do gestor autorizado, com confirmação do período
  selecionado. Remove fisicamente a situação e seu eventual cancelamento na
  mesma transação, recalcula a situação e atualiza histórico, lista e totais.
  Pode remover registros já cancelados. Voltar na confirmação preserva o registro.
- A coluna **Região** utiliza a descrição atual da MESU correspondente ao nível:
  `DESC_SUPERVISAO`, `DESC_COORDENACAO` ou `DESC_GERENCIA_AREA`. A descrição
  registrada no vínculo só é usada como fallback quando a fonte não contém mais
  aquela relação. No perfil administrador, **Hierarquia superior** mostra os
  responsáveis encontrados em Ger. Gestão e Ger. Comercial III, com os nomes
  vindos das tabelas comerciais. Não é inferida uma relação regional superior
  que a MESU não fornece.
- **Atualizar situação:** registro direto pelo gestor autorizado. Esta versão
  não implementa solicitação/aprovação de férias: não há etapas de aprovação
  fictícias na jornada.

## Atualização automática

O painel não possui botão de recarregar a tabela. Depois de salvar ou cancelar,
a resposta confirmada pela API é aplicada imediatamente à lista e aos totais,
sem aguardar outra consulta. A aplicação reconcilia os dados em segundo plano,
também ao voltar à janela e a cada 60 segundos enquanto ela estiver visível.
Uma falha de sincronização em segundo plano mantém os dados já carregados e
informa discretamente que haverá uma nova tentativa automática.
Falhas ao salvar continuam sendo apresentadas no formulário; não há confirmação
antecipada de uma operação que ainda não foi gravada.

## Exportação Excel

**Exportar Excel** permite escolher o ano do calendário. O arquivo respeita
visão atual, hierarquia, pesquisa, situação e cargo, incluindo todas as páginas
dos resultados. O endpoint de exportação aplica o mesmo escopo autenticado das
consultas e não aceita um escopo fornecido pelo cliente.

O arquivo `.xlsx` contém:

1. **Calendário de férias:** os 12 meses, com pessoa e região à esquerda e os
   dias nas colunas. Blocos coloridos identificam as férias de cada pessoa,
   dividindo corretamente períodos que atravessam meses ou anos. Fins de semana
   ficam em cinza. Períodos curtos usam `F`, identificados pela pessoa na linha.
2. **Equipe:** todos os vínculos filtrados, cargos, região, situação, datas,
   períodos indeterminados e observações. Para administradores, inclui também
   os superiores disponíveis.
3. **Registros:** situações, programações e cancelamentos das pessoas
   selecionadas, com autor, datas UTC e motivo do cancelamento. Na visão de
   vínculos anteriores, os registros são limitados aos vínculos selecionados.

O calendário considera cancelamentos e a mesma precedência de início/revisão
do painel: um retorno antecipado ou outra situação interrompe o bloco anterior.
Férias sem previsão continuam em aberto e são desenhadas até o fim do ano
selecionado, com legenda explícita; isso não cria uma data de término.

Datas são valores nativos do Excel, com formato brasileiro, e as tabelas têm
filtros e cabeçalhos congelados. A geração usa o ExcelJS já adotado pelo projeto,
carregado somente ao exportar. O arquivo é uma fotografia dos dados no momento
da exportação; alterações nele não gravam informações na aplicação nem
recalculam os blocos do calendário.

## Fontes e identidade

Não foi criado um novo banco para o funcionamento da aplicação. O módulo usa
o banco SQL Server existente **TESTE**, com quatro tabelas novas e uma procedure.

As fontes atuais continuam sendo:

| Fonte | Papel |
| --- | --- |
| `TESTE.dbo.TB_COORD_SUP` | Gerente Comercial, nível 3 |
| `TESTE.dbo.TB_COORD_COORDENADOR` | Gerente Comercial III, nível 4 |
| `TESTE.dbo.TB_COORD_GA` | Gestão de área, nível 5 |
| `MESU..CONS_DISTRIBUICAO_ENTIDADES` | Relação gestão → coordenação → supervisão/região |
| `MESU..TB_DIA_UTIL` | Calendário corporativo para calcular o retorno após o fim |

A matrícula (`COD_FUNC`) identifica a pessoa. Uma carteira não identifica uma
pessoa: quando seu responsável muda, o vínculo anterior é encerrado e um novo
vínculo é criado. O sucessor não recebe as situações nem o histórico do anterior.
Se a mesma pessoa retornar à hierarquia, sua matrícula e seus registros continuam
existindo, com um novo vínculo para a nova passagem. Não alterar/reutilizar uma
matrícula para cadastrar outra pessoa.

## Modelo SQL

O código completo de implantação está em
[`create_table/10_gestao_equipe.sql`](../create_table/10_gestao_equipe.sql).

| Objeto | Conteúdo |
| --- | --- |
| `TB_EQUIPE_FUNCIONARIO` | Matrícula, nome atual, criação UTC e versão para concorrência |
| `TB_EQUIPE_VINCULO` | UUID, matrícula, cargo, carteira, chaves da hierarquia, nome/descrição registrados, início/fim observados UTC |
| `TB_EQUIPE_SITUACAO` | UUID, funcionário e vínculo de origem, situação, início/fim/retorno, observação, autor e registro UTC |
| `TB_EQUIPE_CANCELAMENTO` | Situação original, motivo, autor e instante UTC do cancelamento |
| `SP_EQUIPE_SINCRONIZAR` | Reconcilia funcionários/vínculos com as fontes atuais, preservando os registros anteriores |

A sincronização ocorre antes das consultas e gravações do módulo. A primeira
execução cria o retrato atual. As seguintes encerram vínculos que desapareceram
ou mudaram de hierarquia e abrem novos vínculos. A procedure usa transação e
`sp_getapplock` para serializar a reconciliação. Uma fonte inteiramente vazia não
encerra todos os vínculos por engano: nesse caso a operação é interrompida.

**Limite histórico:** início/fim do vínculo são datas de observação da fonte,
não datas de admissão, demissão ou transferência contratual. Mudanças ocorridas
e desfeitas entre duas sincronizações não podem ser inferidas. Para capturar
trocas mesmo sem acesso ao painel, agendar `EXEC TESTE.dbo.SP_EQUIPE_SINCRONIZAR`
no processo corporativo que atualiza as fontes, depois da atualização completa.
A aplicação não instala jobs SQL Agent automaticamente.

Não há `DROP`, exclusão de funcionários, reatribuição de eventos ou alteração
das tabelas comerciais no script de implantação. A ação **Excluir registro**
usa `DELETE /api/gestao-equipe/:id/situacoes/:eventId`, exige a versão atual
(`If-Match`) e aplica as mesmas permissões de hierarquia da atualização.
Exclui apenas a situação escolhida e seu cancelamento vinculado; os outros
registros e o cadastro do funcionário permanecem intactos. A rota anterior de
cancelamento é mantida para compatibilidade com clientes antigos e conserva
seu comportamento de gravar o cancelamento separadamente.

## Regras de situação

- Situações: `ativo`, `ferias`, `afastado` e `licenca`.
- Datas são `DATE`, em formato ISO `YYYY-MM-DD`; início e fim são inclusivos.
  Referência operacional: dia corrente em `America/Sao_Paulo`.
- Instantes de auditoria/vínculo são `DATETIME2(3)` UTC.
- Férias, afastamento e licença aceitam **Período indeterminado**: apenas o
  início é obrigatório, com fim e retorno nulos. A interface oculta o campo Fim
  ao marcar a opção, e permite informar o fim posteriormente.
  No formulário, períodos determinados usam início e fim ou, em férias,
  início e quantidade de dias úteis.
  A API exige `indefinite: true` para férias sem fim/retorno e rejeita
  a combinação dessa opção com datas de fim/retorno preenchidas.
  Retorno deve ser posterior ao fim e só é aceito com fim informado.
- Sem fim, a ausência permanece vigente até uma atualização posterior; a
  tabela e a jornada exibem **período indeterminado** e retorno **A definir**.
- Em férias, **Definir período das férias** permite escolher **Data de fim**
  ou **Informar dias úteis**, com quantidade inteira de 1 a 365. O início conta
  como primeiro dia se for útil; caso contrário, a contagem começa no próximo
  dia útil. A prévia mostra o fim e o retorno, desconsiderando fins de semana e
  feriados do calendário corporativo. O servidor recalcula ambas as datas na
  gravação usando `businessDays`, sem confiar no fim enviado pelo cliente.
  Não é necessário escolher uma data final nesse modo. O calendário precisa
  cobrir todos os dias entre o início e o retorno; cobertura incompleta bloqueia
  a operação com `422 TEAM_BUSINESS_CALENDAR_UNAVAILABLE`.
- O retorno é uma informação
  calculada, sem campo editável: primeiro dia posterior ao fim com
  `QT_DIAS_UTEIS_MES > 0` em `MESU..TB_DIA_UTIL`, excluindo também sábados e
  domingos independentemente da configuração de `DATEFIRST` do SQL Server.
  Feriados são respeitados conforme cadastrados nesse calendário corporativo.
  A API calcula novamente na gravação e não permite substituir esse resultado
  por uma data de retorno enviada pelo cliente. A contagem do período inclui
  início e fim; o intervalo até o próximo dia útil não aumenta os dias de férias.
- Início e fim usam o calendário em popover das outras jornadas, com datas
  em `DD/MM/AAAA` e destaque vermelho Bradesco. O fim não pode anteceder o início.
  No acompanhamento individual, clicar no mês/ano abre os 12 meses, com
  navegação de ano e respeito aos limites permitidos para o campo.
  Ao selecionar o fim, a interface consulta uma prévia do retorno. Sem cobertura
  do calendário (fim não cadastrado ou nenhum dia útil nos próximos 31 dias), a
  API retorna `422 TEAM_BUSINESS_CALENDAR_UNAVAILABLE`, sem inventar uma data.
- Situações futuras são programadas e não alteram a situação de hoje.
- Entre registros não cancelados já iniciados, prevalece a maior data de início;
  em uma mesma data, prevalece a revisão mais recente do funcionário (mesmo se
  os timestamps coincidirem). Um registro expirado
  resolve para ativo, sem reativar um afastamento antigo.
- Sem ausência vigente, a indicação é **Ativo / sem ausência vigente**. Isso
  significa ausência de restrição registrada no painel, não confirmação de ponto,
  presença física ou situação contratual de RH.
- Para antecipar o retorno, registrar ativo na nova data; para desconsiderar uma
  programação ou corrigir um lançamento, cancelar com motivo e registrar novamente.
- Vínculos encerrados são somente consulta; sua situação é calculada na data de
  encerramento, usando registros daquele vínculo. O histórico individual mantém
  os registros acessíveis da pessoa dentro da hierarquia autorizada.
- O histórico detalhado é limitado ao escopo autorizado do gestor. Uma transferência
  para uma hierarquia sem acesso não concede leitura do histórico anterior a esse
  novo gestor. Administradores podem consultar a visão global.

## Permissões e concorrência

Todas as rotas exigem a sessão autenticada existente. A API resolve o escopo
contra os vínculos atuais nas tabelas comerciais, e não aceita um escopo enviado
pelo cliente ou confia exclusivamente nos arrays da sessão.

| Perfil | Consulta | Atualização |
| --- | --- | --- |
| Administrador | Todas as hierarquias | Todos os vínculos atuais |
| Gestão de área | Sua gestão, coordenações e regiões | Coordenações e gerentes comerciais subordinados |
| Gerente Comercial III | Suas coordenações e regiões | Gerentes comerciais subordinados |
| Gerente Comercial | Seu próprio vínculo/histórico autorizado | Somente consulta |

Gestores não alteram sua própria situação, pares ou superiores. Vínculos
encerrados nunca recebem novos registros. Cancelamentos verificam também o
escopo do vínculo que originou a situação.

As mutações exigem `If-Match: "<versão do funcionário>"`. A versão é bloqueada
e incrementada em transação serializável. Uma tela desatualizada recebe `409`
e pode recarregar o histórico antes de tentar novamente. Versão ausente: `428`.
Nome/matrícula do autor vêm da sessão, nunca do formulário.
Uma chave estrangeira composta também impede que uma situação seja vinculada
à matrícula de outra pessoa, mesmo em uma inserção SQL fora da API.

## Cadastro de administradores

O servidor confere o perfil da sessão e a permanência de quem opera em
`TESTE.dbo.users_map` com `ROLE = 'admin'`. A busca por `COD_FUNC` usa
`MESU..FUNCIONARIOS` com as colunas do script local
`create_table/25_identificacao_funcionarios_local.sql`. A confirmação relê
`COD_FUNC`, `NOME_FUNC` e `E_MAIL` e grava esses dados em `COD_FUNC`,
`NOME_FUNC` e `EMAIL_FUNC`. O e-mail pode ser nulo. A API só aceita dados
manuais se a funcional continuar ausente no MESU durante a confirmação.
O cadastro manual grava o acesso em `TESTE.dbo.users_map` com perfil
`admin`, sem criar ou alterar funcionários no MESU. Códigos equivalentes
com zeros à esquerda são tratados como a mesma pessoa, conforme o login.
A inclusão e o registro de quem concedeu o acesso em
`TESTE.dbo.AUTH_LOGS_MAPA` (ação `ADMIN_GRANTED`) ocorrem na mesma transação.
A remoção exclui somente a entrada de administrador em `users_map`, registra
`ADMIN_REVOKED` e encerra as sessões administrativas dessa funcional no servidor.
O cadastro em `MESU..FUNCIONARIOS` e os vínculos da equipe permanecem intactos.
O sistema bloqueia a remoção do próprio acesso.

## API

| Método e rota | Comportamento |
| --- | --- |
| `GET /api/gestao-equipe` | Vínculos atuais autorizados, situação e programações |
| `GET /api/gestao-equipe/administradores` | Lista de administradores |
| `GET /api/gestao-equipe/administradores/funcionario?funcional=1234567` | Consulta antes da concessão de acesso |
| `POST /api/gestao-equipe/administradores` | Cadastro pelo corpo `{"funcional":"1234567"}` |
| `POST /api/gestao-equipe/administradores` (funcional ausente no MESU) | Cadastro manual com `{"funcional":"1234567","manual":{"nome":"Ana Lima","email":"ana@example.test"}}` |
| `DELETE /api/gestao-equipe/administradores/:funcional` | Revoga o acesso administrativo de outra pessoa |
| `GET /api/gestao-equipe?former=true` | Inclui vínculos encerrados autorizados |
| `GET /api/gestao-equipe/exportacao?former=false` | Dados e registros autorizados para exportação |
| `GET /api/gestao-equipe/retorno-previsto?fim=YYYY-MM-DD` | Próximo dia útil do calendário corporativo; exige autenticação |
| `GET /api/gestao-equipe/:vinculoId` | Funcionário, vínculo e histórico autorizado |
| `POST /api/gestao-equipe/:vinculoId/situacoes` | Acrescenta situação com `{status,start,end,returnDate,notes,indefinite?}` |
| `POST /api/gestao-equipe/:vinculoId/situacoes/:eventoId/cancelar` | Cancela com `{reason}`; preserva original |

Sem migração instalada, a API responde `503 TEAM_SETUP_REQUIRED` e a página
mostra a pendência, com opção de tentar novamente. Não há fallback com dados
fictícios, localStorage ou falsa confirmação de gravação.

## Instalação e operação

1. Executar `create_table/10_gestao_equipe.sql` e depois
   `create_table/11_gestao_equipe_periodo_indeterminado.sql` com o login de
   implantação no servidor que já atende a aplicação. Ambos são idempotentes.
   O `11` permite férias com fim/retorno nulos, sem novas tabelas ou colunas,
   substituindo somente a restrição `CK_EQUIPE_FERIAS`. As demais validações
   de datas permanecem. Para uma instalação existente, basta aplicar o `11`.
2. Publicar/reiniciar o backend com a nova rota e publicar o frontend.
3. O login de execução precisa consultar as fontes, executar a procedure e ler/
   gravar as quatro novas tabelas. A sincronização precisa criar tabelas
   temporárias e obter application locks; conceder permissões conforme a
   política de ownership/cross-database do ambiente.
4. Validar os perfis de consulta e atualização antes do uso operacional.

Alternativa pelo Node, usando as configurações SQL já existentes:

```powershell
rtk proxy node scripts/setup-team-management.mjs --apply
rtk proxy node scripts/setup-team-management.mjs
```

O primeiro instala o mesmo arquivo SQL. O segundo apenas consulta contagens.
Nesta implementação o script foi aplicado no banco local `TESTE`, materializando
149 funcionários/vínculos iniciais (132 comerciais, 11 coordenações, 6 gestores),
sem inserir férias, licenças ou afastamentos de demonstração na base real.

Rollback operacional: retornar o frontend/backend à versão anterior; preservar
as tabelas e o histórico. Remoção física de dados não faz parte do rollout.

## Verificação

```powershell
rtk npm run test:team-management
rtk npm run test:team-management-sql
# Opcional: mesmo teste com navegador, usando módulo Playwright e Chromium locais:
rtk npm run test:team-management-sql -- --ui C:/caminho/playwright/index.mjs C:/caminho/chrome.exe
rtk npm run build
```

O teste integrado cria um banco descartável `TESTE_EQUIPE_<pid>_<instante>`,
instala o SQL duas vezes para verificar idempotência, testa as rotas reais,
perfis, persistência, cancelamento, conflito e troca de titular. Usa um adaptador
de módulo apenas no processo de teste para direcionar as consultas qualificadas
ao banco descartável. Ao terminar, fecha as conexões e remove somente esse banco.
Requer permissões para criar/remover banco no servidor de homologação. Não deve
ser executado contra um servidor em que essa operação não seja permitida.

Com `--ui`, valida a página real, drill-down, pesquisa, programação, cancelamento,
recarga e consulta do gerente comercial, além dos tamanhos 1440/1024/800/390/320.
As imagens de evidência ficam em `tmp/team-management-*.png` com dados fictícios
do banco descartável. As situações da base real não são alteradas pelo teste.

Os testes também verificam atualização local com recarga de rede atrasada,
descrições MESU alteradas, visibilidade dos superiores para administradores,
exportação de filtros e de múltiplas páginas, datas nativas do Excel e os blocos
de férias. A exportação usa as tabelas existentes; esta evolução não requer DDL.
