// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

/**
 * Runs the translation checks from the command line, over the owners discovered in the
 * working directory (`discover.ts`):
 *
 *     node cli.ts [--check keys|completeness]... [--namespace <ns>]... [--write] [--junit <file>]
 *     node cli.ts --types [--out <file>]
 *
 * Every owner is reported before the exit code is set. `--write` adds missing keys to their
 * bundles, with empty values to fill in, instead of failing on them, and — run over every
 * owner — rewrites the host's generated key types.
 *
 * `--types` only writes key types: the host's generated file and each self-typed owner's, or
 * with `--out` a whole i18next augmentation for a plugin's own build in its own repository
 * (`generatePluginTypes`).
 */
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { parseArgs } from "node:util";
import { TRANSLATION_CHECKS, type TranslationCheck } from "./config.ts";
import { discoverTranslations } from "./discover.ts";
import {
    checkTranslations,
    generatedTypeFiles,
    generatePluginTypes,
    GENERATED_TYPES,
    type OwnerCheckResult,
} from "./index.ts";
import { toJUnit } from "./junit.ts";

const OPTIONS = {
    check: { type: "string", multiple: true },
    namespace: { type: "string", multiple: true },
    write: { type: "boolean", default: false },
    junit: { type: "string" },
    types: { type: "boolean", default: false },
    out: { type: "string" },
} as const;

let parsed: ReturnType<typeof parseArgs<{ options: typeof OPTIONS }>>;
try {
    parsed = parseArgs({ options: OPTIONS });
} catch (error) {
    // An unknown or malformed option is a misuse to report in one line, not a stack trace.
    console.error(`✗ ${error instanceof Error ? error.message : String(error)}`);
    process.exit(2);
}
const { values } = parsed;

const isCheck = (value: string): value is TranslationCheck =>
    (TRANSLATION_CHECKS as readonly string[]).includes(value);
const requested = values.check ?? [...TRANSLATION_CHECKS];
const unknown = requested.filter((check) => !isCheck(check));
if (unknown.length > 0) {
    const problem = `Unknown check "${unknown[0]}"; expected one of ${TRANSLATION_CHECKS.join(", ")}`;
    console.error(`✗ ${problem}`);
    if (values.junit) {
        await mkdir(dirname(resolve(values.junit)), { recursive: true });
        await writeFile(
            values.junit,
            toJUnit([
                {
                    owner: "translation tree",
                    check: "keys",
                    problems: [problem],
                    written: [],
                    extractorWarned: false,
                    seconds: 0,
                },
            ]),
        );
    }
    process.exit(2);
}
const checks = requested.filter(isCheck);

/** Write `results` as JUnit when asked, so CI's test summary shows them. */
async function reportJUnit(results: readonly OwnerCheckResult[]): Promise<void> {
    if (!values.junit) return;
    await mkdir(dirname(resolve(values.junit)), { recursive: true });
    await writeFile(values.junit, toJUnit(results));
}

const root = process.cwd();
let results: OwnerCheckResult[];
try {
    const config = discoverTranslations(root);

    if (values.types) {
        const files = values.out
            ? [{ path: resolve(values.out), generate: () => generatePluginTypes(config, { root }) }]
            : config.types
              ? generatedTypeFiles(config, root)
              : [];
        if (files.length === 0) {
            console.error("Nowhere to write: no host owns `translation` here, so pass --out");
            process.exit(2);
        }
        for (const { path, generate } of files) {
            const out = resolve(root, path);
            await mkdir(dirname(out), { recursive: true });
            await writeFile(out, await generate());
            console.log(`wrote ${out}`);
        }
        process.exit(0);
    }
    results = await checkTranslations(config, {
        root,
        checks,
        namespaces: values.namespace,
        write: values.write,
    });
} catch (error) {
    // The tree itself is refused — a misfiled or unreadable bundle, a namespace in two owners,
    // an unknown --namespace — so no owner was checked. Report it as one failure, not a trace.
    const problem = error instanceof Error ? error.message : String(error);
    console.error(`✗ ${problem}`);
    await reportJUnit([
        {
            owner: "translation tree",
            check: checks[0],
            problems: [problem],
            written: [],
            extractorWarned: false,
            seconds: 0,
        },
    ]);
    process.exit(2);
}

for (const { owner, check, problems, written } of results) {
    for (const bundle of written) console.log(`${owner}: wrote ${bundle}`);
    if (problems.length === 0) {
        console.log(`✓ ${check}: ${owner}`);
        continue;
    }
    console.error(`✗ ${check}: ${owner}`);
    for (const problem of problems) console.error(`    ${problem}`);
}

await reportJUnit(results);

/** The one next step for the failing results, the most specific first. */
function fixHint(failing: readonly OwnerCheckResult[]): string {
    if (failing.every(({ owner }) => owner === GENERATED_TYPES))
        return "Fix: regenerate the key types (npm run i18n:types) and commit the file.";
    if (failing.some(({ extractorWarned }) => extractorWarned))
        return "Fix: resolve the extractor's warnings first; --write writes no key while any remains.";
    if (checks.includes("keys") && !values.write)
        return "Fix: run the check with --write to add missing keys to their bundles, then translate them.";
    return "Fix: add or translate the strings listed above.";
}

const failing = results.filter(({ problems }) => problems.length > 0);
if (failing.length > 0) {
    console.error(`\n${fixHint(failing)}`);
    process.exitCode = 1;
}
