// Purpose: the look of the book. The only template: every style, paper size and
// binding goes through it. It prints what pages.js wrote to book.json.
//
// Rules and pitfalls:
// - What differs between styles is a setting in src/book/styles, never a copy
//   of this file.
// - Recipe text and notes always print in black; only titles, headings, lines and
//   step numbers take the style's color. Note kinds differ by shape and label.
// - Text from recipes arrives as strings, so "#" or "*" in a recipe is harmless.
//   Never pass it to eval().
// - The book fonts have no thirds or eighths, so all fractions are built here.
// - A block with `breakable: false` that is taller than a page loses its end.
//   Use `keep-together` for anything a cook can type at length.
// - A PDF may hold only some sheets. Link to a recipe through `linked`, because
//   Typst stops at a link to a page that is not there.
// - A recipe in Hebrew or Arabic (`rtl`) runs from the right. Use `start`, never
//   `left`, for what must turn around with it. Everything
//   a cook typed goes through `run`, or its parts can be printed in a wrong order.

#let data = json("/book.json")
#let opt = data.settings
#let s = data.style
#let bound = opt.binding == "bound"

#let ink = luma(10%)
#let soft = luma(33%)
#let size = s.size * 1pt
#let tint = if s.color == none { ink } else { rgb(s.color) }
#let rule = s.rule * 1pt + ink
#let tinted-rule = s.rule * 1pt + tint
#let title-font = (s.titleFont, "IBM Plex Sans")
#let big = text.with(font: title-font, weight: s.titleWeight, fill: tint)
#let placed(body) = if s.centered { align(center, body) } else { body }
#let label-font = (s.label, "IBM Plex Sans")
#let body-font = (s.body, "IBM Plex Sans")
#let reading-width = 435pt

#set document(title: opt.title)
#set text(font: body-font, size: size, fill: ink, lang: "en", region: "us", hyphenate: false)
#set par(leading: 0.68em, spacing: 0.68em)
#set strong(delta: 0)
#show strong: set text(weight: s.bold)

#let signs = (
  "½": "12", "⅓": "13", "⅔": "23", "¼": "14", "¾": "34", "⅕": "15", "⅖": "25", "⅗": "35", "⅘": "45",
  "⅙": "16", "⅚": "56", "⅛": "18", "⅜": "38", "⅝": "58", "⅞": "78",
)
#let fraction(sign) = {
  let (top, bottom) = signs.at(sign).clusters()
  let small = text.with(size: 0.72em)
  box[#small(baseline: -0.4em, top)#h(-0.05em)⁄#h(-0.05em)#small(baseline: 0.02em, bottom)]
}
// The tiny space keeps "1½" from being copied out of the PDF as "11⁄2".
#show regex("\d?[½⅓⅔¼¾⅕⅖⅗⅘⅙⅚⅛⅜⅝⅞]"): it => {
  let parts = it.text.clusters()
  let whole = {
    if parts.len() == 2 [#parts.first()#text(size: 0.6em)[~]#h(-0.1em)]
    fraction(parts.last())
  }
  // In Hebrew and Arabic too, numbers run from the left.
  if data.rightToLeft { box({ set text(dir: ltr); whole }) } else { whole }
}

// Emoji are taller than letters, and would push the lines apart.
#show: doc => if data.emoji {
  show regex("[\p{Extended_Pictographic}\p{Regional_Indicator}--[\x{00}-\x{ff}\x{2122}]][\p{Extended_Pictographic}\p{Regional_Indicator}\p{Emoji_Modifier}\x{200d}\x{fe0f}]*"): set text(top-edge: 0.7em, bottom-edge: "baseline")
  // Of "1️⃣" the book fonts have only the 1.
  show regex("[0-9#*]\x{fe0f}?\x{20e3}"): set text(font: "Noto Emoji", top-edge: 0.7em, bottom-edge: "baseline")
  doc
} else { doc }

// What was worked out, such as °C, is between two signs (see engine/metric.js).
#show regex("\u{e000}[^\u{e001}]*\u{e001}"): it => {
  let made = it.text.slice(3, -3)
  box(if s.grams == "bold" { strong(made) } else { made }) // never "2.5-" and "cm" on two lines
}

// What a cook typed, kept apart from the words and numbers around it by invisible
// signs, and running the way most of its letters do. `body` is how it looks.
// The signs are tiny to keep them out of the letter beside them, or searching the
// PDF for that word finds nothing.
#let hidden(sign) = text(size: 0.1pt, sign)
#let run(typed, body: none) = {
  let body = if body == none { typed } else { body }
  if not data.rightToLeft { return body }
  let turned = typed.matches(regex("[\x{0590}-\x{06ff}\x{0750}-\x{077f}\x{fb1d}-\x{fdff}\x{fe70}-\x{fefc}]")).len() > typed.matches(regex("\p{Latin}")).len()
  [#hidden(if turned { "\u{2067}" } else { "\u{2066}" })#body#hidden("\u{2069}")]
}
#let is-turned(r) = r.at("rtl", default: false)

#let label(body, fill: ink, size: s.labelSize * 1pt) = text(font: label-font, size: size, weight: s.bold, tracking: s.labelSpacing * 1em, fill: fill, upper(body))
// Text that is certain to take only a few lines. Many line breaks can be typed.
#let is-short(text, most) = text.len() < most and not text.contains(regex("[\n\r\u{b}\u{c}\u{85}\u{2028}\u{2029}]"))
// Measuring takes time, so say when the body is `short`.
#let keep-together(width: 100%, above: auto, below: auto, sticky: false, short: false, body, ..box) = block(width: width, above: above, below: below, sticky: sticky, if short { block(width: 100%, breakable: false, body, ..box) } else { layout(area => {
  let long = measure(block(width: area.width, body)).height > 350pt
  block(width: 100%, breakable: long, body, ..box)
}) })

// Notes

#let warning-sign = box(baseline: 12%, height: 0.95em, width: 1.05em, {
  place(polygon(stroke: 1.1pt + ink, (50%, 4%), (98%, 94%), (2%, 94%)))
  place(center, dy: 0.32em, line(angle: 90deg, length: 0.26em, stroke: 1.1pt + ink))
  place(center, dy: 0.7em, circle(radius: 0.055em, fill: ink))
})
#let named(name, body) = [#label(name, size: s.labelSize * 1pt - 0.75pt) #h(0.2em) #body]
#let note(n) = {
  set text(size: s.noteSize * 1pt)
  if n.kind == "story" { text(style: "italic", fill: luma(20%), run(n.text)) }
  if n.kind == "tip" { named("Tip", run(n.text)) }
  if n.kind == "warning" {
    keep-together(stroke: rule, inset: (x: 7.5pt, y: 6pt),
      grid(columns: (auto, 1fr), gutter: 7pt, warning-sign, named("Warning", run(n.text))))
  }
}
// What changes in the oven for a batch, under the baking step.
#let baking(b) = {
  set text(size: s.noteSize * 1pt)
  block(width: 100%, breakable: false, stroke: rule, inset: (x: 7.5pt, y: 6pt), {
    strong(b.title)
    if "text" in b { [ #b.text] } else {
      block(above: 0.6em, grid(columns: (auto, 1fr), column-gutter: 10pt, row-gutter: 0.8em, ..b.rows.map(((name, said)) => (label(name, size: s.labelSize * 1pt - 0.75pt) + box(width: 0pt, hide[x]), said)).flatten()))
    }
  })
}
#let baking-on(r, id) = { let b = r.at("baking", default: none); if b != none and b.on == id { b } }
#let notes-on(r, id) = r.notes.filter(n => n.on == id)

// Page numbers, footer, and the name on a continued page

#let recipes = data.chapters.map(c => c.recipes.map(r => (r.id, (..r, chapter: c.name)))).flatten().chunks(2).to-dict()
#let anchor(id) = std.label("recipe " + id)
// Each recipe, and each other section, leaves a mark: the recipe's id or none.
#let mark(id) = [#metadata(id) <start>]
// A function without arguments, so that Typst works it out once, not on every page.
#let starts() = query(<start>).map(m => (value: m.value, page: m.location().page()))
#let current(page) = starts().filter(m => m.page <= page).at(-1, default: none)

#set page(
  paper: opt.paper,
  margin: (x: 0.75in, top: 0.7in, bottom: 0.95in),
  header: context {
    let start = current(here().page())
    if start == none or start.value == none or start.page == here().page() { return }
    set text(dir: ltr)
    place(bottom + left, dy: 2pt, text(font: label-font, size: 10pt)[#strong(run(recipes.at(start.value).title)), continued])
  },
  footer-descent: 0.28in,
  footer: context {
    let start = current(here().page())
    if start == none { return }
    set text(font: label-font, size: 9.5pt, fill: luma(20%))
    let number = if bound { str(here().page()) }
    if start.value == none { return align(right, number) }
    let r = recipes.at(start.value)
    set text(dir: ltr)
    block(width: 100%, stroke: (top: 0.75pt + ink), inset: (top: 6pt),
      grid(columns: if bound { (1fr, auto, 1fr) } else { (auto, 0pt, 1fr) }, column-gutter: 12pt, run(r.chapter), number, align(right, run(r.title))))
  },
)

// Where to find a recipe: its page, or its chapter in a binder.
#let place-of(id) = if bound { context str(locate(anchor(id)).page()) } else { recipes.at(id).chapter }
#let linked(id, body) = if id != none and recipes.at(id).print { link(anchor(id), body) } else { body }
#let entry(id, title, place: true) = linked(id, block(width: 100%, below: 0.85em, {
  run(title)
  if place [ #box(width: 1fr, inset: (x: 4pt), repeat(gap: 3pt, text(fill: soft)[.])) #place-of(id)]
}))

// A recipe

#let heading-line(body, air) = block(above: 1.9em * air, below: 0.95em * air, sticky: true, label(body, fill: tint))
#let section-line(name, air) = if name != "" { block(above: 1.1em * air, below: 0.75em * air, sticky: true, strong(run(name))) }

#let line-text(i) = {
  // Alone it takes the place of the amount: "240 g flour".
  let alone = i.at("alone", default: false)
  let grams = if i.grams != none {
    let weight = i.grams.replace(" ", "\u{a0}")
    if alone [#if i.before != "" and not i.before.ends-with("(") [ ]#if s.grams == "bold" { strong(weight) } else { weight }]
    else if s.grams == "bold" [ #strong(weight)] else [ (#weight)]
  }
  run(i.before + i.after, body: i.before + grams + i.after)
}
// What can be used instead, or the recipe to make it with.
#let swap(w) = {
  set text(size: s.noteSize * 1pt)
  if "make" in w {
    let to = w.at("to", default: none)
    let place = if to == none { none } else if bound [, page #place-of(to)] else if "chapter" in w [, in #run(w.chapter)]
    named("Make it", linked(to, run(w.make) + place))
  } else {
    named("Or", w.lines.map(line-text).join(" + "))
    for flag in w.lines.map(i => i.at("flag", default: "")).filter(f => f != "") { block(above: 0.5em, named("Check", run(flag))) }
  }
}
#let ingredient(r, i, air) = {
  let notes = notes-on(r, i.id)
  let swaps = i.at("swaps", default: ())
  let flag = i.at("flag", default: "")
  let indent = if is-turned(r) { (right: 0.9em) } else { (left: 0.9em) }
  keep-together(below: 0.68em * air, short: notes.len() == 0 and swaps.len() == 0 and is-short(i.before + i.after + flag, 200), {
    par(hanging-indent: 0.9em, line-text(i))
    // Only a line or a step of a scaled batch can have a flag.
    if flag != "" { block(above: 0.5em, inset: indent, text(size: s.noteSize * 1pt, named("Check", run(flag)))) }
    for w in swaps { block(above: 0.5em, inset: indent, swap(w)) }
    for n in notes { block(above: 0.5em, inset: indent, note(n)) }
  })
}
// Two columns of about equal height, filled down the first one first.
#let two-columns(items, air) = layout(area => {
  let gap = 30pt
  let width = (area.width - gap) / 2
  let heights = items.map(i => measure(block(width: width, i)).height + 0.68 * size * air)
  let half = heights.sum(default: 0pt) / 2
  let (cut, filled) = (0, 0pt)
  while cut < items.len() and filled + heights.at(cut) / 2 < half + 1pt {
    filled += heights.at(cut)
    cut += 1
  }
  grid(columns: (width, width), gutter: gap, items.slice(0, cut).join(), items.slice(cut).join())
})

#let step-number(n) = if s.steps == "circles" {
  box(height: 0.7em, width: 1.3em, place(top + start, dy: -0.3em, circle(radius: 0.64em, fill: tint, inset: 0pt,
    align(center + horizon, text(fill: white, size: 0.78em, weight: s.bold, str(n))))))
} else if s.color == none [#n.] else { text(fill: tint, strong[#n.]) }

// In letters. A line break counts as a whole line, and a Chinese one is twice as wide.
#let length(text) = text.codepoints().len() + text.matches(regex("[\x{2e80}-\x{ffef}]")).len() + 70 * text.matches("\n").len()

// The end of a recipe should not be a lone line on the next page. So the last two
// steps or notes stay together, and "From" stays with what is above it. This
// gives the numbers of those that must stay with what follows. Never a long one:
// Typst moves it whole, which leaves a page nearly empty.
#let stays(texts, source) = {
  let last = texts.len()
  ()
  if last > 0 and source != "" and length(texts.at(-1)) < 800 { (last,) }
  if last > 1 and length(texts.at(-2)) + length(texts.at(-1)) < 500 { (last - 1,) }
}

// About how much of a page a recipe takes, going by its number of letters.
#let rough-share(r, height) = {
  let line = reading-width / (size * 0.5) // letters
  let texts = (r.intro, ..r.steps.map(s => s.text), ..r.notes.map(n => n.text))
  let half-lines = r.ingredients.map(i => calc.max(1, length(i.before + i.after) / line * 2 + 0.2) + 2 * i.at("swaps", default: ()).len())
  let sections = (..r.ingredients, ..r.steps).map(row => row.section).dedup().len()
  let lines = 9 + 2 * sections + half-lines.sum(default: 0) / 2 + texts.map(t => calc.max(1, length(t) / line + 0.3) + 0.4).sum()
  lines * 1.2 * size / height
}

// `air` is the share of the usual gaps between lines, steps and headings.
#let recipe-body(r, chapter, air) = {
  if chapter != "" { placed(block(below: 1em * air, label(run(chapter), fill: soft))) }
  placed(block(below: 1.15em * air, big(size: s.titleSize * 1pt, par(leading: 0.4em, run(r.title)))))
  if r.intro != "" { placed(block(below: 1em * air, text(style: if s.introItalic { "italic" } else { "normal" }, run(r.intro)))) }
  block(width: 100%, above: 1em * air, below: 0pt, stroke: (top: tinted-rule, bottom: if s.ruleBelow and r.facts.len() > 0 { tinted-rule }), inset: (y: 7.5pt),
    placed(text(font: label-font, size: s.stripSize * 1pt, r.facts.map(((name, value)) => box[#strong(name) #run(value)]).join([ #h(14pt) ]))))

  if opt.batch != none {
    block(above: 1em, width: 100%, stroke: rule, inset: (x: 7.5pt, y: 6pt), text(size: s.noteSize * 1pt)[#run(opt.batch.name + opt.batch.note, body: [#strong[#opt.batch.name.] #opt.batch.note])])
  }
  for n in notes-on(r, "top") { keep-together(width: reading-width, above: 1em, below: 0.5em, note(n)) }
  if r.ingredients.len() > 0 { heading-line("Ingredients", air) }
  // A section name used twice stays in both places.
  let groups = ()
  for i in r.ingredients {
    if groups.len() > 0 and groups.last().first().section == i.section { groups.last().push(i) } else { groups.push((i,)) }
  }
  for lines in groups {
    section-line(lines.first().section, air)
    two-columns(lines.map(i => ingredient(r, i, air)), air)
  }

  let notes = notes-on(r, none)
  let written(step) = step.text + step.at("flag", default: "") + (if baking-on(r, step.id) != none { "\n" * 6 }) + notes-on(r, step.id).map(n => "\n" + n.text).join("")
  let step-stays = if notes.len() > 0 { () } else { stays(r.steps.map(written), r.source) }
  if r.steps.len() > 0 { heading-line("Method", air) }
  let section = ""
  for (n, step) in r.steps.enumerate(start: 1) {
    if step.section != section { section-line(step.section, air) }
    section = step.section
    let notes = notes-on(r, step.id)
    let oven = baking-on(r, step.id)
    let flag = step.at("flag", default: "")
    keep-together(width: reading-width, below: 1.02em * air, sticky: n in step-stays, short: notes.len() == 0 and oven == none and is-short(step.text + flag, 400),
      grid(columns: (if s.steps == "circles" { 24pt } else { 20pt }, 1fr), step-number(n), {
        run(step.text)
        if flag != "" { block(above: 0.5em, text(size: s.noteSize * 1pt, named("Check", run(flag)))) }
        for n in notes { block(above: 0.68em, note(n)) }
        if oven != none { block(above: 0.68em, baking(oven)) }
      }))
  }

  if notes.len() > 0 { heading-line("Notes", air) }
  let note-stays = stays(notes.map(n => n.text), r.source)
  for (i, n) in notes.enumerate(start: 1) {
    // The heading already says what a tip about the whole recipe is.
    keep-together(width: reading-width, below: 0.8em * air, sticky: i in note-stays, if n.kind == "tip" { run(n.text) } else { note(n) })
  }
  if r.source != "" { block(above: 1.3em * air, text(font: label-font, size: 9.5pt, fill: soft)[From #run(r.source)]) }
}

#let recipe(r, chapter) = {
  pagebreak(weak: true)
  mark(r.id)
  set text(dir: rtl) if is-turned(r)
  [#metadata(none) #anchor(r.id)]
  // Smaller gaps, never smaller text, if that keeps the recipe on one page.
  let body = recipe-body.with(r, chapter)
  layout(area => {
    // Measuring takes time and memory, so only where it can matter.
    let share = rough-share(r, area.height)
    let near = share > 0.82 and share < 1.4
    let fits(air) = measure(block(width: area.width, body(air))).height <= area.height
    body(if not near or fits(1) or not fits(0.8) { 1 } else { (0.95, 0.9, 0.85, 0.8).find(fits) })
  })
}

// The book

#let part(title) = {
  pagebreak(weak: true)
  mark(none)
  placed(block(below: 2.2em, big(size: s.titleSize * 1pt, title)))
}

#if opt.whole { page(margin: 1in, header: none, footer: none)[
  #v(1fr)
  #block(width: 100%, stroke: (top: tinted-rule, bottom: tinted-rule), inset: (y: 26pt), placed({
    big(size: 46pt, par(leading: 0.4em, run(opt.title)))
    if opt.subtitle != "" { block(above: 1.5em, text(size: 15pt, style: if s.introItalic { "italic" } else { "normal" }, run(opt.subtitle))) }
  }))
  #v(1.6fr)
  #text(font: label-font, size: 10pt, opt.date)
] }

#if data.measuring.len() > 0 { part("How to measure") }
#for m in data.measuring {
  block(width: reading-width, below: 1.7em, breakable: false, {
    block(below: 0.8em, label(m.title, fill: tint))
    for t in m.text { par(t) }
  })
}

// In a binder each chapter's list is a sheet of its own, so that a new recipe
// changes only one.
#for (n, c) in data.contents.enumerate() {
  if n == 0 or not bound { part("Contents") }
  if c.name != "" { block(above: 1.9em, below: 1em, sticky: true, label(run(c.name), fill: tint)) }
  for r in c.recipes { entry(r.id, r.title, place: bound) }
}

// The page before a chapter: its name, like the title page, and maybe its recipes.
#let opener(c) = {
  pagebreak(weak: true)
  mark(none)
  let name = block(width: 100%, below: 2.4em, stroke: (top: tinted-rule, bottom: tinted-rule), inset: (y: 22pt),
    // One word wider than the page is made smaller, or its end would be lost.
    layout(area => {
      let widest = calc.max(..c.name.split().map(word => measure(big(size: 40pt, word)).width))
      placed(big(size: 40pt * calc.min(1, area.width / widest), par(leading: 0.4em, run(c.name))))
    }))
  let entries = c.opener.map(r => entry(r.id, r.title, place: bound))
  if entries.len() == 0 [
    #v(1fr)
    #name
    #v(1.6fr)
  ] else if entries.len() <= 20 {
    name
    set text(size: size + 1.5pt)
    entries.join()
  } else {
    name
    // Even columns if they fit on this page. If not, the first is filled before
    // the second, so that the list reads in order on every page.
    layout(area => {
      let width = (area.width - 30pt) / 2
      let half = calc.ceil(entries.len() / 2)
      let halves = (entries.slice(0, half).join(), entries.slice(half).join())
      let tallest = calc.max(..halves.map(h => measure(block(width: width, h)).height))
      if tallest + measure(block(width: area.width, name)).height + 3em.to-absolute() < area.height { grid(columns: (1fr, 1fr), gutter: 30pt, ..halves) }
      else { columns(2, gutter: 30pt, entries.join()) }
    })
  }
}

#for c in data.chapters {
  if c.opener != none { opener(c) }
  for r in c.recipes { if r.print { recipe(r, c.name) } }
}

#if data.titles.len() > 0 { part("Index by title") }
#for id in data.titles { entry(id, recipes.at(id).title) }

// Even an empty list takes some room, and so another page after a full one.
#if data.titles.len() > 0 {
  part("Index by ingredient")
  set text(size: size - 1.5pt)
  columns(2, gutter: 30pt, for i in data.index {
    block(above: 1.1em, below: 0.6em, sticky: true, strong(run(i.name)))
    for id in i.recipes {
      block(below: 0.6em, inset: (left: 0.9em), linked(id, {
        run(recipes.at(id).title)
        if place-of(id) != "" [, #place-of(id)]
      }))
    }
  })
}

// Tells pdf.js on which page each part starts. It prints nothing.
#context [#metadata(starts()) <places>]
