// Purpose: a short fingerprint of a long text, to see whether it changed.
//
// Rules and pitfalls:
// - It is remembered on devices and compared later, so never change how it is made.

// Long texts are only compared, so a fingerprint of 53 bits will do (cyrb53, by
// bryc, public domain). It keeps what is remembered small.
export function print(text) {
  let [a, b] = [0xdeadbeef, 0x41c6ce57]
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i)
    a = Math.imul(a ^ code, 2654435761)
    b = Math.imul(b ^ code, 1597334677)
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909)
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909)
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36)
}
