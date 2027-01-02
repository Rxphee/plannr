import { Logger, NotFoundException } from "@nestjs/common";
import { GraphQLError } from "graphql";
import { describe, expect, it, vi } from "vitest";

import { hideInternalError } from "./hide-internal-error.js";

describe("hideInternalError", () => {
    const path = ["issue"];

    it("replaces the message of an unexpected error and logs the error", () => {
        const logError = vi.spyOn(Logger.prototype, "error").mockImplementation(() => undefined);
        const message = 'insert into "User" ("email") values (\'ada@example.com\')';
        const error = new GraphQLError(message, { originalError: new Error(message) });

        const hiddenError = hideInternalError({ message, path, extensions: { code: "INTERNAL_SERVER_ERROR", stacktrace: [message] } }, error);

        expect(hiddenError).toEqual({ message: "Internal server error", path, extensions: { code: "INTERNAL_SERVER_ERROR" } });
        expect(logError).toHaveBeenCalledWith(error);
    });

    it("keeps exceptions that are meant for the client", () => {
        const formattedError = { message: "The issue does not exist", path, extensions: { code: "INTERNAL_SERVER_ERROR" } };
        const error = new GraphQLError(formattedError.message, { originalError: new NotFoundException(formattedError.message) });
        expect(hideInternalError(formattedError, error)).toBe(formattedError);
    });

    it("keeps errors with another code", () => {
        const formattedError = { message: "Unauthorized", extensions: { code: "UNAUTHENTICATED" } };
        expect(hideInternalError(formattedError, new GraphQLError("Unauthorized"))).toBe(formattedError);
    });
});
