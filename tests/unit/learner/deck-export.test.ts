import { expect, it } from 'vitest'
import { deckHtml } from '@/learner/slides/deck-export'
import { seedSlides } from '@/lib/slide-templates'

it.each(['research', 'proposal', 'teaching'] as const)('exports the %s template with independent editable slides', template => {
  const slides = seedSlides(template).map((slide, index) => ({ ...slide, id: String(index) }))
  slides[0].title = ''
  const html = deckHtml(slides, 'A & B')
  expect(seedSlides(template)[0].title).not.toBe('')
  expect(html).toContain('<title>A &amp; B · Draft</title>')
  expect(html).toContain('<h2>Untitled slide</h2>')
  for (const tone of ['claim', 'evidence', 'recommendation']) expect(html).toContain('<section class="' + tone + '">')
  expect(html).not.toContain('<details>')
})

it('prints the submitted version and escapes slide text and speaker notes', () => {
  const slide = { id: 'one', title: '<title>', body: '<body>', kind: '<custom>', speakerNotes: '<note>&' }
  const html = deckHtml([slide], 'Assignment', 2)
  for (const text of ['Version 2', '&lt;title&gt;', '&lt;body&gt;', '&lt;custom&gt;', '<p>&lt;note&gt;&amp;</p></details>']) expect(html).toContain(text)
})
