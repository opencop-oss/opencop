// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { Flex, Image, Link, Text } from "@chakra-ui/react";
import type { ReadyAttachment, FileAttachment } from "@opencop/api";
import { FileTypeIcon } from "@opencop/ui";
import { useState, type SyntheticEvent } from "react";
import { useTranslation } from "react-i18next";
import { assertNever } from "assert-never";
import { rendersInline } from "./attachment.util";
import { useLatchedUrl } from "./use-latched-url.hook";
import { UrlAttachmentPlayer } from "./UrlAttachmentPlayer";

export function CarouselSlide({
    attachment,
    sourceId,
    objectId,
}: {
    attachment: ReadyAttachment;
    sourceId: string;
    objectId: string;
}) {
    if (attachment.kind === "URL") {
        return (
            <UrlAttachmentPlayer
                attachment={attachment}
                sourceId={sourceId}
                objectId={objectId}
                style={{ width: "100%", maxHeight: "100%" }}
            />
        );
    }

    return <FileCarouselSlide attachment={attachment} />;
}

function FileCarouselSlide({ attachment }: { attachment: FileAttachment }) {
    const { t } = useTranslation();
    // Download links take the freshest URL; rendered media keep theirs so polling can't reload them.
    const url = attachment.url;
    const [mediaSrc, refreshMediaSrc] = useLatchedUrl(url);
    // Set when loading fails with no newer URL to try (e.g. a codec this browser can't decode).
    const [loadFailed, setLoadFailed] = useState(false);
    const onPlaybackError = (e: SyntheticEvent<HTMLMediaElement>) => {
        if (!refreshMediaSrc(e.currentTarget.currentTime)) setLoadFailed(true);
    };

    if (loadFailed) return <DownloadBlock attachment={attachment} />;

    switch (attachment.record.contentType) {
        case "IMAGE":
            return (
                <Image
                    src={mediaSrc}
                    onError={() => {
                        if (!refreshMediaSrc()) setLoadFailed(true);
                    }}
                    alt={attachment.record.originalFilename}
                    maxWidth="100%"
                    maxHeight="100%"
                    width="auto"
                    height="auto"
                    objectFit="contain"
                    borderRadius="md"
                    display="block"
                />
            );

        case "VIDEO":
            return (
                <video
                    src={mediaSrc}
                    onError={onPlaybackError}
                    aria-label={attachment.record.originalFilename}
                    controls
                    playsInline
                    style={{
                        display: "block",
                        maxWidth: "100%",
                        maxHeight: "100%",
                        width: "auto",
                        height: "auto",
                    }}
                />
            );

        case "AUDIO":
            return (
                <Flex
                    direction="column"
                    align="center"
                    justify="center"
                    gap="3"
                    height="100%"
                    width="100%"
                >
                    <FileTypeIcon
                        mimeType={attachment.record.mimeType}
                        contentType={attachment.record.contentType}
                        size={48}
                    />
                    <Text fontSize="sm" color="fg.muted">
                        {attachment.record.originalFilename}
                    </Text>
                    <audio
                        src={mediaSrc}
                        aria-label={attachment.record.originalFilename}
                        onError={onPlaybackError}
                        controls
                        style={{ width: "100%", maxWidth: 400 }}
                    />
                </Flex>
            );

        case "DOCUMENT":
            return rendersInline(attachment) ? (
                // Latched so a re-sign doesn't reload the open PDF; iframes fire no `error`, so an
                // expired link (5–10 min PDF TTL) only recovers when the slide remounts.
                <iframe
                    src={mediaSrc}
                    title={attachment.record.originalFilename}
                    style={{
                        width: "100%",
                        height: "100%",
                        border: "none",
                        borderRadius: "var(--chakra-radii-md)",
                    }}
                />
            ) : (
                <Flex
                    direction="column"
                    align="center"
                    justify="center"
                    gap="3"
                    height="100%"
                    color="fg.muted"
                >
                    <FileTypeIcon
                        mimeType={attachment.record.mimeType}
                        contentType={attachment.record.contentType}
                        size={48}
                    />
                    <Text fontSize="sm">{attachment.record.originalFilename}</Text>
                    <Link
                        href={url}
                        target="_blank"
                        rel="noopener noreferrer"
                        fontSize="xs"
                        color="blue.400"
                        textDecoration="underline"
                    >
                        {t("events.downloadFile")}
                    </Link>
                </Flex>
            );

        case "OTHER":
            return <DownloadBlock attachment={attachment} />;

        default:
            return assertNever(attachment.record.contentType);
    }
}

function DownloadBlock({ attachment }: { attachment: FileAttachment }) {
    const { t } = useTranslation();
    return (
        <Flex
            direction="column"
            align="center"
            justify="center"
            gap="3"
            height="100%"
            color="fg.muted"
        >
            <FileTypeIcon
                mimeType={attachment.record.mimeType}
                contentType={attachment.record.contentType}
                size={48}
            />
            <Text fontSize="sm">{attachment.record.originalFilename}</Text>
            <Link
                href={attachment.url}
                target="_blank"
                rel="noopener noreferrer"
                fontSize="xs"
                colorPalette="brand"
            >
                {t("events.downloadFile")}
            </Link>
        </Flex>
    );
}
