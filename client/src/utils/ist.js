const IST_TIMEZONE = 'Asia/Kolkata';

export function getIstDateKey(dateInput = new Date()) {
  const d = new Date(dateInput);
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: IST_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(d);
}

export function getIstMonthKey(dateInput = new Date()) {
  return getIstDateKey(dateInput).slice(0, 7);
}

export function formatIstDate(dateInput, options = { dateStyle: 'medium' }) {
  if (!dateInput) return 'Not available';
  const d = new Date(dateInput);
  if (Number.isNaN(d.getTime())) return 'Not available';
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: IST_TIMEZONE,
    ...options,
  }).format(d);
}

export function formatIstTime(dateInput) {
  if (!dateInput) return '';
  const d = new Date(dateInput);
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: IST_TIMEZONE,
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(d);
}

export function formatIstDateTime(dateInput) {
  if (!dateInput) return '';
  const d = new Date(dateInput);
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: IST_TIMEZONE,
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(d);
}

export function toIstIsoString(dateStr, timeStr = '00:00') {
  return new Date(`${dateStr}T${timeStr}:00+05:30`).toISOString();
}
