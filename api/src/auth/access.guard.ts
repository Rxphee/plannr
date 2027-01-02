import { type CanActivate, type ExecutionContext, ForbiddenException, Injectable, UnauthorizedException } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { GqlExecutionContext } from "@nestjs/graphql";
import { InstanceRolesService } from "@src/instance-roles/instance-roles.service.js";
import type { GraphQLResolveInfo } from "graphql";

import { CHECKS_READ_ONLY_TOKENS_KEY } from "./checks-read-only-tokens.decorator.js";
import { getRequest } from "./request-with-user.js";

// Runs after the login of AuthGuard and refuses deactivated users and, for everything that changes data, read-only API tokens
@Injectable()
export class AccessGuard implements CanActivate {
    constructor(
        private readonly reflector: Reflector,
        private readonly instanceRoles: InstanceRolesService,
    ) {}

    canActivate(context: ExecutionContext): boolean {
        const { user, apiToken } = getRequest(context);
        // A public route
        if (!user) {
            return true;
        }
        if (this.instanceRoles.isDeactivated(user)) {
            throw new UnauthorizedException("This user is deactivated");
        }
        if (apiToken?.isReadOnly && this.changesData(context)) {
            throw new ForbiddenException("This API token can only read");
        }
        return true;
    }

    private changesData(context: ExecutionContext): boolean {
        if (context.getType<"graphql">() === "graphql") {
            return GqlExecutionContext.create(context).getInfo<GraphQLResolveInfo>().operation.operation !== "query";
        }
        if (this.reflector.get<boolean>(CHECKS_READ_ONLY_TOKENS_KEY, context.getHandler())) {
            return false;
        }
        return context.switchToHttp().getRequest<{ method: string }>().method !== "GET";
    }
}
