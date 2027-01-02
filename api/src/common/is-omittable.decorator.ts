import { ValidateIf } from "class-validator";

// For fields of update inputs that stay as they are when left out. Unlike @IsOptional(), null is validated too and so refused:
// GraphQL allows it for every nullable field, but these have no empty value.
export const IsOmittable = () => ValidateIf((_input, value) => value !== undefined);
