import { Button, Loader, Paper, Stack, Text } from '@mantine/core'
import { AuthOverlay, useAuthUser } from 'deepspace'
import { useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { SignedInWorkspace } from '../../shell/workspace'
import { Header } from '../../shell/navigation/header'
import { readInvitation, saveInvitation } from '../../lib/saved-invitation'
import '../../styles/workspace.css'

export default function Home() {
  const { isLoaded, user } = useAuthUser()
  const invite = useInvitation()
  return <div className="rr-workspace" data-testid="dynamic-home">
    <title>Revision Room</title>
    {!isLoaded && <div className="rr-centered"><Loader aria-label="Loading account" /></div>}
    {isLoaded && !user && <SignIn invite={Boolean(invite)} />}
    {user && <SignedInWorkspace key={user.id} user={{ id: user.id, name: user.fullName || user.firstName || 'Member' }} />}
  </div>
}

function SignIn({ invite }: { invite: boolean }) {
  const [showAuth, setShowAuth] = useState(false)
  return <>
    <Header />
    <main className="rr-centered">
      <Paper className="rr-signed-out" withBorder p="xl" radius="lg">
        <Stack align="start">
          <h1>{invite ? 'Join your class' : 'Welcome to Revision Room'}</h1>
          <Text c="dimmed">{invite ? 'Sign in with the email address on your invitation.' : 'Sign in to open your classes or set up an assignment.'}</Text>
          <Button onClick={() => setShowAuth(true)}>Sign in with DeepSpace</Button>
        </Stack>
      </Paper>
    </main>
    {showAuth && <AuthOverlay onClose={() => setShowAuth(false)} />}
  </>
}

function useInvitation() {
  const [search, setSearch] = useSearchParams()
  const invite = search.get('invite')
  const restored = useRef(false)
  useEffect(() => {
    const isFirstVisit = !restored.current
    restored.current = true
    if (invite) {
      if (/^[a-f0-9]{64}$/.test(invite)) saveInvitation(invite)
      return
    }
    if (!isFirstVisit) return
    const saved = readInvitation()
    if (!saved) return
    setSearch((current) => {
      const restoredSearch = new URLSearchParams(current)
      restoredSearch.set('invite', saved)
      restoredSearch.set('view', 'class')
      return restoredSearch
    }, { replace: true })
  }, [invite, setSearch])
  return invite
}
