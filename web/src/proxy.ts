import { appUrl, refreshSession } from "@src/auth/oidc";
import {
    isExpired,
    needsRefresh,
    readSessionCookies,
    sealSession,
    splitSessionCookies,
    staleSessionCookieNames,
    unsealSession,
    writeSessionCookies,
} from "@src/auth/session";
import { CONTENT_SECURITY_POLICY_HEADER, contentSecurityPolicy } from "@src/util/contentSecurityPolicy";
import { type NextRequest, NextResponse } from "next/server";

// Adds the Content-Security-Policy to every page, with a new nonce per request
export async function proxy(request: NextRequest) {
    const policy = contentSecurityPolicy({ nonce: crypto.randomUUID(), isDevelopment: process.env.NODE_ENV === "development" });
    request.headers.set(CONTENT_SECURITY_POLICY_HEADER, policy);
    const response = await authenticate(request);
    response.headers.set(CONTENT_SECURITY_POLICY_HEADER, policy);
    return response;
}

// Sends users without a session to the login and refreshes the access token before it expires.
// Only the proxy can do the latter, as Server Components cannot set cookies.
async function authenticate(request: NextRequest): Promise<NextResponse> {
    const session = await unsealSession(readSessionCookies(request.cookies));
    if (!session) {
        return redirectToLogin(request);
    }
    if (!needsRefresh(session)) {
        return NextResponse.next({ request: { headers: request.headers } });
    }

    const refreshedSession = await refreshSession(session);
    if (!refreshedSession && !isExpired(session)) {
        // The access token still works, so a short outage of the identity provider logs nobody out
        return NextResponse.next({ request: { headers: request.headers } });
    }
    if (!refreshedSession) {
        const response = redirectToLogin(request);
        writeSessionCookies(response.cookies, request.cookies);
        return response;
    }

    const sealedSession = await sealSession(refreshedSession);
    // The pages of this request read the new tokens from the request, the browser keeps them from the response
    const previousCookies = request.cookies.getAll();
    for (const { name, value } of splitSessionCookies(sealedSession)) {
        request.cookies.set(name, value);
    }
    request.cookies.delete(staleSessionCookieNames(request.cookies, sealedSession));
    const response = NextResponse.next({ request: { headers: request.headers } });
    writeSessionCookies(response.cookies, { getAll: () => previousCookies }, sealedSession);
    return response;
}

function redirectToLogin(request: NextRequest): NextResponse {
    const loginUrl = appUrl("/auth/login");
    loginUrl.searchParams.set("returnTo", `${request.nextUrl.pathname}${request.nextUrl.search}`);
    return NextResponse.redirect(loginUrl);
}

export const config = {
    // Everything but the login itself, the healthcheck of the container and the files of Next.js
    matcher: ["/((?!auth/|healthcheck$|_next/|__nextjs|favicon.ico|icon.svg).*)"],
};
