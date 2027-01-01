// Artificial paths with a moving end, a stationary turn and marker groups.
import { componentCif } from './component-fixture.mjs'
export function comparisonCif(count = 5) {
  const rows = componentCif().split('\n')
  const first = rows.findIndex((s) => s.startsWith('ATOM ')),
    end = rows.indexOf('#')
  const body = []
  for (let m = 1; m <= count; m++)
    for (const line of rows.slice(first, end)) {
      const tokens = line.split(' ')
      const u = (m - 1) / Math.max(count - 1, 1)
      if (tokens[0] === 'ATOM') {
        const j = Number(tokens[5]) - 10
        const w = j < 26 ? 0 : (j - 26) / 68
        const a = w * u * 1.1 * (tokens[4] === 'A' ? 1 : -1)
        const [x, y, z] = tokens.slice(7, 10).map(Number)
        tokens.splice(
          7,
          3,
          ...[
            x * Math.cos(a) - y * Math.sin(a),
            x * Math.sin(a) + y * Math.cos(a) - 2 * u * w,
            z + 8 * u * w,
          ].map((v) => v.toFixed(5)),
        )
      } else if (tokens[2] === 'DOT') tokens[7] = (+tokens[7] + 4 * u).toFixed(4)
      tokens[tokens.length - 1] = m
      body.push(tokens.join(' '))
    }
  return [...rows.slice(0, first), ...body, ...rows.slice(end)].join('\n')
}
