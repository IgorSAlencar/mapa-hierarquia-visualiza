-- Teste local, após 23_funcionarios_local.sql. Só gera exemplos na primeira instalação.
SET NOCOUNT ON;
SET XACT_ABORT ON;
BEGIN TRANSACTION;

SELECT COD_FUNC INTO #novos_contatos
FROM MESU.dbo.FUNCIONARIOS
WHERE NOT EXISTS (
    SELECT 1 FROM MESU.sys.columns
    WHERE object_id = OBJECT_ID(N'MESU.dbo.FUNCIONARIOS')
      AND name IN ('DDD_CEL', 'CELULAR', 'ENDERECO', 'CEP', 'BAIRRO', 'CIDADE', 'UF')
);

IF COL_LENGTH('MESU.dbo.FUNCIONARIOS', 'DDD_CEL') IS NULL
    ALTER TABLE MESU.dbo.FUNCIONARIOS ADD DDD_CEL VARCHAR(4) NULL;
IF COL_LENGTH('MESU.dbo.FUNCIONARIOS', 'CELULAR') IS NULL
    ALTER TABLE MESU.dbo.FUNCIONARIOS ADD CELULAR VARCHAR(10) NULL;
IF COL_LENGTH('MESU.dbo.FUNCIONARIOS', 'ENDERECO') IS NULL
    ALTER TABLE MESU.dbo.FUNCIONARIOS ADD ENDERECO NVARCHAR(255) NULL;
IF COL_LENGTH('MESU.dbo.FUNCIONARIOS', 'CEP') IS NULL
    ALTER TABLE MESU.dbo.FUNCIONARIOS ADD CEP VARCHAR(9) NULL;
IF COL_LENGTH('MESU.dbo.FUNCIONARIOS', 'BAIRRO') IS NULL
    ALTER TABLE MESU.dbo.FUNCIONARIOS ADD BAIRRO NVARCHAR(100) NULL;
IF COL_LENGTH('MESU.dbo.FUNCIONARIOS', 'CIDADE') IS NULL
    ALTER TABLE MESU.dbo.FUNCIONARIOS ADD CIDADE NVARCHAR(100) NULL;
IF COL_LENGTH('MESU.dbo.FUNCIONARIOS', 'UF') IS NULL
    ALTER TABLE MESU.dbo.FUNCIONARIOS ADD UF VARCHAR(2) NULL;
GO

-- Números iniciados por 0000 e logradouros fictícios. A supervisão 091 é o primeiro exemplo.
;WITH exemplos AS (
    SELECT n.COD_FUNC, ROW_NUMBER() OVER (
        ORDER BY CASE WHEN s.CHAVE_SUPERVISAO = 300091 THEN 0 ELSE 1 END, n.COD_FUNC
    ) AS seq
    FROM #novos_contatos n
    LEFT JOIN TESTE.dbo.TB_COORD_SUP s ON s.COD_FUNC = n.COD_FUNC
)
UPDATE f SET
    DDD_CEL = CASE WHEN seq % 10 = 0 THEN NULL WHEN seq % 10 = 2 THEN '0'
                   WHEN seq % 2 = 0 THEN localidade.ddd ELSE CONCAT('(', localidade.ddd, ')') END,
    CELULAR = CASE WHEN seq % 10 = 0 THEN NULL WHEN seq % 10 = 2 THEN '0'
                   ELSE CONCAT(IIF(seq % 3 = 0, '0000', '0000-'), RIGHT(CONCAT('0000', seq), 4)) END,
    ENDERECO = CASE WHEN seq % 10 NOT IN (0, 3) THEN CONCAT(N'Rua Exemplo, ', 100 + seq) END,
    CEP = CASE WHEN seq % 10 NOT IN (0, 3, 4) THEN CONCAT(localidade.prefixo, RIGHT(CONCAT('000', seq), 3)) END,
    BAIRRO = CASE WHEN seq % 10 NOT IN (0, 3, 5) THEN N'Jardim Modelo' END,
    CIDADE = CASE WHEN seq % 10 <> 0 THEN localidade.cidade END,
    UF = CASE WHEN seq % 10 NOT IN (0, 6) THEN localidade.uf END
FROM MESU.dbo.FUNCIONARIOS f
JOIN exemplos e ON e.COD_FUNC = f.COD_FUNC
JOIN (VALUES
    (0, '92', N'Manaus',    'AM', '69000'),
    (1, '11', N'São Paulo', 'SP', '01000'),
    (2, '81', N'Recife',    'PE', '50000'),
    (3, '41', N'Curitiba',  'PR', '80000'),
    (4, '62', N'Goiânia',   'GO', '74000')
) localidade(id, ddd, cidade, uf, prefixo) ON localidade.id = (seq - 1) % 5;

SELECT @@ROWCOUNT AS exemplos_criados;
DROP TABLE #novos_contatos;
COMMIT TRANSACTION;
