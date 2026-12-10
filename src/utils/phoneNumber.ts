import { getCountryCallingCode, getExampleNumber, isValidPhoneNumber, parsePhoneNumber, type CountryCode } from "libphonenumber-js";

const phoneExamples = require("libphonenumber-js/examples.mobile.json");

/**
 * One phone rule for every form that uses <PhoneInput countryAware />.
 *
 * The number is held as E.164 ("+971501234567") and validated against the
 * country picked in the field's own dropdown, so each country's real length and
 * prefix rules apply — India 10 digits, the UAE 9, and so on for the rest of
 * the list. libphonenumber owns those rules; nothing here hard-codes a length.
 *
 * This is the rule the Add Client form has always used, lifted out so the
 * supplier form (and anything added later) cannot drift from it.
 */

export const PHONE_REQUIRED_MESSAGE = "Mobile number is required";
export const PHONE_INVALID_MESSAGE = "Enter a valid phone number for the selected country.";

export const phoneNumberError = (
  e164: string,
  country: CountryCode,
  { required = false }: { required?: boolean } = {},
): string | null => {
  const value = e164.trim();
  if (!value) return required ? PHONE_REQUIRED_MESSAGE : null;

  const parsed = isValidPhoneNumber(value) ? parsePhoneNumber(value) : null;
  // The country has to match the one chosen in the dropdown: a valid UK number
  // left in the field after switching the picker to India is still wrong here.
  if (!parsed || parsed.countryCallingCode !== getCountryCallingCode(country)) {
    return PHONE_INVALID_MESSAGE;
  }

  return null;
};

/**
 * E.164 split into the two columns the API stores: "+971" and "501234567".
 * An unparseable value is handed back whole as the number, so nothing the user
 * typed is thrown away silently.
 */
export const splitPhoneNumber = (e164: string): { dialCode: string | null; national: string | null } => {
  const value = e164.trim();
  if (!value) return { dialCode: null, national: null };

  try {
    const parsed = parsePhoneNumber(value);
    return { dialCode: `+${parsed.countryCallingCode}`, national: String(parsed.nationalNumber) };
  } catch {
    return { dialCode: null, national: value };
  }
};

/** The two stored columns back into the E.164 value PhoneInput reads. */
export const joinPhoneNumber = (dialCode: string | null | undefined, national: string | null | undefined) => {
  const digits = (national ?? "").replace(/\D/g, "");
  if (!digits) return "";
  const dial = (dialCode ?? "").replace(/\D/g, "");
  return dial ? `+${dial}${digits}` : digits;
};

/** The country a stored number belongs to, for the picker's initial selection. */
export const countryOfPhoneNumber = (e164: string, fallback: CountryCode): CountryCode => {
  try {
    return parsePhoneNumber(e164.trim()).country ?? fallback;
  } catch {
    return fallback;
  }
};

/**
 * How many digits the country's own national number has, from
 * libphonenumber's example number (India 10, the UAE 9). 0 when unknown.
 */
export const expectedNationalLength = (country: CountryCode): number => {
  try {
    const example = getExampleNumber(country, phoneExamples);
    return example ? example.nationalNumber.length : 0;
  } catch {
    return 0;
  }
};

/**
 * The most digits a phone field accepts, for India only: an Indian number is
 * ten digits, and a field that keeps taking digits past a complete number
 * reads as broken.
 *
 * Every other country stays uncapped. Their lengths vary - Germany runs to
 * eleven, Austria to thirteen - and the live error under the field already
 * reports a wrong number, so a cap there could only reject one that was right.
 */
export const INDIA_NATIONAL_DIGITS = 10;

export const maxNationalDigits = (country: CountryCode): number | null =>
  country === "IN" ? INDIA_NATIONAL_DIGITS : null;

/** The digits a person has actually typed, with the dial code taken back off. */
const nationalDigitsOf = (e164: string, country: CountryCode): string => {
  const digits = e164.replace(/\D/g, "");
  try {
    const dial = getCountryCallingCode(country);
    return digits.startsWith(dial) ? digits.slice(dial.length) : digits;
  } catch {
    return digits;
  }
};

/**
 * The same rule as phoneNumberError, but safe to show while someone is still
 * typing: it stays quiet until the number is at least as long as the country
 * expects, then reports immediately.
 *
 * So an Indian number says nothing at 1–9 digits, nothing at a valid 10, and
 * "not a valid number" the moment an 11th digit lands — rather than waiting
 * for Save. Never required-checks: an empty field is not an error mid-typing.
 */
export const phoneNumberLiveError = (e164: string, country: CountryCode): string | null => {
  const problem = phoneNumberError(e164, country);
  if (!problem) return null;

  const typed = nationalDigitsOf(e164, country).length;
  if (!typed) return null;

  const expected = expectedNationalLength(country);
  return expected && typed < expected ? null : problem;
};
