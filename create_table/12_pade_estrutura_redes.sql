/*
  PADE.dbo.ESTRUTURA_REDES
  Grao: DT_DATA + TIPO + COD. Duas fotografias identicas: 05 e 06/12/2026.
  AG: codigo/nome de TESTE.dbo.TB_COORD_AG_IGOR, hierarquia de
      MESU.dbo.CONS_DISTRIBUICAO_ENTIDADES (mesma fonte do projeto).
  PA: um posto FICTICIO por agencia, codigo 1000000000 + COD_AG.
  DEFINICAO descreve o tipo; os PAs sao explicitamente identificados como ficticios.
  Quinze agencias distribuidas pelo cadastro recebem encerramentos em novembro;
  seus PAs herdam o encerramento. Todos os demais encerramentos ficam NULL.
  DT_DATA e a data da fotografia, nao a data de criacao/alteracao da linha.
  Reexecucao insere somente registros ausentes e valida os ja existentes.
  Nao altera as bases de origem nem substitui dados divergentes no destino.
  Toda a criacao/carga e validacao ocorre em uma unica transacao.
*/
USE PADE;
SET NOCOUNT ON;
SET XACT_ABORT ON;

BEGIN TRY
  BEGIN TRANSACTION;

  -- Serializa somente instalacoes deste seed, sem bloquear outras rotinas.
  DECLARE @LockResult int;
  EXEC @LockResult = sys.sp_getapplock
    @Resource = N'PADE.ESTRUTURA_REDES.install',
    @LockMode = 'Exclusive', @LockOwner = 'Transaction', @LockTimeout = 10000;
  IF @LockResult < 0
    THROW 51120, 'Nao foi possivel reservar a instalacao de ESTRUTURA_REDES.', 1;

  -- Materializa as fontes para construir ambas as fotografias do mesmo conjunto.
  SELECT TRY_CONVERT(bigint, COD_AG) AS COD_AG,
    CONVERT(nvarchar(max), NOME_AG) AS NOME_AG
  INTO #AgencySource FROM TESTE.dbo.TB_COORD_AG_IGOR;

  SELECT TRY_CONVERT(bigint, COD_AG) AS COD_AG,
    CHAVE_GERENCIA_AREA, CHAVE_COORDENACAO, CHAVE_SUPERVISAO
  INTO #HierarchySource FROM MESU.dbo.CONS_DISTRIBUICAO_ENTIDADES;

  IF EXISTS (SELECT 1 FROM #AgencySource
    WHERE COD_AG IS NULL OR COD_AG <= 0 OR COD_AG >= 1000000000
      OR NULLIF(LTRIM(RTRIM(NOME_AG)), N'') IS NULL OR DATALENGTH(NOME_AG) > 340)
    THROW 51121, 'Agencia com codigo/nome invalido ou nome longo demais para o PA.', 1;

  IF EXISTS (SELECT COD_AG FROM #AgencySource GROUP BY COD_AG HAVING COUNT(*) > 1)
    THROW 51122, 'Existe mais de uma agencia com o mesmo codigo na origem.', 1;

  DECLARE @AgencyCount int = (SELECT COUNT(*) FROM #AgencySource);
  IF @AgencyCount < 15
    THROW 51123, 'Sao necessarias pelo menos 15 agencias para este seed.', 1;

  IF EXISTS (SELECT 1 FROM #AgencySource a WHERE NOT EXISTS (
    SELECT 1 FROM #HierarchySource h WHERE h.COD_AG = a.COD_AG))
    THROW 51124, 'Existe agencia sem hierarquia; nenhuma hierarquia sera inventada.', 1;

  IF EXISTS (SELECT h.COD_AG FROM #HierarchySource h
    JOIN #AgencySource a ON a.COD_AG = h.COD_AG
    GROUP BY h.COD_AG
    HAVING COUNT(DISTINCT h.CHAVE_GERENCIA_AREA) <> 1
      OR COUNT(DISTINCT h.CHAVE_COORDENACAO) <> 1
      OR COUNT(DISTINCT h.CHAVE_SUPERVISAO) <> 1
      OR MIN(h.CHAVE_GERENCIA_AREA) <= 0 OR MIN(h.CHAVE_COORDENACAO) <= 0
      OR MIN(h.CHAVE_SUPERVISAO) <= 0
      OR COUNT(h.CHAVE_GERENCIA_AREA) <> COUNT(*)
      OR COUNT(h.CHAVE_COORDENACAO) <> COUNT(*)
      OR COUNT(h.CHAVE_SUPERVISAO) <> COUNT(*))
    THROW 51125, 'A hierarquia da agencia e ambigua ou incompleta.', 1;

  IF EXISTS (SELECT 1 FROM #HierarchySource h JOIN #AgencySource a ON a.COD_AG = h.COD_AG
    WHERE NOT EXISTS (SELECT 1 FROM TESTE.dbo.TB_COORD_GA g WHERE g.CHAVE_GERENCIA_AREA = h.CHAVE_GERENCIA_AREA)
       OR NOT EXISTS (SELECT 1 FROM TESTE.dbo.TB_COORD_COORDENADOR c WHERE c.CHAVE_COORDENACAO = h.CHAVE_COORDENACAO)
       OR NOT EXISTS (SELECT 1 FROM TESTE.dbo.TB_COORD_SUP s WHERE s.CHAVE_SUPERVISAO = h.CHAVE_SUPERVISAO))
    THROW 51126, 'A hierarquia referencia um gestor nao cadastrado no projeto.', 1;

  SELECT a.COD_AG, CONVERT(nvarchar(200), a.NOME_AG) AS NOME_AG,
    h.CHAVE_GERENCIA_AREA, h.CHAVE_COORDENACAO, h.CHAVE_SUPERVISAO,
    ROW_NUMBER() OVER (ORDER BY a.COD_AG) AS RN
  INTO #Agencies FROM #AgencySource a
  JOIN (SELECT COD_AG, MIN(CHAVE_GERENCIA_AREA) AS CHAVE_GERENCIA_AREA,
    MIN(CHAVE_COORDENACAO) AS CHAVE_COORDENACAO, MIN(CHAVE_SUPERVISAO) AS CHAVE_SUPERVISAO
    FROM #HierarchySource GROUP BY COD_AG) h ON h.COD_AG = a.COD_AG;

  -- Seleciona exatamente 15 agencias, espalhadas entre o primeiro e o ultimo codigo.
  SELECT a.COD_AG, DATEADD(day, n.N, CONVERT(datetime2(0), '20261101', 112)) AS DT_ENCERRAMENTO
  INTO #ClosedAgencies FROM #Agencies a
  JOIN (VALUES (0),(1),(2),(3),(4),(5),(6),(7),(8),(9),(10),(11),(12),(13),(14)) n(N)
    ON a.RN = 1 + (CONVERT(bigint, n.N) * (@AgencyCount - 1)) / 14;

  CREATE TABLE #Expected (
    COD bigint NOT NULL, NOME nvarchar(200) NOT NULL, DEFINICAO nvarchar(100) NOT NULL,
    COD_AG bigint NOT NULL, NOME_AG nvarchar(200) NOT NULL,
    CHAVE_GERENCIA_AREA int NOT NULL, CHAVE_COORDENACAO int NOT NULL, CHAVE_SUPERVISAO int NOT NULL,
    DT_DATA datetime2(0) NOT NULL, DT_ENCERRAMENTO datetime2(0) NULL, TIPO varchar(2) NOT NULL,
    PRIMARY KEY (DT_DATA, TIPO, COD)
  );

  INSERT #Expected (COD, NOME, DEFINICAO, COD_AG, NOME_AG, CHAVE_GERENCIA_AREA,
    CHAVE_COORDENACAO, CHAVE_SUPERVISAO, DT_DATA, DT_ENCERRAMENTO, TIPO)
  SELECT a.COD_AG, a.NOME_AG, N'Agência', a.COD_AG, a.NOME_AG,
    a.CHAVE_GERENCIA_AREA, a.CHAVE_COORDENACAO, a.CHAVE_SUPERVISAO,
    CONVERT(datetime2(0), d.DT_DATA, 112), c.DT_ENCERRAMENTO, 'AG'
  FROM #Agencies a LEFT JOIN #ClosedAgencies c ON c.COD_AG = a.COD_AG
  CROSS JOIN (VALUES ('20261205'), ('20261206')) d(DT_DATA)
  UNION ALL
  SELECT 1000000000 + a.COD_AG,
    CONCAT(N'PA ', CASE a.COD_AG % 5 WHEN 0 THEN N'Centro' WHEN 1 THEN N'Comércio'
      WHEN 2 THEN N'Bairro' WHEN 3 THEN N'Serviços' ELSE N'Comunidade' END, N' - ', a.NOME_AG),
    N'Posto de atendimento fictício', a.COD_AG, a.NOME_AG,
    a.CHAVE_GERENCIA_AREA, a.CHAVE_COORDENACAO, a.CHAVE_SUPERVISAO,
    CONVERT(datetime2(0), d.DT_DATA, 112), c.DT_ENCERRAMENTO, 'PA'
  FROM #Agencies a LEFT JOIN #ClosedAgencies c ON c.COD_AG = a.COD_AG
  CROSS JOIN (VALUES ('20261205'), ('20261206')) d(DT_DATA);

  IF OBJECT_ID(N'dbo.ESTRUTURA_REDES') IS NOT NULL AND OBJECT_ID(N'dbo.ESTRUTURA_REDES', N'U') IS NULL
    THROW 51127, 'Ja existe um objeto de outro tipo chamado ESTRUTURA_REDES.', 1;

  IF OBJECT_ID(N'dbo.ESTRUTURA_REDES', N'U') IS NULL
  BEGIN
    CREATE TABLE dbo.ESTRUTURA_REDES (
      COD bigint NOT NULL,
      NOME nvarchar(200) NOT NULL,
      DEFINICAO nvarchar(100) NOT NULL,
      COD_AG bigint NOT NULL,
      NOME_AG nvarchar(200) NOT NULL,
      CHAVE_GERENCIA_AREA int NOT NULL,
      CHAVE_COORDENACAO int NOT NULL,
      CHAVE_SUPERVISAO int NOT NULL,
      DT_DATA datetime2(0) NOT NULL,
      DT_ENCERRAMENTO datetime2(0) NULL,
      TIPO varchar(2) NOT NULL,
      CONSTRAINT PK_ESTRUTURA_REDES PRIMARY KEY CLUSTERED (DT_DATA, TIPO, COD),
      CONSTRAINT CK_ESTRUTURA_REDES_TIPO CHECK (TIPO IN ('AG', 'PA')),
      CONSTRAINT CK_ESTRUTURA_REDES_CODIGOS CHECK (COD > 0 AND COD_AG > 0),
      CONSTRAINT CK_ESTRUTURA_REDES_HIERARQUIA CHECK
        (CHAVE_GERENCIA_AREA > 0 AND CHAVE_COORDENACAO > 0 AND CHAVE_SUPERVISAO > 0),
      CONSTRAINT CK_ESTRUTURA_REDES_AG CHECK (TIPO <> 'AG' OR (COD = COD_AG AND NOME = NOME_AG)),
      CONSTRAINT CK_ESTRUTURA_REDES_ENCERRAMENTO CHECK
        (DT_ENCERRAMENTO IS NULL OR DT_ENCERRAMENTO <= DT_DATA)
    );
    CREATE INDEX IX_ESTRUTURA_REDES_AGENCIA ON dbo.ESTRUTURA_REDES (DT_DATA, COD_AG, TIPO)
      INCLUDE (CHAVE_GERENCIA_AREA, CHAVE_COORDENACAO, CHAVE_SUPERVISAO, DT_ENCERRAMENTO);
  END;

  INSERT dbo.ESTRUTURA_REDES (COD, NOME, DEFINICAO, COD_AG, NOME_AG, CHAVE_GERENCIA_AREA,
    CHAVE_COORDENACAO, CHAVE_SUPERVISAO, DT_DATA, DT_ENCERRAMENTO, TIPO)
  SELECT e.COD, e.NOME, e.DEFINICAO, e.COD_AG, e.NOME_AG, e.CHAVE_GERENCIA_AREA,
    e.CHAVE_COORDENACAO, e.CHAVE_SUPERVISAO, e.DT_DATA, e.DT_ENCERRAMENTO, e.TIPO
  FROM #Expected e WHERE NOT EXISTS (SELECT 1 FROM dbo.ESTRUTURA_REDES r WITH (UPDLOCK, HOLDLOCK)
    WHERE r.DT_DATA = e.DT_DATA AND r.TIPO = e.TIPO AND r.COD = e.COD);
  DECLARE @InsertedRows int = @@ROWCOUNT;

  -- EXCEPT tambem compara corretamente os NULLs de DT_ENCERRAMENTO.
  IF EXISTS (
    SELECT COD, NOME, DEFINICAO, COD_AG, NOME_AG, CHAVE_GERENCIA_AREA,
      CHAVE_COORDENACAO, CHAVE_SUPERVISAO, DT_DATA, DT_ENCERRAMENTO, TIPO FROM #Expected
    EXCEPT
    SELECT COD, NOME, DEFINICAO, COD_AG, NOME_AG, CHAVE_GERENCIA_AREA,
      CHAVE_COORDENACAO, CHAVE_SUPERVISAO, DT_DATA, DT_ENCERRAMENTO, TIPO FROM dbo.ESTRUTURA_REDES
  ) OR EXISTS (
    SELECT COD, NOME, DEFINICAO, COD_AG, NOME_AG, CHAVE_GERENCIA_AREA,
      CHAVE_COORDENACAO, CHAVE_SUPERVISAO, DT_DATA, DT_ENCERRAMENTO, TIPO FROM dbo.ESTRUTURA_REDES
    WHERE DT_DATA IN (CONVERT(datetime2(0), '20261205', 112), CONVERT(datetime2(0), '20261206', 112))
    EXCEPT
    SELECT COD, NOME, DEFINICAO, COD_AG, NOME_AG, CHAVE_GERENCIA_AREA,
      CHAVE_COORDENACAO, CHAVE_SUPERVISAO, DT_DATA, DT_ENCERRAMENTO, TIPO FROM #Expected
  )
    THROW 51128, 'O destino diverge das fotografias planejadas. A transacao sera revertida.', 1;

  IF (SELECT COUNT(*) FROM dbo.ESTRUTURA_REDES
      WHERE DT_DATA IN (CONVERT(datetime2(0), '20261205', 112), CONVERT(datetime2(0), '20261206', 112))) <> @AgencyCount * 4
    THROW 51129, 'Quantidade inesperada de registros nas fotografias.', 1;

  IF (SELECT COUNT(*) FROM #ClosedAgencies) <> 15
    THROW 51130, 'Quantidade inesperada de agencias encerradas.', 1;

  COMMIT TRANSACTION;

  SELECT @InsertedRows AS inserted_rows, @AgencyCount AS agencies_per_snapshot,
    @AgencyCount AS fictional_pas_per_snapshot;
  SELECT DT_DATA, TIPO, COUNT_BIG(*) AS total_rows,
    SUM(CASE WHEN DT_ENCERRAMENTO IS NOT NULL THEN 1 ELSE 0 END) AS closed_rows
  FROM dbo.ESTRUTURA_REDES
  WHERE DT_DATA IN (CONVERT(datetime2(0), '20261205', 112), CONVERT(datetime2(0), '20261206', 112))
  GROUP BY DT_DATA, TIPO ORDER BY DT_DATA, TIPO;
END TRY
BEGIN CATCH
  IF XACT_STATE() <> 0 ROLLBACK TRANSACTION;
  THROW;
END CATCH;
