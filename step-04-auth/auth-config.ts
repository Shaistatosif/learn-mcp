import { betterAuth } from "better-auth";
import { jwt, organization } from "better-auth/plugins";
import { cimd } from "@better-auth/cimd";
import { mcp } from "@better-auth/mcp";

export const auth = betterAuth({
  database: {} as any, // Mock for schema generation
  plugins: [
    jwt(),
    mcp({
      loginPage: "/login",
      consentPage: "/consent",
      resource: "https://placeholder.dev",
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
