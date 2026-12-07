# Coletor INSS independente

Requer Node.js 22+, internet HTTPS e acesso ao SQL Server. Não depende do frontend,
da API da aplicação ou de processo contínuo. Não cria agendamento.

Preservar a estrutura `jobs/inss` e `create_table` ao copiar para outra máquina.
Os scripts SQL ficam centralizados em `create_table`; não há cópia embutida no JS.

A partir da raiz do pacote extraído:

```powershell
npm ci --prefix jobs/inss --ignore-scripts
node jobs/inss/cli.mjs status --env "C:\INSS\coletor.env"
node jobs/inss/cli.mjs sync --env "C:\INSS\coletor.env"
node jobs/inss/cli.mjs validate --env "C:\INSS\coletor.env"
```

Criar o arquivo privado de conexão a partir de `coletor.env.example`. Não distribuir
senhas junto com o pacote. O banco deve ser explicitamente `TESTE`; os objetos são
`TESTE.dbo.TB_INSS_*`, a visão e os procedimentos correspondentes.

Para instalação inicial ou atualização das definições SQL, usar uma credencial de
implantação e o comando `install`. Atualizações normais usam `sync`. O comando
`rollback --run-id ID` exige administrador e uma versão anteriormente publicada.

O papel `inss_coleta` permite executar os procedimentos de carga em TESTE. O login
também precisa de leitura em `ibge.dbo.IBGE_POP` para a correspondência municipal.
Sem esses acessos, a operação falha e não substitui a versão publicada.

Usar caminhos absolutos para executar de outra pasta. `--sql-dir` pode indicar uma
pasta SQL diferente. A reserva no SQL impede coletas simultâneas entre máquinas.
Interrupções preservam os municípios concluídos para retomada em até 24 horas
com a mesma competência e hash do catálogo.

Consulte [o fluxo completo](../../documentacao/inss-integracao.md). Os validadores
SQL/API e de interface dessa documentação pertencem ao repositório da aplicação;
não são necessários para rodar este coletor independente.
