import { Migration } from "@mikro-orm/migrations";

export class Migration20270102010447 extends Migration {
    override name = "Migration20270102010447";

    override up(): void | Promise<void> {
        this.addSql(`alter table "User" add "deactivatedAt" timestamptz null;`);

        this.addSql(`alter table "ApiToken" add "isReadOnly" boolean not null default false;`);
    }
}
