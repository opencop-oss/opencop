// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it, vi } from "vitest";
import { act, render, screen } from "@testing-library/react";
import type { ComponentType, ReactElement } from "react";
import { createContainment } from "./containment/containment.ts";
import { nativeOwner, pluginOwner, type ContributionOwner } from "./containment/origin.ts";
import { createHostServiceBroker, ownerServices } from "./host/host-services.ts";
import {
    createInMemoryHostServices,
    type InMemoryHostServices,
} from "./host/in-memory-host-services.ts";
import { HostServicesProvider, useHost, usePort } from "./HostServicesContext.tsx";

const WATCHBOX = nativeOwner("opencop.watchbox");
const SHAPES = nativeOwner("opencop.shapes");
const OTHER_TOAST = "other toast";

function setup(source: InMemoryHostServices = createInMemoryHostServices()) {
    const failures: unknown[] = [];
    const containment = createContainment({
        log: { error: vi.fn(), warn: vi.fn() },
        onFailure: (_, error) => failures.push(error),
    });
    const broker = createHostServiceBroker(source, containment);
    const resolve = ownerServices(broker);
    /** `Component` contained for `owner`, as the host contains a registered component. */
    const as = <P extends object>(owner: ContributionOwner, Component: ComponentType<P>) =>
        containment.containComponent({ owner, contribution: "probe", phase: "content" }, Component);
    const renderHosted = (ui: ReactElement) =>
        render(<HostServicesProvider resolve={resolve}>{ui}</HostServicesProvider>);
    return { source, failures, broker, as, renderHosted };
}

describe("useHost", () => {
    it("gives a contained component its own owner's services", () => {
        const { broker, as, renderHosted } = setup();
        const seen = new Map<string, unknown>();
        const Probe = ({ name }: { name: string }) => {
            seen.set(name, useHost());
            return null;
        };
        const AsWatchbox = as(WATCHBOX, Probe);
        const AsShapes = as(SHAPES, Probe);

        renderHosted(
            <>
                <AsWatchbox name="watchbox" />
                <AsShapes name="shapes" />
            </>,
        );

        expect(seen.get("watchbox")).toBe(broker.servicesFor(WATCHBOX));
        expect(seen.get("shapes")).toBe(broker.servicesFor(SHAPES));
    });

    it("throws outside a contained component: there is no owner to build for", () => {
        const { renderHosted } = setup();
        const Probe = () => (useHost(), null);
        const quiet = vi.spyOn(console, "error").mockImplementation(() => undefined);

        expect(() => renderHosted(<Probe />)).toThrow(/no owner here/);
        quiet.mockRestore();
    });

    it("gives a plugin's component its own services, as a native's", () => {
        const { broker, as, renderHosted } = setup();
        const plugin = pluginOwner("acme.plugin");
        let seen: unknown;
        const AsPlugin = as(plugin, () => ((seen = useHost()), null));

        renderHosted(<AsPlugin />);

        expect(seen).toBe(broker.servicesFor(plugin));
    });
});

describe("usePort", () => {
    it("re-renders when the port's value changes, and only then", () => {
        const { source, as, renderHosted } = setup();
        let renders = 0;
        const UserId = as(WATCHBOX, () => {
            renders += 1;
            return <span>{usePort(useHost().user.id)}</span>;
        });
        renderHosted(<UserId />);
        const before = renders;

        act(() => source.userId.set("someone"));
        act(() => source.userId.set("someone"));

        expect(screen.getByText("someone")).toBeDefined();
        expect(renders).toBe(before + 1);
    });

    it("builds an element port once though the component asks on every render", () => {
        const source = createInMemoryHostServices();
        const build = vi.spyOn(source.map, "element");
        const { as, renderHosted } = setup(source);
        const identity = { sourceId: "s", objectId: "o" };
        const Element = as(WATCHBOX, () => {
            const element = usePort(useHost().map.element({ ...identity }));
            return <span>{element?.key}</span>;
        });
        renderHosted(<Element />);

        act(() => source.setElement(identity, { key: "s:o" } as never));

        expect(screen.getByText("s:o")).toBeDefined();
        expect(build).toHaveBeenCalledOnce();
    });
});

describe("a toast an owner shows", () => {
    it("renders its body in a boundary: a body that throws costs only itself", () => {
        const source = createInMemoryHostServices();
        const origins: string[] = [];
        const containment = createContainment({
            log: { error: vi.fn(), warn: vi.fn() },
            onFailure: (origin) => origins.push(`${origin.contribution}:${origin.phase}`),
        });
        const broker = createHostServiceBroker(source, containment);
        const Throws = (): ReactElement => {
            throw new Error("body threw");
        };
        vi.spyOn(console, "error").mockImplementation(() => undefined);

        broker
            .servicesFor(pluginOwner("acme.toasts"))
            .notifications.show({ title: "T", type: "info", content: <Throws /> });
        render(
            <>
                {source.toasts[0]?.content}
                <p>{OTHER_TOAST}</p>
            </>,
        );

        expect(screen.getByText(OTHER_TOAST)).toBeInTheDocument();
        expect(origins).toEqual(["notification:content"]);
    });
});
