import { ArgsType, Field } from "@nestjs/graphql";
import { LIST_MAX_SIZE, SEARCH_MAX_LENGTH } from "@src/common/input-limits.js";
import { PaginationArgs } from "@src/common/pagination.args.js";
import { trim } from "@src/common/trim.js";
import { Transform, Type } from "class-transformer";
import { ArrayMaxSize, IsEnum, IsOptional, IsString, MaxLength, ValidateNested } from "class-validator";

import { ProjectStatus } from "../entities/project.entity.js";
import { ProjectSort } from "../project-sort.js";

@ArgsType()
export class ProjectsArgs extends PaginationArgs {
    @IsOptional()
    @ArrayMaxSize(LIST_MAX_SIZE)
    @IsEnum(ProjectStatus, { each: true })
    @Field(() => [ProjectStatus], { nullable: true, description: "Projects with any of the statuses, all projects without" })
    statuses?: ProjectStatus[];

    @IsOptional()
    @Transform(trim)
    @IsString()
    @MaxLength(SEARCH_MAX_LENGTH)
    @Field({ nullable: true, description: "Part of the name or key" })
    search?: string;

    @IsOptional()
    @ValidateNested()
    @Type(() => ProjectSort)
    @Field(() => ProjectSort, { nullable: true, description: "Without, by name" })
    sort?: ProjectSort;
}
