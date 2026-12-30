import { pool, sql } from "../db/sqlServer.js";
import { ApiError } from "../domain/apiError.js";
import { z } from "zod";

const adminRole = "LOWER(LTRIM(RTRIM(ROLE))) = 'admin'";
const forbidden = () => new ApiError("Apenas administradores podem gerenciar acessos.", {
  status: 403, code: "TEAM_ADMIN_FORBIDDEN",
});

function actorCode(user) {
  if (user?.isAdmin !== true || user.role !== "admin" || !/^\d{1,7}$/.test(user.funcional) || !Number(user.funcional)) {
    throw forbidden();
  }
  return Number(user.funcional);
}

async function verifyAccess(actor, tx) {
  const request = tx ? new sql.Request(tx) : pool.request();
  // users_map não possui índice único. Serializar a verificação e a alteração
  // na mesma transação também protege códigos equivalentes com zeros à esquerda.
  const { recordset } = await request.input("actor", sql.Int, actor).query(`
    SELECT TOP (1) 1 AS authorized FROM TESTE.dbo.users_map ${tx ? "WITH (TABLOCKX)" : ""}
    WHERE TRY_CONVERT(int, COD_FUNC) = @actor AND ${adminRole}
  `);
  if (!recordset.length) throw forbidden();
}

export async function listTeamAdmins(user) {
  await verifyAccess(actorCode(user));
  const { recordset } = await pool.request().query(`
    SELECT TRIM(COD_FUNC) AS funcional, TRIM(NOME_FUNC) AS nome,
           NULLIF(TRIM(EMAIL_FUNC), '') AS email
    FROM TESTE.dbo.users_map
    WHERE ${adminRole}
    ORDER BY NOME_FUNC, COD_FUNC
  `);
  return { items: recordset };
}

function numericCode(raw) {
  const code = typeof raw === "string" ? raw.trim() : "";
  if (!/^\d{1,7}$/.test(code) || Number(code) === 0) {
    throw new ApiError("Informe uma funcional numérica de até 7 dígitos.");
  }
  return Number(code);
}

const manualProfile = z.object({
  nome: z.string().trim().min(1).max(100),
  email: z.string().trim().max(100).email().nullish(),
});

async function findCandidate(raw, tx, manual) {
  const code = numericCode(raw);
  const request = tx ? new sql.Request(tx) : pool.request();
  const { recordsets } = await request.input("code", sql.Int, code).query(`
    SELECT TOP (1) ROLE FROM TESTE.dbo.users_map WHERE TRY_CONVERT(int, COD_FUNC) = @code;
    SELECT CONVERT(nvarchar(20), COD_FUNC) AS funcional, NULLIF(TRIM(NOME_FUNC), '') AS nome,
           NULLIF(TRIM(E_MAIL), '') AS email
    FROM MESU..FUNCIONARIOS WHERE COD_FUNC = @code;
  `);
  if (recordsets[0].length) {
    const admin = recordsets[0][0].ROLE.trim().toLowerCase() === "admin";
    throw new ApiError(admin ? "Esta pessoa já é administradora." : "Esta funcional já possui outro cadastro de acesso.", {
      status: 409, code: "TEAM_ADMIN_EXISTS",
    });
  }
  const person = recordsets[1][0];
  if (manual != null) {
    if (person) throw new ApiError("A funcional já consta no cadastro de funcionários. Consulte-a novamente.", {
      status: 409, code: "TEAM_EMPLOYEE_EXISTS",
    });
    const profile = manualProfile.safeParse(manual);
    if (!profile.success) throw new ApiError("Informe o nome e confira o e-mail. Cada campo aceita até 100 caracteres.", {
      status: 422, code: "TEAM_ADMIN_INVALID_PROFILE",
    });
    return { funcional: String(code), nome: profile.data.nome, email: profile.data.email ?? null };
  }
  if (!person) throw new ApiError("Funcionário não encontrado. Confira a funcional.", {
    status: 404, code: "TEAM_EMPLOYEE_NOT_FOUND",
  });
  if (!person.nome || person.nome.length > 100 || person.email?.length > 100) {
    throw new ApiError("Confira o cadastro do funcionário. O nome é obrigatório e nome e e-mail aceitam até 100 caracteres cada.", {
      status: 422, code: "TEAM_ADMIN_INVALID_PROFILE",
    });
  }
  return person;
}

export async function lookupTeamAdmin(user, funcional) {
  await verifyAccess(actorCode(user));
  return findCandidate(funcional);
}

async function changeAdmin(user, action, change) {
  const actor = actorCode(user);
  const tx = new sql.Transaction(pool);
  await tx.begin(sql.ISOLATION_LEVEL.SERIALIZABLE);
  try {
    await verifyAccess(actor, tx);
    const person = await change(tx, actor);
    await new sql.Request(tx)
      .input("actor", sql.NVarChar(20), user.funcional)
      .input("action", sql.VarChar(30), action)
      .input("details", sql.NVarChar(sql.MAX), JSON.stringify({ funcional: person.funcional }))
      .query(`
        INSERT INTO TESTE.dbo.AUTH_LOGS_MAPA (COD_FUNC, ACAO, STATUS, DETALHES)
        VALUES (@actor, @action, 'SUCCESS', @details);
      `);
    await tx.commit();
    return person;
  } catch (error) {
    await tx.rollback().catch(() => {});
    throw error;
  }
}

export function addTeamAdmin(user, funcional, manual) {
  return changeAdmin(user, "ADMIN_GRANTED", async tx => {
    const person = await findCandidate(funcional, tx, manual);
    await new sql.Request(tx)
      .input("funcional", sql.NVarChar(20), person.funcional)
      .input("nome", sql.NVarChar(100), person.nome)
      .input("email", sql.NVarChar(100), person.email)
      .query(`
        INSERT INTO TESTE.dbo.users_map (COD_FUNC, NOME_FUNC, EMAIL_FUNC, ROLE)
        VALUES (@funcional, @nome, @email, 'admin');
      `);
    return person;
  });
}

export function removeTeamAdmin(user, funcional) {
  return changeAdmin(user, "ADMIN_REVOKED", async (tx, actor) => {
    const code = numericCode(funcional);
    if (code === actor) {
      throw new ApiError("Você não pode remover seu próprio acesso administrativo.", {
        status: 409, code: "TEAM_ADMIN_SELF_REMOVAL",
      });
    }
    const { rowsAffected } = await new sql.Request(tx).input("code", sql.Int, code).query(`
      DELETE FROM TESTE.dbo.users_map
      WHERE TRY_CONVERT(int, COD_FUNC) = @code AND ${adminRole};
    `);
    if (!rowsAffected[0]) {
      throw new ApiError("Esta pessoa não consta na lista de administradores.", {
        status: 404, code: "TEAM_ADMIN_NOT_FOUND",
      });
    }
    return { funcional: String(code) };
  });
}
