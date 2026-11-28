import type { Slide, TemplateId } from '../shared'

const templates: Record<TemplateId, Array<Omit<Slide, 'id'>>> = {
  research: [
    { kind: 'Claim', title: 'State your main claim', body: 'Tell your audience the one idea you want them to understand.' },
    { kind: 'Evidence', title: 'Show what supports it', body: 'Summarize your strongest evidence and name its source.' },
    { kind: 'Recommendation', title: 'Offer a next step', body: 'Explain what should happen next and who could do it.' },
  ],
  proposal: [
    { kind: 'Goal', title: 'Define the project goal', body: 'Describe the outcome and the people it will serve.' },
    { kind: 'Plan', title: 'Explain your approach', body: 'Outline the work and the resources you will need.' },
    { kind: 'Next steps', title: 'Set the next milestone', body: 'Name the first task, its owner, and a way to check progress.' },
  ],
  teaching: [
    { kind: 'Learning goal', title: 'Introduce the concept', body: 'Say what your audience will be able to explain or do.' },
    { kind: 'Example', title: 'Walk through an example', body: 'Show how the concept works in a concrete situation.' },
    { kind: 'Knowledge check', title: 'Check understanding', body: 'Give your audience a question or a short exercise.' },
  ],
}

export const slideKinds = ['content', ...Object.values(templates).flat().map(slide => slide.kind)]

export function seedSlides(template: TemplateId): Array<Omit<Slide, 'id'>> {
  return templates[template].map((slide) => ({ ...slide }))
}

export function slideTone(kind: string) {
  if (['Evidence', 'Plan', 'Example'].includes(kind)) return 'evidence'
  if (['Recommendation', 'Next steps', 'Knowledge check'].includes(kind)) return 'recommendation'
  return 'claim'
}
