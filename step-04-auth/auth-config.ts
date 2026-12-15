import { betterAuth } from "better-auth";
import { jwt, organization } from "better-auth/plugins";
import { cimd } from "@better-auth/cimd";
import { mcp } from "@better-auth/mcp";
import { DatabaseSync } from "node:sqlite";
import { Kysely, SqliteDialect } from "kysely";

const sqlite = new DatabaseSync(":memory:");
const database = {
  close: () => sqlite.close(),
  prepare(query: string) {
    const statement = sqlite.prepare(query);
    return {
      reader: statement.columns().length > 0,
      all: (parameters: readonly unknown[]) => statement.all(...parameters),
      run: (parameters: readonly unknown[]) => statement.run(...parameters),
      iterate: (parameters: readonly unknown[]) => statement.iterate(...parameters),
    };
  },
};
const db = new Kysely({
  dialect: new SqliteDialect({ database: database as any }),
});

export const auth = betterAuth({
  database: { db, type: "sqlite" },
  plugins: [
    jwt(),
    mcp({
      loginPage: "/login",
      consentPage: "/consent",
      resource: "https://placeholder.dev/mcp",
    }),
    organization(),
    cimd({
      fetchClientMetadataResource: async () => new Response(),
      metadataProfile: "mcp-2026-07-28",
    }),
  ],
  secret: "placeholder",
  baseURL: "https://placeholder.dev",
});
