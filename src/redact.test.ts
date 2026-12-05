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

  it("leaves primitives, nulls and arrays of primitives alone", () => {
    expect(redactSensitive(null)).toBeNull();
    expect(redactSensitive("x")).toBe("x");
    expect(redactSensitive([1, 2])).toEqual([1, 2]);
  });
});
