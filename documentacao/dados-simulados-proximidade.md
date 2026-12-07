# Lojas vinculadas à agência mais próxima

A base simulada local pode ser reorganizada com:

```sh
node scripts/reassign-local-store-agencies.mjs
node scripts/reassign-local-store-agencies.mjs --apply
node --test scripts/lib/storeAgencyProximity.test.mjs
```

O primeiro comando apenas consulta e registra um plano em `tmp/*.local`, fora do Git. O segundo grava o plano. O script recusa servidores de outro computador ou banco padrão diferente de `TESTE`.

Cada loja de `DATALAKE..DL_BRADESCO_EXPRESSO` recebe a agência de `TESTE..TB_COORD_AG_IGOR` mais próxima das suas coordenadas em `TESTE..TB_COORD_BE_IGOR`. A distância usa a fórmula de Haversine, em linha reta sobre a esfera terrestre. São considerados todos os tipos de loja e todas as agências com código positivo e coordenadas válidas, sem limite de lojas, restrição de UF ou distribuição mínima. Empates exatos usam o menor código numérico de agência.

Somente `COD_AG_LOJA` e `NOME_AG` são atualizados. Carteiras de gerentes, hierarquia comercial, indicadores e coordenadas permanecem como estão. Uma loja sem coordenadas válidas mantém seu vínculo. Chaves ausentes ou duplicadas interrompem a execução para evitar vínculos ambíguos.

Na aplicação, uma transação bloqueia os dados de origem, copia a tabela completa para `TESTE.dbo.SIM_LOJAS_AGENCIAS_<timestamp>`, atualiza os dois campos e recalcula todas as associações antes do commit. Falhas revertem a transação. A auditoria local informa o nome da tabela de backup e salva um arquivo `*.rollback.sql.local` que restaura os dois campos; essa restauração substitui alterações posteriores nesses campos e deve ser usada somente quando esse for o resultado desejado.

## Aplicação em 6 de dezembro de 2026

- 25.000 lojas verificadas, com coordenadas válidas, e 2.000 agências candidatas.
- 24.865 lojas mudaram de agência; 24.941 registros foram atualizados, incluindo correções de nome.
- 162 agências ficaram sem lojas.
- Distância média final: 9,43 km; mediana: 1,80 km; 95% das lojas a até 41,80 km.
- Backup: `TESTE.dbo.SIM_LOJAS_AGENCIAS_20261206135922699`.
- Auditoria: `tmp/store-agency-proximity-20261206135922699.local`.
- Restauração: `tmp/store-agency-proximity-20261206135922699.local.rollback.sql.local`.

A antiga agência de 11.732 lojas não tinha correspondência na tabela de coordenadas de agências. A média anterior de 189,85 km cobre somente as outras 13.268 lojas e não deve ser comparada diretamente com a média final de todas as lojas.

As lojas `14885`, `21942`, `23470` e `23615` têm coordenadas fora do Brasil e permanecem a mais de 500 km da agência mais próxima. Essas coordenadas foram preservadas para revisão separada. Ao todo, 151 lojas ficam a mais de 100 km da agência mais próxima.

Dados já abertos na interface podem continuar no cache. O território tem cache de cinco minutos no servidor; aguarde a expiração e recarregue a página, use a atualização do território quando disponível ou reinicie a API local para renovar imediatamente.

## Carteiras de agências por sede de gerente

Após reorganizar as lojas, a hierarquia local de agências foi redistribuída em 6 de dezembro de 2026:

```sh
node scripts/reassign-local-agency-managers.mjs
node scripts/reassign-local-agency-managers.mjs --apply
node --test scripts/lib/agencyManagerProximity.test.mjs scripts/lib/storeAgencyProximity.test.mjs
```

Cada agência de `MESU..CONS_DISTRIBUICAO_ENTIDADES` recebe o gerente comercial de `TESTE..TB_COORD_SUP` cuja sede tem a menor distância de Haversine. São utilizadas as coordenadas atuais `LAT` e `LON` do gerente, conferidas contra o código da agência sede. As sedes e os funcionários permanecem iguais. A agência acompanha a coordenação e a gerência de área que já pertenciam ao gerente de destino: os seis campos de chave/descrição da hierarquia são atualizados em conjunto. A relação gerente → coordenação → área é preservada; não é recalculada pela sede dos coordenadores ou gerentes de área.

O cálculo considera todos os gerentes existentes, sem restringir a agência à sua área anterior e sem balanceamento de quantidade de agências, lojas ou produção. Assim, as carteiras se concentram ao redor das sedes fixas. A proximidade dos pontos não garante polígonos municipais perfeitamente contíguos: os contornos também dependem da distribuição das lojas e da malha municipal. Regiões com poucas sedes podem manter distâncias elevadas.

O script recusa hierarquia ambígua, gerente sem cadastro, agência sem coordenadas, códigos duplicados e sede incoerente. O modo de gravação usa transação, backup integral da estrutura e arquivos locais de auditoria/restauração. Antes e depois do commit, compara todos os dados das lojas, as coordenadas e os cadastros de gerentes/coordenadores/áreas; também confere que código, nome e UF das agências permanecem iguais.

Resultado aplicado:

- 2.000 agências distribuídas entre os mesmos 132 gerentes.
- 1.733 agências mudaram de gerente, levando 22.117 lojas à nova hierarquia.
- Nenhum gerente ficou sem agência; carteiras de 1 a 77 agências.
- Distância média agência → sede: 365,34 km antes e 65,27 km depois, redução de 82,1%.
- Mediana: 21,69 km; percentil 95: 250,98 km; maior distância: 659,32 km.
- Backup: `TESTE.dbo.SIM_AGENCIAS_GERENTES_20261206140618199`.
- Auditoria: `tmp/agency-manager-proximity-20261206140618199.local`.
- Restauração: `tmp/agency-manager-proximity-20261206140618199.local.rollback.sql.local`.

A restauração substitui os seis campos de hierarquia pelos valores anteriores, incluindo mudanças posteriores nesses campos. Os vínculos loja → agência feitos na primeira etapa permanecem intactos.
