// Notes: same.js.md
/** Whether two plain values hold the same, with the names in the same order. */
export const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
