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

### Valores financeiros — R$ milhões

```text
170, 171, 172, 272, 273, 279, 280, 285, 290, 356
```

Apresentação: `R$ MM`.

### Quantidade — milhares

```text
75, 124, 141, 380, 270, 400, 268, 354, 355, 358, 365, 370, 375, 337
```

Apresentação: `Mil`.

Nenhum indicador está atualmente configurado como percentual de valor-base.

As unidades são regras de apresentação. O valor original permanece no formato numérico integral.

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
