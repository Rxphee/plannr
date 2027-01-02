import type { IncomingMessage, ServerResponse } from "node:http";

import { BadRequestException, Controller, Delete, Get, Post, Req, Res } from "@nestjs/common";
import { ChecksReadOnlyTokens } from "@src/auth/checks-read-only-tokens.decorator.js";
import { CurrentUser } from "@src/auth/current-user.decorator.js";
import type { RequestWithUser } from "@src/auth/request-with-user.js";
import type { User } from "@src/users/user.entity.js";

import { readMcpBody } from "./mcp-body-parser.js";
import { handleMcpRequest } from "./mcp-server.js";
import { McpToolsService } from "./mcp-tools.service.js";

// The MCP interface at /api/mcp (Streamable HTTP), logged in like every other request, e.g. with an API token
@Controller("mcp")
export class McpController {
    constructor(private readonly mcpToolsService: McpToolsService) {}

    @Post()
    @ChecksReadOnlyTokens()
    async handle(@Req() request: IncomingMessage & RequestWithUser, @Res() response: ServerResponse, @CurrentUser() user: User): Promise<void> {
        const body = await readMcpBody(request, response);
        // A batch would run any number of tools as one request and so get around the rate limit
        if (Array.isArray(body)) {
            throw new BadRequestException("Send one message per request, batches are not supported");
        }
        const isReadOnly = request.apiToken?.isReadOnly ?? false;
        await handleMcpRequest({ request, response, body, tools: this.mcpToolsService, user, isReadOnly });
    }

    // Without sessions there is no event stream to open (GET) and no session to end (DELETE)
    @Get()
    rejectGet(@Res() response: ServerResponse): void {
        rejectMethod(response);
    }

    @Delete()
    rejectDelete(@Res() response: ServerResponse): void {
        rejectMethod(response);
    }
}

function rejectMethod(response: ServerResponse): void {
    response.writeHead(405, { allow: "POST", "content-type": "application/json" });
    response.end(JSON.stringify({ jsonrpc: "2.0", error: { code: -32000, message: "Method not allowed" }, id: null }));
}
