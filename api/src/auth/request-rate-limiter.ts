import { HttpException, HttpStatus, Injectable } from "@nestjs/common";

const WINDOW_IN_MILLISECONDS = 60_000;

// Far above what a person or an AI agent needs: a page of the web app sends about five requests
export const MAX_REQUESTS_PER_MINUTE = 600;

// Counts the requests of each user, however the user logs in. In memory, as an instance runs a single API process.
@Injectable()
export class RequestRateLimiter {
    private windowStart = 0;
    private readonly requestCounts = new Map<string, number>();

    count(userId: string): void {
        const now = Date.now();
        if (now - this.windowStart >= WINDOW_IN_MILLISECONDS) {
            this.windowStart = now;
            this.requestCounts.clear();
        }
        const requestCount = (this.requestCounts.get(userId) ?? 0) + 1;
        this.requestCounts.set(userId, requestCount);
        if (requestCount > MAX_REQUESTS_PER_MINUTE) {
            throw new HttpException("Too many requests, try again in a minute", HttpStatus.TOO_MANY_REQUESTS);
        }
    }
}
