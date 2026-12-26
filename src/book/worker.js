// Purpose: runs pdf.js in the background. Only background.js talks to it.
//
// Rules and pitfalls:
// - Every task in pdf.js takes the function for its progress last.
import { FontProblem } from './own-fonts.js'
import * as tasks from './pdf.js'

addEventListener('message', async ({ data: { id, task, args } }) => {
  try {
    postMessage({ id, result: await tasks[task](...args, (share) => postMessage({ id, share })), size: tasks.memoryUsed() })
  } catch (error) {
    postMessage({ id, wrong: String(error?.message ?? error), font: error instanceof FontProblem })
  }
})
