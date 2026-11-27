import type { JSX } from 'react'
import type { MotdRun } from '../../../shared/mcping'

// Renders a server MOTD the way Minecraft's server list does: coloured, formatted
// runs, preserving line breaks. Falls back to the plain (colour-stripped) text.
export function MotdText({ runs, fallback }: { runs: MotdRun[] | null; fallback: string | null }): JSX.Element {
  if (runs && runs.length > 0) {
    return (
      <span className="whitespace-pre-wrap break-words">
        {runs.map((r, i) => {
          const decoration = [r.underline ? 'underline' : '', r.strikethrough ? 'line-through' : '']
            .filter(Boolean)
            .join(' ')
          return (
            <span
              key={i}
              style={{
                color: r.color,
                fontWeight: r.bold ? 700 : undefined,
                fontStyle: r.italic ? 'italic' : undefined,
                textDecoration: decoration || undefined
              }}
            >
              {r.text}
            </span>
          )
        })}
      </span>
    )
  }
  return <span className="whitespace-pre-wrap break-words">{fallback || '—'}</span>
}
