import { useState, type CSSProperties, type ReactNode } from 'react'
import { ActionIcon, Badge, Button, Group, Stack, Text } from '@mantine/core'
import { ChevronLeft, ChevronRight, Presentation } from 'lucide-react'
import type { Slide as SlideData } from '../../shared'
import { slideTone } from '../../lib/slide-templates'
import './deck.css'

export function Slide({ slide }: { slide: SlideData }) {
  const tone = slideTone(slide.kind)
  const sizing = {
    '--rr-slide-title-size': (slide.title.length > 46 ? 6.2 : 7.8) + 'cqw',
    '--rr-slide-body-size': (slide.body.length > 175 ? 2.6 : 3.05) + 'cqw',
  } as CSSProperties
  return (
    <article className={'school-slide school-slide--' + tone} aria-label={slide.kind + ' slide'} style={sizing}>
      <div className="slide-label">{slide.kind}</div>
      <h2>{slide.title || 'Untitled slide'}</h2>
      <p>{slide.body}</p>
      <div className="slide-decoration" aria-hidden="true"><i /><i /><i /></div>
    </article>
  )
}

type DeckViewerProps = {
  slides: SlideData[]
  activeId?: string
  onSelect?: (slideId: string) => void
  onPresent?: () => void
  headerActions?: ReactNode
  footerActions?: ReactNode
  status?: ReactNode
  children?: ReactNode
}

export function DeckViewer({ slides, activeId, onSelect, onPresent, headerActions, footerActions, status, children }: DeckViewerProps) {
  const [selection, setSelection] = useState(slides[0]?.id)
  const active = slides.find((slide) => slide.id === (activeId ?? selection)) ?? slides[0]
  const position = slides.findIndex((slide) => slide.id === active?.id)
  const editable = Boolean(children)

  return (
    <section className="panel deck-viewer" aria-label={editable ? 'Team slide deck' : 'Submitted slide deck'}>
      <div className="deck-header">
        <div className="canvas-title">
          <span className="panel-icon"><Presentation size={18} /></span>
          <div><h2>{editable ? 'Team deck' : 'Presentation'}</h2><span>{slides.length} {slides.length === 1 ? 'slide' : 'slides'}</span></div>
        </div>
        <Group gap="xs">
          {onPresent && <Button variant="default" size="xs" leftSection={<Presentation size={15} />} disabled={!active} onClick={onPresent}>Present preview</Button>}
          {headerActions}
        </Group>
      </div>
      {active ? (
        <>
          <div className="deck-layout">
            <nav className="deck-outline" aria-label="Slides">
              {slides.map((slide, index) => (
                <button
                  className={slide.id === active.id ? 'slide-link selected' : 'slide-link'}
                  key={slide.id}
                  type="button"
                  aria-current={slide.id === active.id ? 'true' : undefined}
                  onClick={() => {
                    setSelection(slide.id)
                    onSelect?.(slide.id)
                  }}
                >
                  <span className={'outline-swatch outline-swatch--' + slideTone(slide.kind)}>{index + 1}</span>
                  <span><strong>{slide.kind}</strong><small>{slide.title || 'Untitled slide'}</small></span>
                </button>
              ))}
            </nav>
            <div className="deck-stage"><Slide slide={active} /></div>
          </div>
          <div className="deck-footer">
            <span aria-live="polite">{status ?? 'Slide ' + (position + 1) + ' of ' + slides.length}</span>
            {footerActions && <div className="deck-order">{footerActions}</div>}
          </div>
          {editable ? <div className="deck-fields">{children}</div> : (
            <details className="deck-notes">
              <summary>Speaker notes</summary>
              <p>{active.speakerNotes || 'No speaker notes for this slide.'}</p>
            </details>
          )}
        </>
      ) : <Text size="sm" c="dimmed" p="md">This deck has no slides yet.</Text>}
    </section>
  )
}

export function PresentDeck({ slides }: { slides: SlideData[] }) {
  const [index, setIndex] = useState(0)
  const position = Math.min(index, slides.length - 1)
  const active = slides[position]
  if (!active) return <Text size="sm" c="dimmed">This deck has no slides yet.</Text>

  return (
    <Stack
      className="present-deck"
      onKeyDown={(event) => {
        if (event.key === 'ArrowLeft' && position > 0) {
          event.preventDefault()
          setIndex(position - 1)
        }
        if (event.key === 'ArrowRight' && position < slides.length - 1) {
          event.preventDefault()
          setIndex(position + 1)
        }
      }}
    >
      <Slide slide={active} />
      {active.speakerNotes && <details key={active.id}><summary>Speaker notes</summary><p className="recap-copy">{active.speakerNotes}</p></details>}
      <div className="present-controls">
        <ActionIcon variant="default" aria-label="Previous slide" disabled={position === 0} onClick={() => setIndex(position - 1)}><ChevronLeft size={18} /></ActionIcon>
        <Badge variant="light">Slide {position + 1} of {slides.length}</Badge>
        <ActionIcon variant="default" aria-label="Next slide" disabled={position === slides.length - 1} onClick={() => setIndex(position + 1)}><ChevronRight size={18} /></ActionIcon>
      </div>
    </Stack>
  )
}
