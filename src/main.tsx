import { render } from 'preact'
import './theme.css'
import './index.css'
import { App } from './app.tsx'
import { readHandTestOptions, startPretendTextSize } from './devHandTest.ts'
import { watchForKeyboard } from './keyboard.ts'
import { followPhoneTextSize, setPageBase } from './textSize.ts'

watchForKeyboard(window, document.documentElement.classList)
// The text size, before the first screen. DEV ONLY (npm run dev): a pretend one. Never in the published app.
const isPretend = import.meta.env.DEV && startPretendTextSize(readHandTestOptions(window.location.search), document, setPageBase)
if (!isPretend) followPhoneTextSize(navigator)
render(<App />, document.getElementById('app')!)
