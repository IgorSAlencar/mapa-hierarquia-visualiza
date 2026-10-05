export interface AccountsDay { day: number; value: number }

export function previousAccountsPeriod(period: string) {
  const [year, month] = period.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 2, 1));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
}

export function compareAccountsDays(current: AccountsDay[], previous: AccountsDay[]) {
  const currentByDay = new Map(current.map((point) => [point.day, point.value]));
  const previousByDay = new Map(previous.map((point) => [point.day, point.value]));
  const maxDay = Math.max(0, ...currentByDay.keys(), ...previousByDay.keys());
  const data = Array.from({ length: maxDay }, (_, index) => ({
    label: String(index + 1),
    value: currentByDay.get(index + 1) ?? null,
    comparison: previousByDay.get(index + 1) ?? null,
  }));
  const common = data.filter((point) => point.value !== null && point.comparison !== null);
  const currentTotal = common.reduce((total, point) => total + point.value!, 0);
  const previousTotal = common.reduce((total, point) => total + point.comparison!, 0);
  return {
    data, commonDays: common.length, currentTotal, previousTotal,
    difference: common.length ? currentTotal - previousTotal : null,
    percentage: common.length && previousTotal > 0 ? (currentTotal - previousTotal) / previousTotal * 100 : null,
  };
}
