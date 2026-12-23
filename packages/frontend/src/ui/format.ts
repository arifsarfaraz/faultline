const wholeDollars = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  maximumFractionDigits: 0,
});

/** `$9.8M`, `$540K`, `$0`. For reading at a glance. */
export function money(usd: number): string {
  const size = Math.abs(usd);
  if (size >= 999_500) {
    const millions = usd / 1e6;
    return `$${millions.toFixed(Math.abs(millions) >= 99.95 ? 0 : 1)}M`;
  }
  if (size >= 1000) return `$${Math.round(usd / 1000)}K`;
  return `$${Math.round(usd)}`;
}

/** `$9,797,467`. For tables and records. */
export function moneyExact(usd: number): string {
  return wholeDollars.format(usd);
}

/** `Between $213K and $21.7M`, or null when both would read the same. */
export function moneyRange(low: number, high: number): string | null {
  const [from, to] = [money(low), money(high)];
  return from === to ? null : `Between ${from} and ${to}`;
}

/** `30 days`, `1 day`, `7.2 days`. Whole numbers from ten up. */
export function days(count: number): string {
  const value = dayCount(count);
  return `${value} ${value === '1' ? 'day' : 'days'}`;
}

export function dayCount(count: number): string {
  if (count >= 9.95) return String(Math.round(count));
  const rounded = Math.round(count * 10) / 10;
  return String(rounded);
}

/** `31 to 111 days`. A range is a guess, so it gets no decimals. */
export function dayRange(low: number, high: number): string {
  const [from, to] = [Math.round(low), Math.round(high)];
  return from === to ? days(from) : `${from} to ${to} days`;
}

export function percent(share: number): string {
  return `${Math.round(share * 100)}%`;
}

export function km(distance: number): string {
  if (distance < 10) return `${distance.toFixed(1)} km`;
  return `${Math.round(distance).toLocaleString('en-US')} km`;
}

const day = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});
const dayAndTime = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
});

export function date(value: Date | string): string {
  return day.format(new Date(value));
}

export function dateTime(value: Date | string): string {
  return dayAndTime.format(new Date(value));
}

/** `just now`, `4 min ago`, `3 h ago`, `2 days ago`. */
export function ago(value: Date | string, now: number): string {
  const minutes = (now - new Date(value).getTime()) / 60_000;
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${Math.floor(minutes)} min ago`;
  const hours = minutes / 60;
  if (hours < 24) return `${Math.floor(hours)} h ago`;
  const count = Math.floor(hours / 24);
  return `${count} ${count === 1 ? 'day' : 'days'} ago`;
}

/** `less than a minute`, `14 min`, `3 h`, `4 days`. */
export function duration(ms: number): string {
  const minutes = ms / 60_000;
  if (minutes < 1) return 'less than a minute';
  if (minutes < 60) return `${Math.floor(minutes)} min`;
  const hours = Math.floor(minutes / 60);
  return hours < 48 ? `${hours} h` : `${Math.floor(hours / 24)} days`;
}

export function addDays(value: Date | string, count: number): Date {
  return new Date(new Date(value).getTime() + count * 86_400_000);
}

/** Days gone by, or null when nobody knows since when. */
export function daysSince(value: string | null, now: number): number | null {
  return value === null ? null : (now - Date.parse(value)) / 86_400_000;
}

export function plural(count: number, one: string, many = `${one}s`): string {
  return `${count.toLocaleString('en-US')} ${count === 1 ? one : many}`;
}

/** For a name inside a sentence. `360 Wh battery` stays as it is. */
export function lowerFirst(text: string): string {
  return text.charAt(0).toLowerCase() + text.slice(1);
}

/** `Cargo, Trail and Tour`. */
export function listOf(names: readonly string[]): string {
  if (names.length < 2) return names.join('');
  return `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
}
