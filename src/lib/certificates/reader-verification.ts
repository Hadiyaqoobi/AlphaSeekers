import { randomInt } from "node:crypto";
const chars = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
export function generateReaderCode(now = new Date()) {
  const year = now.getUTCFullYear();
  if (!Number.isInteger(year) || year < 1000 || year > 9999) throw new RangeError("Invalid issuance year");
  const block = () => Array.from({ length: 4 }, () => chars[randomInt(chars.length)]).join("");
  return `AS-READ-${year}-${block()}-${block()}-${block()}`;
}
export function normalizeReaderCode(value: string) {
  const code = value.trim().toUpperCase();
  return /^AS-READ-[1-9]\d{3}(?:-[0-9A-HJKMNP-TV-Z]{4}){3}$/.test(code) ? code : null;
}
