// ABOUTME: Strips SSN, birth dates, taxpayer IDs and bank numbers from every AppFolio response.
// ABOUTME: Called by the shared HTTP client, so no tool or composite ever sees those fields.
/**
 * Strips identity and banking secrets from every AppFolio response before it reaches a caller.
 *
 * Developer Space scopes cannot hide fields nested inside an object: a rental application's
 * `Applicant` carries the full SSN (`TaxPayerId`) and `DateOfBirth` to any credential that can read
 * applications, and owner/vendor reads include `TaxpayerId`. The Reports API names the same data in
 * snake_case with a prefix (`vendor_tax_id`, `tenant_birthdate`). No caller of this server needs
 * any of it, so it is removed here, at the one place every Database and Reports API response passes.
 *
 * Keys are compared after normalising: lowercase, with `_`, `-` and spaces removed, so
 * `TaxpayerId`, `tax_payer_id` and `vendor_tax_id` all reach the same rule.
 */

function normalise(key: string): string {
  return key.toLowerCase().replace(/[^a-z0-9]/g, "");
}

/** True for a normalised key that names an SSN, birth date, taxpayer ID or bank number. */
function isSensitiveKey(k: string): boolean {
  return (
    k.endsWith("taxid") ||
    k.endsWith("taxpayerid") ||
    k === "ssn" ||
    k.endsWith("ssn") ||
    k.includes("socialsecurity") ||
    k.includes("birthdate") ||
    k.includes("dateofbirth") ||
    k === "dob" ||
    k.includes("routingnumber") ||
    k.includes("bankaccountnumber")
  );
}

/** `AccountNumber` is a bank number on bank-account records but a harmless GL, utility or vendor
 * account elsewhere, so it is dropped only beside a routing number or bank name. */
function isBankRecord(keys: string[]): boolean {
  return keys.some((k) => k.includes("routingnumber") || k === "bankname");
}

export function redactSensitive<T>(value: T): T {
  if (Array.isArray(value)) return value.map((v) => redactSensitive(v)) as T;
  if (value === null || typeof value !== "object") return value;
  const entries = Object.entries(value as Record<string, unknown>);
  const bank = isBankRecord(entries.map(([key]) => normalise(key)));
  const out: Record<string, unknown> = {};
  for (const [key, v] of entries) {
    const k = normalise(key);
    if (isSensitiveKey(k)) continue;
    if (bank && k === "accountnumber") continue;
    out[key] = redactSensitive(v);
  }
  return out as T;
}
