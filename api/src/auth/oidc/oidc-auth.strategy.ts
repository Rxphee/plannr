import { createHash } from "node:crypto";

import { Injectable, Logger, ServiceUnavailableException, UnauthorizedException } from "@nestjs/common";
import type { User } from "@src/users/user.entity.js";
import { UsersService } from "@src/users/users.service.js";
import { plainToInstance } from "class-transformer";
import { validate } from "class-validator";
import { errors } from "jose";

import type { AuthStrategy } from "../auth-strategy.js";
import { getBearerToken, type RequestWithUser } from "../request-with-user.js";
import { type AccessTokenPayload, OidcIssuer } from "./oidc-issuer.js";
import { UserInfoClaims } from "./user-info-claims.js";

// How long a user who was deactivated at the identity provider, or whose session ended there, stays logged in at most
const SYNC_INTERVAL_IN_MILLISECONDS = 5 * 60_000;

const FORGET_TOKENS_AFTER_IN_MILLISECONDS = 24 * 60 * 60_000;

// Logs in with the access token of the OIDC login (a JWT). Users are created on their first login.
@Injectable()
export class OidcAuthStrategy implements AuthStrategy {
    private readonly logger = new Logger(OidcAuthStrategy.name);
    // When the claims of each token were last synced, by the hash of the token, so the userinfo endpoint is not asked on every request
    private readonly syncTimes = new Map<string, number>();

    constructor(
        private readonly issuer: OidcIssuer,
        private readonly usersService: UsersService,
    ) {}

    async authenticate(request: RequestWithUser): Promise<User | undefined> {
        const token = getBearerToken(request);
        // Other bearer tokens are no JWT and belong to another strategy
        if (!token || token.split(".").length !== 3) {
            return undefined;
        }

        const payload = await this.verify(token);
        const tokenHash = createHash("sha256").update(token).digest("base64");
        const syncTime = this.syncTimes.get(tokenHash);
        // Missing e.g. after the fixtures reset the database
        const syncedUser = syncTime === undefined ? null : await this.usersService.findByOidcSubject(payload.sub);
        if (syncedUser && syncTime !== undefined && Date.now() - syncTime < SYNC_INTERVAL_IN_MILLISECONDS) {
            return syncedUser;
        }

        let claims: UserInfoClaims;
        try {
            claims = await this.fetchUserInfoClaims(token, payload.sub);
        } catch (error) {
            // A short outage of the identity provider logs out nobody whose token is still valid
            if (syncedUser && error instanceof ServiceUnavailableException) {
                return syncedUser;
            }
            throw error;
        }
        const user = await this.usersService.syncIdentity({
            oidcSubject: claims.sub,
            email: claims.email,
            isEmailVerified: claims.email_verified ?? false,
            firstName: claims.given_name,
            lastName: claims.family_name,
        });
        this.rememberSync(tokenHash);
        return user;
    }

    private rememberSync(tokenHash: string): void {
        const now = Date.now();
        for (const [otherTokenHash, syncTime] of this.syncTimes) {
            // Long enough to cover an outage of the identity provider, tokens live for hours
            if (now - syncTime > FORGET_TOKENS_AFTER_IN_MILLISECONDS) {
                this.syncTimes.delete(otherTokenHash);
            }
        }
        this.syncTimes.set(tokenHash, now);
    }

    private async verify(token: string): Promise<AccessTokenPayload> {
        try {
            return await this.issuer.verifyAccessToken(token);
        } catch (error) {
            if (error instanceof errors.JOSEError) {
                throw new UnauthorizedException("The access token is invalid or expired");
            }
            throw error;
        }
    }

    private async fetchUserInfoClaims(token: string, subject: string): Promise<UserInfoClaims> {
        const claims = plainToInstance(UserInfoClaims, await this.issuer.fetchUserInfo(token));
        const validationErrors = await validate(claims);
        if (validationErrors.length > 0) {
            this.logger.warn(`Invalid userinfo claims for ${subject}: ${validationErrors.map(({ property }) => property).join(", ")}`);
            throw new UnauthorizedException("The identity provider sent no valid email address, first and last name");
        }
        // Required by OIDC, otherwise the claims could belong to another user
        if (claims.sub !== subject) {
            throw new UnauthorizedException("The userinfo belongs to another subject than the access token");
        }
        return claims;
    }
}
