# background.js

Asks the background worker for PDFs and pages, so the screen never freezes meanwhile. The app goes through here, never straight to pdf.js.

## Rules and pitfalls

- There is one worker, because each holds the whole typesetter in memory. It does one thing after the other.
- Typst keeps what it made and never gives memory back: a book of 120 recipes takes about 300 MB more each time it is made again, up to a crash at 4 GB. So a worker that has grown too far is replaced, but only between requests. Pages are made again and again, so there the limit is low. A PDF is mostly made right after its pages, and is only quick in the same worker.
- After a failure the worker is thrown away too, because what broke may have broken the typesetter. Only that request fails, the others start again in a new worker. A font problem is only about that font, so there the worker stays.
- An error loses its class on the way here, so a FontProblem is made again.
- The wait for the offline part is here, because a worker cannot see it, and is only covered by it when it starts later.
- `stopPages` throws the worker away too, because Typst cannot be stopped halfway. Pages asked for then never arrive, so only a screen that closes may call it.
