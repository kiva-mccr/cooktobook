// Purpose: the list of recipes, laid out like the book's contents page.
import { useState } from 'preact/hooks'
import { linkTo } from './app.jsx'
import { BinderLine } from './changes.jsx'

const byName = (a, b) => a.localeCompare(b, undefined, { sensitivity: 'base', numeric: true })

export function Recipes({ book, records, binder, onFiled, onForget, onSaveCopy, onOpenCopy }) {
  const [wanted, setWanted] = useState('')
  const open = (
    <label class="btn plain">
      Open a copy
      <input type="file" accept=".json,application/json" onChange={(e) => (e.target.files[0] && onOpenCopy(e.target.files[0]), (e.target.value = ''))} />
    </label>
  )
  if (!book.recipes.length) {
    return (
      <>
        <h1>Type a recipe.<br />Print a book.</h1>
        <p class="narrow">Type your recipes the way you always write them. Cups and spoons get their weight in grams, ready for a book you can print.</p>
        <div class="row">
          <a class="btn go" href="#add">Add your first recipe</a>
          {open}
        </div>
        <p class="soft">Free, no account. Your recipes stay on this device.</p>
      </>
    )
  }
  const text = wanted.trim().toLowerCase()
  const has = (r) => [r.title, ...book.ingredients.filter((i) => i.recipeId === r.id).map((i) => i.original)].some((t) => t.toLowerCase().includes(text))
  const found = book.recipes.filter(has).sort((a, b) => byName(a.title, b.title))
  const chapters = [...new Set(found.map((r) => r.category.trim()))].sort((a, b) => !a - !b || byName(a, b))
  const waiting = (r) => book.ingredients.filter((i) => i.recipeId === r.id && i.status === 'flagged').length
  return (
    <>
      <div class="row split">
        <h1>Recipes</h1>
        <a class="btn go" href="#add">Add a recipe</a>
      </div>
      <BinderLine binder={binder} records={records} onFiled={onFiled} onForget={onForget} />
      <input type="search" placeholder="Search by title or ingredient" aria-label="Search recipes" value={wanted} onInput={(e) => setWanted(e.target.value)} />
      <div class="contents">
        {chapters.map((name) => (
          <section class="chapter" key={name}>
            <h2>{name || 'Other recipes'}</h2>
            <ul>
              {found.filter((r) => r.category.trim() === name).map((r) => (
                <li key={r.id}>
                  <a href={linkTo('recipe', r.id)}>
                    <span>{r.title}</span>
                    {waiting(r) > 0 && <span class="flag">{waiting(r)} to check</span>}
                  </a>
                </li>
              ))}
            </ul>
          </section>
        ))}
        {!found.length && <p>No recipe has “{wanted}” in it.</p>}
      </div>
      <div class="keep row split">
        <p>Your recipes are kept on this device only.</p>
        <div class="row">
          <button class="btn" onClick={onSaveCopy}>Save a copy</button>
          {open}
        </div>
      </div>
    </>
  )
}
