/**
 * Locale-aware formatting with Western digits (0-9) in both languages,
 * so request IDs (REQ-2041), amounts and counts read the same in English
 * and Arabic. Separators, percent sign placement and date words still follow
 * the locale.
 */
export function formatNumber(
  locale: string,
  value: number,
  options?: Intl.NumberFormatOptions,
) {
  return new Intl.NumberFormat(locale, {
    numberingSystem: "latn",
    ...options,
  }).format(value);
}

export function formatDate(
  locale: string,
  date: Date | number,
  options?: Intl.DateTimeFormatOptions,
) {
  return new Intl.DateTimeFormat(locale, {
    numberingSystem: "latn",
    timeZone: "Asia/Riyadh",
    ...options,
  }).format(date);
}
