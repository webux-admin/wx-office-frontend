/** Weights of the eight UID digits for the modulo 11 check digit (eCH-0097). */
const WEIGHTS = [5, 4, 3, 2, 7, 6, 5, 4]

/**
 * A valid, random Swiss UID such as `CHE-116.281.710`.
 *
 * <p>Random so a second run against the same database never meets the UID of the first. The
 * backend checks the digit, so a made-up number would be rejected.
 */
export function randomUid(): string {
  for (;;) {
    const digits = Array.from({ length: 8 }, () => Math.floor(Math.random() * 10))
    const sum = digits.reduce((total, digit, index) => total + digit * WEIGHTS[index], 0)
    const check = (11 - (sum % 11)) % 11
    // A remainder that asks for 10 has no check digit: such numbers are never issued.
    if (check === 10) continue
    const all = [...digits, check].join('')
    return `CHE-${all.slice(0, 3)}.${all.slice(3, 6)}.${all.slice(6, 9)}`
  }
}
