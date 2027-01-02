import { beforeEach, describe, expect, it, vi } from "vitest";

import { POST } from "./route";

const { apiFetch } = vi.hoisted(() => ({ apiFetch: vi.fn() }));
vi.mock("@src/util/apiFetch", () => ({ apiFetch }));
vi.mock("@src/auth/oidc", () => ({ appUrl: (path: string) => new URL(path, "https://plannr.example.com") }));

function upload({ key = "WEB", origin = "https://plannr.example.com", contentLength }: { key?: string; origin?: string; contentLength?: string }) {
    const body = new FormData();
    body.append("file", new File(["image"], "image.png"));
    const request = new Request("https://plannr.example.com/projects/WEB/images", { method: "POST", body, headers: { origin } });
    if (contentLength) {
        request.headers.set("content-length", contentLength);
    }
    return POST(request, { params: Promise.resolve({ key }) });
}

describe("POST /projects/[key]/images", () => {
    beforeEach(() => {
        apiFetch.mockReset().mockResolvedValue(Response.json({ id: "1" }, { status: 201 }));
    });

    it("passes an image on to the API", async () => {
        expect((await upload({ contentLength: "300" })).status).toBe(201);
        expect(apiFetch).toHaveBeenCalledWith("/projects/WEB/images", expect.objectContaining({ method: "POST" }));
    });

    it.each([
        [{ contentLength: "300", origin: "https://evil.example.com" }, 403],
        [{ contentLength: "300", key: ".." }, 404],
        [{}, 411],
        [{ contentLength: `${11 * 1024 * 1024}` }, 413],
    ])("refuses %o with %i without asking the API", async (options, status) => {
        expect((await upload(options)).status).toBe(status);
        expect(apiFetch).not.toHaveBeenCalled();
    });
});
