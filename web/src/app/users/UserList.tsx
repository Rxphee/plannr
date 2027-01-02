"use client";

import { Badge } from "@src/components/ui/Badge";
import { Button } from "@src/components/ui/Button";
import { Switch } from "@src/components/ui/Switch";
import { UserAvatar } from "@src/components/UserAvatar";
import type { GQLInstanceRole } from "@src/graphql.generated";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";

import { setUserAdmin, setUserDeactivated } from "./actions";
import { InstanceRoleBadge } from "./InstanceRoleBadge";

interface UserListProps {
    users: { id: string; firstName: string; lastName: string; email: string; instanceRole: GQLInstanceRole; isDeactivated: boolean }[];
}

export function UserList({ users }: UserListProps) {
    const t = useTranslations("users");
    const [error, setError] = useState<string>();
    const [pending, startTransition] = useTransition();

    const changeAdmin = (id: string, isAdmin: boolean) => {
        startTransition(async () => {
            const result = await setUserAdmin({ id, isAdmin });
            setError(result.error);
        });
    };

    const changeDeactivated = (id: string, isDeactivated: boolean) => {
        startTransition(async () => {
            const result = await setUserDeactivated({ id, isDeactivated });
            setError(result.error);
        });
    };

    return (
        <div className="grid gap-2">
            <ul className="bg-card ring-foreground/10 divide-y overflow-hidden rounded-xl shadow-xs ring-1">
                {users.map((user) => {
                    const name = `${user.firstName} ${user.lastName}`;
                    const isSuperAdmin = user.instanceRole === "superAdmin";

                    return (
                        <li key={user.id} className="flex items-center gap-3 px-4 py-2.5">
                            <UserAvatar user={user} />
                            <div className="grid min-w-0 flex-1">
                                <span className="flex min-w-0 items-center gap-2">
                                    <span className="truncate text-sm font-medium">{name}</span>
                                    <InstanceRoleBadge role={user.instanceRole} />
                                    {user.isDeactivated && <Badge variant="destructive">{t("deactivated")}</Badge>}
                                </span>
                                <span className="text-muted-foreground truncate text-sm">{user.email}</span>
                            </div>
                            {!isSuperAdmin && (
                                <Button
                                    variant="ghost"
                                    size="sm"
                                    disabled={pending}
                                    aria-label={t(user.isDeactivated ? "reactivateUser" : "deactivateUser", { name })}
                                    onClick={() => changeDeactivated(user.id, !user.isDeactivated)}
                                >
                                    {t(user.isDeactivated ? "reactivate" : "deactivate")}
                                </Button>
                            )}
                            <label
                                className="text-muted-foreground flex shrink-0 items-center gap-2 text-sm"
                                title={isSuperAdmin ? t("superAdminAlwaysAdmin") : undefined}
                            >
                                {t("admin")}
                                <Switch
                                    checked={user.instanceRole !== "user"}
                                    disabled={pending || isSuperAdmin}
                                    aria-label={t("adminRightsOf", { name })}
                                    onCheckedChange={(isAdmin) => changeAdmin(user.id, isAdmin)}
                                />
                            </label>
                        </li>
                    );
                })}
            </ul>
            {error && (
                <p className="text-destructive text-sm" aria-live="polite">
                    {error}
                </p>
            )}
        </div>
    );
}
