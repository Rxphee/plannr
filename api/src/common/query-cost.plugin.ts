import type { ApolloServerPlugin } from "@apollo/server";
import { getNamedType, getNullableType, GraphQLError, isCompositeType, isListType } from "graphql";
import { type ComplexityEstimator, getComplexity } from "graphql-query-complexity";

import { MAX_PAGE_SIZE } from "./pagination.args.js";

// The most expensive query of the web app, a full page of the issue list, costs about 6000
const MAX_QUERY_COST = 10_000;

// Tokens of one GraphQL document. Parsing and validating happen before the login, and validating takes quadratic time.
export const MAX_QUERY_TOKENS = 2000;

const ROOT_FIELD_COST = 10;

// Assumed for lists without a limit argument, e.g. the labels of an issue
const UNPAGINATED_LIST_SIZE = 10;

// Every field costs 1, the fields below a list count once per entry
const estimateCost: ComplexityEstimator = ({ type, field, args, childComplexity }) => {
    if (type.name.startsWith("__")) {
        return 0;
    }
    const isRootField = type.name === "Query" || type.name === "Mutation";
    const ownCost = isRootField ? ROOT_FIELD_COST : 1;
    if (!isCompositeType(getNamedType(field.type))) {
        return ownCost;
    }
    if (typeof args.limit === "number") {
        // Limits out of range are refused later by the validation of the arguments
        return ownCost + Math.min(Math.max(args.limit, 1), MAX_PAGE_SIZE) * childComplexity;
    }
    const isUnpaginatedList = isListType(getNullableType(field.type)) && !type.name.startsWith("Paginated");
    return ownCost + (isUnpaginatedList ? UNPAGINATED_LIST_SIZE : 1) * childComplexity;
};

function costOf(options: Omit<Parameters<typeof getComplexity>[0], "estimators">): number {
    try {
        return getComplexity({ ...options, estimators: [estimateCost] });
    } catch (error) {
        // Variables of the wrong type, or more fields than the library visits
        throw new GraphQLError(error instanceof Error ? error.message : "Invalid query", { extensions: { code: "BAD_USER_INPUT" } });
    }
}

// Refuses a query before it runs if it asks for too much at once, e.g. the members of every project, or the same list under many aliases
export const queryCostPlugin: ApolloServerPlugin = {
    async requestDidStart() {
        return {
            async didResolveOperation({ schema, document, request }) {
                const cost = costOf({ schema, query: document, operationName: request.operationName, variables: request.variables });
                if (cost > MAX_QUERY_COST) {
                    throw new GraphQLError(
                        `The query is too expensive: it costs ${cost}, at most ${MAX_QUERY_COST} are allowed. Ask for fewer fields or a smaller limit.`,
                        {
                            extensions: { code: "QUERY_TOO_EXPENSIVE", http: { status: 400 } },
                        },
                    );
                }
            },
        };
    },
};
