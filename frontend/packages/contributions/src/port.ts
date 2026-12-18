// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

const SOURCE = Symbol("port.source");

interface PortSource<T> {
    readonly get: () => T;
    readonly subscribe: (listener: () => void) => () => void;
}

/**
 * A value the host owns and a contribution reads: framework-neutral, so non-React code
 * reads it as easily as a component does.
 *
 * Opaque on purpose. A component reads a port only through `usePort`, which subscribes;
 * a raw read in render would show the first value and never update. Non-React code reads
 * it with {@link readPort} and follows it with {@link subscribePort}.
 */
export interface Port<T> {
    readonly [SOURCE]: PortSource<T>;
}

/**
 * A port over `get` and `subscribe`. `get` must return the same reference until the value
 * changes: `useSyncExternalStore` compares snapshots by identity, and a fresh object on
 * every read re-renders without end.
 */
export function createPort<T>(
    get: () => T,
    subscribe: (listener: () => void) => () => void,
): Port<T> {
    return { [SOURCE]: { get, subscribe } };
}

/** The port's current value, for non-React code. A component uses `usePort`. */
export function readPort<T>(port: Port<T>): T {
    return port[SOURCE].get();
}

/** Hear every change of the port's value; returns the unsubscribe. */
export function subscribePort<T>(port: Port<T>, listener: () => void): () => void {
    return port[SOURCE].subscribe(listener);
}

/** A port and the setter that changes its value, for a host that pushes values in. */
export interface PortCell<T> {
    readonly port: Port<T>;
    /** Replace the value. Listeners hear it only when it differs by identity. */
    set(value: T): void;
}

export function createPortCell<T>(initial: T): PortCell<T> {
    let value = initial;
    const listeners = new Set<() => void>();
    return {
        port: createPort(
            () => value,
            (listener) => {
                listeners.add(listener);
                return () => listeners.delete(listener);
            },
        ),
        set(next) {
            if (Object.is(next, value)) return;
            value = next;
            for (const listener of [...listeners]) listener();
        },
    };
}
