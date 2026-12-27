// Notes: style.jsx.md
import { useEffect, useRef, useState } from 'preact/hooks'
import { familyOf } from '../book/background.js'
import { addFont, FontProblem, isVariable } from '../book/own-fonts.js'
import { black, readable } from '../book/style.js'
import { readAnswer, request } from './ask-ai.js'
import { Choice } from './choice.jsx'
import { Sample } from './sample.jsx'
import { UnitChoice } from './units.jsx'

const rows = {
  letters: ['Lettering', { clear: 'Clear', classic: 'Classic', sturdy: 'Sturdy', old: 'Old style', warm: 'Warm', typed: 'Typewriter' }],
  size: ['Text size', { small: 'Small', medium: 'Medium', large: 'Large' }],
  title: ['Title', { left: 'On the left', centered: 'Centered' }],
  steps: ['Step numbers', { circles: 'In circles', plain: 'Plain' }],
  weights: ['Print weights', { bold: 'Bold', brackets: 'In brackets' }],
}
const colors = { [black]: 'Black', '#9b2d1f': 'Brick', '#2f5d3a': 'Green', '#1f3a68': 'Navy', '#6b2a55': 'Plum', '#6a4420': 'Brown' }

function AskAi({ onFound }) {
  const [wish, setWish] = useState('')
  const [answer, setAnswer] = useState('')
  const [copied, setCopied] = useState('Copy the request')
  const [wrong, setWrong] = useState('')
  const text = useRef()
  const box = useRef()
  async function copy() {
    try {
      await navigator.clipboard.writeText(request(wish))
      setCopied('Copied')
    } catch {
      getSelection().selectAllChildren(text.current)
      setCopied('Selected. Copy it from here')
    }
  }
  function use() {
    const { found, name, text } = readAnswer(answer)
    setWrong(found ? '' : text)
    if (!found) return
    setAnswer('')
    box.current.open = false
    onFound(found, name, text)
  }
  return (
    <details class="more" ref={box}>
      <summary>
        Let an AI choose<small>Use any AI you already have. Nothing is sent from here.</small>
      </summary>
      <div class="form">
        <label class="field">
          1. Say what you would like
          <input
            type="text"
            placeholder="Like my grandmother’s 1950s cookbook"
            value={wish}
            onInput={(e) => (setWish(e.target.value), setCopied('Copy the request'))}
          />
        </label>
        <div class="field">
          2. Copy this and paste it to your AI
          <pre ref={text}>{request(wish)}</pre>
          <div class="row">
            <button class="btn" onClick={copy}>
              {copied}
            </button>
          </div>
        </div>
        <label class="field">
          3. Paste its answer here
          <textarea rows={4} value={answer} onInput={(e) => setAnswer(e.target.value)} />
        </label>
        {wrong && (
          <p class="wrong" role="alert">
            {wrong}
          </p>
        )}
        <div class="row">
          <button class="btn" disabled={!answer.trim()} onClick={use}>
            Use this answer
          </button>
        </div>
      </div>
    </details>
  )
}

function OwnFont({ font, onChange, onBusy }) {
  const [state, setState] = useState('') // what is wrong, or that it is being read
  async function add(e) {
    const files = [...e.target.files]
    e.target.value = ''
    if (!files.length) return
    setState('Reading the font…')
    onBusy(true)
    try {
      const bytes = await Promise.all(files.map(async (file) => new Uint8Array(await file.arrayBuffer())))
      const family = await familyOf(bytes)
      onChange({ name: family, family, files: await Promise.all(bytes.map(addFont)), for: font?.for ?? 'titles' })
      setState(
        bytes.length === 1 && isVariable(bytes[0])
          ? 'This file holds several weights, and the book uses only its first. For real bold, add the separate files, often in a folder called “static”.'
          : '',
      )
    } catch (error) {
      setState(error instanceof FontProblem ? error.message : 'The font could not be added. The device may be full or offline. Try again.')
    }
    onBusy(false)
  }
  return (
    <div class="field">
      Your own font
      {font && (
        <Choice
          label={`Use ${font.name} for`}
          options={{ titles: 'Titles', all: 'Everything' }}
          value={font.for}
          onChange={(where) => onChange({ ...font, for: where })}
        />
      )}
      <div class="row">
        {font && <strong>{font.name}</strong>}
        <label class="btn">
          {font ? 'Choose another' : 'Add a font file'}
          <input type="file" multiple accept=".ttf,.otf,font/ttf,font/otf" onChange={add} />
        </label>
        {font && (
          <button class="btn plain" onClick={() => onChange(undefined)}>
            Remove
          </button>
        )}
      </div>
      <small role="status">
        {state ||
          'A .ttf or .otf file. Pick its bold and italic files at the same time, if it has them. It stays on your devices, in your backups and, if you sync there, in your Dropbox.'}
      </small>
    </div>
  )
}

/** `start` is the style as it is now, `was` whether it is saved already, and `kinds` for UnitChoice. */
export function StyleMaker({ start, was, kinds, page, onType, onSave, onDelete }) {
  const [style, setStyle] = useState(start)
  const [said, setSaid] = useState('')
  const [busy, setBusy] = useState(false)
  const latest = useRef(start)
  const open = useRef(true)
  useEffect(() => () => (open.current = false), [])
  function change(parts) {
    if (!open.current) return // A font was still being read.
    const next = { ...latest.current, ...parts }
    if (!next.font) delete next.font
    latest.current = next
    setStyle(next)
    onType(next)
  }
  function found(parts, name, text) {
    // A font for everything would hide the lettering that was just chosen.
    change({ ...parts, ...(name && { name }), ...(parts.letters && latest.current.font?.for === 'all' && { font: undefined }) })
    setSaid(text)
  }
  function pick(color) {
    const dark = readable(color)
    change({ color: dark })
    setSaid(dark === color ? '' : 'That color was too pale to read on paper, so it is darker here.')
  }
  const own = !Object.hasOwn(colors, style.color)
  return (
    <>
      <h1>{was ? 'Change this style' : 'Make your own style'}</h1>
      <div class="make styling">
        <div class="form">
          <AskAi onFound={found} />
          <div role="status">{said && <p class="said">{said}</p>}</div>
          <label class="field">
            Name
            <input type="text" maxLength={40} value={style.name} onInput={(e) => change({ name: e.target.value })} />
          </label>
          {Object.entries(rows).flatMap(([part, [label, options]]) => [
            <div class="field" key={part}>
              {label}
              <Choice label={label} options={options} value={style[part]} onChange={(value) => change({ [part]: value })} />
            </div>,
            part === 'letters' && <OwnFont key="font" font={style.font} onChange={(font) => change({ font })} onBusy={setBusy} />,
          ])}
          <div class="field">
            Color of titles and lines
            <div class="choices colors" role="group" aria-label="Color of titles and lines">
              {Object.entries(colors).map(([color, name]) => (
                <label key={color}>
                  <input type="radio" name="color" checked={style.color === color} onChange={() => (change({ color }), setSaid(''))} />
                  <span style={{ '--color': color }}>{name}</span>
                </label>
              ))}
              <label class={own && 'on'}>
                <input type="color" value={style.color} onChange={(e) => pick(e.target.value)} />
                <span style={{ '--color': own ? style.color : 'transparent' }}>Your own</span>
              </label>
            </div>
            <small>Recipe text and warnings always print in black.</small>
          </div>
          <UnitChoice kinds={kinds} units={style.units} onChange={(units) => change({ units })} />
          {was && (
            <div class="row">
              <button class="btn stop" onClick={onDelete}>
                Delete this style
              </button>
            </div>
          )}
        </div>
        <figure>
          <Sample {...page} style={style} units={style.units} />
          <figcaption class="soft">A sample page in this style.</figcaption>
        </figure>
      </div>
      <div class="bar row">
        <button class="btn go" disabled={busy} onClick={() => onSave(latest.current)}>
          Save style
        </button>
        {was && <small>A binder you already printed stays in its old style until you print it all again.</small>}
      </div>
    </>
  )
}
