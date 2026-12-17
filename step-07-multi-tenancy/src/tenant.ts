/**
 * Tenant module — resolves one tenant context per request from the verified token.
 *
 * The company (orgId), user, role and tier come only from the verified token
 * and database membership, never from tool input.
 */

import postgres from "postgres";

export type TenantTier = "shared" | "enterprise";

export interface TenantContext {
  orgId: string;
  userId: string;
  role: "member" | "admin";
  tier: TenantTier;
}

export interface TenantEnvelope {
  orgId: string;
  userId: string;
  requestId: string;
}

type PostgresClient = ReturnType<typeof postgres>;

export async function withTenant<T>(
  pg: PostgresClient,
  orgId: string,
  operation: (tx: postgres.TransactionSql) => Promise<T>,
): Promise<T> {
  const result = await pg.begin(async (tx) => {
    await tx`SELECT set_config('app.tenant_id', ${orgId}, true)`;
    return { value: await operation(tx) };
  });
  return result.value;
}

/** Build a tenant-scoped Workers KV key: org:<orgId>:<parts...> */
export function tenantKey(orgId: string, ...parts: string[]): string {
  return `org:${orgId}:${parts.join(":")}`;
}

/** Build a tenant-scoped Durable Object name */
export function tenantObjectName(orgId: string, userId: string): string {
  return `org:${orgId}:user:${userId}`;
}

export function getAuthUserId(authInfo: unknown): string | null {
  if (typeof authInfo !== "object" || authInfo === null) return null;

  const claims = authInfo as Record<string, unknown>;
  if (typeof claims.userId === "string" && claims.userId.length > 0) {
    return claims.userId;
  }
  return typeof claims.sub === "string" && claims.sub.length > 0 ? claims.sub : null;
}

/**
 * Resolve tenant context from verified auth claims and the current D1 membership.
 * The caller supplies database lookups so membership and tenant data can use
 * their respective databases and access policies.
 */
export async function resolveTenant(
  authInfo: unknown,
  findMembership: (userId: string) => Promise<{ organizationId: string; role: string } | null>,
  findTier: (orgId: string) => Promise<string | null>,
): Promise<TenantContext | null> {
  const userId = getAuthUserId(authInfo);
  if (!userId) return null;

  const membership = await findMembership(userId);
  if (!membership) return null;

  const tier = await findTier(membership.organizationId);
  if (tier !== "shared" && tier !== "enterprise") {
    throw new Error(`Tenant ${membership.organizationId} has no valid tier`);
  }

  return {
    orgId: membership.organizationId,
    userId,
    role: membership.role === "admin" ? "admin" : "member",
    tier,
  };
}
