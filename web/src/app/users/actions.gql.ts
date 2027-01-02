import { gql } from "@src/util/gql";

export const setUserDeactivatedMutation = gql`
    mutation SetUserDeactivated($id: ID!, $isDeactivated: Boolean!) {
        setUserDeactivated(id: $id, isDeactivated: $isDeactivated) {
            id
        }
    }
`;

export const setUserAdminMutation = gql`
    mutation SetUserAdmin($id: ID!, $isAdmin: Boolean!) {
        setUserAdmin(id: $id, isAdmin: $isAdmin) {
            id
        }
    }
`;
