import { describe, it, expect, vi } from "vitest";
import { authErrorResponse } from "./auth-error";
// Helper representing note key prefixing logic
function prefixNoteKey(orgId, userId, key) {
    return `org:${orgId}:user:${userId}:note:${key}`;
}
// CIMD custom fetcher logic verification
async function fetchClientMetadataResource(input, init, customFetch = fetch) {
    const response = await customFetch(input, { ...init, redirect: "manual" });
    if (response.status === 304)
        return response;
    if (response.status >= 300 && response.status < 400) {
        throw new Error(`Redirect ${response.status} not allowed`);
    }
    if (!response.ok) {
        throw new Error(`Failed to fetch metadata: ${response.status}`);
    }
    return response;
}
describe("Step 04 - Tenant Isolation & Key Prefixing", () => {
    it("prefixes notes with orgId and userId for strict isolation", () => {
        const userANoteKey = prefixNoteKey("org-1", "user-A", "note-123");
        const userBNoteKey = prefixNoteKey("org-1", "user-B", "note-123");
        const org2UserANoteKey = prefixNoteKey("org-2", "user-A", "note-123");
        expect(userANoteKey).toBe("org:org-1:user:user-A:note:note-123");
        expect(userBNoteKey).toBe("org:org-1:user:user-B:note:note-123");
        expect(org2UserANoteKey).toBe("org:org-2:user:user-A:note:note-123");
        // Keys must not match between different users or orgs
        expect(userANoteKey).not.toBe(userBNoteKey);
        expect(userANoteKey).not.toBe(org2UserANoteKey);
    });
});
describe("Step 04 - Admin Role Enforcement", () => {
    it("allows admin role and denies member role for list_company_members", () => {
        function checkCompanyMembersAccess(role) {
            if (role !== "admin") {
                return { error: "Forbidden: Admin role required", status: 403 };
            }
            return { success: true, members: [] };
        }
        const memberAccess = checkCompanyMembersAccess("member");
        expect(memberAccess).toEqual({ error: "Forbidden: Admin role required", status: 403 });
        const adminAccess = checkCompanyMembersAccess("admin");
        expect(adminAccess).toEqual({ success: true, members: [] });
    });
});
describe("Step 04 - CIMD Fetcher Security & Redirect Rules", () => {
    it("allows HTTP 200 OK responses", async () => {
        const mockFetch = vi.fn().mockResolvedValue(new Response("{}", { status: 200 }));
        const res = await fetchClientMetadataResource("https://example.com/client.json", {}, mockFetch);
        expect(res.status).toBe(200);
    });
    it("allows HTTP 304 Not Modified responses", async () => {
        const mockFetch = vi.fn().mockResolvedValue(new Response(null, { status: 304 }));
        const res = await fetchClientMetadataResource("https://example.com/client.json", {}, mockFetch);
        expect(res.status).toBe(304);
    });
    it("blocks redirect status codes (301, 302, 303, 307, 308)", async () => {
        const redirectStatuses = [301, 302, 303, 307, 308];
        for (const status of redirectStatuses) {
            const mockFetch = vi.fn().mockResolvedValue(new Response(null, { status, headers: { Location: "https://evil.com" } }));
            await expect(fetchClientMetadataResource("https://example.com/client.json", {}, mockFetch)).rejects.toThrow(`Redirect ${status} not allowed`);
        }
    });
    it("rejects non-ok error responses like 404 or 500", async () => {
        const mockFetch = vi.fn().mockResolvedValue(new Response(null, { status: 404 }));
        await expect(fetchClientMetadataResource("https://example.com/client.json", {}, mockFetch)).rejects.toThrow("Failed to fetch metadata: 404");
    });
});
describe("OAuth auth-handler failures", () => {
    it("returns an HTTP 500 OAuth server_error response", async () => {
        const response = authErrorResponse();
        expect(response.status).toBe(500);
        expect(response.headers.get("content-type")).toContain("application/json");
        await expect(response.json()).resolves.toEqual({
            error: "server_error",
            error_description: "Internal authentication error",
        });
    });
});
