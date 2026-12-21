import { useState } from 'react'

export type Member = { id: string; name: string }

export function MemberList({ members }: { members: Member[] }) {
  const [shown, setShown] = useState(members)

  return (
    <div className="members">
      <div className="title">Members</div>
      {shown.map((member) => (
        <div key={member.id} className="member-row">
          <span>{member.name}</span>
          <span className="icon-remove" onClick={() => setShown(shown.filter((other) => other.id !== member.id))}>
            ×
          </span>
        </div>
      ))}
    </div>
  )
}
