import { Avatar, Menu } from '@mantine/core'
import { signOut } from 'deepspace'
import { ChevronRight, GraduationCap, LogOut } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'

export type Account = { id: string; name: string }

export function Header({ user, title }: { user?: Account; title?: string }) {
  return <header className="rr-header">
    <Link to="/" className="rr-brand"><span className="rr-brand-icon"><GraduationCap size={19} /></span>Revision Room</Link>
    {title && <div className="rr-breadcrumb"><span>Workspace</span><ChevronRight size={13} /><strong>{title}</strong></div>}
    {user && <AccountMenu user={user} />}
  </header>
}

function AccountMenu({ user }: { user: Account }) {
  const [error, setError] = useState('')
  const initials = user.name.split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase()
  async function leave() {
    setError('')
    try { await signOut() }
    catch { setError('Sign-out failed. Try again.') }
  }
  return <Menu position="bottom-end">
    <Menu.Target><button type="button" className="rr-account" aria-label={`Account for ${user.name}`}><Avatar size={33} color="iris" radius="xl">{initials}</Avatar></button></Menu.Target>
    <Menu.Dropdown><Menu.Label>{user.name}</Menu.Label>
      <Menu.Item leftSection={<LogOut size={15} />} onClick={() => { void leave() }}>Sign out</Menu.Item>
      {error && <Menu.Label role="alert">{error}</Menu.Label>}
    </Menu.Dropdown>
  </Menu>
}
