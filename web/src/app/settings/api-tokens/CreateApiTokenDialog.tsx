"use client";

import { FinalForm } from "@src/components/form/FinalForm";
import { FormSubmitError } from "@src/components/form/FormSubmitError";
import { SelectField } from "@src/components/form/SelectField";
import { TextField } from "@src/components/form/TextField";
import { Button } from "@src/components/ui/Button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@src/components/ui/Dialog";
import { FORM_ERROR } from "final-form";
import { useTranslations } from "next-intl";
import { type ReactElement, useState } from "react";

import { createApiToken } from "./actions";
import { API_TOKEN_EXPIRIES, type ApiTokenExpiry, DEFAULT_API_TOKEN_EXPIRY, expiresAtOf } from "./apiTokenExpiry";
import { API_TOKEN_NAME_MAX_LENGTH } from "./apiTokenValidation";
import { CreatedApiToken } from "./CreatedApiToken";

const API_TOKEN_ACCESSES = ["readWrite", "readOnly"] as const;
type ApiTokenAccess = (typeof API_TOKEN_ACCESSES)[number];

interface ApiTokenFormValues {
    name: string;
    access: ApiTokenAccess;
    expiry: ApiTokenExpiry;
}

// The trigger differs by place, e.g. a button in the page header or in the empty list
export function CreateApiTokenDialog({ trigger }: { trigger: ReactElement }) {
    const [open, setOpen] = useState(false);

    return (
        <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger render={trigger} />
            <DialogContent>
                {/* The popup unmounts when closed, so the token is gone and the form starts empty the next time */}
                <CreateApiTokenContent onDone={() => setOpen(false)} />
            </DialogContent>
        </Dialog>
    );
}

function CreateApiTokenContent({ onDone }: { onDone: () => void }) {
    const t = useTranslations("apiTokens");
    const tCommon = useTranslations("common");
    const [token, setToken] = useState<string>();

    const handleSubmit = async ({ name, access, expiry }: ApiTokenFormValues) => {
        const { error, token: createdToken } = await createApiToken({ name, isReadOnly: access === "readOnly", expiresAt: expiresAtOf(expiry) });
        if (!createdToken) {
            return { [FORM_ERROR]: error };
        }
        setToken(createdToken);
    };

    if (token) {
        return <CreatedApiToken token={token} onDone={onDone} />;
    }

    return (
        <FinalForm<ApiTokenFormValues>
            onSubmit={handleSubmit}
            initialValues={{ access: "readWrite", expiry: DEFAULT_API_TOKEN_EXPIRY }}
            className="grid gap-4"
        >
            {({ submitting }) => (
                <>
                    <DialogHeader>
                        <DialogTitle>{t("createTitle")}</DialogTitle>
                        <DialogDescription>{t("createDescription")}</DialogDescription>
                    </DialogHeader>
                    <TextField name="name" label={tCommon("name")} required maxLength={API_TOKEN_NAME_MAX_LENGTH} />
                    <SelectField
                        name="access"
                        label={t("access")}
                        options={API_TOKEN_ACCESSES.map((access) => ({ value: access, label: t(access) }))}
                        required
                    />
                    <SelectField
                        name="expiry"
                        label={t("expiresAfter")}
                        options={API_TOKEN_EXPIRIES.map((expiry) => ({ value: expiry, label: t(`expiry.${expiry}`) }))}
                        required
                    />
                    <FormSubmitError />
                    <DialogFooter>
                        <Button type="submit" disabled={submitting}>
                            {t("createSubmit")}
                        </Button>
                    </DialogFooter>
                </>
            )}
        </FinalForm>
    );
}
