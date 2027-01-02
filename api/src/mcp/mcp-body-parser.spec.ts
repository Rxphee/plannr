import "reflect-metadata";

import type { IncomingMessage, ServerResponse } from "node:http";

import { Body, type CanActivate, Controller, type ExecutionContext, Injectable, Module, Post, Req, Res, UseGuards } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { useJsonBodyParser } from "@src/common/json-body-parser.js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { readMcpBody } from "./mcp-body-parser.js";

@Injectable()
class LoginGuard implements CanActivate {
    canActivate(context: ExecutionContext): boolean {
        return context.switchToHttp().getRequest<IncomingMessage>().headers.authorization !== undefined;
    }
}

@Controller()
class EchoController {
    @Post("mcp")
    @UseGuards(LoginGuard)
    async mcp(@Req() request: IncomingMessage, @Res() response: ServerResponse): Promise<void> {
        const body = (await readMcpBody(request, response)) as { text: string };
        response.end(String(body.text.length));
    }

    @Post("graphql")
    graphQL(@Body() body: { text: string }): number {
        return body.text.length;
    }
}

@Module({ controllers: [EchoController] })
class EchoModule {}

const MEGABYTE = 1024 * 1024;

describe("request bodies", () => {
    let app: NestExpressApplication;
    let url: string;

    beforeAll(async () => {
        app = await NestFactory.create<NestExpressApplication>(EchoModule, { logger: false, bodyParser: false });
        useJsonBodyParser(app, { exclude: "/mcp" });
        await app.listen(0, "127.0.0.1");
        url = await app.getUrl();
    });

    afterAll(async () => {
        await app.close();
    });

    async function post(path: string, body: string, headers: Record<string, string> = {}): Promise<{ status: number; body: string }> {
        const response = await fetch(`${url}${path}`, { method: "POST", headers: { "content-type": "application/json", ...headers }, body });
        return { status: response.status, body: await response.text() };
    }

    const textOf = (length: number) => JSON.stringify({ text: "x".repeat(length) });
    const login = { authorization: "Bearer token" };

    it("takes an image on the MCP route after the login", async () => {
        expect(await post("/mcp", textOf(13 * MEGABYTE), login)).toEqual({ status: 201, body: String(13 * MEGABYTE) });
    });

    it("refuses the MCP route without reading the body when the login is missing", async () => {
        expect((await post("/mcp", "no JSON")).status).toBe(403);
    });

    it("answers a body that is too large or no JSON with the matching status", async () => {
        expect((await post("/mcp", textOf(16 * MEGABYTE), login)).status).toBe(413);
        expect((await post("/mcp", "no JSON", login)).status).toBe(400);
    });

    it("takes at most 100 kB on every other route", async () => {
        expect(await post("/graphql", textOf(1000))).toEqual({ status: 201, body: "1000" });
        expect((await post("/graphql", textOf(300 * 1024), login)).status).toBe(413);
    });
});
