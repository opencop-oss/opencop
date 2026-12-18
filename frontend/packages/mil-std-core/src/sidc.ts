// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { isExtendedSidcString } from "./sidc-format.ts";

/** The fields of a MIL-STD-2525D-family code, each as its digits. */
export interface SIDCFields {
    version: string;
    context: string;
    identity: string;
    symbolSet: string;
    status: string;
    hqtf: string;
    amplifier: string;
    descriptor: string;
    entity: string;
    entityType: string;
    entitySubType: string;
    modifier1: string;
    modifier2: string;
}

/** A new code (`new SIDC()`) is a 2525D change 1 (`11`) friendly land unit, all else zero. */
const SIDC_DEFAULTS: SIDCFields = {
    version: "11",
    context: "0",
    identity: "3",
    symbolSet: "10",
    status: "0",
    hqtf: "0",
    amplifier: "0",
    descriptor: "0",
    entity: "00",
    entityType: "00",
    entitySubType: "00",
    modifier1: "00",
    modifier2: "00",
};

/** An immutable 20-digit SIDC: parse it, change one field, serialise it. */
export class SIDC {
    private readonly _version: string;
    private readonly _context: string;
    private readonly _identity: string;
    private readonly _symbolSet: string;
    private readonly _status: string;
    private readonly _hqtf: string;
    private readonly _amplifier: string;
    private readonly _descriptor: string;
    private readonly _entity: string;
    private readonly _entityType: string;
    private readonly _entitySubType: string;
    private readonly _modifier1: string;
    private readonly _modifier2: string;

    constructor(fields?: Partial<SIDCFields>) {
        const f = { ...SIDC_DEFAULTS, ...fields };
        this._version = f.version;
        this._context = f.context;
        this._identity = f.identity;
        this._symbolSet = f.symbolSet;
        this._status = f.status;
        this._hqtf = f.hqtf;
        this._amplifier = f.amplifier;
        this._descriptor = f.descriptor;
        this._entity = f.entity;
        this._entityType = f.entityType;
        this._entitySubType = f.entitySubType;
        this._modifier1 = f.modifier1;
        this._modifier2 = f.modifier2;
    }

    // Getters

    get version(): string {
        return this._version;
    }
    get context(): string {
        return this._context;
    }
    get identity(): string {
        return this._identity;
    }
    get symbolSet(): string {
        return this._symbolSet;
    }
    get status(): string {
        return this._status;
    }
    get hqtf(): string {
        return this._hqtf;
    }
    get amplifier(): string {
        return this._amplifier;
    }
    get descriptor(): string {
        return this._descriptor;
    }
    get entity(): string {
        return this._entity;
    }
    get entityType(): string {
        return this._entityType;
    }
    get entitySubType(): string {
        return this._entitySubType;
    }
    get modifier1(): string {
        return this._modifier1;
    }
    get modifier2(): string {
        return this._modifier2;
    }

    // With-methods (return new immutable instance)

    private clone(overrides: Partial<SIDCFields>): SIDC {
        return new SIDC({
            version: this._version,
            context: this._context,
            identity: this._identity,
            symbolSet: this._symbolSet,
            status: this._status,
            hqtf: this._hqtf,
            amplifier: this._amplifier,
            descriptor: this._descriptor,
            entity: this._entity,
            entityType: this._entityType,
            entitySubType: this._entitySubType,
            modifier1: this._modifier1,
            modifier2: this._modifier2,
            ...overrides,
        });
    }

    get basicId(): string {
        return this._symbolSet + this._entity + this._entityType + this._entitySubType;
    }

    withVersion(value: string): SIDC {
        return this.clone({ version: value });
    }
    withContext(value: string): SIDC {
        return this.clone({ context: value });
    }
    withIdentity(value: string): SIDC {
        return this.clone({ identity: value });
    }
    withSymbolSet(value: string): SIDC {
        return this.clone({
            symbolSet: value,
            entity: "00",
            entityType: "00",
            entitySubType: "00",
            modifier1: "00",
            modifier2: "00",
        });
    }
    withStatus(value: string): SIDC {
        return this.clone({ status: value });
    }
    withHqtf(value: string): SIDC {
        return this.clone({ hqtf: value });
    }
    withAmplifier(value: string): SIDC {
        return this.clone({ amplifier: value, descriptor: "0" });
    }
    withDescriptor(value: string): SIDC {
        return this.clone({ descriptor: value });
    }
    withEntity(value: string): SIDC {
        return this.clone({ entity: value, entityType: "00", entitySubType: "00" });
    }
    withEntityType(value: string): SIDC {
        return this.clone({ entityType: value, entitySubType: "00" });
    }
    withEntitySubType(value: string): SIDC {
        return this.clone({ entitySubType: value });
    }
    withModifier1(value: string): SIDC {
        return this.clone({ modifier1: value });
    }
    withModifier2(value: string): SIDC {
        return this.clone({ modifier2: value });
    }

    // Serialization

    toArray(): string[] {
        return [
            this._version,
            this._context,
            this._identity,
            this._symbolSet,
            this._status,
            this._hqtf,
            this._amplifier,
            this._descriptor,
            this._entity,
            this._entityType,
            this._entitySubType,
            this._modifier1,
            this._modifier2,
        ];
    }

    toString(): string {
        return this.toArray().join("");
    }

    // Factory methods

    static fromString(sidc: string): SIDC {
        return new SIDC({
            version: sidc.slice(0, 2),
            context: sidc.slice(2, 3),
            identity: sidc.slice(3, 4),
            symbolSet: sidc.slice(4, 6),
            status: sidc.slice(6, 7),
            hqtf: sidc.slice(7, 8),
            amplifier: sidc.slice(8, 9),
            descriptor: sidc.slice(9, 10),
            entity: sidc.slice(10, 12),
            entityType: sidc.slice(12, 14),
            entitySubType: sidc.slice(14, 16),
            modifier1: sidc.slice(16, 18),
            modifier2: sidc.slice(18, 20),
        });
    }

    static tryFromString(sidc: string): SIDC | null {
        try {
            return SIDC.fromString(sidc);
        } catch {
            return null;
        }
    }
}

/**
 * The code an editor writes back when the operator changes `stored` to `next`.
 *
 * {@link SIDC} models positions 1-20. A stored 30-position code also has positions 21-30; each is
 * kept only while what it qualifies is unchanged, so an edit never drops one that still applies
 * and never keeps one that no longer does:
 *
 * - 21 and 22, the sector 1 and 2 common-modifier identifiers (2525E), while the version, the
 *   symbol set and that sector's modifier (17-18 or 19-20) are unchanged; otherwise `0`.
 * - 23, the frame shape (2525E), while the version and the symbol set are unchanged; otherwise
 *   `0`, which mil-sym-ts reads as the symbol's own frame. A change of entity within the set
 *   keeps it.
 * - 24-27 (reserved) and 28-30 (the country), always.
 *
 * `stored` is the code the edit started from, not the previous pick, so the result does not
 * depend on the picks in between. Any other stored code (20 digits, a letter code, none) gives
 * `next` as 20 digits.
 */
export function mergeStoredExtension(next: SIDC, stored: string | undefined): string {
    const code = next.toString();
    if (!stored || !isExtendedSidcString(stored)) return code;
    const sameSet =
        code.slice(0, 2) === stored.slice(0, 2) && code.slice(4, 6) === stored.slice(4, 6);
    const keep = (index: number, unchanged: boolean) => (unchanged ? stored[index] : "0");
    return (
        code +
        keep(20, sameSet && code.slice(16, 18) === stored.slice(16, 18)) +
        keep(21, sameSet && code.slice(18, 20) === stored.slice(18, 20)) +
        keep(22, sameSet) +
        stored.slice(23, 30)
    );
}
