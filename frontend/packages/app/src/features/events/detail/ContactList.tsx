// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { Stack, Text } from "@chakra-ui/react";
import { DetailTable, PanelCard, type DetailTableRow } from "@opencop/ui";
import { startCase } from "lodash";
import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";

type ContactRecord = Record<string, string>;

const LABEL_KEYS = {
    firstName: "events.contactFirstName",
    lastName: "events.contactLastName",
    email: "events.contactEmail",
    phone: "events.contactPhone",
} as const;

/** Fields that name or identify the contact rather than describe it. */
const HIDDEN_FIELDS = new Set(["userId", "username"]);

/** An event's contacts: one row per contact, named by username, opening onto its details. */
export function ContactList({ contacts }: { contacts: ContactRecord[] }): ReactElement {
    return (
        <Stack gap="0" w="full">
            {contacts.map((contact, i) => (
                <ContactCard key={contact.userId ?? i} contact={contact} />
            ))}
        </Stack>
    );
}

function ContactCard({ contact }: { contact: ContactRecord }): ReactElement {
    const { t } = useTranslation();
    const fullName = [contact.firstName, contact.lastName].filter(Boolean).join(" ");
    const title =
        contact.username || fullName || contact.email || contact.userId || t("events.contacts");

    const rows: DetailTableRow[] = Object.entries(contact)
        .filter(([key]) => !HIDDEN_FIELDS.has(key))
        .map(([key, value]) => ({
            key,
            label:
                key in LABEL_KEYS ? t(LABEL_KEYS[key as keyof typeof LABEL_KEYS]) : startCase(key),
            value: (
                <Text color="bg.contrast" fontSize="xs" lineHeight="1.4">
                    {value || t("events.notApplicable")}
                </Text>
            ),
        }));

    return (
        <PanelCard title={title}>
            <DetailTable rows={rows} dense />
        </PanelCard>
    );
}
