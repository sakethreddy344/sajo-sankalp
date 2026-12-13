import { useEffect, useState } from 'react'
import App from './App.jsx'

function AppEntry() {
  const [showLaunchScreen, setShowLaunchScreen] = useState(true)

  useEffect(() => {
    const timeoutId = window.setTimeout(() => setShowLaunchScreen(false), 4500)
    return () => window.clearTimeout(timeoutId)
  }, [])

  return (
    <>
      <App />
      {showLaunchScreen && <div className="launch-screen" role="status" aria-label="Opening Sajo-Sankalp">
        <img src="/sajo-sankalp-mark.svg" alt="" />
        <p>“Plan with purpose. Save with intention. Grow one day at a time.”</p>
        <span className="launch-progress" aria-hidden="true" />
      </div>}
    </>
  )
}

export default AppEntry
