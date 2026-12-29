-- Somente na simulação local, após 20_multiplicadores_consultores.sql.
-- A primeira execução cria a coluna e a amostra. As demais apenas conferem.
SET NOCOUNT ON;
SET XACT_ABORT ON;
IF DB_NAME() <> 'TESTE' OR HOST_NAME() <> CONVERT(nvarchar(128),SERVERPROPERTY('MachineName')) OR @@TRANCOUNT <> 0
    THROW 51100, N'Use o banco TESTE local em sessão sem transação.', 1;

BEGIN TRY
    BEGIN TRANSACTION;
    DECLARE @total bigint, @nova bit = 0;
    SELECT @total=COUNT_BIG(*) FROM DATALAKE.dbo.DL_BRADESCO_EXPRESSO WITH (TABLOCKX,HOLDLOCK);
    IF @total<>(SELECT COUNT_BIG(DISTINCT CHAVE_LOJA) FROM DATALAKE.dbo.DL_BRADESCO_EXPRESSO)
        THROW 51101, N'As chaves das lojas devem ser únicas e preenchidas.', 1;
    IF (SELECT COUNT(*) FROM dbo.TB_COORD_MULTIPLICADOR WITH (HOLDLOCK))<>22
        THROW 51102, N'Execute o script 20 antes deste.', 1;

    CREATE TABLE #Amostra (CHAVE_LOJA bigint PRIMARY KEY, COD_MULT int NOT NULL, metros float NOT NULL);

    -- São Paulo tem duas sedes. A loja concorre apenas para a mais próxima no município.
    ;WITH candidatas AS (
        SELECT s.CHAVE_LOJA, m.COD_MULT,
            geography::Point(m.LATITUDE,m.LONGITUDE,4326).STDistance(
                geography::Point(c.LATITUDE,c.LONGITUDE,4326)) AS metros
        FROM DATALAKE.dbo.DL_BRADESCO_EXPRESSO s
        JOIN dbo.TB_COORD_BE_IGOR c ON c.CHAVE_LOJA=s.CHAVE_LOJA
        JOIN dbo.TB_COORD_MULTIPLICADOR m ON m.UF=s.UF AND m.MUNICIPIO=s.MUNICIPIO
        WHERE s.DT_ENCERRAMENTO_BACEN IS NULL AND s.STATUS_TABLET='INSTALADO'
          AND c.LATITUDE BETWEEN -90 AND 90 AND c.LONGITUDE BETWEEN -180 AND 180
    ), sedes AS (
        SELECT *,ROW_NUMBER() OVER (PARTITION BY CHAVE_LOJA ORDER BY metros,COD_MULT) AS ordem_sede
        FROM candidatas
    ), lojas AS (
        SELECT *,ROW_NUMBER() OVER (PARTITION BY COD_MULT ORDER BY metros,CHAVE_LOJA) AS ordem_loja
        FROM sedes WHERE ordem_sede=1
    )
    INSERT INTO #Amostra SELECT CHAVE_LOJA,COD_MULT,metros FROM lojas WHERE ordem_loja<=2;

    IF (SELECT COUNT(*) FROM #Amostra)<>44
        THROW 51103, N'Faltam lojas elegíveis para obter duas por multiplicador.', 1;

    IF COL_LENGTH('DATALAKE.dbo.DL_BRADESCO_EXPRESSO','COD_MULT') IS NULL
    BEGIN
        IF OBJECT_ID('dbo.SIM_LOJAS_ANTES_COD_MULT') IS NOT NULL
            THROW 51104, N'Já existe um backup. Nenhum dado foi substituído.', 1;
        SELECT * INTO dbo.SIM_LOJAS_ANTES_COD_MULT FROM DATALAKE.dbo.DL_BRADESCO_EXPRESSO;
        ALTER TABLE DATALAKE.dbo.DL_BRADESCO_EXPRESSO ADD COD_MULT int NULL;

        -- Compilar depois do ALTER TABLE para que o SQL Server reconheça a coluna nova.
        EXEC sys.sp_executesql N'
            UPDATE s SET COD_MULT=a.COD_MULT
            FROM DATALAKE.dbo.DL_BRADESCO_EXPRESSO s
            JOIN #Amostra a ON a.CHAVE_LOJA=s.CHAVE_LOJA
            WHERE s.COD_MULT IS NULL;
            IF @@ROWCOUNT<>44 THROW 51105, N''Quantidade inesperada de alterações.'', 1;';

        -- Verificar todo o conteúdo anterior, inclusive as lojas fora da amostra.
        DECLARE @cols nvarchar(max), @sql nvarchar(max);
        SELECT @cols=STRING_AGG(CONVERT(nvarchar(max),QUOTENAME(name)),',') WITHIN GROUP (ORDER BY column_id)
        FROM sys.columns WHERE object_id=OBJECT_ID('dbo.SIM_LOJAS_ANTES_COD_MULT');
        SET @sql=N'IF EXISTS (SELECT '+@cols+N' FROM dbo.SIM_LOJAS_ANTES_COD_MULT
                              EXCEPT SELECT '+@cols+N' FROM DATALAKE.dbo.DL_BRADESCO_EXPRESSO)
                    THROW 51106,N''Dados anteriores alterados.'',1;';
        EXEC sys.sp_executesql @sql;
        SET @nova=1;
    END;

    IF NOT EXISTS (
        SELECT 1 FROM DATALAKE.sys.columns
        WHERE object_id=OBJECT_ID('DATALAKE.dbo.DL_BRADESCO_EXPRESSO')
          AND name='COD_MULT' AND user_type_id=TYPE_ID('int') AND is_nullable=1
    ) THROW 51107, N'COD_MULT deve ser INT NULL.', 1;

    EXEC sys.sp_executesql N'
        IF (SELECT COUNT_BIG(*) FROM DATALAKE.dbo.DL_BRADESCO_EXPRESSO)<>@total
           OR (SELECT COUNT_BIG(*) FROM DATALAKE.dbo.DL_BRADESCO_EXPRESSO WHERE COD_MULT IS NOT NULL)<>44
           OR EXISTS (SELECT CHAVE_LOJA,COD_MULT FROM #Amostra
                      EXCEPT SELECT CHAVE_LOJA,COD_MULT FROM DATALAKE.dbo.DL_BRADESCO_EXPRESSO)
            THROW 51108,N''Os vínculos gravados divergem da amostra esperada.'',1;',
        N'@total bigint',@total;

    COMMIT TRANSACTION;
    SELECT @total AS lojas, COUNT(*) AS vinculadas, COUNT(DISTINCT COD_MULT) AS multiplicadores,
           @total-COUNT(*) AS sem_vinculo, @nova AS coluna_criada, CONVERT(decimal(8,2),MAX(metros)/1000) AS maior_distancia_km
    FROM #Amostra;
    SELECT a.COD_MULT, m.NOME_MULT, m.MUNICIPIO, m.UF, a.CHAVE_LOJA, CONVERT(decimal(8,2),a.metros/1000) AS distancia_km
    FROM #Amostra a JOIN dbo.TB_COORD_MULTIPLICADOR m ON m.COD_MULT=a.COD_MULT
    ORDER BY a.COD_MULT, a.CHAVE_LOJA;
    DROP TABLE #Amostra;
END TRY
BEGIN CATCH
    IF XACT_STATE() <> 0 ROLLBACK TRANSACTION;
    THROW;
END CATCH;
