// Next.js reads the nonce from this header of the request and adds it to its own inline scripts
export const CONTENT_SECURITY_POLICY_HEADER = "content-security-policy";

interface ContentSecurityPolicyOptions {
    nonce: string;
    isDevelopment: boolean;
}

// Only scripts with the nonce of the request run, and only images of this instance load: an external image in a description would
// tell its server who reads it and when.
export function contentSecurityPolicy({ nonce, isDevelopment }: ContentSecurityPolicyOptions): string {
    const directives = {
        "default-src": ["'self'"],
        // React needs eval for its error stacks in development
        "script-src": ["'self'", `'nonce-${nonce}'`, "'strict-dynamic'", ...(isDevelopment ? ["'unsafe-eval'"] : [])],
        // The editor and the menus set inline styles, which cannot carry a nonce
        "style-src": ["'self'", "'unsafe-inline'"],
        "img-src": ["'self'", "data:", "blob:"],
        "object-src": ["'none'"],
        "base-uri": ["'none'"],
        "form-action": ["'self'"],
        "frame-ancestors": ["'none'"],
    };
    return Object.entries(directives)
        .map(([name, values]) => `${name} ${values.join(" ")}`)
        .join("; ");
}
