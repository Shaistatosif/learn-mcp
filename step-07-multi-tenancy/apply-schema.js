import { Pool } from '@neondatabase/serverless';
import fs from 'fs';
import path from 'path';

async function main() {
  const connectionString = process.env.DATABASE_URL || process.env.NEON_DATABASE_URL || process.env.NEON_DB_URL;
  if (!connectionString) {
    console.error('Error: DATABASE_URL or NEON_DATABASE_URL or NEON_DB_URL environment variable is required.');
    process.exit(1);
  }

  const pool = new Pool({ connectionString });

  const schemaPath = path.join(process.cwd(), 'schema.sql');
  if (!fs.existsSync(schemaPath)) {
    console.error(`Error: schema.sql not found at ${schemaPath}`);
    process.exit(1);
  }

  const schemaSql = fs.readFileSync(schemaPath, 'utf8');

  console.log('Connecting to Neon database and applying schema...');
  try {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(schemaSql);
      await client.query('COMMIT');
      console.log('Schema successfully applied to Neon Postgres with RLS policies enabled.');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  } catch (err) {
    console.error('Failed to apply schema:', err);
    process.exit(1);
  } finally {
    await pool.end();
  }
}

main().catch((error) => {
  const message = error instanceof Error ? error.message : 'Unknown error';
  console.error('Failed to apply schema:', message);
  process.exit(1);
});
