import { StrictMode, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import Calculator from './Calculator'
import Gallery from './Gallery'
import Viewer from './Viewer'

// Hash routing: the API serves dist/ as static files, so no SPA fallback is needed.
function App() {
  const [hash, setHash] = useState(location.hash)
  useEffect(() => {
    const onChange = () => setHash(location.hash)
    addEventListener('hashchange', onChange)
    return () => removeEventListener('hashchange', onChange)
  }, [])
  const id = hash.match(/^#\/modelo\/([\w-]+)$/)?.[1]
  if (hash === '#/calculator') return <Calculator />
  return id ? <Viewer id={id} /> : <Gallery />
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
