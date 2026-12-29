import { render } from 'preact'
import './theme.css'
import './index.css'
import { App } from './app.tsx'
import { watchForKeyboard } from './keyboard.ts'

watchForKeyboard(window, document.documentElement.classList)
render(<App />, document.getElementById('app')!)
