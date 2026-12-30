export function normalizeText(v) {
  const s = String(v ?? '').trim();
  return s.length > 0 ? s : null;
}

export function formatAddress(row) {
  const endereco = normalizeText(row.ENDERECO);
  const bairro = normalizeText(row.BAIRRO);
  const municipio = normalizeText(row.MUNICIPIO);
  const uf = normalizeText(row.UF);
  const cep = normalizeText(row.CEP);

  const line1 = [endereco, bairro].filter(Boolean).join(' - ');
  const cityUf = [municipio, uf].filter(Boolean).join('/');
  const line2 = [cityUf, cep ? `CEP ${cep}` : null].filter(Boolean).join(' - ');

  return [line1, line2].filter(Boolean).join(', ');
}

function contactValue(value) {
  const text = normalizeText(value);
  return text && !/^0+$/.test(text) ? text : null;
}

function employeePhone(row) {
  const ddd = contactValue(String(row.DDD_CEL ?? '').replace(/[()\s]/g, ''));
  const number = contactValue(String(row.CELULAR ?? '').replace(/[-\s]/g, ''));
  if (!/^\d{2}$/.test(ddd) || !/^\d{8,9}$/.test(number)) return null;
  return `(${ddd}) ${number.slice(0, -4)}-${number.slice(-4)}`;
}

function employeeAddress(row) {
  const cep = contactValue(String(row.CEP ?? '').replace(/[-\s]/g, ''));
  return formatAddress({
    ENDERECO: contactValue(row.ENDERECO),
    BAIRRO: contactValue(row.BAIRRO),
    MUNICIPIO: contactValue(row.CIDADE),
    UF: contactValue(row.UF)?.toUpperCase(),
    CEP: cep?.replace(/^(\d{5})(\d{3})$/, '$1-$2'),
  }) || null;
}

export function employeeProfile(row) {
  return {
    mobilePhone: employeePhone(row),
    employeeAddress: employeeAddress(row),
    admissionDate: normalizeText(row.admissionDate),
    departmentStartDate: normalizeText(row.departmentStartDate),
  };
}
