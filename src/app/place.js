// Purpose: the address of a screen, which is what stands after #.
//
// Rules and pitfalls:
// - "#recipe/banana-bread" is a screen and what it shows. A recipe opened from
//   another one also says where Back goes: "#recipe/buttermilk/pancakes/brunch" is
//   buttermilk, opened from pancakes, opened from brunch.
/** What the address says: { screen, id, from }. */
export const place = () => {
  const [screen, id = '', ...from] = location.hash.slice(1).split('/')
  try {
    return { screen: screen || 'recipes', id: decodeURIComponent(id), from: from.map(decodeURIComponent) }
  } catch {
    return { screen: 'recipes', id: '', from: [] }
  }
}

/** `from` is the recipes that Back returns to, the nearest first. */
export const linkTo = (screen, id, from = []) => `#${[screen, id, ...from].filter(Boolean).map(encodeURIComponent).join('/')}`
export const go = (screen, id) => {
  location.hash = linkTo(screen, id)
}
