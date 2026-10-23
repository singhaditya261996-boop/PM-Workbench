import { loadConfig } from '../src/server/config';
import { openDb } from '../src/server/db';
import { seedReviewFlow } from '../src/server/seed';

const config = loadConfig();
const db = openDb(config.dbPath);
const result = seedReviewFlow(db, { maxSourceChars: config.budget.maxSourceChars });
console.log(
  `[seed] ReviewFlow ${result.created ? 'created' : 'already present'} (${result.projectId}); sources created: ${result.sourcesCreated}, already present: ${result.sourcesSkipped}`,
);
