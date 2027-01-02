import type { NestExpressApplication } from "@nestjs/platform-express";
import { json, type NextFunction, type Request, type Response } from "express";

// Replaces the body parsers of Nest, which has to be created with `bodyParser: false`.
// The body is read before the login, so it stays small. The excluded route reads its own body after the login.
export function useJsonBodyParser(app: NestExpressApplication, { exclude }: { exclude: string }): void {
    const parseJson = json({ limit: "100kb" });
    app.use((request: Request, response: Response, next: NextFunction) => {
        if (request.path === exclude) {
            next();
        } else {
            parseJson(request, response, next);
        }
    });
}
