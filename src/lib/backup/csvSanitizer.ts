const FORMULA_PREFIX_REGEX = /^[\s]*[=+\-@\t\r]/;
const SENSITIVE_PATTERN =
  /(Bearer\s+[A-Za-z0-9._~+/-]+=*|access_token=[^&\s]+|refresh_token=[^&\s]+|code=[^&\s]+)/gi;

/**
 * Strips any accidental bearer tokens or OAuth query secrets before logging/downloading.
 */
export function redactSensitiveStrings(value: string): string {
  return value.replace(SENSITIVE_PATTERN, '[REDACTED]');
}

/**
 * Neutralizes spreadsheet formula injection (=, +, -, @, tab, CR — even after leading whitespace)
 * and applies RFC-4180 CSV escaping.
 */
export function sanitizeCsvCell(rawValue: unknown): string {
  const stringVal = redactSensitiveStrings(String(rawValue ?? ''));
  const neutralized = FORMULA_PREFIX_REGEX.test(stringVal)
    ? `'${stringVal}`
    : stringVal;
  const escaped = neutralized.replace(/"/g, '""');
  return `"${escaped}"`;
}

export function buildSafeCsv(headers: readonly string[], rows: readonly (readonly unknown[])[]): string {
  const headerLine = headers.map(sanitizeCsvCell).join(',');
  const dataLines = rows.map((row) => row.map(sanitizeCsvCell).join(','));
  return [headerLine, ...dataLines].join('\r\n');
}
