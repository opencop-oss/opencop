// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import * as $protobuf from "protobufjs";
import Long = require("long");

/** Namespace objectgroup. */
export namespace objectgroup {

    /** Namespace v1. */
    namespace v1 {

        /** ObjectGroupState enum. */
        enum ObjectGroupState {

            /** OBJECT_GROUP_STATE_UNSPECIFIED value */
            OBJECT_GROUP_STATE_UNSPECIFIED = 0,

            /** OBJECT_GROUP_STATE_ACTIVE value */
            OBJECT_GROUP_STATE_ACTIVE = 1,

            /** OBJECT_GROUP_STATE_RETIRED value */
            OBJECT_GROUP_STATE_RETIRED = 2
        }

        /**
         * Properties of an ObjectGroupInfo.
         * @deprecated Use objectgroup.v1.ObjectGroupInfo.$Properties instead.
         */
        interface IObjectGroupInfo extends objectgroup.v1.ObjectGroupInfo.$Properties {
        }

        /** Represents an ObjectGroupInfo. */
        class ObjectGroupInfo {

            /**
             * Constructs a new ObjectGroupInfo.
             * @param [properties] Properties to set
             */
            constructor(properties?: objectgroup.v1.ObjectGroupInfo.$Properties);

            /** Unknown fields preserved while decoding when enabled */
            $unknowns?: Uint8Array[];

            /** ObjectGroupInfo id. */
            id: string;

            /** ObjectGroupInfo key. */
            key: string;

            /** ObjectGroupInfo name. */
            name: string;

            /** ObjectGroupInfo locked. */
            locked: boolean;

            /** ObjectGroupInfo state. */
            state: objectgroup.v1.ObjectGroupState;

            /**
             * Creates a new ObjectGroupInfo instance using the specified properties.
             * @param [properties] Properties to set
             * @returns ObjectGroupInfo instance
             */
            static create(properties: objectgroup.v1.ObjectGroupInfo.$Shape): objectgroup.v1.ObjectGroupInfo & objectgroup.v1.ObjectGroupInfo.$Shape;
            static create(properties?: objectgroup.v1.ObjectGroupInfo.$Properties): objectgroup.v1.ObjectGroupInfo;

            /**
             * Encodes the specified ObjectGroupInfo message. Does not implicitly {@link objectgroup.v1.ObjectGroupInfo.verify|verify} messages.
             * @param message ObjectGroupInfo message or plain object to encode
             * @param [writer] Writer to encode to
             * @returns Writer
             */
            static encode(message: objectgroup.v1.ObjectGroupInfo.$Properties, writer?: $protobuf.Writer): $protobuf.Writer;

            /**
             * Encodes the specified ObjectGroupInfo message, length delimited. Does not implicitly {@link objectgroup.v1.ObjectGroupInfo.verify|verify} messages.
             * @param message ObjectGroupInfo message or plain object to encode
             * @param [writer] Writer to encode to
             * @returns Writer
             */
            static encodeDelimited(message: objectgroup.v1.ObjectGroupInfo.$Properties, writer?: $protobuf.Writer): $protobuf.Writer;

            /**
             * Decodes an ObjectGroupInfo message from the specified reader or buffer.
             * @param reader Reader or buffer to decode from
             * @param [length] Message length if known beforehand
             * @returns {objectgroup.v1.ObjectGroupInfo & objectgroup.v1.ObjectGroupInfo.$Shape} ObjectGroupInfo
             * @throws {Error} If the payload is not a reader or valid buffer
             * @throws {$protobuf.util.ProtocolError} If required fields are missing
             */
            static decode(reader: ($protobuf.Reader|Uint8Array), length?: number): objectgroup.v1.ObjectGroupInfo & objectgroup.v1.ObjectGroupInfo.$Shape;

            /**
             * Decodes an ObjectGroupInfo message from the specified reader or buffer, length delimited.
             * @param reader Reader or buffer to decode from
             * @returns {objectgroup.v1.ObjectGroupInfo & objectgroup.v1.ObjectGroupInfo.$Shape} ObjectGroupInfo
             * @throws {Error} If the payload is not a reader or valid buffer
             * @throws {$protobuf.util.ProtocolError} If required fields are missing
             */
            static decodeDelimited(reader: ($protobuf.Reader|Uint8Array)): objectgroup.v1.ObjectGroupInfo & objectgroup.v1.ObjectGroupInfo.$Shape;

            /**
             * Verifies an ObjectGroupInfo message.
             * @param message Plain object to verify
             * @returns `null` if valid, otherwise the reason why it is not
             */
            static verify(message: { [k: string]: any }): (string|null);

            /**
             * Creates an ObjectGroupInfo message from a plain object. Also converts values to their respective internal types.
             * @param object Plain object
             * @returns ObjectGroupInfo
             */
            static fromObject(object: { [k: string]: any }): objectgroup.v1.ObjectGroupInfo;

            /**
             * Creates a plain object from an ObjectGroupInfo message. Also converts values to other types if specified.
             * @param message ObjectGroupInfo
             * @param [options] Conversion options
             * @returns Plain object
             */
            static toObject(message: objectgroup.v1.ObjectGroupInfo, options?: $protobuf.IConversionOptions): { [k: string]: any };

            /**
             * Converts this ObjectGroupInfo to JSON.
             * @returns JSON object
             */
            toJSON(): { [k: string]: any };

            /**
             * Gets the type url for ObjectGroupInfo
             * @param [prefix] Custom type url prefix, defaults to `"type.googleapis.com"`
             * @returns The type url
             */
            static getTypeUrl(prefix?: string): string;
        }

        namespace ObjectGroupInfo {

            /** Properties of an ObjectGroupInfo. */
            interface $Properties {

                /** ObjectGroupInfo id */
                id?: (string|null);

                /** ObjectGroupInfo key */
                key?: (string|null);

                /** ObjectGroupInfo name */
                name?: (string|null);

                /** ObjectGroupInfo locked */
                locked?: (boolean|null);

                /** ObjectGroupInfo state */
                state?: (objectgroup.v1.ObjectGroupState|null);

                /** Unknown fields preserved while decoding when enabled */
                $unknowns?: Uint8Array[];
            }

            /** Shape of an ObjectGroupInfo. */
            type $Shape = objectgroup.v1.ObjectGroupInfo.$Properties;
        }

        /**
         * Properties of an ObjectGroupMember.
         * @deprecated Use objectgroup.v1.ObjectGroupMember.$Properties instead.
         */
        interface IObjectGroupMember extends objectgroup.v1.ObjectGroupMember.$Properties {
        }

        /** Represents an ObjectGroupMember. */
        class ObjectGroupMember {

            /**
             * Constructs a new ObjectGroupMember.
             * @param [properties] Properties to set
             */
            constructor(properties?: objectgroup.v1.ObjectGroupMember.$Properties);

            /** Unknown fields preserved while decoding when enabled */
            $unknowns?: Uint8Array[];

            /** ObjectGroupMember objectId. */
            objectId: string;

            /**
             * Creates a new ObjectGroupMember instance using the specified properties.
             * @param [properties] Properties to set
             * @returns ObjectGroupMember instance
             */
            static create(properties: objectgroup.v1.ObjectGroupMember.$Shape): objectgroup.v1.ObjectGroupMember & objectgroup.v1.ObjectGroupMember.$Shape;
            static create(properties?: objectgroup.v1.ObjectGroupMember.$Properties): objectgroup.v1.ObjectGroupMember;

            /**
             * Encodes the specified ObjectGroupMember message. Does not implicitly {@link objectgroup.v1.ObjectGroupMember.verify|verify} messages.
             * @param message ObjectGroupMember message or plain object to encode
             * @param [writer] Writer to encode to
             * @returns Writer
             */
            static encode(message: objectgroup.v1.ObjectGroupMember.$Properties, writer?: $protobuf.Writer): $protobuf.Writer;

            /**
             * Encodes the specified ObjectGroupMember message, length delimited. Does not implicitly {@link objectgroup.v1.ObjectGroupMember.verify|verify} messages.
             * @param message ObjectGroupMember message or plain object to encode
             * @param [writer] Writer to encode to
             * @returns Writer
             */
            static encodeDelimited(message: objectgroup.v1.ObjectGroupMember.$Properties, writer?: $protobuf.Writer): $protobuf.Writer;

            /**
             * Decodes an ObjectGroupMember message from the specified reader or buffer.
             * @param reader Reader or buffer to decode from
             * @param [length] Message length if known beforehand
             * @returns {objectgroup.v1.ObjectGroupMember & objectgroup.v1.ObjectGroupMember.$Shape} ObjectGroupMember
             * @throws {Error} If the payload is not a reader or valid buffer
             * @throws {$protobuf.util.ProtocolError} If required fields are missing
             */
            static decode(reader: ($protobuf.Reader|Uint8Array), length?: number): objectgroup.v1.ObjectGroupMember & objectgroup.v1.ObjectGroupMember.$Shape;

            /**
             * Decodes an ObjectGroupMember message from the specified reader or buffer, length delimited.
             * @param reader Reader or buffer to decode from
             * @returns {objectgroup.v1.ObjectGroupMember & objectgroup.v1.ObjectGroupMember.$Shape} ObjectGroupMember
             * @throws {Error} If the payload is not a reader or valid buffer
             * @throws {$protobuf.util.ProtocolError} If required fields are missing
             */
            static decodeDelimited(reader: ($protobuf.Reader|Uint8Array)): objectgroup.v1.ObjectGroupMember & objectgroup.v1.ObjectGroupMember.$Shape;

            /**
             * Verifies an ObjectGroupMember message.
             * @param message Plain object to verify
             * @returns `null` if valid, otherwise the reason why it is not
             */
            static verify(message: { [k: string]: any }): (string|null);

            /**
             * Creates an ObjectGroupMember message from a plain object. Also converts values to their respective internal types.
             * @param object Plain object
             * @returns ObjectGroupMember
             */
            static fromObject(object: { [k: string]: any }): objectgroup.v1.ObjectGroupMember;

            /**
             * Creates a plain object from an ObjectGroupMember message. Also converts values to other types if specified.
             * @param message ObjectGroupMember
             * @param [options] Conversion options
             * @returns Plain object
             */
            static toObject(message: objectgroup.v1.ObjectGroupMember, options?: $protobuf.IConversionOptions): { [k: string]: any };

            /**
             * Converts this ObjectGroupMember to JSON.
             * @returns JSON object
             */
            toJSON(): { [k: string]: any };

            /**
             * Gets the type url for ObjectGroupMember
             * @param [prefix] Custom type url prefix, defaults to `"type.googleapis.com"`
             * @returns The type url
             */
            static getTypeUrl(prefix?: string): string;
        }

        namespace ObjectGroupMember {

            /** Properties of an ObjectGroupMember. */
            interface $Properties {

                /** ObjectGroupMember objectId */
                objectId?: (string|null);

                /** Unknown fields preserved while decoding when enabled */
                $unknowns?: Uint8Array[];
            }

            /** Shape of an ObjectGroupMember. */
            type $Shape = objectgroup.v1.ObjectGroupMember.$Properties;
        }

        /**
         * Properties of an ObjectGroupMembers.
         * @deprecated Use objectgroup.v1.ObjectGroupMembers.$Properties instead.
         */
        interface IObjectGroupMembers extends objectgroup.v1.ObjectGroupMembers.$Properties {
        }

        /** Represents an ObjectGroupMembers. */
        class ObjectGroupMembers {

            /**
             * Constructs a new ObjectGroupMembers.
             * @param [properties] Properties to set
             */
            constructor(properties?: objectgroup.v1.ObjectGroupMembers.$Properties);

            /** Unknown fields preserved while decoding when enabled */
            $unknowns?: Uint8Array[];

            /** ObjectGroupMembers key. */
            key: string;

            /** ObjectGroupMembers members. */
            members: objectgroup.v1.ObjectGroupMember.$Properties[];

            /**
             * Creates a new ObjectGroupMembers instance using the specified properties.
             * @param [properties] Properties to set
             * @returns ObjectGroupMembers instance
             */
            static create(properties: objectgroup.v1.ObjectGroupMembers.$Shape): objectgroup.v1.ObjectGroupMembers & objectgroup.v1.ObjectGroupMembers.$Shape;
            static create(properties?: objectgroup.v1.ObjectGroupMembers.$Properties): objectgroup.v1.ObjectGroupMembers;

            /**
             * Encodes the specified ObjectGroupMembers message. Does not implicitly {@link objectgroup.v1.ObjectGroupMembers.verify|verify} messages.
             * @param message ObjectGroupMembers message or plain object to encode
             * @param [writer] Writer to encode to
             * @returns Writer
             */
            static encode(message: objectgroup.v1.ObjectGroupMembers.$Properties, writer?: $protobuf.Writer): $protobuf.Writer;

            /**
             * Encodes the specified ObjectGroupMembers message, length delimited. Does not implicitly {@link objectgroup.v1.ObjectGroupMembers.verify|verify} messages.
             * @param message ObjectGroupMembers message or plain object to encode
             * @param [writer] Writer to encode to
             * @returns Writer
             */
            static encodeDelimited(message: objectgroup.v1.ObjectGroupMembers.$Properties, writer?: $protobuf.Writer): $protobuf.Writer;

            /**
             * Decodes an ObjectGroupMembers message from the specified reader or buffer.
             * @param reader Reader or buffer to decode from
             * @param [length] Message length if known beforehand
             * @returns {objectgroup.v1.ObjectGroupMembers & objectgroup.v1.ObjectGroupMembers.$Shape} ObjectGroupMembers
             * @throws {Error} If the payload is not a reader or valid buffer
             * @throws {$protobuf.util.ProtocolError} If required fields are missing
             */
            static decode(reader: ($protobuf.Reader|Uint8Array), length?: number): objectgroup.v1.ObjectGroupMembers & objectgroup.v1.ObjectGroupMembers.$Shape;

            /**
             * Decodes an ObjectGroupMembers message from the specified reader or buffer, length delimited.
             * @param reader Reader or buffer to decode from
             * @returns {objectgroup.v1.ObjectGroupMembers & objectgroup.v1.ObjectGroupMembers.$Shape} ObjectGroupMembers
             * @throws {Error} If the payload is not a reader or valid buffer
             * @throws {$protobuf.util.ProtocolError} If required fields are missing
             */
            static decodeDelimited(reader: ($protobuf.Reader|Uint8Array)): objectgroup.v1.ObjectGroupMembers & objectgroup.v1.ObjectGroupMembers.$Shape;

            /**
             * Verifies an ObjectGroupMembers message.
             * @param message Plain object to verify
             * @returns `null` if valid, otherwise the reason why it is not
             */
            static verify(message: { [k: string]: any }): (string|null);

            /**
             * Creates an ObjectGroupMembers message from a plain object. Also converts values to their respective internal types.
             * @param object Plain object
             * @returns ObjectGroupMembers
             */
            static fromObject(object: { [k: string]: any }): objectgroup.v1.ObjectGroupMembers;

            /**
             * Creates a plain object from an ObjectGroupMembers message. Also converts values to other types if specified.
             * @param message ObjectGroupMembers
             * @param [options] Conversion options
             * @returns Plain object
             */
            static toObject(message: objectgroup.v1.ObjectGroupMembers, options?: $protobuf.IConversionOptions): { [k: string]: any };

            /**
             * Converts this ObjectGroupMembers to JSON.
             * @returns JSON object
             */
            toJSON(): { [k: string]: any };

            /**
             * Gets the type url for ObjectGroupMembers
             * @param [prefix] Custom type url prefix, defaults to `"type.googleapis.com"`
             * @returns The type url
             */
            static getTypeUrl(prefix?: string): string;
        }

        namespace ObjectGroupMembers {

            /** Properties of an ObjectGroupMembers. */
            interface $Properties {

                /** ObjectGroupMembers key */
                key?: (string|null);

                /** ObjectGroupMembers members */
                members?: (objectgroup.v1.ObjectGroupMember.$Properties[]|null);

                /** Unknown fields preserved while decoding when enabled */
                $unknowns?: Uint8Array[];
            }

            /** Shape of an ObjectGroupMembers. */
            type $Shape = objectgroup.v1.ObjectGroupMembers.$Properties;
        }

        /**
         * Properties of an ObjectGroupsSnapshot.
         * @deprecated Use objectgroup.v1.ObjectGroupsSnapshot.$Properties instead.
         */
        interface IObjectGroupsSnapshot extends objectgroup.v1.ObjectGroupsSnapshot.$Properties {
        }

        /** Represents an ObjectGroupsSnapshot. */
        class ObjectGroupsSnapshot {

            /**
             * Constructs a new ObjectGroupsSnapshot.
             * @param [properties] Properties to set
             */
            constructor(properties?: objectgroup.v1.ObjectGroupsSnapshot.$Properties);

            /** Unknown fields preserved while decoding when enabled */
            $unknowns?: Uint8Array[];

            /** ObjectGroupsSnapshot revision. */
            revision: (number|Long);

            /** ObjectGroupsSnapshot part. */
            part: number;

            /** ObjectGroupsSnapshot last. */
            last: boolean;

            /** ObjectGroupsSnapshot groups. */
            groups: objectgroup.v1.ObjectGroupInfo.$Properties[];

            /** ObjectGroupsSnapshot memberships. */
            memberships: objectgroup.v1.ObjectGroupMembers.$Properties[];

            /**
             * Creates a new ObjectGroupsSnapshot instance using the specified properties.
             * @param [properties] Properties to set
             * @returns ObjectGroupsSnapshot instance
             */
            static create(properties: objectgroup.v1.ObjectGroupsSnapshot.$Shape): objectgroup.v1.ObjectGroupsSnapshot & objectgroup.v1.ObjectGroupsSnapshot.$Shape;
            static create(properties?: objectgroup.v1.ObjectGroupsSnapshot.$Properties): objectgroup.v1.ObjectGroupsSnapshot;

            /**
             * Encodes the specified ObjectGroupsSnapshot message. Does not implicitly {@link objectgroup.v1.ObjectGroupsSnapshot.verify|verify} messages.
             * @param message ObjectGroupsSnapshot message or plain object to encode
             * @param [writer] Writer to encode to
             * @returns Writer
             */
            static encode(message: objectgroup.v1.ObjectGroupsSnapshot.$Properties, writer?: $protobuf.Writer): $protobuf.Writer;

            /**
             * Encodes the specified ObjectGroupsSnapshot message, length delimited. Does not implicitly {@link objectgroup.v1.ObjectGroupsSnapshot.verify|verify} messages.
             * @param message ObjectGroupsSnapshot message or plain object to encode
             * @param [writer] Writer to encode to
             * @returns Writer
             */
            static encodeDelimited(message: objectgroup.v1.ObjectGroupsSnapshot.$Properties, writer?: $protobuf.Writer): $protobuf.Writer;

            /**
             * Decodes an ObjectGroupsSnapshot message from the specified reader or buffer.
             * @param reader Reader or buffer to decode from
             * @param [length] Message length if known beforehand
             * @returns {objectgroup.v1.ObjectGroupsSnapshot & objectgroup.v1.ObjectGroupsSnapshot.$Shape} ObjectGroupsSnapshot
             * @throws {Error} If the payload is not a reader or valid buffer
             * @throws {$protobuf.util.ProtocolError} If required fields are missing
             */
            static decode(reader: ($protobuf.Reader|Uint8Array), length?: number): objectgroup.v1.ObjectGroupsSnapshot & objectgroup.v1.ObjectGroupsSnapshot.$Shape;

            /**
             * Decodes an ObjectGroupsSnapshot message from the specified reader or buffer, length delimited.
             * @param reader Reader or buffer to decode from
             * @returns {objectgroup.v1.ObjectGroupsSnapshot & objectgroup.v1.ObjectGroupsSnapshot.$Shape} ObjectGroupsSnapshot
             * @throws {Error} If the payload is not a reader or valid buffer
             * @throws {$protobuf.util.ProtocolError} If required fields are missing
             */
            static decodeDelimited(reader: ($protobuf.Reader|Uint8Array)): objectgroup.v1.ObjectGroupsSnapshot & objectgroup.v1.ObjectGroupsSnapshot.$Shape;

            /**
             * Verifies an ObjectGroupsSnapshot message.
             * @param message Plain object to verify
             * @returns `null` if valid, otherwise the reason why it is not
             */
            static verify(message: { [k: string]: any }): (string|null);

            /**
             * Creates an ObjectGroupsSnapshot message from a plain object. Also converts values to their respective internal types.
             * @param object Plain object
             * @returns ObjectGroupsSnapshot
             */
            static fromObject(object: { [k: string]: any }): objectgroup.v1.ObjectGroupsSnapshot;

            /**
             * Creates a plain object from an ObjectGroupsSnapshot message. Also converts values to other types if specified.
             * @param message ObjectGroupsSnapshot
             * @param [options] Conversion options
             * @returns Plain object
             */
            static toObject(message: objectgroup.v1.ObjectGroupsSnapshot, options?: $protobuf.IConversionOptions): { [k: string]: any };

            /**
             * Converts this ObjectGroupsSnapshot to JSON.
             * @returns JSON object
             */
            toJSON(): { [k: string]: any };

            /**
             * Gets the type url for ObjectGroupsSnapshot
             * @param [prefix] Custom type url prefix, defaults to `"type.googleapis.com"`
             * @returns The type url
             */
            static getTypeUrl(prefix?: string): string;
        }

        namespace ObjectGroupsSnapshot {

            /** Properties of an ObjectGroupsSnapshot. */
            interface $Properties {

                /** ObjectGroupsSnapshot revision */
                revision?: (number|Long|null);

                /** ObjectGroupsSnapshot part */
                part?: (number|null);

                /** ObjectGroupsSnapshot last */
                last?: (boolean|null);

                /** ObjectGroupsSnapshot groups */
                groups?: (objectgroup.v1.ObjectGroupInfo.$Properties[]|null);

                /** ObjectGroupsSnapshot memberships */
                memberships?: (objectgroup.v1.ObjectGroupMembers.$Properties[]|null);

                /** Unknown fields preserved while decoding when enabled */
                $unknowns?: Uint8Array[];
            }

            /** Shape of an ObjectGroupsSnapshot. */
            type $Shape = objectgroup.v1.ObjectGroupsSnapshot.$Properties;
        }

        /**
         * Properties of an ObjectGroupMembership.
         * @deprecated Use objectgroup.v1.ObjectGroupMembership.$Properties instead.
         */
        interface IObjectGroupMembership extends objectgroup.v1.ObjectGroupMembership.$Properties {
        }

        /** Represents an ObjectGroupMembership. */
        class ObjectGroupMembership {

            /**
             * Constructs a new ObjectGroupMembership.
             * @param [properties] Properties to set
             */
            constructor(properties?: objectgroup.v1.ObjectGroupMembership.$Properties);

            /** Unknown fields preserved while decoding when enabled */
            $unknowns?: Uint8Array[];

            /** ObjectGroupMembership objectId. */
            objectId: string;

            /** ObjectGroupMembership key. */
            key: string;

            /**
             * Creates a new ObjectGroupMembership instance using the specified properties.
             * @param [properties] Properties to set
             * @returns ObjectGroupMembership instance
             */
            static create(properties: objectgroup.v1.ObjectGroupMembership.$Shape): objectgroup.v1.ObjectGroupMembership & objectgroup.v1.ObjectGroupMembership.$Shape;
            static create(properties?: objectgroup.v1.ObjectGroupMembership.$Properties): objectgroup.v1.ObjectGroupMembership;

            /**
             * Encodes the specified ObjectGroupMembership message. Does not implicitly {@link objectgroup.v1.ObjectGroupMembership.verify|verify} messages.
             * @param message ObjectGroupMembership message or plain object to encode
             * @param [writer] Writer to encode to
             * @returns Writer
             */
            static encode(message: objectgroup.v1.ObjectGroupMembership.$Properties, writer?: $protobuf.Writer): $protobuf.Writer;

            /**
             * Encodes the specified ObjectGroupMembership message, length delimited. Does not implicitly {@link objectgroup.v1.ObjectGroupMembership.verify|verify} messages.
             * @param message ObjectGroupMembership message or plain object to encode
             * @param [writer] Writer to encode to
             * @returns Writer
             */
            static encodeDelimited(message: objectgroup.v1.ObjectGroupMembership.$Properties, writer?: $protobuf.Writer): $protobuf.Writer;

            /**
             * Decodes an ObjectGroupMembership message from the specified reader or buffer.
             * @param reader Reader or buffer to decode from
             * @param [length] Message length if known beforehand
             * @returns {objectgroup.v1.ObjectGroupMembership & objectgroup.v1.ObjectGroupMembership.$Shape} ObjectGroupMembership
             * @throws {Error} If the payload is not a reader or valid buffer
             * @throws {$protobuf.util.ProtocolError} If required fields are missing
             */
            static decode(reader: ($protobuf.Reader|Uint8Array), length?: number): objectgroup.v1.ObjectGroupMembership & objectgroup.v1.ObjectGroupMembership.$Shape;

            /**
             * Decodes an ObjectGroupMembership message from the specified reader or buffer, length delimited.
             * @param reader Reader or buffer to decode from
             * @returns {objectgroup.v1.ObjectGroupMembership & objectgroup.v1.ObjectGroupMembership.$Shape} ObjectGroupMembership
             * @throws {Error} If the payload is not a reader or valid buffer
             * @throws {$protobuf.util.ProtocolError} If required fields are missing
             */
            static decodeDelimited(reader: ($protobuf.Reader|Uint8Array)): objectgroup.v1.ObjectGroupMembership & objectgroup.v1.ObjectGroupMembership.$Shape;

            /**
             * Verifies an ObjectGroupMembership message.
             * @param message Plain object to verify
             * @returns `null` if valid, otherwise the reason why it is not
             */
            static verify(message: { [k: string]: any }): (string|null);

            /**
             * Creates an ObjectGroupMembership message from a plain object. Also converts values to their respective internal types.
             * @param object Plain object
             * @returns ObjectGroupMembership
             */
            static fromObject(object: { [k: string]: any }): objectgroup.v1.ObjectGroupMembership;

            /**
             * Creates a plain object from an ObjectGroupMembership message. Also converts values to other types if specified.
             * @param message ObjectGroupMembership
             * @param [options] Conversion options
             * @returns Plain object
             */
            static toObject(message: objectgroup.v1.ObjectGroupMembership, options?: $protobuf.IConversionOptions): { [k: string]: any };

            /**
             * Converts this ObjectGroupMembership to JSON.
             * @returns JSON object
             */
            toJSON(): { [k: string]: any };

            /**
             * Gets the type url for ObjectGroupMembership
             * @param [prefix] Custom type url prefix, defaults to `"type.googleapis.com"`
             * @returns The type url
             */
            static getTypeUrl(prefix?: string): string;
        }

        namespace ObjectGroupMembership {

            /** Properties of an ObjectGroupMembership. */
            interface $Properties {

                /** ObjectGroupMembership objectId */
                objectId?: (string|null);

                /** ObjectGroupMembership key */
                key?: (string|null);

                /** Unknown fields preserved while decoding when enabled */
                $unknowns?: Uint8Array[];
            }

            /** Shape of an ObjectGroupMembership. */
            type $Shape = objectgroup.v1.ObjectGroupMembership.$Properties;
        }

        /**
         * Properties of an ObjectGroupOperation.
         * @deprecated Use objectgroup.v1.ObjectGroupOperation.$Properties instead.
         */
        interface IObjectGroupOperation extends objectgroup.v1.ObjectGroupOperation.$Properties {
        }

        /** Represents an ObjectGroupOperation. */
        class ObjectGroupOperation {

            /**
             * Constructs a new ObjectGroupOperation.
             * @param [properties] Properties to set
             */
            constructor(properties?: objectgroup.v1.ObjectGroupOperation.$Properties);

            /** Unknown fields preserved while decoding when enabled */
            $unknowns?: Uint8Array[];

            /** ObjectGroupOperation group. */
            group?: (objectgroup.v1.ObjectGroupInfo.$Properties|null);

            /** ObjectGroupOperation emptied. */
            emptied?: (string|null);

            /** ObjectGroupOperation joined. */
            joined?: (objectgroup.v1.ObjectGroupMembership.$Properties|null);

            /** ObjectGroupOperation left. */
            left?: (objectgroup.v1.ObjectGroupMembership.$Properties|null);

            /** ObjectGroupOperation groupRemoved. */
            groupRemoved?: (string|null);

            /** ObjectGroupOperation members. */
            members?: (objectgroup.v1.ObjectGroupMembers.$Properties|null);

            /** ObjectGroupOperation operation. */
            operation?: ("group"|"emptied"|"joined"|"left"|"groupRemoved"|"members");

            /**
             * Creates a new ObjectGroupOperation instance using the specified properties.
             * @param [properties] Properties to set
             * @returns ObjectGroupOperation instance
             */
            static create(properties: objectgroup.v1.ObjectGroupOperation.$Shape): objectgroup.v1.ObjectGroupOperation & objectgroup.v1.ObjectGroupOperation.$Shape;
            static create(properties?: objectgroup.v1.ObjectGroupOperation.$Properties): objectgroup.v1.ObjectGroupOperation;

            /**
             * Encodes the specified ObjectGroupOperation message. Does not implicitly {@link objectgroup.v1.ObjectGroupOperation.verify|verify} messages.
             * @param message ObjectGroupOperation message or plain object to encode
             * @param [writer] Writer to encode to
             * @returns Writer
             */
            static encode(message: objectgroup.v1.ObjectGroupOperation.$Properties, writer?: $protobuf.Writer): $protobuf.Writer;

            /**
             * Encodes the specified ObjectGroupOperation message, length delimited. Does not implicitly {@link objectgroup.v1.ObjectGroupOperation.verify|verify} messages.
             * @param message ObjectGroupOperation message or plain object to encode
             * @param [writer] Writer to encode to
             * @returns Writer
             */
            static encodeDelimited(message: objectgroup.v1.ObjectGroupOperation.$Properties, writer?: $protobuf.Writer): $protobuf.Writer;

            /**
             * Decodes an ObjectGroupOperation message from the specified reader or buffer.
             * @param reader Reader or buffer to decode from
             * @param [length] Message length if known beforehand
             * @returns {objectgroup.v1.ObjectGroupOperation & objectgroup.v1.ObjectGroupOperation.$Shape} ObjectGroupOperation
             * @throws {Error} If the payload is not a reader or valid buffer
             * @throws {$protobuf.util.ProtocolError} If required fields are missing
             */
            static decode(reader: ($protobuf.Reader|Uint8Array), length?: number): objectgroup.v1.ObjectGroupOperation & objectgroup.v1.ObjectGroupOperation.$Shape;

            /**
             * Decodes an ObjectGroupOperation message from the specified reader or buffer, length delimited.
             * @param reader Reader or buffer to decode from
             * @returns {objectgroup.v1.ObjectGroupOperation & objectgroup.v1.ObjectGroupOperation.$Shape} ObjectGroupOperation
             * @throws {Error} If the payload is not a reader or valid buffer
             * @throws {$protobuf.util.ProtocolError} If required fields are missing
             */
            static decodeDelimited(reader: ($protobuf.Reader|Uint8Array)): objectgroup.v1.ObjectGroupOperation & objectgroup.v1.ObjectGroupOperation.$Shape;

            /**
             * Verifies an ObjectGroupOperation message.
             * @param message Plain object to verify
             * @returns `null` if valid, otherwise the reason why it is not
             */
            static verify(message: { [k: string]: any }): (string|null);

            /**
             * Creates an ObjectGroupOperation message from a plain object. Also converts values to their respective internal types.
             * @param object Plain object
             * @returns ObjectGroupOperation
             */
            static fromObject(object: { [k: string]: any }): objectgroup.v1.ObjectGroupOperation;

            /**
             * Creates a plain object from an ObjectGroupOperation message. Also converts values to other types if specified.
             * @param message ObjectGroupOperation
             * @param [options] Conversion options
             * @returns Plain object
             */
            static toObject(message: objectgroup.v1.ObjectGroupOperation, options?: $protobuf.IConversionOptions): { [k: string]: any };

            /**
             * Converts this ObjectGroupOperation to JSON.
             * @returns JSON object
             */
            toJSON(): { [k: string]: any };

            /**
             * Gets the type url for ObjectGroupOperation
             * @param [prefix] Custom type url prefix, defaults to `"type.googleapis.com"`
             * @returns The type url
             */
            static getTypeUrl(prefix?: string): string;
        }

        namespace ObjectGroupOperation {

            /** Properties of an ObjectGroupOperation. */
            interface $Properties {

                /** ObjectGroupOperation group */
                group?: (objectgroup.v1.ObjectGroupInfo.$Properties|null);

                /** ObjectGroupOperation emptied */
                emptied?: (string|null);

                /** ObjectGroupOperation joined */
                joined?: (objectgroup.v1.ObjectGroupMembership.$Properties|null);

                /** ObjectGroupOperation left */
                left?: (objectgroup.v1.ObjectGroupMembership.$Properties|null);

                /** ObjectGroupOperation groupRemoved */
                groupRemoved?: (string|null);

                /** ObjectGroupOperation members */
                members?: (objectgroup.v1.ObjectGroupMembers.$Properties|null);

                /** ObjectGroupOperation operation */
                operation?: ("group"|"emptied"|"joined"|"left"|"groupRemoved"|"members");

                /** Unknown fields preserved while decoding when enabled */
                $unknowns?: Uint8Array[];
            }

            /** Narrowed shape of an ObjectGroupOperation. */
            type $Shape = {
              group?: objectgroup.v1.ObjectGroupInfo.$Shape|null;
              emptied?: string|null;
              joined?: objectgroup.v1.ObjectGroupMembership.$Shape|null;
              left?: objectgroup.v1.ObjectGroupMembership.$Shape|null;
              groupRemoved?: string|null;
              members?: objectgroup.v1.ObjectGroupMembers.$Shape|null;
              $unknowns?: Uint8Array[];
            } & (
              ({ operation?: undefined; group?: null; emptied?: null; joined?: null; left?: null; groupRemoved?: null; members?: null }|{ operation?: "group"; group: objectgroup.v1.ObjectGroupInfo.$Shape; emptied?: null; joined?: null; left?: null; groupRemoved?: null; members?: null }|{ operation?: "emptied"; group?: null; emptied: string; joined?: null; left?: null; groupRemoved?: null; members?: null }|{ operation?: "joined"; group?: null; emptied?: null; joined: objectgroup.v1.ObjectGroupMembership.$Shape; left?: null; groupRemoved?: null; members?: null }|{ operation?: "left"; group?: null; emptied?: null; joined?: null; left: objectgroup.v1.ObjectGroupMembership.$Shape; groupRemoved?: null; members?: null }|{ operation?: "groupRemoved"; group?: null; emptied?: null; joined?: null; left?: null; groupRemoved: string; members?: null }|{ operation?: "members"; group?: null; emptied?: null; joined?: null; left?: null; groupRemoved?: null; members: objectgroup.v1.ObjectGroupMembers.$Shape })
            );
        }

        /**
         * Properties of an ObjectGroupsChanges.
         * @deprecated Use objectgroup.v1.ObjectGroupsChanges.$Properties instead.
         */
        interface IObjectGroupsChanges extends objectgroup.v1.ObjectGroupsChanges.$Properties {
        }

        /** Represents an ObjectGroupsChanges. */
        class ObjectGroupsChanges {

            /**
             * Constructs a new ObjectGroupsChanges.
             * @param [properties] Properties to set
             */
            constructor(properties?: objectgroup.v1.ObjectGroupsChanges.$Properties);

            /** Unknown fields preserved while decoding when enabled */
            $unknowns?: Uint8Array[];

            /** ObjectGroupsChanges revision. */
            revision: (number|Long);

            /** ObjectGroupsChanges operations. */
            operations: objectgroup.v1.ObjectGroupOperation.$Properties[];

            /**
             * Creates a new ObjectGroupsChanges instance using the specified properties.
             * @param [properties] Properties to set
             * @returns ObjectGroupsChanges instance
             */
            static create(properties: objectgroup.v1.ObjectGroupsChanges.$Shape): objectgroup.v1.ObjectGroupsChanges & objectgroup.v1.ObjectGroupsChanges.$Shape;
            static create(properties?: objectgroup.v1.ObjectGroupsChanges.$Properties): objectgroup.v1.ObjectGroupsChanges;

            /**
             * Encodes the specified ObjectGroupsChanges message. Does not implicitly {@link objectgroup.v1.ObjectGroupsChanges.verify|verify} messages.
             * @param message ObjectGroupsChanges message or plain object to encode
             * @param [writer] Writer to encode to
             * @returns Writer
             */
            static encode(message: objectgroup.v1.ObjectGroupsChanges.$Properties, writer?: $protobuf.Writer): $protobuf.Writer;

            /**
             * Encodes the specified ObjectGroupsChanges message, length delimited. Does not implicitly {@link objectgroup.v1.ObjectGroupsChanges.verify|verify} messages.
             * @param message ObjectGroupsChanges message or plain object to encode
             * @param [writer] Writer to encode to
             * @returns Writer
             */
            static encodeDelimited(message: objectgroup.v1.ObjectGroupsChanges.$Properties, writer?: $protobuf.Writer): $protobuf.Writer;

            /**
             * Decodes an ObjectGroupsChanges message from the specified reader or buffer.
             * @param reader Reader or buffer to decode from
             * @param [length] Message length if known beforehand
             * @returns {objectgroup.v1.ObjectGroupsChanges & objectgroup.v1.ObjectGroupsChanges.$Shape} ObjectGroupsChanges
             * @throws {Error} If the payload is not a reader or valid buffer
             * @throws {$protobuf.util.ProtocolError} If required fields are missing
             */
            static decode(reader: ($protobuf.Reader|Uint8Array), length?: number): objectgroup.v1.ObjectGroupsChanges & objectgroup.v1.ObjectGroupsChanges.$Shape;

            /**
             * Decodes an ObjectGroupsChanges message from the specified reader or buffer, length delimited.
             * @param reader Reader or buffer to decode from
             * @returns {objectgroup.v1.ObjectGroupsChanges & objectgroup.v1.ObjectGroupsChanges.$Shape} ObjectGroupsChanges
             * @throws {Error} If the payload is not a reader or valid buffer
             * @throws {$protobuf.util.ProtocolError} If required fields are missing
             */
            static decodeDelimited(reader: ($protobuf.Reader|Uint8Array)): objectgroup.v1.ObjectGroupsChanges & objectgroup.v1.ObjectGroupsChanges.$Shape;

            /**
             * Verifies an ObjectGroupsChanges message.
             * @param message Plain object to verify
             * @returns `null` if valid, otherwise the reason why it is not
             */
            static verify(message: { [k: string]: any }): (string|null);

            /**
             * Creates an ObjectGroupsChanges message from a plain object. Also converts values to their respective internal types.
             * @param object Plain object
             * @returns ObjectGroupsChanges
             */
            static fromObject(object: { [k: string]: any }): objectgroup.v1.ObjectGroupsChanges;

            /**
             * Creates a plain object from an ObjectGroupsChanges message. Also converts values to other types if specified.
             * @param message ObjectGroupsChanges
             * @param [options] Conversion options
             * @returns Plain object
             */
            static toObject(message: objectgroup.v1.ObjectGroupsChanges, options?: $protobuf.IConversionOptions): { [k: string]: any };

            /**
             * Converts this ObjectGroupsChanges to JSON.
             * @returns JSON object
             */
            toJSON(): { [k: string]: any };

            /**
             * Gets the type url for ObjectGroupsChanges
             * @param [prefix] Custom type url prefix, defaults to `"type.googleapis.com"`
             * @returns The type url
             */
            static getTypeUrl(prefix?: string): string;
        }

        namespace ObjectGroupsChanges {

            /** Properties of an ObjectGroupsChanges. */
            interface $Properties {

                /** ObjectGroupsChanges revision */
                revision?: (number|Long|null);

                /** ObjectGroupsChanges operations */
                operations?: (objectgroup.v1.ObjectGroupOperation.$Properties[]|null);

                /** Unknown fields preserved while decoding when enabled */
                $unknowns?: Uint8Array[];
            }

            /** Shape of an ObjectGroupsChanges. */
            type $Shape = {
              revision?: number|Long|null;
              operations?: objectgroup.v1.ObjectGroupOperation.$Shape[]|null;
              $unknowns?: Uint8Array[];
            };
        }
    }
}
