import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../.output', import.meta.url))
const forbidden = ['/__dev/design-system', 'Local component workbench', 'Fixture data only. This route is registered exclusively by nuxt dev.']
let files = 0
function inspect(directory) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const file = path.join(directory, entry.name)
    if (entry.isDirectory()) inspect(file)
    else if (/\.(m?js|json|html|map)$/.test(entry.name)) {
      files++
      const source = readFileSync(file, 'utf8')
      for (const marker of forbidden) {
        if (source.includes(marker)) throw new Error(`Development showcase leaked into ${file}: ${marker}`)
      }
    }
  }
}
try {
  inspect(root)
  console.log(`Production boundary valid: ${files} output files checked; no showcase route or fixture markers.`)
} catch (error) {
  console.error(error instanceof Error ? error.message : error)
  process.exitCode = 1
}
