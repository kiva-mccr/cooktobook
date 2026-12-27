// Notes: place.js.md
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
