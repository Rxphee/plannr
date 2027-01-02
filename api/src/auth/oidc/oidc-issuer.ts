import { ServiceUnavailableException, UnauthorizedException } from "@nestjs/common";
import { createRemoteJWKSet, errors, type JWTPayload, jwtVerify } from "jose";

const REQUEST_TIMEOUT_IN_MILLISECONDS = 5000;

export interface OidcIssuerOptions {
    // e.g. https://id.example.com, exactly as the identity provider names itself in its tokens
    issuer: string;
    // The audience the access tokens must be issued for, e.g. the project ID in Zitadel
    audience: string;
    // The client the access tokens must be issued to, e.g. the web app. Without it, every client with the audience can log in.
    clientId?: string;
}

interface IssuerMetadata {
    jwks: ReturnType<typeof createRemoteJWKSet>;
    userInfoEndpoint: string;
}

export type AccessTokenPayload = JWTPayload & { sub: string };

// The identity provider as the API sees it: it checks access tokens against the provider's keys and reads the profile of their user
export class OidcIssuer {
    private metadata: Promise<IssuerMetadata> | undefined;

    constructor(private readonly options: OidcIssuerOptions) {}

    // Throws a JOSEError if the token is not signed by the issuer, expired or meant for another audience or client
    async verifyAccessToken(token: string): Promise<AccessTokenPayload> {
        const { jwks } = await this.loadMetadata();
        const { payload } = await jwtVerify(token, jwks, {
            issuer: this.options.issuer,
            audience: this.options.audience,
            requiredClaims: ["exp"],
        }).catch((error: unknown) => {
            // jose reports a failed download of the keys as a timeout, a generic or a network error, which says nothing about the token
            const isTokenError = error instanceof errors.JOSEError && !["ERR_JWKS_TIMEOUT", "ERR_JOSE_GENERIC"].includes(error.code);
            throw isTokenError ? error : providerUnavailable(error);
        });
        if (!payload.sub) {
            throw new errors.JWTClaimValidationFailed("The access token has no subject", payload, "sub", "missing");
        }
        // The standard claim is client_id (RFC 9068), some providers send azp
        if (this.options.clientId && (payload.client_id ?? payload.azp) !== this.options.clientId) {
            throw new errors.JWTClaimValidationFailed("The access token belongs to another client", payload, "client_id", "check_failed");
        }
        return { ...payload, sub: payload.sub };
    }

    async fetchUserInfo(accessToken: string): Promise<unknown> {
        const { userInfoEndpoint } = await this.loadMetadata();
        const response = await request(userInfoEndpoint, { authorization: `Bearer ${accessToken}`, accept: "application/json" });
        // The user signed out or was deactivated after the token was issued
        if (response.status === 401 || response.status === 403) {
            throw new UnauthorizedException("The identity provider does not accept the access token anymore");
        }
        if (!response.ok) {
            throw providerUnavailable(new Error(`The userinfo endpoint answered with status ${response.status}`));
        }
        return response.json();
    }

    // Discovered on first use, so the API starts without the identity provider (e.g. for console commands and in CI)
    private loadMetadata(): Promise<IssuerMetadata> {
        this.metadata ??= this.discover().catch((error: unknown) => {
            this.metadata = undefined;
            throw error;
        });
        return this.metadata;
    }

    private async discover(): Promise<IssuerMetadata> {
        const response = await request(`${this.options.issuer.replace(/\/$/, "")}/.well-known/openid-configuration`);
        if (!response.ok) {
            throw providerUnavailable(new Error(`The OIDC discovery answered with status ${response.status}`));
        }
        const metadata = (await response.json()) as { issuer?: string; jwks_uri?: string; userinfo_endpoint?: string };
        if (metadata.issuer !== this.options.issuer) {
            throw new Error(`The identity provider calls itself ${metadata.issuer} instead of ${this.options.issuer}`);
        }
        if (!metadata.jwks_uri || !metadata.userinfo_endpoint) {
            throw new Error("The identity provider names no JWKS or userinfo endpoint");
        }
        return { jwks: createRemoteJWKSet(new URL(metadata.jwks_uri)), userInfoEndpoint: metadata.userinfo_endpoint };
    }
}

async function request(url: string, headers?: Record<string, string>): Promise<Response> {
    try {
        return await fetch(url, { headers, signal: AbortSignal.timeout(REQUEST_TIMEOUT_IN_MILLISECONDS) });
    } catch (error) {
        throw providerUnavailable(error);
    }
}

function providerUnavailable(cause: unknown): ServiceUnavailableException {
    return new ServiceUnavailableException("The identity provider cannot be reached", { cause });
}
