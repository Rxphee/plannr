import type { ExecutionContext } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import type { ApiToken } from "@src/api-tokens/entities/api-token.entity.js";
import { InstanceRolesService } from "@src/instance-roles/instance-roles.service.js";
import { User } from "@src/users/user.entity.js";
import { describe, expect, it } from "vitest";

import { AccessGuard } from "./access.guard.js";
import { ChecksReadOnlyTokens } from "./checks-read-only-tokens.decorator.js";
import type { RequestWithUser } from "./request-with-user.js";

const guard = new AccessGuard(new Reflector(), new InstanceRolesService(["ada@plannr.localhost"]));
const activeUser = Object.assign(new User(), { email: "max@plannr.localhost", isEmailVerified: true });
const readOnlyToken = { isReadOnly: true } as ApiToken;

class TestController {
    plain(): void {}

    @ChecksReadOnlyTokens()
    mcp(): void {}
}

function httpContext(request: Partial<RequestWithUser> & { method?: string }, handler = TestController.prototype.plain): ExecutionContext {
    return {
        getType: () => "http",
        getHandler: () => handler,
        switchToHttp: () => ({ getRequest: () => ({ headers: {}, method: "GET", ...request }) }),
    } as unknown as ExecutionContext;
}

function graphQLContext(operation: "query" | "mutation", request: Partial<RequestWithUser>): ExecutionContext {
    const args = [undefined, undefined, { req: { headers: {}, ...request } }, { operation: { operation } }];
    return { getType: () => "graphql", getHandler: () => undefined, getClass: () => undefined, getArgs: () => args } as unknown as ExecutionContext;
}

describe("AccessGuard", () => {
    it("lets active users and public routes pass", () => {
        expect(guard.canActivate(httpContext({ user: activeUser, method: "POST" }))).toBe(true);
        expect(guard.canActivate(httpContext({}))).toBe(true);
        expect(guard.canActivate(graphQLContext("mutation", { user: activeUser }))).toBe(true);
    });

    it("refuses a deactivated user, with every login", () => {
        const user = Object.assign(new User(), activeUser, { deactivatedAt: new Date() });
        expect(() => guard.canActivate(httpContext({ user }))).toThrow("deactivated");
        expect(() => guard.canActivate(graphQLContext("query", { user, apiToken: readOnlyToken }))).toThrow("deactivated");
    });

    it("never locks out the super-admin", () => {
        const user = Object.assign(new User(), { email: "ada@plannr.localhost", isEmailVerified: true, deactivatedAt: new Date() });
        expect(guard.canActivate(httpContext({ user }))).toBe(true);
    });

    it("lets a read-only token only read", () => {
        const request = { user: activeUser, apiToken: readOnlyToken };
        expect(guard.canActivate(graphQLContext("query", request))).toBe(true);
        expect(guard.canActivate(httpContext(request))).toBe(true);
        expect(() => guard.canActivate(graphQLContext("mutation", request))).toThrow("only read");
        expect(() => guard.canActivate(httpContext({ ...request, method: "POST" }))).toThrow("only read");
    });

    it("leaves marked routes to check read-only tokens themselves", () => {
        const context = httpContext({ user: activeUser, apiToken: readOnlyToken, method: "POST" }, TestController.prototype.mcp);
        expect(guard.canActivate(context)).toBe(true);
    });
});
