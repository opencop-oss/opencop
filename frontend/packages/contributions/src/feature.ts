// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

/**
 * A runtime feature's declaration: its wire name and the copy the admin pages show for it.
 * The host's feature manifest declares its own flags with it; a subject declares a backend
 * feature it reads but does not own with it, in a module of its own, apart from its
 * installer, so the host can read the copy (and the id's type) whether or not the subject's
 * gated contributions are installed.
 */
export interface ConsumedFeatureDeclaration {
    /** The feature's wire name, as the server declares it. */
    readonly id: string;
    readonly labelKey: string;
    readonly descriptionKey: string;
    /**
     * What turning the feature off does beyond "users lose access", added to the admin's
     * confirmation. Omitted: the generic copy alone.
     */
    readonly turnOffConsequenceKey?: string;
}

/**
 * Whether a runtime feature (a backend feature or a frontend flag) is available to this
 * caller, as the host knows it.
 */
export interface FeatureAvailability {
    /**
     * Call `onChange` with the current answer at once, then on every change of it. Refuses a
     * feature the host does not declare. Returns the unsubscribe.
     */
    subscribe(feature: string, onChange: (available: boolean) => void): () => void;
}
