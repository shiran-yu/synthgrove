import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { SEED_PATCHES } from '../src/audio/presets'
import {
  computeAcousticFingerprint,
  computeParamDiff,
  vectorToPgLiteral,
} from '../src/audio/fingerprint'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const targetPath = path.resolve(
  __dirname,
  '../migrations/20261208205934_seed_flagship_sound_trees.sql'
)

function sqlLiteral(val: string): string {
  return `'${val.replace(/'/g, "''")}'`
}

const byId = new Map(SEED_PATCHES.map((p) => [p.id, p]))
const directForkCounts = new Map<string, number>()
for (const patch of SEED_PATCHES) {
  if (patch.parentId) {
    directForkCounts.set(patch.parentId, (directForkCounts.get(patch.parentId) ?? 0) + 1)
  }
}

const lines: string[] = [
  '-- seed flagship sound trees',
  '-- Deterministic migration-seeded forest of 15 curated patches across 3 multi-generation ltree trees.',
  '-- Each 32-D acoustic_vec and 6-axis timbre_axes is computed directly from SynthGrove DSP physics.',
  '',
]

for (const patch of SEED_PATCHES) {
  const fp = computeAcousticFingerprint(patch.params)
  const parent = patch.parentId ? byId.get(patch.parentId) : undefined
  const diffJson = parent ? computeParamDiff(parent.params, patch.params).json : {}
  const forkCount = directForkCounts.get(patch.id) ?? 0
  const tagsArray = `array[${patch.tags.map(sqlLiteral).join(', ')}]::text[]`

  lines.push(
    `insert into public.patches (`,
    `  id, slug, owner_id, author_name, title, description, category, tags,`,
    `  parent_id, root_id, lineage, generation, studio_id, is_public, is_system,`,
    `  params, param_diff, acoustic_vec, timbre_axes, play_count, fork_count, star_count`,
    `) values (`,
    `  ${sqlLiteral(patch.id)}::uuid,`,
    `  ${sqlLiteral(patch.slug)},`,
    `  'system:synthgrove',`,
    `  ${sqlLiteral(patch.authorName)},`,
    `  ${sqlLiteral(patch.title)},`,
    `  ${sqlLiteral(patch.description)},`,
    `  ${sqlLiteral(patch.category)},`,
    `  ${tagsArray},`,
    `  ${patch.parentId ? `${sqlLiteral(patch.parentId)}::uuid` : 'null'},`,
    `  ${sqlLiteral(patch.rootId)}::uuid,`,
    `  extensions.text2ltree(${sqlLiteral(patch.lineage)}),`,
    `  ${patch.generation},`,
    `  null,`,
    `  true,`,
    `  true,`,
    `  ${sqlLiteral(JSON.stringify(patch.params))}::jsonb,`,
    `  ${sqlLiteral(JSON.stringify(diffJson))}::jsonb,`,
    `  ${sqlLiteral(vectorToPgLiteral(fp.vector))}::extensions.vector(32),`,
    `  ${sqlLiteral(JSON.stringify(fp.axes))}::jsonb,`,
    `  0,`,
    `  ${forkCount},`,
    `  0`,
    `) on conflict (id) do nothing;`,
    ''
  )
}

fs.writeFileSync(targetPath, lines.join('\n'), 'utf8')
console.log(`Generated ${SEED_PATCHES.length} seeded patches into ${path.basename(targetPath)}`)
