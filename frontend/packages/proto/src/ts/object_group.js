// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

/*eslint-disable block-scoped-var, id-length, no-control-regex, no-magic-numbers, no-mixed-operators, no-prototype-builtins, no-redeclare, no-shadow, no-var, sort-vars, default-case, jsdoc/require-param*/
import $protobuf from "protobufjs/minimal.js";

// Common aliases
const $Reader = $protobuf.Reader, $Writer = $protobuf.Writer, $util = $protobuf.util;
const $Object = $util.global.Object, $undefined = $util.global.undefined, $Error = $util.global.Error, $TypeError = $util.global.TypeError, $String = $util.global.String, $Boolean = $util.global.Boolean, $Array = $util.global.Array, $Number = $util.global.Number, $parseInt = $util.global.parseInt, $BigInt = $util.global.BigInt;

// Exported root namespace
const $root = $protobuf.roots["default"] || ($protobuf.roots["default"] = {});

export const objectgroup = $root.objectgroup = (() => {

    /**
     * Namespace objectgroup.
     * @name objectgroup
     * @namespace
     */
    const objectgroup = {};

    objectgroup.v1 = (function() {

        /**
         * Namespace v1.
         * @memberof objectgroup
         * @namespace
         */
        const v1 = {};

        /**
         * ObjectGroupState enum.
         * @name objectgroup.v1.ObjectGroupState
         * @enum {number}
         * @property {number} OBJECT_GROUP_STATE_UNSPECIFIED=0 OBJECT_GROUP_STATE_UNSPECIFIED value
         * @property {number} OBJECT_GROUP_STATE_ACTIVE=1 OBJECT_GROUP_STATE_ACTIVE value
         * @property {number} OBJECT_GROUP_STATE_RETIRED=2 OBJECT_GROUP_STATE_RETIRED value
         */
        v1.ObjectGroupState = (function() {
            const valuesById = {}, values = $Object.create(valuesById);
            values[valuesById[0] = "OBJECT_GROUP_STATE_UNSPECIFIED"] = 0;
            values[valuesById[1] = "OBJECT_GROUP_STATE_ACTIVE"] = 1;
            values[valuesById[2] = "OBJECT_GROUP_STATE_RETIRED"] = 2;
            return values;
        })();

        v1.ObjectGroupInfo = (function() {

            /**
             * Properties of an ObjectGroupInfo.
             * @typedef {Object} objectgroup.v1.ObjectGroupInfo.$Properties
             * @property {string|null} [id] ObjectGroupInfo id
             * @property {string|null} [key] ObjectGroupInfo key
             * @property {string|null} [name] ObjectGroupInfo name
             * @property {boolean|null} [locked] ObjectGroupInfo locked
             * @property {objectgroup.v1.ObjectGroupState|null} [state] ObjectGroupInfo state
             * @property {Array.<Uint8Array>} [$unknowns] Unknown fields preserved while decoding when enabled
             */

            /**
             * Properties of an ObjectGroupInfo.
             * @memberof objectgroup.v1
             * @interface IObjectGroupInfo
             * @augments objectgroup.v1.ObjectGroupInfo.$Properties
             * @deprecated Use objectgroup.v1.ObjectGroupInfo.$Properties instead.
             */

            /**
             * Shape of an ObjectGroupInfo.
             * @typedef {objectgroup.v1.ObjectGroupInfo.$Properties} objectgroup.v1.ObjectGroupInfo.$Shape
             */

            /**
             * Constructs a new ObjectGroupInfo.
             * @memberof objectgroup.v1
             * @classdesc Represents an ObjectGroupInfo.
             * @constructor
             * @param {objectgroup.v1.ObjectGroupInfo.$Properties=} [properties] Properties to set
             * @property {Array.<Uint8Array>} [$unknowns] Unknown fields preserved while decoding when enabled
             */
            const ObjectGroupInfo = function (properties) {
                if (properties)
                    for (let keys = $Object.keys(properties), i = 0; i < keys.length; ++i)
                        if (properties[keys[i]] != null && keys[i] !== "__proto__")
                            this[keys[i]] = properties[keys[i]];
            };

            /**
             * ObjectGroupInfo id.
             * @member {string} id
             * @memberof objectgroup.v1.ObjectGroupInfo
             * @instance
             */
            ObjectGroupInfo.prototype.id = "";

            /**
             * ObjectGroupInfo key.
             * @member {string} key
             * @memberof objectgroup.v1.ObjectGroupInfo
             * @instance
             */
            ObjectGroupInfo.prototype.key = "";

            /**
             * ObjectGroupInfo name.
             * @member {string} name
             * @memberof objectgroup.v1.ObjectGroupInfo
             * @instance
             */
            ObjectGroupInfo.prototype.name = "";

            /**
             * ObjectGroupInfo locked.
             * @member {boolean} locked
             * @memberof objectgroup.v1.ObjectGroupInfo
             * @instance
             */
            ObjectGroupInfo.prototype.locked = false;

            /**
             * ObjectGroupInfo state.
             * @member {objectgroup.v1.ObjectGroupState} state
             * @memberof objectgroup.v1.ObjectGroupInfo
             * @instance
             */
            ObjectGroupInfo.prototype.state = 0;

            /**
             * Creates a new ObjectGroupInfo instance using the specified properties.
             * @function create
             * @memberof objectgroup.v1.ObjectGroupInfo
             * @static
             * @param {objectgroup.v1.ObjectGroupInfo.$Properties=} [properties] Properties to set
             * @returns {objectgroup.v1.ObjectGroupInfo} ObjectGroupInfo instance
             * @type {{
             *   (properties: objectgroup.v1.ObjectGroupInfo.$Shape): objectgroup.v1.ObjectGroupInfo & objectgroup.v1.ObjectGroupInfo.$Shape;
             *   (properties?: objectgroup.v1.ObjectGroupInfo.$Properties): objectgroup.v1.ObjectGroupInfo;
             * }}
             */
            ObjectGroupInfo.create = function(properties) {
                return new ObjectGroupInfo(properties);
            };

            /**
             * Encodes the specified ObjectGroupInfo message. Does not implicitly {@link objectgroup.v1.ObjectGroupInfo.verify|verify} messages.
             * @function encode
             * @memberof objectgroup.v1.ObjectGroupInfo
             * @static
             * @param {objectgroup.v1.ObjectGroupInfo.$Properties} message ObjectGroupInfo message or plain object to encode
             * @param {$protobuf.Writer} [writer] Writer to encode to
             * @returns {$protobuf.Writer} Writer
             */
            ObjectGroupInfo.encode = function (message, writer, _depth) {
                if (!writer)
                    writer = $Writer.create();
                if (_depth === $undefined)
                    _depth = 0;
                if (_depth > $util.recursionLimit)
                    throw $Error("max depth exceeded");
                if (message.id != null && $Object.hasOwnProperty.call(message, "id") && message.id !== "")
                    writer.uint32(/* id 1, wireType 2 =*/10).string(message.id);
                if (message.key != null && $Object.hasOwnProperty.call(message, "key") && message.key !== "")
                    writer.uint32(/* id 2, wireType 2 =*/18).string(message.key);
                if (message.name != null && $Object.hasOwnProperty.call(message, "name") && message.name !== "")
                    writer.uint32(/* id 3, wireType 2 =*/26).string(message.name);
                if (message.locked != null && $Object.hasOwnProperty.call(message, "locked") && message.locked !== false)
                    writer.uint32(/* id 4, wireType 0 =*/32).bool(message.locked);
                if (message.state != null && $Object.hasOwnProperty.call(message, "state") && message.state !== 0)
                    writer.uint32(/* id 5, wireType 0 =*/40).int32(message.state);
                if (message.$unknowns != null && $Object.hasOwnProperty.call(message, "$unknowns"))
                    for (let i = 0; i < message.$unknowns.length; ++i)
                        writer.raw(message.$unknowns[i]);
                return writer;
            };

            /**
             * Encodes the specified ObjectGroupInfo message, length delimited. Does not implicitly {@link objectgroup.v1.ObjectGroupInfo.verify|verify} messages.
             * @function encodeDelimited
             * @memberof objectgroup.v1.ObjectGroupInfo
             * @static
             * @param {objectgroup.v1.ObjectGroupInfo.$Properties} message ObjectGroupInfo message or plain object to encode
             * @param {$protobuf.Writer} [writer] Writer to encode to
             * @returns {$protobuf.Writer} Writer
             */
            ObjectGroupInfo.encodeDelimited = function(message, writer) {
                return this.encode(message, writer && writer.len ? writer.fork() : writer).ldelim();
            };

            /**
             * Decodes an ObjectGroupInfo message from the specified reader or buffer.
             * @function decode
             * @memberof objectgroup.v1.ObjectGroupInfo
             * @static
             * @param {$protobuf.Reader|Uint8Array} reader Reader or buffer to decode from
             * @param {number} [length] Message length if known beforehand
             * @returns {objectgroup.v1.ObjectGroupInfo & objectgroup.v1.ObjectGroupInfo.$Shape} ObjectGroupInfo
             * @throws {Error} If the payload is not a reader or valid buffer
             * @throws {$protobuf.util.ProtocolError} If required fields are missing
             */
            ObjectGroupInfo.decode = function (reader, length, _end, _depth, _target) {
                if (!(reader instanceof $Reader))
                    reader = $Reader.create(reader);
                if (_depth === $undefined)
                    _depth = 0;
                if (_depth > $Reader.recursionLimit)
                    throw $Error("max depth exceeded");
                let end = length === $undefined ? reader.len : reader.pos + length, message = _target || new $root.objectgroup.v1.ObjectGroupInfo(), value;
                while (reader.pos < end) {
                    let start = reader.pos;
                    let tag = reader.tag();
                    if (tag === _end) {
                        _end = $undefined;
                        break;
                    }
                    let wireType = tag & 7;
                    switch (tag >>>= 3) {
                    case 1: {
                            if (wireType !== 2)
                                break;
                            if ((value = reader.stringVerify()).length)
                                message.id = value;
                            else
                                delete message.id;
                            continue;
                        }
                    case 2: {
                            if (wireType !== 2)
                                break;
                            if ((value = reader.stringVerify()).length)
                                message.key = value;
                            else
                                delete message.key;
                            continue;
                        }
                    case 3: {
                            if (wireType !== 2)
                                break;
                            if ((value = reader.stringVerify()).length)
                                message.name = value;
                            else
                                delete message.name;
                            continue;
                        }
                    case 4: {
                            if (wireType !== 0)
                                break;
                            if (value = reader.bool())
                                message.locked = value;
                            else
                                delete message.locked;
                            continue;
                        }
                    case 5: {
                            if (wireType !== 0)
                                break;
                            if (value = reader.int32())
                                message.state = value;
                            else
                                delete message.state;
                            continue;
                        }
                    }
                    reader.skipType(wireType, _depth, tag);
                    if (!reader.discardUnknown) {
                        $util.makeProp(message, "$unknowns", false);
                        (message.$unknowns || (message.$unknowns = [])).push(reader.raw(start, reader.pos));
                    }
                }
                if (_end !== $undefined)
                    throw $Error("missing end group");
                return message;
            };

            /**
             * Decodes an ObjectGroupInfo message from the specified reader or buffer, length delimited.
             * @function decodeDelimited
             * @memberof objectgroup.v1.ObjectGroupInfo
             * @static
             * @param {$protobuf.Reader|Uint8Array} reader Reader or buffer to decode from
             * @returns {objectgroup.v1.ObjectGroupInfo & objectgroup.v1.ObjectGroupInfo.$Shape} ObjectGroupInfo
             * @throws {Error} If the payload is not a reader or valid buffer
             * @throws {$protobuf.util.ProtocolError} If required fields are missing
             */
            ObjectGroupInfo.decodeDelimited = function(reader) {
                if (!(reader instanceof $Reader))
                    reader = new $Reader(reader);
                return this.decode(reader, reader.uint32());
            };

            /**
             * Verifies an ObjectGroupInfo message.
             * @function verify
             * @memberof objectgroup.v1.ObjectGroupInfo
             * @static
             * @param {Object.<string,*>} message Plain object to verify
             * @returns {string|null} `null` if valid, otherwise the reason why it is not
             */
            ObjectGroupInfo.verify = function (message, _depth) {
                if (typeof message !== "object" || message === null)
                    return "object expected";
                if (_depth === $undefined)
                    _depth = 0;
                if (_depth > $util.recursionLimit)
                    return "max depth exceeded";
                if (message.id != null && $Object.hasOwnProperty.call(message, "id"))
                    if (!$util.isString(message.id))
                        return "id: string expected";
                if (message.key != null && $Object.hasOwnProperty.call(message, "key"))
                    if (!$util.isString(message.key))
                        return "key: string expected";
                if (message.name != null && $Object.hasOwnProperty.call(message, "name"))
                    if (!$util.isString(message.name))
                        return "name: string expected";
                if (message.locked != null && $Object.hasOwnProperty.call(message, "locked"))
                    if (typeof message.locked !== "boolean")
                        return "locked: boolean expected";
                if (message.state != null && $Object.hasOwnProperty.call(message, "state"))
                    if (typeof message.state !== "number" || (message.state | 0) !== message.state)
                        return "state: enum value expected";
                return null;
            };

            /**
             * Creates an ObjectGroupInfo message from a plain object. Also converts values to their respective internal types.
             * @function fromObject
             * @memberof objectgroup.v1.ObjectGroupInfo
             * @static
             * @param {Object.<string,*>} object Plain object
             * @returns {objectgroup.v1.ObjectGroupInfo} ObjectGroupInfo
             */
            ObjectGroupInfo.fromObject = function (object, _depth) {
                if (object instanceof $root.objectgroup.v1.ObjectGroupInfo)
                    return object;
                if (!$util.isObject(object))
                    throw $TypeError(".objectgroup.v1.ObjectGroupInfo: object expected");
                if (_depth === $undefined)
                    _depth = 0;
                if (_depth > $util.recursionLimit)
                    throw $Error("max depth exceeded");
                let message = new $root.objectgroup.v1.ObjectGroupInfo();
                if (object.id != null)
                    if (typeof object.id !== "string" || object.id.length)
                        message.id = $String(object.id);
                if (object.key != null)
                    if (typeof object.key !== "string" || object.key.length)
                        message.key = $String(object.key);
                if (object.name != null)
                    if (typeof object.name !== "string" || object.name.length)
                        message.name = $String(object.name);
                if (object.locked != null)
                    if (object.locked)
                        message.locked = $Boolean(object.locked);
                if (object.state !== 0 && (typeof object.state !== "string" || $root.objectgroup.v1.ObjectGroupState[object.state] !== 0))
                    switch (object.state) {
                    case "OBJECT_GROUP_STATE_UNSPECIFIED":
                    case 0:
                        message.state = 0;
                        break;
                    case "OBJECT_GROUP_STATE_ACTIVE":
                    case 1:
                        message.state = 1;
                        break;
                    case "OBJECT_GROUP_STATE_RETIRED":
                    case 2:
                        message.state = 2;
                        break;
                    default:
                        if (typeof object.state === "number" && (object.state | 0) === object.state)
                            message.state = object.state;
                    }
                return message;
            };

            /**
             * Creates a plain object from an ObjectGroupInfo message. Also converts values to other types if specified.
             * @function toObject
             * @memberof objectgroup.v1.ObjectGroupInfo
             * @static
             * @param {objectgroup.v1.ObjectGroupInfo} message ObjectGroupInfo
             * @param {$protobuf.IConversionOptions} [options] Conversion options
             * @returns {Object.<string,*>} Plain object
             */
            ObjectGroupInfo.toObject = function (message, options, _depth) {
                if (!options)
                    options = {};
                if (_depth === $undefined)
                    _depth = 0;
                if (_depth > $util.recursionLimit)
                    throw $Error("max depth exceeded");
                let object = {};
                if (options.defaults) {
                    object.id = "";
                    object.key = "";
                    object.name = "";
                    object.locked = false;
                    object.state = options.enums === $String ? "OBJECT_GROUP_STATE_UNSPECIFIED" : 0;
                }
                if (message.id != null && $Object.hasOwnProperty.call(message, "id"))
                    object.id = message.id;
                if (message.key != null && $Object.hasOwnProperty.call(message, "key"))
                    object.key = message.key;
                if (message.name != null && $Object.hasOwnProperty.call(message, "name"))
                    object.name = message.name;
                if (message.locked != null && $Object.hasOwnProperty.call(message, "locked"))
                    object.locked = message.locked;
                if (message.state != null && $Object.hasOwnProperty.call(message, "state"))
                    object.state = options.enums === $String ? $root.objectgroup.v1.ObjectGroupState[message.state] === $undefined ? message.state : $root.objectgroup.v1.ObjectGroupState[message.state] : message.state;
                return object;
            };

            /**
             * Converts this ObjectGroupInfo to JSON.
             * @function toJSON
             * @memberof objectgroup.v1.ObjectGroupInfo
             * @instance
             * @returns {Object.<string,*>} JSON object
             */
            ObjectGroupInfo.prototype.toJSON = function() {
                return ObjectGroupInfo.toObject(this, $protobuf.util.toJSONOptions);
            };

            /**
             * Gets the type url for ObjectGroupInfo
             * @function getTypeUrl
             * @memberof objectgroup.v1.ObjectGroupInfo
             * @static
             * @param {string} [prefix] Custom type url prefix, defaults to `"type.googleapis.com"`
             * @returns {string} The type url
             */
            ObjectGroupInfo.getTypeUrl = function(prefix) {
                if (prefix === $undefined)
                    prefix = "type.googleapis.com";
                return prefix + "/objectgroup.v1.ObjectGroupInfo";
            };

            return ObjectGroupInfo;
        })();

        v1.ObjectGroupMember = (function() {

            /**
             * Properties of an ObjectGroupMember.
             * @typedef {Object} objectgroup.v1.ObjectGroupMember.$Properties
             * @property {string|null} [objectId] ObjectGroupMember objectId
             * @property {Array.<Uint8Array>} [$unknowns] Unknown fields preserved while decoding when enabled
             */

            /**
             * Properties of an ObjectGroupMember.
             * @memberof objectgroup.v1
             * @interface IObjectGroupMember
             * @augments objectgroup.v1.ObjectGroupMember.$Properties
             * @deprecated Use objectgroup.v1.ObjectGroupMember.$Properties instead.
             */

            /**
             * Shape of an ObjectGroupMember.
             * @typedef {objectgroup.v1.ObjectGroupMember.$Properties} objectgroup.v1.ObjectGroupMember.$Shape
             */

            /**
             * Constructs a new ObjectGroupMember.
             * @memberof objectgroup.v1
             * @classdesc Represents an ObjectGroupMember.
             * @constructor
             * @param {objectgroup.v1.ObjectGroupMember.$Properties=} [properties] Properties to set
             * @property {Array.<Uint8Array>} [$unknowns] Unknown fields preserved while decoding when enabled
             */
            const ObjectGroupMember = function (properties) {
                if (properties)
                    for (let keys = $Object.keys(properties), i = 0; i < keys.length; ++i)
                        if (properties[keys[i]] != null && keys[i] !== "__proto__")
                            this[keys[i]] = properties[keys[i]];
            };

            /**
             * ObjectGroupMember objectId.
             * @member {string} objectId
             * @memberof objectgroup.v1.ObjectGroupMember
             * @instance
             */
            ObjectGroupMember.prototype.objectId = "";

            /**
             * Creates a new ObjectGroupMember instance using the specified properties.
             * @function create
             * @memberof objectgroup.v1.ObjectGroupMember
             * @static
             * @param {objectgroup.v1.ObjectGroupMember.$Properties=} [properties] Properties to set
             * @returns {objectgroup.v1.ObjectGroupMember} ObjectGroupMember instance
             * @type {{
             *   (properties: objectgroup.v1.ObjectGroupMember.$Shape): objectgroup.v1.ObjectGroupMember & objectgroup.v1.ObjectGroupMember.$Shape;
             *   (properties?: objectgroup.v1.ObjectGroupMember.$Properties): objectgroup.v1.ObjectGroupMember;
             * }}
             */
            ObjectGroupMember.create = function(properties) {
                return new ObjectGroupMember(properties);
            };

            /**
             * Encodes the specified ObjectGroupMember message. Does not implicitly {@link objectgroup.v1.ObjectGroupMember.verify|verify} messages.
             * @function encode
             * @memberof objectgroup.v1.ObjectGroupMember
             * @static
             * @param {objectgroup.v1.ObjectGroupMember.$Properties} message ObjectGroupMember message or plain object to encode
             * @param {$protobuf.Writer} [writer] Writer to encode to
             * @returns {$protobuf.Writer} Writer
             */
            ObjectGroupMember.encode = function (message, writer, _depth) {
                if (!writer)
                    writer = $Writer.create();
                if (_depth === $undefined)
                    _depth = 0;
                if (_depth > $util.recursionLimit)
                    throw $Error("max depth exceeded");
                if (message.objectId != null && $Object.hasOwnProperty.call(message, "objectId") && message.objectId !== "")
                    writer.uint32(/* id 1, wireType 2 =*/10).string(message.objectId);
                if (message.$unknowns != null && $Object.hasOwnProperty.call(message, "$unknowns"))
                    for (let i = 0; i < message.$unknowns.length; ++i)
                        writer.raw(message.$unknowns[i]);
                return writer;
            };

            /**
             * Encodes the specified ObjectGroupMember message, length delimited. Does not implicitly {@link objectgroup.v1.ObjectGroupMember.verify|verify} messages.
             * @function encodeDelimited
             * @memberof objectgroup.v1.ObjectGroupMember
             * @static
             * @param {objectgroup.v1.ObjectGroupMember.$Properties} message ObjectGroupMember message or plain object to encode
             * @param {$protobuf.Writer} [writer] Writer to encode to
             * @returns {$protobuf.Writer} Writer
             */
            ObjectGroupMember.encodeDelimited = function(message, writer) {
                return this.encode(message, writer && writer.len ? writer.fork() : writer).ldelim();
            };

            /**
             * Decodes an ObjectGroupMember message from the specified reader or buffer.
             * @function decode
             * @memberof objectgroup.v1.ObjectGroupMember
             * @static
             * @param {$protobuf.Reader|Uint8Array} reader Reader or buffer to decode from
             * @param {number} [length] Message length if known beforehand
             * @returns {objectgroup.v1.ObjectGroupMember & objectgroup.v1.ObjectGroupMember.$Shape} ObjectGroupMember
             * @throws {Error} If the payload is not a reader or valid buffer
             * @throws {$protobuf.util.ProtocolError} If required fields are missing
             */
            ObjectGroupMember.decode = function (reader, length, _end, _depth, _target) {
                if (!(reader instanceof $Reader))
                    reader = $Reader.create(reader);
                if (_depth === $undefined)
                    _depth = 0;
                if (_depth > $Reader.recursionLimit)
                    throw $Error("max depth exceeded");
                let end = length === $undefined ? reader.len : reader.pos + length, message = _target || new $root.objectgroup.v1.ObjectGroupMember(), value;
                while (reader.pos < end) {
                    let start = reader.pos;
                    let tag = reader.tag();
                    if (tag === _end) {
                        _end = $undefined;
                        break;
                    }
                    let wireType = tag & 7;
                    switch (tag >>>= 3) {
                    case 1: {
                            if (wireType !== 2)
                                break;
                            if ((value = reader.stringVerify()).length)
                                message.objectId = value;
                            else
                                delete message.objectId;
                            continue;
                        }
                    }
                    reader.skipType(wireType, _depth, tag);
                    if (!reader.discardUnknown) {
                        $util.makeProp(message, "$unknowns", false);
                        (message.$unknowns || (message.$unknowns = [])).push(reader.raw(start, reader.pos));
                    }
                }
                if (_end !== $undefined)
                    throw $Error("missing end group");
                return message;
            };

            /**
             * Decodes an ObjectGroupMember message from the specified reader or buffer, length delimited.
             * @function decodeDelimited
             * @memberof objectgroup.v1.ObjectGroupMember
             * @static
             * @param {$protobuf.Reader|Uint8Array} reader Reader or buffer to decode from
             * @returns {objectgroup.v1.ObjectGroupMember & objectgroup.v1.ObjectGroupMember.$Shape} ObjectGroupMember
             * @throws {Error} If the payload is not a reader or valid buffer
             * @throws {$protobuf.util.ProtocolError} If required fields are missing
             */
            ObjectGroupMember.decodeDelimited = function(reader) {
                if (!(reader instanceof $Reader))
                    reader = new $Reader(reader);
                return this.decode(reader, reader.uint32());
            };

            /**
             * Verifies an ObjectGroupMember message.
             * @function verify
             * @memberof objectgroup.v1.ObjectGroupMember
             * @static
             * @param {Object.<string,*>} message Plain object to verify
             * @returns {string|null} `null` if valid, otherwise the reason why it is not
             */
            ObjectGroupMember.verify = function (message, _depth) {
                if (typeof message !== "object" || message === null)
                    return "object expected";
                if (_depth === $undefined)
                    _depth = 0;
                if (_depth > $util.recursionLimit)
                    return "max depth exceeded";
                if (message.objectId != null && $Object.hasOwnProperty.call(message, "objectId"))
                    if (!$util.isString(message.objectId))
                        return "objectId: string expected";
                return null;
            };

            /**
             * Creates an ObjectGroupMember message from a plain object. Also converts values to their respective internal types.
             * @function fromObject
             * @memberof objectgroup.v1.ObjectGroupMember
             * @static
             * @param {Object.<string,*>} object Plain object
             * @returns {objectgroup.v1.ObjectGroupMember} ObjectGroupMember
             */
            ObjectGroupMember.fromObject = function (object, _depth) {
                if (object instanceof $root.objectgroup.v1.ObjectGroupMember)
                    return object;
                if (!$util.isObject(object))
                    throw $TypeError(".objectgroup.v1.ObjectGroupMember: object expected");
                if (_depth === $undefined)
                    _depth = 0;
                if (_depth > $util.recursionLimit)
                    throw $Error("max depth exceeded");
                let message = new $root.objectgroup.v1.ObjectGroupMember();
                if (object.objectId != null)
                    if (typeof object.objectId !== "string" || object.objectId.length)
                        message.objectId = $String(object.objectId);
                return message;
            };

            /**
             * Creates a plain object from an ObjectGroupMember message. Also converts values to other types if specified.
             * @function toObject
             * @memberof objectgroup.v1.ObjectGroupMember
             * @static
             * @param {objectgroup.v1.ObjectGroupMember} message ObjectGroupMember
             * @param {$protobuf.IConversionOptions} [options] Conversion options
             * @returns {Object.<string,*>} Plain object
             */
            ObjectGroupMember.toObject = function (message, options, _depth) {
                if (!options)
                    options = {};
                if (_depth === $undefined)
                    _depth = 0;
                if (_depth > $util.recursionLimit)
                    throw $Error("max depth exceeded");
                let object = {};
                if (options.defaults)
                    object.objectId = "";
                if (message.objectId != null && $Object.hasOwnProperty.call(message, "objectId"))
                    object.objectId = message.objectId;
                return object;
            };

            /**
             * Converts this ObjectGroupMember to JSON.
             * @function toJSON
             * @memberof objectgroup.v1.ObjectGroupMember
             * @instance
             * @returns {Object.<string,*>} JSON object
             */
            ObjectGroupMember.prototype.toJSON = function() {
                return ObjectGroupMember.toObject(this, $protobuf.util.toJSONOptions);
            };

            /**
             * Gets the type url for ObjectGroupMember
             * @function getTypeUrl
             * @memberof objectgroup.v1.ObjectGroupMember
             * @static
             * @param {string} [prefix] Custom type url prefix, defaults to `"type.googleapis.com"`
             * @returns {string} The type url
             */
            ObjectGroupMember.getTypeUrl = function(prefix) {
                if (prefix === $undefined)
                    prefix = "type.googleapis.com";
                return prefix + "/objectgroup.v1.ObjectGroupMember";
            };

            return ObjectGroupMember;
        })();

        v1.ObjectGroupMembers = (function() {

            /**
             * Properties of an ObjectGroupMembers.
             * @typedef {Object} objectgroup.v1.ObjectGroupMembers.$Properties
             * @property {string|null} [key] ObjectGroupMembers key
             * @property {Array.<objectgroup.v1.ObjectGroupMember.$Properties>|null} [members] ObjectGroupMembers members
             * @property {Array.<Uint8Array>} [$unknowns] Unknown fields preserved while decoding when enabled
             */

            /**
             * Properties of an ObjectGroupMembers.
             * @memberof objectgroup.v1
             * @interface IObjectGroupMembers
             * @augments objectgroup.v1.ObjectGroupMembers.$Properties
             * @deprecated Use objectgroup.v1.ObjectGroupMembers.$Properties instead.
             */

            /**
             * Shape of an ObjectGroupMembers.
             * @typedef {objectgroup.v1.ObjectGroupMembers.$Properties} objectgroup.v1.ObjectGroupMembers.$Shape
             */

            /**
             * Constructs a new ObjectGroupMembers.
             * @memberof objectgroup.v1
             * @classdesc Represents an ObjectGroupMembers.
             * @constructor
             * @param {objectgroup.v1.ObjectGroupMembers.$Properties=} [properties] Properties to set
             * @property {Array.<Uint8Array>} [$unknowns] Unknown fields preserved while decoding when enabled
             */
            const ObjectGroupMembers = function (properties) {
                this.members = [];
                if (properties)
                    for (let keys = $Object.keys(properties), i = 0; i < keys.length; ++i)
                        if (properties[keys[i]] != null && keys[i] !== "__proto__")
                            this[keys[i]] = properties[keys[i]];
            };

            /**
             * ObjectGroupMembers key.
             * @member {string} key
             * @memberof objectgroup.v1.ObjectGroupMembers
             * @instance
             */
            ObjectGroupMembers.prototype.key = "";

            /**
             * ObjectGroupMembers members.
             * @member {Array.<objectgroup.v1.ObjectGroupMember.$Properties>} members
             * @memberof objectgroup.v1.ObjectGroupMembers
             * @instance
             */
            ObjectGroupMembers.prototype.members = $util.emptyArray;

            /**
             * Creates a new ObjectGroupMembers instance using the specified properties.
             * @function create
             * @memberof objectgroup.v1.ObjectGroupMembers
             * @static
             * @param {objectgroup.v1.ObjectGroupMembers.$Properties=} [properties] Properties to set
             * @returns {objectgroup.v1.ObjectGroupMembers} ObjectGroupMembers instance
             * @type {{
             *   (properties: objectgroup.v1.ObjectGroupMembers.$Shape): objectgroup.v1.ObjectGroupMembers & objectgroup.v1.ObjectGroupMembers.$Shape;
             *   (properties?: objectgroup.v1.ObjectGroupMembers.$Properties): objectgroup.v1.ObjectGroupMembers;
             * }}
             */
            ObjectGroupMembers.create = function(properties) {
                return new ObjectGroupMembers(properties);
            };

            /**
             * Encodes the specified ObjectGroupMembers message. Does not implicitly {@link objectgroup.v1.ObjectGroupMembers.verify|verify} messages.
             * @function encode
             * @memberof objectgroup.v1.ObjectGroupMembers
             * @static
             * @param {objectgroup.v1.ObjectGroupMembers.$Properties} message ObjectGroupMembers message or plain object to encode
             * @param {$protobuf.Writer} [writer] Writer to encode to
             * @returns {$protobuf.Writer} Writer
             */
            ObjectGroupMembers.encode = function (message, writer, _depth) {
                if (!writer)
                    writer = $Writer.create();
                if (_depth === $undefined)
                    _depth = 0;
                if (_depth > $util.recursionLimit)
                    throw $Error("max depth exceeded");
                if (message.key != null && $Object.hasOwnProperty.call(message, "key") && message.key !== "")
                    writer.uint32(/* id 1, wireType 2 =*/10).string(message.key);
                if (message.members != null && message.members.length)
                    for (let i = 0; i < message.members.length; ++i)
                        $root.objectgroup.v1.ObjectGroupMember.encode(message.members[i], writer.uint32(/* id 2, wireType 2 =*/18).fork(), _depth + 1).ldelim();
                if (message.$unknowns != null && $Object.hasOwnProperty.call(message, "$unknowns"))
                    for (let i = 0; i < message.$unknowns.length; ++i)
                        writer.raw(message.$unknowns[i]);
                return writer;
            };

            /**
             * Encodes the specified ObjectGroupMembers message, length delimited. Does not implicitly {@link objectgroup.v1.ObjectGroupMembers.verify|verify} messages.
             * @function encodeDelimited
             * @memberof objectgroup.v1.ObjectGroupMembers
             * @static
             * @param {objectgroup.v1.ObjectGroupMembers.$Properties} message ObjectGroupMembers message or plain object to encode
             * @param {$protobuf.Writer} [writer] Writer to encode to
             * @returns {$protobuf.Writer} Writer
             */
            ObjectGroupMembers.encodeDelimited = function(message, writer) {
                return this.encode(message, writer && writer.len ? writer.fork() : writer).ldelim();
            };

            /**
             * Decodes an ObjectGroupMembers message from the specified reader or buffer.
             * @function decode
             * @memberof objectgroup.v1.ObjectGroupMembers
             * @static
             * @param {$protobuf.Reader|Uint8Array} reader Reader or buffer to decode from
             * @param {number} [length] Message length if known beforehand
             * @returns {objectgroup.v1.ObjectGroupMembers & objectgroup.v1.ObjectGroupMembers.$Shape} ObjectGroupMembers
             * @throws {Error} If the payload is not a reader or valid buffer
             * @throws {$protobuf.util.ProtocolError} If required fields are missing
             */
            ObjectGroupMembers.decode = function (reader, length, _end, _depth, _target) {
                if (!(reader instanceof $Reader))
                    reader = $Reader.create(reader);
                if (_depth === $undefined)
                    _depth = 0;
                if (_depth > $Reader.recursionLimit)
                    throw $Error("max depth exceeded");
                let end = length === $undefined ? reader.len : reader.pos + length, message = _target || new $root.objectgroup.v1.ObjectGroupMembers(), value;
                while (reader.pos < end) {
                    let start = reader.pos;
                    let tag = reader.tag();
                    if (tag === _end) {
                        _end = $undefined;
                        break;
                    }
                    let wireType = tag & 7;
                    switch (tag >>>= 3) {
                    case 1: {
                            if (wireType !== 2)
                                break;
                            if ((value = reader.stringVerify()).length)
                                message.key = value;
                            else
                                delete message.key;
                            continue;
                        }
                    case 2: {
                            if (wireType !== 2)
                                break;
                            if (!(message.members && message.members.length))
                                message.members = [];
                            message.members.push($root.objectgroup.v1.ObjectGroupMember.decode(reader, reader.uint32(), $undefined, _depth + 1));
                            continue;
                        }
                    }
                    reader.skipType(wireType, _depth, tag);
                    if (!reader.discardUnknown) {
                        $util.makeProp(message, "$unknowns", false);
                        (message.$unknowns || (message.$unknowns = [])).push(reader.raw(start, reader.pos));
                    }
                }
                if (_end !== $undefined)
                    throw $Error("missing end group");
                return message;
            };

            /**
             * Decodes an ObjectGroupMembers message from the specified reader or buffer, length delimited.
             * @function decodeDelimited
             * @memberof objectgroup.v1.ObjectGroupMembers
             * @static
             * @param {$protobuf.Reader|Uint8Array} reader Reader or buffer to decode from
             * @returns {objectgroup.v1.ObjectGroupMembers & objectgroup.v1.ObjectGroupMembers.$Shape} ObjectGroupMembers
             * @throws {Error} If the payload is not a reader or valid buffer
             * @throws {$protobuf.util.ProtocolError} If required fields are missing
             */
            ObjectGroupMembers.decodeDelimited = function(reader) {
                if (!(reader instanceof $Reader))
                    reader = new $Reader(reader);
                return this.decode(reader, reader.uint32());
            };

            /**
             * Verifies an ObjectGroupMembers message.
             * @function verify
             * @memberof objectgroup.v1.ObjectGroupMembers
             * @static
             * @param {Object.<string,*>} message Plain object to verify
             * @returns {string|null} `null` if valid, otherwise the reason why it is not
             */
            ObjectGroupMembers.verify = function (message, _depth) {
                if (typeof message !== "object" || message === null)
                    return "object expected";
                if (_depth === $undefined)
                    _depth = 0;
                if (_depth > $util.recursionLimit)
                    return "max depth exceeded";
                if (message.key != null && $Object.hasOwnProperty.call(message, "key"))
                    if (!$util.isString(message.key))
                        return "key: string expected";
                if (message.members != null && $Object.hasOwnProperty.call(message, "members")) {
                    if (!$Array.isArray(message.members))
                        return "members: array expected";
                    for (let i = 0; i < message.members.length; ++i) {
                        let error = $root.objectgroup.v1.ObjectGroupMember.verify(message.members[i], _depth + 1);
                        if (error)
                            return "members." + error;
                    }
                }
                return null;
            };

            /**
             * Creates an ObjectGroupMembers message from a plain object. Also converts values to their respective internal types.
             * @function fromObject
             * @memberof objectgroup.v1.ObjectGroupMembers
             * @static
             * @param {Object.<string,*>} object Plain object
             * @returns {objectgroup.v1.ObjectGroupMembers} ObjectGroupMembers
             */
            ObjectGroupMembers.fromObject = function (object, _depth) {
                if (object instanceof $root.objectgroup.v1.ObjectGroupMembers)
                    return object;
                if (!$util.isObject(object))
                    throw $TypeError(".objectgroup.v1.ObjectGroupMembers: object expected");
                if (_depth === $undefined)
                    _depth = 0;
                if (_depth > $util.recursionLimit)
                    throw $Error("max depth exceeded");
                let message = new $root.objectgroup.v1.ObjectGroupMembers();
                if (object.key != null)
                    if (typeof object.key !== "string" || object.key.length)
                        message.key = $String(object.key);
                if (object.members) {
                    if (!$Array.isArray(object.members))
                        throw $TypeError(".objectgroup.v1.ObjectGroupMembers.members: array expected");
                    message.members = $Array(object.members.length);
                    for (let i = 0; i < object.members.length; ++i) {
                        if (!$util.isObject(object.members[i]))
                            throw $TypeError(".objectgroup.v1.ObjectGroupMembers.members: object expected");
                        message.members[i] = $root.objectgroup.v1.ObjectGroupMember.fromObject(object.members[i], _depth + 1);
                    }
                }
                return message;
            };

            /**
             * Creates a plain object from an ObjectGroupMembers message. Also converts values to other types if specified.
             * @function toObject
             * @memberof objectgroup.v1.ObjectGroupMembers
             * @static
             * @param {objectgroup.v1.ObjectGroupMembers} message ObjectGroupMembers
             * @param {$protobuf.IConversionOptions} [options] Conversion options
             * @returns {Object.<string,*>} Plain object
             */
            ObjectGroupMembers.toObject = function (message, options, _depth) {
                if (!options)
                    options = {};
                if (_depth === $undefined)
                    _depth = 0;
                if (_depth > $util.recursionLimit)
                    throw $Error("max depth exceeded");
                let object = {};
                if (options.arrays || options.defaults)
                    object.members = [];
                if (options.defaults)
                    object.key = "";
                if (message.key != null && $Object.hasOwnProperty.call(message, "key"))
                    object.key = message.key;
                if (message.members && message.members.length) {
                    object.members = $Array(message.members.length);
                    for (let j = 0; j < message.members.length; ++j)
                        object.members[j] = $root.objectgroup.v1.ObjectGroupMember.toObject(message.members[j], options, _depth + 1);
                }
                return object;
            };

            /**
             * Converts this ObjectGroupMembers to JSON.
             * @function toJSON
             * @memberof objectgroup.v1.ObjectGroupMembers
             * @instance
             * @returns {Object.<string,*>} JSON object
             */
            ObjectGroupMembers.prototype.toJSON = function() {
                return ObjectGroupMembers.toObject(this, $protobuf.util.toJSONOptions);
            };

            /**
             * Gets the type url for ObjectGroupMembers
             * @function getTypeUrl
             * @memberof objectgroup.v1.ObjectGroupMembers
             * @static
             * @param {string} [prefix] Custom type url prefix, defaults to `"type.googleapis.com"`
             * @returns {string} The type url
             */
            ObjectGroupMembers.getTypeUrl = function(prefix) {
                if (prefix === $undefined)
                    prefix = "type.googleapis.com";
                return prefix + "/objectgroup.v1.ObjectGroupMembers";
            };

            return ObjectGroupMembers;
        })();

        v1.ObjectGroupsSnapshot = (function() {

            /**
             * Properties of an ObjectGroupsSnapshot.
             * @typedef {Object} objectgroup.v1.ObjectGroupsSnapshot.$Properties
             * @property {number|Long|null} [revision] ObjectGroupsSnapshot revision
             * @property {number|null} [part] ObjectGroupsSnapshot part
             * @property {boolean|null} [last] ObjectGroupsSnapshot last
             * @property {Array.<objectgroup.v1.ObjectGroupInfo.$Properties>|null} [groups] ObjectGroupsSnapshot groups
             * @property {Array.<objectgroup.v1.ObjectGroupMembers.$Properties>|null} [memberships] ObjectGroupsSnapshot memberships
             * @property {Array.<Uint8Array>} [$unknowns] Unknown fields preserved while decoding when enabled
             */

            /**
             * Properties of an ObjectGroupsSnapshot.
             * @memberof objectgroup.v1
             * @interface IObjectGroupsSnapshot
             * @augments objectgroup.v1.ObjectGroupsSnapshot.$Properties
             * @deprecated Use objectgroup.v1.ObjectGroupsSnapshot.$Properties instead.
             */

            /**
             * Shape of an ObjectGroupsSnapshot.
             * @typedef {objectgroup.v1.ObjectGroupsSnapshot.$Properties} objectgroup.v1.ObjectGroupsSnapshot.$Shape
             */

            /**
             * Constructs a new ObjectGroupsSnapshot.
             * @memberof objectgroup.v1
             * @classdesc Represents an ObjectGroupsSnapshot.
             * @constructor
             * @param {objectgroup.v1.ObjectGroupsSnapshot.$Properties=} [properties] Properties to set
             * @property {Array.<Uint8Array>} [$unknowns] Unknown fields preserved while decoding when enabled
             */
            const ObjectGroupsSnapshot = function (properties) {
                this.groups = [];
                this.memberships = [];
                if (properties)
                    for (let keys = $Object.keys(properties), i = 0; i < keys.length; ++i)
                        if (properties[keys[i]] != null && keys[i] !== "__proto__")
                            this[keys[i]] = properties[keys[i]];
            };

            /**
             * ObjectGroupsSnapshot revision.
             * @member {number|Long} revision
             * @memberof objectgroup.v1.ObjectGroupsSnapshot
             * @instance
             */
            ObjectGroupsSnapshot.prototype.revision = $util.Long ? $util.Long.fromBits(0,0,false) : 0;

            /**
             * ObjectGroupsSnapshot part.
             * @member {number} part
             * @memberof objectgroup.v1.ObjectGroupsSnapshot
             * @instance
             */
            ObjectGroupsSnapshot.prototype.part = 0;

            /**
             * ObjectGroupsSnapshot last.
             * @member {boolean} last
             * @memberof objectgroup.v1.ObjectGroupsSnapshot
             * @instance
             */
            ObjectGroupsSnapshot.prototype.last = false;

            /**
             * ObjectGroupsSnapshot groups.
             * @member {Array.<objectgroup.v1.ObjectGroupInfo.$Properties>} groups
             * @memberof objectgroup.v1.ObjectGroupsSnapshot
             * @instance
             */
            ObjectGroupsSnapshot.prototype.groups = $util.emptyArray;

            /**
             * ObjectGroupsSnapshot memberships.
             * @member {Array.<objectgroup.v1.ObjectGroupMembers.$Properties>} memberships
             * @memberof objectgroup.v1.ObjectGroupsSnapshot
             * @instance
             */
            ObjectGroupsSnapshot.prototype.memberships = $util.emptyArray;

            /**
             * Creates a new ObjectGroupsSnapshot instance using the specified properties.
             * @function create
             * @memberof objectgroup.v1.ObjectGroupsSnapshot
             * @static
             * @param {objectgroup.v1.ObjectGroupsSnapshot.$Properties=} [properties] Properties to set
             * @returns {objectgroup.v1.ObjectGroupsSnapshot} ObjectGroupsSnapshot instance
             * @type {{
             *   (properties: objectgroup.v1.ObjectGroupsSnapshot.$Shape): objectgroup.v1.ObjectGroupsSnapshot & objectgroup.v1.ObjectGroupsSnapshot.$Shape;
             *   (properties?: objectgroup.v1.ObjectGroupsSnapshot.$Properties): objectgroup.v1.ObjectGroupsSnapshot;
             * }}
             */
            ObjectGroupsSnapshot.create = function(properties) {
                return new ObjectGroupsSnapshot(properties);
            };

            /**
             * Encodes the specified ObjectGroupsSnapshot message. Does not implicitly {@link objectgroup.v1.ObjectGroupsSnapshot.verify|verify} messages.
             * @function encode
             * @memberof objectgroup.v1.ObjectGroupsSnapshot
             * @static
             * @param {objectgroup.v1.ObjectGroupsSnapshot.$Properties} message ObjectGroupsSnapshot message or plain object to encode
             * @param {$protobuf.Writer} [writer] Writer to encode to
             * @returns {$protobuf.Writer} Writer
             */
            ObjectGroupsSnapshot.encode = function (message, writer, _depth) {
                if (!writer)
                    writer = $Writer.create();
                if (_depth === $undefined)
                    _depth = 0;
                if (_depth > $util.recursionLimit)
                    throw $Error("max depth exceeded");
                if (message.revision != null && $Object.hasOwnProperty.call(message, "revision") && (typeof message.revision === "object" ? message.revision.low || message.revision.high : message.revision !== 0))
                    writer.uint32(/* id 2, wireType 0 =*/16).int64(message.revision);
                if (message.part != null && $Object.hasOwnProperty.call(message, "part") && message.part !== 0)
                    writer.uint32(/* id 3, wireType 0 =*/24).int32(message.part);
                if (message.last != null && $Object.hasOwnProperty.call(message, "last") && message.last !== false)
                    writer.uint32(/* id 4, wireType 0 =*/32).bool(message.last);
                if (message.groups != null && message.groups.length)
                    for (let i = 0; i < message.groups.length; ++i)
                        $root.objectgroup.v1.ObjectGroupInfo.encode(message.groups[i], writer.uint32(/* id 5, wireType 2 =*/42).fork(), _depth + 1).ldelim();
                if (message.memberships != null && message.memberships.length)
                    for (let i = 0; i < message.memberships.length; ++i)
                        $root.objectgroup.v1.ObjectGroupMembers.encode(message.memberships[i], writer.uint32(/* id 6, wireType 2 =*/50).fork(), _depth + 1).ldelim();
                if (message.$unknowns != null && $Object.hasOwnProperty.call(message, "$unknowns"))
                    for (let i = 0; i < message.$unknowns.length; ++i)
                        writer.raw(message.$unknowns[i]);
                return writer;
            };

            /**
             * Encodes the specified ObjectGroupsSnapshot message, length delimited. Does not implicitly {@link objectgroup.v1.ObjectGroupsSnapshot.verify|verify} messages.
             * @function encodeDelimited
             * @memberof objectgroup.v1.ObjectGroupsSnapshot
             * @static
             * @param {objectgroup.v1.ObjectGroupsSnapshot.$Properties} message ObjectGroupsSnapshot message or plain object to encode
             * @param {$protobuf.Writer} [writer] Writer to encode to
             * @returns {$protobuf.Writer} Writer
             */
            ObjectGroupsSnapshot.encodeDelimited = function(message, writer) {
                return this.encode(message, writer && writer.len ? writer.fork() : writer).ldelim();
            };

            /**
             * Decodes an ObjectGroupsSnapshot message from the specified reader or buffer.
             * @function decode
             * @memberof objectgroup.v1.ObjectGroupsSnapshot
             * @static
             * @param {$protobuf.Reader|Uint8Array} reader Reader or buffer to decode from
             * @param {number} [length] Message length if known beforehand
             * @returns {objectgroup.v1.ObjectGroupsSnapshot & objectgroup.v1.ObjectGroupsSnapshot.$Shape} ObjectGroupsSnapshot
             * @throws {Error} If the payload is not a reader or valid buffer
             * @throws {$protobuf.util.ProtocolError} If required fields are missing
             */
            ObjectGroupsSnapshot.decode = function (reader, length, _end, _depth, _target) {
                if (!(reader instanceof $Reader))
                    reader = $Reader.create(reader);
                if (_depth === $undefined)
                    _depth = 0;
                if (_depth > $Reader.recursionLimit)
                    throw $Error("max depth exceeded");
                let end = length === $undefined ? reader.len : reader.pos + length, message = _target || new $root.objectgroup.v1.ObjectGroupsSnapshot(), value;
                while (reader.pos < end) {
                    let start = reader.pos;
                    let tag = reader.tag();
                    if (tag === _end) {
                        _end = $undefined;
                        break;
                    }
                    let wireType = tag & 7;
                    switch (tag >>>= 3) {
                    case 2: {
                            if (wireType !== 0)
                                break;
                            if (typeof (value = reader.int64()) === "object" ? value.low || value.high : value !== 0)
                                message.revision = value;
                            else
                                delete message.revision;
                            continue;
                        }
                    case 3: {
                            if (wireType !== 0)
                                break;
                            if (value = reader.int32())
                                message.part = value;
                            else
                                delete message.part;
                            continue;
                        }
                    case 4: {
                            if (wireType !== 0)
                                break;
                            if (value = reader.bool())
                                message.last = value;
                            else
                                delete message.last;
                            continue;
                        }
                    case 5: {
                            if (wireType !== 2)
                                break;
                            if (!(message.groups && message.groups.length))
                                message.groups = [];
                            message.groups.push($root.objectgroup.v1.ObjectGroupInfo.decode(reader, reader.uint32(), $undefined, _depth + 1));
                            continue;
                        }
                    case 6: {
                            if (wireType !== 2)
                                break;
                            if (!(message.memberships && message.memberships.length))
                                message.memberships = [];
                            message.memberships.push($root.objectgroup.v1.ObjectGroupMembers.decode(reader, reader.uint32(), $undefined, _depth + 1));
                            continue;
                        }
                    }
                    reader.skipType(wireType, _depth, tag);
                    if (!reader.discardUnknown) {
                        $util.makeProp(message, "$unknowns", false);
                        (message.$unknowns || (message.$unknowns = [])).push(reader.raw(start, reader.pos));
                    }
                }
                if (_end !== $undefined)
                    throw $Error("missing end group");
                return message;
            };

            /**
             * Decodes an ObjectGroupsSnapshot message from the specified reader or buffer, length delimited.
             * @function decodeDelimited
             * @memberof objectgroup.v1.ObjectGroupsSnapshot
             * @static
             * @param {$protobuf.Reader|Uint8Array} reader Reader or buffer to decode from
             * @returns {objectgroup.v1.ObjectGroupsSnapshot & objectgroup.v1.ObjectGroupsSnapshot.$Shape} ObjectGroupsSnapshot
             * @throws {Error} If the payload is not a reader or valid buffer
             * @throws {$protobuf.util.ProtocolError} If required fields are missing
             */
            ObjectGroupsSnapshot.decodeDelimited = function(reader) {
                if (!(reader instanceof $Reader))
                    reader = new $Reader(reader);
                return this.decode(reader, reader.uint32());
            };

            /**
             * Verifies an ObjectGroupsSnapshot message.
             * @function verify
             * @memberof objectgroup.v1.ObjectGroupsSnapshot
             * @static
             * @param {Object.<string,*>} message Plain object to verify
             * @returns {string|null} `null` if valid, otherwise the reason why it is not
             */
            ObjectGroupsSnapshot.verify = function (message, _depth) {
                if (typeof message !== "object" || message === null)
                    return "object expected";
                if (_depth === $undefined)
                    _depth = 0;
                if (_depth > $util.recursionLimit)
                    return "max depth exceeded";
                if (message.revision != null && $Object.hasOwnProperty.call(message, "revision"))
                    if (!$util.isInteger(message.revision) && !(message.revision && $util.isInteger(message.revision.low) && $util.isInteger(message.revision.high)))
                        return "revision: integer|Long expected";
                if (message.part != null && $Object.hasOwnProperty.call(message, "part"))
                    if (!$util.isInteger(message.part))
                        return "part: integer expected";
                if (message.last != null && $Object.hasOwnProperty.call(message, "last"))
                    if (typeof message.last !== "boolean")
                        return "last: boolean expected";
                if (message.groups != null && $Object.hasOwnProperty.call(message, "groups")) {
                    if (!$Array.isArray(message.groups))
                        return "groups: array expected";
                    for (let i = 0; i < message.groups.length; ++i) {
                        let error = $root.objectgroup.v1.ObjectGroupInfo.verify(message.groups[i], _depth + 1);
                        if (error)
                            return "groups." + error;
                    }
                }
                if (message.memberships != null && $Object.hasOwnProperty.call(message, "memberships")) {
                    if (!$Array.isArray(message.memberships))
                        return "memberships: array expected";
                    for (let i = 0; i < message.memberships.length; ++i) {
                        let error = $root.objectgroup.v1.ObjectGroupMembers.verify(message.memberships[i], _depth + 1);
                        if (error)
                            return "memberships." + error;
                    }
                }
                return null;
            };

            /**
             * Creates an ObjectGroupsSnapshot message from a plain object. Also converts values to their respective internal types.
             * @function fromObject
             * @memberof objectgroup.v1.ObjectGroupsSnapshot
             * @static
             * @param {Object.<string,*>} object Plain object
             * @returns {objectgroup.v1.ObjectGroupsSnapshot} ObjectGroupsSnapshot
             */
            ObjectGroupsSnapshot.fromObject = function (object, _depth) {
                if (object instanceof $root.objectgroup.v1.ObjectGroupsSnapshot)
                    return object;
                if (!$util.isObject(object))
                    throw $TypeError(".objectgroup.v1.ObjectGroupsSnapshot: object expected");
                if (_depth === $undefined)
                    _depth = 0;
                if (_depth > $util.recursionLimit)
                    throw $Error("max depth exceeded");
                let message = new $root.objectgroup.v1.ObjectGroupsSnapshot();
                if (object.revision != null)
                    if (typeof object.revision === "object" ? object.revision.low || object.revision.high : $Number(object.revision) !== 0)
                        if ($util.Long)
                            message.revision = $util.Long.fromValue(object.revision, false);
                        else if (typeof object.revision === "string")
                            message.revision = $parseInt(object.revision, 10);
                        else if (typeof object.revision === "number")
                            message.revision = object.revision;
                        else if (typeof object.revision === "object")
                            message.revision = new $util.LongBits(object.revision.low >>> 0, object.revision.high >>> 0).toNumber();
                if (object.part != null)
                    if ($Number(object.part) !== 0)
                        message.part = object.part | 0;
                if (object.last != null)
                    if (object.last)
                        message.last = $Boolean(object.last);
                if (object.groups) {
                    if (!$Array.isArray(object.groups))
                        throw $TypeError(".objectgroup.v1.ObjectGroupsSnapshot.groups: array expected");
                    message.groups = $Array(object.groups.length);
                    for (let i = 0; i < object.groups.length; ++i) {
                        if (!$util.isObject(object.groups[i]))
                            throw $TypeError(".objectgroup.v1.ObjectGroupsSnapshot.groups: object expected");
                        message.groups[i] = $root.objectgroup.v1.ObjectGroupInfo.fromObject(object.groups[i], _depth + 1);
                    }
                }
                if (object.memberships) {
                    if (!$Array.isArray(object.memberships))
                        throw $TypeError(".objectgroup.v1.ObjectGroupsSnapshot.memberships: array expected");
                    message.memberships = $Array(object.memberships.length);
                    for (let i = 0; i < object.memberships.length; ++i) {
                        if (!$util.isObject(object.memberships[i]))
                            throw $TypeError(".objectgroup.v1.ObjectGroupsSnapshot.memberships: object expected");
                        message.memberships[i] = $root.objectgroup.v1.ObjectGroupMembers.fromObject(object.memberships[i], _depth + 1);
                    }
                }
                return message;
            };

            /**
             * Creates a plain object from an ObjectGroupsSnapshot message. Also converts values to other types if specified.
             * @function toObject
             * @memberof objectgroup.v1.ObjectGroupsSnapshot
             * @static
             * @param {objectgroup.v1.ObjectGroupsSnapshot} message ObjectGroupsSnapshot
             * @param {$protobuf.IConversionOptions} [options] Conversion options
             * @returns {Object.<string,*>} Plain object
             */
            ObjectGroupsSnapshot.toObject = function (message, options, _depth) {
                if (!options)
                    options = {};
                if (_depth === $undefined)
                    _depth = 0;
                if (_depth > $util.recursionLimit)
                    throw $Error("max depth exceeded");
                let object = {};
                if (options.arrays || options.defaults) {
                    object.groups = [];
                    object.memberships = [];
                }
                if (options.defaults) {
                    if ($util.Long) {
                        let long = new $util.Long(0, 0, false);
                        object.revision = options.longs === $String ? long.toString() : options.longs === $Number ? long.toNumber() : typeof $BigInt !== "undefined" && options.longs === $BigInt ? long.toBigInt() : long;
                    } else
                        object.revision = options.longs === $String ? "0" : typeof $BigInt !== "undefined" && options.longs === $BigInt ? $BigInt("0") : 0;
                    object.part = 0;
                    object.last = false;
                }
                if (message.revision != null && $Object.hasOwnProperty.call(message, "revision"))
                    if (typeof $BigInt !== "undefined" && options.longs === $BigInt)
                        object.revision = typeof message.revision === "number" ? $BigInt(message.revision) : $util.Long.fromBits(message.revision.low >>> 0, message.revision.high >>> 0, false).toBigInt();
                    else if (typeof message.revision === "number")
                        object.revision = options.longs === $String ? $String(message.revision) : message.revision;
                    else
                        object.revision = options.longs === $String ? $util.Long.prototype.toString.call(message.revision) : options.longs === $Number ? new $util.LongBits(message.revision.low >>> 0, message.revision.high >>> 0).toNumber() : message.revision;
                if (message.part != null && $Object.hasOwnProperty.call(message, "part"))
                    object.part = message.part;
                if (message.last != null && $Object.hasOwnProperty.call(message, "last"))
                    object.last = message.last;
                if (message.groups && message.groups.length) {
                    object.groups = $Array(message.groups.length);
                    for (let j = 0; j < message.groups.length; ++j)
                        object.groups[j] = $root.objectgroup.v1.ObjectGroupInfo.toObject(message.groups[j], options, _depth + 1);
                }
                if (message.memberships && message.memberships.length) {
                    object.memberships = $Array(message.memberships.length);
                    for (let j = 0; j < message.memberships.length; ++j)
                        object.memberships[j] = $root.objectgroup.v1.ObjectGroupMembers.toObject(message.memberships[j], options, _depth + 1);
                }
                return object;
            };

            /**
             * Converts this ObjectGroupsSnapshot to JSON.
             * @function toJSON
             * @memberof objectgroup.v1.ObjectGroupsSnapshot
             * @instance
             * @returns {Object.<string,*>} JSON object
             */
            ObjectGroupsSnapshot.prototype.toJSON = function() {
                return ObjectGroupsSnapshot.toObject(this, $protobuf.util.toJSONOptions);
            };

            /**
             * Gets the type url for ObjectGroupsSnapshot
             * @function getTypeUrl
             * @memberof objectgroup.v1.ObjectGroupsSnapshot
             * @static
             * @param {string} [prefix] Custom type url prefix, defaults to `"type.googleapis.com"`
             * @returns {string} The type url
             */
            ObjectGroupsSnapshot.getTypeUrl = function(prefix) {
                if (prefix === $undefined)
                    prefix = "type.googleapis.com";
                return prefix + "/objectgroup.v1.ObjectGroupsSnapshot";
            };

            return ObjectGroupsSnapshot;
        })();

        v1.ObjectGroupMembership = (function() {

            /**
             * Properties of an ObjectGroupMembership.
             * @typedef {Object} objectgroup.v1.ObjectGroupMembership.$Properties
             * @property {string|null} [objectId] ObjectGroupMembership objectId
             * @property {string|null} [key] ObjectGroupMembership key
             * @property {Array.<Uint8Array>} [$unknowns] Unknown fields preserved while decoding when enabled
             */

            /**
             * Properties of an ObjectGroupMembership.
             * @memberof objectgroup.v1
             * @interface IObjectGroupMembership
             * @augments objectgroup.v1.ObjectGroupMembership.$Properties
             * @deprecated Use objectgroup.v1.ObjectGroupMembership.$Properties instead.
             */

            /**
             * Shape of an ObjectGroupMembership.
             * @typedef {objectgroup.v1.ObjectGroupMembership.$Properties} objectgroup.v1.ObjectGroupMembership.$Shape
             */

            /**
             * Constructs a new ObjectGroupMembership.
             * @memberof objectgroup.v1
             * @classdesc Represents an ObjectGroupMembership.
             * @constructor
             * @param {objectgroup.v1.ObjectGroupMembership.$Properties=} [properties] Properties to set
             * @property {Array.<Uint8Array>} [$unknowns] Unknown fields preserved while decoding when enabled
             */
            const ObjectGroupMembership = function (properties) {
                if (properties)
                    for (let keys = $Object.keys(properties), i = 0; i < keys.length; ++i)
                        if (properties[keys[i]] != null && keys[i] !== "__proto__")
                            this[keys[i]] = properties[keys[i]];
            };

            /**
             * ObjectGroupMembership objectId.
             * @member {string} objectId
             * @memberof objectgroup.v1.ObjectGroupMembership
             * @instance
             */
            ObjectGroupMembership.prototype.objectId = "";

            /**
             * ObjectGroupMembership key.
             * @member {string} key
             * @memberof objectgroup.v1.ObjectGroupMembership
             * @instance
             */
            ObjectGroupMembership.prototype.key = "";

            /**
             * Creates a new ObjectGroupMembership instance using the specified properties.
             * @function create
             * @memberof objectgroup.v1.ObjectGroupMembership
             * @static
             * @param {objectgroup.v1.ObjectGroupMembership.$Properties=} [properties] Properties to set
             * @returns {objectgroup.v1.ObjectGroupMembership} ObjectGroupMembership instance
             * @type {{
             *   (properties: objectgroup.v1.ObjectGroupMembership.$Shape): objectgroup.v1.ObjectGroupMembership & objectgroup.v1.ObjectGroupMembership.$Shape;
             *   (properties?: objectgroup.v1.ObjectGroupMembership.$Properties): objectgroup.v1.ObjectGroupMembership;
             * }}
             */
            ObjectGroupMembership.create = function(properties) {
                return new ObjectGroupMembership(properties);
            };

            /**
             * Encodes the specified ObjectGroupMembership message. Does not implicitly {@link objectgroup.v1.ObjectGroupMembership.verify|verify} messages.
             * @function encode
             * @memberof objectgroup.v1.ObjectGroupMembership
             * @static
             * @param {objectgroup.v1.ObjectGroupMembership.$Properties} message ObjectGroupMembership message or plain object to encode
             * @param {$protobuf.Writer} [writer] Writer to encode to
             * @returns {$protobuf.Writer} Writer
             */
            ObjectGroupMembership.encode = function (message, writer, _depth) {
                if (!writer)
                    writer = $Writer.create();
                if (_depth === $undefined)
                    _depth = 0;
                if (_depth > $util.recursionLimit)
                    throw $Error("max depth exceeded");
                if (message.objectId != null && $Object.hasOwnProperty.call(message, "objectId") && message.objectId !== "")
                    writer.uint32(/* id 1, wireType 2 =*/10).string(message.objectId);
                if (message.key != null && $Object.hasOwnProperty.call(message, "key") && message.key !== "")
                    writer.uint32(/* id 2, wireType 2 =*/18).string(message.key);
                if (message.$unknowns != null && $Object.hasOwnProperty.call(message, "$unknowns"))
                    for (let i = 0; i < message.$unknowns.length; ++i)
                        writer.raw(message.$unknowns[i]);
                return writer;
            };

            /**
             * Encodes the specified ObjectGroupMembership message, length delimited. Does not implicitly {@link objectgroup.v1.ObjectGroupMembership.verify|verify} messages.
             * @function encodeDelimited
             * @memberof objectgroup.v1.ObjectGroupMembership
             * @static
             * @param {objectgroup.v1.ObjectGroupMembership.$Properties} message ObjectGroupMembership message or plain object to encode
             * @param {$protobuf.Writer} [writer] Writer to encode to
             * @returns {$protobuf.Writer} Writer
             */
            ObjectGroupMembership.encodeDelimited = function(message, writer) {
                return this.encode(message, writer && writer.len ? writer.fork() : writer).ldelim();
            };

            /**
             * Decodes an ObjectGroupMembership message from the specified reader or buffer.
             * @function decode
             * @memberof objectgroup.v1.ObjectGroupMembership
             * @static
             * @param {$protobuf.Reader|Uint8Array} reader Reader or buffer to decode from
             * @param {number} [length] Message length if known beforehand
             * @returns {objectgroup.v1.ObjectGroupMembership & objectgroup.v1.ObjectGroupMembership.$Shape} ObjectGroupMembership
             * @throws {Error} If the payload is not a reader or valid buffer
             * @throws {$protobuf.util.ProtocolError} If required fields are missing
             */
            ObjectGroupMembership.decode = function (reader, length, _end, _depth, _target) {
                if (!(reader instanceof $Reader))
                    reader = $Reader.create(reader);
                if (_depth === $undefined)
                    _depth = 0;
                if (_depth > $Reader.recursionLimit)
                    throw $Error("max depth exceeded");
                let end = length === $undefined ? reader.len : reader.pos + length, message = _target || new $root.objectgroup.v1.ObjectGroupMembership(), value;
                while (reader.pos < end) {
                    let start = reader.pos;
                    let tag = reader.tag();
                    if (tag === _end) {
                        _end = $undefined;
                        break;
                    }
                    let wireType = tag & 7;
                    switch (tag >>>= 3) {
                    case 1: {
                            if (wireType !== 2)
                                break;
                            if ((value = reader.stringVerify()).length)
                                message.objectId = value;
                            else
                                delete message.objectId;
                            continue;
                        }
                    case 2: {
                            if (wireType !== 2)
                                break;
                            if ((value = reader.stringVerify()).length)
                                message.key = value;
                            else
                                delete message.key;
                            continue;
                        }
                    }
                    reader.skipType(wireType, _depth, tag);
                    if (!reader.discardUnknown) {
                        $util.makeProp(message, "$unknowns", false);
                        (message.$unknowns || (message.$unknowns = [])).push(reader.raw(start, reader.pos));
                    }
                }
                if (_end !== $undefined)
                    throw $Error("missing end group");
                return message;
            };

            /**
             * Decodes an ObjectGroupMembership message from the specified reader or buffer, length delimited.
             * @function decodeDelimited
             * @memberof objectgroup.v1.ObjectGroupMembership
             * @static
             * @param {$protobuf.Reader|Uint8Array} reader Reader or buffer to decode from
             * @returns {objectgroup.v1.ObjectGroupMembership & objectgroup.v1.ObjectGroupMembership.$Shape} ObjectGroupMembership
             * @throws {Error} If the payload is not a reader or valid buffer
             * @throws {$protobuf.util.ProtocolError} If required fields are missing
             */
            ObjectGroupMembership.decodeDelimited = function(reader) {
                if (!(reader instanceof $Reader))
                    reader = new $Reader(reader);
                return this.decode(reader, reader.uint32());
            };

            /**
             * Verifies an ObjectGroupMembership message.
             * @function verify
             * @memberof objectgroup.v1.ObjectGroupMembership
             * @static
             * @param {Object.<string,*>} message Plain object to verify
             * @returns {string|null} `null` if valid, otherwise the reason why it is not
             */
            ObjectGroupMembership.verify = function (message, _depth) {
                if (typeof message !== "object" || message === null)
                    return "object expected";
                if (_depth === $undefined)
                    _depth = 0;
                if (_depth > $util.recursionLimit)
                    return "max depth exceeded";
                if (message.objectId != null && $Object.hasOwnProperty.call(message, "objectId"))
                    if (!$util.isString(message.objectId))
                        return "objectId: string expected";
                if (message.key != null && $Object.hasOwnProperty.call(message, "key"))
                    if (!$util.isString(message.key))
                        return "key: string expected";
                return null;
            };

            /**
             * Creates an ObjectGroupMembership message from a plain object. Also converts values to their respective internal types.
             * @function fromObject
             * @memberof objectgroup.v1.ObjectGroupMembership
             * @static
             * @param {Object.<string,*>} object Plain object
             * @returns {objectgroup.v1.ObjectGroupMembership} ObjectGroupMembership
             */
            ObjectGroupMembership.fromObject = function (object, _depth) {
                if (object instanceof $root.objectgroup.v1.ObjectGroupMembership)
                    return object;
                if (!$util.isObject(object))
                    throw $TypeError(".objectgroup.v1.ObjectGroupMembership: object expected");
                if (_depth === $undefined)
                    _depth = 0;
                if (_depth > $util.recursionLimit)
                    throw $Error("max depth exceeded");
                let message = new $root.objectgroup.v1.ObjectGroupMembership();
                if (object.objectId != null)
                    if (typeof object.objectId !== "string" || object.objectId.length)
                        message.objectId = $String(object.objectId);
                if (object.key != null)
                    if (typeof object.key !== "string" || object.key.length)
                        message.key = $String(object.key);
                return message;
            };

            /**
             * Creates a plain object from an ObjectGroupMembership message. Also converts values to other types if specified.
             * @function toObject
             * @memberof objectgroup.v1.ObjectGroupMembership
             * @static
             * @param {objectgroup.v1.ObjectGroupMembership} message ObjectGroupMembership
             * @param {$protobuf.IConversionOptions} [options] Conversion options
             * @returns {Object.<string,*>} Plain object
             */
            ObjectGroupMembership.toObject = function (message, options, _depth) {
                if (!options)
                    options = {};
                if (_depth === $undefined)
                    _depth = 0;
                if (_depth > $util.recursionLimit)
                    throw $Error("max depth exceeded");
                let object = {};
                if (options.defaults) {
                    object.objectId = "";
                    object.key = "";
                }
                if (message.objectId != null && $Object.hasOwnProperty.call(message, "objectId"))
                    object.objectId = message.objectId;
                if (message.key != null && $Object.hasOwnProperty.call(message, "key"))
                    object.key = message.key;
                return object;
            };

            /**
             * Converts this ObjectGroupMembership to JSON.
             * @function toJSON
             * @memberof objectgroup.v1.ObjectGroupMembership
             * @instance
             * @returns {Object.<string,*>} JSON object
             */
            ObjectGroupMembership.prototype.toJSON = function() {
                return ObjectGroupMembership.toObject(this, $protobuf.util.toJSONOptions);
            };

            /**
             * Gets the type url for ObjectGroupMembership
             * @function getTypeUrl
             * @memberof objectgroup.v1.ObjectGroupMembership
             * @static
             * @param {string} [prefix] Custom type url prefix, defaults to `"type.googleapis.com"`
             * @returns {string} The type url
             */
            ObjectGroupMembership.getTypeUrl = function(prefix) {
                if (prefix === $undefined)
                    prefix = "type.googleapis.com";
                return prefix + "/objectgroup.v1.ObjectGroupMembership";
            };

            return ObjectGroupMembership;
        })();

        v1.ObjectGroupOperation = (function() {

            /**
             * Properties of an ObjectGroupOperation.
             * @typedef {Object} objectgroup.v1.ObjectGroupOperation.$Properties
             * @property {objectgroup.v1.ObjectGroupInfo.$Properties|null} [group] ObjectGroupOperation group
             * @property {string|null} [emptied] ObjectGroupOperation emptied
             * @property {objectgroup.v1.ObjectGroupMembership.$Properties|null} [joined] ObjectGroupOperation joined
             * @property {objectgroup.v1.ObjectGroupMembership.$Properties|null} [left] ObjectGroupOperation left
             * @property {string|null} [groupRemoved] ObjectGroupOperation groupRemoved
             * @property {objectgroup.v1.ObjectGroupMembers.$Properties|null} [members] ObjectGroupOperation members
             * @property {"group"|"emptied"|"joined"|"left"|"groupRemoved"|"members"} [operation] ObjectGroupOperation operation
             * @property {Array.<Uint8Array>} [$unknowns] Unknown fields preserved while decoding when enabled
             */

            /**
             * Properties of an ObjectGroupOperation.
             * @memberof objectgroup.v1
             * @interface IObjectGroupOperation
             * @augments objectgroup.v1.ObjectGroupOperation.$Properties
             * @deprecated Use objectgroup.v1.ObjectGroupOperation.$Properties instead.
             */

            /**
             * Narrowed shape of an ObjectGroupOperation.
             * @typedef {{
             *   group?: objectgroup.v1.ObjectGroupInfo.$Shape|null;
             *   emptied?: string|null;
             *   joined?: objectgroup.v1.ObjectGroupMembership.$Shape|null;
             *   left?: objectgroup.v1.ObjectGroupMembership.$Shape|null;
             *   groupRemoved?: string|null;
             *   members?: objectgroup.v1.ObjectGroupMembers.$Shape|null;
             *   $unknowns?: Array.<Uint8Array>;
             * } & (
             *   ({ operation?: undefined; group?: null; emptied?: null; joined?: null; left?: null; groupRemoved?: null; members?: null }|{ operation?: "group"; group: objectgroup.v1.ObjectGroupInfo.$Shape; emptied?: null; joined?: null; left?: null; groupRemoved?: null; members?: null }|{ operation?: "emptied"; group?: null; emptied: string; joined?: null; left?: null; groupRemoved?: null; members?: null }|{ operation?: "joined"; group?: null; emptied?: null; joined: objectgroup.v1.ObjectGroupMembership.$Shape; left?: null; groupRemoved?: null; members?: null }|{ operation?: "left"; group?: null; emptied?: null; joined?: null; left: objectgroup.v1.ObjectGroupMembership.$Shape; groupRemoved?: null; members?: null }|{ operation?: "groupRemoved"; group?: null; emptied?: null; joined?: null; left?: null; groupRemoved: string; members?: null }|{ operation?: "members"; group?: null; emptied?: null; joined?: null; left?: null; groupRemoved?: null; members: objectgroup.v1.ObjectGroupMembers.$Shape })
             * )} objectgroup.v1.ObjectGroupOperation.$Shape
             */

            /**
             * Constructs a new ObjectGroupOperation.
             * @memberof objectgroup.v1
             * @classdesc Represents an ObjectGroupOperation.
             * @constructor
             * @param {objectgroup.v1.ObjectGroupOperation.$Properties=} [properties] Properties to set
             * @property {Array.<Uint8Array>} [$unknowns] Unknown fields preserved while decoding when enabled
             */
            const ObjectGroupOperation = function (properties) {
                if (properties)
                    for (let keys = $Object.keys(properties), i = 0; i < keys.length; ++i)
                        if (properties[keys[i]] != null && keys[i] !== "__proto__")
                            this[keys[i]] = properties[keys[i]];
            };

            /**
             * ObjectGroupOperation group.
             * @member {objectgroup.v1.ObjectGroupInfo.$Properties|null|undefined} group
             * @memberof objectgroup.v1.ObjectGroupOperation
             * @instance
             */
            ObjectGroupOperation.prototype.group = null;

            /**
             * ObjectGroupOperation emptied.
             * @member {string|null|undefined} emptied
             * @memberof objectgroup.v1.ObjectGroupOperation
             * @instance
             */
            ObjectGroupOperation.prototype.emptied = null;

            /**
             * ObjectGroupOperation joined.
             * @member {objectgroup.v1.ObjectGroupMembership.$Properties|null|undefined} joined
             * @memberof objectgroup.v1.ObjectGroupOperation
             * @instance
             */
            ObjectGroupOperation.prototype.joined = null;

            /**
             * ObjectGroupOperation left.
             * @member {objectgroup.v1.ObjectGroupMembership.$Properties|null|undefined} left
             * @memberof objectgroup.v1.ObjectGroupOperation
             * @instance
             */
            ObjectGroupOperation.prototype.left = null;

            /**
             * ObjectGroupOperation groupRemoved.
             * @member {string|null|undefined} groupRemoved
             * @memberof objectgroup.v1.ObjectGroupOperation
             * @instance
             */
            ObjectGroupOperation.prototype.groupRemoved = null;

            /**
             * ObjectGroupOperation members.
             * @member {objectgroup.v1.ObjectGroupMembers.$Properties|null|undefined} members
             * @memberof objectgroup.v1.ObjectGroupOperation
             * @instance
             */
            ObjectGroupOperation.prototype.members = null;

            // OneOf field names bound to virtual getters and setters
            let $oneOfFields;

            /**
             * ObjectGroupOperation operation.
             * @member {"group"|"emptied"|"joined"|"left"|"groupRemoved"|"members"|undefined} operation
             * @memberof objectgroup.v1.ObjectGroupOperation
             * @instance
             */
            $Object.defineProperty(ObjectGroupOperation.prototype, "operation", {
                get: $util.oneOfGetter($oneOfFields = ["group", "emptied", "joined", "left", "groupRemoved", "members"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            /**
             * Creates a new ObjectGroupOperation instance using the specified properties.
             * @function create
             * @memberof objectgroup.v1.ObjectGroupOperation
             * @static
             * @param {objectgroup.v1.ObjectGroupOperation.$Properties=} [properties] Properties to set
             * @returns {objectgroup.v1.ObjectGroupOperation} ObjectGroupOperation instance
             * @type {{
             *   (properties: objectgroup.v1.ObjectGroupOperation.$Shape): objectgroup.v1.ObjectGroupOperation & objectgroup.v1.ObjectGroupOperation.$Shape;
             *   (properties?: objectgroup.v1.ObjectGroupOperation.$Properties): objectgroup.v1.ObjectGroupOperation;
             * }}
             */
            ObjectGroupOperation.create = function(properties) {
                return new ObjectGroupOperation(properties);
            };

            /**
             * Encodes the specified ObjectGroupOperation message. Does not implicitly {@link objectgroup.v1.ObjectGroupOperation.verify|verify} messages.
             * @function encode
             * @memberof objectgroup.v1.ObjectGroupOperation
             * @static
             * @param {objectgroup.v1.ObjectGroupOperation.$Properties} message ObjectGroupOperation message or plain object to encode
             * @param {$protobuf.Writer} [writer] Writer to encode to
             * @returns {$protobuf.Writer} Writer
             */
            ObjectGroupOperation.encode = function (message, writer, _depth) {
                if (!writer)
                    writer = $Writer.create();
                if (_depth === $undefined)
                    _depth = 0;
                if (_depth > $util.recursionLimit)
                    throw $Error("max depth exceeded");
                if (message.group != null && $Object.hasOwnProperty.call(message, "group"))
                    $root.objectgroup.v1.ObjectGroupInfo.encode(message.group, writer.uint32(/* id 1, wireType 2 =*/10).fork(), _depth + 1).ldelim();
                if (message.emptied != null && $Object.hasOwnProperty.call(message, "emptied"))
                    writer.uint32(/* id 2, wireType 2 =*/18).string(message.emptied);
                if (message.joined != null && $Object.hasOwnProperty.call(message, "joined"))
                    $root.objectgroup.v1.ObjectGroupMembership.encode(message.joined, writer.uint32(/* id 3, wireType 2 =*/26).fork(), _depth + 1).ldelim();
                if (message.left != null && $Object.hasOwnProperty.call(message, "left"))
                    $root.objectgroup.v1.ObjectGroupMembership.encode(message.left, writer.uint32(/* id 4, wireType 2 =*/34).fork(), _depth + 1).ldelim();
                if (message.groupRemoved != null && $Object.hasOwnProperty.call(message, "groupRemoved"))
                    writer.uint32(/* id 5, wireType 2 =*/42).string(message.groupRemoved);
                if (message.members != null && $Object.hasOwnProperty.call(message, "members"))
                    $root.objectgroup.v1.ObjectGroupMembers.encode(message.members, writer.uint32(/* id 6, wireType 2 =*/50).fork(), _depth + 1).ldelim();
                if (message.$unknowns != null && $Object.hasOwnProperty.call(message, "$unknowns"))
                    for (let i = 0; i < message.$unknowns.length; ++i)
                        writer.raw(message.$unknowns[i]);
                return writer;
            };

            /**
             * Encodes the specified ObjectGroupOperation message, length delimited. Does not implicitly {@link objectgroup.v1.ObjectGroupOperation.verify|verify} messages.
             * @function encodeDelimited
             * @memberof objectgroup.v1.ObjectGroupOperation
             * @static
             * @param {objectgroup.v1.ObjectGroupOperation.$Properties} message ObjectGroupOperation message or plain object to encode
             * @param {$protobuf.Writer} [writer] Writer to encode to
             * @returns {$protobuf.Writer} Writer
             */
            ObjectGroupOperation.encodeDelimited = function(message, writer) {
                return this.encode(message, writer && writer.len ? writer.fork() : writer).ldelim();
            };

            /**
             * Decodes an ObjectGroupOperation message from the specified reader or buffer.
             * @function decode
             * @memberof objectgroup.v1.ObjectGroupOperation
             * @static
             * @param {$protobuf.Reader|Uint8Array} reader Reader or buffer to decode from
             * @param {number} [length] Message length if known beforehand
             * @returns {objectgroup.v1.ObjectGroupOperation & objectgroup.v1.ObjectGroupOperation.$Shape} ObjectGroupOperation
             * @throws {Error} If the payload is not a reader or valid buffer
             * @throws {$protobuf.util.ProtocolError} If required fields are missing
             */
            ObjectGroupOperation.decode = function (reader, length, _end, _depth, _target) {
                if (!(reader instanceof $Reader))
                    reader = $Reader.create(reader);
                if (_depth === $undefined)
                    _depth = 0;
                if (_depth > $Reader.recursionLimit)
                    throw $Error("max depth exceeded");
                let end = length === $undefined ? reader.len : reader.pos + length, message = _target || new $root.objectgroup.v1.ObjectGroupOperation();
                while (reader.pos < end) {
                    let start = reader.pos;
                    let tag = reader.tag();
                    if (tag === _end) {
                        _end = $undefined;
                        break;
                    }
                    let wireType = tag & 7;
                    switch (tag >>>= 3) {
                    case 1: {
                            if (wireType !== 2)
                                break;
                            message.group = $root.objectgroup.v1.ObjectGroupInfo.decode(reader, reader.uint32(), $undefined, _depth + 1, message.group);
                            message.operation = "group";
                            continue;
                        }
                    case 2: {
                            if (wireType !== 2)
                                break;
                            message.emptied = reader.stringVerify();
                            message.operation = "emptied";
                            continue;
                        }
                    case 3: {
                            if (wireType !== 2)
                                break;
                            message.joined = $root.objectgroup.v1.ObjectGroupMembership.decode(reader, reader.uint32(), $undefined, _depth + 1, message.joined);
                            message.operation = "joined";
                            continue;
                        }
                    case 4: {
                            if (wireType !== 2)
                                break;
                            message.left = $root.objectgroup.v1.ObjectGroupMembership.decode(reader, reader.uint32(), $undefined, _depth + 1, message.left);
                            message.operation = "left";
                            continue;
                        }
                    case 5: {
                            if (wireType !== 2)
                                break;
                            message.groupRemoved = reader.stringVerify();
                            message.operation = "groupRemoved";
                            continue;
                        }
                    case 6: {
                            if (wireType !== 2)
                                break;
                            message.members = $root.objectgroup.v1.ObjectGroupMembers.decode(reader, reader.uint32(), $undefined, _depth + 1, message.members);
                            message.operation = "members";
                            continue;
                        }
                    }
                    reader.skipType(wireType, _depth, tag);
                    if (!reader.discardUnknown) {
                        $util.makeProp(message, "$unknowns", false);
                        (message.$unknowns || (message.$unknowns = [])).push(reader.raw(start, reader.pos));
                    }
                }
                if (_end !== $undefined)
                    throw $Error("missing end group");
                return message;
            };

            /**
             * Decodes an ObjectGroupOperation message from the specified reader or buffer, length delimited.
             * @function decodeDelimited
             * @memberof objectgroup.v1.ObjectGroupOperation
             * @static
             * @param {$protobuf.Reader|Uint8Array} reader Reader or buffer to decode from
             * @returns {objectgroup.v1.ObjectGroupOperation & objectgroup.v1.ObjectGroupOperation.$Shape} ObjectGroupOperation
             * @throws {Error} If the payload is not a reader or valid buffer
             * @throws {$protobuf.util.ProtocolError} If required fields are missing
             */
            ObjectGroupOperation.decodeDelimited = function(reader) {
                if (!(reader instanceof $Reader))
                    reader = new $Reader(reader);
                return this.decode(reader, reader.uint32());
            };

            /**
             * Verifies an ObjectGroupOperation message.
             * @function verify
             * @memberof objectgroup.v1.ObjectGroupOperation
             * @static
             * @param {Object.<string,*>} message Plain object to verify
             * @returns {string|null} `null` if valid, otherwise the reason why it is not
             */
            ObjectGroupOperation.verify = function (message, _depth) {
                if (typeof message !== "object" || message === null)
                    return "object expected";
                if (_depth === $undefined)
                    _depth = 0;
                if (_depth > $util.recursionLimit)
                    return "max depth exceeded";
                let properties = {};
                if (message.group != null && $Object.hasOwnProperty.call(message, "group")) {
                    properties.operation = 1;
                    {
                        let error = $root.objectgroup.v1.ObjectGroupInfo.verify(message.group, _depth + 1);
                        if (error)
                            return "group." + error;
                    }
                }
                if (message.emptied != null && $Object.hasOwnProperty.call(message, "emptied")) {
                    if (properties.operation === 1)
                        return "operation: multiple values";
                    properties.operation = 1;
                    if (!$util.isString(message.emptied))
                        return "emptied: string expected";
                }
                if (message.joined != null && $Object.hasOwnProperty.call(message, "joined")) {
                    if (properties.operation === 1)
                        return "operation: multiple values";
                    properties.operation = 1;
                    {
                        let error = $root.objectgroup.v1.ObjectGroupMembership.verify(message.joined, _depth + 1);
                        if (error)
                            return "joined." + error;
                    }
                }
                if (message.left != null && $Object.hasOwnProperty.call(message, "left")) {
                    if (properties.operation === 1)
                        return "operation: multiple values";
                    properties.operation = 1;
                    {
                        let error = $root.objectgroup.v1.ObjectGroupMembership.verify(message.left, _depth + 1);
                        if (error)
                            return "left." + error;
                    }
                }
                if (message.groupRemoved != null && $Object.hasOwnProperty.call(message, "groupRemoved")) {
                    if (properties.operation === 1)
                        return "operation: multiple values";
                    properties.operation = 1;
                    if (!$util.isString(message.groupRemoved))
                        return "groupRemoved: string expected";
                }
                if (message.members != null && $Object.hasOwnProperty.call(message, "members")) {
                    if (properties.operation === 1)
                        return "operation: multiple values";
                    properties.operation = 1;
                    {
                        let error = $root.objectgroup.v1.ObjectGroupMembers.verify(message.members, _depth + 1);
                        if (error)
                            return "members." + error;
                    }
                }
                return null;
            };

            /**
             * Creates an ObjectGroupOperation message from a plain object. Also converts values to their respective internal types.
             * @function fromObject
             * @memberof objectgroup.v1.ObjectGroupOperation
             * @static
             * @param {Object.<string,*>} object Plain object
             * @returns {objectgroup.v1.ObjectGroupOperation} ObjectGroupOperation
             */
            ObjectGroupOperation.fromObject = function (object, _depth) {
                if (object instanceof $root.objectgroup.v1.ObjectGroupOperation)
                    return object;
                if (!$util.isObject(object))
                    throw $TypeError(".objectgroup.v1.ObjectGroupOperation: object expected");
                if (_depth === $undefined)
                    _depth = 0;
                if (_depth > $util.recursionLimit)
                    throw $Error("max depth exceeded");
                let message = new $root.objectgroup.v1.ObjectGroupOperation();
                if (object.group != null) {
                    if (!$util.isObject(object.group))
                        throw $TypeError(".objectgroup.v1.ObjectGroupOperation.group: object expected");
                    message.group = $root.objectgroup.v1.ObjectGroupInfo.fromObject(object.group, _depth + 1);
                }
                if (object.emptied != null)
                    message.emptied = $String(object.emptied);
                if (object.joined != null) {
                    if (!$util.isObject(object.joined))
                        throw $TypeError(".objectgroup.v1.ObjectGroupOperation.joined: object expected");
                    message.joined = $root.objectgroup.v1.ObjectGroupMembership.fromObject(object.joined, _depth + 1);
                }
                if (object.left != null) {
                    if (!$util.isObject(object.left))
                        throw $TypeError(".objectgroup.v1.ObjectGroupOperation.left: object expected");
                    message.left = $root.objectgroup.v1.ObjectGroupMembership.fromObject(object.left, _depth + 1);
                }
                if (object.groupRemoved != null)
                    message.groupRemoved = $String(object.groupRemoved);
                if (object.members != null) {
                    if (!$util.isObject(object.members))
                        throw $TypeError(".objectgroup.v1.ObjectGroupOperation.members: object expected");
                    message.members = $root.objectgroup.v1.ObjectGroupMembers.fromObject(object.members, _depth + 1);
                }
                return message;
            };

            /**
             * Creates a plain object from an ObjectGroupOperation message. Also converts values to other types if specified.
             * @function toObject
             * @memberof objectgroup.v1.ObjectGroupOperation
             * @static
             * @param {objectgroup.v1.ObjectGroupOperation} message ObjectGroupOperation
             * @param {$protobuf.IConversionOptions} [options] Conversion options
             * @returns {Object.<string,*>} Plain object
             */
            ObjectGroupOperation.toObject = function (message, options, _depth) {
                if (!options)
                    options = {};
                if (_depth === $undefined)
                    _depth = 0;
                if (_depth > $util.recursionLimit)
                    throw $Error("max depth exceeded");
                let object = {};
                if (message.group != null && $Object.hasOwnProperty.call(message, "group")) {
                    object.group = $root.objectgroup.v1.ObjectGroupInfo.toObject(message.group, options, _depth + 1);
                    if (options.oneofs)
                        object.operation = "group";
                }
                if (message.emptied != null && $Object.hasOwnProperty.call(message, "emptied")) {
                    object.emptied = message.emptied;
                    if (options.oneofs)
                        object.operation = "emptied";
                }
                if (message.joined != null && $Object.hasOwnProperty.call(message, "joined")) {
                    object.joined = $root.objectgroup.v1.ObjectGroupMembership.toObject(message.joined, options, _depth + 1);
                    if (options.oneofs)
                        object.operation = "joined";
                }
                if (message.left != null && $Object.hasOwnProperty.call(message, "left")) {
                    object.left = $root.objectgroup.v1.ObjectGroupMembership.toObject(message.left, options, _depth + 1);
                    if (options.oneofs)
                        object.operation = "left";
                }
                if (message.groupRemoved != null && $Object.hasOwnProperty.call(message, "groupRemoved")) {
                    object.groupRemoved = message.groupRemoved;
                    if (options.oneofs)
                        object.operation = "groupRemoved";
                }
                if (message.members != null && $Object.hasOwnProperty.call(message, "members")) {
                    object.members = $root.objectgroup.v1.ObjectGroupMembers.toObject(message.members, options, _depth + 1);
                    if (options.oneofs)
                        object.operation = "members";
                }
                return object;
            };

            /**
             * Converts this ObjectGroupOperation to JSON.
             * @function toJSON
             * @memberof objectgroup.v1.ObjectGroupOperation
             * @instance
             * @returns {Object.<string,*>} JSON object
             */
            ObjectGroupOperation.prototype.toJSON = function() {
                return ObjectGroupOperation.toObject(this, $protobuf.util.toJSONOptions);
            };

            /**
             * Gets the type url for ObjectGroupOperation
             * @function getTypeUrl
             * @memberof objectgroup.v1.ObjectGroupOperation
             * @static
             * @param {string} [prefix] Custom type url prefix, defaults to `"type.googleapis.com"`
             * @returns {string} The type url
             */
            ObjectGroupOperation.getTypeUrl = function(prefix) {
                if (prefix === $undefined)
                    prefix = "type.googleapis.com";
                return prefix + "/objectgroup.v1.ObjectGroupOperation";
            };

            return ObjectGroupOperation;
        })();

        v1.ObjectGroupsChanges = (function() {

            /**
             * Properties of an ObjectGroupsChanges.
             * @typedef {Object} objectgroup.v1.ObjectGroupsChanges.$Properties
             * @property {number|Long|null} [revision] ObjectGroupsChanges revision
             * @property {Array.<objectgroup.v1.ObjectGroupOperation.$Properties>|null} [operations] ObjectGroupsChanges operations
             * @property {Array.<Uint8Array>} [$unknowns] Unknown fields preserved while decoding when enabled
             */

            /**
             * Properties of an ObjectGroupsChanges.
             * @memberof objectgroup.v1
             * @interface IObjectGroupsChanges
             * @augments objectgroup.v1.ObjectGroupsChanges.$Properties
             * @deprecated Use objectgroup.v1.ObjectGroupsChanges.$Properties instead.
             */

            /**
             * Shape of an ObjectGroupsChanges.
             * @typedef {{
             *   revision?: number|Long|null;
             *   operations?: Array.<objectgroup.v1.ObjectGroupOperation.$Shape>|null;
             *   $unknowns?: Array.<Uint8Array>;
             * }} objectgroup.v1.ObjectGroupsChanges.$Shape
             */

            /**
             * Constructs a new ObjectGroupsChanges.
             * @memberof objectgroup.v1
             * @classdesc Represents an ObjectGroupsChanges.
             * @constructor
             * @param {objectgroup.v1.ObjectGroupsChanges.$Properties=} [properties] Properties to set
             * @property {Array.<Uint8Array>} [$unknowns] Unknown fields preserved while decoding when enabled
             */
            const ObjectGroupsChanges = function (properties) {
                this.operations = [];
                if (properties)
                    for (let keys = $Object.keys(properties), i = 0; i < keys.length; ++i)
                        if (properties[keys[i]] != null && keys[i] !== "__proto__")
                            this[keys[i]] = properties[keys[i]];
            };

            /**
             * ObjectGroupsChanges revision.
             * @member {number|Long} revision
             * @memberof objectgroup.v1.ObjectGroupsChanges
             * @instance
             */
            ObjectGroupsChanges.prototype.revision = $util.Long ? $util.Long.fromBits(0,0,false) : 0;

            /**
             * ObjectGroupsChanges operations.
             * @member {Array.<objectgroup.v1.ObjectGroupOperation.$Properties>} operations
             * @memberof objectgroup.v1.ObjectGroupsChanges
             * @instance
             */
            ObjectGroupsChanges.prototype.operations = $util.emptyArray;

            /**
             * Creates a new ObjectGroupsChanges instance using the specified properties.
             * @function create
             * @memberof objectgroup.v1.ObjectGroupsChanges
             * @static
             * @param {objectgroup.v1.ObjectGroupsChanges.$Properties=} [properties] Properties to set
             * @returns {objectgroup.v1.ObjectGroupsChanges} ObjectGroupsChanges instance
             * @type {{
             *   (properties: objectgroup.v1.ObjectGroupsChanges.$Shape): objectgroup.v1.ObjectGroupsChanges & objectgroup.v1.ObjectGroupsChanges.$Shape;
             *   (properties?: objectgroup.v1.ObjectGroupsChanges.$Properties): objectgroup.v1.ObjectGroupsChanges;
             * }}
             */
            ObjectGroupsChanges.create = function(properties) {
                return new ObjectGroupsChanges(properties);
            };

            /**
             * Encodes the specified ObjectGroupsChanges message. Does not implicitly {@link objectgroup.v1.ObjectGroupsChanges.verify|verify} messages.
             * @function encode
             * @memberof objectgroup.v1.ObjectGroupsChanges
             * @static
             * @param {objectgroup.v1.ObjectGroupsChanges.$Properties} message ObjectGroupsChanges message or plain object to encode
             * @param {$protobuf.Writer} [writer] Writer to encode to
             * @returns {$protobuf.Writer} Writer
             */
            ObjectGroupsChanges.encode = function (message, writer, _depth) {
                if (!writer)
                    writer = $Writer.create();
                if (_depth === $undefined)
                    _depth = 0;
                if (_depth > $util.recursionLimit)
                    throw $Error("max depth exceeded");
                if (message.revision != null && $Object.hasOwnProperty.call(message, "revision") && (typeof message.revision === "object" ? message.revision.low || message.revision.high : message.revision !== 0))
                    writer.uint32(/* id 2, wireType 0 =*/16).int64(message.revision);
                if (message.operations != null && message.operations.length)
                    for (let i = 0; i < message.operations.length; ++i)
                        $root.objectgroup.v1.ObjectGroupOperation.encode(message.operations[i], writer.uint32(/* id 3, wireType 2 =*/26).fork(), _depth + 1).ldelim();
                if (message.$unknowns != null && $Object.hasOwnProperty.call(message, "$unknowns"))
                    for (let i = 0; i < message.$unknowns.length; ++i)
                        writer.raw(message.$unknowns[i]);
                return writer;
            };

            /**
             * Encodes the specified ObjectGroupsChanges message, length delimited. Does not implicitly {@link objectgroup.v1.ObjectGroupsChanges.verify|verify} messages.
             * @function encodeDelimited
             * @memberof objectgroup.v1.ObjectGroupsChanges
             * @static
             * @param {objectgroup.v1.ObjectGroupsChanges.$Properties} message ObjectGroupsChanges message or plain object to encode
             * @param {$protobuf.Writer} [writer] Writer to encode to
             * @returns {$protobuf.Writer} Writer
             */
            ObjectGroupsChanges.encodeDelimited = function(message, writer) {
                return this.encode(message, writer && writer.len ? writer.fork() : writer).ldelim();
            };

            /**
             * Decodes an ObjectGroupsChanges message from the specified reader or buffer.
             * @function decode
             * @memberof objectgroup.v1.ObjectGroupsChanges
             * @static
             * @param {$protobuf.Reader|Uint8Array} reader Reader or buffer to decode from
             * @param {number} [length] Message length if known beforehand
             * @returns {objectgroup.v1.ObjectGroupsChanges & objectgroup.v1.ObjectGroupsChanges.$Shape} ObjectGroupsChanges
             * @throws {Error} If the payload is not a reader or valid buffer
             * @throws {$protobuf.util.ProtocolError} If required fields are missing
             */
            ObjectGroupsChanges.decode = function (reader, length, _end, _depth, _target) {
                if (!(reader instanceof $Reader))
                    reader = $Reader.create(reader);
                if (_depth === $undefined)
                    _depth = 0;
                if (_depth > $Reader.recursionLimit)
                    throw $Error("max depth exceeded");
                let end = length === $undefined ? reader.len : reader.pos + length, message = _target || new $root.objectgroup.v1.ObjectGroupsChanges(), value;
                while (reader.pos < end) {
                    let start = reader.pos;
                    let tag = reader.tag();
                    if (tag === _end) {
                        _end = $undefined;
                        break;
                    }
                    let wireType = tag & 7;
                    switch (tag >>>= 3) {
                    case 2: {
                            if (wireType !== 0)
                                break;
                            if (typeof (value = reader.int64()) === "object" ? value.low || value.high : value !== 0)
                                message.revision = value;
                            else
                                delete message.revision;
                            continue;
                        }
                    case 3: {
                            if (wireType !== 2)
                                break;
                            if (!(message.operations && message.operations.length))
                                message.operations = [];
                            message.operations.push($root.objectgroup.v1.ObjectGroupOperation.decode(reader, reader.uint32(), $undefined, _depth + 1));
                            continue;
                        }
                    }
                    reader.skipType(wireType, _depth, tag);
                    if (!reader.discardUnknown) {
                        $util.makeProp(message, "$unknowns", false);
                        (message.$unknowns || (message.$unknowns = [])).push(reader.raw(start, reader.pos));
                    }
                }
                if (_end !== $undefined)
                    throw $Error("missing end group");
                return message;
            };

            /**
             * Decodes an ObjectGroupsChanges message from the specified reader or buffer, length delimited.
             * @function decodeDelimited
             * @memberof objectgroup.v1.ObjectGroupsChanges
             * @static
             * @param {$protobuf.Reader|Uint8Array} reader Reader or buffer to decode from
             * @returns {objectgroup.v1.ObjectGroupsChanges & objectgroup.v1.ObjectGroupsChanges.$Shape} ObjectGroupsChanges
             * @throws {Error} If the payload is not a reader or valid buffer
             * @throws {$protobuf.util.ProtocolError} If required fields are missing
             */
            ObjectGroupsChanges.decodeDelimited = function(reader) {
                if (!(reader instanceof $Reader))
                    reader = new $Reader(reader);
                return this.decode(reader, reader.uint32());
            };

            /**
             * Verifies an ObjectGroupsChanges message.
             * @function verify
             * @memberof objectgroup.v1.ObjectGroupsChanges
             * @static
             * @param {Object.<string,*>} message Plain object to verify
             * @returns {string|null} `null` if valid, otherwise the reason why it is not
             */
            ObjectGroupsChanges.verify = function (message, _depth) {
                if (typeof message !== "object" || message === null)
                    return "object expected";
                if (_depth === $undefined)
                    _depth = 0;
                if (_depth > $util.recursionLimit)
                    return "max depth exceeded";
                if (message.revision != null && $Object.hasOwnProperty.call(message, "revision"))
                    if (!$util.isInteger(message.revision) && !(message.revision && $util.isInteger(message.revision.low) && $util.isInteger(message.revision.high)))
                        return "revision: integer|Long expected";
                if (message.operations != null && $Object.hasOwnProperty.call(message, "operations")) {
                    if (!$Array.isArray(message.operations))
                        return "operations: array expected";
                    for (let i = 0; i < message.operations.length; ++i) {
                        let error = $root.objectgroup.v1.ObjectGroupOperation.verify(message.operations[i], _depth + 1);
                        if (error)
                            return "operations." + error;
                    }
                }
                return null;
            };

            /**
             * Creates an ObjectGroupsChanges message from a plain object. Also converts values to their respective internal types.
             * @function fromObject
             * @memberof objectgroup.v1.ObjectGroupsChanges
             * @static
             * @param {Object.<string,*>} object Plain object
             * @returns {objectgroup.v1.ObjectGroupsChanges} ObjectGroupsChanges
             */
            ObjectGroupsChanges.fromObject = function (object, _depth) {
                if (object instanceof $root.objectgroup.v1.ObjectGroupsChanges)
                    return object;
                if (!$util.isObject(object))
                    throw $TypeError(".objectgroup.v1.ObjectGroupsChanges: object expected");
                if (_depth === $undefined)
                    _depth = 0;
                if (_depth > $util.recursionLimit)
                    throw $Error("max depth exceeded");
                let message = new $root.objectgroup.v1.ObjectGroupsChanges();
                if (object.revision != null)
                    if (typeof object.revision === "object" ? object.revision.low || object.revision.high : $Number(object.revision) !== 0)
                        if ($util.Long)
                            message.revision = $util.Long.fromValue(object.revision, false);
                        else if (typeof object.revision === "string")
                            message.revision = $parseInt(object.revision, 10);
                        else if (typeof object.revision === "number")
                            message.revision = object.revision;
                        else if (typeof object.revision === "object")
                            message.revision = new $util.LongBits(object.revision.low >>> 0, object.revision.high >>> 0).toNumber();
                if (object.operations) {
                    if (!$Array.isArray(object.operations))
                        throw $TypeError(".objectgroup.v1.ObjectGroupsChanges.operations: array expected");
                    message.operations = $Array(object.operations.length);
                    for (let i = 0; i < object.operations.length; ++i) {
                        if (!$util.isObject(object.operations[i]))
                            throw $TypeError(".objectgroup.v1.ObjectGroupsChanges.operations: object expected");
                        message.operations[i] = $root.objectgroup.v1.ObjectGroupOperation.fromObject(object.operations[i], _depth + 1);
                    }
                }
                return message;
            };

            /**
             * Creates a plain object from an ObjectGroupsChanges message. Also converts values to other types if specified.
             * @function toObject
             * @memberof objectgroup.v1.ObjectGroupsChanges
             * @static
             * @param {objectgroup.v1.ObjectGroupsChanges} message ObjectGroupsChanges
             * @param {$protobuf.IConversionOptions} [options] Conversion options
             * @returns {Object.<string,*>} Plain object
             */
            ObjectGroupsChanges.toObject = function (message, options, _depth) {
                if (!options)
                    options = {};
                if (_depth === $undefined)
                    _depth = 0;
                if (_depth > $util.recursionLimit)
                    throw $Error("max depth exceeded");
                let object = {};
                if (options.arrays || options.defaults)
                    object.operations = [];
                if (options.defaults)
                    if ($util.Long) {
                        let long = new $util.Long(0, 0, false);
                        object.revision = options.longs === $String ? long.toString() : options.longs === $Number ? long.toNumber() : typeof $BigInt !== "undefined" && options.longs === $BigInt ? long.toBigInt() : long;
                    } else
                        object.revision = options.longs === $String ? "0" : typeof $BigInt !== "undefined" && options.longs === $BigInt ? $BigInt("0") : 0;
                if (message.revision != null && $Object.hasOwnProperty.call(message, "revision"))
                    if (typeof $BigInt !== "undefined" && options.longs === $BigInt)
                        object.revision = typeof message.revision === "number" ? $BigInt(message.revision) : $util.Long.fromBits(message.revision.low >>> 0, message.revision.high >>> 0, false).toBigInt();
                    else if (typeof message.revision === "number")
                        object.revision = options.longs === $String ? $String(message.revision) : message.revision;
                    else
                        object.revision = options.longs === $String ? $util.Long.prototype.toString.call(message.revision) : options.longs === $Number ? new $util.LongBits(message.revision.low >>> 0, message.revision.high >>> 0).toNumber() : message.revision;
                if (message.operations && message.operations.length) {
                    object.operations = $Array(message.operations.length);
                    for (let j = 0; j < message.operations.length; ++j)
                        object.operations[j] = $root.objectgroup.v1.ObjectGroupOperation.toObject(message.operations[j], options, _depth + 1);
                }
                return object;
            };

            /**
             * Converts this ObjectGroupsChanges to JSON.
             * @function toJSON
             * @memberof objectgroup.v1.ObjectGroupsChanges
             * @instance
             * @returns {Object.<string,*>} JSON object
             */
            ObjectGroupsChanges.prototype.toJSON = function() {
                return ObjectGroupsChanges.toObject(this, $protobuf.util.toJSONOptions);
            };

            /**
             * Gets the type url for ObjectGroupsChanges
             * @function getTypeUrl
             * @memberof objectgroup.v1.ObjectGroupsChanges
             * @static
             * @param {string} [prefix] Custom type url prefix, defaults to `"type.googleapis.com"`
             * @returns {string} The type url
             */
            ObjectGroupsChanges.getTypeUrl = function(prefix) {
                if (prefix === $undefined)
                    prefix = "type.googleapis.com";
                return prefix + "/objectgroup.v1.ObjectGroupsChanges";
            };

            return ObjectGroupsChanges;
        })();

        return v1;
    })();

    return objectgroup;
})();

export {
  $root as default
};
