/*
  Meu Desempenho > Crédito Concedido > Acumulado (supervisão).
  Execute no servidor da API. Leitura das tabelas de origem, sem alterações.
  Preencha a funcional e o mês. Se disponível, informe o realizado do relatório
  Supera em reais, sem separador de milhares, com ponto para os centavos.
*/
SET NOCOUNT ON;
DECLARE @Funcional int = NULL;
DECLARE @MesReferencia int = NULL; -- Exemplo para setembro de 2026: 20260901
DECLARE @RealizadoSupera decimal(28,4) = NULL; -- opcional

IF @Funcional IS NULL OR @Funcional <= 0 OR @MesReferencia IS NULL
   OR @MesReferencia NOT BETWEEN 20260101 AND 20261201 OR @MesReferencia % 100 <> 1
    THROW 50001, 'Preencha a funcional e o mês no formato 2026MM01.', 1;

DECLARE @Chaves TABLE (CHAVE int PRIMARY KEY);
INSERT INTO @Chaves
SELECT DISTINCT CHAVE_SUPERVISAO FROM TESTE..TB_COORD_SUP
WHERE COD_FUNC = @Funcional AND CHAVE_SUPERVISAO IS NOT NULL;
IF NOT EXISTS (SELECT 1 FROM @Chaves)
    THROW 50002, 'Nenhuma supervisão vinculada à funcional.', 1;

-- Preserva cada linha para localizar parcelas extras, inclusive com meta zero.
DECLARE @Linhas TABLE (
    CHAVE int, DT_DATA int, APURACAO varchar(20),
    META decimal(28,8), REALIZADO decimal(28,8), GRUPO nvarchar(100), ALVO_PADE nvarchar(100)
);
INSERT INTO @Linhas
SELECT s.CHAVE, s.DT_DATA, UPPER(LTRIM(RTRIM(ISNULL(s.APURACAO, '')))),
       s.META, s.REALIZADO, s.GRUPO, s.ALVO_PADE
FROM PADE..TB_SUPERA_2026 s JOIN @Chaves c ON c.CHAVE = s.CHAVE
WHERE s.TIPO_ENTIDADE = 3 AND s.IND = 272
  AND s.DT_DATA BETWEEN 20260101 AND @MesReferencia AND s.DT_DATA % 100 = 1;

DECLARE @Resumo TABLE (
    CHAVE int, APURACAO varchar(20), LINHAS_NO_MES int, MESES_USADOS int,
    SITUACAO varchar(40), META decimal(28,4), REALIZADO decimal(28,4)
);
WITH Meses AS (
    SELECT CHAVE, DT_DATA, COUNT(*) AS LINHAS,
        CASE WHEN MIN(APURACAO) = MAX(APURACAO) THEN MIN(APURACAO) END AS APURACAO,
        CASE WHEN COUNT(META) = COUNT(*) THEN SUM(META) END AS META,
        CASE WHEN COUNT(REALIZADO) = COUNT(*) THEN SUM(REALIZADO) END AS REALIZADO
    FROM @Linhas GROUP BY CHAVE, DT_DATA
), Calculo AS (
    SELECT c.CHAVE, a.APURACAO, a.LINHAS, COUNT(h.DT_DATA) AS MESES,
        CASE WHEN a.CHAVE IS NULL THEN 'SEM DADOS NO MES'
             WHEN ISNULL(a.APURACAO, '') NOT IN ('A','M') THEN 'APURACAO INVALIDA OU DIVERGENTE'
             WHEN COUNT(h.META) <> COUNT(h.DT_DATA) OR COUNT(h.REALIZADO) <> COUNT(h.DT_DATA)
                THEN 'VALOR NULO'
             WHEN a.APURACAO = 'M' AND (COUNT(h.DT_DATA) <> (@MesReferencia - MIN(h.DT_DATA)) / 100 + 1
                  OR COUNT(CASE WHEN h.APURACAO = 'M' THEN 1 END) <> COUNT(h.DT_DATA))
                THEN 'HISTORICO MENSAL INCOMPLETO'
             ELSE 'OK' END AS SITUACAO,
        SUM(h.META) AS META, SUM(h.REALIZADO) AS REALIZADO
    FROM @Chaves c
    LEFT JOIN Meses a ON a.CHAVE = c.CHAVE AND a.DT_DATA = @MesReferencia
    LEFT JOIN Meses h ON h.CHAVE = a.CHAVE AND (a.APURACAO = 'M' OR h.DT_DATA = @MesReferencia)
    GROUP BY c.CHAVE, a.CHAVE, a.APURACAO, a.LINHAS
)
INSERT INTO @Resumo
SELECT CHAVE, APURACAO, ISNULL(LINHAS, 0), MESES, SITUACAO,
       CASE WHEN SITUACAO = 'OK' THEN META END, CASE WHEN SITUACAO = 'OK' THEN REALIZADO END
FROM Calculo;

-- 1. Compare com a tela e com o relatório do mesmo mês e das mesmas supervisões.
SELECT @MesReferencia AS MES, COUNT(*) AS SUPERVISOES, SUM(LINHAS_NO_MES) AS LINHAS_NO_MES,
    CASE WHEN COUNT(META) = COUNT(*) THEN SUM(META) END AS META_CALCULADA,
    CASE WHEN COUNT(REALIZADO) = COUNT(*) THEN SUM(REALIZADO) END AS REALIZADO_CALCULADO,
    @RealizadoSupera AS REALIZADO_SUPERA,
    CASE WHEN COUNT(REALIZADO) = COUNT(*) THEN CAST(SUM(REALIZADO) AS decimal(30,4)) - @RealizadoSupera END AS DIFERENCA
FROM @Resumo;

-- 2. Contribuição de cada supervisão. Mais de uma linha exige conferir a composição.
SELECT * FROM @Resumo ORDER BY CHAVE;

-- 3. Linhas originais do 272. GRUPO e ALVO_PADE são informativos, sem filtro na API.
SELECT l.*, COUNT(*) OVER (PARTITION BY l.CHAVE, l.DT_DATA) AS LINHAS_DA_CHAVE_NO_MES,
    CASE WHEN l.META = 0 AND l.REALIZADO <> 0 THEN 'REALIZADO COM META ZERO' END AS OBSERVACAO
FROM @Linhas l JOIN @Resumo r ON r.CHAVE = l.CHAVE
WHERE l.DT_DATA = @MesReferencia OR r.APURACAO = 'M'
ORDER BY l.CHAVE, l.DT_DATA DESC, l.GRUPO, l.ALVO_PADE;
