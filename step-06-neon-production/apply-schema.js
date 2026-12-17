import postgres from "postgres";
import fs from "fs";
import dotenv from "dotenv";

dotenv.config({ path: ".dev.vars" });

async function main() {
  const sqlString = fs.readFileSync("schema.sql", "utf8");
  const connectionString = process.env.NEON_DB_URL;

  if (!connectionString) {
    console.error("NEON_DB_URL not found in .dev.vars");
    process.exit(1);
  }

  console.log("Connecting to Neon...");
  const sql = postgres(connectionString, {
    max: 1,
    fetch_types: false,
    prepare: true,
  });

  try {
    console.log("Applying schema...");
    const statements = sqlString.split(";").map((statement) => statement.trim()).filter(Boolean);
    await sql.begin(async (tx) => {
      for (const statement of statements) {
        await tx.unsafe(statement);
      }
    });
    console.log("Schema applied successfully!");
  } finally {
    await sql.end({ timeout: 5 });
  }
}

main().catch((error) => {
  const message = error instanceof Error ? error.message : "Unknown error";
  console.error("Failed to apply schema:", message);
  process.exit(1);
});
