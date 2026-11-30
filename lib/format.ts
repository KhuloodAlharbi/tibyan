// Number and date formatting per language, always with Western digits (0-9)
// so IDs like REQ-2041 and amounts look the same in English and Arabic.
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
