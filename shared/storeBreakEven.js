export const ACCOUNTING_BREAK_EVEN_TARGET = 200;
export const BUSINESS_BREAK_EVEN_TARGET = 5;

/** Monthly rule shared by the store's production panel and portfolio redistribution. */
export function storeBreakEvenReached(accounting, business) {
  const accountingValue = Number(accounting), businessValue = Number(business);
  return (Number.isFinite(accountingValue) && accountingValue >= ACCOUNTING_BREAK_EVEN_TARGET)
    || (Number.isFinite(businessValue) && businessValue >= BUSINESS_BREAK_EVEN_TARGET);
}
