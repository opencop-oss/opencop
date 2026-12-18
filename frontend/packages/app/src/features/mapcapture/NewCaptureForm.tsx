// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { Button, HStack, Input, VStack } from "@chakra-ui/react";
import { ErrorMessage, Form, Formik } from "formik";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import * as Yup from "yup";
import { TacticalText } from "@opencop/ui";
import type { MapCaptureResponse } from "@opencop/api";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { mapCaptureMutations } from "./mapcapture.queries";
import { useMapStore } from "../map/core/map.store";

const NAME_ERROR_ID = "capture-name-error";

export interface NewCaptureFormProps {
    /** Existing captures, for the unique-name rule. */
    captures: MapCaptureResponse[];
    /** Closes the form; called on Cancel and a successful save. */
    onClose: () => void;
}

/** Inline form that names and saves the current map view as a new capture. */
export function NewCaptureForm({ captures, onClose }: NewCaptureFormProps) {
    const { t } = useTranslation();
    const queryClient = useQueryClient();
    const createMutation = useMutation(mapCaptureMutations.create(queryClient));
    const [submitError, setSubmitError] = useState<string | null>(null);

    const schema = Yup.object().shape({
        name: Yup.string()
            .min(3, t("mapCapture.nameMinLength"))
            .required(t("mapCapture.nameRequired"))
            .test("unique", t("mapCapture.nameExists"), (value) => {
                if (!value) return true;
                return !captures.some((c) => c.name === value);
            }),
    });

    return (
        <Formik
            initialValues={{ name: "" }}
            validationSchema={schema}
            onSubmit={(values) => {
                const { longitude, latitude, zoom, pitch, bearing } = useMapStore.getState();
                setSubmitError(null);
                createMutation.mutate(
                    {
                        name: values.name,
                        mapView: {
                            longitude,
                            latitude,
                            zoom: zoom ?? 1,
                            pitch: pitch ?? 0,
                            bearing: bearing ?? 0,
                        },
                    },
                    {
                        onSuccess: onClose,
                        onError: (err) => {
                            setSubmitError(
                                err instanceof Error ? err.message : t("mapCapture.createError"),
                            );
                        },
                    },
                );
            }}
        >
            {({ values, errors, touched, handleChange }) => (
                <Form noValidate>
                    <VStack align="stretch" gap="1" px="1" pt="1.5" pb="0.5">
                        <HStack gap="1.5">
                            <Input
                                name="name"
                                size="panel"
                                variant="flushed"
                                flex="1"
                                minW="0"
                                value={values.name}
                                onChange={handleChange}
                                placeholder={t("mapCapture.namePlaceholder")}
                                aria-label={t("mapCapture.captureName")}
                                aria-invalid={touched.name && !!errors.name}
                                aria-describedby={NAME_ERROR_ID}
                                autoComplete="off"
                                autoFocus
                            />
                            <Button
                                type="submit"
                                variant="solid"
                                colorPalette="brand"
                                size="panel"
                                loading={createMutation.isPending}
                                loadingText={t("common:saving")}
                            >
                                {t("common:create")}
                            </Button>
                            <Button type="button" variant="outline" size="panel" onClick={onClose}>
                                {t("common:cancel")}
                            </Button>
                        </HStack>
                        <ErrorMessage name="name">
                            {(msg) => (
                                <TacticalText
                                    id={NAME_ERROR_ID}
                                    color="type.error"
                                    fontSize="xs"
                                    role="alert"
                                >
                                    {msg}
                                </TacticalText>
                            )}
                        </ErrorMessage>
                        {submitError && (
                            <TacticalText color="type.error" fontSize="xs" role="alert">
                                {submitError}
                            </TacticalText>
                        )}
                    </VStack>
                </Form>
            )}
        </Formik>
    );
}
