import { describe, expect, it, vi } from "vitest";
import postgres from "postgres";
import { resolveTenant, withTenant } from "../../src/tenant";

describe("resolveTenant", () => {
  it("uses the current membership, not a tenant claim supplied in auth data", async () => {
    const findMembership = vi.fn(async (userId: string) => {
      expect(userId).toBe("user-a");
      return { organizationId: "org-a", role: "admin" };
    });
    const findTier = vi.fn(async (orgId: string) => {
      expect(orgId).toBe("org-a");
      return "shared";
    });

    await expect(resolveTenant(
      { userId: "user-a", orgId: "org-b" },
      findMembership,
      findTier,
    )).resolves.toEqual({
      orgId: "org-a",
      userId: "user-a",
      role: "admin",
      tier: "shared",
    });
  });

  it("does not resolve a tenant after membership is removed", async () => {
    const findMembership = vi.fn(async () => null);
    const findTier = vi.fn();

    await expect(resolveTenant(
      { sub: "user-a" },
      findMembership,
      findTier,
    )).resolves.toBeNull();
    expect(findTier).not.toHaveBeenCalled();
  });

  it("rejects a tenant record with a missing or invalid tier", async () => {
    await expect(resolveTenant(
      { userId: "user-a" },
      async () => ({ organizationId: "org-a", role: "member" }),
      async () => null,
    )).rejects.toThrow("Tenant org-a has no valid tier");
  });

  it("ignores auth data without a user identifier", async () => {
    const findMembership = vi.fn();

    await expect(resolveTenant(
      { orgId: "org-a" },
      findMembership,
      vi.fn(),
    )).resolves.toBeNull();
    expect(findMembership).not.toHaveBeenCalled();
  });

  it("sets RLS context and runs the business query in the same transaction", async () => {
    const calls: string[] = [];
    const tx = vi.fn(async () => {
      calls.push("set-tenant");
      return [];
    }) as unknown as postgres.TransactionSql;
    const pg = {
      begin: vi.fn(async (callback: (transaction: postgres.TransactionSql) => Promise<unknown>) => {
        return callback(tx);
      }),
    } as unknown as ReturnType<typeof postgres>;

    const result = await withTenant(pg, "org-a", async (transaction) => {
      expect(transaction).toBe(tx);
      calls.push("business-query");
      return "done";
    });

    expect(result).toBe("done");
    expect(calls).toEqual(["set-tenant", "business-query"]);
    expect(pg.begin).toHaveBeenCalledOnce();
    expect(tx).toHaveBeenCalledOnce();
  });
});
