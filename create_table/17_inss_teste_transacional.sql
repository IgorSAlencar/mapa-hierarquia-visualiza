/* Testes de integração com ROLLBACK obrigatório. Só executar após primeira publicação.
   Usa cópias de pontos reais em transações; nenhuma fixture permanece no banco.
   Reserva o mesmo bloqueio do coletor: não compete com uma coleta em andamento. */
USE TESTE;
GO
SET NOCOUNT ON; SET XACT_ABORT ON;
DECLARE @original bigint=(SELECT ID FROM dbo.TB_INSS_CARGA WHERE PUBLICADA=1),@originalCount int=(SELECT COUNT(*) FROM dbo.VW_INSS_AGENCIAS_MAPA);
IF @original IS NULL THROW 51700,'Primeira publicação necessária antes do teste transacional.',1;
EXEC dbo.SP_INSS_LOCK;
BEGIN TRY
 DECLARE @fixture TABLE(CODIGO char(8),NOME nvarchar(300),UF char(2),MUNICIPIO_PREVID varchar(7),MUNICIPIO nvarchar(200),ENDERECO nvarchar(600),LATITUDE float,LONGITUDE float,HORARIO nvarchar(500),URL_FONTE nvarchar(1000));
 INSERT @fixture SELECT CODIGO,NOME,UF,MUNICIPIO_PREVID,MUNICIPIO,ENDERECO,LATITUDE,LONGITUDE,HORARIO,URL_FONTE
 FROM (SELECT *,ROW_NUMBER() OVER(PARTITION BY UF ORDER BY CODIGO) AS rn FROM dbo.VW_INSS_AGENCIAS_MAPA) a WHERE rn=1;
 IF (SELECT COUNT(*) FROM @fixture)<>27 THROW 51701,'Teste exige pontos publicados nas 27 UFs.',1;
 DECLARE @units nvarchar(max)=(SELECT CODIGO AS code,NOME AS name,UF AS uf,MUNICIPIO_PREVID AS municipalityCode,ENDERECO AS address FROM @fixture FOR JSON PATH);
 DECLARE @hash varchar(64)=CONVERT(varchar(64),HASHBYTES('SHA2_256',CONVERT(varchar(36),NEWID())),2);
 DECLARE @period char(7)=(SELECT COMPETENCIA FROM dbo.TB_INSS_CARGA WHERE ID=@original);
 DECLARE @initial nvarchar(max)=(SELECT @hash AS hash,@period AS period,'TESTE_TRANSACIONAL_ROLLBACK' AS machine,JSON_QUERY(N'{}') AS source,JSON_QUERY(@units) AS units FOR JSON PATH,WITHOUT_ARRAY_WRAPPER),@testId bigint;

 -- Uma carga incompleta não pode substituir a publicada.
 BEGIN TRAN;
 EXEC dbo.SP_INSS_COLETOR @acao='INICIAR',@payload=@initial;
 SET @testId=(SELECT ID FROM dbo.TB_INSS_CARGA WHERE HASH_CATALOGO=@hash);
 BEGIN TRY
  EXEC dbo.SP_INSS_COLETOR @acao='PUBLICAR',@cargaId=@testId;
  THROW 51702,'Uma carga incompleta foi publicada.',1;
 END TRY
 BEGIN CATCH
  DECLARE @expected int=ERROR_NUMBER();
  IF XACT_STATE()<>0 ROLLBACK;
  IF @expected<>51408 THROW;
 END CATCH;
 IF (SELECT ID FROM dbo.TB_INSS_CARGA WHERE PUBLICADA=1)<>@original THROW 51703,'Publicação mudou após falha.',1;
 SELECT 'incomplete-load-preserves-publication' AS test,CAST(1 AS bit) AS passed;

 -- Retomada conserva os municípios já processados; publicação e rollback são atômicos.
 BEGIN TRAN;
 EXEC dbo.SP_INSS_COLETOR @acao='INICIAR',@payload=@initial;
 SET @testId=(SELECT ID FROM dbo.TB_INSS_CARGA WHERE HASH_CATALOGO=@hash);
 DECLARE @uf char(2),@municipio varchar(7),@register nvarchar(max),@processed int=0;
 DECLARE inss_fixture CURSOR LOCAL FAST_FORWARD FOR SELECT UF,MUNICIPIO_PREVID FROM @fixture ORDER BY UF;
 OPEN inss_fixture; FETCH NEXT FROM inss_fixture INTO @uf,@municipio;
 WHILE @@FETCH_STATUS=0
 BEGIN
  SET @register=(SELECT @uf AS uf,@municipio AS municipalityCode,f.MUNICIPIO AS municipality,f.URL_FONTE AS url,@hash AS hash,
   JSON_QUERY(N'[]') AS rejected,0 AS outsideMunicipality,
   JSON_QUERY((SELECT CODIGO AS code,NOME AS name,ENDERECO AS address,LATITUDE AS latitude,LONGITUDE AS longitude,HORARIO AS openingHours FROM @fixture WHERE UF=@uf FOR JSON PATH)) AS agencies
   FROM @fixture f WHERE f.UF=@uf FOR JSON PATH,WITHOUT_ARRAY_WRAPPER);
  EXEC dbo.SP_INSS_COLETOR @acao='REGISTRAR',@cargaId=@testId,@payload=@register;
  SET @processed+=1;
  IF @processed=1
  BEGIN
   EXEC dbo.SP_INSS_COLETOR @acao='FALHAR',@cargaId=@testId,@payload=N'{"error":"interrupção simulada, com rollback"}';
   EXEC dbo.SP_INSS_COLETOR @acao='INICIAR',@payload=@initial;
   IF (SELECT COUNT(*) FROM dbo.TB_INSS_CARGA WHERE HASH_CATALOGO=@hash)<>1 THROW 51704,'Retomada duplicou a carga.',1;
   IF (SELECT COUNT(*) FROM dbo.TB_INSS_CONSULTA_MUNICIPIO WHERE CARGA_ID=@testId AND STATUS='OK')<>1 THROW 51705,'Retomada perdeu progresso.',1;
   IF NOT EXISTS(SELECT 1 FROM dbo.TB_INSS_CARGA WHERE ID=@testId AND EVENTOS_JSON LIKE '%interrupção simulada%') THROW 51706,'Histórico da falha foi perdido.',1;
  END;
  FETCH NEXT FROM inss_fixture INTO @uf,@municipio;
 END;
 CLOSE inss_fixture; DEALLOCATE inss_fixture;
 SELECT 'resume-preserves-progress-and-error-history' AS test,CAST(1 AS bit) AS passed;
 EXEC dbo.SP_INSS_COLETOR @acao='PUBLICAR',@cargaId=@testId;
 IF (SELECT ID FROM dbo.TB_INSS_CARGA WHERE PUBLICADA=1)<>@testId THROW 51707,'Nova versão não publicada.',1;
 IF (SELECT COUNT(*) FROM dbo.VW_INSS_AGENCIAS_MAPA)<>@originalCount THROW 51708,'Pontos anteriores não foram preservados.',1;
 IF NOT EXISTS(SELECT 1 FROM dbo.VW_INSS_AGENCIAS_MAPA WHERE CONSULTA_ATUAL_OK=0) THROW 51709,'Ausências não foram marcadas como desatualizadas.',1;
 SELECT 'atomic-publication-preserves-missing-points' AS test,CAST(1 AS bit) AS passed;
 EXEC dbo.SP_INSS_ROLLBACK @cargaId=@original;
 IF (SELECT ID FROM dbo.TB_INSS_CARGA WHERE PUBLICADA=1)<>@original THROW 51710,'Rollback não restaurou a versão.',1;
 ROLLBACK;
 IF EXISTS(SELECT 1 FROM dbo.TB_INSS_CARGA WHERE HASH_CATALOGO=@hash) THROW 51711,'Fixture permaneceu após rollback.',1;
 IF (SELECT COUNT(*) FROM dbo.VW_INSS_AGENCIAS_MAPA)<>@originalCount THROW 51712,'Teste alterou pontos publicados.',1;
 SELECT 'rollback-and-fixture-cleanup' AS test,CAST(1 AS bit) AS passed;
 EXEC dbo.SP_INSS_LOCK @liberar=1;
END TRY
BEGIN CATCH
 IF XACT_STATE()<>0 ROLLBACK;
 EXEC dbo.SP_INSS_LOCK @liberar=1;
 THROW;
END CATCH;
