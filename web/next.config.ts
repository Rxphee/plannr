import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

// For every response, also those the proxy does not see. The Content-Security-Policy of the pages comes from the proxy, as its nonce
// changes with every request.
const securityHeaders = [
    { key: "X-Frame-Options", value: "DENY" },
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    { key: "Permissions-Policy", value: "camera=(), geolocation=(), microphone=()" },
    // Browsers ignore it without TLS. Without includeSubDomains, as the other subdomains are not Plannr's to decide about.
    { key: "Strict-Transport-Security", value: "max-age=31536000" },
];

const nextConfig: NextConfig = {
    output: "standalone",
    poweredByHeader: false,
    // The default position covers the bottom of the sidebar
    devIndicators: { position: "bottom-right" },
    // web/ has its own lockfile next to the one of the repository root, so Next.js must not infer the root itself
    outputFileTracingRoot: __dirname,
    turbopack: {
        root: __dirname,
    },
    headers: async () => [{ source: "/:path*", headers: securityHeaders }],
};

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

export default withNextIntl(nextConfig);
