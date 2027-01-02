import { ServiceUnavailableException, UnauthorizedException } from "@nestjs/common";
import type { User } from "@src/users/user.entity.js";
import type { UsersService } from "@src/users/users.service.js";
import { errors } from "jose";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { RequestWithUser } from "../request-with-user.js";
import { OidcAuthStrategy } from "./oidc-auth.strategy.js";
import type { OidcIssuer } from "./oidc-issuer.js";

const accessToken = "header.payload.signature";
const userInfo = { sub: "user-1", email: "Erika@Example.com", email_verified: true, given_name: "Erika", family_name: "Mustermann" };
const user = { id: "1", oidcSubject: "user-1" } as User;

function request(authorization?: string): RequestWithUser {
    return { headers: { authorization } };
}

describe("OidcAuthStrategy", () => {
    let issuer: { verifyAccessToken: ReturnType<typeof vi.fn>; fetchUserInfo: ReturnType<typeof vi.fn> };
    let usersService: { findByOidcSubject: ReturnType<typeof vi.fn>; syncIdentity: ReturnType<typeof vi.fn> };
    let strategy: OidcAuthStrategy;

    beforeEach(() => {
        issuer = {
            verifyAccessToken: vi.fn().mockResolvedValue({ sub: "user-1" }),
            fetchUserInfo: vi.fn().mockResolvedValue(userInfo),
        };
        usersService = { findByOidcSubject: vi.fn().mockResolvedValue(user), syncIdentity: vi.fn().mockResolvedValue(user) };
        strategy = new OidcAuthStrategy(issuer as unknown as OidcIssuer, usersService as unknown as UsersService);
    });

    it("leaves requests without a bearer token to other strategies", async () => {
        await expect(strategy.authenticate(request())).resolves.toBeUndefined();
        await expect(strategy.authenticate(request("Basic dXNlcjpwYXNz"))).resolves.toBeUndefined();
    });

    it("leaves bearer tokens that are no JWT to other strategies", async () => {
        await expect(strategy.authenticate(request("Bearer plannr_personal-api-token"))).resolves.toBeUndefined();
        expect(issuer.verifyAccessToken).not.toHaveBeenCalled();
    });

    it("rejects an invalid access token", async () => {
        issuer.verifyAccessToken.mockRejectedValue(new errors.JWTExpired("expired", {}));
        await expect(strategy.authenticate(request(`Bearer ${accessToken}`))).rejects.toThrow(UnauthorizedException);
    });

    it("creates or updates the user from the userinfo claims", async () => {
        await expect(strategy.authenticate(request(`Bearer ${accessToken}`))).resolves.toBe(user);

        expect(issuer.fetchUserInfo).toHaveBeenCalledWith(accessToken);
        expect(usersService.syncIdentity).toHaveBeenCalledWith({
            oidcSubject: "user-1",
            email: "erika@example.com",
            isEmailVerified: true,
            firstName: "Erika",
            lastName: "Mustermann",
        });
    });

    it("takes over an unverified email address as unverified", async () => {
        issuer.fetchUserInfo.mockResolvedValue({ ...userInfo, email_verified: false });
        await strategy.authenticate(request(`Bearer ${accessToken}`));
        expect(usersService.syncIdentity).toHaveBeenCalledWith(expect.objectContaining({ isEmailVerified: false }));
    });

    it("treats a missing email_verified claim as unverified", async () => {
        const { email_verified: _emailVerified, ...userInfoWithoutVerification } = userInfo;
        issuer.fetchUserInfo.mockResolvedValue(userInfoWithoutVerification);
        await strategy.authenticate(request(`Bearer ${accessToken}`));
        expect(usersService.syncIdentity).toHaveBeenCalledWith(expect.objectContaining({ isEmailVerified: false }));
    });

    it("syncs the claims only once per access token", async () => {
        await strategy.authenticate(request(`Bearer ${accessToken}`));
        await strategy.authenticate(request(`Bearer ${accessToken}`));
        expect(usersService.syncIdentity).toHaveBeenCalledTimes(1);
        expect(usersService.findByOidcSubject).toHaveBeenCalledWith("user-1");

        await strategy.authenticate(request("Bearer another.access.token"));
        expect(usersService.syncIdentity).toHaveBeenCalledTimes(2);
    });

    describe("five minutes after the last sync", () => {
        beforeEach(async () => {
            vi.useFakeTimers();
            await strategy.authenticate(request(`Bearer ${accessToken}`));
            vi.advanceTimersByTime(5 * 60_000);
        });

        afterEach(() => {
            vi.useRealTimers();
        });

        it("syncs the claims again", async () => {
            await strategy.authenticate(request(`Bearer ${accessToken}`));
            expect(usersService.syncIdentity).toHaveBeenCalledTimes(2);
        });

        it("logs out a user the identity provider does not accept anymore", async () => {
            issuer.fetchUserInfo.mockRejectedValue(new UnauthorizedException());
            await expect(strategy.authenticate(request(`Bearer ${accessToken}`))).rejects.toThrow(UnauthorizedException);
        });

        it("keeps the user logged in while the identity provider cannot be reached", async () => {
            issuer.fetchUserInfo.mockRejectedValue(new ServiceUnavailableException());
            await expect(strategy.authenticate(request(`Bearer ${accessToken}`))).resolves.toBe(user);
        });
    });

    it("syncs again if the user is gone", async () => {
        await strategy.authenticate(request(`Bearer ${accessToken}`));
        usersService.findByOidcSubject.mockResolvedValue(null);
        await strategy.authenticate(request(`Bearer ${accessToken}`));
        expect(usersService.syncIdentity).toHaveBeenCalledTimes(2);
    });

    it("rejects claims without a valid email address", async () => {
        issuer.fetchUserInfo.mockResolvedValue({ ...userInfo, email: "no-email" });
        await expect(strategy.authenticate(request(`Bearer ${accessToken}`))).rejects.toThrow(UnauthorizedException);
        expect(usersService.syncIdentity).not.toHaveBeenCalled();
    });

    it("rejects claims of another subject", async () => {
        issuer.fetchUserInfo.mockResolvedValue({ ...userInfo, sub: "user-2" });
        await expect(strategy.authenticate(request(`Bearer ${accessToken}`))).rejects.toThrow(UnauthorizedException);
        expect(usersService.syncIdentity).not.toHaveBeenCalled();
    });
});
