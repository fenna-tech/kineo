/**
 * A phone number as shown in lists and cards: a ten-digit North American number
 * (with or without a leading 1) as "604-555-0100", anything else as typed.
 */
export function formatPhone(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  const local = digits.length === 11 && digits.startsWith("1") ? digits.slice(1) : digits;
  if (local.length !== 10 || /[^\d\s().+-]/.test(phone)) return phone.trim();
  return `${local.slice(0, 3)}-${local.slice(3, 6)}-${local.slice(6)}`;
}
