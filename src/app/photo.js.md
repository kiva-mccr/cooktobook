# photo.js

Reads the text in a photo of a printed recipe, on this device.

## Rules and pitfalls

- The photo never leaves the device. PaddleOCR.js would load its parts from other sites, so all of them are named here: the two models are in public/reader, the program that runs them comes from onnxruntime-web.
- onnxruntime-web must be the version that PaddleOCR.js was built with, now 1.24.3. Look for "onnxruntime-web@" in its files before updating either.
- The reader drops a line that fills its box badly, without a word. So pages are made flat first (flatten.js), and it is told to be less strict.
- Shrink the photo first, and read one line at a time. At full size a page takes 2 GB of memory. The second look needs the full size.
- The reader does turn a sideways line, but only one way, and not one that is upside down. So the photo is turned and read again. See turnOf().
- Browsers keep the models for good. A new model needs a new file name.
- What is shown is corrected in shape and light. originals says where each spot was in the photo itself, so a step that moves pixels must add itself there.
- All is loaded for the first photo only (about 40 MB) and stopped after each, because phones close pages that hold on to so much memory.
