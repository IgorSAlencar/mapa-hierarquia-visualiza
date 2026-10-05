# Guia de Uso da Base `PADE..TB_SUPERA_2026`

## 1. Objetivo

A base `PADE..TB_SUPERA_2026` é a principal fonte de metas, realizados, indicadores, entidades e períodos utilizada no acompanhamento comercial de 2026.

O objetivo deste documento é consolidar as regras necessárias para reproduzir os números do relatório, interpretar corretamente os dados, aplicar a hierarquia organizacional e calcular visão mensal, acumulada, referência de ritmo, ranking e indicadores derivados.

---

## 2. Conceitos principais

### 2.1 Acumulado

Representa o valor registrado desde o início do ano até o período de referência.

Exemplo:

| Período | Meta acumulada | Realizado acumulado |
|---|---:|---:|
| Agosto | 800 | 720 |
| Setembro | 900 | 850 |

### 2.2 Mensal

Para a maioria dos indicadores, o valor mensal é obtido pela diferença entre o acumulado atual e o acumulado anterior.

```text
META_MES = META_ACUM_ATUAL - META_ACUM_ANTERIOR
REAL_MES = REAL_ACUM_ATUAL - REAL_ACUM_ANTERIOR
```

No exemplo acima:

```text
Meta setembro = 900 - 800 = 100
Realizado setembro = 850 - 720 = 130
Atingimento mensal = 130 / 100 = 130%
```

---

## 3. Recorte de período

A consulta principal segue a lógica:

```sql
SELECT *
FROM PADE..TB_SUPERA_2026
WHERE DT_DATA >= 20260101
  AND DT_DATA <= :DT_ATUAL;
```

Na documentação analisada:

| Parâmetro | Valor | Significado |
|---|---:|---|
| `DT_ATUAL` | `20260901` | Snapshot do período corrente |
| `DT_ANTERIOR` | `20260801` | Snapshot usado no cálculo mensal |

O início da série está fixado em `20260101`.

`DT_DATA` segue o formato `AAAAMMDD`. Para séries mensais, o agrupamento utiliza `DT_DATA / 100`, gerando `AAAAMM`.

O script exige que exista exatamente o registro de `DT_ATUAL`. Se `DT_ANTERIOR` estiver ausente, o primeiro período pode ser tratado sem base anterior.

---

## 4. Estrutura mínima esperada

O programa normaliza os nomes das colunas para maiúsculas e remove espaços nas extremidades.

| Conceito | Coluna principal | Observação |
|---|---|---|
| Código do indicador | `IND` | Obrigatória |
| Descrição do indicador | `DESC_IND` | Obrigatória |
| Período | `DT_DATA` | Obrigatória |
| Chave da entidade | `CHAVE` | Pode aceitar aliases |
| Nível da entidade | `DESC_TIPO_ENTIDADE` | Obrigatória |
| Meta acumulada | `META_ACUMULADO` | Pode aceitar aliases |
| Realizado acumulado | `REALIZADO_ACUMULADO` | Pode aceitar aliases |
| Atingimento informado | `ATG` | Opcional |
| Descrição da entidade | `DESC_ENTIDADE` | Opcional / aceita aliases |

Na **base fictícia** gerada por `create_table/09_pade_tb_supera_2026.sql`, a prévia visual recebida também é representada por `APURACAO`, `TIPO_ENTIDADE`, `GRUPO`, `ALVO_PADE`, `DESC_ALVO_PADE`, `META_GRUPO`, `RLZ_GRUPO`, `ATG_PADE`, `ATG_PADE_GRUPO` e `PESO_INICIAL`. `DESC_TIPO_ENTIDADE` e `DESC_ENTIDADE` permanecem como campos auxiliares para a integração com a hierarquia deste projeto. A imagem não mostra todas as colunas à direita, então o script não supõe nomes para elas.

Exemplos de aliases aceitos:

```text
CHAVE_ENTIDADE
ID_ENTIDADE

VL_META_ACUMULADO
META_ACUM
META
VL_META

VL_REALIZADO_ACUMULADO
REALIZADO_ACUM
REALIZADO
VL_REALIZADO

PERC_ATG
PCT_ATG

NOME_ENTIDADE
DESC_CHAVE
```

Para validar os nomes reais existentes no ambiente:

```sql
SELECT TOP (10) *
FROM PADE..TB_SUPERA_2026;
```

---

## 5. Granularidade funcional

Para a aba Resumo, a granularidade funcional é:

```text
IND + CHAVE + DESC_TIPO_ENTIDADE
```

Se houver mais de uma linha para essa mesma combinação, os valores devem ser consolidados antes dos cálculos:

```text
META_ACUM = SUM(META_ACUMULADO)
REAL_ACUM = SUM(REALIZADO_ACUMULADO)
```

Nas séries históricas, o período entra na chave:

```text
ANO_MES + IND + CHAVE + DESC_TIPO_ENTIDADE
```

---

## 6. Regra para evitar duplicidade

A base já contém os níveis hierárquicos de Gerência de Área, Coordenação e Supervisão. Por isso, não se deve somar todos os níveis simultaneamente.

| Resultado desejado | Regra |
|---|---|
| Total Geral | Somar somente linhas de `GERENCIA DE AREA` |
| Uma Gerência de Área | Usar apenas a linha daquela GA |
| Uma Coordenação | Usar apenas a linha daquela Coordenação |
| Uma Supervisão | Usar apenas a linha daquela Supervisão |

Para o total da rede:

```text
DESC_TIPO_ENTIDADE = 'GERENCIA DE AREA'
```

Essa é uma das regras mais importantes para evitar dupla contagem.

---

## 7. Cálculos principais

| Métrica | Fórmula |
|---|---|
| `META_ACUM` | Meta acumulada recebida da base |
| `REAL_ACUM` | Realizado acumulado recebido da base |
| `META_MES` | `META_ACUM atual - META_ACUM anterior` |
| `REAL_MES` | `REAL_ACUM atual - REAL_ACUM anterior` |
| `% Atg mensal` | `REAL_MES / META_MES` |
| `% Atg acumulado` | `REAL_ACUM / META_ACUM` |
| Defasagem mensal | `REAL_MES - META_MES` |
| Defasagem acumulada | `REAL_ACUM - META_ACUM` |

Divisões com meta zero ou nula não devem gerar percentual. Resíduos muito próximos de zero podem ser normalizados para zero.

O atingimento é considerado realizado quando `% atingimento >= 100%`.

---

## 8. Exceções: mensal igual ao acumulado

Para os seguintes indicadores, a diferença entre períodos não deve ser aplicada:

| Código | Indicador |
|---:|---|
| `64` | Exceção técnica sem nome fixo no script |
| `75` | Ativos PADE |
| `141` | Realizando Crédito |
| `380` | IAP (Cielo + SUB) |

Nesses casos:

```text
META_MES = META_ACUM
REAL_MES = REAL_ACUM
```

do próprio período.

Essa regra também vale para as séries históricas.

No seed fictício ajustado à prévia, o campo `APURACAO` define a regra: `A` para acumulado e `M` para valor do próprio mês. Além dos indicadores acima, a amostra ilustrativa marca `171`, `172`, `370` e `375` como `M`, conforme os registros visíveis. Essa classificação adicional deve ser homologada antes de aplicá-la a dados reais; a lista de exceções do relatório documentada acima continua sendo a regra do código original.

---

## 9. Hierarquia organizacional

A `PADE..TB_SUPERA_2026` não é unida diretamente por SQL à base de hierarquia.

Fluxo:

```text
Carrega PADE
    ↓
Carrega CONS_DISTRIBUICAO_ENTIDADES
    ↓
Cria mapas de hierarquia
    ↓
Enriquece as linhas da PADE em memória
```

Fonte:

```text
MESU..CONS_DISTRIBUICAO_ENTIDADES
```

Campos principais:

```text
CHAVE_GERENCIA_AREA
DESC_GERENCIA_AREA
NOME_GTEAREA

CHAVE_COORDENACAO
DESC_COORDENACAO
NOME_COORD

CHAVE_SUPERVISAO
DESC_SUPERVISAO
NOME_SUPERV
```

Mapeamento:

| Nível da PADE | Chave usada | Hierarquia recuperada |
|---|---|---|
| `GERENCIA DE AREA` | `CHAVE_GERENCIA_AREA` | GA e gestor |
| `COORDENACAO` | `CHAVE_COORDENACAO` | Coordenação, gestor e GA |
| `SUPERVISAO` | `CHAVE_SUPERVISAO` | Supervisão, gestor, Coordenação e GA |

Quando a chave não encontra correspondência, a descrição da entidade pode ser utilizada como alternativa.

---

## 10. Tipos de entidade conhecidos

| Código | Tipo |
|---:|---|
| `3` | Supervisão |
| `4` | Coordenação |
| `5` | Gerência de Área |
| `6` | GR |
| `10` | Varejo |
| `12` | Acumulação de GR |
| `13` | Segmento |

Para a lógica hierárquica, o relatório utiliza principalmente `DESC_TIPO_ENTIDADE`, esperando:

```text
GERENCIA DE AREA
COORDENACAO
SUPERVISAO
```

---

## 11. Fontes auxiliares

| Fonte | Finalidade |
|---|---|
| `PADE..TB_SUPERA_2026` | Metas, realizados, indicadores, entidades e períodos |
| `MESU..CONS_DISTRIBUICAO_ENTIDADES` | Hierarquia e gestores |
| `MESU..TB_DIA_UTIL` | Dias úteis decorridos e total de dias úteis |
| `MESU..TB_DIAS_UTEIS` | Dias úteis por mês |
| `DATAWAREHOUSE..TB_INDICADORES_BE_DIA` | Última movimentação de indicadores |
| Fontes específicas de produto | Complementam a data de referência |

O acesso é feito por SQLAlchemy com driver ODBC para SQL Server e autenticação integrada do Windows.

Credenciais, servidor e parâmetros de conexão não devem ficar documentados no arquivo.

---

## 12. Consulta básica de validação

```sql
SELECT
    DT_DATA,
    IND,
    DESC_IND,
    CHAVE,
    DESC_TIPO_ENTIDADE,
    DESC_ENTIDADE,
    META_ACUMULADO,
    REALIZADO_ACUMULADO,
    ATG
FROM PADE..TB_SUPERA_2026
WHERE DT_DATA IN (20260801, 20260901)
  AND IND = 124
  AND DESC_TIPO_ENTIDADE = 'SUPERVISAO';
```

Sempre validar quatro dimensões:

```text
Período
Indicador
Nível da entidade
Entidade
```

---

## 13. Total da rede acumulado

```sql
SELECT
    IND,
    MAX(DESC_IND) AS DESC_IND,
    SUM(META_ACUMULADO) AS META_ACUM,
    SUM(REALIZADO_ACUMULADO) AS REAL_ACUM,
    CAST(
        SUM(REALIZADO_ACUMULADO)
        / NULLIF(SUM(META_ACUMULADO), 0.0)
        AS DECIMAL(18,6)
    ) AS PCT_ATG_ACUM
FROM PADE..TB_SUPERA_2026
WHERE DT_DATA = 20260901
  AND DESC_TIPO_ENTIDADE = 'GERENCIA DE AREA'
GROUP BY IND;
```

---

## 14. Resultado mensal por Gerência de Área

```sql
WITH ATUAL AS (
    SELECT
        IND,
        CHAVE,
        DESC_ENTIDADE,
        META_ACUMULADO,
        REALIZADO_ACUMULADO
    FROM PADE..TB_SUPERA_2026
    WHERE DT_DATA = 20260901
      AND DESC_TIPO_ENTIDADE = 'GERENCIA DE AREA'
),
ANTERIOR AS (
    SELECT
        IND,
        CHAVE,
        META_ACUMULADO,
        REALIZADO_ACUMULADO
    FROM PADE..TB_SUPERA_2026
    WHERE DT_DATA = 20260801
      AND DESC_TIPO_ENTIDADE = 'GERENCIA DE AREA'
)
SELECT
    A.IND,
    A.DESC_ENTIDADE AS GERENCIA_AREA,
    A.META_ACUMULADO - ISNULL(P.META_ACUMULADO, 0) AS META_MES,
    A.REALIZADO_ACUMULADO - ISNULL(P.REALIZADO_ACUMULADO, 0) AS REAL_MES,
    CAST(
        (A.REALIZADO_ACUMULADO - ISNULL(P.REALIZADO_ACUMULADO, 0))
        / NULLIF(
            A.META_ACUMULADO - ISNULL(P.META_ACUMULADO, 0),
            0.0
        )
        AS DECIMAL(18,6)
    ) AS PCT_ATG_MES
FROM ATUAL A
LEFT JOIN ANTERIOR P
    ON P.IND = A.IND
   AND P.CHAVE = A.CHAVE;
```

Se houver múltiplas linhas por combinação, consolidar antes.

---

## 15. Série histórica mensal

```sql
WITH BASE AS (
    SELECT
        DT_DATA / 100 AS ANO_MES,
        DT_DATA,
        IND,
        CHAVE,
        DESC_ENTIDADE,
        META_ACUMULADO,
        REALIZADO_ACUMULADO
    FROM PADE..TB_SUPERA_2026
    WHERE DT_DATA BETWEEN 20260101 AND 20260901
      AND IND = 124
      AND DESC_TIPO_ENTIDADE = 'GERENCIA DE AREA'
),
CONSOLIDADO AS (
    SELECT
        ANO_MES,
        IND,
        CHAVE,
        MAX(DESC_ENTIDADE) AS DESC_ENTIDADE,
        SUM(META_ACUMULADO) AS META_ACUM,
        SUM(REALIZADO_ACUMULADO) AS REAL_ACUM
    FROM BASE
    GROUP BY ANO_MES, IND, CHAVE
)
SELECT
    ANO_MES,
    IND,
    DESC_ENTIDADE,
    META_ACUM - LAG(META_ACUM, 1, 0)
        OVER (PARTITION BY IND, CHAVE ORDER BY ANO_MES) AS META_MES,
    REAL_ACUM - LAG(REAL_ACUM, 1, 0)
        OVER (PARTITION BY IND, CHAVE ORDER BY ANO_MES) AS REAL_MES
FROM CONSOLIDADO
ORDER BY CHAVE, ANO_MES;
```

Para `64`, `75`, `141` e `380`, usar o próprio valor do snapshot em vez da diferença via `LAG`.

---

## 16. Aba Resumo

A aba Resumo compara `DT_ATUAL` com `DT_ANTERIOR`.

### Visão Mensal

Apresenta:

- meta mensal;
- realizado mensal;
- atingimento mensal;
- referência;
- dias úteis;
- quantidade necessária para a referência;
- data de referência;
- média diária realizada;
- média diária necessária;
- defasagem mensal.

### Gestão de Gerentes

Apresenta a quantidade de Gerências de Área, Coordenações e Supervisões que atingiram a meta no formato:

```text
entregando | total
```

### Visão Acumulada

Apresenta:

- meta acumulada;
- realizado acumulado;
- atingimento acumulado;
- referência acumulada;
- dias úteis acumulados;
- defasagem acumulada.

### Gestão de Gerentes Acumulada

Repete a contagem de entregas considerando o atingimento acumulado.

---

## 17. Aba Resumo Mensal

Monta uma série de janeiro até o mês de `DT_ATUAL`.

Para janeiro:

```text
Meta
Realizado
% Atg
```

A partir do segundo mês:

```text
Meta
Realizado
% Atg
% Var. Meta
% Var. Real
```

Fórmulas:

```text
% Var. Meta = (Meta mês atual / Meta mês anterior) - 1
% Var. Real = (Realizado mês atual / Realizado mês anterior) - 1
```

As variações só são calculadas quando o valor anterior é diferente de zero. Caso contrário, a apresentação é `--`.

Níveis exibidos:

```text
Total Geral
Gerência de Área
Coordenação
Supervisão
```

No Excel, os níveis inferiores podem iniciar recolhidos por agrupamento nativo.

---

## 18. Abas por gestor

| Aba | Nível |
|---|---|
| Gerente Comercial | Supervisão |
| Gerente Comercial III | Coordenação |
| Gerente Gestão | Gerência de Área |

Cada uma apresenta a série mensal com Meta, Realizado e `% Atg`, além de:

- quantidade de meses com atingimento mensal;
- quantidade de meses com atingimento acumulado;
- melhor percentual mensal;
- média dos percentuais mensais;
- rank médio;
- rank do último mês.

O ranking é descendente pelo percentual mensal. Empates são ordenados pela chave numérica da entidade.

Escopo do ranking:

```text
Gerente Comercial
→ comparação dentro da respectiva Gerência de Área

Gerente Comercial III
→ comparação dentro da respectiva Gerência de Área

Gerente Gestão
→ comparação global para o indicador
```

---

## 19. Atingimento x Referência

O relatório diferencia:

```text
% Atg = quanto da meta foi realizado
% Ref. = quanto da meta seria esperado até aquele momento
```

Exemplo:

```text
Atingimento = 65%
Referência = 60%
```

Nesse cenário, a meta total ainda não foi atingida, mas o resultado está acima do ritmo esperado para a data.

---

## 20. Referência de dias úteis

### Mês corrente

A data de referência corresponde à última transação identificada. Os dias úteis decorridos são calculados até essa data.

Fonte principal:

```text
MESU..TB_DIA_UTIL
```

### Mês encerrado

```text
% Ref. = 100%
```

e o último dia do mês é utilizado como referência.

Períodos futuros são rejeitados.

### Acumulado

```text
Dias úteis acumulados =
dias úteis completos dos meses anteriores
+
dias úteis transcorridos no mês atual
```

```text
% Ref. acumulada =
Dias úteis acumulados
/
Total de dias úteis do ano até o mês de referência
```

---

## 21. Ritmo esperado

### Quantidade necessária para estar na referência

```text
Quantidade necessária para referência =
(Meta mensal × % Ref.) - Realizado mensal
```

### Média diária realizada

```text
Média diária =
Realizado mensal / Dias úteis decorridos
```

### Média diária necessária

```text
Média diária necessária =
max(Meta mensal - Realizado mensal, 0)
/
Dias úteis restantes
```

Se a meta já tiver sido atingida:

```text
Média diária necessária = 0
```

Quando não há base válida para divisão, exibir `--`.

---

## 22. Semáforo de desempenho

O semáforo compara o atingimento com a referência esperada.

| Situação | Cor |
|---|---|
| `% Atg >= % Ref.` | Verde |
| `% Atg entre 90% e 100% da referência` | Amarelo |
| `% Atg < 90% da referência` | Vermelho |

Exemplo:

```text
Atingimento = 48%
Referência = 43%
```

Apesar de estar abaixo de 100% da meta, o indicador fica verde porque está acima do ritmo esperado.

---

## 23. Defasagem

```text
Defasagem mensal =
Realizado mensal - Meta mensal

Defasagem acumulada =
Realizado acumulado - Meta acumulada
```

Regra visual:

```text
Defasagem positiva → verde
Defasagem negativa → vermelho
```

---

## 24. Indicadores controlados

| Principal | Nome | Filhos |
|---:|---|---|
| `75` | Ativos PADE | — |
| `124` | Contratação | — |
| `141` | Realizando Crédito | — |
| `380` | IAP (Cielo + SUB) | — |
| `170` | Adquirência - Total | `171`, `172` |
| `270` | Abertura de Contas | — |
| `337` | Cartão de Crédito | — |
| `272` | Crédito Concedido | `280`, `290`, `273`, `279`, `356`, `285` |
| `400` | Seguros - Total | `268`, `354`, `355`, `358`, `365`, `370`, `375` |

### Filhos de Crédito Concedido

| Código | Indicador |
|---:|---|
| `280` | Consignado |
| `290` | Crédito na Jornada |
| `273` | Antecipação TDS |
| `279` | LIME / FGTS |
| `356` | Parcelado |
| `285` | Consórcio |

### Filhos de Seguros

| Código | Indicador |
|---:|---|
| `268` | Microsseguro |
| `354` | Vida Viva |
| `355` | Seguro Cartão de Débito |
| `358` | Superprotegido |
| `365` | Sorte Expressa |
| `370` | Seguro Residencial |
| `375` | Seguro Dental |

---

## 25. Unidade de medida

### Valores financeiros — reais

```text
170, 171, 172, 272, 273, 279, 280, 285, 290, 356
```

Apresentação: valor completo em reais, com separador de milhar e sem casas decimais (exemplo: `R$ 2.173.000`).

### Quantidade — unidades

```text
75, 124, 141, 380, 270, 400, 268, 354, 355, 358, 365, 370, 375, 337
```

Apresentação: quantidade completa, com separador de milhar, sem casas decimais e sem sufixo (exemplo: `2.173`).

Nenhum indicador está atualmente configurado como percentual de valor-base.

As unidades são regras de apresentação. O arredondamento ocorre apenas na exibição; cálculos e valores originais preservam a precisão da base. Os identificadores internos `currency_millions` e `quantity_thousands` permanecem por compatibilidade, sem reduzir a escala dos valores exibidos.

---

## 26. Data de referência por indicador

Indicadores compostos utilizam a maior data de referência entre seus componentes.

| Indicador | Componentes |
|---|---|
| `141 Realizando Crédito` | `279`, `280`, `356`, `285` |
| `272 Crédito Concedido` | `279`, `280`, `356`, `285`, `290` |
| `170 Adquirência - Total` | `171`, `172` |
| `380 IAP (Cielo + SUB)` | `171`, `172` |

Quando um indicador filho não possui referência própria, ele herda a referência do indicador principal do bloco.

---

## 27. Regras de apresentação e navegação

O arquivo inicia mostrando apenas os totais gerais.

Os níveis abaixo podem ficar recolhidos:

```text
Gerência de Área
Coordenação
Supervisão
```

A versão com macro pode ocultar níveis automaticamente conforme o usuário expande os grupos.

Existe também a opção `Recolher níveis`, que retorna à visão inicial.

Conceitualmente:

```text
Total Geral
    ↓
Gerência de Área
    ↓
Coordenação
    ↓
Supervisão
```

---

## 28. Premissas e pontos de controle

1. A base deve conter os snapshots mensal atual e anterior para que a leitura mensal por diferença seja completa.
2. `DESC_TIPO_ENTIDADE` deve seguir os textos esperados pelo código.
3. As chaves de entidade da PADE devem corresponder às chaves da GA, Coordenação ou Supervisão em `CONS_DISTRIBUICAO_ENTIDADES`.
4. Meta e realizado devem representar acumulado no ano, exceto os indicadores explicitamente configurados como mensal igual ao acumulado.
5. As fontes de última transação devem estar atualizadas, pois determinam `% Ref.`, dias úteis e métricas de ritmo.
6. As fontes de referência não alteram meta ou realizado da PADE.
7. A lista de indicadores e as unidades de medida são regras de apresentação mantidas no código; mudanças na base podem exigir revisão desses mapeamentos.

---

## 29. Rastreabilidade no código

As principais implementações estão no arquivo:

```text
1.Relatorio.py
```

Funções e pontos relevantes citados na documentação:

```text
detect_columns
build_hierarchy_maps
build_entity_hierarchy_frame
build_gerente_comercial_monthly_df
build_indicator_monthly_levels_df
resolve_reference_window
build_du_month_lookup
build_du_accum_lookup
build_indicator_du_accum
```

---

## 30. Fluxo conceitual consolidado

```text
                    PADE
                     │
             Meta + Realizado
                     │
                     ▼
          ┌────────────────────┐
          │ Consolidação       │
          │ IND + Entidade     │
          │ + Nível + Período  │
          └─────────┬──────────┘
                    │
             ┌──────┴──────┐
             ▼             ▼
        ACUMULADO        MENSAL
                          │
                   Atual - Anterior
                          │
             ┌────────────┴────────────┐
             ▼                         ▼
         % ATINGIMENTO             DEFASAGEM
             │
             ▼
      ÚLTIMA TRANSAÇÃO
             +
        DIAS ÚTEIS
             │
             ▼
        % REFERÊNCIA
             │
       ┌─────┴──────┐
       ▼            ▼
   RITMO        MÉDIA DIÁRIA
 ESPERADO        NECESSÁRIA
       │
       ▼
   SEMÁFORO
       │
       ▼
 HIERARQUIA / RANKING
       │
       ▼
 GA → Coordenação → Supervisão
```

---

## 31. Regra central de interpretação

> A PADE já contém os valores nos diferentes níveis hierárquicos. Portanto, os resultados de Supervisão, Coordenação e Gerência de Área não devem ser somados simultaneamente para formar o total.

Para o Total Geral, utilizar exclusivamente as linhas de:

```text
GERENCIA DE AREA
```

Essa regra evita dupla contagem e mantém o resultado aderente ao relatório oficial.

---

## 32. Seed fictício alinhado à prévia de `TB_SUPERA_2026`

O script `create_table/09_pade_tb_supera_2026.sql` gera nove snapshots mensais, de janeiro a setembro de 2026, para 25 indicadores. Inclui os códigos `64`, `171` e `172` e usa as descrições visíveis na captura para indicadores como `141`, `268`, `280` e `400`. Os valores são determinísticos e ilustrativos; não reproduzem os números específicos da imagem.

A captura mostra os campos e alguns exemplos, mas não define as fórmulas oficiais de grupos, pesos ou atingimento PADE. As regras abaixo são escolhas da base fictícia para manter os dados coerentes.

| Campo | Regra da amostra fictícia |
|---|---|
| `TIPO_ENTIDADE` | `3` Supervisão, `4` Coordenação, `5` Gerência de Área e `6` GR |
| `CHAVE` | Mantém as chaves da hierarquia fictícia existente; as duas GR agregadas usam `60001` e `60002` |
| `ALVO_PADE` / `DESC_ALVO_PADE` | `1` / `Alvo` ou `2` / `PADE`; o indicador `400` aparece nas duas classes em entidades fictícias distintas |
| `META_GRUPO` / `RLZ_GRUPO` | Soma de `META` / `REALIZADO` das linhas com a mesma data, entidade, tipo e grupo |
| `ATG` | `REALIZADO / META`, ou nulo se a meta for zero |
| `ATG_PADE` / `ATG_PADE_GRUPO` | Atingimento limitado a `1,5`, inclusive em linhas Alvo; a amostra usa zero em `ATG_PADE` para `290` e `375` e em `ATG_PADE_GRUPO` para `290`; com meta zero, nulo |
| `PESO_INICIAL` | Peso ilustrativo, que pode ser nulo como em parte da prévia |

As linhas de Supervisão alimentam os totais de Coordenação, Gerência de Área e GR. As GR são uma agregação fictícia para representar o tipo `6` visto na captura; elas não têm correspondência na tabela de sedes. Para o total do relatório, continua valendo o filtro de Gerência de Área da seção 6.

No seed, os indicadores totais `170`, `272` e `400` são calculados a partir das parcelas mensais de seus componentes, antes de acumular os meses e consolidar a hierarquia. Assim, os totais fictícios de produto também conferem com os detalhes.

Para conferir o formato após executar o seed no ambiente fictício:

```sql
SELECT TOP (20)
  DT_DATA, CHAVE, IND, DESC_IND, APURACAO, TIPO_ENTIDADE,
  GRUPO, ALVO_PADE, DESC_ALVO_PADE, META, REALIZADO,
  META_GRUPO, RLZ_GRUPO, ATG, ATG_PADE, ATG_PADE_GRUPO, PESO_INICIAL
FROM PADE..TB_SUPERA_2026
ORDER BY DT_DATA, CHAVE, IND;
```

O script verifica primeiro a hierarquia fictícia esperada (6 Gerências de Área, 11 Coordenações e 132 Supervisões) e as chaves já existentes na tabela. Se os intervalos ou a estrutura não corresponderem ao mock, ele interrompe a execução antes de alterá-la. O seed substitui os registros fictícios e não deve ser executado sobre a `TB_SUPERA_2026` de produção.

---

## 33. Hub de desempenho conectado ao SQL

O hub consulta `GET /api/pade/desempenho`, abre na visão **Mensal** do último mês disponível e permite alternar para **Acumulado** e escolher outro mês de 2026. Os dois resultados são retornados na mesma consulta. Meses futuros não são aceitos.

O acesso é exclusivo dos perfis `gerente_area`, `coordenador` e `supervisor`. A API recupera as chaves pelo `COD_FUNC` da sessão nas tabelas `TB_COORD_GA`, `TB_COORD_COORDENADOR` ou `TB_COORD_SUP`, respectivamente, e consulta apenas o `TIPO_ENTIDADE` daquele nível (`5`, `4` ou `3`). Chaves recebidas do navegador e o filtro do mapa não ampliam esse escopo. Administradores não veem o hub e recebem `403` na API.

As regras do hub resolvem a diferença entre os snapshots acumulados do guia original e os registros explicitamente mensais da amostra:

| Origem do indicador | Visão mensal | Visão acumulada |
|---|---|---|
| Posição: `64`, `75`, `141`, `380` | Valor do período | Mesmo valor do período |
| Demais com `APURACAO = A` | Atual menos mês anterior; janeiro usa o próprio valor | Valor acumulado recebido no período |
| Demais com `APURACAO = M` | Valor do mês | Soma de janeiro até o mês escolhido |

Duplicatas da mesma data, indicador e entidade são consolidadas antes dos cálculos. Quando o usuário possui mais de uma chave no mesmo nível, o percentual é `soma dos realizados / soma das metas`. Os níveis hierárquicos não são misturados. Os totais dos produtos vêm dos indicadores pais da base; a API não soma pais com filhos nem utiliza `META_GRUPO`, `ATG_PADE` ou seus limites para representar o atingimento do produto.

Percentuais acima de 100% permanecem visíveis; apenas o desenho do anel é limitado a 100%. Meta zero não gera percentual. Falta de mês anterior, histórico mensal incompleto, valores nulos e ausência de dados são apresentados explicitamente, sem substituir por números demonstrativos. Metas, realizados e saldos são exibidos por inteiro, em reais ou unidades, sem abreviações de escala e sem casas decimais, conforme a seção 25. As cores identificam os produtos; não representam o semáforo de ritmo por dias úteis da seção 22.

Arquivos principais: `server/domain/padePerformance.js`, `server/repositories/padeRepository.js`, `server/routes/padeRoutes.js`, `src/lib/padeApi.ts` e `src/components/ProgramsHud.tsx`.

Validação:

```text
npm run test:pade
npm run test:pade-sql
npm run test:pade-ui -- [caminho opcional do playwright/index.mjs]
```

`test:pade-sql` consulta a base e compara a API com o SQL nos três níveis. Para aplicar novamente o seed fictício com todos os batches em uma única transação, use `node scripts/validate-pade-sql.mjs --apply-seed`. O teste visual usa a API e o SQL configurados e salva capturas na pasta ignorada `.pade-ui.local`.

## 34. Gestão da equipe por indicador

O detalhe do HUD oferece **Ver equipe** a `gerente_area` e `coordenador`, e **Meu desempenho** ao `supervisor` (Gerente Comercial). O painel lateral preserva indicador, mês e visão ao retornar ao HUD. Gerente de Gestão inicia nos Gerentes Comerciais III e pode listar todos os Gerentes Comerciais; Gerente Comercial III inicia nos Gerentes Comerciais. O Gerente Comercial vê sua própria meta, realizado, ritmo e carteira de agências/lojas, sem lista ou comparação de equipe. Sua carteira carrega ao abrir o painel.

As rotas `GET /api/pade/equipe` e `GET /api/pade/carteira` validam o nível e o `COD_FUNC` da sessão no SQL, independentemente das chaves e do escopo enviados pelo cliente. Administrador recebe 403. O Gerente Comercial acessa somente suas próprias chaves de supervisão; uma entidade fora da hierarquia autorizada recebe 404.

Parâmetros de equipe: `indicator` obrigatório (indicador pai ou filho do catálogo), `period` opcional (`2026-MM`), `entityType` + `entityKey` opcionais e inseparáveis, `level=direct|commercial` (padrão `direct`). Sem entidade explícita, usa as entidades próprias do usuário. A resposta inclui entidade, produto, equipe, catálogo, períodos e cobertura nas duas visões. Cada nível usa seus próprios registros PADE; vínculos por agência não multiplicam os resultados. A carteira aceita o mesmo par opcional de entidade.

**Consulta da equipe:** o contexto autorizado, os nomes e os períodos disponíveis são lidos em um único lote. A hierarquia é filtrada pela entidade selecionada e deduplicada antes das junções de nomes; os vínculos de nomes são agrupados por chave (menor nome em ordem alfabética quando houver mais de um). O desempenho não carrega as agências nem recalcula os demais indicadores do HUD para montar o catálogo. A leitura de valores usa somente o indicador escolhido e os pares `(TIPO_ENTIDADE, CHAVE)` do resumo e dos integrantes exibidos, em uma tabela temporária com chave primária. O histórico de janeiro até o mês selecionado permanece disponível para os cálculos mensal e acumulado. São dois lotes SQL, mais a consulta de calendário no mês vigente; a carteira continua sendo carregada separadamente.

Prioridade inicial: maior `max(meta - realizado, 0)`, com desempate por menor atingimento e chave. As opções incluem menor atingimento, próximos da meta (apenas pendentes abaixo de 100%) e nome. Integrantes sem base válida permanecem identificados ao final. O resumo da entidade vem da própria PADE, nunca da soma dos saldos individuais. Saldos são exibidos em reais ou unidades para evitar arredondar pequenas diferenças para zero.

No mês vigente, o painel consulta `MESU..TB_DIA_UTIL` para obter o maior número de dia útil do mês e o maior número já transcorrido até ontem no fuso de São Paulo. O cálculo usa sempre a visão mensal: ritmo atual = realizado mensal / dias úteis transcorridos; ritmo necessário = `max(meta mensal - realizado mensal, 0) / dias úteis restantes`. Ele destaca integrantes cujo ritmo mensal está abaixo do necessário. A data de ontem é uma referência presumida, pois a data real de atualização da produção ainda não está disponível. Meses encerrados não exibem ritmo; indicadores de posição não recebem média diária. Sem calendário ou base mensal válida, o painel informa que o ritmo está indisponível.

**Carteira atual:** agências da hierarquia atual e lojas Tradicional/Ilha sem `DT_ENCERRAMENTO_BACEN`, inclusive sem produção. Agências vazias e itens sem coordenadas permanecem na lista. Metas PADE não são rateadas entre lojas/agências. A carteira é explicitamente atual mesmo quando o desempenho selecionado é histórico.

A ação de localização filtra a carteira nas fontes e camadas de lojas e agências já existentes no mapa, sem criar marcadores ou camadas PADE. Reutiliza os estilos, badges, detalhes e destaques de seleção do projeto e permite selecionar agência/loja no próprio painel. Os filtros gerais não são modificados; fechar ou navegar para outra entidade restaura a visualização anterior. No celular, localizar recolhe o painel para disponibilizar o mapa.

Validações específicas, sem alterações nos dados de negócio:

```text
npm run test:pade
npm run test:pade-team-sql
npm run test:pade-team-ui -- [caminho opcional do playwright/index.mjs] --desktop-only
```

O teste visual usa `Index`, `MapComponent` e SQL reais, com fundo de mapa local para não depender de tiles externos. As capturas ficam em `.pade-team-ui.local`. Tarefas e roteiros não fazem parte desta entrega.

### Produção de Contas na carteira

Para o indicador **270 — Contas**, Minha Carteira e Carteira atual exibem a quantidade por loja, totais por agência/carteira e filtros sincronizados com as lojas no mapa. O seletor de período existente controla os dados: Mensal considera o mês selecionado e Acumulado soma janeiro até esse mês. Os vínculos continuam sendo os atuais, inclusive na consulta histórica. As quantidades incluem lojas sem coordenadas; metas não são distribuídas por loja ou agência.

`GET /api/pade/carteira` aceita `indicator` e `period` opcionais. Com `indicator=270`, `period=2026-MM` é obrigatório e não pode ser futuro. Chamadas sem indicador mantêm o contrato anterior. A resposta acrescenta `production` opcional na carteira (período, disponibilidade por janela, falha e resumos), em cada agência (resumos) e em cada loja (`monthly`, `accumulated`, `recentProduction`). Resumos contêm `value`, `producing`, `zero` e `unavailable`. Valores indisponíveis são `null`.

A produção usa `DATAWAREHOUSE..TB_INDICADORES_BE`, com a expressão compartilhada `qtdContas` (Tablet/POS + conta-salário), agregada por loja/mês e restrita às chaves deduplicadas da carteira autorizada. A disponibilidade dos meses é verificada na fonte: ausência de uma loja em mês disponível significa zero; ausência do mês impede o cálculo dependente dele. Acumulados incompletos não são exibidos como totais. Falhas de produção mantêm a carteira disponível com opção de tentar novamente. O título **Produção das lojas da carteira atual** distingue esses totais do realizado oficial do PADE, que possui fonte e critérios próprios.

Badges mensais: verde para produção no mês, amarelo para zero no mês com produção nos três anteriores, vermelho para quatro meses sem produção. A janela pode atravessar o ano. No acumulado, verde indica produção de janeiro até o mês escolhido e vermelho indica zero. Histórico insuficiente não recebe badge conclusivo. A loja com mês zerado e histórico desconhecido continua no filtro Sem produção, sem ser classificada como quatro meses zerados. A legenda fica em um card no canto inferior do mapa, à direita do painel lateral aberto; com o painel recolhido, fica no canto inferior esquerdo. Em telas pequenas, aparece somente com o painel recolhido. O card acompanha o período e a visão e fica oculto quando as lojas são ocultadas.

Os filtros Todas, Com produção, Sem produção e os dois detalhamentos mensais combinam-se com a busca. Os totais permanecem integrais; o painel informa a quantidade de lojas exibidas. Agências vazias permanecem em Todas. A troca de mês/visão reinicia o filtro; alterar busca, período ou visão atualiza o mapa aberto sem reenquadrar a câmera. Os badges compartilham as camadas do mapa de produção, respeitam a visibilidade das lojas e são removidos ao sair de Contas.

O card da loja selecionada em Contas preserva os indicadores principais (com seu período de referência), seguidos do total e situação de Contas do período selecionado. O gráfico usa barras verdes: por dia útil no Mensal e por mês de janeiro até o período selecionado no Acumulado, sem tabela expansível. O rodapé exibe **Contas · Produção das lojas da carteira atual.** Os períodos da produção na carteira, legenda e card usam o formato compacto `set'26` ou `jan até set'26`. A série acumulada vem de `production.months` (`period`, `value`), com `null` para meses indisponíveis e sem cálculo de total parcial. O botão **Ver visão padrão da loja** abre a certificação, informações rápidas, produção de negócios por dia útil e histórico mensal existentes; **Voltar à visão de Contas** retorna ao detalhamento. Uma nova loja abre novamente a visão de Contas. O card possui rolagem interna e botão de alternância fixo para preservar a legenda.

`GET /api/map/lojas/:chaveLoja/contas-diarias?period=YYYY-MM` valida o acesso à loja pela sessão antes de consultar `DATAWAREHOUSE..TB_INDICADORES_BE_DIA`. Retorna `period`, `available` e `points` (`day`, `value`). Reutiliza Tablet/POS + conta-salário e o calendário `MESU..TB_DIA_UTIL`, agregando a produção por data antes da junção com o calendário deduplicado. Uma loja sem registros em dia disponível recebe zero; período sem registros ou calendário incompleto retorna indisponível. Apenas os dias disponíveis na base são apresentados. O resumo identifica a base diária, sem substituir o total mensal da carteira. A chave da consulta inclui loja e período; requisições anteriores são canceladas ao mudar a seleção. Falhas permitem tentar novamente sem fechar o card.

Na visão mensal, a comparação inicia no mês anterior (inclusive dezembro ao selecionar janeiro). Um seletor compacto junto ao título permite escolher outro mês/ano ou **Sem comparação**. As barras verdes representam o mês selecionado no painel; a linha verde-escura representa o período comparado. Ambos usam o mesmo eixo de dias úteis, sem preencher lacunas com zero ou conectar a linha sobre dados ausentes. A diferença absoluta e percentual usa somente os dias com dados nos dois meses, identificados em um único resumo com os totais comparáveis. Base de comparação zero não gera percentual infinito. Falha ou ausência de dados comparativos preserva as barras do mês principal. Trocar a loja ou o período principal restaura a comparação com o mês anterior. Validação visual desta evolução exclusivamente em desktop, usando `--desktop-only`.

`test:pade` cobre cálculos, disponibilidade, filtros, badges, autorização e falha de consulta. `test:pade-team-sql` confere os valores das três funções comerciais contra a fonte SQL, sem alterar dados. `test:pade-team-ui` inclui os fluxos de Contas em desktop/celular e salva capturas `contas-*.png`.
