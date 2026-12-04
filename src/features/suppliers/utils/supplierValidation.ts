import { getCountryLocale } from "@/config/countries";

/**
 * Supplier form rules, ported from the web's AddSupplierPage so both clients
 * accept and reject exactly the same input. The messages are the web's own
 * (constants/messages.ts SUPPLIER_MESSAGES) word for word.
 *
 * Which rules apply follows the salon's country, as on the web: India checks a
 * GSTIN, a PAN and an IFSC code; the UAE checks a TRN and a SWIFT/BIC and has
 * no PAN at all.
 */

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const GSTIN_RE = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
const TRN_RE = /^[0-9]{15}$/;
const PAN_RE = /^[A-Za-z]{5}[0-9]{4}[A-Za-z]{1}$/;
const IFSC_RE = /^[A-Za-z]{4}0[A-Za-z0-9]{6}$/;
const SWIFT_RE = /^[A-Za-z]{6}[A-Za-z0-9]{2}([A-Za-z0-9]{3})?$/;

/** National number length by country, matching the web's config/phoneRules.ts: India 10, UAE 9. */
const NATIONAL_LENGTH: Record<string, number> = { AE: 9, IN: 10 };

export type SupplierTaxRules = {
  /** "+91" / "+971" — stored alongside the number, as the web does. */
  dialCode: string;
  bankCodeLabel: string;
  bankCodePlaceholder: string;
  nationalLength: number;
  /** PAN is an Indian field only. */
  showPan: boolean;
  taxIdLabel: string;
  taxIdPlaceholder: string;
};

const DIAL_CODE: Record<string, string> = { AE: "+971", IN: "+91" };

export const supplierTaxRules = (country?: string | null): SupplierTaxRules => {
  const code = (country ?? "").trim().toUpperCase();
  const isVat = getCountryLocale(country).taxRegime === "VAT";
  return {
    bankCodeLabel: isVat ? "SWIFT/BIC code" : "IFSC code",
    bankCodePlaceholder: isVat ? "ABCDAEAA" : "HDFC0001234",
    dialCode: DIAL_CODE[code] ?? "+91",
    nationalLength: NATIONAL_LENGTH[code] ?? 10,
    showPan: !isVat,
    taxIdLabel: isVat ? "TRN" : "GSTIN",
    taxIdPlaceholder: isVat ? "100123456700003" : "22AAAAA0000A1Z5",
  };
};

const isVatCountry = (country?: string | null) => getCountryLocale(country).taxRegime === "VAT";

export const supplierNameError = (value: string) =>
  value.trim() ? null : "Supplier name is required";

/** Required on the web, so required here — a supplier with no email is rejected by the form, not the server. */
export const supplierEmailError = (value: string) => {
  const email = value.trim();
  if (!email) return "Email is required";
  return EMAIL_RE.test(email) ? null : "Enter a valid email address";
};

/** Optional. Checked as a GSTIN in India and a TRN in the UAE. */
export const supplierTaxIdError = (value: string, country?: string | null) => {
  const taxId = value.trim().toUpperCase();
  if (!taxId) return null;
  if (isVatCountry(country)) return TRN_RE.test(taxId) ? null : "Enter a valid 15-digit TRN";
  return GSTIN_RE.test(taxId) ? null : "Enter a valid 15-character GSTIN";
};

/** Optional, and only asked for in India. */
export const supplierPanError = (value: string, country?: string | null) => {
  const pan = value.trim();
  if (!pan || isVatCountry(country)) return null;
  return PAN_RE.test(pan) ? null : "Enter a valid 10-character PAN";
};

/** Optional. IFSC in India, SWIFT/BIC in the UAE. */
export const supplierBankCodeError = (value: string, country?: string | null) => {
  const code = value.trim();
  if (!code) return null;
  if (isVatCountry(country)) {
    return SWIFT_RE.test(code) ? null : "Enter a valid 8 or 11-character SWIFT/BIC code";
  }
  return IFSC_RE.test(code) ? null : "Enter a valid 11-character IFSC code";
};
