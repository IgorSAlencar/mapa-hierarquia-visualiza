USE [TESTE];
GO

SET NOCOUNT ON;
SET XACT_ABORT ON;
SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
SET ANSI_PADDING ON;
SET ANSI_WARNINGS ON;
SET ARITHABORT ON;
SET CONCAT_NULL_YIELDS_NULL ON;
SET NUMERIC_ROUNDABORT OFF;
GO

/*
  Cache materializado do mapa de produção.

  Este arquivo NÃO cria agendamento. Ele é idempotente e pode ser executado
  manualmente todos os dias: cria os objetos ausentes, atualiza a procedure e
  executa uma carga ao final.

  Ao atualizar as regras dos indicadores, reaplique este arquivo para atualizar
  a procedure e recalcular os valores e as classificações históricas do cache.

  A tabela mantém 15 competências. A aplicação publica as 12 mais recentes e
  usa as três anteriores para classificar a produção dos últimos quatro meses.
*/

IF OBJECT_ID(N'dbo.TB_MAPA_PRODUCAO_LOJA', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.TB_MAPA_PRODUCAO_LOJA (
        PERIODO                              INT            NOT NULL,
        CHAVE_LOJA                           BIGINT         NOT NULL,
        NOME_LOJA                            NVARCHAR(255)  NULL,
        COD_AG                               BIGINT         NULL,
        NOME_AG                              NVARCHAR(200)  NULL,
        MUNICIPIO_INFORMADO                  BIT            NOT NULL,
        COD_MUNICIPIO                        VARCHAR(7)      NULL,
        NOME_MUNICIPIO                       NVARCHAR(200)  NULL,
        UF                                   CHAR(2)         NULL,
        LONGITUDE                            FLOAT          NULL,
        LATITUDE                             FLOAT          NULL,

        QTD_TRX_CONTABIL                     FLOAT          NOT NULL,
        QTD_TRX_NEGOCIO                      FLOAT          NOT NULL,
        QTD_CONTAS                           FLOAT          NOT NULL,
        QTD_CARTAO                           FLOAT          NOT NULL,
        QTD_CRED                             FLOAT          NOT NULL,
        VLR_CRED                             FLOAT          NOT NULL,
        QTD_CONSIG                           FLOAT          NOT NULL,
        VLR_CONSIG                           FLOAT          NOT NULL,
        QTD_LIME                             FLOAT          NOT NULL,
        VLR_LIME                             FLOAT          NOT NULL,
        QTD_CREDITO_PARCELADO                FLOAT          NOT NULL,
        VLR_CREDITO_PARCELADO                FLOAT          NOT NULL,
        QTD_FGTS                             FLOAT          NOT NULL,
        SEG_TOTAL                            FLOAT          NOT NULL,
        QTD_VIDA                             FLOAT          NOT NULL,
        QTD_MICRO                            FLOAT          NOT NULL,
        QTD_RESIDENCIAL                      FLOAT          NOT NULL,
        QTD_DENTAL                           FLOAT          NOT NULL,
        QTD_SUPER                            FLOAT          NOT NULL,
        QTD_SEG_DEBITO                       FLOAT          NOT NULL,

        PRODUZIU_4M_QTD_TRX_CONTABIL         BIT            NOT NULL,
        PRODUZIU_4M_QTD_TRX_NEGOCIO          BIT            NOT NULL,
        PRODUZIU_4M_QTD_CONTAS               BIT            NOT NULL,
        PRODUZIU_4M_QTD_CARTAO               BIT            NOT NULL,
        PRODUZIU_4M_QTD_CRED                 BIT            NOT NULL,
        PRODUZIU_4M_VLR_CRED                 BIT            NOT NULL,
        PRODUZIU_4M_QTD_CONSIG               BIT            NOT NULL,
        PRODUZIU_4M_VLR_CONSIG               BIT            NOT NULL,
        PRODUZIU_4M_QTD_LIME                 BIT            NOT NULL,
        PRODUZIU_4M_VLR_LIME                 BIT            NOT NULL,
        PRODUZIU_4M_QTD_CREDITO_PARCELADO    BIT            NOT NULL,
        PRODUZIU_4M_VLR_CREDITO_PARCELADO    BIT            NOT NULL,
        PRODUZIU_4M_QTD_FGTS                 BIT            NOT NULL,
        PRODUZIU_4M_SEG_TOTAL                BIT            NOT NULL,
        PRODUZIU_4M_QTD_VIDA                 BIT            NOT NULL,
        PRODUZIU_4M_QTD_MICRO                BIT            NOT NULL,
        PRODUZIU_4M_QTD_RESIDENCIAL          BIT            NOT NULL,
        PRODUZIU_4M_QTD_DENTAL               BIT            NOT NULL,
        PRODUZIU_4M_QTD_SUPER                BIT            NOT NULL,
        PRODUZIU_4M_QTD_SEG_DEBITO           BIT            NOT NULL,

        ATUALIZADO_EM_UTC                    DATETIME2(0)   NOT NULL,

        CONSTRAINT PK_TB_MAPA_PRODUCAO_LOJA
            PRIMARY KEY CLUSTERED (PERIODO, CHAVE_LOJA),
        CONSTRAINT CK_TB_MAPA_PRODUCAO_LOJA_PERIODO
            CHECK (PERIODO BETWEEN 200001 AND 209912 AND PERIODO % 100 BETWEEN 1 AND 12)
    );

END;
GO

IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE object_id = OBJECT_ID(N'dbo.TB_MAPA_PRODUCAO_LOJA')
      AND name = N'IX_TB_MAPA_PRODUCAO_LOJA_ESCOPO'
)
    CREATE INDEX IX_TB_MAPA_PRODUCAO_LOJA_ESCOPO
        ON dbo.TB_MAPA_PRODUCAO_LOJA (PERIODO, UF, COD_MUNICIPIO)
        INCLUDE (CHAVE_LOJA, COD_AG, MUNICIPIO_INFORMADO);
GO

IF OBJECT_ID(N'dbo.TB_MAPA_PRODUCAO_CARGA', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.TB_MAPA_PRODUCAO_CARGA (
        CARGA_ID            BIGINT IDENTITY(1, 1) NOT NULL,
        INICIADO_EM_UTC     DATETIME2(0)          NOT NULL,
        FINALIZADO_EM_UTC   DATETIME2(0)          NULL,
        STATUS              VARCHAR(20)           NOT NULL,
        QUANTIDADE_LINHAS   BIGINT                NULL,
        PERIODO_INICIAL     INT                   NULL,
        PERIODO_FINAL       INT                   NULL,
        MENSAGEM_ERRO       NVARCHAR(4000)        NULL,
        CONSTRAINT PK_TB_MAPA_PRODUCAO_CARGA PRIMARY KEY (CARGA_ID),
        CONSTRAINT CK_TB_MAPA_PRODUCAO_CARGA_STATUS
            CHECK (STATUS IN ('EM_EXECUCAO', 'CONCLUIDA', 'ERRO'))
    );

END;
GO

IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE object_id = OBJECT_ID(N'dbo.TB_MAPA_PRODUCAO_CARGA')
      AND name = N'IX_TB_MAPA_PRODUCAO_CARGA_DATA'
)
    CREATE INDEX IX_TB_MAPA_PRODUCAO_CARGA_DATA
        ON dbo.TB_MAPA_PRODUCAO_CARGA (INICIADO_EM_UTC DESC);
GO

CREATE OR ALTER PROCEDURE dbo.SP_ATUALIZAR_MAPA_PRODUCAO_LOJA
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE @CargaId BIGINT;
    DECLARE @LockResult INT;
    DECLARE @LockAdquirido BIT = 0;
    DECLARE @QuantidadeLinhas BIGINT;
    DECLARE @PeriodoInicial INT;
    DECLARE @PeriodoFinal INT;

    INSERT dbo.TB_MAPA_PRODUCAO_CARGA (INICIADO_EM_UTC, STATUS)
    VALUES (SYSUTCDATETIME(), 'EM_EXECUCAO');
    SET @CargaId = SCOPE_IDENTITY();

    BEGIN TRY
        EXEC @LockResult = sys.sp_getapplock
            @Resource = N'TESTE.MAPA_PRODUCAO_LOJA.CARGA',
            @LockMode = 'Exclusive',
            @LockOwner = 'Session',
            @LockTimeout = 0;

        IF @LockResult < 0
            THROW 51070, 'Já existe uma atualização do mapa de produção em execução.', 1;
        SET @LockAdquirido = 1;

        CREATE TABLE #Periodos (
            PERIODO INT NOT NULL PRIMARY KEY,
            DATA_PERIODO DATE NOT NULL
        );

        INSERT #Periodos (PERIODO, DATA_PERIODO)
        SELECT TOP (15)
            periodo,
            DATEFROMPARTS(periodo / 100, periodo % 100, 1)
        FROM (
            SELECT DISTINCT TRY_CONVERT(int, PERIODO) AS periodo
            FROM DATAWAREHOUSE..TB_INDICADORES_BE
        ) AS fonte
        WHERE periodo BETWEEN 200001 AND YEAR(GETDATE()) * 100 + MONTH(GETDATE())
          AND periodo % 100 BETWEEN 1 AND 12
        ORDER BY periodo DESC;

        IF NOT EXISTS (SELECT 1 FROM #Periodos)
            THROW 51071, 'Nenhuma competência válida foi encontrada em TB_INDICADORES_BE.', 1;

        IF NOT EXISTS (SELECT 1 FROM DATALAKE..DL_BRADESCO_EXPRESSO)
            THROW 51072, 'Nenhuma loja foi encontrada em DL_BRADESCO_EXPRESSO.', 1;

        IF EXISTS (
            SELECT 1
            FROM DATAWAREHOUSE..TB_INDICADORES_BE AS A
            INNER JOIN #Periodos AS P ON P.PERIODO = TRY_CONVERT(int, A.PERIODO)
            GROUP BY TRY_CONVERT(int, A.PERIODO), TRY_CONVERT(bigint, A.CHAVE_LOJA)
            HAVING COUNT(*) > 1
        )
            THROW 51073, 'TB_INDICADORES_BE possui mais de uma linha para a mesma loja e competência.', 1;

        ;WITH ConsortiumProduction AS (
            SELECT
                TRY_CONVERT(int, C.ANO_MES) AS PERIODO,
                TRY_CONVERT(bigint, C.CHAVE_LOJA) AS CHAVE_LOJA,
                SUM(ISNULL(C.REALIZADO, 0)) AS REALIZADO
            FROM PADE..REALIZADO_CREDITO_CONCEDIDO AS C
            INNER JOIN #Periodos AS P ON P.PERIODO = TRY_CONVERT(int, C.ANO_MES)
            WHERE C.INDICADOR = 'CONSORCIO'
            GROUP BY TRY_CONVERT(int, C.ANO_MES), TRY_CONVERT(bigint, C.CHAVE_LOJA)
        ),
        StoreUniverse AS (
            SELECT
                TRY_CONVERT(bigint, S.CHAVE_LOJA) AS CHAVE_LOJA,
                MAX(LEFT(LTRIM(RTRIM(CONVERT(nvarchar(max), S.NOME_LOJA))), 255)) AS NOME_LOJA,
                MAX(TRY_CONVERT(bigint, S.COD_AG_LOJA)) AS COD_AG,
                MAX(LEFT(LTRIM(RTRIM(CONVERT(nvarchar(max), S.NOME_AG))), 200)) AS NOME_AG,
                CAST(MAX(CASE WHEN S.CD_MUNIC IS NULL THEN 0 ELSE 1 END) AS bit) AS MUNICIPIO_INFORMADO,
                MAX(CASE
                    WHEN TRY_CONVERT(float, S.CD_MUNIC) IS NULL THEN NULL
                    ELSE RIGHT(
                        REPLICATE('0', 7)
                          + LTRIM(RTRIM(STR(ROUND(TRY_CONVERT(float, S.CD_MUNIC), 0), 20, 0))),
                        7
                    )
                END) AS COD_MUNICIPIO,
                MAX(LEFT(LTRIM(RTRIM(CONVERT(nvarchar(max), S.MUNICIPIO))), 200)) AS NOME_MUNICIPIO,
                MAX(LEFT(UPPER(LTRIM(RTRIM(CONVERT(varchar(max), S.UF)))), 2)) AS UF
            FROM DATALAKE..DL_BRADESCO_EXPRESSO AS S
            WHERE TRY_CONVERT(bigint, S.CHAVE_LOJA) IS NOT NULL
            GROUP BY TRY_CONVERT(bigint, S.CHAVE_LOJA)
        ),
        Coordinates AS (
            SELECT
                TRY_CONVERT(bigint, C.CHAVE_LOJA) AS CHAVE_LOJA,
                MAX(TRY_CONVERT(float, C.LONGITUDE)) AS LONGITUDE,
                MAX(TRY_CONVERT(float, C.LATITUDE)) AS LATITUDE
            FROM dbo.TB_COORD_BE_IGOR AS C
            WHERE TRY_CONVERT(bigint, C.CHAVE_LOJA) IS NOT NULL
            GROUP BY TRY_CONVERT(bigint, C.CHAVE_LOJA)
        )
        SELECT
            P.PERIODO,
            P.DATA_PERIODO,
            S.CHAVE_LOJA,
            S.NOME_LOJA,
            S.COD_AG,
            S.NOME_AG,
            S.MUNICIPIO_INFORMADO,
            S.COD_MUNICIPIO,
            S.NOME_MUNICIPIO,
            S.UF,
            C.LONGITUDE,
            C.LATITUDE,

            CAST(ISNULL(A.QTD_TRX_CONTABIL_DTLHES, 0) AS float) AS QTD_TRX_CONTABIL,
            CAST(CASE
                WHEN P.PERIODO <= 202606 THEN
                    ISNULL(A.QTD_CONTAS_TABLET_POS, 0)
                    + ISNULL(A.QTD_CONTA_SALARIO, 0)
                    + ISNULL(A.QTD_CONSIG_AVERBADO, 0)
                    + ISNULL(A.QTD_CONSIG_AVERBADO_PLATAF, 0)
                    + ISNULL(A.QTD_LIME_DTLHES, 0)
                    + ISNULL(A.QTD_LIME_DTLHES_PLATAFORMA, 0)
                    + ISNULL(A.QTD_CREDITO_PARCEL_DTLHES, 0)
                    + ISNULL(A.QTD_CARTAO_CONTRATADO, 0)
                    + ISNULL(A.QTD_CARTAO_CONTRATADO_PLATAFORMA, 0)
                    + ISNULL(A.QTD_CARTAO_AVULSO_PLATAFORMA, 0)
                    + ISNULL(A.QTD_FGTS, 0)
                    + ISNULL(A.QTD_MICRO_VIVAVIDA, 0)
                    + ISNULL(A.QTD_MICROSSEGUROS, 0)
                    + ISNULL(A.QTD_SEG_RESIDENCIAL, 0)
                    + ISNULL(A.QTD_PLANO_ODONTO, 0)
                    + ISNULL(A.QTD_DEPENDENTES_ODONTO, 0)
                    + ISNULL(A.QTD_SUPER_PROTEGIDO, 0)
                    + ISNULL(A.QTD_SUPERPROTEGIDO_PLATAFORMA, 0)
                    + ISNULL(A.QTD_SEG_CARTAO_DEB_CTA, 0)
                    + ISNULL(A.QTD_SEG_CARTAO_DEB_DESBL, 0)
                    + (ISNULL(A.VLR_EXP_SORTE, 0) / 50.0)
                ELSE
                    ISNULL(A.QTD_CONTAS_TABLET_POS, 0)
                    + ISNULL(A.QTD_CONTA_SALARIO, 0)
                    + ISNULL(A.QTD_CONSIG_AVERBADO, 0)
                    + ISNULL(A.QTD_CONSIG_AVERBADO_PLATAF, 0)
                    + ISNULL(A.QTD_LIME_DTLHES, 0)
                    + ISNULL(A.QTD_LIME_DTLHES_PLATAFORMA, 0)
                    + ISNULL(A.QTD_CREDITO_PARCEL_DTLHES, 0)
                    + ISNULL(A.QTD_CARTAO_CONTRATADO, 0)
                    + ISNULL(A.QTD_CARTAO_CONTRATADO_PLATAFORMA, 0)
                    + ISNULL(A.QTD_CARTAO_AVULSO_PLATAFORMA, 0)
                    + ISNULL(A.QTD_FGTS, 0)
                    + FLOOR(ISNULL(A.QTD_MICRO_VIVAVIDA, 0) / 3.0)
                    + FLOOR(ISNULL(A.QTD_MICROSSEGUROS, 0) / 3.0)
                    + ISNULL(A.QTD_SEG_RESIDENCIAL, 0)
                    + ISNULL(A.QTD_PLANO_ODONTO, 0)
                    + ISNULL(A.QTD_DEPENDENTES_ODONTO, 0)
                    + ISNULL(A.QTD_SUPER_PROTEGIDO, 0)
                    + ISNULL(A.QTD_SUPERPROTEGIDO_PLATAFORMA, 0)
                    + ISNULL(A.QTD_SEG_CARTAO_DEB_CTA, 0)
                    + ISNULL(A.QTD_SEG_CARTAO_DEB_DESBL, 0)
                    + CASE WHEN ISNULL(E.REALIZADO, 0) > 0 THEN 1 ELSE 0 END
                    + FLOOR(ISNULL(A.VLR_EXP_SORTE, 0) / 50.0)
            END AS float) AS QTD_TRX_NEGOCIO,
            CAST(ISNULL(A.QTD_CONTAS_TABLET_POS, 0) + ISNULL(A.QTD_CONTA_SALARIO, 0) AS float) AS QTD_CONTAS,
            CAST(ISNULL(A.QTD_CARTAO_CONTRATADO, 0) + ISNULL(A.QTD_CARTAO_CONTRATADO_PLATAFORMA, 0) + ISNULL(A.QTD_CARTAO_AVULSO_PLATAFORMA, 0) AS float) AS QTD_CARTAO,
            CAST(ISNULL(A.QTD_CONSIG_AVERBADO, 0) + ISNULL(A.QTD_CONSIG_AVERBADO_PLATAF, 0) + ISNULL(A.QTD_CRED_CONSIG_PUB_AVERB, 0) + ISNULL(A.QTD_CRED_CONSIG_PRIV_AVERB, 0) + ISNULL(A.QTD_LIME_DTLHES, 0) + ISNULL(A.QTD_LIME_DTLHES_PLATAFORMA, 0) + ISNULL(A.QTD_CREDITO_PARCEL_DTLHES, 0) AS float) AS QTD_CRED,
            CAST(ISNULL(A.VLR_CONSIG_CONTRATO_AVERBADO, 0) + ISNULL(A.VLR_CONSIG_CONTRATO_AVERBADO_PLATAF, 0) + ISNULL(A.VLR_EMPRESTIMO_CRED_CONSIG_PUB_AVERB, 0) + ISNULL(A.VLR_EMPRESTIMO_CRED_CONSIG_PRIV_AVERB, 0) + ISNULL(A.VLR_LIME_DTLHES_EMPRESTIMO, 0) + ISNULL(A.VLR_LIME_DTLHES_EMPRESTIMO_PLATAFORMA, 0) + ISNULL(A.VLR_CREDITO_PARCEL_DTLHES_EMPRESTIMO, 0) AS float) AS VLR_CRED,
            CAST(ISNULL(A.QTD_CONSIG_AVERBADO, 0) + ISNULL(A.QTD_CONSIG_AVERBADO_PLATAF, 0) + ISNULL(A.QTD_CRED_CONSIG_PUB_AVERB, 0) + ISNULL(A.QTD_CRED_CONSIG_PRIV_AVERB, 0) AS float) AS QTD_CONSIG,
            CAST(ISNULL(A.VLR_CONSIG_CONTRATO_AVERBADO, 0) + ISNULL(A.VLR_CONSIG_CONTRATO_AVERBADO_PLATAF, 0) + ISNULL(A.VLR_EMPRESTIMO_CRED_CONSIG_PUB_AVERB, 0) + ISNULL(A.VLR_EMPRESTIMO_CRED_CONSIG_PRIV_AVERB, 0) AS float) AS VLR_CONSIG,
            CAST(ISNULL(A.QTD_LIME_DTLHES, 0) + ISNULL(A.QTD_LIME_DTLHES_PLATAFORMA, 0) AS float) AS QTD_LIME,
            CAST(ISNULL(A.VLR_LIME_DTLHES_EMPRESTIMO, 0) + ISNULL(A.VLR_LIME_DTLHES_EMPRESTIMO_PLATAFORMA, 0) AS float) AS VLR_LIME,
            CAST(ISNULL(A.QTD_CREDITO_PARCEL_DTLHES, 0) AS float) AS QTD_CREDITO_PARCELADO,
            CAST(ISNULL(A.VLR_CREDITO_PARCEL_DTLHES_EMPRESTIMO, 0) AS float) AS VLR_CREDITO_PARCELADO,
            CAST(ISNULL(A.QTD_FGTS, 0) AS float) AS QTD_FGTS,
            CAST(ISNULL(A.QTD_MICROSSEGUROS, 0) + ISNULL(A.QTD_MICRO_VIVAVIDA, 0) + ISNULL(A.QTD_SUPER_PROTEGIDO, 0) + ISNULL(A.QTD_SUPERPROTEGIDO_PLATAFORMA, 0) + ISNULL(A.QTD_CONTA_SALARIO_SUPERPROTEGIDO_CONTRATADO, 0) + ISNULL(A.QTD_SEG_RESIDENCIAL, 0) + ISNULL(A.QTD_TITULO_EXP_SORTE, 0) + ISNULL(A.QTD_PLANO_ODONTO, 0) + ISNULL(A.QTD_DEPENDENTES_ODONTO, 0) + ISNULL(A.QTD_SEG_CARTAO_DEB_CTA, 0) + ISNULL(A.QTD_SEG_CARTAO_DEB_DESBL, 0) + ISNULL(A.QTD_CONTA_SALARIO_SEG_CART_DEB_CONTRATADO, 0) AS float) AS SEG_TOTAL,
            CAST(ISNULL(A.QTD_MICRO_VIVAVIDA, 0) AS float) AS QTD_VIDA,
            CAST(ISNULL(A.QTD_MICROSSEGUROS, 0) AS float) AS QTD_MICRO,
            CAST(ISNULL(A.QTD_SEG_RESIDENCIAL, 0) AS float) AS QTD_RESIDENCIAL,
            CAST(ISNULL(A.QTD_PLANO_ODONTO, 0) + ISNULL(A.QTD_DEPENDENTES_ODONTO, 0) AS float) AS QTD_DENTAL,
            CAST(ISNULL(A.QTD_SUPER_PROTEGIDO, 0) + ISNULL(A.QTD_SUPERPROTEGIDO_PLATAFORMA, 0) + ISNULL(A.QTD_CONTA_SALARIO_SUPERPROTEGIDO_CONTRATADO, 0) AS float) AS QTD_SUPER,
            CAST(ISNULL(A.QTD_SEG_CARTAO_DEB_CTA, 0) + ISNULL(A.QTD_SEG_CARTAO_DEB_DESBL, 0) + ISNULL(A.QTD_CONTA_SALARIO_SEG_CART_DEB_CONTRATADO, 0) AS float) AS QTD_SEG_DEBITO
        INTO #Valores
        FROM StoreUniverse AS S
        CROSS JOIN #Periodos AS P
        LEFT JOIN DATAWAREHOUSE..TB_INDICADORES_BE AS A
          ON TRY_CONVERT(bigint, A.CHAVE_LOJA) = S.CHAVE_LOJA
         AND TRY_CONVERT(int, A.PERIODO) = P.PERIODO
        LEFT JOIN ConsortiumProduction AS E
          ON E.CHAVE_LOJA = S.CHAVE_LOJA
         AND E.PERIODO = P.PERIODO
        LEFT JOIN Coordinates AS C
          ON C.CHAVE_LOJA = S.CHAVE_LOJA;

        CREATE UNIQUE CLUSTERED INDEX IX_Valores_LojaPeriodo
            ON #Valores (CHAVE_LOJA, PERIODO);

        SELECT
            V.PERIODO,
            V.CHAVE_LOJA,
            V.NOME_LOJA,
            V.COD_AG,
            V.NOME_AG,
            V.MUNICIPIO_INFORMADO,
            V.COD_MUNICIPIO,
            V.NOME_MUNICIPIO,
            V.UF,
            V.LONGITUDE,
            V.LATITUDE,
            V.QTD_TRX_CONTABIL,
            V.QTD_TRX_NEGOCIO,
            V.QTD_CONTAS,
            V.QTD_CARTAO,
            V.QTD_CRED,
            V.VLR_CRED,
            V.QTD_CONSIG,
            V.VLR_CONSIG,
            V.QTD_LIME,
            V.VLR_LIME,
            V.QTD_CREDITO_PARCELADO,
            V.VLR_CREDITO_PARCELADO,
            V.QTD_FGTS,
            V.SEG_TOTAL,
            V.QTD_VIDA,
            V.QTD_MICRO,
            V.QTD_RESIDENCIAL,
            V.QTD_DENTAL,
            V.QTD_SUPER,
            V.QTD_SEG_DEBITO,
            CAST(H.PRODUZIU_4M_QTD_TRX_CONTABIL AS bit) AS PRODUZIU_4M_QTD_TRX_CONTABIL,
            CAST(H.PRODUZIU_4M_QTD_TRX_NEGOCIO AS bit) AS PRODUZIU_4M_QTD_TRX_NEGOCIO,
            CAST(H.PRODUZIU_4M_QTD_CONTAS AS bit) AS PRODUZIU_4M_QTD_CONTAS,
            CAST(H.PRODUZIU_4M_QTD_CARTAO AS bit) AS PRODUZIU_4M_QTD_CARTAO,
            CAST(H.PRODUZIU_4M_QTD_CRED AS bit) AS PRODUZIU_4M_QTD_CRED,
            CAST(H.PRODUZIU_4M_VLR_CRED AS bit) AS PRODUZIU_4M_VLR_CRED,
            CAST(H.PRODUZIU_4M_QTD_CONSIG AS bit) AS PRODUZIU_4M_QTD_CONSIG,
            CAST(H.PRODUZIU_4M_VLR_CONSIG AS bit) AS PRODUZIU_4M_VLR_CONSIG,
            CAST(H.PRODUZIU_4M_QTD_LIME AS bit) AS PRODUZIU_4M_QTD_LIME,
            CAST(H.PRODUZIU_4M_VLR_LIME AS bit) AS PRODUZIU_4M_VLR_LIME,
            CAST(H.PRODUZIU_4M_QTD_CREDITO_PARCELADO AS bit) AS PRODUZIU_4M_QTD_CREDITO_PARCELADO,
            CAST(H.PRODUZIU_4M_VLR_CREDITO_PARCELADO AS bit) AS PRODUZIU_4M_VLR_CREDITO_PARCELADO,
            CAST(H.PRODUZIU_4M_QTD_FGTS AS bit) AS PRODUZIU_4M_QTD_FGTS,
            CAST(H.PRODUZIU_4M_SEG_TOTAL AS bit) AS PRODUZIU_4M_SEG_TOTAL,
            CAST(H.PRODUZIU_4M_QTD_VIDA AS bit) AS PRODUZIU_4M_QTD_VIDA,
            CAST(H.PRODUZIU_4M_QTD_MICRO AS bit) AS PRODUZIU_4M_QTD_MICRO,
            CAST(H.PRODUZIU_4M_QTD_RESIDENCIAL AS bit) AS PRODUZIU_4M_QTD_RESIDENCIAL,
            CAST(H.PRODUZIU_4M_QTD_DENTAL AS bit) AS PRODUZIU_4M_QTD_DENTAL,
            CAST(H.PRODUZIU_4M_QTD_SUPER AS bit) AS PRODUZIU_4M_QTD_SUPER,
            CAST(H.PRODUZIU_4M_QTD_SEG_DEBITO AS bit) AS PRODUZIU_4M_QTD_SEG_DEBITO,
            SYSUTCDATETIME() AS ATUALIZADO_EM_UTC
        INTO #CacheNovo
        FROM #Valores AS V
        OUTER APPLY (
            SELECT
                MAX(CASE WHEN HV.QTD_TRX_CONTABIL <> 0 THEN 1 ELSE 0 END) AS PRODUZIU_4M_QTD_TRX_CONTABIL,
                MAX(CASE WHEN HV.QTD_TRX_NEGOCIO <> 0 THEN 1 ELSE 0 END) AS PRODUZIU_4M_QTD_TRX_NEGOCIO,
                MAX(CASE WHEN HV.QTD_CONTAS <> 0 THEN 1 ELSE 0 END) AS PRODUZIU_4M_QTD_CONTAS,
                MAX(CASE WHEN HV.QTD_CARTAO <> 0 THEN 1 ELSE 0 END) AS PRODUZIU_4M_QTD_CARTAO,
                MAX(CASE WHEN HV.QTD_CRED <> 0 THEN 1 ELSE 0 END) AS PRODUZIU_4M_QTD_CRED,
                MAX(CASE WHEN HV.VLR_CRED <> 0 THEN 1 ELSE 0 END) AS PRODUZIU_4M_VLR_CRED,
                MAX(CASE WHEN HV.QTD_CONSIG <> 0 THEN 1 ELSE 0 END) AS PRODUZIU_4M_QTD_CONSIG,
                MAX(CASE WHEN HV.VLR_CONSIG <> 0 THEN 1 ELSE 0 END) AS PRODUZIU_4M_VLR_CONSIG,
                MAX(CASE WHEN HV.QTD_LIME <> 0 THEN 1 ELSE 0 END) AS PRODUZIU_4M_QTD_LIME,
                MAX(CASE WHEN HV.VLR_LIME <> 0 THEN 1 ELSE 0 END) AS PRODUZIU_4M_VLR_LIME,
                MAX(CASE WHEN HV.QTD_CREDITO_PARCELADO <> 0 THEN 1 ELSE 0 END) AS PRODUZIU_4M_QTD_CREDITO_PARCELADO,
                MAX(CASE WHEN HV.VLR_CREDITO_PARCELADO <> 0 THEN 1 ELSE 0 END) AS PRODUZIU_4M_VLR_CREDITO_PARCELADO,
                MAX(CASE WHEN HV.QTD_FGTS <> 0 THEN 1 ELSE 0 END) AS PRODUZIU_4M_QTD_FGTS,
                MAX(CASE WHEN HV.SEG_TOTAL <> 0 THEN 1 ELSE 0 END) AS PRODUZIU_4M_SEG_TOTAL,
                MAX(CASE WHEN HV.QTD_VIDA <> 0 THEN 1 ELSE 0 END) AS PRODUZIU_4M_QTD_VIDA,
                MAX(CASE WHEN HV.QTD_MICRO <> 0 THEN 1 ELSE 0 END) AS PRODUZIU_4M_QTD_MICRO,
                MAX(CASE WHEN HV.QTD_RESIDENCIAL <> 0 THEN 1 ELSE 0 END) AS PRODUZIU_4M_QTD_RESIDENCIAL,
                MAX(CASE WHEN HV.QTD_DENTAL <> 0 THEN 1 ELSE 0 END) AS PRODUZIU_4M_QTD_DENTAL,
                MAX(CASE WHEN HV.QTD_SUPER <> 0 THEN 1 ELSE 0 END) AS PRODUZIU_4M_QTD_SUPER,
                MAX(CASE WHEN HV.QTD_SEG_DEBITO <> 0 THEN 1 ELSE 0 END) AS PRODUZIU_4M_QTD_SEG_DEBITO
            FROM #Valores AS HV
            WHERE HV.CHAVE_LOJA = V.CHAVE_LOJA
              AND HV.DATA_PERIODO BETWEEN DATEADD(month, -3, V.DATA_PERIODO) AND V.DATA_PERIODO
        ) AS H;

        SELECT
            @QuantidadeLinhas = COUNT_BIG(*),
            @PeriodoInicial = MIN(PERIODO),
            @PeriodoFinal = MAX(PERIODO)
        FROM #CacheNovo;

        IF ISNULL(@QuantidadeLinhas, 0) = 0
            THROW 51074, 'A carga temporária do mapa de produção ficou vazia.', 1;

        IF EXISTS (
            SELECT 1
            FROM #CacheNovo
            GROUP BY PERIODO, CHAVE_LOJA
            HAVING COUNT(*) > 1
        )
            THROW 51075, 'A carga temporária gerou chaves de loja e competência duplicadas.', 1;

        BEGIN TRANSACTION;

        TRUNCATE TABLE dbo.TB_MAPA_PRODUCAO_LOJA;

        INSERT dbo.TB_MAPA_PRODUCAO_LOJA (
            PERIODO, CHAVE_LOJA, NOME_LOJA, COD_AG, NOME_AG,
            MUNICIPIO_INFORMADO, COD_MUNICIPIO, NOME_MUNICIPIO, UF, LONGITUDE, LATITUDE,
            QTD_TRX_CONTABIL, QTD_TRX_NEGOCIO, QTD_CONTAS, QTD_CARTAO, QTD_CRED, VLR_CRED,
            QTD_CONSIG, VLR_CONSIG, QTD_LIME, VLR_LIME, QTD_CREDITO_PARCELADO,
            VLR_CREDITO_PARCELADO, QTD_FGTS, SEG_TOTAL, QTD_VIDA, QTD_MICRO,
            QTD_RESIDENCIAL, QTD_DENTAL, QTD_SUPER, QTD_SEG_DEBITO,
            PRODUZIU_4M_QTD_TRX_CONTABIL, PRODUZIU_4M_QTD_TRX_NEGOCIO,
            PRODUZIU_4M_QTD_CONTAS, PRODUZIU_4M_QTD_CARTAO, PRODUZIU_4M_QTD_CRED,
            PRODUZIU_4M_VLR_CRED, PRODUZIU_4M_QTD_CONSIG, PRODUZIU_4M_VLR_CONSIG,
            PRODUZIU_4M_QTD_LIME, PRODUZIU_4M_VLR_LIME,
            PRODUZIU_4M_QTD_CREDITO_PARCELADO, PRODUZIU_4M_VLR_CREDITO_PARCELADO,
            PRODUZIU_4M_QTD_FGTS, PRODUZIU_4M_SEG_TOTAL, PRODUZIU_4M_QTD_VIDA,
            PRODUZIU_4M_QTD_MICRO, PRODUZIU_4M_QTD_RESIDENCIAL,
            PRODUZIU_4M_QTD_DENTAL, PRODUZIU_4M_QTD_SUPER,
            PRODUZIU_4M_QTD_SEG_DEBITO, ATUALIZADO_EM_UTC
        )
        SELECT
            PERIODO, CHAVE_LOJA, NOME_LOJA, COD_AG, NOME_AG,
            MUNICIPIO_INFORMADO, COD_MUNICIPIO, NOME_MUNICIPIO, UF, LONGITUDE, LATITUDE,
            QTD_TRX_CONTABIL, QTD_TRX_NEGOCIO, QTD_CONTAS, QTD_CARTAO, QTD_CRED, VLR_CRED,
            QTD_CONSIG, VLR_CONSIG, QTD_LIME, VLR_LIME, QTD_CREDITO_PARCELADO,
            VLR_CREDITO_PARCELADO, QTD_FGTS, SEG_TOTAL, QTD_VIDA, QTD_MICRO,
            QTD_RESIDENCIAL, QTD_DENTAL, QTD_SUPER, QTD_SEG_DEBITO,
            PRODUZIU_4M_QTD_TRX_CONTABIL, PRODUZIU_4M_QTD_TRX_NEGOCIO,
            PRODUZIU_4M_QTD_CONTAS, PRODUZIU_4M_QTD_CARTAO, PRODUZIU_4M_QTD_CRED,
            PRODUZIU_4M_VLR_CRED, PRODUZIU_4M_QTD_CONSIG, PRODUZIU_4M_VLR_CONSIG,
            PRODUZIU_4M_QTD_LIME, PRODUZIU_4M_VLR_LIME,
            PRODUZIU_4M_QTD_CREDITO_PARCELADO, PRODUZIU_4M_VLR_CREDITO_PARCELADO,
            PRODUZIU_4M_QTD_FGTS, PRODUZIU_4M_SEG_TOTAL, PRODUZIU_4M_QTD_VIDA,
            PRODUZIU_4M_QTD_MICRO, PRODUZIU_4M_QTD_RESIDENCIAL,
            PRODUZIU_4M_QTD_DENTAL, PRODUZIU_4M_QTD_SUPER,
            PRODUZIU_4M_QTD_SEG_DEBITO, ATUALIZADO_EM_UTC
        FROM #CacheNovo;

        COMMIT TRANSACTION;

        UPDATE dbo.TB_MAPA_PRODUCAO_CARGA
        SET
            FINALIZADO_EM_UTC = SYSUTCDATETIME(),
            STATUS = 'CONCLUIDA',
            QUANTIDADE_LINHAS = @QuantidadeLinhas,
            PERIODO_INICIAL = @PeriodoInicial,
            PERIODO_FINAL = @PeriodoFinal,
            MENSAGEM_ERRO = NULL
        WHERE CARGA_ID = @CargaId;

        EXEC sys.sp_releaseapplock
            @Resource = N'TESTE.MAPA_PRODUCAO_LOJA.CARGA',
            @LockOwner = 'Session';
        SET @LockAdquirido = 0;
    END TRY
    BEGIN CATCH
        IF XACT_STATE() <> 0 ROLLBACK TRANSACTION;

        UPDATE dbo.TB_MAPA_PRODUCAO_CARGA
        SET
            FINALIZADO_EM_UTC = SYSUTCDATETIME(),
            STATUS = 'ERRO',
            MENSAGEM_ERRO = LEFT(ERROR_MESSAGE(), 4000)
        WHERE CARGA_ID = @CargaId;

        IF @LockAdquirido = 1
            EXEC sys.sp_releaseapplock
                @Resource = N'TESTE.MAPA_PRODUCAO_LOJA.CARGA',
                @LockOwner = 'Session';

        THROW;
    END CATCH;
END;
GO

EXEC dbo.SP_ATUALIZAR_MAPA_PRODUCAO_LOJA;
GO

SELECT TOP (1)
    CARGA_ID,
    INICIADO_EM_UTC,
    FINALIZADO_EM_UTC,
    STATUS,
    QUANTIDADE_LINHAS,
    PERIODO_INICIAL,
    PERIODO_FINAL,
    MENSAGEM_ERRO
FROM dbo.TB_MAPA_PRODUCAO_CARGA
ORDER BY CARGA_ID DESC;
GO
