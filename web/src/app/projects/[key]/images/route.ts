import { PROJECT_KEY_PATTERN } from "@src/app/projects/projectValidation";
import { appUrl } from "@src/auth/oidc";
import { MAX_IMAGE_SIZE } from "@src/components/richText/uploadImage";
import { apiFetch } from "@src/util/apiFetch";

// Room for the boundaries and headers of the multipart form around the image
const MAX_BODY_SIZE = MAX_IMAGE_SIZE + 64 * 1024;

// Uploads an image of a description (multipart field "file") to the API and answers with its { id, url }
export async function POST(request: Request, { params }: RouteContext<"/projects/[key]/images">) {
    // Unlike Server Actions, route handlers get no check of the origin, and the session cookie is sent with same-site requests
    if (request.headers.get("origin") !== appUrl("/").origin) {
        return new Response(null, { status: 403 });
    }

    const { key } = await params;
    if (!PROJECT_KEY_PATTERN.test(key)) {
        return new Response(null, { status: 404 });
    }
    // formData() reads the whole body into memory, so its size is checked first. Browsers always send it.
    const contentLength = request.headers.get("content-length");
    if (!contentLength) {
        return new Response(null, { status: 411 });
    }
    if (Number(contentLength) > MAX_BODY_SIZE) {
        return new Response(null, { status: 413 });
    }
    const response = await apiFetch(`/projects/${key}/images`, { method: "POST", body: await request.formData() });
    return new Response(response.body, {
        status: response.status,
        headers: { "content-type": response.headers.get("content-type") ?? "application/json" },
    });
}
