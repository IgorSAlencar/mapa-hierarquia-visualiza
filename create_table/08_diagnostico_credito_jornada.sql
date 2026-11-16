/*
Diagnóstico somente de leitura. Execute no mesmo servidor utilizado pela API.
Preencha a funcional apenas aqui; não é necessário compartilhá-la.
As regras abaixo reproduzem os filtros e a validação de padePerformance.js.
O início é identificado pelo primeiro registro de cada CHAVE + indicador no ano.
*/
SET NOCOUNT ON;

DECLARE @Funcional INT = NULL;                  -- Preencha com a funcional de acesso.
DECLARE @Perfil VARCHAR(20) = 'supervisor';      -- supervisor / coordenador / gerente_area
DECLARE @MesReferencia INT = NULL;              -- Ex.: 20260901. NULL = último mês disponível, como na tela.
DECLARE @Visao VARCHAR(10) = 'MENSAL';           -- MENSAL / ACUMULADO
DECLARE @Indicador INT = 290;                   -- 290 = Crédito na Jornada; 285 = Consórcio.

IF @Funcional IS NULL OR @Funcional <= 0
    THROW 50001, 'Preencha @Funcional com a funcional de acesso.', 1;
IF @Perfil NOT IN ('supervisor', 'coordenador', 'gerente_area')
    THROW 50002, 'Perfil inválido.', 1;
IF @Visao NOT IN ('MENSAL', 'ACUMULADO')
    THROW 50003, 'Visão inválida.', 1;
IF @Indicador IS NULL OR @Indicador <= 0
    THROW 50007, 'Indicador inválido.', 1;

DECLARE @TipoEntidade INT = CASE @Perfil WHEN 'supervisor' THEN 3 WHEN 'coordenador' THEN 4 ELSE 5 END;
DECLARE @Entidades TABLE (CHAVE INT PRIMARY KEY);
IF @Perfil = 'supervisor'
    INSERT INTO @Entidades SELECT DISTINCT CHAVE_SUPERVISAO FROM TESTE..TB_COORD_SUP
    WHERE COD_FUNC = @Funcional AND CHAVE_SUPERVISAO IS NOT NULL;
ELSE IF @Perfil = 'coordenador'
    INSERT INTO @Entidades SELECT DISTINCT CHAVE_COORDENACAO FROM TESTE..TB_COORD_COORDENADOR
    WHERE COD_FUNC = @Funcional AND CHAVE_COORDENACAO IS NOT NULL;
ELSE
    INSERT INTO @Entidades SELECT DISTINCT CHAVE_GERENCIA_AREA FROM TESTE..TB_COORD_GA
    WHERE COD_FUNC = @Funcional AND CHAVE_GERENCIA_AREA IS NOT NULL;

IF NOT EXISTS (SELECT 1 FROM @Entidades)
    THROW 50004, 'A funcional não possui vínculo para o perfil informado.', 1;

DECLARE @Hoje DATE = CONVERT(DATE, SYSDATETIMEOFFSET() AT TIME ZONE 'E. South America Standard Time');
DECLARE @Limite INT = YEAR(@Hoje) * 10000 + MONTH(@Hoje) * 100 + 1;
IF @Limite > 20261201 SET @Limite = 20261201;

-- A escolha automática de mês considera TODOS os indicadores.
IF @MesReferencia IS NULL
    SELECT @MesReferencia = MAX(s.DT_DATA)
    FROM PADE..TB_SUPERA_2026 AS s
    INNER JOIN @Entidades AS e ON e.CHAVE = s.CHAVE
    WHERE s.TIPO_ENTIDADE = @TipoEntidade
      AND s.DT_DATA BETWEEN 20260101 AND @Limite AND s.DT_DATA % 100 = 1;

IF @MesReferencia IS NULL
    THROW 50005, 'Não há mês disponível para este vínculo.', 1;
IF @MesReferencia NOT BETWEEN 20260101 AND @Limite
    OR @MesReferencia % 100 <> 1 OR (@MesReferencia / 100) % 100 NOT BETWEEN 1 AND 12
    THROW 50006, 'Informe o primeiro dia de um mês válido de 2026, até o mês atual.', 1;

DECLARE @Mes INT = (@MesReferencia / 100) % 100;
DECLARE @Base TABLE (
    CHAVE INT, DT_DATA INT, QTD_REGISTROS INT,
    META DECIMAL(38, 8), REALIZADO DECIMAL(38, 8), APURACAO VARCHAR(10),
    PRIMARY KEY (CHAVE, DT_DATA)
);

-- Um valor nulo ou apurações divergentes nas duplicatas invalidam a entidade no backend.
INSERT INTO @Base
SELECT s.CHAVE, s.DT_DATA, COUNT(*),
    CASE WHEN COUNT(s.META) = COUNT(*) THEN SUM(s.META) END,
    CASE WHEN COUNT(s.REALIZADO) = COUNT(*) THEN SUM(s.REALIZADO) END,
    CASE WHEN MIN(UPPER(LTRIM(RTRIM(COALESCE(s.APURACAO, '')))))
            = MAX(UPPER(LTRIM(RTRIM(COALESCE(s.APURACAO, '')))))
        THEN MIN(UPPER(LTRIM(RTRIM(COALESCE(s.APURACAO, ''))))) END
FROM PADE..TB_SUPERA_2026 AS s
INNER JOIN @Entidades AS e ON e.CHAVE = s.CHAVE
WHERE s.IND = @Indicador AND s.TIPO_ENTIDADE = @TipoEntidade
    AND s.DT_DATA BETWEEN 20260101 AND @MesReferencia AND s.DT_DATA % 100 = 1
GROUP BY s.CHAVE, s.DT_DATA;

DECLARE @Diagnostico TABLE (
    CHAVE INT, PRIMEIRO_MES_REGISTRADO INT, MOTIVO VARCHAR(60), APURACAO VARCHAR(10),
    QTD_REGISTROS INT, META_BASE DECIMAL(38, 8), REALIZADO_BASE DECIMAL(38, 8),
    META_ANTERIOR DECIMAL(38, 8), REALIZADO_ANTERIOR DECIMAL(38, 8)
);
INSERT INTO @Diagnostico
SELECT e.CHAVE, inicio.PRIMEIRO_MES,
    CASE
        WHEN atual.CHAVE IS NULL THEN 'SEM_REGISTRO_NO_MES_PARA_ESTA_ENTIDADE'
        WHEN atual.META IS NULL OR atual.REALIZADO IS NULL THEN 'META_OU_REALIZADO_NULO'
        WHEN atual.APURACAO IS NULL OR atual.APURACAO NOT IN ('A', 'M') THEN 'APURACAO_INVALIDA_OU_DIVERGENTE'
        WHEN @Indicador IN (64, 75, 141, 380) THEN 'OK'
        WHEN @Visao = 'MENSAL' AND atual.APURACAO = 'A' AND @MesReferencia > inicio.PRIMEIRO_MES
            AND (anterior.CHAVE IS NULL OR anterior.META IS NULL OR anterior.REALIZADO IS NULL
                OR anterior.APURACAO IS NULL OR anterior.APURACAO <> 'A') THEN 'SEM_BASE_ANTERIOR_VALIDA'
        WHEN @Visao = 'ACUMULADO' AND atual.APURACAO = 'M'
            AND (SELECT COUNT(*) FROM @Base AS hist WHERE hist.CHAVE = e.CHAVE
                AND hist.APURACAO = 'M' AND hist.META IS NOT NULL AND hist.REALIZADO IS NOT NULL)
                <> @Mes - (inicio.PRIMEIRO_MES / 100) % 100 + 1
            THEN 'HISTORICO_MENSAL_INCOMPLETO'
        ELSE 'OK'
    END,
    atual.APURACAO, atual.QTD_REGISTROS, atual.META, atual.REALIZADO, anterior.META, anterior.REALIZADO
FROM @Entidades AS e
OUTER APPLY (SELECT MIN(b.DT_DATA) AS PRIMEIRO_MES FROM @Base AS b WHERE b.CHAVE = e.CHAVE) AS inicio
LEFT JOIN @Base AS atual ON atual.CHAVE = e.CHAVE AND atual.DT_DATA = @MesReferencia
LEFT JOIN @Base AS anterior ON anterior.CHAVE = e.CHAVE AND anterior.DT_DATA = @MesReferencia - 100;

SELECT @Indicador AS INDICADOR, @MesReferencia AS MES_CONSULTADO, @TipoEntidade AS TIPO_ENTIDADE, @Visao AS VISAO,
    COUNT(*) AS ENTIDADES_VINCULADAS,
    SUM(CASE WHEN MOTIVO <> 'OK' THEN 1 ELSE 0 END) AS ENTIDADES_SEM_BASE_VALIDA,
    CASE WHEN MAX(CASE WHEN MOTIVO <> 'OK' THEN 1 ELSE 0 END) = 1
        THEN 'O backend devolve meta e realizado nulos para o total.'
        ELSE 'O backend deve devolver valores; conferir o mes, o vinculo e a resposta da API no ambiente da tela.'
    END AS RESULTADO
FROM @Diagnostico;

SELECT * FROM @Diagnostico ORDER BY CHAVE;

-- Ajuda a identificar diferença de mês, tipo de entidade e códigos de apuração na origem.
SELECT s.CHAVE, s.DT_DATA, s.TIPO_ENTIDADE, s.APURACAO,
    COUNT_BIG(*) AS QTD_REGISTROS, COUNT(s.META) AS COM_META, COUNT(s.REALIZADO) AS COM_REALIZADO
FROM PADE..TB_SUPERA_2026 AS s
INNER JOIN @Entidades AS e ON e.CHAVE = s.CHAVE
WHERE s.IND = @Indicador AND s.TIPO_ENTIDADE = @TipoEntidade
    AND s.DT_DATA BETWEEN 20260101 AND @Limite
GROUP BY s.CHAVE, s.DT_DATA, s.TIPO_ENTIDADE, s.APURACAO
ORDER BY s.CHAVE, s.DT_DATA DESC, s.TIPO_ENTIDADE, s.APURACAO;
