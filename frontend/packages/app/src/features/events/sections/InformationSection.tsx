// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { Fragment, useMemo, type ReactNode } from "react";
import { Flex, Text, VStack } from "@chakra-ui/react";
import { keyframes } from "@emotion/react";
import { startCase } from "lodash";
import { useTranslation } from "react-i18next";
import type { EventDetails, UrlAttachment } from "@opencop/api";
import type { Geometry } from "geojson";
import type { Element } from "@opencop/elements";
import type { INFO_SECTION_LAYOUT } from "@opencop/contributions";
import {
    useDetailsCoordinateRows,
    useDetailsInfoSections,
} from "~/features/contributions/details-registry";
import {
    COLLAPSIBLE_SECTION_LIST_CSS,
    CollapsibleSections,
    DetailTable,
    type DetailTableRow,
    Section,
} from "@opencop/ui";
import { ContactList } from "../detail/ContactList";
import { Timestamps } from "../detail/Timestamps";
import { Identity } from "../detail/Identity";
import { CoordinateDisplay } from "../detail/CoordinateDisplay";
import { Motion } from "./Motion";
import { StreamViewer } from "../detail/StreamViewer";

/** The tab's own sections: the host items of `INFO_SECTION_LAYOUT`. */
type InfoSectionId = (typeof INFO_SECTION_LAYOUT.layout)[number]["item"];

const fadeInUp = keyframes`
  from {
    opacity: 0;
  }
  to {
    opacity: 1;
  }
`;

/** A Coordinates row as the section shows it. */
interface CoordinateRowShown {
    readonly key: string;
    readonly lat: number;
    readonly lng: number;
    readonly label: string;
}

interface InformationSectionProps {
    details: EventDetails;
    geometry?: Geometry;
    element?: Element;
    urlAttachments?: UrlAttachment[];
}

export function InformationSection({
    details,
    geometry,
    element,
    urlAttachments,
}: InformationSectionProps) {
    const { t } = useTranslation();

    const attributeRows = useMemo<DetailTableRow[]>(() => {
        const attrs = details.attributes ?? {};
        return Object.entries(attrs).map(([key, value]) => ({
            key,
            label: startCase(key),
            value: (
                <Text color="bg.contrast" textStyle="xs">
                    {String(value ?? "")}
                </Text>
            ),
        }));
    }, [details.attributes]);

    // Any owner may add Coordinates rows for the element's type (an arrow's middle, a
    // circle's centre); when none applies, the host's own row shows a point geometry's
    // position, and anything else shows no row.
    const rows = useDetailsCoordinateRows(element ?? undefined);
    const infoSections = useDetailsInfoSections(element ?? undefined);
    const coordinateDisplays = rows.flatMap((entry): CoordinateRowShown[] =>
        "row" in entry
            ? [
                  {
                      key: entry.id,
                      lng: entry.row.position[0],
                      lat: entry.row.position[1],
                      label: t(entry.row.labelKey as never),
                  },
              ]
            : geometry?.type === "Point"
              ? [
                    {
                        key: entry.host,
                        lat: geometry.coordinates[1],
                        lng: geometry.coordinates[0],
                        label: t("events.fieldPosition"),
                    },
                ]
              : [],
    );

    // The tab's own sections, by their landmark ids in `INFO_SECTION_LAYOUT`; the
    // contributed ones go where the layout places them.
    const own: Readonly<Record<string, ReactNode>> = {
        "live-stream": urlAttachments && urlAttachments.length > 0 && (
            <Section heading={t("events.liveStream")}>
                <StreamViewer
                    attachments={urlAttachments}
                    sourceId={details.source}
                    objectId={details.objectId}
                />
            </Section>
        ),
        identity: (
            <Section heading={t("events.identity")}>
                <Identity
                    identity={{
                        displayName: details.displayName,
                        id: details.id,
                        objectId: details.objectId,
                        source: details.source,
                        kind: details.kind ?? t("events.notApplicable"),
                        version: details.version ?? t("events.notApplicable"),
                    }}
                />
            </Section>
        ),
        coordinates: coordinateDisplays.length > 0 && (
            <Section heading={t("events.coordinates")}>
                {coordinateDisplays.map(({ key, lat, lng, label }) => (
                    <CoordinateDisplay key={key} lat={lat} lng={lng} label={label} />
                ))}
            </Section>
        ),
        timestamps: (
            <Section heading={t("events.timestamps")}>
                <Timestamps timestampz={details.timestampz} />
            </Section>
        ),
        motion: (
            <Section heading={t("events.motion")}>
                <Motion
                    speed={details.element.speed}
                    course={details.element.course}
                    heading={details.element.heading}
                />
            </Section>
        ),
        contacts:
            details.contacts && details.contacts.length > 0 ? (
                <Section heading={t("events.contacts")}>
                    <ContactList contacts={details.contacts} />
                </Section>
            ) : null,
        attributes: attributeRows.length > 0 && (
            <Section heading={t("events.attributes")}>
                <DetailTable rows={attributeRows} dense />
            </Section>
        ),
    } satisfies Record<InfoSectionId, ReactNode>;

    return (
        <CollapsibleSections>
            <Flex
                direction="column"
                w="full"
                h="full"
                animation={`${fadeInUp} 300ms ease-out forwards`}
            >
                <VStack
                    gap="0"
                    w="full"
                    flex="1"
                    overflowY="auto"
                    css={COLLAPSIBLE_SECTION_LIST_CSS}
                >
                    {infoSections.map((entry) =>
                        "host" in entry ? (
                            <Fragment key={entry.host}>{own[entry.host]}</Fragment>
                        ) : "item" in entry && element ? (
                            <entry.item.Component
                                key={`contributed:${entry.item.id}`}
                                element={element}
                            />
                        ) : null,
                    )}
                </VStack>
            </Flex>
        </CollapsibleSections>
    );
}
