import { type ClassConstructor, plainToInstance } from "class-transformer";
import { validateSync } from "class-validator";

import { EnvironmentVariables } from "./environment-variables.js";
import { StorageEnvironmentVariables } from "./storage-environment-variables.js";

// The value in .env is public, so production must set its own
const DEVELOPMENT_S3_SECRET = "d876c29f966e6edf9a31d33ae88b43bfc0d6169b6c9464ce23ac8788f28b2d28";

export function createConfig(processEnv: NodeJS.ProcessEnv) {
    const envVars = validateEnvironment(EnvironmentVariables, processEnv);
    return {
        debug: envVars.NODE_ENV === "development",
        serverHost: envVars.SERVER_HOST ?? "localhost",
        apiPort: envVars.API_PORT,
        // Has to match the whole origin, otherwise https://plannr.example.com would also allow https://plannr.example.com.attacker.net
        corsAllowedOrigin: new RegExp(`^(?:${envVars.CORS_ALLOWED_ORIGIN})$`),
        oidc: {
            issuer: envVars.OIDC_ISSUER,
            audience: envVars.OIDC_AUDIENCE,
            // An empty variable counts as not set
            clientId: envVars.OIDC_CLIENT_ID || undefined,
        },
        superAdminEmails: envVars.SUPER_ADMIN_EMAILS?.map((email) => email.toLowerCase()) ?? [],
        superAdminSubjects: envVars.SUPER_ADMIN_SUBJECTS ?? [],
        storage: createStorageConfig(processEnv),
    };
}

export type Config = ReturnType<typeof createConfig>;

export type StorageConfig = NonNullable<Config["storage"]>;

// The S3 storage is optional: without S3_ENDPOINT the instance has no image uploads, with it every other S3 variable is required
function createStorageConfig(processEnv: NodeJS.ProcessEnv) {
    if (!processEnv.S3_ENDPOINT) {
        return null;
    }
    const envVars = validateEnvironment(StorageEnvironmentVariables, processEnv);
    if (processEnv.NODE_ENV === "production" && envVars.S3_SECRET_ACCESS_KEY === DEVELOPMENT_S3_SECRET) {
        throw new Error("S3_SECRET_ACCESS_KEY still has the development value from .env, set a secret of your own");
    }
    return {
        endpoint: envVars.S3_ENDPOINT,
        region: envVars.S3_REGION,
        bucket: envVars.S3_BUCKET,
        accessKeyId: envVars.S3_ACCESS_KEY_ID,
        secretAccessKey: envVars.S3_SECRET_ACCESS_KEY,
        forcePathStyle: envVars.S3_FORCE_PATH_STYLE ?? false,
    };
}

function validateEnvironment<T extends object>(variables: ClassConstructor<T>, processEnv: NodeJS.ProcessEnv): T {
    const envVars = plainToInstance(variables, { ...processEnv });
    const errors = validateSync(envVars, { skipMissingProperties: false });
    if (errors.length > 0) {
        throw new Error(errors.toString());
    }
    return envVars;
}
