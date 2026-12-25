// Public holidays of Latvia and working days (law "On holidays, days of remembrance and
// celebration days"). Client-safe. Sunday holidays (Easter, Pentecost, Mother's Day) are left
// out: they are never working days anyway.
const FIXED = new Set(["1-1", "5-1", "5-4", "6-23", "6-24", "11-18", "12-24", "12-25", "12-26", "12-31"]);
// When these fall on a weekend, the next Monday is free.
const MOVED = ["5-4", "11-18"];

// Easter Sunday of the Gregorian calendar (Meeus / Jones / Butcher).
function easter(year: number) {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const n = h + l - 7 * m + 114;
  return new Date(year, Math.floor(n / 31) - 1, (n % 31) + 1);
}
const plus = (date: Date, days: number) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
const key = (date: Date) => `${date.getMonth() + 1}-${date.getDate()}`;

export function isWorkingDay(date: Date) {
  const weekday = date.getDay();
  if (weekday === 0 || weekday === 6 || FIXED.has(key(date))) return false;
  if (weekday === 1 && [1, 2].some((n) => MOVED.includes(key(plus(date, -n))))) return false;
  const sunday = easter(date.getFullYear());
  return ![-2, 1].some((n) => key(plus(sunday, n)) === key(date));
}
// The n-th working day after the given one.
export function addWorkingDays(from: Date, n: number) {
  let date = from;
  for (let left = n; left > 0; ) {
    date = plus(date, 1);
    if (isWorkingDay(date)) left--;
  }
  return date;
}
