import { describe, expect, it } from "vitest";

import { parseSearch, SEARCH_MAX_LENGTH } from "./search";

describe("parseSearch", () => {
    it("trims the search", () => {
        expect(parseSearch({ search: " header " })).toBe("header");
    });

    it("cuts off a search that the API would refuse", () => {
        expect(parseSearch({ search: "a".repeat(500) })).toHaveLength(SEARCH_MAX_LENGTH);
    });

    it("takes the first of repeated params", () => {
        expect(parseSearch({ search: ["header", "footer"] })).toBe("header");
    });

    it.each([[{}], [{ search: "" }], [{ search: "   " }]])("leaves out an empty search in %o", (searchParams) => {
        expect(parseSearch(searchParams)).toBeUndefined();
    });
});
