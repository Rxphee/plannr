import { ArgsType, Field } from "@nestjs/graphql";
import { SEARCH_MAX_LENGTH } from "@src/common/input-limits.js";
import { PaginationArgs } from "@src/common/pagination.args.js";
import { trim } from "@src/common/trim.js";
import { Transform } from "class-transformer";
import { IsOptional, IsString, MaxLength } from "class-validator";

@ArgsType()
export class ProjectMembersArgs extends PaginationArgs {
    @IsOptional()
    @Transform(trim)
    @IsString()
    @MaxLength(SEARCH_MAX_LENGTH)
    @Field({ nullable: true, description: "Words that each appear in the first name, last name or email, e.g. a full name" })
    search?: string;
}
