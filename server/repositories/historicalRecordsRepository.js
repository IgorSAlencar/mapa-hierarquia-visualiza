import { pool, poolConnect, sql } from '../db/sqlServer.js';
import { historicalRecordsScope as scope } from '../auth/historicalRecordsScope.js';
import { FEATURES } from '../config/features.js';
import { ApiError } from '../domain/apiError.js';

function dto(row, stops = []) {
  const date = row.DATA_REFERENCIA instanceof Date ? row.DATA_REFERENCIA.toISOString().slice(0, 10) : String(row.DATA_REFERENCIA).slice(0, 10);
  return {
    id: String(row.ID), type: row.TIPO, date, name: row.NOME,
    owner: { code: String(row.COD_FUNC_RESPONSAVEL).padStart(7, '0'), name: row.NOME_RESPONSAVEL },
    createdAt: new Date(row.CRIADO_EM_UTC).toISOString(), updatedAt: new Date(row.ATUALIZADO_EM_UTC).toISOString(),
    version: row.VERSAO,
    stops: stops.map((stop) => ({
      order: stop.ORDEM, storeKey: stop.CHAVE_LOJA, storeName: stop.NOME_LOJA,
      status: stop.STATUS, notes: stop.RELATO, reason: stop.MOTIVO, justification: stop.JUSTIFICATIVA,
      startedAt: stop.HORARIO_INICIO, endedAt: stop.HORARIO_FIM,
      commercialResult: stop.RESULTADO_COMERCIAL, products: JSON.parse(stop.PRODUTOS_JSON),
    })),
  };
}

async function readRecord(source, id, user, lock = false) {
  const request = new sql.Request(source);
  request.input('id', sql.UniqueIdentifier, id);
  const access = scope(request, user);
  const result = await request.query(`
    SELECT r.* FROM TESTE..REGISTROS_HISTORICOS r ${lock ? 'WITH (UPDLOCK, HOLDLOCK)' : ''}
    WHERE r.ID = @id ${access};
    SELECT p.* FROM TESTE..REGISTROS_HISTORICOS_PARADAS p
    INNER JOIN TESTE..REGISTROS_HISTORICOS r ON r.ID = p.REGISTRO_ID
    WHERE r.ID = @id ${access} ORDER BY p.ORDEM;
  `);
  return result.recordsets[0][0] ? dto(result.recordsets[0][0], result.recordsets[1]) : null;
}

function transactionalRepository(transaction) {
  const request = () => new sql.Request(transaction);
  return {
    async findRequest(user, key) {
      const query = request();
      query.input('owner', sql.Int, Number(user.funcional));
      query.input('key', sql.VarChar(100), key);
      const result = await query.query(`SELECT REQUEST_HASH, REQUEST_RESPONSE
        FROM TESTE..REGISTROS_HISTORICOS WITH (UPDLOCK, HOLDLOCK)
        WHERE COD_FUNC_RESPONSAVEL = @owner AND REQUEST_KEY = @key`);
      const row = result.recordset[0];
      return row ? { hash: row.REQUEST_HASH, record: JSON.parse(row.REQUEST_RESPONSE) } : null;
    },
    getForUpdate: (id, user) => readRecord(transaction, id, user, true),
    async authorizedStores(user, keys) {
      const query = request();
      query.input('owner', sql.Int, Number(user.funcional));
      query.input('keys', sql.NVarChar(sql.MAX), JSON.stringify([...new Set(keys)]));
      query.input('supervisions', sql.NVarChar(sql.MAX), JSON.stringify(user.scope?.supervisoes ?? []));
      const result = await query.query(`SELECT DISTINCT
        LTRIM(RTRIM(CONVERT(NVARCHAR(100), be.CHAVE_LOJA))) AS storeKey,
        LTRIM(RTRIM(CONVERT(NVARCHAR(250), be.NOME_LOJA))) AS storeName
        FROM DATALAKE..DL_BRADESCO_EXPRESSO be
        INNER JOIN MESU..CONS_DISTRIBUICAO_ENTIDADES ent ON TRY_CAST(ent.COD_AG AS BIGINT) = TRY_CAST(be.COD_AG_LOJA AS BIGINT)
        INNER JOIN TESTE..TB_COORD_SUP sup ON sup.CHAVE_SUPERVISAO = ent.CHAVE_SUPERVISAO
        WHERE sup.COD_FUNC = @owner AND be.DT_ENCERRAMENTO_BACEN IS NULL
          AND sup.CHAVE_SUPERVISAO IN (SELECT TRY_CAST(value AS INT) FROM OPENJSON(@supervisions))
          AND LTRIM(RTRIM(CONVERT(NVARCHAR(100), be.CHAVE_LOJA))) IN (SELECT value FROM OPENJSON(@keys))`);
      return result.recordset.map((row) => ({ key: row.storeKey, name: row.storeName }));
    },
    async findDuplicates(user, values, excludeId) {
      const query = request();
      query.input('owner', sql.Int, Number(user.funcional));
      query.input('date', sql.Date, values.date);
      query.input('keys', sql.NVarChar(sql.MAX), JSON.stringify(values.stops.map((stop) => stop.storeKey)));
      query.input('excludeId', sql.UniqueIdentifier, excludeId);
      const result = await query.query(`
        SELECT DISTINCT 'historical' AS kind, CONVERT(VARCHAR(36), r.ID) AS id, r.NOME AS name, p.CHAVE_LOJA AS storeKey
        FROM TESTE..REGISTROS_HISTORICOS r
        JOIN TESTE..REGISTROS_HISTORICOS_PARADAS p ON p.REGISTRO_ID = r.ID
        WHERE r.COD_FUNC_RESPONSAVEL = @owner AND r.DATA_REFERENCIA = @date
          AND (@excludeId IS NULL OR r.ID <> @excludeId)
          AND p.CHAVE_LOJA IN (SELECT value FROM OPENJSON(@keys))
        UNION
        SELECT DISTINCT 'operational', CONVERT(VARCHAR(36), r.ID), r.NOME, p.CHAVE_LOJA
        FROM TESTE..ROTEIROS_MAPA r
        JOIN TESTE..ROTEIRO_PARADAS_MAPA p ON p.ROTEIRO_ID = r.ID
        ${FEATURES.visits ? 'LEFT JOIN TESTE..TB_VISITA_TRATATIVA v ON v.PARADA_ROTEIRO_ID = p.ID AND v.ROTEIRO_ID = r.ID' : ''}
        WHERE r.COD_FUNC_RESPONSAVEL = @owner
          AND ${FEATURES.visits ? 'COALESCE(v.DATA_VISITA, v.DATA_PLANEJADA, r.DATA_ROTEIRO)' : 'r.DATA_ROTEIRO'} = @date
          ${FEATURES.visits ? "AND r.STATUS_GESTAO = 'ATIVO' AND p.ATIVO = 1 AND (v.STATUS IS NULL OR v.STATUS <> 'CANCELADA')" : ''}
          AND p.CHAVE_LOJA IN (SELECT value FROM OPENJSON(@keys))
      `);
      return result.recordset;
    },
    async write({ id, user, values }) {
      const header = request();
      header.input('id', sql.UniqueIdentifier, id);
      header.input('owner', sql.Int, Number(user.funcional));
      header.input('ownerName', sql.NVarChar(150), user.nome);
      header.input('type', sql.VarChar(10), values.type);
      header.input('date', sql.Date, values.date);
      header.input('name', sql.NVarChar(250), values.name);
      const result = await header.query(id ? `
        UPDATE TESTE..REGISTROS_HISTORICOS SET TIPO = @type, DATA_REFERENCIA = @date, NOME = @name,
          ATUALIZADO_EM_UTC = SYSUTCDATETIME(), VERSAO = VERSAO + 1
        OUTPUT INSERTED.ID WHERE ID = @id AND COD_FUNC_RESPONSAVEL = @owner;
        DELETE FROM TESTE..REGISTROS_HISTORICOS_PARADAS WHERE REGISTRO_ID = @id;
      ` : `
        INSERT INTO TESTE..REGISTROS_HISTORICOS (COD_FUNC_RESPONSAVEL, NOME_RESPONSAVEL, TIPO, DATA_REFERENCIA, NOME)
        OUTPUT INSERTED.ID VALUES (@owner, @ownerName, @type, @date, @name);
      `);
      const savedId = result.recordset[0].ID;
      const stops = request();
      stops.input('id', sql.UniqueIdentifier, savedId);
      stops.input('stops', sql.NVarChar(sql.MAX), JSON.stringify(values.stops));
      await stops.query(`INSERT INTO TESTE..REGISTROS_HISTORICOS_PARADAS
        (REGISTRO_ID, ORDEM, CHAVE_LOJA, NOME_LOJA, STATUS, RELATO, MOTIVO, JUSTIFICATIVA, HORARIO_INICIO, HORARIO_FIM, RESULTADO_COMERCIAL, PRODUTOS_JSON)
        SELECT @id, stopOrder, storeKey, storeName, status, notes, reason, justification, startedAt, endedAt, commercialResult, products
        FROM OPENJSON(@stops) WITH (
          stopOrder SMALLINT '$.order', storeKey NVARCHAR(100), storeName NVARCHAR(250), status VARCHAR(20),
          notes NVARCHAR(2000), reason VARCHAR(40), justification NVARCHAR(1000), startedAt CHAR(5), endedAt CHAR(5),
          commercialResult VARCHAR(30), products NVARCHAR(MAX) AS JSON
        )`);
      return readRecord(transaction, savedId, user);
    },
    async audit({ record, previous, user, confirmedDuplicates }) {
      const query = request();
      query.input('id', sql.UniqueIdentifier, record.id);
      query.input('author', sql.Int, Number(user.funcional));
      query.input('version', sql.Int, record.version);
      query.input('previous', sql.NVarChar(sql.MAX), previous ? JSON.stringify(previous) : null);
      query.input('next', sql.NVarChar(sql.MAX), JSON.stringify(record));
      query.input('confirmed', sql.Bit, confirmedDuplicates);
      await query.query(`INSERT INTO TESTE..REGISTROS_HISTORICOS_AUDITORIA
        (REGISTRO_ID, COD_FUNC_AUTOR, VERSAO, DADOS_ANTERIORES, DADOS_NOVOS, DUPLICIDADE_CONFIRMADA)
        VALUES (@id, @author, @version, @previous, @next, @confirmed)`);
    },
    async rememberRequest({ id, key, hash, record }) {
      const query = request();
      query.input('id', sql.UniqueIdentifier, id);
      query.input('key', sql.VarChar(100), key);
      query.input('hash', sql.Char(64), hash);
      query.input('response', sql.NVarChar(sql.MAX), JSON.stringify(record));
      await query.query(`UPDATE TESTE..REGISTROS_HISTORICOS SET REQUEST_KEY = @key,
        REQUEST_HASH = @hash, REQUEST_RESPONSE = @response WHERE ID = @id`);
    },
  };
}

export const historicalRecordsRepository = {
  async transaction(handler, user) {
    await poolConnect;
    const transaction = new sql.Transaction(pool);
    await transaction.begin(sql.ISOLATION_LEVEL.SERIALIZABLE);
    try {
      // Serialize writes for this GC, including different keys for the same visit/day.
      const lock = new sql.Request(transaction);
      lock.input('resource', sql.NVarChar(255), `historical-records:${Number(user.funcional)}`);
      const locked = await lock.query(`DECLARE @result INT;
        EXEC @result = sys.sp_getapplock @Resource = @resource, @LockMode = 'Exclusive',
          @LockOwner = 'Transaction', @LockTimeout = 10000;
        SELECT @result AS result;`);
      if (locked.recordset[0].result < 0) throw new ApiError('Outro lançamento está em andamento. Tente novamente.', { status: 409, code: 'HISTORICAL_BUSY' });
      const result = await handler(transactionalRepository(transaction));
      await transaction.commit();
      return result;
    } catch (error) {
      await transaction.rollback().catch(() => undefined);
      throw error;
    }
  },
  async get(id, user) {
    await poolConnect;
    // Keep header, stops and audit on the same version while another session corrects it.
    const transaction = new sql.Transaction(pool);
    await transaction.begin(sql.ISOLATION_LEVEL.REPEATABLE_READ);
    try {
      const record = await readRecord(transaction, id, user);
      if (!record) throw new ApiError('Registro não encontrado.', { status: 404, code: 'HISTORICAL_NOT_FOUND' });
      const query = new sql.Request(transaction);
      query.input('id', sql.UniqueIdentifier, id);
      const result = await query.query(`SELECT VERSAO, REGISTRADO_EM_UTC, COD_FUNC_AUTOR, DADOS_ANTERIORES, DADOS_NOVOS
        FROM TESTE..REGISTROS_HISTORICOS_AUDITORIA WHERE REGISTRO_ID = @id ORDER BY VERSAO DESC`);
      const response = { ...record, audit: result.recordset.map((row) => ({
        version: row.VERSAO, at: new Date(row.REGISTRADO_EM_UTC).toISOString(), authorCode: String(row.COD_FUNC_AUTOR).padStart(7, '0'),
        previous: row.DADOS_ANTERIORES ? JSON.parse(row.DADOS_ANTERIORES) : null, record: JSON.parse(row.DADOS_NOVOS),
      })) };
      await transaction.commit();
      return response;
    } catch (error) {
      await transaction.rollback().catch(() => undefined);
      throw error;
    }
  },
  async list(user, filters) {
    await poolConnect;
    const query = pool.request();
    const access = scope(query, user);
    query.input('from', sql.Date, filters.from);
    query.input('to', sql.Date, filters.to);
    query.input('owner', sql.Int, filters.ownerCode);
    query.input('status', sql.VarChar(20), filters.status);
    query.input('offset', sql.Int, filters.offset);
    query.input('fetchCount', sql.Int, filters.limit + 1);
    const where = `r.DATA_REFERENCIA BETWEEN @from AND @to AND (@owner IS NULL OR r.COD_FUNC_RESPONSAVEL = @owner) ${access}`;
    const result = await query.query(`
      SELECT r.*,
        (SELECT COUNT(*) FROM TESTE..REGISTROS_HISTORICOS_PARADAS p WHERE p.REGISTRO_ID = r.ID) AS TOTAL_PARADAS
      FROM TESTE..REGISTROS_HISTORICOS r WHERE ${where}
        AND EXISTS (SELECT 1 FROM TESTE..REGISTROS_HISTORICOS_PARADAS p WHERE p.REGISTRO_ID = r.ID AND (@status IS NULL OR p.STATUS = @status))
      ORDER BY r.DATA_REFERENCIA DESC, r.CRIADO_EM_UTC DESC, r.ID
      OFFSET @offset ROWS FETCH NEXT @fetchCount ROWS ONLY;
      SELECT COUNT(DISTINCT r.ID) AS records,
        COALESCE(SUM(CASE WHEN p.STATUS = 'REALIZADA' THEN 1 ELSE 0 END), 0) AS completed,
        COALESCE(SUM(CASE WHEN p.STATUS = 'NAO_REALIZADA' THEN 1 ELSE 0 END), 0) AS notCompleted
      FROM TESTE..REGISTROS_HISTORICOS r JOIN TESTE..REGISTROS_HISTORICOS_PARADAS p ON p.REGISTRO_ID = r.ID
      WHERE ${where} AND (@status IS NULL OR p.STATUS = @status);
    `);
    return {
      items: result.recordsets[0].slice(0, filters.limit).map((row) => ({ ...dto(row), stopCount: row.TOTAL_PARADAS })),
      metrics: result.recordsets[1][0],
      nextOffset: result.recordsets[0].length > filters.limit ? filters.offset + filters.limit : null,
    };
  },
};
