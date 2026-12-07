/* Todas as operações do coletor permanecem neste SQL versionado.
   Nenhuma transação fica aberta durante consultas HTTP. */
USE TESTE;
GO
CREATE OR ALTER PROCEDURE dbo.SP_INSS_LOCK @liberar bit=0 AS
BEGIN
 SET NOCOUNT ON;
 DECLARE @result int;
 IF @liberar=1 EXEC @result=sys.sp_releaseapplock @Resource=N'TESTE.INSS.coleta',@LockOwner='Session';
 ELSE EXEC @result=sys.sp_getapplock @Resource=N'TESTE.INSS.coleta',@LockMode='Exclusive',@LockOwner='Session',@LockTimeout=0;
 IF @result<0 THROW 51400,'Já existe uma coleta INSS em execução.',1;
 SELECT @@SPID AS sessionId;
END;
GO
CREATE OR ALTER PROCEDURE dbo.SP_INSS_COLETOR
 @acao varchar(20), @cargaId bigint=NULL, @payload nvarchar(max)=N'{}'
AS
BEGIN
 SET NOCOUNT ON; SET XACT_ABORT ON;
 IF DB_NAME()<>N'TESTE' THROW 51401,'Banco inválido para o coletor INSS.',1;
 IF ISJSON(@payload)<>1 THROW 51402,'Payload INSS inválido.',1;
 IF APPLOCK_MODE('public','TESTE.INSS.coleta','Session')<>'Exclusive' THROW 51403,'Reserva da coleta ausente.',1;
 IF @acao='INICIAR'
 BEGIN
  SET @cargaId=NULL;
  IF APPLOCK_MODE('public','TESTE.INSS.coleta','Session')<>'Exclusive' THROW 51403,'Reserva da coleta ausente.',1;
  DECLARE @hash char(64)=JSON_VALUE(@payload,'$.hash');
  DECLARE @abandonoEvento nvarchar(max)=(SELECT N'CARGA_EXPIRADA_OU_CATALOGO_SUBSTITUIDO' AS evento,SYSUTCDATETIME() AS emUtc FOR JSON PATH,WITHOUT_ARRAY_WRAPPER);
  UPDATE dbo.TB_INSS_CARGA SET STATUS='ABANDONADA',FIM_EM_UTC=SYSUTCDATETIME(),
   EVENTOS_JSON=JSON_MODIFY(EVENTOS_JSON,'append $',JSON_QUERY(@abandonoEvento))
   WHERE PUBLICADA_ANTERIORMENTE=0 AND STATUS IN ('PREPARANDO','FALHA')
    AND (INICIO_EM_UTC<DATEADD(hour,-24,SYSUTCDATETIME()) OR HASH_CATALOGO<>@hash OR COMPETENCIA<>JSON_VALUE(@payload,'$.period'));
  SELECT TOP(1) @cargaId=ID FROM dbo.TB_INSS_CARGA
   WHERE HASH_CATALOGO=@hash AND COMPETENCIA=JSON_VALUE(@payload,'$.period') AND STATUS IN ('PREPARANDO','FALHA')
     AND INICIO_EM_UTC>=DATEADD(hour,-24,SYSUTCDATETIME()) AND PUBLICADA_ANTERIORMENTE=0 ORDER BY ID DESC;
  IF @cargaId IS NULL
  BEGIN
   BEGIN TRAN;
   INSERT dbo.TB_INSS_CARGA(MAQUINA,COMPETENCIA,HASH_CATALOGO,FONTE_JSON)
    VALUES(JSON_VALUE(@payload,'$.machine'),JSON_VALUE(@payload,'$.period'),@hash,JSON_QUERY(@payload,'$.source'));
   SET @cargaId=SCOPE_IDENTITY();
   INSERT dbo.TB_INSS_CATALOGO_UNIDADE(CARGA_ID,CODIGO,NOME,UF,MUNICIPIO_PREVID,ENDERECO)
    SELECT @cargaId,code,name,uf,municipalityCode,address FROM OPENJSON(@payload,'$.units') WITH (
     code char(8),name nvarchar(300),uf char(2),municipalityCode varchar(7),address nvarchar(600));
   IF @@ROWCOUNT=0 THROW 51404,'Catálogo vazio; carga recusada.',1;
   INSERT dbo.TB_INSS_CONSULTA_MUNICIPIO(CARGA_ID,UF,MUNICIPIO_PREVID)
    SELECT DISTINCT @cargaId,UF,MUNICIPIO_PREVID FROM dbo.TB_INSS_CATALOGO_UNIDADE WHERE CARGA_ID=@cargaId;
   COMMIT;
  END;
  DECLARE @inicioEvento nvarchar(max)=(SELECT N'INICIO_OU_RETOMADA' AS evento,SYSUTCDATETIME() AS emUtc,JSON_VALUE(@payload,'$.machine') AS maquina FOR JSON PATH,WITHOUT_ARRAY_WRAPPER);
  UPDATE dbo.TB_INSS_CARGA SET STATUS='PREPARANDO',ERRO=NULL,FIM_EM_UTC=NULL,MAQUINA=JSON_VALUE(@payload,'$.machine'),
   EVENTOS_JSON=JSON_MODIFY(EVENTOS_JSON,'append $',JSON_QUERY(@inicioEvento)) WHERE ID=@cargaId;
  SELECT @cargaId AS runId;
  SELECT UF AS uf,MUNICIPIO_PREVID AS municipalityCode FROM dbo.TB_INSS_CONSULTA_MUNICIPIO
   WHERE CARGA_ID=@cargaId AND STATUS='PENDENTE' ORDER BY UF,MUNICIPIO_PREVID;
  RETURN;
 END;
 IF @acao='REGISTRAR'
 BEGIN
  IF APPLOCK_MODE('public','TESTE.INSS.coleta','Session')<>'Exclusive' THROW 51403,'Reserva da coleta ausente.',1;
  IF NOT EXISTS(SELECT 1 FROM dbo.TB_INSS_CARGA WHERE ID=@cargaId AND STATUS='PREPARANDO' AND PUBLICADA_ANTERIORMENTE=0)
   THROW 51405,'Carga indisponível para gravação.',1;
  DECLARE @uf char(2)=JSON_VALUE(@payload,'$.uf'),@municipio varchar(7)=JSON_VALUE(@payload,'$.municipalityCode');
  IF NOT EXISTS(SELECT 1 FROM dbo.TB_INSS_CONSULTA_MUNICIPIO WHERE CARGA_ID=@cargaId AND UF=@uf AND MUNICIPIO_PREVID=@municipio AND STATUS='PENDENTE')
   THROW 51406,'Município não está pendente nesta carga.',1;
  BEGIN TRAN;
  INSERT dbo.TB_INSS_AGENCIA_VERSAO(CARGA_ID,CODIGO,NOME,UF,MUNICIPIO_PREVID,MUNICIPIO,ENDERECO,LATITUDE,LONGITUDE,HORARIO,ULTIMA_CONFIRMACAO_EM_UTC,CONSULTA_ATUAL_OK,URL_FONTE)
   SELECT @cargaId,code,name,@uf,@municipio,JSON_VALUE(@payload,'$.municipality'),address,latitude,longitude,openingHours,SYSUTCDATETIME(),1,JSON_VALUE(@payload,'$.url')
   FROM OPENJSON(@payload,'$.agencies') WITH(code char(8),name nvarchar(300),address nvarchar(600),latitude float,longitude float,openingHours nvarchar(500));
  UPDATE dbo.TB_INSS_CONSULTA_MUNICIPIO SET STATUS='OK',CONSULTA_EM_UTC=SYSUTCDATETIME(),
   MUNICIPIO=JSON_VALUE(@payload,'$.municipality'),URL_FONTE=JSON_VALUE(@payload,'$.url'),
   HASH_RESPOSTA=JSON_VALUE(@payload,'$.hash'),RESPOSTA_JSON=@payload
   WHERE CARGA_ID=@cargaId AND UF=@uf AND MUNICIPIO_PREVID=@municipio;
  COMMIT; RETURN;
 END;
 IF @acao='FALHAR'
 BEGIN
  DECLARE @falhaEvento nvarchar(max)=(SELECT N'FALHA' AS evento,SYSUTCDATETIME() AS emUtc,JSON_VALUE(@payload,'$.error') AS erro FOR JSON PATH,WITHOUT_ARRAY_WRAPPER);
  UPDATE dbo.TB_INSS_CARGA SET STATUS='FALHA',ERRO=LEFT(JSON_VALUE(@payload,'$.error'),2000),FIM_EM_UTC=SYSUTCDATETIME()
   ,EVENTOS_JSON=JSON_MODIFY(EVENTOS_JSON,'append $',JSON_QUERY(@falhaEvento))
   WHERE ID=@cargaId AND PUBLICADA_ANTERIORMENTE=0;
  RETURN;
 END;
 IF @acao='PUBLICAR'
 BEGIN
  IF APPLOCK_MODE('public','TESTE.INSS.coleta','Session')<>'Exclusive' THROW 51403,'Reserva da coleta ausente.',1;
  IF NOT EXISTS(SELECT 1 FROM dbo.TB_INSS_CARGA WHERE ID=@cargaId AND STATUS='PREPARANDO' AND PUBLICADA_ANTERIORMENTE=0)
   THROW 51407,'Carga não pode ser publicada.',1;
  IF EXISTS(SELECT 1 FROM dbo.TB_INSS_CONSULTA_MUNICIPIO WHERE CARGA_ID=@cargaId AND STATUS<>'OK')
   THROW 51408,'Carga nacional incompleta; versão anterior preservada.',1;
  IF NOT EXISTS(SELECT 1 FROM dbo.TB_INSS_AGENCIA_VERSAO WHERE CARGA_ID=@cargaId)
   THROW 51409,'Carga sem coordenadas válidas; publicação recusada.',1;
  IF (SELECT COUNT(DISTINCT UF) FROM dbo.TB_INSS_CONSULTA_MUNICIPIO WHERE CARGA_ID=@cargaId)<>27
   THROW 51410,'Catálogo sem as 27 UFs; publicação recusada.',1;
  BEGIN TRAN;
  -- Ausências e coordenadas rejeitadas conservam o último ponto, explicitamente desatualizado.
  INSERT dbo.TB_INSS_AGENCIA_VERSAO(CARGA_ID,CODIGO,NOME,UF,MUNICIPIO_PREVID,MUNICIPIO,COD_IBGE,ENDERECO,LATITUDE,LONGITUDE,HORARIO,ULTIMA_CONFIRMACAO_EM_UTC,CONSULTA_ATUAL_OK,URL_FONTE)
   SELECT @cargaId,a.CODIGO,a.NOME,a.UF,a.MUNICIPIO_PREVID,a.MUNICIPIO,a.COD_IBGE,a.ENDERECO,a.LATITUDE,a.LONGITUDE,a.HORARIO,a.ULTIMA_CONFIRMACAO_EM_UTC,0,a.URL_FONTE
   FROM dbo.VW_INSS_AGENCIAS_MAPA a WHERE NOT EXISTS(SELECT 1 FROM dbo.TB_INSS_AGENCIA_VERSAO b WHERE b.CARGA_ID=@cargaId AND b.CODIGO=a.CODIGO);
  -- A referência IBGE existente é lida apenas para correspondência única de nome + UF.
  UPDATE a SET COD_IBGE=ibge.code
  FROM dbo.TB_INSS_AGENCIA_VERSAO a
  CROSS APPLY(SELECT MIN(RIGHT('0000000'+CONVERT(varchar(20),p.COD_UN_REG),7)) AS code,COUNT(*) AS matches
   FROM ibge.dbo.IBGE_POP p WHERE LTRIM(RTRIM(p.UF))=a.UF
    AND LTRIM(RTRIM(p.MUNICIPIO)) COLLATE Latin1_General_100_CI_AI=a.MUNICIPIO COLLATE Latin1_General_100_CI_AI
    AND LEN(CONVERT(varchar(20),p.COD_UN_REG))=7) ibge
  WHERE a.CARGA_ID=@cargaId AND a.CONSULTA_ATUAL_OK=1 AND ibge.matches=1;
  UPDATE dbo.TB_INSS_CARGA SET PUBLICADA=0 WHERE PUBLICADA=1;
  DECLARE @publicacaoEvento nvarchar(max)=(SELECT N'PUBLICACAO' AS evento,SYSUTCDATETIME() AS emUtc FOR JSON PATH,WITHOUT_ARRAY_WRAPPER);
  UPDATE dbo.TB_INSS_CARGA SET STATUS='PUBLICADA',PUBLICADA=1,PUBLICADA_ANTERIORMENTE=1,
   FIM_EM_UTC=SYSUTCDATETIME(),PUBLICACAO_EM_UTC=SYSUTCDATETIME(),
   EVENTOS_JSON=JSON_MODIFY(EVENTOS_JSON,'append $',JSON_QUERY(@publicacaoEvento)) WHERE ID=@cargaId;
  COMMIT;
  RETURN;
 END;
 THROW 51411,'Operação INSS desconhecida.',1;
END;
GO
CREATE OR ALTER PROCEDURE dbo.SP_INSS_STATUS AS
BEGIN
 SET NOCOUNT ON;
 SELECT TOP(20) c.ID AS runId,c.STATUS AS status,c.PUBLICADA AS published,c.COMPETENCIA AS period,
 c.INICIO_EM_UTC AS startedAt,c.FIM_EM_UTC AS finishedAt,c.PUBLICACAO_EM_UTC AS publishedAt,c.ERRO AS error,c.EVENTOS_JSON AS events,
 (SELECT COUNT(*) FROM dbo.TB_INSS_CATALOGO_UNIDADE WHERE CARGA_ID=c.ID) AS catalogUnits,
 (SELECT COUNT(*) FROM dbo.TB_INSS_CONSULTA_MUNICIPIO WHERE CARGA_ID=c.ID) AS municipalities,
 (SELECT COUNT(*) FROM dbo.TB_INSS_CONSULTA_MUNICIPIO WHERE CARGA_ID=c.ID AND STATUS='OK') AS processedMunicipalities,
 (SELECT COUNT(*) FROM dbo.TB_INSS_AGENCIA_VERSAO WHERE CARGA_ID=c.ID) AS points,
 (SELECT COUNT(*) FROM dbo.TB_INSS_AGENCIA_VERSAO WHERE CARGA_ID=c.ID AND COD_IBGE IS NULL) AS unmatchedIbge
 FROM dbo.TB_INSS_CARGA c ORDER BY c.PUBLICADA DESC,c.ID DESC;
END;
GO
CREATE OR ALTER PROCEDURE dbo.SP_INSS_ROLLBACK @cargaId bigint AS
BEGIN
 SET NOCOUNT ON; SET XACT_ABORT ON;
 IF APPLOCK_MODE('public','TESTE.INSS.coleta','Session')<>'Exclusive' THROW 51403,'Reserva da coleta ausente.',1;
 IF NOT EXISTS(SELECT 1 FROM dbo.TB_INSS_CARGA WHERE ID=@cargaId AND PUBLICADA_ANTERIORMENTE=1)
  THROW 51412,'Rollback exige uma versão anteriormente publicada.',1;
 BEGIN TRAN;
 UPDATE dbo.TB_INSS_CARGA SET PUBLICADA=0 WHERE PUBLICADA=1;
 DECLARE @rollbackEvento nvarchar(max)=(SELECT N'ROLLBACK' AS evento,SYSUTCDATETIME() AS emUtc FOR JSON PATH,WITHOUT_ARRAY_WRAPPER);
 UPDATE dbo.TB_INSS_CARGA SET PUBLICADA=1,EVENTOS_JSON=JSON_MODIFY(EVENTOS_JSON,'append $',JSON_QUERY(@rollbackEvento)) WHERE ID=@cargaId;
 COMMIT;
END;
GO
GRANT EXECUTE ON dbo.SP_INSS_LOCK TO inss_coleta;
GRANT EXECUTE ON dbo.SP_INSS_COLETOR TO inss_coleta;
GRANT EXECUTE ON dbo.SP_INSS_STATUS TO inss_coleta;
GRANT EXECUTE ON dbo.SP_INSS_STATUS TO inss_leitura;
-- SP_INSS_ROLLBACK não é concedida ao coletor nem ao leitor: somente implantação/admin.
