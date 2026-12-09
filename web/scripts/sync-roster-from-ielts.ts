/**
 * Sync SchoolClass + ClassMember + student users from IELTS Hub roster.
 *
 * Usage:
 *   node scripts/run-with-env.mjs neon -- npx tsx scripts/sync-roster-from-ielts.ts
 *   … -- --dry-run
 */
import '../lib/loadEnv';

import { applyIeltsRosterSync } from '../lib/hub/apply-roster-sync';
import { prisma } from '../lib/db';

const dryRun = process.argv.includes('--dry-run');

async function main() {
  console.log(`IELTS roster sync${dryRun ? ' (dry-run)' : ''}`);
  const result = await applyIeltsRosterSync({ dryRun });
  console.log(JSON.stringify(result, null, 2));
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
