
import { parsePhoneNumberFromString } from "libphonenumber-js";

/**
 * Normalize and validate Nigerian phone numbers.
 *
 * Accepted examples:
 * 08012345678
 * +2348012345678
 *
 * Returns E.164 format: +2348012345678
 */
export function normalizeNigerianPhone(phone: string): string {
  const parsed = parsePhoneNumberFromString(phone.trim(), "NG");

  if (
    !parsed ||
    parsed.country !== "NG" ||
    !parsed.isValid() ||
    parsed.ext
  ) {
    throw new Error("Please provide a valid Nigerian phone number");
  }

  return parsed.number;
}
