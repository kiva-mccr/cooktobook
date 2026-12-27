# services.js

The online storage services that recipes can be kept in.

## Rules and pitfalls

- A service shows up when the site is built with its id, so without any id nothing is said about online storage. The ids are public. Never add a secret.
- Each service is an object with the same functions, listed below, so that exchange.js and sync.jsx need not know which one it is.

## What every service has

- `pass()`: what lets us in without asking, or null.
- `keep(pass)`: remembers it, or forgets it with null.
- `prepare()`: loads what `signIn()` needs.
- `signIn({ account, choose, then })`: asks the user, straight from a tap. Gives a pass, null when they said no, or `leaving` when the page goes to the service.
- `back(query)`: after `leaving`, with what is in the address when the page opens again. Gives `{ pass, then }`, or null if it is not for us.
- `leave(pass)`: ends the permission, if the service can.
- `account(pass)`: the address of the account.
- `read(pass, known)`: `{ file, values }`, or null without a file. `known` is the file of last time, `values` the rows of each tab.
- `make(pass)`: makes an empty file.
- `write(pass, found, values)`: writes all tabs or nothing, where `found` is what `read()` gave. Throws `Overtaken` if it can tell that the file has changed since.
- `link(file)`: where the user can open it.

## `fonts`, for services that keep font files too

- `list(pass)`: the files, as `{ hash, at }`.
- `read(pass, hash)`: the bytes, or null when it is gone.
- `write(pass, hash, bytes)` and `remove(pass, hash)`.

## `sharing`, for services where a friend can read a file without an account

- `make(pass, name, text)`: `{ file, url }` of a new file that anyone with the link can read.
- `write(pass, file, text)`: replaces the text. False when the file is gone.
- `stop(pass, { file, url })`: ends the link and deletes the file.
- `list(pass)`: the shared files, as `{ file, name, hash, at }`.
- `hash(text)`: what `hash` is for a file with this text.
