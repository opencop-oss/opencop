// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { useHost, usePort } from "@opencop/contributions";
import { getErrorMessage } from "@opencop/api";
import { Button, Center, HStack, Text, VisuallyHidden, VStack } from "@chakra-ui/react";
import { NoResults, PanelHeader } from "@opencop/ui";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useToolSession } from "@opencop/tools";
import { useSpinDelay } from "spin-delay";
import { WatchboxCard } from "./WatchboxCard";
import { WatchboxCreateButton } from "./WatchboxCreateButton";
import { WatchboxDeleteDialog } from "./WatchboxDeleteDialog";
import { WatchboxDetail } from "./WatchboxDetail";
import { WatchboxReenableDialog, type WatchboxReenablePending } from "./WatchboxReenableDialog";
import { parseWatchboxError } from "./watchbox.api";
import { watchboxErrorMessage, watchboxErrorMessageKey } from "./watchbox-error.util";
import { useWatchboxMutes, useWatchboxPanel, useWatchboxStores } from "./WatchboxContext";
import { WatchboxForm } from "./WatchboxForm";
import type { Watchbox } from "./watchbox.model";
import { watchboxMutations, watchboxQueries } from "./watchbox.queries";
import { useWatchboxPolygon } from "./use-watchbox-polygon.hook";
import { EMPTY_MUTED_IDS } from "./watchbox-mute.store";
import { matchesSearch } from "@opencop/utils";

export function WatchboxPanel() {
    const { t, i18n } = useTranslation();
    const session = useToolSession();
    const polygon = useWatchboxPolygon();
    const { panel } = useWatchboxStores();
    const hideDisabled = useWatchboxPanel((s) => s.hideDisabled);
    const setHideDisabled = useWatchboxPanel((s) => s.setHideDisabled);
    const host = useHost();
    const userId = usePort(host.user.id);
    const mutedIds = useWatchboxMutes((s) => s.mutedIdsByUser[userId] ?? EMPTY_MUTED_IDS);
    const { setMuted } = useWatchboxMutes((s) => s.actions);
    const client = useQueryClient();
    const showToast = host.notifications.show;

    const selectedId = useWatchboxPanel((s) => s.selected);
    const select = useWatchboxPanel((s) => s.select);
    const deleteOptions = watchboxMutations.delete(client);
    const {
        mutate: deleteMutate,
        isPending: isDeleting,
        variables: deletingId,
    } = useMutation({
        ...deleteOptions,
        onSuccess: (...args) => {
            deleteOptions.onSuccess?.(...args);
            showToast({ type: "success", title: t("watchbox:deleted") });
        },
        onError: (error, ...rest) => {
            deleteOptions.onError?.(error, ...rest);
            const key = watchboxErrorMessageKey(error);
            showToast({
                type: "error",
                title: t("watchbox:deleteError"),
                description: key ? t(key) : getErrorMessage(error),
            });
        },
    });
    const { mutateAsync: patchAsync } = useMutation(watchboxMutations.patch(client));
    const { data, isPending, isError, isFetching, refetch } = useQuery(
        watchboxQueries.watchboxes(),
    );
    const watchboxes = data ?? [];
    const [search, setSearch] = useState("");
    const visibleWatchboxes = watchboxes.filter(
        (watchbox) => (!hideDisabled || watchbox.enabled) && matchesSearch(watchbox.name, search),
    );
    // `data` stays defined after the first successful fetch even if a later
    // background refetch fails, so this — not an empty `watchboxes` array —
    // distinguishes "never loaded" from "loaded, then refresh failed."
    const hasLoadedOnce = data !== undefined;
    const showLoading = useSpinDelay(isPending, { delay: 500, minDuration: 200, ssr: false });
    const [pendingDelete, setPendingDelete] = useState<Watchbox | null>(null);
    const [pendingReenable, setPendingReenable] = useState<WatchboxReenablePending | null>(null);
    const [patchErrorAnnouncement, setPatchErrorAnnouncement] = useState("");
    const pendingPatchIdsRef = useRef(new Set<string>());
    const [pendingPatchIds, setPendingPatchIds] = useState<ReadonlySet<string>>(() => new Set());
    const listErrorMessage = isError
        ? hasLoadedOnce
            ? t("watchbox:listRefreshFailed")
            : t("watchbox:listUnavailable")
        : "";

    const deleteWatchbox = (watchbox: Watchbox) =>
        deleteMutate(watchbox.id, {
            // Scope completion to the submitted watchbox even if panel state is
            // changed by something other than the guarded dialog controls.
            onSuccess: () => {
                const { selected, select } = panel.getState();
                if (selected === watchbox.id) select(null);
                setMuted(userId, watchbox.id, false);
            },
            onSettled: () =>
                setPendingDelete((current) => (current?.id === watchbox.id ? null : current)),
        });

    const closeDeleteDialog = () => {
        // Keep the active request visible and prevent another row from replacing
        // its mutation observer before its completion callbacks have run.
        if (!isDeleting) setPendingDelete(null);
    };

    const showPatchError = (error: unknown) => {
        const title = t("watchbox:patchError");
        const description =
            watchboxErrorMessage(error, t, i18n.resolvedLanguage) ?? getErrorMessage(error);
        setPatchErrorAnnouncement(description || title);
        showToast({
            type: "error",
            title,
            description,
        });
    };

    const beginPatch = (id: string) => {
        if (pendingPatchIdsRef.current.has(id)) return false;
        pendingPatchIdsRef.current.add(id);
        setPendingPatchIds(new Set(pendingPatchIdsRef.current));
        return true;
    };

    const endPatch = (id: string) => {
        pendingPatchIdsRef.current.delete(id);
        setPendingPatchIds(new Set(pendingPatchIdsRef.current));
    };

    // Disabling never needs confirmation. Re-enabling may require a second,
    // explicitly confirmed request when the server reports a tracking reset.
    const toggleEnabled = async (watchbox: Watchbox, enabled: boolean) => {
        if (!beginPatch(watchbox.id)) return;
        // Clearing first makes an identical failure on a retry a new live-region update.
        setPatchErrorAnnouncement("");
        try {
            await patchAsync({ id: watchbox.id, enabled });
            showToast({
                type: "success",
                title: t(enabled ? "watchbox:enableSuccess" : "watchbox:disableSuccess"),
            });
        } catch (error) {
            const response = parseWatchboxError(error);
            if (enabled && response?.code === "WATCHBOX_TRACKING_RESET_CONFIRMATION_REQUIRED") {
                setPendingReenable((current) =>
                    current && current.watchbox.id !== watchbox.id
                        ? current
                        : { watchbox, reasons: response.reasons },
                );
            } else {
                showPatchError(error);
            }
        } finally {
            endPatch(watchbox.id);
        }
    };

    // The confirmed retry owns closing its dialog after the request settles.
    const confirmReenable = async () => {
        if (!pendingReenable) return;
        const { watchbox } = pendingReenable;
        if (!beginPatch(watchbox.id)) return;
        setPatchErrorAnnouncement("");
        try {
            await patchAsync({ id: watchbox.id, enabled: true, confirmTrackingReset: true });
            showToast({ type: "success", title: t("watchbox:enableSuccess") });
            setPendingReenable((current) =>
                current?.watchbox.id === watchbox.id ? null : current,
            );
        } catch (error) {
            const response = parseWatchboxError(error);
            if (response?.code === "WATCHBOX_TRACKING_RESET_CONFIRMATION_REQUIRED") {
                setPendingReenable((current) =>
                    current?.watchbox.id === watchbox.id
                        ? { watchbox, reasons: response.reasons }
                        : current,
                );
                return;
            }
            showPatchError(error);
            setPendingReenable((current) =>
                current?.watchbox.id === watchbox.id ? null : current,
            );
        } finally {
            endPatch(watchbox.id);
        }
    };

    // Leaving a detail unmounts the control that had focus, whether by delete
    // or by the breadcrumb, so focus would fall to <body>. Focus the list instead.
    const listRef = useRef<HTMLDivElement>(null);
    const detailActionsRef = useRef<HTMLButtonElement>(null);
    const previousSelectedRef = useRef<string | null>(null);
    useEffect(() => {
        const leftDetail = previousSelectedRef.current !== null && selectedId === null;
        previousSelectedRef.current = selectedId;
        if (leftDetail) listRef.current?.focus();
    }, [selectedId]);

    // Starting a draw drops the inspected watchbox so a later save returns to the list.
    const [drawing, setDrawing] = useState(false);
    if (drawing !== !!polygon) {
        setDrawing(!!polygon);
    }

    useEffect(() => {
        if (drawing) select(null);
    }, [drawing, select]);

    const hasList = !isPending && watchboxes.length > 0;

    const retryButton = (
        <Button
            size="xs"
            variant="outline"
            colorPalette="secondary"
            loading={isFetching}
            loadingText={t("common:retry")}
            onClick={() => void refetch()}
        >
            {t("common:retry")}
        </Button>
    );

    const refreshWarning = isError && (
        <HStack justify="space-between" align="center" w="full">
            <Text fontSize="xs" color="fg.error">
                {listErrorMessage}
            </Text>
            {retryButton}
        </HStack>
    );

    if (polygon) {
        return (
            <VStack w="full" h="full">
                <WatchboxForm
                    polygon={polygon}
                    // The polygon lives on the server now. The runtime holds no
                    // custody over it, so save ends the session successfully.
                    onSaved={() => session.save()}
                    onCancel={() => session.cancel()}
                />
            </VStack>
        );
    }

    if (selectedId) {
        return (
            <VStack w="full" h="full">
                <WatchboxDetail
                    watchboxId={selectedId}
                    onBack={() => select(null)}
                    isDeleting={isDeleting && deletingId === selectedId}
                    onDelete={async () => {
                        const selectedWatchbox =
                            client.getQueryData<Watchbox>(
                                watchboxQueries.watchbox(selectedId).queryKey,
                            ) ?? watchboxes.find((watchbox) => watchbox.id === selectedId);
                        if (selectedWatchbox) setPendingDelete(selectedWatchbox);
                    }}
                    isMuted={mutedIds.includes(selectedId)}
                    onToggleMuted={(muted) => setMuted(userId, selectedId, muted)}
                    actionsTriggerRef={detailActionsRef}
                />
                {/* Delete lives in the ⋮ menu, which unmounts on select, so
                    finalFocusEl points back at its trigger instead of the
                    menu item itself, which no longer exists once the menu
                    closes. A confirmed delete leaves detailActionsRef null;
                    zag's setReturnFocus falls back when finalFocusEl returns
                    a falsy value, so the leftDetail effect above still moves
                    focus to the list. */}
                <WatchboxDeleteDialog
                    watchbox={pendingDelete}
                    onClose={closeDeleteDialog}
                    onConfirm={deleteWatchbox}
                    loading={isDeleting && deletingId === pendingDelete?.id}
                    disabled={isDeleting}
                    finalFocusEl={() => detailActionsRef.current}
                />
            </VStack>
        );
    }

    return (
        <VStack
            ref={listRef}
            tabIndex={-1}
            outline="none"
            w="full"
            h="full"
            gap={2}
            align="stretch"
        >
            <PanelHeader
                title={t("watchbox:title")}
                search={
                    hasLoadedOnce
                        ? {
                              value: search,
                              onChange: setSearch,
                              placeholder: t("watchbox:searchPlaceholder"),
                          }
                        : undefined
                }
                searchActions={
                    <>
                        {hasList && (
                            <Button
                                variant="panelText"
                                size="panelText"
                                color="fg.muted"
                                onClick={() => setHideDisabled(!hideDisabled)}
                                aria-pressed={hideDisabled}
                            >
                                {t(
                                    hideDisabled
                                        ? "watchbox:showDisabled"
                                        : "watchbox:hideDisabled",
                                )}
                            </Button>
                        )}
                        <WatchboxCreateButton variant="panelText" size="panelText" />
                    </>
                }
            />
            {/* These live regions stay mounted so screen readers observe text changes
                instead of nodes inserted with their messages already populated. */}
            <VisuallyHidden role="alert" aria-atomic="true">
                {patchErrorAnnouncement}
            </VisuallyHidden>
            <VisuallyHidden role="alert">{hasLoadedOnce ? "" : listErrorMessage}</VisuallyHidden>
            <VisuallyHidden aria-live="polite">
                {hasLoadedOnce ? listErrorMessage : ""}
            </VisuallyHidden>
            {isPending ? (
                showLoading && (
                    <Text fontSize="sm" role="status">
                        {t("common:loading")}
                    </Text>
                )
            ) : isError && !hasLoadedOnce ? (
                <VStack align="start" gap={2}>
                    <Text fontSize="sm" color="fg.error">
                        {t("watchbox:listUnavailable")}
                    </Text>
                    {retryButton}
                </VStack>
            ) : watchboxes.length === 0 ? (
                <>
                    {refreshWarning}
                    <Center w="full" h="full">
                        <Text fontSize="xs" color="fg.muted" textAlign="center" px="6">
                            {t("watchbox:emptyState")}
                        </Text>
                    </Center>
                </>
            ) : (
                <>
                    {refreshWarning}
                    <NoResults show={visibleWatchboxes.length === 0} />
                    <VStack w="full" align="stretch" gap="0">
                        {visibleWatchboxes.map((watchbox) => (
                            <WatchboxCard
                                key={watchbox.id}
                                watchbox={watchbox}
                                open={() => select(watchbox.id)}
                                onDeleteClick={() => setPendingDelete(watchbox)}
                                onToggleEnabled={(enabled) => void toggleEnabled(watchbox, enabled)}
                                isMuted={mutedIds.includes(watchbox.id)}
                                onToggleMuted={(muted) => setMuted(userId, watchbox.id, muted)}
                                togglePending={pendingPatchIds.has(watchbox.id)}
                            />
                        ))}
                    </VStack>
                </>
            )}
            <WatchboxDeleteDialog
                watchbox={pendingDelete}
                onClose={closeDeleteDialog}
                onConfirm={deleteWatchbox}
                loading={isDeleting && deletingId === pendingDelete?.id}
                disabled={isDeleting}
                finalFocusEl={() => listRef.current}
            />
            <WatchboxReenableDialog
                pending={pendingReenable}
                onClose={() => setPendingReenable(null)}
                onConfirm={confirmReenable}
                loading={
                    pendingReenable !== null && pendingPatchIds.has(pendingReenable.watchbox.id)
                }
            />
        </VStack>
    );
}
