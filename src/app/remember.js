// Purpose: small things the browser keeps beside the recipes, such as how a book
// looked last time.
//
// Rules and pitfalls:
// - A browser may refuse to keep anything. Then nothing is remembered, and
//   nothing may break.
// - Recipes never go here. They are in store.js.

/** What was kept under this name, or null. `where` can be 'sessionStorage': this tab only. */
export function recall(name, where = 'localStorage') {
  try {
    return JSON.parse(globalThis[where].getItem(name))
  } catch {
    return null
  }
}

/** Keeps a value. Nothing, such as null, removes what was there. Returns whether that worked. */
export function remember(name, value, where = 'localStorage') {
  try {
    if (value) globalThis[where].setItem(name, JSON.stringify(value))
    else globalThis[where].removeItem(name)
    return true
  } catch {
    return false
  }
}
