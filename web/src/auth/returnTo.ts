// Never requested, it only gives the URL parser an origin to resolve paths against
const PLACEHOLDER_ORIGIN = "http://plannr.invalid";

// Only paths of this app, so the login cannot be abused as an open redirect to another site. The value goes through the URL parser
// before the check, because the parser drops tabs and line breaks: "/\t/evil.example" looks like a path but leads to another host.
export function parseReturnTo(value: string | null | undefined): string {
    if (!value?.startsWith("/") || !URL.canParse(value, PLACEHOLDER_ORIGIN)) {
        return "/";
    }
    const { origin, pathname, search, hash } = new URL(value, PLACEHOLDER_ORIGIN);
    // A path like "/.//evil.example" stays on the origin here, but its normalized form "//evil.example" would leave it
    if (origin !== PLACEHOLDER_ORIGIN || pathname.startsWith("//") || pathname.startsWith("/auth/")) {
        return "/";
    }
    return `${pathname}${search}${hash}`;
}
