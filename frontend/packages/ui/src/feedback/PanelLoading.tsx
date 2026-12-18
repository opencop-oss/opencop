// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { Center, Spinner, VisuallyHidden, type CenterProps } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";

/** A map panel's loading state: a spinner centred in the space the content will take, announced as a status. */
export function PanelLoading(props: CenterProps) {
    const { t } = useTranslation();
    return (
        <Center h="20" w="full" role="status" {...props}>
            <Spinner size="lg" color="active" aria-hidden />
            <VisuallyHidden>{t("common:loading")}</VisuallyHidden>
        </Center>
    );
}
