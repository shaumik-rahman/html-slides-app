import { createRoot } from 'react-dom/client'
import './fonts'
import './app.css'
import { App } from './App'
import { oneTouch } from './touch'
import { NotesWindow } from './stage/Notes'
import { keepOffline } from './update'

oneTouch()
const notes = new URLSearchParams(location.search).get('notes')
createRoot(document.getElementById('app')!).render(notes ? <NotesWindow name={notes} /> : <App />)
keepOffline()
