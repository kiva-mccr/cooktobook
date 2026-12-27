// Notes: remember.js.md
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

/** Keeps one pass to a service. If the browser keeps nothing, it lasts until the page is closed. */
export function keeper(name, where) {
  let held = null
  return {
    pass: () => held ?? recall(name, where),
    keep(pass) {
      held = remember(name, pass, where) ? null : pass
    },
  }
}
