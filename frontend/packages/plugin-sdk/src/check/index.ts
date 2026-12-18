// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

/**
 * The static translation checks in `packages/plugin-sdk/src/check/`, run over every owner
 * discovered under a root (`discover.ts`): each key an owner's code uses exists in a bundle it
 * may read, and each of its bundles is complete in every locale. Node-only (files, the
 * extractor), so no code that ships to the browser imports it, and run by path, not by a
 * package alias: `node <sdk>/check/cli.ts`, from the root.
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { performance } from "node:perf_hooks";
import { checkOwnerCompleteness, type CompletenessProblem } from "./completeness.ts";
import {
    bundlePath,
    HOST_NAMESPACE,
    localesOf,
    TRANSLATION_CHECKS,
    type TranslationCheck,
    type TranslationConfig,
    type TranslationOwner,
} from "./config.ts";
import { checkOwnerKeys, type KeyProblem } from "./keys.ts";
import {
    generateNamespaceTypes,
    generateOwnerTypes,
    isGenerated,
    typesAreCurrent,
} from "./generated-types.ts";

export { TRANSLATION_CHECKS } from "./config.ts";
export type { TranslationCheck, TranslationConfig, TranslationOwner } from "./config.ts";
export { discoverTranslations } from "./discover.ts";
export {
    generateNamespaceTypes,
    generateOwnerTypes,
    generatePluginTypes,
} from "./generated-types.ts";

/** The owner name the generated key types are reported under. */
export const GENERATED_TYPES = "generated types";

/** One check over one owner. */
export interface OwnerCheckResult {
    readonly owner: string;
    readonly check: TranslationCheck;
    /** One line per problem; none when the check passed. */
    readonly problems: readonly string[];
    /** Bundles the key check wrote; empty unless it ran with `write`. */
    readonly written: readonly string[];
    /** The extractor warned, so the key check wrote no bundle even with `write`. */
    readonly extractorWarned: boolean;
    readonly seconds: number;
}

export interface CheckTranslationsOptions {
    /** The directory the config's paths are relative to: the one it was discovered under. */
    readonly root: string;
    readonly checks?: readonly TranslationCheck[];
    /** Only the owners holding these namespaces; omitted, every owner. */
    readonly namespaces?: readonly string[];
    /** Add missing keys to their bundles instead of reporting them. */
    readonly write?: boolean;
}

/**
 * Every check over every owner, each reported separately so one broken bundle does not
 * hide another. Problems are results, not exceptions; asking for a namespace no owner
 * holds throws. The key check over every owner also checks every generated key types file —
 * the host's and each self-typed owner's — reported as {@link GENERATED_TYPES}.
 */
export async function checkTranslations(
    config: TranslationConfig,
    { root, checks = TRANSLATION_CHECKS, namespaces, write = false }: CheckTranslationsOptions,
): Promise<OwnerCheckResult[]> {
    for (const namespace of namespaces ?? [])
        if (!config.owners.some((owner) => namespace in owner.bundles))
            throw new Error(`No translation owner holds namespace "${namespace}"`);
    const selected = config.owners.filter(
        (owner) => !namespaces || namespaces.some((namespace) => namespace in owner.bundles),
    );
    const results: OwnerCheckResult[] = [];
    for (const owner of selected)
        for (const check of checks) {
            const started = performance.now();
            const outcome = await runCheck(check, config, owner, root, write);
            const seconds = (performance.now() - started) / 1000;
            results.push({ owner: owner.name, check, ...outcome, seconds });
        }
    if (checks.includes("keys") && !namespaces)
        for (const { path, generate } of generatedTypeFiles(config, root))
            results.push(await checkGeneratedTypes(path, generate, root, write));
    return results;
}

/** Every generated key types file `config` has: the host's, then each self-typed owner's. */
export function generatedTypeFiles(
    config: TranslationConfig,
    root: string,
): { readonly path: string; readonly generate: () => Promise<string> }[] {
    return [
        ...(config.types
            ? [{ path: config.types, generate: () => generateNamespaceTypes(config, { root }) }]
            : []),
        ...config.owners.flatMap(({ types }, index) =>
            types
                ? [
                      {
                          path: types,
                          generate: () =>
                              generateOwnerTypes(config, config.owners[index], { root }),
                      },
                  ]
                : [],
        ),
    ];
}

async function checkGeneratedTypes(
    types: string,
    generate: () => Promise<string>,
    root: string,
    write: boolean,
): Promise<OwnerCheckResult> {
    const started = performance.now();
    const path = resolve(root, types);
    const expected = await generate();
    const result = (problems: string[], written: string[]): OwnerCheckResult => ({
        owner: GENERATED_TYPES,
        check: "keys",
        problems,
        written,
        extractorWarned: false,
        seconds: (performance.now() - started) / 1000,
    });
    if (await typesAreCurrent(path, expected)) return result([], []);
    if (!(await isGenerated(path)))
        return result([`${types} was not written by the checker; it will not overwrite it`], []);
    if (!write) return result([`${types} is stale; regenerate it with the checker's --types`], []);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, expected);
    return result([], [types]);
}

/** The owner's bundle files, in every locale, that are not valid JSON. */
async function unparseableBundles(
    config: TranslationConfig,
    owner: TranslationOwner,
    root: string,
): Promise<string[]> {
    const broken: string[] = [];
    for (const template of Object.values(owner.bundles))
        for (const locale of localesOf(config)) {
            const bundle = bundlePath(template, locale);
            try {
                JSON.parse(await readFile(resolve(root, bundle), "utf8"));
            } catch (error) {
                // A missing locale file is the completeness check's to report.
                if ((error as NodeJS.ErrnoException).code !== "ENOENT") broken.push(bundle);
            }
        }
    return broken;
}

async function runCheck(
    check: TranslationCheck,
    config: TranslationConfig,
    owner: TranslationOwner,
    root: string,
    write: boolean,
): Promise<Pick<OwnerCheckResult, "problems" | "written" | "extractorWarned">> {
    switch (check) {
        case "completeness": {
            const problems = await checkOwnerCompleteness(config, owner, { root });
            return {
                problems: problems.map(describeCompleteness),
                written: [],
                extractorWarned: false,
            };
        }
        case "keys": {
            // i18next's extractor reads an unparseable bundle as empty and, with `write`,
            // rewrites it without its strings: report it and leave it alone instead.
            const unparseable = await unparseableBundles(config, owner, root);
            if (unparseable.length > 0)
                return {
                    problems: unparseable.map((bundle) => `${bundle} is not valid JSON`),
                    written: [],
                    extractorWarned: false,
                };
            const { problems, written } = await checkOwnerKeys(config, owner, { root, write });
            return {
                problems: problems.map(describeKey),
                written,
                extractorWarned: problems.some(({ reason }) => reason === "extractor-warning"),
            };
        }
        default: {
            const exhausted: never = check;
            return exhausted;
        }
    }
}

function describeKey(problem: KeyProblem): string {
    switch (problem.reason) {
        case "missing":
            return `${problem.namespace}:${problem.key} is not in ${problem.bundle}`;
        case "namespace-not-allowed":
            // At run time an unprefixed key reads from the host's bundle, whatever the owner meant.
            return problem.namespace === HOST_NAMESPACE
                ? `${problem.key} has no namespace, so it is the host's; prefix it with the namespace it is in`
                : `${problem.namespace}:${problem.key} is in namespace "${problem.namespace}", which this owner may not use`;
        case "extractor-warning":
            return `the extractor warned, so the keys it found may be wrong: ${problem.message}`;
        default: {
            const exhausted: never = problem;
            return exhausted;
        }
    }
}

function describeCompleteness(problem: CompletenessProblem): string {
    switch (problem.reason) {
        case "file-missing":
            return `${problem.bundle} does not exist`;
        case "file-invalid":
            return `${problem.bundle} is not valid JSON`;
        case "missing":
            return `${problem.namespace}:${problem.key} is missing from ${problem.bundle}`;
        case "empty":
            return `${problem.namespace}:${problem.key} is empty in ${problem.bundle}`;
        default: {
            const exhausted: never = problem;
            return exhausted;
        }
    }
}
