// Purpose: makes the worker file of PaddleOCR.js also say how sure it is of each
// letter. The library works that out, but only gives an average for the line.
//
// Rules and pitfalls:
// - This changes a copy of the library's file while the site is built, by exact
//   text. After an update of the library it may not fit. Then the build stops here.
// - `sure` is from 0 to 1, `steps` is where the letter is, as a share of the
//   width that was read.
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'

const changes = [
  ['  const probs = [];\n  for (let step = 0; step < timeSteps', '  const probs = [];\n  const steps = [];\n  for (let step = 0; step < timeSteps'],
  ['        probs.push(maxVal);\n', '        probs.push(maxVal);\n        steps.push((step + 0.5) / timeSteps);\n'],
  ['  return { text, score };\n}\nfunction postprocess', '  return { text, score, sure: probs, steps };\n}\nfunction postprocess'],
  ['return decoded.map(({ text, score }) => ({ text, score }));', 'return decoded.map(({ text, score, sure, steps }) => ({ text, score, sure, steps }));'],
  ['                  score: rec.score\n', '                  score: rec.score,\n                  sure: rec.sure,\n                  steps: rec.steps\n'],
]

export function changed(code) {
  for (const [from, to] of changes) {
    if (code.split(from).length !== 2) throw new Error('reader-worker.js does not fit this version of PaddleOCR.js.')
    code = code.replace(from, () => to)
  }
  return code
}

/** Writes the changed copy and returns where it is. */
export function makeWorker() {
  const from = new URL('node_modules/@paddleocr/paddleocr-js/dist/assets/', import.meta.url)
  const folder = new URL('node_modules/.reader/', import.meta.url)
  const code = changed(readFileSync(new URL(readdirSync(from).find((name) => /^worker-entry.*\.js$/.test(name)), from), 'utf8'))
  mkdirSync(folder, { recursive: true })
  const file = new URL('worker-entry-sure.js', folder)
  if (!existsSync(file) || readFileSync(file, 'utf8') !== code) {
    // In one go, for another build may be reading it.
    const half = new URL(`${process.pid}.js`, folder)
    writeFileSync(half, code)
    renameSync(half, file)
  }
  return file
}
