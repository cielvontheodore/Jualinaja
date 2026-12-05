import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const migrationsDir = join(root, 'migrations')
const files = readdirSync(migrationsDir)
  .filter((file) => file.endsWith('.sql'))
  .sort()

const entries = files.map((file) => {
  const id = file.replace(/\.sql$/, '')
  const sql = readFileSync(join(migrationsDir, file), 'utf8')
  return `  {\n    id: ${JSON.stringify(id)},\n    sql: ${JSON.stringify(sql)},\n  },`
})

const output = `// Dibuat oleh scripts/bundle-migrations.mjs. Jangan edit manual.
export interface Migration {
  readonly id: string
  readonly sql: string
}

export const migrations: readonly Migration[] = [
${entries.join('\n')}
]
`

writeFileSync(join(root, 'src/migrations.generated.ts'), output)
console.log(`bundled ${files.length} migration(s)`)
