import { HttpException, Logger } from "@nestjs/common";
import type { GraphQLFormattedError } from "graphql";

const logger = new Logger("GraphQL");

// An unexpected error can carry SQL, values or host names in its message, so clients get a fixed text and the log the error itself.
// Exceptions of Plannr are written for the client and stay as they are.
export function hideInternalError(formattedError: GraphQLFormattedError, error: unknown): GraphQLFormattedError {
    if (formattedError.extensions?.code !== "INTERNAL_SERVER_ERROR" || isHttpException(error)) {
        return formattedError;
    }
    logger.error(error);
    return {
        message: "Internal server error",
        locations: formattedError.locations,
        path: formattedError.path,
        extensions: { code: "INTERNAL_SERVER_ERROR" },
    };
}

function isHttpException(error: unknown): boolean {
    let current = error;
    while (current instanceof Error) {
        if (current instanceof HttpException) {
            return true;
        }
        current = (current as { originalError?: unknown }).originalError;
    }
    return false;
}
