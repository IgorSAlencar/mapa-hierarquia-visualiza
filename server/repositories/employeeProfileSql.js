export const employeeProfileColumns = `
  employee.DDD_CEL, employee.CELULAR,
  employee.ENDERECO, employee.BAIRRO, employee.CIDADE, employee.UF, employee.CEP,
  CONVERT(char(10), employee.Dt_Admissao, 23) AS admissionDate,
  CONVERT(char(10), employee.Dt_Inicio_Func_Depto, 23) AS departmentStartDate`;
