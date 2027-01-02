import { ArgsType, Field, ID, InputType } from "@nestjs/graphql";
import { LIST_MAX_SIZE, SEARCH_MAX_LENGTH } from "@src/common/input-limits.js";
import { PaginationArgs } from "@src/common/pagination.args.js";
import { trim } from "@src/common/trim.js";
import { Transform, Type } from "class-transformer";
import { ArrayMaxSize, IsEnum, IsOptional, IsString, IsUUID, MaxLength, ValidateNested } from "class-validator";

import { IssuePriority, IssueStatus, IssueType } from "../entities/issue.entity.js";
import { IssueSort } from "../issue-sort.js";
import { IssueView } from "../issue-views.js";

// Each list matches any of its values, the lists together match all of them
@InputType()
export class IssueFilter {
    @IsOptional()
    @ArrayMaxSize(LIST_MAX_SIZE)
    @IsUUID("4", { each: true })
    @Field(() => [ID], { nullable: true, description: "Issues in any of the epics" })
    epicIds?: string[];

    @IsOptional()
    @ArrayMaxSize(LIST_MAX_SIZE)
    @IsEnum(IssueStatus, { each: true })
    @Field(() => [IssueStatus], { nullable: true, description: "Issues with any of the statuses" })
    statuses?: IssueStatus[];

    @IsOptional()
    @ArrayMaxSize(LIST_MAX_SIZE)
    @IsEnum(IssueType, { each: true })
    @Field(() => [IssueType], { nullable: true, description: "Issues of any of the types" })
    types?: IssueType[];

    @IsOptional()
    @ArrayMaxSize(LIST_MAX_SIZE)
    @IsEnum(IssuePriority, { each: true })
    @Field(() => [IssuePriority], { nullable: true, description: "Issues with any of the priorities" })
    priorities?: IssuePriority[];

    @IsOptional()
    @ArrayMaxSize(LIST_MAX_SIZE)
    @IsUUID("4", { each: true })
    @Field(() => [ID], { nullable: true, description: "Issues with any of the labels" })
    labelIds?: string[];

    @IsOptional()
    @Transform(trim)
    @IsString()
    @MaxLength(SEARCH_MAX_LENGTH)
    @Field({ nullable: true, description: "Part of the title, or the number or key of an issue like 42 or KEY-42" })
    search?: string;
}

@ArgsType()
export class IssuesArgs extends PaginationArgs {
    @IsOptional()
    @IsUUID("4")
    @Field(() => ID, { nullable: true, description: "Without a project, the issues of all active and paused projects the user can see" })
    projectId?: string;

    @IsOptional()
    @IsEnum(IssueView)
    @Field(() => IssueView, { nullable: true, description: "One of the fixed views, combined with the filter" })
    view?: IssueView;

    @IsOptional()
    @ValidateNested()
    @Type(() => IssueFilter)
    @Field(() => IssueFilter, { nullable: true })
    filter?: IssueFilter;

    @IsOptional()
    @ValidateNested()
    @Type(() => IssueSort)
    @Field(() => IssueSort, { nullable: true, description: "Without, newest first, the view of due issues the soonest due first" })
    sort?: IssueSort;
}
