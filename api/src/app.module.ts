import { ApolloDriver, type ApolloDriverConfig } from "@nestjs/apollo";
import { type DynamicModule, Module } from "@nestjs/common";
import { GraphQLModule } from "@nestjs/graphql";
import { ScheduleModule } from "@nestjs/schedule";
import { GraphQLError } from "graphql";

import { ApiTokensModule } from "./api-tokens/api-tokens.module.js";
import { AuthModule } from "./auth/auth.module.js";
import { hideInternalError } from "./common/hide-internal-error.js";
import { MAX_QUERY_TOKENS, queryCostPlugin } from "./common/query-cost.plugin.js";
import { withUserErrorReason } from "./common/user-error.js";
import type { Config } from "./config/config.js";
import { DbModule } from "./db/db.module.js";
import { FixturesModule } from "./db/fixtures/fixtures.module.js";
import { EpicsModule } from "./epics/epics.module.js";
import { HealthcheckModule } from "./healthcheck/healthcheck.module.js";
import { ImagesModule } from "./images/images.module.js";
import { InstanceRolesModule } from "./instance-roles/instance-roles.module.js";
import { IssuesModule } from "./issues/issues.module.js";
import { LabelsModule } from "./labels/labels.module.js";
import { McpModule } from "./mcp/mcp.module.js";
import { ProjectExportModule } from "./project-export/project-export.module.js";
import { ProjectsModule } from "./projects/projects.module.js";
import { StorageModule } from "./storage/storage.module.js";

@Module({})
export class AppModule {
    static forRoot(config: Config): DynamicModule {
        return {
            module: AppModule,
            imports: [
                DbModule,
                ScheduleModule.forRoot(),
                InstanceRolesModule.forRoot(config),
                AuthModule.forRoot(config),
                StorageModule.forRoot(config),
                GraphQLModule.forRoot<ApolloDriverConfig>({
                    driver: ApolloDriver,
                    // Serve GraphQL under /api/graphql like the REST routes
                    useGlobalPrefix: true,
                    graphiql: config.debug ? { url: "/api/graphql" } : undefined,
                    playground: false,
                    // Prevents writing the schema.gql file in production. Necessary for environments with a read-only file system
                    autoSchemaFile: process.env.NODE_ENV === "development" ? "schema.gql" : true,
                    sortSchema: true,
                    parseOptions: { maxTokens: MAX_QUERY_TOKENS },
                    plugins: [queryCostPlugin],
                    formatError: (formattedError, error) => {
                        // Disable GraphQL field suggestions in production
                        if (!config.debug && formattedError.extensions?.code === "GRAPHQL_VALIDATION_FAILED") {
                            return new GraphQLError("Invalid request.");
                        }
                        return withUserErrorReason(config.debug ? formattedError : hideInternalError(formattedError, error), error);
                    },
                }),
                HealthcheckModule,
                ProjectsModule,
                EpicsModule,
                IssuesModule,
                LabelsModule,
                ImagesModule,
                ProjectExportModule,
                ApiTokensModule,
                McpModule,
                FixturesModule,
            ],
        };
    }
}
