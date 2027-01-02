import { describe, expect, it } from "vitest";

import { parseReturnTo } from "./returnTo";

describe("parseReturnTo", () => {
    it("keeps a path of the app with its search params", () => {
        expect(parseReturnTo("/projects/WEB/issues?status=all")).toBe("/projects/WEB/issues?status=all");
    });

    it("keeps the hash and encoded characters", () => {
        expect(parseReturnTo("/projects/WEB/issues?search=a%26b%2F%2Fc#links")).toBe("/projects/WEB/issues?search=a%26b%2F%2Fc#links");
    });

    it.each([
        null,
        "",
        "projects",
        "https://evil.example.com",
        "//evil.example.com",
        "/\\evil.example.com",
        "/auth/callback",
        "/projects/../auth/login",
        "/.//evil.example.com",
        "/projects/..//evil.example.com",
        "//[",
    ])("falls back to the start page for %s", (value) => {
        expect(parseReturnTo(value)).toBe("/");
    });

    // The URL parser drops these characters, which turns the value into //evil.example.com
    it.each(["%09", "%0A", "%0D"])("falls back to the start page for a path with %s before the second slash", (character) => {
        for (const slash of ["/", "\\"]) {
            expect(parseReturnTo(decodeURIComponent(`/${character}${slash}evil.example.com`))).toBe("/");
        }
    });
});
