import type { FilterQuery } from "@mikro-orm/postgresql";
import { registerEnumType } from "@nestjs/graphql";
import type { User } from "@src/users/user.entity.js";

export enum InstanceRole {
    superAdmin = "superAdmin",
    admin = "admin",
    user = "user",
}
registerEnumType(InstanceRole, { name: "InstanceRole" });

// The one place that decides the roles of the whole instance, so the super-admin counts as admin in every check.
// The super-admin comes from SUPER_ADMIN_EMAILS or SUPER_ADMIN_SUBJECTS and cannot be taken away in Plannr, so nobody can lock them out.
export class InstanceRolesService {
    private readonly superAdminEmails: Set<string>;
    private readonly superAdminSubjects: Set<string>;

    constructor(superAdminEmails: string[], superAdminSubjects: string[] = []) {
        this.superAdminEmails = new Set(superAdminEmails.map((email) => email.toLowerCase()));
        this.superAdminSubjects = new Set(superAdminSubjects);
    }

    // By email only with a verified address, otherwise anyone could become super-admin by entering the address at the identity provider
    isSuperAdmin(user: User): boolean {
        return this.superAdminSubjects.has(user.oidcSubject) || (user.isEmailVerified && this.superAdminEmails.has(user.email.toLowerCase()));
    }

    // The super-admin stays active, so nobody can lock them out
    isDeactivated(user: User): boolean {
        return Boolean(user.deactivatedAt) && !this.isSuperAdmin(user);
    }

    // Admins see and manage all projects, users and labels
    hasAdminRights(user: User): boolean {
        return (user.isAdmin && !user.deactivatedAt) || this.isSuperAdmin(user);
    }

    // The same rule as hasAdminRights, as a query; emails are stored in lower case
    usersWithAdminRights(): FilterQuery<User> {
        return {
            $or: [
                { isAdmin: true, deactivatedAt: null },
                { email: { $in: [...this.superAdminEmails] }, isEmailVerified: true },
                { oidcSubject: { $in: [...this.superAdminSubjects] } },
            ],
        };
    }

    canAppointAdmins(user: User): boolean {
        return this.isSuperAdmin(user);
    }

    roleOf(user: User): InstanceRole {
        if (this.isSuperAdmin(user)) {
            return InstanceRole.superAdmin;
        }
        return user.isAdmin ? InstanceRole.admin : InstanceRole.user;
    }
}
