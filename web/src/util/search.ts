type SearchParams = Record<string, string | string[] | undefined>;

// The API refuses a longer search
export const SEARCH_MAX_LENGTH = 200;

// The search of a list from the search param `search`, without an empty one
export function parseSearch(searchParams: SearchParams): string | undefined {
    const value = searchParams.search;
    return (Array.isArray(value) ? value[0] : value)?.trim().slice(0, SEARCH_MAX_LENGTH) || undefined;
}
