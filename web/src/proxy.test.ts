import { sealSession, type Session, splitSessionCookies } from "@src/auth/session";
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { proxy } from "./proxy";

const { refreshSession } = vi.hoisted(() => ({ refreshSession: vi.fn() }));
vi.mock("@src/auth/oidc", () => ({ appUrl: (path: string) => new URL(path, "https://plannr.example.com"), refreshSession }));

const now = () => Math.floor(Date.now() / 1000);

async function requestWith(session?: Partial<Session>) {
    const request = new NextRequest("https://plannr.example.com/projects/WEB?tab=all");
    if (session) {
        const sealed = await sealSession({ accessToken: "old", expiresAt: now() + 300, refreshToken: "refresh", ...session });
        for (const { name, value } of splitSessionCookies(sealed)) {
            request.cookies.set(name, value);
        }
    }
    return request;
}

describe("proxy", () => {
    beforeEach(() => {
        vi.stubEnv("SESSION_SECRET", "a-secret-for-the-tests-of-32-characters");
        vi.stubEnv("WEB_URL", "https://plannr.example.com");
        refreshSession.mockReset();
    });

    it("sends a request without a session to the login", async () => {
        const response = await proxy(await requestWith());
        expect(response.headers.get("location")).toBe("https://plannr.example.com/auth/login?returnTo=%2Fprojects%2FWEB%3Ftab%3Dall");
    });

    it("leaves a fresh session as it is", async () => {
        const response = await proxy(await requestWith({}));
        expect(response.headers.get("location")).toBeNull();
        expect(refreshSession).not.toHaveBeenCalled();
    });

    it("stores a refreshed session", async () => {
        refreshSession.mockResolvedValue({ accessToken: "new", expiresAt: now() + 300 });
        const response = await proxy(await requestWith({ expiresAt: now() + 10 }));
        expect(response.headers.get("location")).toBeNull();
        expect(response.cookies.get("plannr_session.0")?.value).toBeTruthy();
    });

    it("keeps the session after a failed refresh as long as the access token is valid", async () => {
        refreshSession.mockResolvedValue(undefined);
        const response = await proxy(await requestWith({ expiresAt: now() + 30 }));
        expect(response.headers.get("location")).toBeNull();
        expect(response.cookies.getAll()).toEqual([]);
    });

    it("ends the session after a failed refresh once the access token has expired", async () => {
        refreshSession.mockResolvedValue(undefined);
        const response = await proxy(await requestWith({ expiresAt: now() - 1 }));
        expect(response.headers.get("location")).toContain("/auth/login");
        expect(response.cookies.get("plannr_session.0")?.value).toBe("");
    });
});
