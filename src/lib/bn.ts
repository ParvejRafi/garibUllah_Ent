// Bengali digit helpers and money formatting.
// Money is always stored as whole poisha (1 taka = 100 poisha) to avoid
// floating point errors.

const BN_DIGITS = "০১২৩৪৫৬৭৮৯";

/** Convert English digits in a string/number to Bengali digits. */
export function toBn(value: string | number): string {
  return String(value).replace(/[0-9]/g, (d) => BN_DIGITS[Number(d)]);
}

/** Convert Bengali digits (and Bengali separators) to plain English digits. */
export function normalizeDigits(input: string): string {
  return input
    .replace(/[০-৯]/g, (d) => String(BN_DIGITS.indexOf(d)))
    .replace(/[,٬،]/g, "")
    .replace(/৳/g, "")
    .trim();
}

/** Parse a typed number (Bengali or English digits). Returns null if invalid. */
export function parseNumber(input: string): number | null {
  const s = normalizeDigits(input);
  if (!/^\d+(\.\d+)?$/.test(s)) return null;
  return Number(s);
}

/**
 * Parse a typed taka amount into poisha without floating point math.
 * "12.5" -> 1250, "২,৪০০" -> 240000. More than 2 decimals is rejected.
 */
export function parseTakaToPoisha(input: string): number | null {
  const s = normalizeDigits(input);
  const m = /^(\d+)(?:\.(\d{1,2}))?$/.exec(s);
  if (!m) return null;
  const taka = Number(m[1]);
  const poisha = m[2] ? Number(m[2].padEnd(2, "0")) : 0;
  return taka * 100 + poisha;
}

/** Bangladeshi digit grouping: 1234567 -> 12,34,567 */
function groupLakh(intPart: string): string {
  if (intPart.length <= 3) return intPart;
  const last3 = intPart.slice(-3);
  const rest = intPart.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ",");
  return `${rest},${last3}`;
}

/** Format poisha as Bengali taka text, e.g. 240000 -> ৳২,৪০০ */
export function formatTaka(poisha: number): string {
  const negative = poisha < 0;
  const abs = Math.abs(Math.round(poisha));
  const taka = Math.floor(abs / 100);
  const rem = abs % 100;
  let text = groupLakh(String(taka));
  if (rem !== 0) text += "." + String(rem).padStart(2, "0");
  return `${negative ? "-" : ""}৳${toBn(text)}`;
}

/** Format a plain count (quantity) in Bengali digits. */
export function formatNum(n: number): string {
  return toBn(groupLakh(String(Math.round(n))));
}
