import { SetMetadata } from "@nestjs/common";

export const CHECKS_READ_ONLY_TOKENS_KEY = "checksReadOnlyTokens";

// Marks a route that is no GET and still takes read-only API tokens, because it keeps them from changing data itself
export const ChecksReadOnlyTokens = () => SetMetadata(CHECKS_READ_ONLY_TOKENS_KEY, true);
