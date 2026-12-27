# worker.js

Runs pdf.js in the background. Only background.js talks to it.

## Rules and pitfalls

- Every task in pdf.js takes the function for its progress last.
