import { errorMessage } from '../lib/error-message'
import { Alert } from '@mantine/core'
import { CircleAlert, type LucideIcon } from 'lucide-react'
import { useCallback, useState, type ReactNode } from 'react'
import type { DraftProgress } from '../shared'

const stages: Record<DraftProgress, string> = { planning: 'Planning', drafting: 'Drafting', submitted: 'Submitted', revising: 'Revising' }

export function progressLabel(progress?: DraftProgress) {
  return progress ? stages[progress] : undefined
}

export function Panel({ title, icon: Icon, children, className = '' }: {
  title: string
  icon: LucideIcon
  children: ReactNode
  className?: string
}) {
  return <section className={`panel dashboard-panel ${className}`}>
    <div className="section-title"><h2>{title}</h2><span className="brief-icon"><Icon size={18} /></span></div>
    {children}
  </section>
}

export function FormError({ error }: { error: string | null }) {
  return error && <Alert color="red" icon={<CircleAlert size={17} />} role="alert">{error}</Alert>
}

export function useRequest() {
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const run = useCallback(async <T,>(request: () => Promise<T>): Promise<T | undefined> => {
    setPending(true)
    setError(null)
    try {
      return await request()
    } catch (error) {
      setError(errorMessage(error, 'The request failed. Try again.'))
      return undefined
    } finally {
      setPending(false)
    }
  }, [])
  return { pending, error, run }
}

export function dateTime(value: string | number): string {
  return new Date(value).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })
}

export function formText(form: FormData, field: string): string {
  return String(form.get(field) ?? '').trim()
}
