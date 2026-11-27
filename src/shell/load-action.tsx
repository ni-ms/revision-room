import { errorMessage } from '../lib/error-message'
import { Alert, Button, Group, Text } from '@mantine/core'
import { useCallback, useEffect, useState } from 'react'

export function useActionData<T>(load: () => Promise<T>, fallback: string) {
  const [data, setData] = useState<T>()
  const [error, setError] = useState('')
  const refresh = useCallback(async () => {
    setError('')
    try { setData(await load()) }
    catch (error) { setError(errorMessage(error, fallback)) }
  }, [load, fallback])
  useEffect(() => { void refresh() }, [refresh])
  return { data, error, refresh }
}

export function LoadAlert({ title, error, retry }: { title: string; error: string; retry: () => Promise<void> }) {
  return <Alert color="red" title={title} mb="md"><Group justify="space-between">
    <Text size="sm">{error}</Text>
    <Button size="xs" variant="light" onClick={() => { void retry() }}>Retry</Button>
  </Group></Alert>
}
