import { describe, expect, it } from "vitest";

import { contentSecurityPolicy } from "./contentSecurityPolicy";

describe("contentSecurityPolicy", () => {
    it("allows only scripts with the nonce and images of the instance, and no frames around the app", () => {
        const directives = contentSecurityPolicy({ nonce: "abc", isDevelopment: false }).split("; ");
        expect(directives).toContain("script-src 'self' 'nonce-abc' 'strict-dynamic'");
        expect(directives).toContain("img-src 'self' data: blob:");
        expect(directives).toContain("frame-ancestors 'none'");
    });

    it("allows eval only in development", () => {
        expect(contentSecurityPolicy({ nonce: "abc", isDevelopment: true })).toContain("'unsafe-eval'");
        expect(contentSecurityPolicy({ nonce: "abc", isDevelopment: false })).not.toContain("'unsafe-eval'");
    });
});
