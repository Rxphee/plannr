import { Transform, Type } from "class-transformer";
import { IsEmail, IsIn, IsInt, IsNotEmpty, IsOptional, IsString, IsUrl } from "class-validator";

// A comma-separated list as an array without empty entries
function SplitByComma() {
    return Transform(({ value }: { value: unknown }) =>
        typeof value === "string"
            ? value
                  .split(",")
                  .map((entry) => entry.trim())
                  .filter((entry) => entry !== "")
            : value,
    );
}

export class EnvironmentVariables {
    @IsIn(["development", "production", "test"])
    NODE_ENV: "development" | "production" | "test";

    @IsString()
    POSTGRESQL_HOST: string;

    @Type(() => Number)
    @IsInt()
    POSTGRESQL_PORT: number;

    @IsString()
    POSTGRESQL_DB: string;

    @IsString()
    POSTGRESQL_USER: string;

    @IsString()
    POSTGRESQL_PASSWORD: string;

    @IsOptional()
    @IsString()
    SERVER_HOST?: string;

    @Type(() => Number)
    @IsInt()
    API_PORT: number;

    @IsString()
    CORS_ALLOWED_ORIGIN: string;

    @IsUrl({ require_tld: false, protocols: ["http", "https"] })
    OIDC_ISSUER: string;

    @IsString()
    @IsNotEmpty()
    OIDC_AUDIENCE: string;

    // The client of the web app. With it, access tokens of other clients with the same audience are refused.
    @IsOptional()
    @IsString()
    OIDC_CLIENT_ID?: string;

    // Comma-separated, compared case-insensitively. An invalid address stops the start instead of leaving the instance without super-admin.
    @IsOptional()
    @SplitByComma()
    @IsEmail({}, { each: true })
    SUPER_ADMIN_EMAILS?: string[];

    // Comma-separated "sub" claims. Unlike an email address, the identity provider never gives one to another account.
    @IsOptional()
    @SplitByComma()
    @IsString({ each: true })
    SUPER_ADMIN_SUBJECTS?: string[];
}
