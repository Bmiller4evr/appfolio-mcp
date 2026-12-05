// ABOUTME: Strips SSN, birth dates, taxpayer IDs and bank numbers from every AppFolio response.
// ABOUTME: Called by the shared HTTP client, so no tool or composite ever sees those fields.
/**
 * Strips identity and banking secrets from every AppFolio response before it reaches a caller.
 *
 * Developer Space scopes cannot hide fields nested inside an object: a rental application's
 * `Applicant` carries the full SSN (`TaxPayerId`) and `DateOfBirth` to any credential that can read
 * applications, and owner/vendor reads include `TaxpayerId`. No caller of this server needs them,
 * so they are removed here, at the one place every Database and Reports API response passes.
 */

/** Keys removed wherever they appear, compared case-insensitively. */
const ALWAYS = new Set(
  [
    "TaxPayerId",
    "TaxpayerId",
    "SocialSecurityNumber",
    "Ssn",
    "DateOfBirth",
    "BirthDate",
    "BankAccountNumber",
    "BankAccountRoutingNumber",
    "RoutingNumber",
  ].map((k) => k.toLowerCase())
);

/** `AccountNumber` is a bank number on bank-account records but a harmless utility or vendor
 * account on bills, so it is dropped only beside a routing number or bank name. */
function isBankRecord(obj: Record<string, unknown>): boolean {
  return Object.keys(obj).some((k) => /^(routingnumber|bankname)$/i.test(k));
}

export function redactSensitive<T>(value: T): T {
  if (Array.isArray(value)) return value.map((v) => redactSensitive(v)) as T;
  if (value === null || typeof value !== "object") return value;
  const obj = value as Record<string, unknown>;
  const bank = isBankRecord(obj);
  const out: Record<string, unknown> = {};
  for (const [key, v] of Object.entries(obj)) {
    const lower = key.toLowerCase();
    if (ALWAYS.has(lower)) continue;
    if (bank && lower === "accountnumber") continue;
    out[key] = redactSensitive(v);
  }
  return out as T;
}
