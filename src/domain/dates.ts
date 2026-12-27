const DAY_MS = 24 * 60 * 60 * 1000;

export function parseIsoDate(value: string): Date {
  const [year, month, day] = value.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day));
}

export function toIsoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function addDays(isoDate: string, days: number): string {
  return toIsoDate(new Date(parseIsoDate(isoDate).getTime() + days * DAY_MS));
}

export function listDates(startDate: string, endDate: string): string[] {
  const dates: string[] = [];
  let current = startDate;
  while (current <= endDate) {
    dates.push(current);
    current = addDays(current, 1);
  }
  return dates;
}

export function countDays(startDate: string, endDate: string): number {
  return Math.round((parseIsoDate(endDate).getTime() - parseIsoDate(startDate).getTime()) / DAY_MS) + 1;
}

export function formatDateFr(isoDate: string, options: Intl.DateTimeFormatOptions = {}): string {
  return new Intl.DateTimeFormat('fr-FR', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
    ...options,
  }).format(parseIsoDate(isoDate));
}

export function formatPeriodFr(startDate: string, endDate: string): string {
  const start = new Intl.DateTimeFormat('fr-FR', {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  }).format(parseIsoDate(startDate));
  const end = new Intl.DateTimeFormat('fr-FR', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(parseIsoDate(endDate));
  return `${start} → ${end}`;
}

export function formatPeriodCompactFr(startDate: string, endDate: string): string {
  const start = parseIsoDate(startDate);
  const end = parseIsoDate(endDate);
  const day = (date: Date) => date.getUTCDate();
  const month = (date: Date) =>
    new Intl.DateTimeFormat('fr-FR', { month: 'short', timeZone: 'UTC' }).format(date);
  const year = (date: Date) => date.getUTCFullYear();

  if (year(start) === year(end) && start.getUTCMonth() === end.getUTCMonth()) {
    return `${day(start)} → ${day(end)} ${month(end)} ${year(end)}`;
  }
  if (year(start) === year(end)) {
    return `${day(start)} ${month(start)} → ${day(end)} ${month(end)} ${year(end)}`;
  }
  return `${day(start)} ${month(start)} ${year(start)} → ${day(end)} ${month(end)} ${year(end)}`;
}

export function todayIso(): string {
  const now = new Date();
  return toIsoDate(new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())));
}
