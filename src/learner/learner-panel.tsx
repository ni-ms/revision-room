import { Group, Paper, Text } from '@mantine/core'
import type { ReactNode } from 'react'

export function LearnerPanel({ title, icon, children }: { title: string; icon: ReactNode; children: ReactNode }) {
  return (
    <Paper withBorder radius="lg" className="rr-learner-panel">
      <Group justify="space-between" gap="xs" mb="sm" wrap="nowrap">
        <Text component="h2" size="lg" fw={750}>{title}</Text>
        <span className="rr-learner-section-icon">{icon}</span>
      </Group>
      {children}
    </Paper>
  )
}
