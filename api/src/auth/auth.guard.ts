import { type CanActivate, type ExecutionContext, Inject, Injectable, UnauthorizedException } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import type { User } from "@src/users/user.entity.js";

import { AUTH_STRATEGIES, type AuthStrategy } from "./auth-strategy.js";
import { IS_PUBLIC_KEY } from "./public.decorator.js";
import { RequestRateLimiter } from "./request-rate-limiter.js";
import { getRequest, type RequestWithUser } from "./request-with-user.js";

// Logs every request in with the first strategy that recognizes its credential
@Injectable()
export class AuthGuard implements CanActivate {
    constructor(
        private readonly reflector: Reflector,
        @Inject(AUTH_STRATEGIES) private readonly strategies: AuthStrategy[],
        private readonly rateLimiter: RequestRateLimiter,
    ) {}

    async canActivate(context: ExecutionContext): Promise<boolean> {
        if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [context.getHandler(), context.getClass()])) {
            return true;
        }

        const request = getRequest(context);
        // The guard runs for every root field of a GraphQL request, those of a query at the same time. The login runs only once.
        request.login ??= this.logIn(request);
        request.user = await request.login;
        return true;
    }

    private async logIn(request: RequestWithUser): Promise<User> {
        for (const strategy of this.strategies) {
            const user = await strategy.authenticate(request);
            if (user) {
                this.rateLimiter.count(user.id);
                return user;
            }
        }
        throw new UnauthorizedException("Login required");
    }
}
