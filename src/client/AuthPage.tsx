import { useEffect, useState } from 'react'
import { accounts, messageOf } from './api'

type Mode = 'in' | 'up' | 'forgot' | 'reset'

export function AuthPage({ resetting, onDone }: { resetting: boolean; onDone: () => void }) {
  const [mode, setMode] = useState<Mode>(resetting ? 'reset' : 'in')
  const [state, setState] = useState<{ busy?: boolean; error?: string; note?: string }>({})
  useEffect(() => { document.title = 'Visual Board' }, [])
  const token = new URLSearchParams(location.search).get('token')
  const submit = async (form: FormData) => {
    const text = (name: string) => ((form.get(name) as string | null) ?? '').trim()
    const password = form.get('password') as string
    setState({ busy: true })
    try {
      if (mode === 'in') { await accounts.signIn(text('email'), password); onDone(); return }
      if (mode === 'up') {
        if ((await accounts.signUp(text('name'), text('email'), password)).token) { onDone(); return }
        setMode('in'); setState({ note: 'Check your email for a link to confirm your address. Then sign in.' }); return
      }
      if (mode === 'forgot') { await accounts.forgot(text('email')); setMode('in'); setState({ note: 'If that address has an account, a reset link is on its way.' }); return }
      await accounts.reset(token ?? '', password)
      history.replaceState(null, '', '/reset')
      setMode('in'); setState({ note: 'Your password has changed. Sign in with the new one.' })
    } catch (error) { setState({ error: messageOf(error) }) }
  }
  const change = (next: Mode) => { setMode(next); setState({}) }
  const title = { in: 'Sign in', up: 'Create an account', forgot: 'Reset your password', reset: 'Choose a new password' }[mode]
  return (
    <main className="auth">
      <h1>Visual Board</h1>
      <form key={mode} onSubmit={e => { e.preventDefault(); void submit(new FormData(e.currentTarget)) }}>
        <h2>{title}</h2>
        {state.note && <p role="status" className="note">{state.note}</p>}
        {mode === 'reset' && !token ? <p role="alert" className="error">This link is incomplete or has expired. Ask for a new one.</p> : <>
          {mode === 'up' && <label className="field">Your name<input name="name" autoComplete="name" required maxLength={80} autoFocus /></label>}
          {mode !== 'reset' && <label className="field">Email<input name="email" type="email" autoComplete="email" required autoFocus={mode !== 'up'} /></label>}
          {mode !== 'forgot' && <label className="field">{mode === 'reset' ? 'New password' : 'Password'}<input name="password" type="password" autoComplete={mode === 'in' ? 'current-password' : 'new-password'} required minLength={mode === 'in' ? undefined : 10} maxLength={128} />{mode !== 'in' && <small>At least 10 characters</small>}</label>}
          {state.error && <p role="alert" className="error">{state.error}</p>}
          <button className="primary" disabled={state.busy}>{state.busy ? 'One moment…' : { in: 'Sign in', up: 'Create account', forgot: 'Send reset link', reset: 'Save password' }[mode]}</button>
        </>}
      </form>
      <p>{mode === 'in' ? <><button className="quiet" onClick={() => change('up')}>Create an account</button> <button className="quiet" onClick={() => change('forgot')}>Forgotten your password?</button></> : <button className="quiet" onClick={() => change(mode === 'reset' ? 'forgot' : 'in')}>{mode === 'reset' ? 'Ask for a new link' : 'Back to sign in'}</button>}</p>
    </main>
  )
}
