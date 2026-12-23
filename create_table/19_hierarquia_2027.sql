-- Simulação local. Não substituir uma carga já existente, inclusive a oficial.
USE TESTE;
SET NOCOUNT ON;
SET XACT_ABORT ON;

IF OBJECT_ID(N'dbo.TB_Hierarquia_2027') IS NOT NULL
  RETURN;

BEGIN TRY
  BEGIN TRANSACTION;
  CREATE TABLE dbo.TB_Hierarquia_2027 (
    Cod_ag bigint NOT NULL PRIMARY KEY,
    Nome_ag nvarchar(200) NOT NULL,
    CHAVE_GERENCIA_COMERCIAL int NOT NULL,
    DESC_GERENCIA_COMERCIAL nvarchar(150) NOT NULL,
    CHAVE_GERENCIA_LIDER int NOT NULL,
    DESC_GERENCIA_LIDER nvarchar(150) NOT NULL,
    NOME_GERENTE_LIDER nvarchar(200) NULL,
    CHAVE_GERENCIA_SENIOR int NOT NULL,
    DESC_GERENCIA_SENIOR nvarchar(150) NOT NULL,
    NOME_GERENTE_SENIOR nvarchar(200) NULL
  );

  -- Preserva as carteiras comerciais e redistribui as 132 gerências
  -- em 12 grupos de até 11, com três líderes por gerência sênior.
  WITH Agencias AS (
    SELECT TRY_CONVERT(bigint, h.COD_AG) AS codigo, LTRIM(RTRIM(a.NOME_AG)) AS nome,
      h.CHAVE_SUPERVISAO AS comercial,
      DENSE_RANK() OVER (ORDER BY h.CHAVE_SUPERVISAO) AS posicao
    FROM MESU.dbo.CONS_DISTRIBUICAO_ENTIDADES h
    JOIN dbo.TB_COORD_AG_IGOR a ON TRY_CONVERT(bigint, a.COD_AG) = TRY_CONVERT(bigint, h.COD_AG)
    WHERE TRY_CONVERT(bigint, h.COD_AG) > 0 AND h.CHAVE_SUPERVISAO > 0
  ), Grupos AS (
    SELECT *, (posicao - 1) / 11 + 1 AS lider, (posicao - 1) / 33 + 1 AS senior FROM Agencias
  )
  INSERT dbo.TB_Hierarquia_2027 (
    Cod_ag, Nome_ag, CHAVE_GERENCIA_COMERCIAL, DESC_GERENCIA_COMERCIAL,
    CHAVE_GERENCIA_LIDER, DESC_GERENCIA_LIDER, NOME_GERENTE_LIDER,
    CHAVE_GERENCIA_SENIOR, DESC_GERENCIA_SENIOR, NOME_GERENTE_SENIOR
  )
  SELECT codigo, nome, comercial, CONCAT(N'Comercial ', FORMAT(posicao, '000')),
    270000 + lider, CONCAT(N'Líder ', FORMAT(lider, '00')),
    CHOOSE(lider, N'Ana Moraes', N'Bruno Prado', N'Carla Reis', N'Daniel Luz',
      N'Elisa Lopes', N'Felipe Maia', N'Giovana Melo', N'Heitor Silva',
      N'Isabela Costa', N'João Alves', N'Letícia Rosa', N'Marcos Lima'),
    271000 + senior, CONCAT(N'Sênior ', FORMAT(senior, '00')),
    CHOOSE(senior, N'Helena Andrade', N'Leonardo Castro', N'Beatriz Duarte', N'Rafael Nunes')
  FROM Grupos;

  IF @@ROWCOUNT = 0 THROW 51190, 'Nenhuma agencia encontrada no mapa.', 1;
  COMMIT TRANSACTION;
END TRY
BEGIN CATCH
  IF XACT_STATE() <> 0 ROLLBACK TRANSACTION;
  THROW;
END CATCH;
