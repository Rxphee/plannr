import { getLocale, getTranslations } from "next-intl/server";

// Shown when the API refuses the access token although it has not expired, e.g. after the session ended at the identity provider.
// A page without the layout, as the layout loads data from the API. The user starts the login, so a refusal right after it causes no redirect loop.
export async function GET() {
    const [locale, t] = await Promise.all([getLocale(), getTranslations("sessionEnded")]);
    const html = `<!doctype html>
<html lang="${locale}">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="color-scheme" content="light dark"><title>Plannr</title></head>
<body><h1>${t("title")}</h1><p>${t("description")}</p><p><a href="/auth/login">${t("signIn")}</a></p></body>
</html>`;
    return new Response(html, { status: 401, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });
}
