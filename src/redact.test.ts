// ABOUTME: Tests redactSensitive: which identity and bank keys are dropped in any naming style,
// ABOUTME: and the rule that AccountNumber is dropped only on bank-account records.
import { describe, expect, it } from "vitest";
import { redactSensitive } from "./redact";

describe("redactSensitive", () => {
  it("drops SSN and birth date nested inside a rental application's Applicant", () => {
    const app = {
      data: [
        {
          Id: "a1",
          Status: "Approved",
          Applicant: {
            FirstName: "Pat",
            TaxPayerId: "123-45-6789",
            DateOfBirth: "1990-01-01",
            PhoneNumbers: [{ Number: "8175550100" }],
            EmploymentHistory: [{ EmployerName: "Acme", MonthlySalary: 5000 }],
          },
        },
      ],
    };
    const out = redactSensitive(app);
    expect(out.data[0].Applicant).toEqual({
      FirstName: "Pat",
      PhoneNumbers: [{ Number: "8175550100" }],
      EmploymentHistory: [{ EmployerName: "Acme", MonthlySalary: 5000 }],
    });
    expect(out.data[0].Status).toBe("Approved");
  });

  it("drops owner, vendor and tenant identity and bank fields", () => {
    const out = redactSensitive({
      TaxpayerId: "12-3456789",
      TaxpayerName: "Acme LLC",
      BankAccountNumber: "000123",
      BankAccountRoutingNumber: "111000025",
      SocialSecurityNumber: "123-45-6789",
      BirthDate: "1980-02-02",
      Name: "Acme",
    });
    expect(out).toEqual({ TaxpayerName: "Acme LLC", Name: "Acme" });
  });

  it("drops AccountNumber only on bank records", () => {
    expect(redactSensitive({ AccountName: "Op", BankName: "Chase", AccountNumber: "999", RoutingNumber: "1" })).toEqual({
      AccountName: "Op",
      BankName: "Chase",
    });
    expect(redactSensitive({ VendorId: "v", AccountNumber: "ELEC-42" })).toEqual({ VendorId: "v", AccountNumber: "ELEC-42" });
  });

  it("drops Reports API snake_case columns for tax IDs, birth dates and bank numbers", () => {
    const rows = [
      { vendor_name: "Acme", vendor_tax_id: "12-3456789", account_number: "ELEC-42" },
      { tenant: "Pat", tenant_birthdate: "1990-01-01", tax_year_end: "12/31" },
      { tax_payer_id: "x", date_of_birth: "y", ssn: "z", routing_number: "1", bank_account_number: "2", bank_name: "Chase" },
    ];
    expect(redactSensitive(rows)).toEqual([
      { vendor_name: "Acme", account_number: "ELEC-42" },
      { tenant: "Pat", tax_year_end: "12/31" },
      { bank_name: "Chase" },
    ]);
  });

  it("matches keys in any capitalisation and keeps look-alike fields", () => {
    expect(
      redactSensitive({ SSN: "1", Ssn: "2", DATEOFBIRTH: "3", TaxpayerName: "Acme", BankAccountId: 7, UseCompanyNameAsTaxpayerName: true })
    ).toEqual({ TaxpayerName: "Acme", BankAccountId: 7, UseCompanyNameAsTaxpayerName: true });
  });

  it("treats a record with only BankAccountRoutingNumber as a bank record", () => {
    expect(redactSensitive({ Name: "Op", BankAccountRoutingNumber: "1", AccountNumber: "9" })).toEqual({ Name: "Op" });
  });

  it("leaves primitives, nulls and arrays of primitives alone", () => {
    expect(redactSensitive(null)).toBeNull();
    expect(redactSensitive("x")).toBe("x");
    expect(redactSensitive([1, 2])).toEqual([1, 2]);
  });
});
