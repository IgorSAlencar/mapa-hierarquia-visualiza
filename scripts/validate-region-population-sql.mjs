// Read-only validation: actual auth middleware -> API route -> IBGE_POP SQL.
import assert from 'node:assert/strict';
import express from 'express';
import { once } from 'node:events';
import { pool, poolConnect } from '../server/db/sqlServer.js';
import expressoRoutes from '../server/routes/expressoRoutes.js';
import { requireAuth } from '../server/auth/authMiddleware.js';
import { createSession, destroySession, SESSION_COOKIE } from '../server/auth/sessionStore.js';
let server, token;
try {
  await poolConnect;
  const app = express(); app.use('/api',requireAuth); app.use('/api/expresso',expressoRoutes);
  server=app.listen(0,'127.0.0.1'); await once(server,'listening');
  const base=`http://127.0.0.1:${server.address().port}/api/expresso/population`;
  assert.equal((await fetch(`${base}?ufSigla=SE`)).status,401);
  token=createSession({role:'admin',isAdmin:true,funcional:'local-validation',scope:{}});
  const headers={cookie:`${SESSION_COOKIE}=${token}`};
  assert.equal((await fetch(`${base}?ufSigla=invalid`,{headers})).status,400);
  const response=await fetch(`${base}?ufSigla=se`,{headers}); assert.equal(response.status,200);
  const data=await response.json();
  const direct=await pool.request().query(`SELECT COUNT(*) AS municipalities, SUM(POPULACAO) AS population FROM ibge.dbo.IBGE_POP WHERE UPPER(LTRIM(RTRIM(UF)))='SE' AND LEN(CONVERT(varchar(20),COD_UN_REG))=7`);
  assert.equal(data.source,'ibge.dbo.IBGE_POP');
  assert.equal(data.rows.length,direct.recordset[0].municipalities);
  assert.equal(data.rows.reduce((sum,row)=>sum+(row.population??0),0),Number(direct.recordset[0].population));
  assert.ok(data.rows.every(row=>row.uf==='SE' && /^\d{7}$/.test(row.code)));
  const aracaju=data.rows.find(row=>row.code==='2800308'); assert.ok(aracaju);
  console.log(JSON.stringify({status:'PASS',source:data.source,municipalities:data.rows.length,population:direct.recordset[0].population,aracaju,unauthenticated:401,invalidUf:400}));
} finally { destroySession(token); if(server) await new Promise(resolve=>server.close(resolve)); await pool.close(); }
