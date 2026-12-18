// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { Text, VStack } from "@chakra-ui/react";
import { useAppHost } from "~/features/contributions/HostContext";
import { Panel } from "@opencop/ui";
import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";
import { sessionDrawHints } from "~/features/map/interaction-runtime/session/derive/draw-hints";
import type { Session } from "~/features/map/interaction-runtime/session/session";
import { useInteraction } from "~/features/map/interaction-runtime/session/selectors";
import { useInteractionRuntime } from "~/features/map/interaction-runtime/RuntimeContext";
import { ContributionBoundary } from "~/features/contributions/ContributionBoundary";
import { toolOrigin } from "@opencop/contributions/containment";

/**
 * Where the active session's draw hints are shown — one host slot for every
 * tool, separate from the tool's `editor`, so a tool can have both.
 *
 * The hints come from the session alone (phase, locked count, custody), never
 * from the geometry, so the outlet re-renders when the session changes and not
 * on every pointer move. The list is a polite live region: a screen reader
 * hears each new instruction without being interrupted.
 */
export function DrawHintOutlet(): ReactElement {
    const session = useInteraction((s) => s.session);
    const { tools } = useAppHost().registries;
    const descriptorId = session.kind === "idle" ? null : session.descriptorId;

    return (
        <VStack align="center" aria-live="polite" pointerEvents="none">
            {/* A tool's kit and grammar hints arrive contained (the tool registry wraps
                them), which catches a throw; the boundary catches a malformed result, so
                a tool's bad hints cost only its hints. */}
            {session.kind !== "idle" ? (
                <ContributionBoundary
                    origin={toolOrigin(
                        descriptorId ? tools.ownerOf(descriptorId) : undefined,
                        descriptorId ?? "edit",
                        "hints",
                    )}
                    resetKey={descriptorId}
                >
                    <DrawHintList session={session} />
                </ContributionBoundary>
            ) : null}
        </VStack>
    );
}

function DrawHintList({ session }: { session: Session }): ReactElement | null {
    const interaction = useInteractionRuntime();
    const { t } = useTranslation();
    const { tools } = useAppHost().registries;
    const hints = sessionDrawHints(interaction, session, tools.get);
    if (hints.length === 0) return null;

    return (
        <Panel>
            <VStack align="start" p="2" gap="0.5">
                {hints.map((hint) => (
                    <Text key={hint.key} fontSize="xs" color="fg.subtle">
                        {t(hint.key as never, hint.values)}
                    </Text>
                ))}
            </VStack>
        </Panel>
    );
}
