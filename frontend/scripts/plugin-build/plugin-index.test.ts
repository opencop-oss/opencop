// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

// The plugin-index rules against the shared cases, and the folder reading against the shared
// fixture tree. The container's start-up step (`docker/plugin-index-test.sh`) is held to the same
// two files, so the dev server, the build and the image refuse alike.
import assert from "node:assert/strict";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import {
    buildIndexDocument,
    readCandidates,
    readOrder,
    resolveIndex,
    type Candidate,
    type IndexDocument,
    type IndexEntry,
} from "./plugin-index.ts";

interface Vector {
    readonly name: string;
    readonly input: {
        readonly hostVersion: string;
        readonly bundled: IndexEntry[];
        readonly candidates: Candidate[];
        readonly order: string[] | null;
        readonly externalUrl: string;
    };
    readonly expected: ReturnType<typeof resolveIndex>;
}

/** A plugin folder tree, written to disk by each implementation's test and read back. */
interface Tree {
    /** The host build's own index, which names the host version and lists no plugin. */
    readonly builtIndex: IndexDocument;
    readonly external: {
        /** Path → content: a string is written as is, anything else as JSON. */
        readonly files: Readonly<Record<string, unknown>>;
        /** Link name → target, relative to the external folder. */
        readonly symlinks: Readonly<Record<string, string>>;
        /** Files only their owner can read. */
        readonly unreadable: readonly string[];
    };
    readonly expected: IndexDocument;
}

const read = <T>(name: string) => JSON.parse(readFileSync(new URL(name, import.meta.url), "utf8")) as T;
const vectors = read<Vector[]>("./plugin-index.vectors.json");
const tree = read<Tree>("./plugin-index.tree.json");
const isRoot = process.getuid?.() === 0;

const work = mkdtempSync(path.join(tmpdir(), "plugin-index-"));
after(() => {
    chmodSync(work, 0o700);
    rmSync(work, { recursive: true, force: true });
});

for (const { name, input, expected } of vectors)
    test(name, () => assert.deepEqual(resolveIndex(input), expected));

test("the fixture tree gives the expected index document", () => {
    const external = path.join(work, "tree", "external");
    for (const [file, content] of Object.entries(tree.external.files)) {
        const target = path.join(external, file);
        mkdirSync(path.dirname(target), { recursive: true });
        writeFileSync(target, typeof content === "string" ? content : JSON.stringify(content));
    }
    for (const [link, target] of Object.entries(tree.external.symlinks))
        symlinkSync(target, path.join(external, link));
    for (const file of tree.external.unreadable) chmodSync(path.join(external, file), 0o600);
    assert.deepEqual(
        buildIndexDocument({
            hostVersion: tree.builtIndex.hostVersion,
            bundled: [],
            external,
            orderFolders: [external],
        }),
        tree.expected,
    );
});

test("an absent external folder is a healthy start", () => {
    assert.deepEqual(readCandidates(path.join(work, "absent")), { candidates: [], warnings: [] });
    assert.deepEqual(readCandidates(undefined), { candidates: [], warnings: [] });
});

test("an external folder that cannot be listed warns", { skip: isRoot && "root reads any folder" }, () => {
    const locked = path.join(work, "locked");
    mkdirSync(locked);
    chmodSync(locked, 0o000);
    try {
        assert.deepEqual(readCandidates(locked), {
            candidates: [],
            warnings: [`${locked} cannot be read by the web server; no external plugin loads from it`],
        });
    } finally {
        chmodSync(locked, 0o700);
    }
});

test("an order file that cannot be read says so", { skip: isRoot && "root reads any file" }, () => {
    const folder = path.join(work, "order");
    mkdirSync(folder);
    const file = path.join(folder, "plugin-order.json");
    writeFileSync(file, JSON.stringify({ version: 1, pluginOrder: [] }));
    chmodSync(file, 0o000);
    assert.deepEqual(readOrder([folder]), {
        order: null,
        warnings: [`${file} cannot be read by the web server; plugins load in id order`],
    });
});
