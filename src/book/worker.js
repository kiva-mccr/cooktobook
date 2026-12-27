// Notes: worker.js.md
import { FontProblem } from './own-fonts.js'
import * as tasks from './pdf.js'

addEventListener('message', async ({ data: { id, task, args } }) => {
  try {
    postMessage({ id, result: await tasks[task](...args, (share) => postMessage({ id, share })), size: tasks.memoryUsed() })
  } catch (error) {
    postMessage({ id, wrong: String(error?.message ?? error), font: error instanceof FontProblem })
  }
})
