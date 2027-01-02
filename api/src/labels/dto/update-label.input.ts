import { Field, InputType } from "@nestjs/graphql";
import { IsOmittable } from "@src/common/is-omittable.decorator.js";
import { trim } from "@src/common/trim.js";
import { Transform } from "class-transformer";
import { IsEnum, IsNotEmpty, IsString, MaxLength } from "class-validator";

import { LabelColor } from "../entities/label.entity.js";
import { LABEL_NAME_MAX_LENGTH } from "../label-constraints.js";

// Changes only the fields that are given
@InputType()
export class UpdateLabelInput {
    @IsOmittable()
    @Transform(trim)
    @IsString()
    @IsNotEmpty()
    @MaxLength(LABEL_NAME_MAX_LENGTH)
    @Field({ nullable: true, description: "Unique regardless of upper and lower case" })
    name?: string;

    @IsOmittable()
    @IsEnum(LabelColor)
    @Field(() => LabelColor, { nullable: true })
    color?: LabelColor;
}
