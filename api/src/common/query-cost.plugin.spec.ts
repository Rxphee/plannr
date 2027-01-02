import { ApolloServer } from "@apollo/server";
import { buildSchema } from "graphql";
import { describe, expect, it } from "vitest";

import { queryCostPlugin } from "./query-cost.plugin.js";

const schema = buildSchema(`
    type Query { projects(offset: Int = 0, limit: Int! = 25): PaginatedProjects, currentUser: User }
    type PaginatedProjects { nodes: [Project!]!, totalCount: Int! }
    type Project { id: ID!, labels: [Label!]!, members(limit: Int! = 25): PaginatedMembers }
    type PaginatedMembers { nodes: [User!]!, totalCount: Int! }
    type Label { id: ID!, name: String! }
    type User { id: ID! }
`);

async function errorCodeOf(query: string, variables?: Record<string, unknown>): Promise<unknown> {
    const server = new ApolloServer({ schema, plugins: [queryCostPlugin] });
    const response = await server.executeOperation({ query, variables });
    return response.body.kind === "single" ? response.body.singleResult.errors?.[0]?.extensions?.code : undefined;
}

describe("queryCostPlugin", () => {
    it("lets a full page with its relations pass", async () => {
        expect(
            await errorCodeOf("query($limit: Int!) { projects(limit: $limit) { totalCount nodes { id labels { id name } } } }", { limit: 100 }),
        ).toBeUndefined();
    });

    it.each([
        ["pages in pages", "{ projects(limit: 100) { nodes { members(limit: 100) { nodes { id } } } } }"],
        [
            "pages in pages in a fragment",
            "{ projects(limit: 100) { ...P } } fragment P on PaginatedProjects { nodes { members(limit: 100) { nodes { id } } } }",
        ],
        ["the same field under many aliases", `{ ${Array.from({ length: 1000 }, (_, index) => `a${index}: currentUser { id }`).join(" ")} }`],
    ])("refuses %s", async (_name, query) => {
        expect(await errorCodeOf(query)).toBe("QUERY_TOO_EXPENSIVE");
    });

    it("leaves a limit out of range to the validation of the arguments", async () => {
        expect(await errorCodeOf("{ projects(limit: 1000000) { totalCount } }")).toBeUndefined();
    });

    it("reports variables of the wrong type", async () => {
        expect(await errorCodeOf("query($limit: Int!) { projects(limit: $limit) { totalCount } }", { limit: "all" })).toBe("BAD_USER_INPUT");
    });

    it("lets introspection pass for GraphiQL in development", async () => {
        expect(await errorCodeOf("{ __schema { types { fields { type { ofType { ofType { name } } } } } } }")).not.toBe("QUERY_TOO_EXPENSIVE");
    });
});
