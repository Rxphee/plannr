import { readFileSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { HttpException, Logger } from "@nestjs/common";
import { LIST_MAX_SIZE, SEARCH_MAX_LENGTH } from "@src/common/input-limits.js";
import { MAX_PAGE_SIZE } from "@src/common/pagination.args.js";
import { SortDirection } from "@src/common/sort.js";
import { EpicSortField } from "@src/epics/epic-sort.js";
import { IssuePriority, IssueStatus, IssueType } from "@src/issues/entities/issue.entity.js";
import { IssueSortField } from "@src/issues/issue-sort.js";
import { IssueView } from "@src/issues/issue-views.js";
import { ProjectStatus } from "@src/projects/entities/project.entity.js";
import { ProjectSortField } from "@src/projects/project-sort.js";
import type { User } from "@src/users/user.entity.js";
import { z } from "zod";

import type { McpToolsService } from "./mcp-tools.service.js";

const logger = new Logger("McpServer");

const { version } = JSON.parse(readFileSync(new URL("../../package.json", import.meta.url), "utf8")) as { version: string };

// Descriptions stay short, every client loads all tool definitions on start
const projectKey = z.string().describe("Project key, e.g. WEB");
const issueKey = z.string().describe("Issue key, e.g. WEB-12");
const epic = z.string().describe('Epic name or ID, e.g. "Design"');
const pagination = {
    offset: z.number().int().min(0).optional(),
    limit: z.number().int().min(1).max(MAX_PAGE_SIZE).optional().describe("Default 25"),
};
const labelNames = z.array(z.string()).max(LIST_MAX_SIZE).optional();
const dueDate = z.string().nullable().optional().describe("YYYY-MM-DD, null removes it");
const assignee = z.string().describe('"me", email or full name of a project member');
const direction = (defaults: string) => z.enum(SortDirection).optional().describe(`Needs sort. Default ${defaults}`);

const readOnly = { readOnlyHint: true, openWorldHint: false };

interface McpRequest {
    request: IncomingMessage;
    response: ServerResponse;
    // The parsed JSON body
    body: unknown;
    tools: McpToolsService;
    user: User;
    // Offers only the tools that change nothing
    isReadOnly: boolean;
}

// Stateless: every request gets its own server and transport, so nothing is kept between requests and the tools act as the user of the request.
// Answers are plain JSON instead of an event stream, the tools are quick and send no progress.
export async function handleMcpRequest({ request, response, body, tools, user, isReadOnly }: McpRequest): Promise<void> {
    const server = createMcpServer({ tools, user, isReadOnly });
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    response.on("close", () => {
        void transport.close();
        void server.close();
    });
    await server.connect(transport);
    await transport.handleRequest(request, response, body);
}

function createMcpServer({ tools, user, isReadOnly }: Pick<McpRequest, "tools" | "user" | "isReadOnly">): McpServer {
    const server = new McpServer(
        { name: "plannr", version },
        { instructions: "Plannr is an issue tracker: projects (key like WEB) contain epics, which group issues (key like WEB-12)." },
    );

    server.registerTool(
        "list_projects",
        {
            description: "List projects, by name unless sorted. Line: key · status · name",
            inputSchema: {
                statuses: z.array(z.enum(ProjectStatus)).max(LIST_MAX_SIZE).optional().describe("Default active and paused"),
                search: z.string().max(SEARCH_MAX_LENGTH).optional().describe("Part of name or key"),
                sort: z.enum(ProjectSortField).optional(),
                direction: direction("asc, desc for dates"),
                ...pagination,
            },
            annotations: readOnly,
        },
        async (args) => runTool(() => tools.listProjects(args, user)),
    );

    server.registerTool(
        "list_epics",
        {
            description: "List the epics of a project, General first, then by name unless sorted. Line: name · done/total issues · id",
            inputSchema: {
                project: projectKey,
                search: z.string().max(SEARCH_MAX_LENGTH).optional().describe("Part of the name"),
                sort: z.enum(EpicSortField).optional(),
                direction: direction("asc, desc for dates"),
                ...pagination,
            },
            annotations: readOnly,
        },
        async (args) => runTool(() => tools.listEpics(args, user)),
    );

    const createEpic = server.registerTool(
        "create_epic",
        {
            description: "Create an epic, which groups the issues of a feature or topic",
            inputSchema: { project: projectKey, name: z.string(), description: z.string().optional().describe("Markdown") },
            annotations: { openWorldHint: false },
        },
        async (args) => runTool(() => tools.createEpic(args, user)),
    );

    const updateEpic = server.registerTool(
        "update_epic",
        {
            description: "Rename an epic or change its description. Only the given fields change",
            inputSchema: {
                project: projectKey,
                epic,
                name: z.string().optional(),
                description: z.string().optional().describe("Markdown, replaces the old one"),
            },
            annotations: { idempotentHint: true, openWorldHint: false },
        },
        async (args) => runTool(() => tools.updateEpic(args, user)),
    );

    server.registerTool(
        "list_issues",
        {
            description: "List issues, newest first unless sorted. Line: key · type · priority · status · due date · title · @assignee · #labels",
            inputSchema: {
                project: projectKey.optional().describe("Project key; without, all active and paused projects"),
                view: z
                    .enum(IssueView)
                    .optional()
                    .describe(
                        "Open issues only. focus: high priority, due: soonest first, pullRequests: with a PR link, assignedToMe: assigned to you",
                    ),
                epic: epic.optional(),
                statuses: z.array(z.enum(IssueStatus)).max(LIST_MAX_SIZE).optional().describe("Default todo and inProgress, none with a view"),
                types: z.array(z.enum(IssueType)).max(LIST_MAX_SIZE).optional(),
                priorities: z.array(z.enum(IssuePriority)).max(LIST_MAX_SIZE).optional(),
                labels: labelNames.describe("Label names, any of them"),
                search: z.string().max(SEARCH_MAX_LENGTH).optional().describe("Part of the title, or an issue number"),
                sort: z.enum(IssueSortField).optional().describe("priority: high first, dueDate: soonest first, without a due date last"),
                direction: direction("desc, asc for title and dueDate"),
                ...pagination,
            },
            annotations: readOnly,
        },
        async (args) => runTool(() => tools.listIssues(args, user)),
    );

    server.registerTool(
        "get_issue",
        {
            description: "Get an issue with epic, assignee, links and Markdown description",
            inputSchema: { key: issueKey },
            annotations: readOnly,
        },
        async (args) => runTool(() => tools.getIssue(args, user)),
    );

    const createIssue = server.registerTool(
        "create_issue",
        {
            description: "Create an issue, in the epic General unless another is given",
            inputSchema: {
                project: projectKey,
                title: z.string(),
                epic: epic.optional(),
                assignee: assignee.optional(),
                type: z.enum(IssueType).optional().describe("Default task"),
                priority: z.enum(IssuePriority).optional().describe("Default normal"),
                dueDate,
                description: z.string().optional().describe("Markdown"),
                labels: labelNames.describe("Label names"),
            },
            annotations: { openWorldHint: false },
        },
        async (args) => runTool(() => tools.createIssue(args, user)),
    );

    const updateIssue = server.registerTool(
        "update_issue",
        {
            description: "Change an issue. Only the given fields change",
            inputSchema: {
                key: issueKey,
                title: z.string().optional(),
                epic: epic.optional(),
                assignee: assignee.nullable().optional().describe('"me", email or full name of a project member, null unassigns'),
                type: z.enum(IssueType).optional(),
                status: z.enum(IssueStatus).optional(),
                priority: z.enum(IssuePriority).optional(),
                dueDate,
                description: z.string().optional().describe("Markdown, replaces the old one"),
                addLinks: z.array(z.string()).max(LIST_MAX_SIZE).optional().describe("URLs, e.g. a GitHub pull request"),
                removeLinks: z.array(z.string()).max(LIST_MAX_SIZE).optional().describe("URLs"),
                addLabels: labelNames.describe("Label names"),
                removeLabels: labelNames,
            },
            annotations: { idempotentHint: true, openWorldHint: false },
        },
        async (args) => runTool(() => tools.updateIssue(args, user)),
    );

    // Without a storage the tool would only fail, so agents do not see it
    if (!isReadOnly && tools.canUploadImages) {
        server.registerTool(
            "upload_image",
            {
                description: "Upload a PNG, JPEG, GIF or WebP image (at most 10 MB) to a project. Returns a Markdown line for a description",
                inputSchema: {
                    project: projectKey,
                    data: z.string().describe("Base64 or data URL"),
                    name: z.string().optional().describe("Alt text"),
                },
                annotations: { openWorldHint: false },
            },
            async (args) => runTool(() => tools.uploadImage(args, user)),
        );
    }

    if (isReadOnly) {
        for (const tool of [createEpic, updateEpic, createIssue, updateIssue]) {
            tool.remove();
        }
    }

    return server;
}

// Errors the user can correct, like a wrong key, are shown to the agent, anything else stays in the log
async function runTool(tool: () => Promise<string>): Promise<CallToolResult> {
    try {
        return { content: [{ type: "text", text: await tool() }] };
    } catch (error) {
        if (error instanceof HttpException && error.getStatus() < 500) {
            return { content: [{ type: "text", text: error.message }], isError: true };
        }
        logger.error(error);
        return { content: [{ type: "text", text: "The tool failed unexpectedly" }], isError: true };
    }
}
