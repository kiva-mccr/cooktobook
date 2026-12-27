# checker.jsx

Shows how each ingredient line was read, and lets the user correct it.

## Rules and pitfalls

- Nothing is saved until "Save recipe", picked matches included.
- Each kind of part has its own colour and its own icon, or its own kind of underline, so the marks never rely on colour alone.
- Lines that need an answer come first and stay there once answered, so that nothing jumps away under a finger. The others are folded, unless there is no question. A folded line never needs an answer.
- Reading also stands inside the form of lines.jsx, so it has no form of its own, and its buttons say that they do not submit.
