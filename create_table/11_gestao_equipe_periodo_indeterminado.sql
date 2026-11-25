/* Gestão de equipe: permite férias sem previsão de fim/retorno.
   Aplicar após 10_gestao_equipe.sql. Idempotente; não altera registros.
   FIM/RETORNO nulos representam um período indeterminado, sem coluna nova. */
USE [TESTE];
GO
SET XACT_ABORT ON;
GO
BEGIN TRY
  BEGIN TRANSACTION;
  IF OBJECT_ID('dbo.TB_EQUIPE_SITUACAO', 'U') IS NULL
    THROW 51002, 'Instale 10_gestao_equipe.sql antes desta atualização.', 1;
  IF EXISTS (SELECT 1 FROM sys.check_constraints WHERE parent_object_id=OBJECT_ID('dbo.TB_EQUIPE_SITUACAO') AND name='CK_EQUIPE_FERIAS')
    ALTER TABLE dbo.TB_EQUIPE_SITUACAO DROP CONSTRAINT CK_EQUIPE_FERIAS;
  ALTER TABLE dbo.TB_EQUIPE_SITUACAO WITH CHECK ADD CONSTRAINT CK_EQUIPE_FERIAS CHECK (
    SITUACAO <> 'ferias'
    OR (FIM IS NULL AND RETORNO IS NULL)
    OR (FIM IS NOT NULL AND RETORNO IS NOT NULL)
  );
  COMMIT;
END TRY
BEGIN CATCH
  IF @@TRANCOUNT > 0 ROLLBACK;
  THROW;
END CATCH;
GO
