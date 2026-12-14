import { useEffect, useState, type JSX } from 'react'
import { LogIn, TriangleAlert, User } from 'lucide-react'
import { NumPad } from '../components/NumPad'
import { api, type SessionUser } from '../lib/api'

const PIN_LENGTH = 4

export function Login({ onLogin }: { onLogin: (u: SessionUser) => void }): JSX.Element {
  const [users, setUsers] = useState<{ id: number; name: string; role: string }[]>([])
  const [selected, setSelected] = useState<number | null>(null)
  const [pin, setPin] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    api.listUsers().then((u) => {
      setUsers(u)
      if (u.length === 1) setSelected(u[0].id)
    })
  }, [])

  useEffect(() => {
    if (pin.length !== PIN_LENGTH || selected === null) return
    api
      .verifyPin(selected, pin)
      .then((user) => {
        if (user) onLogin(user)
        else {
          setError('Wrong PIN — try again')
          setPin('')
        }
      })
      .catch((e: Error) => setError(e.message))
  }, [pin, selected, onLogin])

  // Physical keyboard works alongside the on-screen pad.
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (/^[0-9]$/.test(e.key)) setPin((p) => (p.length < PIN_LENGTH ? p + e.key : p))
      else if (e.key === 'Backspace') setPin((p) => p.slice(0, -1))
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  return (
    <div className="screen" style={{ background: 'var(--bg)' }}>
      <div className="body" style={{ display: 'grid', placeItems: 'center' }}>
        <div className="stack-lg" style={{ alignItems: 'center', width: 420 }}>
          <div className="stack" style={{ alignItems: 'center', gap: 'var(--s-2)' }}>
            <span
              style={{
                width: 64,
                height: 64,
                borderRadius: 16,
                display: 'grid',
                placeItems: 'center',
                background: 'var(--navy-900)',
                color: '#fff'
              }}
            >
              <LogIn size={30} strokeWidth={2} />
            </span>
            <span className="title">Who is signing in?</span>
          </div>

          <div style={{ display: 'flex', gap: 'var(--s-3)', flexWrap: 'wrap', justifyContent: 'center' }}>
            {users.map((u) => (
              <button
                key={u.id}
                type="button"
                className={selected === u.id ? 'btn btn-primary' : 'btn btn-ghost'}
                onClick={() => {
                  setSelected(u.id)
                  setPin('')
                  setError('')
                }}
              >
                <User size={20} strokeWidth={2} />
                {u.name}
              </button>
            ))}
          </div>

          {selected !== null && (
            <div className="stack" style={{ alignItems: 'center', gap: 'var(--s-6)' }}>
              <div className="pin-dots" aria-label={`PIN, ${pin.length} of ${PIN_LENGTH} digits entered`}>
                {Array.from({ length: PIN_LENGTH }).map((_, i) => (
                  <span key={i} className={`pin-dot${i < pin.length ? ' filled' : ''}`} />
                ))}
              </div>
              <NumPad
                onDigit={(d) => setPin((p) => (p.length < PIN_LENGTH ? p + d : p))}
                onBackspace={() => setPin((p) => p.slice(0, -1))}
              />
            </div>
          )}

          {error ? (
            <div className="error-bar" role="alert">
              <TriangleAlert size={20} strokeWidth={2} />
              {error}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  )
}
