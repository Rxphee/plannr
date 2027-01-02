import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { MAX_REQUESTS_PER_MINUTE, RequestRateLimiter } from "./request-rate-limiter.js";

describe("RequestRateLimiter", () => {
    beforeEach(() => {
        vi.useFakeTimers();
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it("refuses a user above the limit until the next minute, but nobody else", () => {
        const rateLimiter = new RequestRateLimiter();
        for (let request = 0; request < MAX_REQUESTS_PER_MINUTE; request++) {
            rateLimiter.count("ada");
        }
        expect(() => rateLimiter.count("ada")).toThrow("Too many requests");
        expect(() => rateLimiter.count("grace")).not.toThrow();

        vi.advanceTimersByTime(60_000);
        expect(() => rateLimiter.count("ada")).not.toThrow();
    });
});
