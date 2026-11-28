import type { Slide } from '../../shared'
import { slideTone } from '../../lib/slide-templates'

function escapeText(text: string): string {
  return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
}

export function deckHtml(slides: Slide[], assignmentTitle: string, version?: number): string {
  const title = escapeText(assignmentTitle)
  const versionLabel = version == null ? 'Draft' : 'Version ' + version
  const pages = slides.map(({ kind, title, body, speakerNotes }) => (
    '<section class="' + slideTone(kind) + '"><small>' + escapeText(kind) + '</small><h2>' +
    escapeText(title || 'Untitled slide') + '</h2><p>' + escapeText(body) + '</p>' +
    (speakerNotes ? '<details><summary>Speaker notes</summary><p>' + escapeText(speakerNotes) + '</p></details>' : '') +
    '</section>'
  )).join('')
  return '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">' +
    '<title>' + title + ' · ' + versionLabel + '</title><style>' +
    'body{font:1.1rem system-ui;background:#f5f2fa;margin:0;padding:2rem;color:#272139}main{max-width:950px;margin:auto}' +
    'h1{font-size:1.25rem;margin:0 0 1.5rem}h1 span{font-weight:400}section{box-sizing:border-box;min-height:25rem;' +
    'padding:clamp(1.25rem,5vw,3rem);margin-bottom:1.5rem;border-radius:1rem;background:#e2d8f8;border:1px solid #cabce3}' +
    '.evidence{background:#d9ebdf;border-color:#b1cabb}.recommendation{background:#f9e8d0;border-color:#e1c49a}' +
    '.evidence>p{border-inline-start:4px solid #4d8669;padding-inline-start:1em}.recommendation>p{background:#fff7e9;padding:.6em .85em;border-radius:.3em}' +
    'small,summary{font-weight:700}small{text-transform:uppercase;letter-spacing:.08em}' +
    'h2{font-size:clamp(2rem,7vw,4rem);line-height:1.04;margin:1rem 0}p{white-space:pre-wrap;line-height:1.5}' +
    'h1,h2,p{overflow-wrap:anywhere}details{margin-top:1.5rem}summary{cursor:pointer}' +
    '@media(max-width:600px){body{padding:1rem}}@media print{body{background:white;padding:0}' +
    'section{break-after:page;print-color-adjust:exact}section:last-child{break-after:auto}}' +
    '</style></head><body><main><h1>' + title + ' <span>· ' + versionLabel + '</span></h1>' + pages + '</main></body></html>'
}
