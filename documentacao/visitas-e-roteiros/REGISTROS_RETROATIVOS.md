# Registros retroativos

Em **Visitas e Roteiros**, o GC pode usar **Registrar histórico** ou a aba
**Registros retroativos**. Pode registrar uma visita avulsa ou um roteiro de
até 50 paradas em um único dia anterior a hoje, considerando Brasília.
Cada parada deve estar realizada (com relato) ou não realizada (com motivo).
Horários, produtos e resultado comercial são opcionais e declarados pelo GC.

O próprio GC pode corrigir o registro. Todas as versões permanecem na auditoria.
Superiores e administradores consultam conforme o escopo, sem permissão de escrita.
As lojas selecionadas são validadas contra a carteira atual e não podem estar
encerradas. A consulta do histórico do GC continua disponível se sua carteira mudar;
uma correção exige que as lojas ainda estejam autorizadas na carteira atual.

## Banco e implantação

1. Aplicar `create_table/08_registros_historicos.sql` **primeiro no SQL Server de
   homologação**, no banco `TESTE`. O script é aditivo e pode ser executado novamente.
   Requer os roteiros existentes (`ROTEIROS_MAPA` / `ROTEIRO_PARADAS_MAPA`) e as fontes
   comerciais já utilizadas pelo sistema. Não depende de ativar o worker de visitas.
2. Publicar API e frontend juntos após a migração. Nenhuma variável nova é necessária.
3. Validar em homologação criação, consulta por superior, correção, duplicidade,
   envio repetido e duas correções concorrentes, usando contas/lojas de teste.
4. Verificar que a operação escreveu apenas nas três tabelas `REGISTROS_HISTORICOS*`;
   notificações, outbox, indicadores operacionais e produtos acompanhados não mudam.
5. Em caso de reversão, reverter a aplicação e preservar as tabelas para não perder
   registros e auditoria. Não executar os scripts antigos que recriam tabelas.

A migração não é executada automaticamente pelo servidor. A aplicação em banco real
deve usar uma conexão confirmada como homologação; os testes locais não a substituem.

## API

- `GET /api/registros-historicos?from=YYYY-MM-DD&to=YYYY-MM-DD&status=REALIZADA&ownerCode=1234567&offset=0`:
  período padrão de 90 dias, filtros opcionais de situação e GC, páginas de 30 registros.
  Retorna `items`, `nextOffset` e `metrics` (`records`, `completed`, `notCompleted`).
  As métricas contam **todas as paradas correspondentes aos filtros**, não só a página.
- `GET /api/registros-historicos/:id`: registro completo, `audit` com versões e ETag.
- `POST /api/registros-historicos`: exige `Idempotency-Key` (8–100 caracteres).
- `PUT /api/registros-historicos/:id`: exige `If-Match: "<versão>"`; substitui os campos
  editáveis, mantendo autor, lançamento e versões anteriores.

Exemplo de corpo de criação/atualização:

```json
{
  "type": "VISITA",
  "date": "2026-08-14",
  "name": "Visita avulsa",
  "stops": [{
    "storeKey": "123",
    "status": "REALIZADA",
    "notes": "Apresentei os produtos ao responsável.",
    "startedAt": null,
    "endedAt": null,
    "products": [],
    "commercialResult": null
  }],
  "confirmedDuplicates": false
}
```

Para `ROTEIRO`, `name` é obrigatório. A ordem do array define a ordem das paradas;
nomes das lojas são obtidos no servidor. Na não realização, usar `reason`, com
`justification` obrigatório para `OUTRO`. Horários opcionais são `HH:mm`, no dia
informado em Brasília; não são convertidos em check-in ou timestamps de presença.

O servidor deriva responsável e autor da sessão; rejeita campos de autoria do cliente.
O armazenamento da resposta de criação, das paradas e da auditoria é atômico.
Repetir a mesma chave e conteúdo devolve a resposta original (`Idempotency-Replayed`).
Reutilizar a chave com outro corpo retorna 409. Atualizações usam bloqueio transacional
e versão; uma versão desatualizada retorna `HISTORICAL_VERSION_CONFLICT`.

Duplicidades entre histórico, roteiros operacionais e paradas do próprio formulário
retornam 409 `HISTORICAL_DUPLICATES`, com referências consultáveis em `errors`.
O usuário revisa e confirma explicitamente `confirmedDuplicates: true` para gravar.
Essa confirmação fica na auditoria. Nenhuma visita existente é concluída ou alterada.

## Validação local

`npm test` inclui domínio, permissões, filtros, idempotência, concorrência e rollback
com repositório transacional em memória, além das validações do formulário.
`npm run build` valida o pacote de produção.

`npm run test:historical-sql` usa a conexão existente em `server/db/sqlServer.js` e
valida as consultas e gravações reais **dentro de uma transação sempre revertida**.
Requer a migração aplicada e uma loja ativa na carteira de um GC. Não deixa dados
de teste nas tabelas. A aplicação da migração é uma operação separada.

`npm run test:historical-ui` exige Playwright disponível. Opcionalmente, passe após
`--` o caminho absoluto de `playwright/index.mjs` de um runtime instalado. O teste
abre uma página isolada com as telas reais e respostas de API simuladas, verifica
desktop/celular e guarda capturas em `.historical-ui.local` (ignorado pelo Git).
Ele não autentica usuários reais nem grava no banco.
