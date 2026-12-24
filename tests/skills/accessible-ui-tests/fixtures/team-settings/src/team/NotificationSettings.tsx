import { useState } from 'react'

export function NotificationSettings() {
  const [weekly, setWeekly] = useState(false)

  return (
    <div className="settings">
      <div className="setting-row">
        <span>Weekly summary</span>
        <div className={weekly ? 'toggle on' : 'toggle'} onClick={() => setWeekly(!weekly)}>
          <div className="knob" />
        </div>
      </div>
    </div>
  )
}
