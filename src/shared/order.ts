const DIGITS = '0123456789abcdefghijklmnopqrstuvwxyz'

/** A sort key strictly between a and b. Null means open-ended. Keys never end in "0". */
export function keyBetween(a: string | null, b: string | null): string {
  let upper = b
  let out = ''
  for (let i = 0; ; i++) {
    const lo = a && i < a.length ? DIGITS.indexOf(a[i]!) : 0
    const hi = upper && i < upper.length ? DIGITS.indexOf(upper[i]!) : DIGITS.length
    if (hi - lo > 1) return out + DIGITS[(lo + hi) >> 1]
    out += DIGITS[lo]
    if (hi > lo) upper = null
  }
}
