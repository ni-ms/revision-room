// @vitest-environment jsdom
import { expect, it } from 'vitest'
import { renderApp } from '../../support/render'
import { Seo } from '@/components/Seo'

it('updates canonical, indexing and preview metadata when navigating between pages', () => {
  const props = { title: 'Seminar', description: 'A class project' }
  const value = (selector: string) => document.head.querySelector(selector)?.getAttribute('content')
  const view = renderApp(<Seo {...props} />)
  expect(document.title).toBe('Seminar')
  expect(document.head.querySelector('link[rel=canonical]')).toBeNull()
  expect(value('meta[name="twitter:card"]')).toBe('summary')
  view.rerender(
    <Seo
      {...props}
      origin="https://class.example.org"
      path="/report"
      noindex
      ogImage="/preview.jpg"
      type="article"
    />,
  )
  expect(document.head.querySelector('link[rel=canonical]')?.getAttribute('href')).toBe(
    'https://class.example.org/report',
  )
  expect(value('meta[property="og:image"]')).toBe('https://class.example.org/preview.jpg')
  expect(value('meta[name="twitter:card"]')).toBe('summary_large_image')
  expect(value('meta[name="robots"]')).toContain('noindex')
  view.rerender(<Seo {...props} ogImage="https://images.example.org/public.jpg" />)
  expect(value('meta[name="twitter:image"]')).toBe('https://images.example.org/public.jpg')
  expect(value('meta[name="robots"]')).toBeUndefined()
})
