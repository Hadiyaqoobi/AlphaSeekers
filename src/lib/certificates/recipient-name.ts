/** Certificate-only display formatting. Uniformly lower/upper-case name components
 * become conventional initial capitals; keep intentional mixed case, punctuation,
 * combining marks and uncased scripts (e.g. Dari). Never normalize stored profiles
 * or format historical certificate rows when reading them. */
export function formatCertificateName(name: string): string {
  return name.trim().split(/([\s'’\-‐‑]+)/u).map((part) => {
    if (!/^\p{L}[\p{L}\p{M}]*$/u.test(part)) return part;
    const lower = part.toLowerCase();
    const upper = part.toUpperCase();
    if (lower === upper || (part !== lower && part !== upper)) return part;
    const [first, ...rest] = Array.from(lower);
    const formatted = first.toUpperCase() + rest.join("");
    // Some Unicode case mappings expand a character. Preserve spelling and
    // validated database field lengths instead of expanding such a part.
    return formatted.length <= part.length ? formatted : part;
  }).join("");
}
