# Agências INSS: coleta, bases SQL e mapa

A aplicação lê os pontos de uma versão publicada no SQL Server. O coletor é um
processo independente: o navegador nunca consulta o site do INSS. Esta entrega
não cria agendamento, serviço do Windows ou tarefa do SQL Agent.

## Fluxo das bases

```text
Catálogo mensal oficial INSS (arquivo XLSX)
  → TESTE..TB_INSS_CATALOGO_UNIDADE
  → municípios únicos em TESTE..TB_INSS_CONSULTA_MUNICIPIO
  → consultas públicas sequenciais ao localizador Meu INSS
  → pontos validados em TESTE..TB_INSS_AGENCIA_VERSAO
  → publicação atômica da carga em TESTE..TB_INSS_CARGA
  → TESTE..VW_INSS_AGENCIAS_MAPA
  → GET /api/map/inss (autenticado)
  → botão AG / Agências INSS
```

Todos os objetos estão em `TESTE.dbo`, com prefixo INSS. Agências bancárias,
lojas, produção e vínculos comerciais existentes não são atualizados pela coleta.

| Arquivo na pasta `create_table` | Uso |
| --- | --- |
| `13_inss_base.sql` | Tabelas, restrições, índices, visão publicada e papéis de acesso. Aditivo e idempotente. |
| `14_inss_operacao.sql` | Procedimentos de reserva, início/retomada, gravação, publicação, status e rollback. |
| `15_inss_validacao.sql` | Conferência somente de leitura, totais por UF e pendências. |
| `16_inss_api.sql` | Procedimento que entrega a versão publicada à aplicação. |
| `17_inss_teste_transacional.sql` | Testes de carga incompleta, retomada, publicação e rollback. Usa transações desfeitas, após primeira publicação. |
| `18_inss_qualidade.sql` | Lista unidades sem ponto, vínculos IBGE pendentes e unidades adicionais encontradas no localizador. |

As instruções SQL de criação e operação estão nesses arquivos; o JavaScript
chama os procedimentos, sem manter uma segunda definição de tabelas ou operações.

## Executar o coletor

Requer Node.js 22 ou superior, internet HTTPS para as fontes oficiais e acesso
TCP ao SQL Server. Instalar as dependências próprias do coletor:

```powershell
rtk proxy npm ci --prefix jobs/inss --ignore-scripts
```

Copiar `jobs/inss/coletor.env.example` para um arquivo privado fora do controle
de versão e preencher os campos. A senha não tem valor padrão. A conexão deve
apontar explicitamente para `TESTE`. Para SQL local com certificado próprio,
configurar conscientemente as opções de criptografia/certificado; o exemplo
usa criptografia e validação do certificado.

```powershell
rtk proxy node jobs/inss/cli.mjs install --env "C:\INSS\coletor.env"
rtk proxy node jobs/inss/cli.mjs sync --env "C:\INSS\coletor.env"
rtk proxy node jobs/inss/cli.mjs status --env "C:\INSS\coletor.env"
rtk proxy node jobs/inss/cli.mjs validate --env "C:\INSS\coletor.env"
rtk proxy node jobs/inss/cli.mjs rollback --run-id 1 --env "C:\INSS\admin.env"
```

`rtk proxy` é a convenção deste repositório. Em outra máquina, executar diretamente
`node` e `npm` também funciona. O programa não precisa do frontend ou de servidor
web iniciado. Caminhos de arquivos SQL são resolvidos pela localização do módulo,
não pelo diretório atual. `--sql-dir` permite indicar outra pasta de scripts.

O `install` aplica 13, 14 e 16. O `validate` executa o 15. O 17 é executado pelo
validador do projeto, não por atualizações normais. O rollback aceita apenas
versões efetivamente publicadas antes e não apaga seu histórico.

## Permissões e transferência para outra máquina

- Instalação: credencial de implantação com permissão para criar os objetos em TESTE.
- Coleta: usuário associado ao papel `inss_coleta` em TESTE. A publicação também
  lê `ibge.dbo.IBGE_POP`; o login precisa de usuário mapeado e SELECT nessa tabela
  no banco `ibge`. O coletor não grava na referência IBGE.
- Aplicação: papel `inss_leitura`, que permite ler a visão e executar os
  procedimentos de mapa/status. Nenhuma permissão de escrita INSS é necessária.
- Rollback: reservado ao administrador/implantação; não é concedido aos dois papéis.

Transferir as pastas `jobs/inss` e `create_table`, preservando a estrutura relativa,
instalar as dependências e configurar um arquivo privado de conexão. Outra opção
é usar `--sql-dir` com caminho absoluto. Não copiar `node_modules`, senhas ou a
configuração privada deste computador.

Na nova máquina, testar primeiro `status`. Acesso remoto depende do endereço,
porta, firewall, rede e permissões do SQL Server. O bloqueio é mantido no SQL,
portanto dois computadores não podem coletar simultaneamente. Nenhum agendamento
é necessário para operar os comandos manualmente. Uma automação semanal pode
ser configurada posteriormente pelo responsável pela máquina.

## Segurança da atualização

- Somente GET sem autenticação para hosts oficiais permitidos. Redirecionamentos
  são recusados; timeout de 15 segundos, limites de tamanho e até 2.500 consultas
  por execução. Intervalo de dois segundos, sem paralelismo.
- HTTP 401, 403, 429, falha de rede ou formato incompatível interrompem a execução,
  sem repetição automática. Bloqueios não são contornados.
- O próximo comando `sync` retoma uma carga incompleta de menos de 24 horas
  somente se o hash do catálogo continuar igual. Municípios concluídos não são
  consultados novamente nessa retomada. Fora disso, cria uma carga nova.
- Nenhuma transação SQL permanece aberta durante consultas HTTP. Uma conexão
  dedicada mantém a reserva da sessão; perda ou troca da sessão impede publicação.
- Carga parcial não é publicada. O sistema continua lendo a versão anterior.
- Coordenadas rejeitadas ficam registradas, sem geocodificação por aproximação.
  Em atualizações, pontos anteriores ausentes são conservados e marcados como
  aguardando confirmação. Nenhum desaparecimento inativa uma unidade.
- A publicação exige processamento do catálogo nacional e das 27 UFs. A presença
  no localizador não é considerada confirmação de atividade operacional.
- Cada versão preserva origem, competência, hashes, consultas e datas UTC.
  O histórico de eventos mantém falhas e retomadas. Não há limpeza automática.
- Nomes dos titulares não são persistidos. Popups usam o renderizador escapado
  das agências e texto DOM; não interpretam HTML vindo da fonte. Credenciais não entram nos logs.

## Identificação e qualidade

O identificador do ponto é `inss:<código de oito dígitos>`. Ele não é `COD_AG`
bancário e não deve ser relacionado diretamente à hierarquia comercial.
O código municipal da consulta é previdenciário. A correspondência IBGE só é
preenchida com nome e UF correspondentes a uma única referência; diferenças ou
ambiguidades permanecem pendentes, sem associação por semelhança.

Coordenadas são verificadas numericamente dentro de limites aproximados do
Brasil; isso não comprova a exatidão da posição no terreno. Competência mensal,
data da publicação no aplicativo e última consulta válida são informações
distintas. O total do catálogo, os pontos válidos e as agências ativas também
são conceitos distintos.

## Comportamento do mapa

O botão AG contém “Agências Bradesco” e “Agências INSS”. A seleção inicial é
somente bancária. As duas podem ser exibidas juntas ou individualmente; o botão
principal desliga e religa o conjunto escolhido durante a sessão. O menu abre
por hover/foco, funciona por toque e fecha por Escape ou clique externo. Os menus
de equipe comercial e lojas compartilham o mesmo layout e comportamento; passar o
mouse mostra as opções sem ativar a camada. As seleções são preservadas ao desligar
e religar os controles.

INSS usa **azul**, com todos os pontos individuais em qualquer zoom, sem bolhas
de contagem ou agrupamentos. O rótulo INSS aparece ao aproximar.
Uma falha nessa camada não desliga as bancárias. A fonte do navegador é apenas
o SQL publicado; clicar, mover e ampliar o mapa não acessa o Meu INSS. Todos os
perfis autenticados podem ver a camada nacional, inclusive fora de sua carteira.
Isso não amplia a permissão de acesso a lojas, transações ou produção.

O card INSS reutiliza o modelo compacto das agências, com código/nome, município,
endereço, horário e link do Meu INSS. Última consulta e aviso operacional não são
exibidos no card ou no menu. Os metadados de coleta continuam disponíveis no SQL.

A busca principal também encontra INSS por nome, código, município/UF e endereço,
sem diferenciar acentos, inclusive com a camada desligada. Exemplos:
`INSS Aquidauana`, `06001010` e `dois corregos`. Os resultados têm ícone, nome e
selo INSS azuis. Ao selecionar, a camada é habilitada, a câmera aproxima a unidade
até destacar a unidade e abre o card compacto. Repetir a seleção
reabre o card. A busca carrega a base SQL em cache a partir de dois caracteres;
não consulta o site do INSS. Indisponibilidade dessa base não bloqueia os demais
tipos de resultado.

## Verificações

```powershell
rtk proxy npm test --prefix jobs/inss
rtk proxy node scripts/validate-inss.mjs
rtk proxy node scripts/test-inss-ui.mjs "C:\caminho\playwright\index.mjs"
```

O validador SQL/API exige uma carga publicada, executa os testes transacionais
com rollback e verifica acesso autenticado em todos os perfis. Salva o resultado
em `tmp/inss-validation-report.local.json`. O teste visual usa a aplicação e
Mapbox/WebGL reais com respostas HTTP controladas, sem gravar no SQL. Confere
seleção das camadas, popup, cache, estilo, largura de 320px e falha/recuperação.

Adicionar `--sql` após o caminho do Playwright executa a mesma jornada usando
a API autenticada INSS e a versão SQL efetivamente publicada. As demais APIs
e o mapa base continuam controlados para isolar a verificação do INSS.

## Evolução futura

Identidade INSS, município IBGE validado, coordenadas e versão publicada permitem
análises por município e proximidade de lojas. A futura análise por raio deverá
declarar distância em linha reta, eliminar duplicidade no total consolidado e
aplicar as permissões comerciais antes de retornar lojas ou transações.

## Resultado da carga inicial — 07/12/2026

Versão publicada: carga 1, às `2026-12-07T10:46:27.459Z`, catálogo de novembro
de 2026. Os 1.434 municípios previdenciários foram consultados nas 27 UFs.

| Verificação | Resultado |
| --- | ---: |
| Unidades no catálogo mensal | 1.586 |
| Pontos publicados com coordenadas válidas | 1.544 |
| Unidades do catálogo com ponto válido | 1.542 |
| Unidades adicionais retornadas pelo localizador | 2 |
| Unidades do catálogo sem ponto válido nesta carga | 44 |
| Rejeições de nome/coordenadas | 8 |
| Unidades do catálogo não localizadas nas respostas municipais filtradas | 36 |
| Pontos com correspondência IBGE pendente | 11 |
| Códigos duplicados publicados | 0 |
| Pontos preservados de versão anterior | 0 |

As duas unidades adicionais são INSS Digital Belém (`12001040`) e João Pessoa —
Cidadã (`13001060`). Constam no localizador consultado; isso não confirma
funcionamento presencial nem situação ativa. Os nomes e os códigos das
pendências estão no relatório local de validação e no script 18. Não houve
geocodificação aproximada, associação municipal forçada ou inativação.

A execução real confirmou interrupção por timeout, retomada do progresso salvo
e recusa de uma segunda coleta simultânea. Os dez testes do coletor, quatro
cenários transacionais e acessos API para admin, gerente de área, coordenador
e supervisor passaram. Acesso sem sessão retornou 401. O teste de interface
com API autenticada/SQL reais confirmou os 1.544 pontos, agrupamentos, popup,
seleção conjunta/isolada, recuperação de falha, troca de estilo e tela de 320px.

O build passou. A comparação de tipos com HEAD identificou quatro diagnósticos
anteriores à integração, sem novos erros introduzidos. O `npm audit` do pacote
reportou sete alertas moderados na cadeia de dependências do ExcelJS; não foi
aplicado o downgrade incompatível sugerido automaticamente pelo npm.

O pacote portátil foi extraído em uma pasta de teste, recebeu suas próprias
dependências e executou instalação/status contra o SQL. Nenhuma credencial está
incluída no ZIP. Nenhum agendamento foi criado.
