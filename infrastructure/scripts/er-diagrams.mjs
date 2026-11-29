/**
 * Writes docs/database/diagrams.md: one entity relationship diagram for the tables each migration
 * introduced, drawn from the Prisma schema.
 */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';

const root = new URL('../../', import.meta.url);
const read = (path) => readFileSync(new URL(path, root), 'utf8').replace(/\r\n/g, '\n');

const schema = read('apps/api/prisma/schema.prisma');
const models = new Map(
  [...schema.matchAll(/^model (\w+) \{\n([\s\S]*?)^\}/gm)].map(([, name, body]) => [
    name,
    {
      table: /@@map\("(\w+)"\)/.exec(body)?.[1] ?? name,
      // The side that holds the foreign key.
      parents: body.split('\n').flatMap((line) => {
        const match = /^\s*(\w+)\s+(\w+)(\?)?\s+@relation\([^)]*fields: \[([\w, ]+)\]/.exec(line);
        return match ? [{ model: match[2], optional: !!match[3], fields: match[4] }] : [];
      }),
    },
  ]),
);
const byTable = new Map([...models].map(([name, model]) => [model.table, name]));

const migrations = readdirSync(new URL('apps/api/prisma/migrations/', root))
  .filter((name) => /^\d/.test(name))
  .sort();

const words = (folder) => {
  const text = folder.replace(/^\d+_/, '').replaceAll('_', ' ');
  return text.charAt(0).toUpperCase() + text.slice(1);
};

const out = [
  '# Entity relationship diagrams',
  '',
  'Generated from the Prisma schema by `node infrastructure/scripts/er-diagrams.mjs`. Do not edit.',
  'Each diagram shows the tables one migration introduced and the tables they point to.',
  'Columns, constraints and triggers are in the migration files.',
  '',
];
const drawn = new Set();
for (const folder of migrations) {
  const sql = read(`apps/api/prisma/migrations/${folder}/migration.sql`);
  const created = [...sql.matchAll(/CREATE TABLE "(\w+)"/g)]
    .map(([, table]) => byTable.get(table))
    .filter(Boolean);
  if (!created.length) continue;
  out.push(`## ${words(folder)}`, '', '```mermaid', 'erDiagram');
  for (const name of created) {
    drawn.add(name);
    const { parents } = models.get(name);
    if (!parents.length) out.push(`  ${name}`);
    for (const parent of parents) {
      const end = parent.optional ? '|o' : '||';
      out.push(`  ${parent.model} ${end}--o{ ${name} : "${parent.fields}"`);
    }
  }
  out.push('```', '');
}
const missing = [...models.keys()].filter((name) => !drawn.has(name));
if (missing.length) throw new Error(`No migration creates: ${missing.join(', ')}`);
writeFileSync(new URL('docs/database/diagrams.md', root), out.join('\n'));
process.stdout.write(`Drew ${drawn.size} tables.\n`);
