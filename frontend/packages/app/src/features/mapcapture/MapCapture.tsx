// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { Button, Collapsible, Flex, VStack } from "@chakra-ui/react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { FaCamera } from "react-icons/fa6";
import {
    TacticalText,
    PanelCard,
    PanelHeader,
    scrollbarStyles,
    SortableLayerList,
    CopyButton,
    DeleteIconButton,
    PanelLoading,
} from "@opencop/ui";
import { compact, differenceBy, keyBy } from "lodash";
import { useMapCaptureOrderStore, useMapCaptureOrderActions } from "./mapcapture-order.store";
import { SortableCaptureEntry } from "./SortableCaptureEntry";
import { useCoordFormat } from "~/features/coordinates/CoordFormatContext";
import { formatCoord, matchesSearch } from "@opencop/utils";
import type { MapCaptureResponse } from "@opencop/api";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { mapCaptureMutations, mapCaptureQueries } from "./mapcapture.queries";
import { NewCaptureForm } from "./NewCaptureForm";
import { useToast } from "~/features/notifications/use-toast.hook";
import { ConfirmDeleteDialog } from "~/features/membership-management/ConfirmDeleteDialog";
import {
    preferencesQueries,
    preferencesMutations,
} from "~/features/preferences/preferences.queries";
import { useViewActions } from "../map/core/slices/view/view.hook";

export function MapCapture() {
    const { t } = useTranslation();
    const [createOpen, setCreateOpen] = useState(false);
    const newCaptureRef = useRef<HTMLButtonElement>(null);
    const { flyTo } = useViewActions();
    const queryClient = useQueryClient();
    const { showToast } = useToast();
    const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
    const [search, setSearch] = useState("");

    const captureOrder = useMapCaptureOrderStore((s) => s.order);
    const { reorderCaptures, reconcile } = useMapCaptureOrderActions();
    const { format: coordFormat } = useCoordFormat();

    const { data: preferences } = useQuery(preferencesQueries.current());
    const { data: captures = [], isLoading, isError } = useQuery(mapCaptureQueries.list());

    const serverCaptureIds = useMemo(() => captures.map((c) => c.id), [captures]);
    useEffect(() => {
        if (isLoading || isError) return;
        reconcile(serverCaptureIds);
    }, [serverCaptureIds, isLoading, isError, reconcile]);

    const deleteMutation = useMutation(mapCaptureMutations.delete(queryClient));
    const updatePreferences = useMutation(preferencesMutations.update(queryClient));

    // Backend returns initialView as full MapCaptureResponse object, extract the ID
    const defaultCaptureId = preferences?.initialView?.id ?? null;

    const pendingDeleteCapture = captures.find((c) => c.id === pendingDeleteId) ?? null;

    const orderedCaptures = useMemo(() => {
        if (captureOrder.length === 0) return captures;
        const byId = keyBy(captures, "id");
        const ordered = compact(captureOrder.map((id) => byId[id]));
        return [...ordered, ...differenceBy(captures, ordered, "id")];
    }, [captures, captureOrder]);

    const visibleCaptures = useMemo(() => {
        return orderedCaptures.filter((c) => matchesSearch(c.name, search));
    }, [orderedCaptures, search]);

    const captureIds = useMemo(() => visibleCaptures.map((c) => c.id), [visibleCaptures]);

    /** Closes the new-capture form and hands focus back to its trigger. */
    function closeCreateForm(): void {
        setCreateOpen(false);
        newCaptureRef.current?.focus();
    }

    function handleCaptureClick(capture: MapCaptureResponse): void {
        flyTo({
            pitch: capture.mapView.pitch,
            bearing: capture.mapView.bearing,
            zoom: capture.mapView.zoom,
            center: [capture.mapView.longitude, capture.mapView.latitude],
            speed: 2.5,
        });
    }

    function handleConfirmDelete(): void {
        if (!pendingDeleteId) return;
        deleteMutation.mutate(pendingDeleteId, {
            onSuccess: (_, deletedId) => {
                if (defaultCaptureId === deletedId) {
                    updatePreferences.mutate({ initialView: null });
                }
                setPendingDeleteId(null);
            },
            onError: () => {
                showToast({
                    type: "error",
                    title: t("mapCapture.deleteError"),
                });
            },
        });
    }

    /** Reorders the visible (searched) captures in place, keeping the hidden ones where they were. */
    function handleReorder(newVisibleIds: string[]): void {
        const visible = new Set(newVisibleIds);
        const queue = [...newVisibleIds];
        reorderCaptures(
            orderedCaptures.map((c) => (visible.has(c.id) ? (queue.shift() ?? c.id) : c.id)),
        );
    }

    return (
        <Flex direction="column" height="100%" width="100%">
            {pendingDeleteCapture && (
                <ConfirmDeleteDialog
                    isOpen
                    onClose={() => setPendingDeleteId(null)}
                    onDelete={handleConfirmDelete}
                    userName={pendingDeleteCapture.name}
                />
            )}

            <PanelHeader
                title={t("mapCapture.listTitle")}
                search={{
                    value: search,
                    onChange: setSearch,
                    placeholder: t("mapCapture.searchPlaceholder"),
                }}
                searchActions={
                    <Button
                        ref={newCaptureRef}
                        variant="panelText"
                        size="panelText"
                        // aria-disabled, not disabled: the button stays focusable, so focus can
                        // return to it the moment the form closes.
                        aria-disabled={createOpen}
                        onClick={() => {
                            if (!createOpen) setCreateOpen(true);
                        }}
                    >
                        <FaCamera />
                        {t("mapCapture.newCapture")}
                    </Button>
                }
            />
            <Collapsible.Root open={createOpen} lazyMount unmountOnExit flexShrink={0}>
                <Collapsible.Content _motionReduce={{ animationName: "none" }}>
                    <NewCaptureForm captures={captures} onClose={closeCreateForm} />
                </Collapsible.Content>
            </Collapsible.Root>
            <VStack
                w="full"
                flex="1"
                overflowY="auto"
                borderRadius="sm"
                p="1"
                userSelect="none"
                css={scrollbarStyles}
            >
                {isLoading && <PanelLoading />}
                {isError && (
                    <TacticalText color="type.error" role="alert">
                        {t("mapCapture.loadError")}
                    </TacticalText>
                )}
                {!isLoading && !isError && (
                    <SortableLayerList ids={captureIds} onReorder={handleReorder}>
                        <VStack w="full" align="stretch" gap="0">
                            {visibleCaptures.map((capture) => {
                                const { latitude, longitude } = capture.mapView;
                                return (
                                    <SortableCaptureEntry
                                        key={capture.id}
                                        id={capture.id}
                                        captureName={capture.name}
                                    >
                                        {(handle) => (
                                            <PanelCard
                                                title={capture.name}
                                                meta={`${latitude.toFixed(2)}, ${longitude.toFixed(2)}`}
                                                onActivate={() => handleCaptureClick(capture)}
                                                buttons={
                                                    <>
                                                        <CopyButton
                                                            value={formatCoord(
                                                                latitude,
                                                                longitude,
                                                                coordFormat,
                                                            )}
                                                            label={t(
                                                                "mapCapture.copyCoordinatesOf",
                                                                { name: capture.name },
                                                            )}
                                                            size="panelIcon"
                                                            variant="toolbar"
                                                            iconSize={13}
                                                        />
                                                        <DeleteIconButton
                                                            label={t("mapCapture.removeNamed", {
                                                                name: capture.name,
                                                            })}
                                                            disabled={deleteMutation.isPending}
                                                            onClick={() =>
                                                                setPendingDeleteId(capture.id)
                                                            }
                                                        />
                                                    </>
                                                }
                                                handle={handle}
                                            />
                                        )}
                                    </SortableCaptureEntry>
                                );
                            })}
                        </VStack>
                    </SortableLayerList>
                )}
            </VStack>
        </Flex>
    );
}
