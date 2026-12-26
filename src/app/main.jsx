// Purpose: starts the app.
import '@fontsource/bitter/latin-400.css'
import '@fontsource/bitter/latin-600.css'
import '@fontsource/source-sans-3/latin-400.css'
import '@fontsource/source-sans-3/latin-400-italic.css'
import '@fontsource/source-sans-3/latin-500.css'
import '@fontsource/source-sans-3/latin-600.css'
import './app.css'
import { render } from 'preact'
import { App } from './app.jsx'

render(<App />, document.getElementById('app'))
