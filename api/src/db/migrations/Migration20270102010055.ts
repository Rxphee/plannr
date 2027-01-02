import { Migration } from "@mikro-orm/migrations";

export class Migration20270102010055 extends Migration {
    override name = "Migration20270102010055";

    override up(): void | Promise<void> {
        this.addSql(`alter table "User" drop constraint "User_email_unique";`);
    }
}
