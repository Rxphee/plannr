import type { IncomingMessage, ServerResponse } from "node:http";

import { MAX_IMAGE_SIZE } from "@src/images/image-type.js";
import { json } from "express";

// Room for the largest image as Base64 (4 characters per 3 bytes) and the rest of the request
const MCP_BODY_LIMIT = Math.ceil(MAX_IMAGE_SIZE / 3) * 4 + 1024 * 1024;

const parseJson = json({ limit: MCP_BODY_LIMIT });

// upload_image takes images as Base64, which exceeds the limit of the other routes.
// Called by the controller, so nobody can send a body of this size without a login.
export async function readMcpBody(request: IncomingMessage, response: ServerResponse): Promise<unknown> {
    await new Promise<void>((resolve, reject) => {
        parseJson(request, response, (error?: Error) => (error ? reject(error) : resolve()));
    });
    return (request as IncomingMessage & { body?: unknown }).body;
}
