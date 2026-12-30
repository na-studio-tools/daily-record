import { render } from 'preact'
import './theme.css'
import './index.css'
import { App } from './app.tsx'
import { readHandTestOptions, startPretendTextSize } from './devHandTest.ts'
import { watchForKeyboard } from './keyboard.ts'
import { setPageBase } from './textSize.ts'

watchForKeyboard(window, document.documentElement.classList)
// DEV ONLY (npm run dev): a pretend text size, before the first screen. Never in the published app.
if (import.meta.env.DEV) startPretendTextSize(readHandTestOptions(window.location.search), document, setPageBase)
render(<App />, document.getElementById('app')!)
