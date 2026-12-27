import { createRoot } from 'react-dom/client'
import { App } from './App'
import './style.css'

// Text is measured to size each bubble, so the fonts load first. If one fails, the app still starts.
const fonts = ['400 17px Body', '600 23px Body', 'italic 400 17px Body', '600 23px Serif', '600 23px Friendly', '400 25px Hand'].map(f => document.fonts.load(f))
await Promise.race([Promise.allSettled(fonts), new Promise(r => setTimeout(r, 3000))])
createRoot(document.getElementById('root')!).render(<App />)
