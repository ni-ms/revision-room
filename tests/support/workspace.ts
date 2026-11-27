import type { Workspace } from '../../src/shared'

export const workspace: Workspace = {
  classroom: { id: 'class', title: 'Seminar', instructorId: 'teacher', description: '' },
  assignment: {
    id: 'work',
    classId: 'class',
    title: 'Research report',
    subject: 'History',
    instructions: 'Explain the evidence',
    rubric: '',
    template: 'research',
    dueAt: null,
    sessionAt: null,
  },
  team: { id: 'team', classId: 'class', name: 'Team A' },
  scopeId: 'work-team',
  role: 'learner',
}
