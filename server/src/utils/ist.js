const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

/**
 * Returns the current date/time components in Asia/Kolkata (IST).
 */
export function getIstNowComponents(date = new Date()) {
  const istDate = new Date(date.getTime() + IST_OFFSET_MS);
  return {
    year: istDate.getUTCFullYear(),
    month: istDate.getUTCMonth() + 1,
    day: istDate.getUTCDate(),
    hours: istDate.getUTCHours(),
    minutes: istDate.getUTCMinutes(),
    seconds: istDate.getUTCSeconds(),
  };
}

/**
 * Returns YYYY-MM string in Asia/Kolkata (IST).
 */
export function getIstMonthString(date = new Date()) {
  const { year, month } = getIstNowComponents(date);
  return `${year}-${String(month).padStart(2, '0')}`;
}

/**
 * Returns UTC Date boundaries for a given YYYY-MM month in Asia/Kolkata (IST),
 * plus Date-only (UTC midnight) values for MySQL @db.Date columns.
 */
export function getIstMonthBounds(monthStr) {
  const target = monthStr && /^\d{4}-\d{2}$/.test(monthStr)
    ? monthStr
    : getIstMonthString();
  const [year, month] = target.split('-').map(Number);

  // IST 1st day 00:00:00.000 -> UTC
  const istStartUtc = new Date(Date.UTC(year, month - 1, 1, 0, 0, 0, 0) - IST_OFFSET_MS);
  // IST last day 23:59:59.999 -> UTC
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const istEndUtc = new Date(Date.UTC(year, month - 1, lastDay, 23, 59, 59, 999) - IST_OFFSET_MS);

  // Date-only values for @db.Date columns (periodStart, periodEnd)
  const periodStart = new Date(Date.UTC(year, month - 1, 1, 0, 0, 0, 0));
  const periodEndDate = new Date(Date.UTC(year, month - 1, lastDay, 0, 0, 0, 0));

  return {
    month: target,
    istStartUtc,
    istEndUtc,
    periodStart,
    periodEndDate,
  };
}

/**
 * Returns UTC Date boundaries for a given YYYY-MM-DD (or today) in Asia/Kolkata (IST).
 */
export function getIstDayBounds(date = new Date()) {
  const { year, month, day } = getIstNowComponents(date);
  const startUtc = new Date(Date.UTC(year, month - 1, day, 0, 0, 0, 0) - IST_OFFSET_MS);
  const endUtc = new Date(Date.UTC(year, month - 1, day, 23, 59, 59, 999) - IST_OFFSET_MS);
  return { startUtc, endUtc };
}
