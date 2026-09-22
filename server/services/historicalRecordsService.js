import { ApiError } from '../domain/apiError.js';
import { idempotencyRequestHash } from '../domain/idempotency.js';
import { assertHistoricalWriter, normalizeHistoricalRecord } from '../domain/historicalRecords.js';

// Dependency injection keeps transaction, authorization and retry behavior testable without SQL.
export function createHistoricalRecordsService(repository) {
  return {
    async save({ user, body, id = null, version, key, now }) {
      assertHistoricalWriter(user);
      if (!id && !/^[A-Za-z0-9._:-]{8,100}$/.test(String(key ?? ''))) {
        throw new ApiError('Envie um Idempotency-Key válido.', { code: 'IDEMPOTENCY_KEY_REQUIRED' });
      }
      if (id && !/^"?[1-9]\d*"?$/.test(String(version ?? ''))) {
        throw new ApiError('Informe a versão do registro em If-Match.', { status: 428, code: 'HISTORICAL_VERSION_REQUIRED' });
      }
      const requestHash = idempotencyRequestHash({ method: 'POST', path: '/api/registros-historicos', body });
      return repository.transaction(async (tx) => {
        if (!id) {
          const replay = await tx.findRequest(user, key);
          if (replay) {
            if (replay.hash !== requestHash) throw new ApiError('Esta chave já foi usada com outro conteúdo.', { status: 409, code: 'IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_PAYLOAD' });
            return { record: replay.record, replayed: true };
          }
        }
        const previous = id ? await tx.getForUpdate(id, user) : null;
        if (id && !previous) throw new ApiError('Registro não encontrado.', { status: 404, code: 'HISTORICAL_NOT_FOUND' });
        if (previous) {
          assertHistoricalWriter(user, previous.owner.code);
          if (Number(String(version).replaceAll('"', '')) !== previous.version) {
            throw new ApiError('Este registro foi alterado. Reabra a versão atual antes de corrigir.', { status: 409, code: 'HISTORICAL_VERSION_CONFLICT' });
          }
        }
        const values = normalizeHistoricalRecord(body, user, now);
        const stores = await tx.authorizedStores(user, values.stops.map((stop) => stop.storeKey));
        const canonicalStores = new Map(stores.map((store) => [store.key, store]));
        if (values.stops.some((stop) => !canonicalStores.has(stop.storeKey))) {
          throw new ApiError('Uma das lojas não pertence à sua carteira atual ou está encerrada.', { status: 403, code: 'HISTORICAL_STORE_FORBIDDEN' });
        }
        values.stops = values.stops.map((stop) => ({ ...stop, storeName: canonicalStores.get(stop.storeKey).name }));
        const duplicates = await tx.findDuplicates(user, values, id);
        const repeated = values.stops.filter((stop, index, all) => all.findIndex((item) => item.storeKey === stop.storeKey) !== index);
        if ((duplicates.length || repeated.length) && !values.confirmedDuplicates) {
          throw new ApiError('Já há visitas para essa loja, gerente e data. Confira os registros e confirme se são visitas diferentes.', {
            status: 409, code: 'HISTORICAL_DUPLICATES',
            errors: [...duplicates, ...repeated.map((stop) => ({ kind: 'draft', id: null, name: stop.storeName, storeKey: stop.storeKey }))],
          });
        }
        const record = await tx.write({ id, user, values });
        await tx.audit({ record, previous, user, confirmedDuplicates: values.confirmedDuplicates });
        if (!id) await tx.rememberRequest({ id: record.id, key, hash: requestHash, record });
        return { record, replayed: false };
      }, user);
    },
  };
}
