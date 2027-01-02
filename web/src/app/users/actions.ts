"use server";
import { graphQLFetch } from "@src/util/graphQLFetch";
import { runMutation } from "@src/util/runMutation";
import { getTranslations } from "next-intl/server";

import { setUserAdminMutation, setUserDeactivatedMutation } from "./actions.gql";
import type {
    GQLSetUserAdminMutation,
    GQLSetUserAdminMutationVariables,
    GQLSetUserDeactivatedMutation,
    GQLSetUserDeactivatedMutationVariables,
} from "./actions.gql.generated";

export async function setUserAdmin(input: GQLSetUserAdminMutationVariables): Promise<{ error?: string }> {
    const t = await getTranslations("errors");
    return runMutation(() => graphQLFetch<GQLSetUserAdminMutation, GQLSetUserAdminMutationVariables>(setUserAdminMutation, input), {
        errorMessage: input.isAdmin ? t("makeAdmin") : t("removeAdmin"),
    });
}

export async function setUserDeactivated(input: GQLSetUserDeactivatedMutationVariables): Promise<{ error?: string }> {
    const t = await getTranslations("errors");
    return runMutation(() => graphQLFetch<GQLSetUserDeactivatedMutation, GQLSetUserDeactivatedMutationVariables>(setUserDeactivatedMutation, input), {
        errorMessage: input.isDeactivated ? t("deactivateUser") : t("reactivateUser"),
    });
}
