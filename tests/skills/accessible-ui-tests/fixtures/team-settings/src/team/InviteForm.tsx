import { useState } from 'react'

export function InviteForm({ onInvite }: { onInvite: (email: string) => void }) {
  const [email, setEmail] = useState('')
  const [error, setError] = useState('')

  const submit = () => {
    if (!email.includes('@')) {
      setError('Enter a valid email address')
      return
    }
    setError('')
    onInvite(email)
  }

  return (
    <div className="invite">
      <input className="invite-input" placeholder="Email" value={email} onChange={(event) => setEmail(event.target.value)} />
      <div className="btn" onClick={submit}>
        Invite
      </div>
      {error && <div className="red">{error}</div>}
    </div>
  )
}
