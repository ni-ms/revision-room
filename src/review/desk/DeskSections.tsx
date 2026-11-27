import { Button } from '@mantine/core'
import { BookOpen, CalendarDays, FileText, Layers3, Pencil, type LucideIcon } from 'lucide-react'
import type { Assignment } from '../../shared'
import { dateTime } from '../ui'

export const templateOptions = [
  { value: 'research', label: 'Research presentation' },
  { value: 'proposal', label: 'Project proposal' },
  { value: 'teaching', label: 'Peer teaching' },
]

export function AssignmentPicker({ assignments, selectedId, onSelect }: {
  assignments: Assignment[]
  selectedId?: string
  onSelect: (id: string) => void
}) {
  if (!assignments.length) return null
  return <section className="assignment-picker" aria-labelledby="desk-assignments">
    <h2 id="desk-assignments">Assignments</h2>
    <div className="assignment-options">
      {assignments.map((item) => <button type="button" key={item.id} className="assignment-option"
        aria-pressed={selectedId === item.id} onClick={() => onSelect(item.id)}>
        <span className="assignment-option-icon"><FileText size={18} aria-hidden="true" /></span>
        <span className="assignment-option-label"><strong>{item.title}</strong><small>{item.subject}</small></span>
      </button>)}
    </div>
  </section>
}

export function AssignmentHero({ assignment, onEdit }: { assignment: Assignment; onEdit: () => void }) {
  const template = templateOptions.find(({ value }) => assignment.template === value)?.label
  return <section className="instructor-hero" aria-labelledby="desk-assignment-title">
    <div className="instructor-hero-content">
      <span className="dash-kicker"><BookOpen size={15} aria-hidden="true" /> {assignment.subject}</span>
      <h2 id="desk-assignment-title">{assignment.title}</h2>
      <p className="recap-copy">{assignment.instructions}</p>
      <Button variant="white" leftSection={<Pencil size={15} />} onClick={onEdit}>Edit assignment</Button>
    </div>
    <dl className="hero-lesson-summary" aria-label="Assignment details">
      <AssignmentDetail icon={CalendarDays} label="Deadline" value={scheduledDate(assignment.dueAt)} />
      <AssignmentDetail icon={CalendarDays} label="Live session" value={scheduledDate(assignment.sessionAt)} />
      <AssignmentDetail icon={Layers3} label="Template" value={template ?? assignment.template} />
    </dl>
  </section>
}

function scheduledDate(value: string | null) {
  return value ? dateTime(value) : 'Not scheduled'
}

function AssignmentDetail({ icon: Icon, label, value }: { icon: LucideIcon; label: string; value: string }) {
  return <div className="assignment-detail">
    <dt><Icon size={17} aria-hidden="true" />{label}</dt>
    <dd>{value}</dd>
  </div>
}
