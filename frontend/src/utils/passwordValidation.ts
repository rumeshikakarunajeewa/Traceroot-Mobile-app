export const PASSWORD_REQUIREMENTS =
  'Use at least 8 characters, including an uppercase letter, a lowercase letter, a number and a symbol (e.g. ! or @).';

export function isValidNewPassword(password: string): boolean {
  return Array.from(password).length >= 8 &&
    /[A-Z]/.test(password) &&
    /[a-z]/.test(password) &&
    /[0-9]/.test(password) &&
    /[\x21-\x2f\x3a-\x40\x5b-\x60\x7b-\x7e]/.test(password);
}
