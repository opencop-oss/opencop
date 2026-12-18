// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { omit } from "lodash";
import { Flex, useSlotRecipe, type FlexProps, type HeadingProps } from "@chakra-ui/react";
import { createContext, use, type ReactElement, type ReactNode } from "react";
import { CollapsiblePanelSection } from "../surfaces/CollapsiblePanelSection.tsx";
import { AccentHeading } from "./AccentHeading.tsx";

const CollapsibleContext = createContext(false);

/**
 * Makes every `Section` rendered inside it a collapsible section with the map panels' header
 * band, so a host surface gets collapsible sections from plugin contributions without each
 * plugin opting in.
 */
export function CollapsibleSections({ children }: { children: ReactNode }): ReactElement {
    return <CollapsibleContext value={true}>{children}</CollapsibleContext>;
}

export interface SectionProps extends FlexProps {
    heading: string;
    /** Props for the heading, such as a smaller `size`. Ignored when collapsible. */
    headingProps?: HeadingProps;
    /** Controls beside the heading (a settings button). */
    actions?: ReactNode;
}

/**
 * A titled block in a panel: an accent heading over its children, stacked. Inside
 * `CollapsibleSections` it renders as a collapsible section instead, open by default.
 */
export function Section(props: SectionProps): ReactElement {
    const collapsible = use(CollapsibleContext);
    return collapsible ? <CollapsibleBlock {...props} /> : <StaticSection {...props} />;
}

function StaticSection({
    heading,
    headingProps,
    actions,
    children,
    ...rest
}: SectionProps): ReactElement {
    return (
        <Flex direction="column" w="full" gap={2} {...rest}>
            <Flex align="center" gap="2" w="full">
                <AccentHeading rootProps={{ flex: "1" }} headingProps={headingProps}>
                    {heading}
                </AccentHeading>
                {actions}
            </Flex>
            {children}
        </Flex>
    );
}

function CollapsibleBlock({ heading, actions, children, ...props }: SectionProps): ReactElement {
    const rest = omit(props, "headingProps");
    const styles = useSlotRecipe({ key: "panelSection" })();
    return (
        <Flex direction="column" w="full" role="region" aria-label={heading} {...rest}>
            <CollapsiblePanelSection
                title={heading}
                actions={actions}
                contentProps={{ css: styles.plainBody }}
            >
                {children}
            </CollapsiblePanelSection>
        </Flex>
    );
}
