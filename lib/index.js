import { basename, dirname, isAbsolute, join, posix, relative, resolve, sep, win32 } from "node:path";
import { accessSync, constants, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, rmdirSync, statSync, statfsSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
//#region node_modules/.pnpm/@deepseek-ai+cosmokit@1.10.1/node_modules/@deepseek-ai/cosmokit/lib/index.js
/** Return true when a value is `null` or `undefined`. */
function isNullable(value) {
	return value === null || value === void 0;
}
/** Return true for non-array object values. */
function isPlainObject(data) {
	return data && typeof data === "object" && !Array.isArray(data);
}
/** Filter object entries and return a new object. */
function filterKeys(object, filter) {
	return Object.fromEntries(Object.entries(object).filter(([key, value]) => filter(key, value)));
}
/** Map object values while preserving the original key set. */
function mapValues(object, transform) {
	return Object.fromEntries(Object.entries(object).map(([key, value]) => [key, transform(value, key)]));
}
/** Pick selected keys from an object, optionally including `undefined` values. */
function pick(source, keys, forced) {
	if (!keys) return { ...source };
	const result = {};
	for (const key of keys) if (forced || source[key] !== void 0) result[key] = source[key];
	return result;
}
/** Shared config references used by schema validators and plugin runtimes. */
const write = Symbol.for("cosmokit.volatile.write");
function snapshot(value, ancestors = /* @__PURE__ */ new Set()) {
	if (typeof value === "function") throw new TypeError("volatile config cannot contain functions");
	if (value === null || typeof value !== "object") return value;
	if (ancestors.has(value)) throw new TypeError("volatile config cannot contain cycles");
	ancestors.add(value);
	try {
		if (Array.isArray(value)) return Object.freeze(value.map((item) => snapshot(item, ancestors)));
		if (Object.getPrototypeOf(value) !== Object.prototype && Object.getPrototypeOf(value) !== null) throw new TypeError("volatile config objects must be plain objects or arrays");
		return Object.freeze(Object.fromEntries(Object.entries(value).map(([key, item]) => [key, snapshot(item, ancestors)])));
	} finally {
		ancestors.delete(value);
	}
}
/**
* Create a detached reference containing an immutable copy of the supplied data.
* @param value - validated config data; class instances and functions are unsupported.
* @returns a reference whose value is updated only by its owning runtime.
*/
function createVolatile(value) {
	let current = snapshot(value);
	return Object.freeze({
		get: () => current,
		[write]: (value) => {
			current = value;
		}
	});
}
/**
* Identify references across ESM/CJS copies of the shared library.
* @param value - a parsed config value.
* @returns whether the value implements the shared reference protocol.
*/
function isVolatile(value) {
	return typeof value === "object" && value !== null && write in value;
}
/** Test values using `instanceof` with a `toStringTag` fallback. */
function is(type, value) {
	if (arguments.length === 1) return (value) => is(type, value);
	return type in globalThis && value instanceof globalThis[type] || Object.prototype.toString.call(value).slice(8, -1) === type;
}
function isArrayBufferLike(value) {
	return is("ArrayBuffer", value) || is("SharedArrayBuffer", value);
}
function isArrayBufferSource(value) {
	return isArrayBufferLike(value) || ArrayBuffer.isView(value);
}
/** Binary source detection and base64/hex conversion helpers. */
var Binary;
(function(Binary) {
	Binary.is = isArrayBufferLike;
	Binary.isSource = isArrayBufferSource;
	function fromSource(source) {
		if (ArrayBuffer.isView(source)) return source.buffer.slice(source.byteOffset, source.byteOffset + source.byteLength);
		else return source;
	}
	Binary.fromSource = fromSource;
	function toBase64(source) {
		source = fromSource(source);
		if (typeof Buffer !== "undefined") return Buffer.from(source).toString("base64");
		let binary = "";
		const bytes = new Uint8Array(source);
		for (let i = 0; i < bytes.byteLength; i++) binary += String.fromCharCode(bytes[i]);
		return btoa(binary);
	}
	Binary.toBase64 = toBase64;
	function fromBase64(source) {
		if (typeof Buffer !== "undefined") return fromSource(Buffer.from(source, "base64"));
		return Uint8Array.from(atob(source), (c) => c.charCodeAt(0));
	}
	Binary.fromBase64 = fromBase64;
	function toHex(source) {
		source = fromSource(source);
		if (typeof Buffer !== "undefined") return Buffer.from(source).toString("hex");
		return Array.from(new Uint8Array(source), (byte) => byte.toString(16).padStart(2, "0")).join("");
	}
	Binary.toHex = toHex;
	function fromHex(source) {
		if (typeof Buffer !== "undefined") return fromSource(Buffer.from(source, "hex"));
		const hex = source.length % 2 === 0 ? source : source.slice(0, source.length - 1);
		const buffer = [];
		for (let i = 0; i < hex.length; i += 2) buffer.push(parseInt(`${hex[i]}${hex[i + 1]}`, 16));
		return Uint8Array.from(buffer).buffer;
	}
	Binary.fromHex = fromHex;
})(Binary || (Binary = {}));
Binary.fromBase64;
Binary.toBase64;
Binary.fromHex;
Binary.toHex;
/** Deep-clone common JavaScript values while preserving prototypes and cycles. */
function clone(source, refs = /* @__PURE__ */ new Map()) {
	if (!source || typeof source !== "object") return source;
	if (is("Date", source)) return new Date(source.valueOf());
	if (is("RegExp", source)) return new RegExp(source.source, source.flags);
	if (isArrayBufferLike(source)) return source.slice(0);
	if (ArrayBuffer.isView(source)) return source.buffer.slice(source.byteOffset, source.byteOffset + source.byteLength);
	const cached = refs.get(source);
	if (cached) return cached;
	if (Array.isArray(source)) {
		const result = [];
		refs.set(source, result);
		source.forEach((value, index) => {
			result[index] = Reflect.apply(clone, null, [value, refs]);
		});
		return result;
	}
	const result = Object.create(Object.getPrototypeOf(source));
	refs.set(source, result);
	for (const key of Reflect.ownKeys(source)) {
		const descriptor = { ...Reflect.getOwnPropertyDescriptor(source, key) };
		if ("value" in descriptor) descriptor.value = Reflect.apply(clone, null, [descriptor.value, refs]);
		Reflect.defineProperty(result, key, descriptor);
	}
	return result;
}
/**
* Compare values recursively, treating two volatile references as equal regardless of value.
* Strict comparison distinguishes null/undefined, treats opaque objects by identity,
* compares URLs by normalized href, treats array holes as undefined, and considers distinct cyclic structures unequal.
* @param a - first value.
* @param b - second value.
* @param strict - whether to require strict data equality outside volatile references.
* @returns whether the values compare equal.
*/
function deepEqual(a, b, strict) {
	const ancestors = /* @__PURE__ */ new Set();
	function compare(a, b) {
		if (a === b) return true;
		if (isVolatile(a) || isVolatile(b)) return isVolatile(a) && isVolatile(b);
		if (!strict && isNullable(a) && isNullable(b)) return true;
		if (typeof a !== typeof b || typeof a !== "object" || !a || !b) return false;
		if (ancestors.has(a)) return false;
		function check(test, then) {
			return test(a) ? test(b) ? then(a, b) : false : test(b) ? false : void 0;
		}
		ancestors.add(a);
		try {
			return check(Array.isArray, (a, b) => {
				if (a.length !== b.length) return false;
				for (let index = 0; index < a.length; index++) if (!compare(a[index], b[index])) return false;
				return true;
			}) ?? check(is("Date"), (a, b) => a.valueOf() === b.valueOf()) ?? check(is("URL"), (a, b) => a.href === b.href) ?? check(is("RegExp"), (a, b) => a.source === b.source && a.flags === b.flags) ?? check(isArrayBufferLike, (a, b) => {
				if (a.byteLength !== b.byteLength) return false;
				const viewA = new Uint8Array(a);
				const viewB = new Uint8Array(b);
				for (let i = 0; i < viewA.length; i++) if (viewA[i] !== viewB[i]) return false;
				return true;
			}) ?? ((!strict || [a, b].every((value) => Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null)) && Object.keys({
				...a,
				...b
			}).every((key) => compare(a[key], b[key])));
		} finally {
			ancestors.delete(a);
		}
	}
	return compare(a, b);
}
/** Time constants plus parsing and formatting helpers. */
var Time;
(function(Time) {
	Time.millisecond = 1;
	Time.second = 1e3;
	Time.minute = Time.second * 60;
	Time.hour = Time.minute * 60;
	Time.day = Time.hour * 24;
	Time.week = Time.day * 7;
	let timezoneOffset = (/* @__PURE__ */ new Date()).getTimezoneOffset();
	function setTimezoneOffset(offset) {
		timezoneOffset = offset;
	}
	Time.setTimezoneOffset = setTimezoneOffset;
	function getTimezoneOffset() {
		return timezoneOffset;
	}
	Time.getTimezoneOffset = getTimezoneOffset;
	function getDateNumber(date = /* @__PURE__ */ new Date(), offset) {
		if (typeof date === "number") date = new Date(date);
		if (offset === void 0) offset = timezoneOffset;
		return Math.floor((date.valueOf() / Time.minute - offset) / 1440);
	}
	Time.getDateNumber = getDateNumber;
	function fromDateNumber(value, offset) {
		const date = new Date(value * Time.day);
		if (offset === void 0) offset = timezoneOffset;
		return new Date(+date + offset * Time.minute);
	}
	Time.fromDateNumber = fromDateNumber;
	const numeric = /\d+(?:\.\d+)?/.source;
	const timeRegExp = new RegExp(`^${[
		"w(?:eek(?:s)?)?",
		"d(?:ay(?:s)?)?",
		"h(?:our(?:s)?)?",
		"m(?:in(?:ute)?(?:s)?)?",
		"s(?:ec(?:ond)?(?:s)?)?"
	].map((unit) => `(${numeric}${unit})?`).join("")}$`);
	function parseTime(source) {
		const capture = timeRegExp.exec(source);
		if (!capture) return 0;
		return (parseFloat(capture[1]) * Time.week || 0) + (parseFloat(capture[2]) * Time.day || 0) + (parseFloat(capture[3]) * Time.hour || 0) + (parseFloat(capture[4]) * Time.minute || 0) + (parseFloat(capture[5]) * Time.second || 0);
	}
	Time.parseTime = parseTime;
	function parseDate(date) {
		const parsed = parseTime(date);
		if (parsed) date = Date.now() + parsed;
		else if (/^\d{1,2}(:\d{1,2}){1,2}$/.test(date)) date = `${(/* @__PURE__ */ new Date()).toLocaleDateString()}-${date}`;
		else if (/^\d{1,2}-\d{1,2}-\d{1,2}(:\d{1,2}){1,2}$/.test(date)) date = `${(/* @__PURE__ */ new Date()).getFullYear()}-${date}`;
		return date ? new Date(date) : /* @__PURE__ */ new Date();
	}
	Time.parseDate = parseDate;
	function format(ms) {
		const abs = Math.abs(ms);
		if (abs >= Time.day - Time.hour / 2) return Math.round(ms / Time.day) + "d";
		else if (abs >= Time.hour - Time.minute / 2) return Math.round(ms / Time.hour) + "h";
		else if (abs >= Time.minute - Time.second / 2) return Math.round(ms / Time.minute) + "m";
		else if (abs >= Time.second) return Math.round(ms / Time.second) + "s";
		return ms + "ms";
	}
	Time.format = format;
	function toDigits(source, length = 2) {
		return source.toString().padStart(length, "0");
	}
	Time.toDigits = toDigits;
	function template(template, time = /* @__PURE__ */ new Date()) {
		return template.replace("yyyy", time.getFullYear().toString()).replace("yy", time.getFullYear().toString().slice(2)).replace("MM", toDigits(time.getMonth() + 1)).replace("dd", toDigits(time.getDate())).replace("hh", toDigits(time.getHours())).replace("mm", toDigits(time.getMinutes())).replace("ss", toDigits(time.getSeconds())).replace("SSS", toDigits(time.getMilliseconds(), 3));
	}
	Time.template = template;
})(Time || (Time = {}));
//#endregion
//#region node_modules/.pnpm/@deepseek-ai+schemastery@3.20.1/node_modules/@deepseek-ai/schemastery/lib/index.mjs
const kSchema = Symbol.for("schemastery");
const kValidationError = Symbol.for("ValidationError");
globalThis.__schemastery_index__ ??= 0;
globalThis.__schemastery_refs__ = void 0;
var ValidationError = class extends TypeError {
	options;
	name = "ValidationError";
	constructor(message, options) {
		let prefix = "$";
		for (const segment of options.path || []) if (typeof segment === "string") prefix += "." + segment;
		else if (typeof segment === "number") prefix += "[" + segment + "]";
		else if (typeof segment === "symbol") prefix += `[Symbol(${segment.toString()})]`;
		if (prefix.startsWith(".")) prefix = prefix.slice(1);
		super((prefix === "$" ? "" : `${prefix} `) + message);
		this.options = options;
	}
	static is(error) {
		return !!error?.[kValidationError];
	}
};
Object.defineProperty(ValidationError.prototype, kValidationError, { value: true });
const Schema = function(options) {
	const schema = function(data, options = {}) {
		return Schema.resolve(data, schema, options)[0];
	};
	if (options.refs) {
		const refs = mapValues(options.refs, (options) => new Schema(options));
		const getRef = (uid) => refs[uid];
		for (const key in refs) {
			const options = refs[key];
			options.sKey = getRef(options.sKey);
			options.inner = getRef(options.inner);
			options.list = options.list && options.list.map(getRef);
			options.dict = options.dict && mapValues(options.dict, getRef);
		}
		return refs[options.uid];
	}
	Object.assign(schema, options);
	if (typeof schema.callback === "string") try {
		schema.callback = new Function("return " + schema.callback)();
	} catch {}
	Object.defineProperty(schema, "uid", { value: globalThis.__schemastery_index__++ });
	Object.setPrototypeOf(schema, Schema.prototype);
	schema.meta ||= {};
	schema.toString = schema.toString.bind(schema);
	return schema;
};
Schema.prototype = Object.create(Function.prototype);
Schema.prototype[kSchema] = true;
Object.defineProperty(Schema.prototype, "~standard", { get() {
	return {
		version: 1,
		vendor: "schemastery",
		validate: (value) => {
			try {
				return { value: Schema.resolve(value, this, {})[0] };
			} catch (error) {
				if (ValidationError.is(error)) return { issues: [{
					message: error.message,
					path: error.options.path
				}] };
				throw error;
			}
		}
	};
} });
Schema.ValidationError = ValidationError;
Schema.prototype.toJSON = function toJSON() {
	if (globalThis.__schemastery_refs__) {
		globalThis.__schemastery_refs__[this.uid] ??= JSON.parse(JSON.stringify({ ...this }));
		return this.uid;
	}
	globalThis.__schemastery_refs__ = { [this.uid]: { ...this } };
	globalThis.__schemastery_refs__[this.uid] = JSON.parse(JSON.stringify({ ...this }));
	const result = {
		uid: this.uid,
		refs: globalThis.__schemastery_refs__
	};
	globalThis.__schemastery_refs__ = void 0;
	return result;
};
Schema.prototype.set = function set(key, value) {
	this.dict[key] = value;
	return this;
};
Schema.prototype.push = function push(value) {
	this.list.push(value);
	return this;
};
function mergeDesc(original, messages) {
	const result = typeof original === "string" ? { "": original } : { ...original };
	for (const locale in messages) {
		const value = messages[locale];
		if (value?.$description || value?.$desc) result[locale] = value.$description || value.$desc;
		else if (typeof value === "string") result[locale] = value;
	}
	return result;
}
function getInner(value) {
	return value?.$value ?? value?.$inner;
}
function extractKeys(data) {
	return filterKeys(data ?? {}, (key) => !key.startsWith("$"));
}
Schema.prototype.i18n = function i18n(messages) {
	const schema = Schema(this);
	const desc = mergeDesc(schema.meta.description, messages);
	if (Object.keys(desc).length) schema.meta.description = desc;
	if (schema.dict) schema.dict = mapValues(schema.dict, (inner, key) => {
		return inner.i18n(mapValues(messages, (data) => getInner(data)?.[key] ?? data?.[key]));
	});
	if (schema.list) schema.list = schema.list.map((inner, index) => {
		return inner.i18n(mapValues(messages, (data = {}) => {
			if (Array.isArray(getInner(data))) return getInner(data)[index];
			if (Array.isArray(data)) return data[index];
			return extractKeys(data);
		}));
	});
	if (schema.inner) schema.inner = schema.inner.i18n(mapValues(messages, (data) => {
		if (getInner(data)) return getInner(data);
		return extractKeys(data);
	}));
	if (schema.sKey) schema.sKey = schema.sKey.i18n(mapValues(messages, (data) => data?.$key));
	return schema;
};
Schema.prototype.extra = function extra(key, value) {
	const schema = Schema(this);
	schema.meta = {
		...schema.meta,
		[key]: value
	};
	return schema;
};
for (const key of [
	"required",
	"disabled",
	"collapse",
	"hidden",
	"loose"
]) Object.assign(Schema.prototype, { [key](value = true) {
	const schema = Schema(this);
	schema.meta = {
		...schema.meta,
		[key]: value
	};
	return schema;
} });
Schema.prototype.deprecated = function deprecated() {
	const schema = Schema(this);
	schema.meta.badges ||= [];
	schema.meta.badges.push({
		text: "deprecated",
		type: "danger"
	});
	return schema;
};
Schema.prototype.experimental = function experimental() {
	const schema = Schema(this);
	schema.meta.badges ||= [];
	schema.meta.badges.push({
		text: "experimental",
		type: "warning"
	});
	return schema;
};
Schema.prototype.pattern = function pattern(regexp) {
	const schema = Schema(this);
	const pattern = pick(regexp, ["source", "flags"]);
	schema.meta = {
		...schema.meta,
		pattern
	};
	return schema;
};
Schema.prototype.simplify = function simplify(value) {
	if (isVolatile(value)) value = value.get();
	if (deepEqual(value, this.meta.default, this.type === "dict")) return null;
	if (isNullable(value)) return value;
	if (this.type === "object" || this.type === "dict") {
		const result = {};
		for (const key in value) {
			const item = (this.type === "object" ? this.dict[key] : this.inner)?.simplify(value[key]);
			if (this.type === "dict" || !isNullable(item)) result[key] = item;
		}
		if (deepEqual(result, this.meta.default, this.type === "dict")) return null;
		return result;
	} else if (this.type === "array" || this.type === "tuple") {
		const result = [];
		value.forEach((value, index) => {
			const schema = this.type === "array" ? this.inner : this.list[index];
			const item = schema ? schema.simplify(value) : value;
			result.push(item);
		});
		return result;
	} else if (this.type === "intersect") {
		const result = {};
		for (const item of this.list) Object.assign(result, item.simplify(value));
		return result;
	} else if (this.type === "union") for (const schema of this.list) try {
		Schema.resolve(value, schema, {});
		return schema.simplify(value);
	} catch {}
	return value;
};
Schema.prototype.toString = function toString(inline) {
	return formatters[this.type]?.(this, inline) ?? `Schema<${this.type}>`;
};
Schema.prototype.role = function role(role, extra) {
	const schema = Schema(this);
	schema.meta = {
		...schema.meta,
		role,
		extra
	};
	return schema;
};
for (const key of [
	"default",
	"link",
	"comment",
	"description",
	"max",
	"min",
	"step"
]) Object.assign(Schema.prototype, { [key](value) {
	const schema = Schema(this);
	schema.meta = {
		...schema.meta,
		[key]: value
	};
	return schema;
} });
Schema.prototype.volatile = function volatile() {
	if (this.meta.volatile) throw new TypeError("volatile schema is already wrapped");
	return this.extra("volatile", true);
};
const resolvers = {};
const checkedVolatile = Symbol("checked-volatile-schema");
function validateVolatileSchema(schema, path = [], blocked = false, seen = /* @__PURE__ */ new Map()) {
	const states = seen.get(schema) ?? /* @__PURE__ */ new Set();
	if (states.has(blocked)) return;
	states.add(blocked);
	seen.set(schema, states);
	if (schema.meta?.volatile && blocked) throw new ValidationError("volatile fields require a fixed object path without an enclosing volatile field", { path });
	const nested = blocked || !!schema.meta?.volatile;
	if (schema.dict) for (const [key, child] of Object.entries(schema.dict)) validateVolatileSchema(child, [...path, key], nested, seen);
	if (schema.sKey) validateVolatileSchema(schema.sKey, [...path, "<key>"], true, seen);
	if (schema.inner && (schema.type !== "lazy" || schema.inner[kSchema])) validateVolatileSchema(schema.inner, [...path, "*"], true, seen);
	if (schema.list) for (let index = 0; index < schema.list.length; index++) validateVolatileSchema(schema.list[index], [...path, String(index)], true, seen);
}
Schema.extend = function extend(type, resolve) {
	resolvers[type] = resolve;
};
Schema.resolve = function resolve(data, schema, options = {}, strict = false) {
	if (!schema) return [data];
	if (!options[checkedVolatile]) {
		validateVolatileSchema(schema, options.path);
		options = {
			...options,
			[checkedVolatile]: true
		};
	}
	if (schema.meta?.volatile) {
		const inner = Schema(schema);
		inner.meta = {
			...schema.meta,
			volatile: false
		};
		const [value, adapted] = Schema.resolve(data, inner, options, strict);
		try {
			return [createVolatile(value), adapted];
		} catch (error) {
			throw new ValidationError(error instanceof Error ? error.message : String(error), options);
		}
	}
	if (options.ignore?.(data, schema)) return [data];
	if (isNullable(data) && schema.type !== "lazy") {
		if (schema.meta.required) throw new ValidationError(`missing required value`, options);
		let current = schema;
		let fallback = schema.meta.default;
		while (current?.type === "intersect" && isNullable(fallback)) {
			current = current.list[0];
			fallback = current?.meta.default;
		}
		if (isNullable(fallback)) return [data];
		data = clone(fallback);
	}
	const callback = resolvers[schema.type];
	if (!callback) throw new ValidationError(`unsupported type "${schema.type}"`, options);
	try {
		return callback(data, schema, options, strict);
	} catch (error) {
		if (!schema.meta.loose) throw error;
		return [schema.meta.default];
	}
};
Schema.from = function from(source) {
	if (isNullable(source)) return Schema.any();
	else if ([
		"string",
		"number",
		"boolean"
	].includes(typeof source)) return Schema.const(source).required();
	else if (source[kSchema]) return source;
	else if (typeof source === "function") switch (source) {
		case String: return Schema.string().required();
		case Number: return Schema.number().required();
		case Boolean: return Schema.boolean().required();
		case Function: return Schema.function().required();
		default: return Schema.is(source).required();
	}
	else throw new TypeError(`cannot infer schema from ${source}`);
};
Schema.lazy = function lazy(builder) {
	const toJSON = () => {
		if (!schema.inner[kSchema]) {
			schema.inner = schema.builder();
			schema.inner.meta = {
				...schema.meta,
				...schema.inner.meta
			};
		}
		return schema.inner.toJSON();
	};
	const schema = new Schema({
		type: "lazy",
		builder,
		inner: { toJSON }
	});
	return schema;
};
Schema.natural = function natural() {
	return Schema.number().step(1).min(0);
};
Schema.percent = function percent() {
	return Schema.number().step(.01).min(0).max(1).role("slider");
};
Schema.date = function date() {
	return Schema.union([Schema.is(Date), Schema.transform(Schema.string().role("datetime"), (value, options) => {
		const date = new Date(value);
		if (isNaN(+date)) throw new ValidationError(`invalid date "${value}"`, options);
		return date;
	}, true)]);
};
Schema.regExp = function regExp(flag = "") {
	return Schema.union([Schema.is(RegExp), Schema.transform(Schema.string().role("regexp", { flag }), (value, options) => {
		try {
			return new RegExp(value, flag);
		} catch (e) {
			throw new ValidationError(e.message, options);
		}
	}, true)]);
};
Schema.arrayBuffer = function arrayBuffer(encoding) {
	return Schema.union([
		Schema.is(ArrayBuffer),
		Schema.is(SharedArrayBuffer),
		Schema.transform(Schema.any(), (value, options) => {
			if (Binary.isSource(value)) return Binary.fromSource(value);
			throw new ValidationError(`expected ArrayBufferSource but got ${value}`, options);
		}, true),
		...encoding ? [Schema.transform(Schema.string(), (value, options) => {
			try {
				return encoding === "base64" ? Binary.fromBase64(value) : Binary.fromHex(value);
			} catch (e) {
				throw new ValidationError(e.message, options);
			}
		}, true)] : []
	]);
};
Schema.extend("lazy", (data, schema, options, strict) => {
	if (!schema.inner[kSchema]) {
		schema.inner = schema.builder();
		schema.inner.meta = {
			...schema.meta,
			...schema.inner.meta
		};
		validateVolatileSchema(schema.inner, options.path, true);
	}
	return Schema.resolve(data, schema.inner, options, strict);
});
Schema.extend("any", (data) => {
	return [data];
});
Schema.extend("never", (data, _, options) => {
	throw new ValidationError(`expected nullable but got ${data}`, options);
});
Schema.extend("const", (data, { value }, options) => {
	if (deepEqual(data, value)) return [value];
	throw new ValidationError(`expected ${value} but got ${data}`, options);
});
function checkWithinRange(data, meta, description, options, skipMin = false) {
	const { max = Infinity, min = -Infinity } = meta;
	if (data > max) throw new ValidationError(`expected ${description} <= ${max} but got ${data}`, options);
	if (data < min && !skipMin) throw new ValidationError(`expected ${description} >= ${min} but got ${data}`, options);
}
Schema.extend("string", (data, { meta }, options) => {
	if (typeof data !== "string") throw new ValidationError(`expected string but got ${data}`, options);
	if (meta.pattern) {
		const regexp = new RegExp(meta.pattern.source, meta.pattern.flags);
		if (!regexp.test(data)) throw new ValidationError(`expect string to match regexp ${regexp}`, options);
	}
	checkWithinRange(data.length, meta, "string length", options);
	return [data];
});
function decimalShift(data, digits) {
	const str = data.toString();
	if (str.includes("e")) return data * Math.pow(10, digits);
	const index = str.indexOf(".");
	if (index === -1) return data * Math.pow(10, digits);
	const frac = str.slice(index + 1);
	const integer = str.slice(0, index);
	if (frac.length <= digits) return +(integer + frac.padEnd(digits, "0"));
	return +(integer + frac.slice(0, digits) + "." + frac.slice(digits));
}
function isMultipleOf(data, min, step) {
	step = Math.abs(step);
	if (!/^\d+\.\d+$/.test(step.toString())) return (data - min) % step === 0;
	const index = step.toString().indexOf(".");
	const digits = step.toString().slice(index + 1).length;
	return Math.abs(decimalShift(data, digits) - decimalShift(min, digits)) % decimalShift(step, digits) === 0;
}
Schema.extend("number", (data, { meta }, options) => {
	if (typeof data !== "number") throw new ValidationError(`expected number but got ${data}`, options);
	checkWithinRange(data, meta, "number", options);
	const { step } = meta;
	if (step && !isMultipleOf(data, meta.min ?? 0, step)) throw new ValidationError(`expected number multiple of ${step} but got ${data}`, options);
	return [data];
});
Schema.extend("boolean", (data, _, options) => {
	if (typeof data === "boolean") return [data];
	throw new ValidationError(`expected boolean but got ${data}`, options);
});
Schema.extend("bitset", (data, { bits, meta }, options) => {
	let value = 0, keys = [];
	if (typeof data === "number") {
		value = data;
		for (const key in bits) if (data & bits[key]) keys.push(key);
	} else if (Array.isArray(data)) {
		keys = data;
		for (const key of keys) {
			if (typeof key !== "string") throw new ValidationError(`expected string but got ${key}`, options);
			if (key in bits) value |= bits[key];
		}
	} else throw new ValidationError(`expected number or array but got ${data}`, options);
	if (value === meta.default) return [value];
	return [value, keys];
});
Schema.extend("function", (data, _, options) => {
	if (typeof data === "function") return [data];
	throw new ValidationError(`expected function but got ${data}`, options);
});
Schema.extend("is", (data, { constructor }, options) => {
	if (typeof constructor === "function") {
		if (data instanceof constructor) return [data];
		throw new ValidationError(`expected ${constructor.name} but got ${data}`, options);
	} else {
		if (isNullable(data)) throw new ValidationError(`expected ${constructor} but got ${data}`, options);
		let prototype = Object.getPrototypeOf(data);
		while (prototype) {
			if (prototype.constructor?.name === constructor) return [data];
			prototype = Object.getPrototypeOf(prototype);
		}
		throw new ValidationError(`expected ${constructor} but got ${data}`, options);
	}
});
function property(data, key, schema, options) {
	try {
		const [value, adapted] = Schema.resolve(data[key], schema, {
			...options,
			path: [...options.path || [], key]
		});
		if (adapted !== void 0) data[key] = adapted;
		return value;
	} catch (e) {
		if (!options?.autofix) throw e;
		delete data[key];
		return schema.meta.volatile ? createVolatile(schema.meta.default) : schema.meta.default;
	}
}
Schema.extend("array", (data, { inner, meta }, options) => {
	if (!Array.isArray(data)) throw new ValidationError(`expected array but got ${data}`, options);
	checkWithinRange(data.length, meta, "array length", options, !isNullable(inner.meta.default));
	return [data.map((_, index) => property(data, index, inner, options))];
});
Schema.extend("dict", (data, { inner, sKey }, options, strict) => {
	if (!isPlainObject(data)) throw new ValidationError(`expected object but got ${data}`, options);
	const result = {};
	for (const key in data) {
		let rKey;
		try {
			rKey = Schema.resolve(key, sKey, options)[0];
		} catch (error) {
			if (strict) continue;
			throw error;
		}
		result[rKey] = property(data, key, inner, options);
		data[rKey] = data[key];
		if (key !== rKey) delete data[key];
	}
	return [result];
});
Schema.extend("tuple", (data, { list }, options, strict) => {
	if (!Array.isArray(data)) throw new ValidationError(`expected array but got ${data}`, options);
	const result = list.map((inner, index) => property(data, index, inner, options));
	if (strict) return [result];
	result.push(...data.slice(list.length));
	return [result];
});
function merge(result, data) {
	for (const key in data) {
		if (key in result) continue;
		result[key] = data[key];
	}
}
Schema.extend("object", (data, { dict }, options, strict) => {
	if (!isPlainObject(data)) throw new ValidationError(`expected object but got ${data}`, options);
	const result = {};
	for (const key in dict) {
		const value = property(data, key, dict[key], options);
		if (!isNullable(value) || key in data) result[key] = value;
	}
	if (!strict) merge(result, data);
	return [result];
});
Schema.extend("union", (data, { list, toString }, options, strict) => {
	const messages = [];
	for (const inner of list) try {
		return Schema.resolve(data, inner, options, strict);
	} catch (error) {
		messages.push(error);
	}
	throw new ValidationError(`expected ${toString()} but got ${JSON.stringify(data)}`, options);
});
Schema.extend("intersect", (data, { list, toString }, options, strict) => {
	if (!list.length) return [data];
	let result;
	for (const inner of list) {
		const value = Schema.resolve(data, inner, options, true)[0];
		if (isNullable(value)) continue;
		if (isNullable(result)) result = value;
		else if (typeof result !== typeof value) throw new ValidationError(`expected ${toString()} but got ${JSON.stringify(data)}`, options);
		else if (typeof value === "object") merge(result ??= {}, value);
		else if (result !== value) throw new ValidationError(`expected ${toString()} but got ${JSON.stringify(data)}`, options);
	}
	if (!strict && isPlainObject(data)) merge(result, data);
	return [result];
});
Schema.extend("transform", (data, { inner, callback, preserve }, options) => {
	const [result, adapted = data] = Schema.resolve(data, inner, options, true);
	if (preserve) return [callback(result)];
	else return [callback(result), callback(adapted)];
});
const formatters = {};
function defineMethod(name, keys, format) {
	formatters[name] = format;
	Object.assign(Schema, { [name](...args) {
		const schema = new Schema({ type: name });
		keys.forEach((key, index) => {
			switch (key) {
				case "sKey":
					schema.sKey = args[index] ?? Schema.string();
					break;
				case "inner":
					schema.inner = Schema.from(args[index]);
					break;
				case "list":
					schema.list = args[index].map(Schema.from);
					break;
				case "dict":
					schema.dict = mapValues(args[index], Schema.from);
					break;
				case "bits":
					schema.bits = {};
					for (const key in args[index]) {
						if (typeof args[index][key] !== "number") continue;
						schema.bits[key] = args[index][key];
					}
					break;
				case "callback": {
					const callback = schema.callback = args[index];
					callback["toJSON"] ||= () => callback.toString();
					break;
				}
				case "constructor": {
					const constructor = schema.constructor = args[index];
					if (typeof constructor === "function") constructor["toJSON"] ||= () => constructor["name"];
					break;
				}
				default: schema[key] = args[index];
			}
		});
		if (name === "object" || name === "dict") schema.meta.default = {};
		else if (name === "array" || name === "tuple") schema.meta.default = [];
		else if (name === "bitset") schema.meta.default = 0;
		return schema;
	} });
}
defineMethod("is", ["constructor"], ({ constructor }) => {
	if (typeof constructor === "function") return constructor.name;
	else return constructor;
});
defineMethod("any", [], () => "any");
defineMethod("never", [], () => "never");
defineMethod("const", ["value"], ({ value }) => typeof value === "string" ? JSON.stringify(value) : value);
defineMethod("string", [], () => "string");
defineMethod("number", [], () => "number");
defineMethod("boolean", [], () => "boolean");
defineMethod("bitset", ["bits"], () => "bitset");
defineMethod("function", [], () => "function");
defineMethod("array", ["inner"], ({ inner }) => `${inner.toString(true)}[]`);
defineMethod("dict", ["inner", "sKey"], ({ inner, sKey }) => `{ [key: ${sKey.toString()}]: ${inner.toString()} }`);
defineMethod("tuple", ["list"], ({ list }) => `[${list.map((inner) => inner.toString()).join(", ")}]`);
defineMethod("object", ["dict"], ({ dict }) => {
	if (Object.keys(dict).length === 0) return "{}";
	return `{ ${Object.entries(dict).map(([key, inner]) => {
		return `${key}${inner.meta.required ? "" : "?"}: ${inner.toString()}`;
	}).join(", ")} }`;
});
defineMethod("union", ["list"], ({ list }, inline) => {
	const result = list.map(({ toString: format }) => format()).join(" | ");
	return inline ? `(${result})` : result;
});
defineMethod("intersect", ["list"], ({ list }) => {
	return `${list.map((inner) => inner.toString(true)).join(" & ")}`;
});
defineMethod("transform", [
	"inner",
	"callback",
	"preserve"
], ({ inner }, isInner) => inner.toString(isInner));
//#endregion
//#region src/protocol.ts
const API_PREFIX = "/api/voice-cli";
/** Plugin version reported in status and in the copyable diagnostic. Kept in step with package.json by test. */
const PLUGIN_VERSION = "0.3.0";
/** Recording lengths offered in settings, in seconds (2, 5, and 10 minutes). */
const RECORDING_DURATION_OPTIONS = [
	120,
	300,
	600
];
/**
* Raw HTTP upload bound for one WAV recording. Ten minutes of 16 kHz mono
* PCM16 is 600 * 32000 + 44 = 19,200,044 bytes (about 18.3 MiB), so 20 MiB
* covers the longest option with headroom while staying bounded.
*/
const MAX_UPLOAD_BYTES = 20 * 1024 * 1024;
/** Wire format produced by the browser capture pipeline. */
const AUDIO_SAMPLE_RATE = 16e3;
/**
* Resolve a stored setting (number or numeric string) to one of the offered
* recording lengths. Anything else — including a missing value — falls back
* to the two-minute default, so a hand-edited config cannot wedge dictation.
*/
function normalizeMaxDurationSeconds(value) {
	const seconds = typeof value === "number" ? value : typeof value === "string" ? Number(value.trim()) : NaN;
	return RECORDING_DURATION_OPTIONS.includes(seconds) ? seconds : 120;
}
/** Canonical values accepted for the persistent-server setting. */
const PERSISTENT_SERVER_OPTIONS = ["off", "on"];
/**
* Resolve a stored persistent-server setting. Only the exact opt-in value
* 'on' enables the mode; anything else (including a missing value) keeps
* the historical one-shot behaviour, so an unknown stored string can never
* start a persistent child process by surprise.
*/
function normalizePersistentServer(value) {
	return typeof value === "string" && value.trim() === "on" ? "on" : "off";
}
/** Idle-unload delays offered in settings, in milliseconds (never, 1, 5, 10, or 30 minutes). */
const IDLE_UNLOAD_OPTIONS_MS = [
	0,
	6e4,
	3e5,
	6e5,
	18e5
];
/** Default idle unload: ten minutes, so a warm server does not hold its model forever. */
const DEFAULT_IDLE_UNLOAD_MS = 6e5;
/**
* Resolve a stored idle-unload setting (number or numeric string) to one of
* the offered delays. Anything else — including a missing value — falls
* back to the ten-minute default, so a hand-edited config cannot wedge the warm
* server with an arbitrary delay.
*/
function normalizeIdleUnloadMs(value) {
	const ms = typeof value === "number" ? value : typeof value === "string" ? Number(value.trim()) : NaN;
	return IDLE_UNLOAD_OPTIONS_MS.includes(ms) ? ms : DEFAULT_IDLE_UNLOAD_MS;
}
/** Canonical values accepted for the dictation shortcut mode setting. */
const DICTATION_MODE_OPTIONS = ["toggle", "push-to-talk"];
/**
* Resolve a stored dictation-mode setting. Only the exact opt-in value
* 'push-to-talk' enables hold-to-talk; anything else (including a missing
* value) keeps the historical press-to-toggle behaviour, so an unknown
* stored string can never change how the shortcut feels by surprise.
*/
function normalizeDictationMode(value) {
	return typeof value === "string" && value.trim() === "push-to-talk" ? "push-to-talk" : "toggle";
}
/** Silence lengths offered for the automatic stop, in seconds; 0 is off (the default). */
const SILENCE_STOP_OPTIONS_SECONDS = [
	0,
	1,
	2,
	3,
	5
];
/**
* Resolve a stored silence-stop setting (number or numeric string) to one of
* the offered lengths. Anything else — including a missing value — falls
* back to off, so a hand-edited config cannot stop recordings by surprise.
*/
function normalizeSilenceStopSeconds(value) {
	const seconds = typeof value === "number" ? value : typeof value === "string" ? Number(value.trim()) : NaN;
	return SILENCE_STOP_OPTIONS_SECONDS.includes(seconds) ? seconds : 0;
}
/** Canonical values accepted for the automatic read-after-insert setting. */
const AUTO_READ_AFTER_INSERT_OPTIONS = ["off", "on"];
/**
* Resolve a stored automatic read-after-insert setting. Only the exact
* opt-in value 'on' enables the automatic reading; anything else
* (including a missing value) keeps insertion silent, so an unknown
* stored string can never start speaking a transcript by surprise.
*/
function normalizeAutoReadAfterInsert(value) {
	return typeof value === "string" && value.trim() === "on" ? "on" : "off";
}
/** Canonical values accepted for the automatic assistant-reply reading setting. */
const AUTO_READ_ASSISTANT_REPLIES_OPTIONS = ["off", "on"];
/**
* Resolve a stored automatic assistant-reply reading setting. Only the exact
* opt-in value 'on' enables the automatic reading; anything else (including
* a missing value) keeps replies silent until Listen is clicked, so an
* unknown stored string can never start speaking a reply by surprise.
*/
function normalizeAutoReadAssistantReplies(value) {
	return typeof value === "string" && value.trim() === "on" ? "on" : "off";
}
/** Texts read-aloud may read: the composer draft, assistant replies, or both (the default). */
const READ_ALOUD_SCOPE_OPTIONS = [
	"both",
	"draft",
	"assistant"
];
/**
* Resolve a stored read-aloud scope setting to one of the offered scopes.
* Anything else — including a missing value — falls back to 'both', so a
* hand-edited config cannot hide every Listen surface by surprise.
*/
function normalizeReadAloudScope(value) {
	if (typeof value !== "string") return "both";
	const trimmed = value.trim();
	return READ_ALOUD_SCOPE_OPTIONS.includes(trimmed) ? trimmed : "both";
}
//#endregion
//#region src/host/config.ts
/** Plugin configuration schema and in-place readers for volatile fields. */
const DEFAULT_SETTINGS = {
	cliPath: "",
	modelsRoot: "",
	model: "",
	backend: "auto",
	language: "auto",
	pythonPath: "",
	modelManagerPath: "",
	maxDurationSeconds: "120",
	persistentServer: "off",
	idleUnloadMs: "600000",
	dictationMode: "toggle",
	silenceStopSeconds: "0",
	ttsModel: "",
	ttsVoice: "",
	ttsLanguage: "auto",
	autoReadAfterInsert: "off",
	autoReadAssistantReplies: "off",
	readAloudScope: "both"
};
/** Canonical string values accepted for the recording-length setting. */
const RECORDING_DURATION_VALUES = new Set(RECORDING_DURATION_OPTIONS.map(String));
/** Canonical string values accepted for the persistent-server setting. */
const PERSISTENT_SERVER_VALUES = new Set(PERSISTENT_SERVER_OPTIONS);
/** Canonical string values accepted for the idle-unload setting. */
const IDLE_UNLOAD_VALUES = new Set(IDLE_UNLOAD_OPTIONS_MS.map(String));
/** Canonical string values accepted for the dictation shortcut mode setting. */
const DICTATION_MODE_VALUES = new Set(DICTATION_MODE_OPTIONS);
/** Canonical string values accepted for the silence-stop setting, in seconds. */
const SILENCE_STOP_VALUES = new Set(SILENCE_STOP_OPTIONS_SECONDS.map(String));
/** Canonical string values accepted for the automatic read-after-insert setting. */
const AUTO_READ_AFTER_INSERT_VALUES = new Set(AUTO_READ_AFTER_INSERT_OPTIONS);
/** Canonical string values accepted for the automatic assistant-reply reading setting. */
const AUTO_READ_ASSISTANT_REPLIES_VALUES = new Set(AUTO_READ_ASSISTANT_REPLIES_OPTIONS);
/** Canonical string values accepted for the read-aloud scope setting. */
const READ_ALOUD_SCOPE_VALUES = new Set(READ_ALOUD_SCOPE_OPTIONS);
/** Schema exported to the DSH Loader. Every field is volatile so saving settings needs no restart. */
const Config = Schema.object({
	cliPath: Schema.string().default("").volatile().description("Path to the audiocpp_cli executable on the machine running DeepSeek Harness. Empty offers the first verified program found in the Host PATH or usual install folders."),
	modelsRoot: Schema.string().default("").volatile().description("Folder holding installed audio.cpp packages. Empty uses the models folder beside the executable."),
	model: Schema.string().default("").volatile().description("Installed model package id. Empty automatically picks a recommended installed ASR model."),
	backend: Schema.string().default("auto").volatile().description("Compute backend name (cuda, cpu, ...) or auto."),
	language: Schema.string().default("auto").volatile().description("Speech recognition language code, or auto."),
	pythonPath: Schema.string().default("").volatile().description("Python 3 executable used by in-app model downloads. Empty probes python3 and python."),
	modelManagerPath: Schema.string().default("").volatile().description("Path to audio.cpp’s model manager (audiocpp_model_manager or model_manager_v2.py). Empty prefers the native manager beside the CLI, then tools/model_manager_v2.py."),
	maxDurationSeconds: Schema.string().default("120").volatile().description("Maximum recording length in seconds: 120 (2 minutes, default), 300 (5 minutes), or 600 (10 minutes). Values outside this set fall back to 120."),
	persistentServer: Schema.string().default("off").volatile().description("Persistent audio.cpp server mode: off (default, one-shot audiocpp_cli per dictation) or on (keep audiocpp_server warm with the selected model between dictations; any server failure falls back to one-shot). Only the exact value \"on\" enables it."),
	idleUnloadMs: Schema.string().default("600000").volatile().description("Idle unload for the persistent audio.cpp server, in milliseconds: 0 (never unload the model), 60000 (1 minute), 300000 (5 minutes), 600000 (10 minutes, default), or 1800000 (30 minutes). Passed to audiocpp_server as --idle-unload-ms together with --max-loaded-models 1; only applies while persistentServer is on. Values outside this set fall back to 600000."),
	dictationMode: Schema.string().default("toggle").volatile().description("Dictation shortcut mode: toggle (default, one press starts recording and the next press stops it) or push-to-talk (holding the shortcut records and releasing its main key stops and transcribes; a release that cannot be seen falls back to the stop button and the maximum recording length). Only the exact value \"push-to-talk\" enables hold-to-talk."),
	silenceStopSeconds: Schema.string().default("0").volatile().description("Automatic stop on silence, in seconds: 0 (off, default), 1, 2, 3, or 5. When set, a toggle-mode recording stops and transcribes by itself after that long without speech, and the Host trims leading/trailing silence with an installed audio.cpp speech-detection (VAD) model when one is available; any detection failure transcribes the recording untrimmed. Push-to-talk runs are unaffected. Values outside this set fall back to 0."),
	ttsModel: Schema.string().default("").volatile().description("Installed reading-voice (TTS) model package id, kept apart from the speech-recognition model. Empty automatically picks a recommended installed text-only reading voice."),
	ttsVoice: Schema.string().default("").volatile().description("Built-in voice id of the selected reading model (for example a Kokoro voice pack), or empty for the model default voice. Only a voice the selected model spec declares is ever passed to audio.cpp."),
	ttsLanguage: Schema.string().default("auto").volatile().description("Reading language code for read-aloud, or auto (default) to let the selected voice/model decide. A code the selected model does not declare is ignored."),
	autoReadAfterInsert: Schema.string().default("off").volatile().description("Automatic read-aloud of the inserted transcript: off (default) or on. When on and a reading voice is installed, the browser half reads back only the text that was just inserted, in the background after a successful insertion; a missing voice or a synthesis failure never affects dictation. Only the exact value \"on\" enables it."),
	autoReadAssistantReplies: Schema.string().default("off").volatile().description("Automatic read-aloud of finalized assistant replies: off (default) or on. When on, the read-aloud scope includes assistant replies, and a reading voice is installed, the browser half reads a reply aloud as soon as its turn finishes while the conversation is open — final reply text only, never history reached by scrolling, never while dictating or while another reading plays. Only the exact value \"on\" enables it."),
	readAloudScope: Schema.string().default("both").volatile().description("Which texts read-aloud may read: both (default, composer draft Listen buttons, automatic read-after-insert, and per-message Listen actions on assistant replies), draft (composer surfaces only), or assistant (per-message actions only). Values outside this set fall back to both.")
});
function readField(value, fallback) {
	if (typeof value === "string") return value;
	if (typeof value === "object" && value !== null) {
		const getter = value.get;
		if (typeof getter === "function") {
			const current = getter.call(value);
			if (typeof current === "string") return current;
		}
	}
	return fallback;
}
/** Settings whose values are filesystem paths (displayed back to the user). */
const PATH_SETTING_KEYS = /* @__PURE__ */ new Set([
	"cliPath",
	"modelsRoot",
	"pythonPath",
	"modelManagerPath"
]);
/**
* Present Windows paths with the standard backslash separator. Hand-typed,
* pasted, or config-supplied values often mix `/` and `\`; the Host reads
* and accepts both, but the settings page should show one consistent form.
* POSIX paths are left untouched (a backslash can be a filename character).
*/
function normalizePathSeparators(value) {
	return process.platform === "win32" ? value.replaceAll("/", "\\") : value;
}
/** Read every setting fresh from the volatile composition fields. */
function readSettings(config) {
	return {
		cliPath: normalizePathSeparators(readField(config?.cliPath, DEFAULT_SETTINGS.cliPath).trim()),
		modelsRoot: normalizePathSeparators(readField(config?.modelsRoot, DEFAULT_SETTINGS.modelsRoot).trim()),
		model: readField(config?.model, DEFAULT_SETTINGS.model).trim(),
		backend: readField(config?.backend, DEFAULT_SETTINGS.backend).trim() || DEFAULT_SETTINGS.backend,
		language: readField(config?.language, DEFAULT_SETTINGS.language).trim() || DEFAULT_SETTINGS.language,
		pythonPath: normalizePathSeparators(readField(config?.pythonPath, DEFAULT_SETTINGS.pythonPath).trim()),
		modelManagerPath: normalizePathSeparators(readField(config?.modelManagerPath, DEFAULT_SETTINGS.modelManagerPath).trim()),
		maxDurationSeconds: String(normalizeMaxDurationSeconds(readField(config?.maxDurationSeconds, DEFAULT_SETTINGS.maxDurationSeconds))),
		persistentServer: normalizePersistentServer(readField(config?.persistentServer, DEFAULT_SETTINGS.persistentServer)),
		idleUnloadMs: String(normalizeIdleUnloadMs(readField(config?.idleUnloadMs, DEFAULT_SETTINGS.idleUnloadMs))),
		dictationMode: normalizeDictationMode(readField(config?.dictationMode, DEFAULT_SETTINGS.dictationMode)),
		silenceStopSeconds: String(normalizeSilenceStopSeconds(readField(config?.silenceStopSeconds, DEFAULT_SETTINGS.silenceStopSeconds))),
		ttsModel: readField(config?.ttsModel, DEFAULT_SETTINGS.ttsModel).trim(),
		ttsVoice: readField(config?.ttsVoice, DEFAULT_SETTINGS.ttsVoice).trim(),
		ttsLanguage: readField(config?.ttsLanguage, DEFAULT_SETTINGS.ttsLanguage).trim() || DEFAULT_SETTINGS.ttsLanguage,
		autoReadAfterInsert: normalizeAutoReadAfterInsert(readField(config?.autoReadAfterInsert, DEFAULT_SETTINGS.autoReadAfterInsert)),
		autoReadAssistantReplies: normalizeAutoReadAssistantReplies(readField(config?.autoReadAssistantReplies, DEFAULT_SETTINGS.autoReadAssistantReplies)),
		readAloudScope: normalizeReadAloudScope(readField(config?.readAloudScope, DEFAULT_SETTINGS.readAloudScope))
	};
}
const MAX_SETTING_LENGTH = 2048;
/** Validate a JSON patch; returns only known fields, already trimmed. */
function parseSettingsPatch(input) {
	if (typeof input !== "object" || input === null || Array.isArray(input)) return { ok: false };
	const patch = {};
	for (const [key, raw] of Object.entries(input)) {
		if (!(key in DEFAULT_SETTINGS)) return { ok: false };
		if (typeof raw !== "string") return { ok: false };
		const value = PATH_SETTING_KEYS.has(key) ? normalizePathSeparators(raw.trim()) : raw.trim();
		if (value.length > MAX_SETTING_LENGTH) return { ok: false };
		if (key === "backend" && !/^(auto|[a-z0-9_-]{1,32})$/.test(value || "auto")) return { ok: false };
		if (key === "language" && !/^(auto|[A-Za-z0-9_-]{1,24})$/.test(value || "auto")) return { ok: false };
		if (key === "model" && value.length > 128) return { ok: false };
		if (key === "ttsModel" && !/^[a-z0-9_]{0,128}$/.test(value)) return { ok: false };
		if (key === "ttsVoice" && value.length > 128) return { ok: false };
		if (key === "ttsLanguage" && !/^(auto|[A-Za-z0-9_-]{1,24})$/.test(value || "auto")) return { ok: false };
		if (key === "maxDurationSeconds" && !RECORDING_DURATION_VALUES.has(value)) return { ok: false };
		if (key === "persistentServer" && !PERSISTENT_SERVER_VALUES.has(value)) return { ok: false };
		if (key === "idleUnloadMs" && !IDLE_UNLOAD_VALUES.has(value)) return { ok: false };
		if (key === "dictationMode" && !DICTATION_MODE_VALUES.has(value)) return { ok: false };
		if (key === "silenceStopSeconds" && !SILENCE_STOP_VALUES.has(value)) return { ok: false };
		if (key === "autoReadAfterInsert" && !AUTO_READ_AFTER_INSERT_VALUES.has(value)) return { ok: false };
		if (key === "autoReadAssistantReplies" && !AUTO_READ_ASSISTANT_REPLIES_VALUES.has(value)) return { ok: false };
		if (key === "readAloudScope" && !READ_ALOUD_SCOPE_VALUES.has(value)) return { ok: false };
		patch[key] = value;
	}
	return {
		ok: true,
		patch
	};
}
//#endregion
//#region src/host/errors.ts
var VoiceCliError = class extends Error {
	code;
	/** Diagnostic detail retained for Host logs, never rendered as default UI text. */
	technical;
	constructor(code, message, technical) {
		super(message ?? code);
		this.name = "VoiceCliError";
		this.code = code;
		this.technical = technical;
	}
};
function isProgramFile(path, name) {
	if (process.platform === "win32") return /\.(?:exe|com|bat|cmd)$/i.test(name);
	try {
		accessSync(path, constants.X_OK);
		return true;
	} catch {
		return false;
	}
}
function pickerRoots() {
	if (process.platform !== "win32") return [{
		name: "/",
		path: "/"
	}];
	const roots = [];
	for (let code = 67; code <= 90; code += 1) {
		const root = `${String.fromCharCode(code)}:\\`;
		try {
			if (statSync(root).isDirectory()) roots.push({
				name: root,
				path: root
			});
		} catch {}
	}
	return roots;
}
function programPriority(name) {
	return /^audiocpp_cli(?:\.exe)?$/i.test(name) ? 0 : 1;
}
/**
* List one folder for the program chooser. Missing requested paths fall back
* to the host account's home so opening with an old configured path still
* shows a usable starting point. Only folders and program candidates are
* returned; hidden names are omitted.
* @param requested - absolute folder (or program path, whose folder is listed).
* @returns one listing level with roots and navigation target.
*/
function listPickerDirectory(requested) {
	const home = resolve(homedir());
	if (requested !== "" && !isAbsolute(requested)) throw new Error("picker path must be absolute");
	let target = requested === "" ? home : resolve(requested);
	try {
		const info = statSync(target);
		if (!info.isDirectory()) target = info.isFile() ? dirname(target) : home;
	} catch {
		target = home;
	}
	const dirents = readdirSync(target, { withFileTypes: true });
	const entries = [];
	for (const entry of dirents) {
		if (entry.name.startsWith(".")) continue;
		const full = join(target, entry.name);
		let info;
		try {
			info = statSync(full);
		} catch {
			continue;
		}
		if (info.isDirectory()) entries.push({
			name: entry.name,
			path: full,
			kind: "directory"
		});
		else if (info.isFile() && isProgramFile(full, entry.name)) entries.push({
			name: entry.name,
			path: full,
			kind: "file"
		});
	}
	entries.sort((left, right) => {
		const kindOrder = Number(left.kind === "file") - Number(right.kind === "file");
		if (kindOrder !== 0) return kindOrder;
		if (left.kind === "file") {
			const priorityOrder = programPriority(left.name) - programPriority(right.name);
			if (priorityOrder !== 0) return priorityOrder;
		}
		return left.name.localeCompare(right.name, void 0, { sensitivity: "base" });
	});
	const truncated = entries.length > 500;
	if (truncated) entries.length = 500;
	const parentPath = dirname(target);
	return {
		path: target,
		parent: parentPath === target ? null : parentPath,
		home,
		roots: pickerRoots(),
		entries,
		truncated
	};
}
//#endregion
//#region src/host/guard.ts
function isIPv4Loopback(value) {
	const parts = value.split(".");
	return parts.length === 4 && parts[0] === "127" && parts.every((part) => /^\d{1,3}$/.test(part) && Number(part) <= 255);
}
function isLoopbackAddress(address) {
	if (address === void 0) return false;
	const normalized = address.toLowerCase();
	if (normalized === "::1") return true;
	if (normalized.startsWith("::ffff:")) return isIPv4Loopback(normalized.slice(7));
	return isIPv4Loopback(normalized);
}
function isLoopbackHostname(hostname) {
	if (hostname === "localhost" || hostname === "[::1]") return true;
	return isIPv4Loopback(hostname);
}
function hasBrowserAuthCookie(header) {
	if (header === void 0) return false;
	return header.split(";").some((segment) => {
		const name = segment.split("=", 1)[0]?.trim() ?? "";
		return name === "dsh-desktop-session" || name.startsWith("dsh-auth-");
	});
}
/** Whether one incoming request may access the Voice CLI routes. */
function isTrustedLocalRequest(request) {
	if (!isLoopbackAddress(request.socket.remoteAddress)) return false;
	const hostHeader = request.headers.host;
	if (typeof hostHeader !== "string" || hostHeader === "") return false;
	let hostUrl;
	try {
		hostUrl = new URL("http://" + hostHeader);
	} catch {
		return false;
	}
	if (!isLoopbackHostname(hostUrl.hostname)) return false;
	const site = request.headers["sec-fetch-site"];
	if (site === "cross-site") return false;
	const origin = request.headers.origin;
	if (origin !== void 0) try {
		if (new URL(origin).host !== hostUrl.host) return false;
	} catch {
		return false;
	}
	return site === "same-origin" || origin !== void 0 || hasBrowserAuthCookie(request.headers.cookie);
}
//#endregion
//#region src/host/http.ts
const MAX_JSON_BODY = 32 * 1024;
var BodyTooLargeError = class extends Error {
	constructor() {
		super("request body too large");
		this.name = "BodyTooLargeError";
	}
};
/** Read at most limit bytes from a request, failing with BodyTooLargeError. */
async function readRequestBody(req, limit) {
	const chunks = [];
	let size = 0;
	for await (const chunk of req) {
		const buffer = chunk;
		size += buffer.length;
		if (size > limit) throw new BodyTooLargeError();
		chunks.push(buffer);
	}
	return Buffer.concat(chunks);
}
async function readJsonBody(req, limit = MAX_JSON_BODY) {
	const raw = (await readRequestBody(req, limit)).toString("utf8");
	return JSON.parse(raw);
}
const JSON_HEADERS = {
	"content-type": "application/json; charset=utf-8",
	"cache-control": "no-store",
	"x-content-type-options": "nosniff",
	"referrer-policy": "no-referrer"
};
function writeJson(res, status, body, headers = {}) {
	if (res.writableEnded || res.destroyed) return;
	res.writeHead(status, {
		...JSON_HEADERS,
		...headers
	});
	res.end(JSON.stringify(body));
}
function writeApiError(res, status, code, headers = {}) {
	writeJson(res, status, {
		ok: false,
		error: { code }
	}, headers);
}
//#endregion
//#region src/host/native-file-picker.ts
/** Open the host operating system's native file dialog for the audio.cpp executable. */
const PICKER_TIMEOUT_MS = 1800 * 1e3;
const DEFAULT_TITLE = "Choose the audio.cpp program";
/** Native dialogs only make sense in a local interactive desktop session. */
function hasLocalDesktop(env) {
	if (env.SSH_CONNECTION !== void 0 || env.SSH_CLIENT !== void 0 || env.SSH_TTY !== void 0) return false;
	if (process.platform === "win32" || process.platform === "darwin") return true;
	if (process.platform === "linux") return Boolean(env.DISPLAY || env.WAYLAND_DISPLAY);
	return false;
}
/** Choose a useful starting folder and suggested file name from the saved CLI path. */
function resolveStart(initialPath) {
	const home = resolve(homedir());
	const defaultName = process.platform === "win32" ? "audiocpp_cli.exe" : "audiocpp_cli";
	if (initialPath === "" || !isAbsolute(initialPath)) return {
		directory: home,
		fileName: defaultName
	};
	const target = resolve(initialPath);
	try {
		const info = statSync(target);
		if (info.isFile()) return {
			directory: dirname(target),
			fileName: basename(target)
		};
		if (info.isDirectory()) return {
			directory: target,
			fileName: defaultName
		};
	} catch {}
	const parent = dirname(target);
	try {
		if (statSync(parent).isDirectory()) return {
			directory: parent,
			fileName: basename(target)
		};
	} catch {}
	return {
		directory: home,
		fileName: defaultName
	};
}
function runPickerCommand(command, args, env) {
	return new Promise((resolveResult) => {
		let child;
		try {
			child = spawn(command, args, {
				env: {
					...process.env,
					...env
				},
				windowsHide: true,
				stdio: [
					"ignore",
					"pipe",
					"pipe"
				]
			});
		} catch (error) {
			resolveResult({
				code: null,
				stdout: "",
				stderr: "",
				spawnError: error
			});
			return;
		}
		let settled = false;
		let timer;
		let stdout = "";
		let stderr = "";
		const finish = (result) => {
			if (settled) return;
			settled = true;
			if (timer !== void 0) clearTimeout(timer);
			resolveResult(result);
		};
		child.stdout?.setEncoding("utf8");
		child.stderr?.setEncoding("utf8");
		child.stdout?.on("data", (chunk) => {
			stdout += chunk;
		});
		child.stderr?.on("data", (chunk) => {
			stderr += chunk;
		});
		child.on("error", (error) => {
			finish({
				code: null,
				stdout,
				stderr,
				spawnError: error
			});
		});
		child.on("close", (code) => {
			finish({
				code,
				stdout,
				stderr
			});
		});
		timer = setTimeout(() => {
			if (child.exitCode === null) child.kill();
		}, PICKER_TIMEOUT_MS);
		timer.unref?.();
	});
}
function windowsScript() {
	return [
		"[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)",
		"Add-Type -AssemblyName System.Windows.Forms",
		"$dialog = New-Object System.Windows.Forms.OpenFileDialog",
		"$dialog.Title = $env:VOICE_CLI_PICKER_TITLE",
		"$dialog.Filter = '*.exe'",
		"$dialog.CheckFileExists = $true",
		"$dialog.CheckPathExists = $true",
		"$dialog.Multiselect = $false",
		"$dialog.RestoreDirectory = $true",
		"$start = $env:VOICE_CLI_PICKER_START",
		"if ($start -and (Test-Path -LiteralPath $start -PathType Container)) { $dialog.InitialDirectory = $start }",
		"$name = $env:VOICE_CLI_PICKER_FILE",
		"if ($name) { $dialog.FileName = $name }",
		"$owner = New-Object System.Windows.Forms.Form",
		"$owner.TopMost = $true",
		"$owner.ShowInTaskbar = $false",
		"$owner.FormBorderStyle = [System.Windows.Forms.FormBorderStyle]::None",
		"$owner.StartPosition = [System.Windows.Forms.FormStartPosition]::Manual",
		"$owner.Location = New-Object System.Drawing.Point(-30000, -30000)",
		"$owner.Opacity = 0",
		"$owner.Size = New-Object System.Drawing.Size(1, 1)",
		"$result = $dialog.ShowDialog($owner)",
		"$owner.Dispose()",
		"if ($result -eq [System.Windows.Forms.DialogResult]::OK) { [Console]::Out.Write($dialog.FileName); exit 0 }",
		"exit 2"
	].join("\n");
}
async function pickOnWindows(title, start) {
	const result = await runPickerCommand("powershell.exe", [
		"-NoProfile",
		"-STA",
		"-WindowStyle",
		"Hidden",
		"-Command",
		windowsScript()
	], {
		VOICE_CLI_PICKER_TITLE: title,
		VOICE_CLI_PICKER_START: start.directory,
		VOICE_CLI_PICKER_FILE: start.fileName
	});
	if (result.spawnError || result.code === null) return { outcome: "unavailable" };
	if (result.code === 0) {
		const picked = result.stdout.trim();
		return picked !== "" ? {
			outcome: "picked",
			path: picked
		} : { outcome: "unavailable" };
	}
	return result.code === 2 ? { outcome: "cancelled" } : { outcome: "unavailable" };
}
/**
* macOS `osascript` invocation. The title and start folder travel as argv
* after `--` and are read back as `item 1/2 of argv`, so a localized title
* or a path with quotes can never break out of the AppleScript text.
*/
function buildMacPickerCommand(title, startDir) {
	return {
		command: "osascript",
		args: [
			"-e",
			[
				"on run argv",
				"  set promptText to item 1 of argv",
				"  set startDir to item 2 of argv",
				"  if startDir is \"\" then",
				"    set chosen to choose file with prompt promptText",
				"  else",
				"    set chosen to choose file with prompt promptText default location (POSIX file startDir)",
				"  end if",
				"  return POSIX path of chosen",
				"end run"
			].join("\n"),
			"--",
			title,
			startDir
		],
		env: {}
	};
}
/** Map an `osascript` result to a pick: exit 0 picks, -128/user-cancel cancels. */
function interpretMacPickerResult(result) {
	if (result.spawnError || result.code === null) return { outcome: "unavailable" };
	if (result.code === 0) {
		const picked = result.stdout.trim();
		return picked !== "" ? {
			outcome: "picked",
			path: picked
		} : { outcome: "unavailable" };
	}
	return /user cancel|-128/i.test(result.stderr) ? { outcome: "cancelled" } : { outcome: "unavailable" };
}
async function pickOnMac(title, start) {
	const invocation = buildMacPickerCommand(title, start.directory);
	return interpretMacPickerResult(await runPickerCommand(invocation.command, invocation.args, invocation.env));
}
/** `zenity` invocation; `--filename` ends with a slash so it opens as a folder. */
function buildZenityPickerCommand(title, startDir) {
	const startPath = startDir.endsWith("/") ? startDir : `${startDir}/`;
	return {
		command: "zenity",
		args: [
			"--file-selection",
			`--title=${title}`,
			`--filename=${startPath}`
		],
		env: {}
	};
}
/** `kdialog` fallback invocation, used only when `zenity` cannot start at all. */
function buildKdialogPickerCommand(title, startDir) {
	return {
		command: "kdialog",
		args: [
			"--getopenfilename",
			startDir,
			"--title",
			title
		],
		env: {}
	};
}
/** zenity and kdialog both report a chosen file on stdout with exit 0, and 1 on cancel. */
function interpretPosixPickerResult(result) {
	if (result.spawnError || result.code === null) return { outcome: "unavailable" };
	if (result.code === 0) {
		const picked = result.stdout.trim();
		return picked !== "" ? {
			outcome: "picked",
			path: picked
		} : { outcome: "unavailable" };
	}
	return result.code === 1 ? { outcome: "cancelled" } : { outcome: "unavailable" };
}
async function pickOnLinux(title, start) {
	const zenityInvocation = buildZenityPickerCommand(title, start.directory);
	const zenity = await runPickerCommand(zenityInvocation.command, zenityInvocation.args, zenityInvocation.env);
	if (!zenity.spawnError) return interpretPosixPickerResult(zenity);
	const kdialogInvocation = buildKdialogPickerCommand(title, start.directory);
	return interpretPosixPickerResult(await runPickerCommand(kdialogInvocation.command, kdialogInvocation.args, kdialogInvocation.env));
}
/**
* Ask the host's operating system for an executable file. Returns unavailable,
* never throws, when this is a remote/headless session or the dialog helper
* cannot run, so the client can fall back to its in-app chooser.
* @param options - current configured path and localized dialog title.
* @returns the picked path, cancellation, or unavailability for fallback.
*/
async function pickNativeProgramFile(options = {}) {
	if (!hasLocalDesktop(process.env)) return { outcome: "unavailable" };
	const title = options.title?.trim() || DEFAULT_TITLE;
	const start = resolveStart(options.initialPath?.trim() ?? "");
	try {
		if (process.platform === "win32") return await pickOnWindows(title, start);
		if (process.platform === "darwin") return await pickOnMac(title, start);
		if (process.platform === "linux") return await pickOnLinux(title, start);
		return { outcome: "unavailable" };
	} catch {
		return { outcome: "unavailable" };
	}
}
//#endregion
//#region src/host/routes.ts
function errorStatus(code) {
	switch (code) {
		case "invalid-request":
		case "invalid-audio":
		case "audio-too-long":
		case "text-too-long": return 400;
		case "forbidden": return 403;
		case "unknown-package": return 404;
		case "method-not-allowed": return 405;
		case "request-too-large": return 413;
		case "empty": return 422;
		case "busy":
		case "download-busy":
		case "insufficient-disk-space":
		case "model-active":
		case "config-save-failed": return 409;
		case "cancelled": return 499;
		case "timeout": return 504;
		case "internal": return 500;
		default: return 503;
	}
}
function methodNotAllowed(res, allow) {
	writeApiError(res, 405, "method-not-allowed", { allow });
}
function guard(req, res) {
	if (isTrustedLocalRequest(req)) return true;
	writeApiError(res, 403, "forbidden");
	return false;
}
/**
* Build the exact routes. Each handler owns its response lifecycle and
* relies on the plugin's local browser fence rather than DSH peer auth.
*/
function makeVoiceCliRoutes(service, saveSettings) {
	const route = (path, handler) => ({
		kind: "exact",
		path: `${API_PREFIX}${path}`,
		auth: "anonymous",
		handler
	});
	return [
		route("/status", async (req, res) => {
			if (!guard(req, res)) return;
			if (req.method !== "GET") return methodNotAllowed(res, "GET");
			try {
				const refresh = new URL(req.url ?? "/", "http://127.0.0.1").searchParams.get("refresh") === "1";
				writeJson(res, 200, await service.status(refresh));
			} catch (error) {
				console.warn("[dsh-plugin-voice-cli] status failed:", error);
				writeApiError(res, 500, "internal");
			}
		}),
		route("/config", async (req, res) => {
			if (!guard(req, res)) return;
			if (req.method !== "POST") return methodNotAllowed(res, "POST");
			let input;
			try {
				input = await readJsonBody(req);
			} catch (error) {
				if (error instanceof BodyTooLargeError) return writeApiError(res, 413, "request-too-large");
				return writeApiError(res, 400, "invalid-request");
			}
			const parsed = parseSettingsPatch(input);
			if (!parsed.ok) return writeApiError(res, 400, "invalid-request");
			if (service.isDownloading()) return writeApiError(res, 409, "download-busy");
			try {
				await saveSettings(parsed.patch);
				service.refresh();
				writeJson(res, 200, { ok: true });
			} catch (error) {
				if (error instanceof VoiceCliError) {
					if (error.technical !== void 0) console.warn(`[dsh-plugin-voice-cli] saving settings failed (${error.code}): ${error.technical}`);
					return writeApiError(res, errorStatus(error.code), error.code);
				}
				console.warn("[dsh-plugin-voice-cli] saving settings failed:", error);
				writeApiError(res, 500, "config-save-failed");
			}
		}),
		route("/picker/files", async (req, res) => {
			if (!guard(req, res)) return;
			if (req.method !== "POST") return methodNotAllowed(res, "POST");
			let input;
			try {
				input = await readJsonBody(req, 4096);
			} catch (error) {
				if (error instanceof BodyTooLargeError) return writeApiError(res, 413, "request-too-large");
				return writeApiError(res, 400, "invalid-request");
			}
			if (typeof input !== "object" || input === null || Array.isArray(input)) return writeApiError(res, 400, "invalid-request");
			const rawPath = input.path;
			const requested = rawPath === void 0 ? "" : typeof rawPath === "string" ? rawPath.trim() : null;
			if (requested === null || requested.length > 2048 || requested !== "" && !isAbsolute(requested)) return writeApiError(res, 400, "invalid-request");
			try {
				writeJson(res, 200, {
					ok: true,
					...listPickerDirectory(requested)
				});
			} catch {
				writeApiError(res, 400, "invalid-request");
			}
		}),
		route("/picker/native", async (req, res) => {
			if (!guard(req, res)) return;
			if (req.method !== "POST") return methodNotAllowed(res, "POST");
			let input;
			try {
				input = await readJsonBody(req, 4096);
			} catch (error) {
				if (error instanceof BodyTooLargeError) return writeApiError(res, 413, "request-too-large");
				return writeApiError(res, 400, "invalid-request");
			}
			if (typeof input !== "object" || input === null || Array.isArray(input)) return writeApiError(res, 400, "invalid-request");
			const rawInitial = input.initialPath;
			const rawTitle = input.title;
			const initialPath = rawInitial === void 0 ? "" : typeof rawInitial === "string" ? rawInitial.trim() : null;
			const title = rawTitle === void 0 ? "" : typeof rawTitle === "string" ? rawTitle.trim() : null;
			if (initialPath === null || title === null || initialPath.length > 2048 || title.length > 200) return writeApiError(res, 400, "invalid-request");
			writeJson(res, 200, {
				ok: true,
				...await pickNativeProgramFile({
					initialPath,
					title
				})
			});
		}),
		route("/cli/detect", async (req, res) => {
			if (!guard(req, res)) return;
			if (req.method !== "POST") return methodNotAllowed(res, "POST");
			try {
				const found = await service.detectCli(true);
				writeJson(res, 200, found === void 0 ? {
					ok: true,
					outcome: "not-found"
				} : {
					ok: true,
					outcome: "found",
					path: found.path,
					version: found.version
				});
			} catch (error) {
				console.warn("[dsh-plugin-voice-cli] CLI detection failed:", error);
				writeApiError(res, 500, "internal");
			}
		}),
		route("/transcribe", async (req, res) => {
			if (!guard(req, res)) return;
			if (req.method !== "POST") return methodNotAllowed(res, "POST");
			const contentType = (req.headers["content-type"] ?? "").toLowerCase();
			if (!contentType.startsWith("audio/wav") && !contentType.startsWith("application/octet-stream")) return writeApiError(res, 400, "invalid-audio");
			let audio;
			try {
				audio = await readRequestBody(req, MAX_UPLOAD_BYTES);
			} catch (error) {
				if (error instanceof BodyTooLargeError) return writeApiError(res, 413, "request-too-large");
				return writeApiError(res, 400, "invalid-request");
			}
			const controller = new AbortController();
			const onClose = () => {
				if (!res.writableEnded) controller.abort();
			};
			res.on("close", onClose);
			try {
				writeJson(res, 200, {
					ok: true,
					text: await service.transcribe(audio, controller.signal)
				});
			} catch (error) {
				if (error instanceof VoiceCliError) writeApiError(res, errorStatus(error.code), error.code);
				else {
					console.warn("[dsh-plugin-voice-cli] transcribe failed:", error);
					writeApiError(res, 500, "internal");
				}
			} finally {
				res.off("close", onClose);
			}
		}),
		route("/speak", async (req, res) => {
			if (!guard(req, res)) return;
			if (req.method !== "POST") return methodNotAllowed(res, "POST");
			let input;
			try {
				input = await readJsonBody(req, 73024);
			} catch (error) {
				if (error instanceof BodyTooLargeError) return writeApiError(res, 413, "request-too-large");
				return writeApiError(res, 400, "invalid-request");
			}
			if (typeof input !== "object" || input === null || Array.isArray(input)) return writeApiError(res, 400, "invalid-request");
			const text = input.text;
			if (typeof text !== "string") return writeApiError(res, 400, "invalid-request");
			const controller = new AbortController();
			const onClose = () => {
				if (!res.writableEnded) controller.abort();
			};
			res.on("close", onClose);
			try {
				const audio = await service.speak(text, controller.signal);
				if (res.writableEnded || res.destroyed) return;
				if (audio.byteLength > 100663296) return writeApiError(res, 500, "internal");
				res.writeHead(200, {
					"content-type": "audio/wav",
					"content-length": String(audio.byteLength),
					"cache-control": "no-store",
					"x-content-type-options": "nosniff",
					"referrer-policy": "no-referrer"
				});
				res.end(Buffer.from(audio.buffer, audio.byteOffset, audio.byteLength));
			} catch (error) {
				if (error instanceof VoiceCliError) writeApiError(res, errorStatus(error.code), error.code);
				else {
					console.warn("[dsh-plugin-voice-cli] speak failed:", error);
					writeApiError(res, 500, "internal");
				}
			} finally {
				res.off("close", onClose);
			}
		}),
		route("/download", async (req, res) => {
			if (!guard(req, res)) return;
			if (req.method !== "POST") return methodNotAllowed(res, "POST");
			let input;
			try {
				input = await readJsonBody(req, 4096);
			} catch (error) {
				if (error instanceof BodyTooLargeError) return writeApiError(res, 413, "request-too-large");
				return writeApiError(res, 400, "invalid-request");
			}
			if (typeof input !== "object" || input === null || Array.isArray(input)) return writeApiError(res, 400, "invalid-request");
			const packageId = input.packageId;
			if (typeof packageId !== "string" || !/^[a-z0-9_]{1,128}$/.test(packageId)) return writeApiError(res, 400, "invalid-request");
			try {
				const started = await service.startDownload(packageId);
				if (!started.ok) return started.error === "busy" ? writeApiError(res, 409, "download-busy") : writeApiError(res, 503, "download-unavailable");
				writeJson(res, 200, { ok: true });
			} catch (error) {
				if (error instanceof VoiceCliError) {
					if (error.technical !== void 0) console.warn(`[dsh-plugin-voice-cli] download failed to start (${error.code}): ${error.technical}`);
					return writeApiError(res, errorStatus(error.code), error.code);
				}
				console.warn("[dsh-plugin-voice-cli] download failed to start:", error);
				writeApiError(res, 500, "internal");
			}
		}),
		route("/download/cancel", async (req, res) => {
			if (!guard(req, res)) return;
			if (req.method !== "POST") return methodNotAllowed(res, "POST");
			writeJson(res, 200, {
				ok: true,
				cancelled: service.cancelDownload()
			});
		}),
		route("/model/remove", async (req, res) => {
			if (!guard(req, res)) return;
			if (req.method !== "POST") return methodNotAllowed(res, "POST");
			let input;
			try {
				input = await readJsonBody(req, 4096);
			} catch (error) {
				if (error instanceof BodyTooLargeError) return writeApiError(res, 413, "request-too-large");
				return writeApiError(res, 400, "invalid-request");
			}
			if (typeof input !== "object" || input === null || Array.isArray(input)) return writeApiError(res, 400, "invalid-request");
			const modelId = input.modelId;
			if (typeof modelId !== "string" || !/^[a-z0-9_]{1,128}$/.test(modelId)) return writeApiError(res, 400, "invalid-request");
			try {
				writeJson(res, 200, {
					ok: true,
					freedBytes: service.removeInstalledModel(modelId)
				});
			} catch (error) {
				if (error instanceof VoiceCliError) {
					if (error.technical !== void 0) console.warn(`[dsh-plugin-voice-cli] model removal refused (${error.code}): ${error.technical}`);
					return writeApiError(res, errorStatus(error.code), error.code);
				}
				console.warn("[dsh-plugin-voice-cli] model removal failed:", error);
				writeApiError(res, 500, "internal");
			}
		})
	];
}
//#endregion
//#region src/host/install-layout.ts
/**
* Where an audio.cpp installation keeps its program, model catalog, and
* model manager, across three layouts:
*
* - Portable release archive: everything sits in one folder beside
*   `audiocpp_cli` (`model_specs/`, `tools/`, `models/`).
* - A direct Homebrew keg path, for example
*   `<prefix>/Cellar/audio-cpp/0.9.9/libexec/bin/audiocpp_cli`, with
*   `model_specs/` and `tools/` in the `libexec` folder.
* - The Homebrew command in `<prefix>/bin/audiocpp_cli`. That entry is a
*   small exec wrapper script (and `<prefix>/opt/audio-cpp` is a symlink to
*   the current keg), so the real program folder is only found by following
*   the wrapper target, the symlink, or the `opt` link — never by assuming
*   `model_specs` sits beside the wrapper.
*
* Every filesystem probe here is best-effort: a missing file simply removes
* that seed, and callers fall back to the portable layout beside the
* configured program path exactly as before.
*/
/** Brew prefixes whose `bin/audiocpp_cli` is a keg wrapper when a marker exists. */
const KNOWN_BREW_PREFIXES = [
	"/opt/homebrew",
	"/usr/local",
	"/home/linuxbrew/.linuxbrew"
];
const MAX_WRAPPER_BYTES = 64 * 1024;
function pathApiFor(platform) {
	return platform === "win32" ? win32 : posix;
}
function normalizeAbsolute(api, value) {
	return api.isAbsolute(value) ? api.normalize(value) : api.resolve(value);
}
function dedupe(values) {
	const seen = /* @__PURE__ */ new Set();
	const result = [];
	for (const value of values) {
		if (value === "" || seen.has(value)) continue;
		seen.add(value);
		result.push(value);
	}
	return result;
}
function compareVersionsDescending(left, right) {
	const parse = (version) => version.split(/[^0-9]+/).filter((part) => part !== "").map((part) => Number(part));
	const a = parse(left);
	const b = parse(right);
	const length = Math.max(a.length, b.length);
	for (let index = 0; index < length; index += 1) {
		const difference = (b[index] ?? 0) - (a[index] ?? 0);
		if (difference !== 0) return difference;
	}
	return right.localeCompare(left);
}
/**
* Parse a Homebrew exec wrapper script (`exec "<target>" "$@"`) and return
* the absolute program it launches, or undefined when the text is not such a
* wrapper. Only quoted paths naming an audio.cpp program are accepted, so a
* real ELF/Mach-O binary (which contains NUL bytes) can never match.
* @param content - candidate wrapper script text.
* @returns the wrapped program path, or undefined.
*/
function unwrapExecWrapper(content) {
	if (content === "" || content.length > MAX_WRAPPER_BYTES || content.includes("\0")) return void 0;
	for (const pattern of [/(?:^|[\s;])exec\s+(?:"([^"]+)"|'([^']+)'|([^\s;"']+))/gm, /["']((?:\/|[A-Za-z]:[\\/])[^"']+)["']/g]) {
		let match;
		while ((match = pattern.exec(content)) !== null) {
			const candidate = (match[1] ?? match[2] ?? match[3] ?? "").trim();
			if (candidate === "" || !(candidate.startsWith("/") || /^[A-Za-z]:[\\/]/.test(candidate))) continue;
			const name = candidate.slice(Math.max(candidate.lastIndexOf("/"), candidate.lastIndexOf("\\")) + 1);
			if (/^audiocpp_(?:cli|model_manager)(?:\.exe)?$/.test(name)) return candidate;
		}
	}
}
function wrapperTargetOf(path) {
	try {
		const info = statSync(path);
		if (!info.isFile() || info.size > MAX_WRAPPER_BYTES) return void 0;
		return unwrapExecWrapper(readFileSync(path, "utf8"));
	} catch {
		return;
	}
}
function realpathOf(path) {
	try {
		return realpathSync(path);
	} catch {
		return;
	}
}
/**
* Canonical form of a root that passes through a Homebrew `opt/audio-cpp`
* symlink: resolve the link itself to the Cellar keg it points at, so the
* opt spelling and the Cellar spelling collapse to one candidate (and the
* Cellar path, which survives `brew upgrade` reasoning, is what callers
* report). Roots without an opt segment, and unresolved links, pass through.
*/
function canonicalOptRoot(root, api, useFs) {
	if (!useFs) return root;
	const segments = root.split(api.sep);
	const index = segments.findIndex((segment, position) => segment === "opt" && segments[position + 1] === "audio-cpp");
	if (index < 0) return root;
	const resolvedRoot = realpathOf(root);
	if (resolvedRoot !== void 0 && resolvedRoot.split(api.sep).includes("Cellar")) return resolvedRoot;
	const real = realpathOf(segments.slice(0, index + 2).join(api.sep) || api.sep);
	if (real === void 0) return root;
	const suffix = segments.slice(index + 2);
	return suffix.length > 0 ? api.join(real, ...suffix) : real;
}
/**
* Seed file paths for one configured program: as written, realpath, wrapper
* target. Filesystem seeds are skipped when a caller asks about another
* platform's paths, so pure path derivation stays deterministic in tests.
*/
function seedPathsFor(cliPath, api, useFs) {
	if (cliPath === "" || !api.isAbsolute(cliPath)) return [];
	const seeds = [];
	const asWritten = normalizeAbsolute(api, cliPath);
	seeds.push(asWritten);
	if (!useFs) return seeds;
	const real = realpathOf(asWritten);
	if (real !== void 0) seeds.push(normalizeAbsolute(api, real));
	for (const seed of [...seeds]) {
		const target = wrapperTargetOf(seed);
		if (target !== void 0) seeds.push(normalizeAbsolute(api, target));
	}
	return dedupe(seeds);
}
/** Parent folders that may be the release root for one program file path. */
function rootsFromFilePath(filePath, api) {
	const dir = api.dirname(filePath);
	const roots = [dir];
	const dirName = api.basename(dir);
	if (dirName === "bin" || dirName === "libexec") {
		const parent = api.dirname(dir);
		if (parent !== dir) {
			roots.push(parent);
			if (api.basename(parent) === "libexec") {
				const keg = api.dirname(parent);
				if (keg !== parent) roots.push(keg);
			}
		}
	}
	return roots;
}
function brewPrefixFromPath(filePath, api) {
	const segments = filePath.split(api.sep);
	const joinSegments = (count) => {
		const joined = segments.slice(0, count).join(api.sep);
		return joined === "" && filePath.startsWith(api.sep) ? api.sep : joined;
	};
	for (let index = 1; index < segments.length - 1; index += 1) if (segments[index] === "Cellar" && segments[index + 1] === "audio-cpp") return {
		prefix: joinSegments(index),
		certain: true
	};
	for (let index = 1; index < segments.length - 1; index += 1) if (segments[index] === "opt" && segments[index + 1] === "audio-cpp") return {
		prefix: joinSegments(index),
		certain: true
	};
	const dir = api.dirname(filePath);
	if (api.basename(dir) === "bin") {
		const prefix = api.dirname(dir);
		if (KNOWN_BREW_PREFIXES.includes(prefix)) return {
			prefix,
			certain: false
		};
	}
}
function defaultHasBrewMarker(prefix, api) {
	try {
		return existsSync(api.join(prefix, "opt", "audio-cpp")) || existsSync(api.join(prefix, "Cellar", "audio-cpp"));
	} catch {
		return false;
	}
}
function defaultCellarVersions(prefix, api) {
	try {
		return readdirSync(api.join(prefix, "Cellar", "audio-cpp"), { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => entry.name).sort(compareVersionsDescending);
	} catch {
		return [];
	}
}
/**
* The brew prefix an installation belongs to, when it is provably Homebrew:
* a Cellar/opt path segment always counts; a plain `<prefix>/bin` program
* counts only when the matching opt or Cellar marker exists on disk.
* @param cliPath - configured program path, any layout.
* @param options - platform and test seams.
* @returns the brew prefix, or undefined for portable installs.
*/
function brewPrefixForCliPath(cliPath, options = {}) {
	const platform = options.platform ?? process.platform;
	const api = pathApiFor(platform);
	const hasMarker = options.hasBrewMarker ?? ((prefix) => defaultHasBrewMarker(prefix, api));
	for (const seed of seedPathsFor(cliPath, api, platform === process.platform)) {
		const found = brewPrefixFromPath(seed, api);
		if (found === void 0) continue;
		if (found.certain || hasMarker(found.prefix)) return found.prefix;
	}
}
/**
* Ordered folders that may hold `model_specs/`, `tools/`, or a `bin/` folder
* for this program: its own folder first (portable layout), then the keg and
* `libexec` parents, then the stable `opt` link and installed Cellar kegs.
* @param cliPath - configured program path, any layout.
* @param options - platform and test seams.
* @returns de-duplicated candidate release roots, best first.
*/
function installRootsForCli(cliPath, options = {}) {
	const platform = options.platform ?? process.platform;
	const api = pathApiFor(platform);
	const seeds = seedPathsFor(cliPath, api, platform === process.platform);
	const roots = [];
	const prefixes = [];
	for (const seed of seeds) {
		roots.push(...rootsFromFilePath(seed, api));
		const found = brewPrefixFromPath(seed, api);
		if (found !== void 0 && !prefixes.includes(found.prefix)) prefixes.push(found.prefix);
	}
	const cellarVersions = options.cellarVersions ?? ((prefix) => defaultCellarVersions(prefix, api));
	for (const prefix of prefixes) {
		roots.push(api.join(prefix, "opt", "audio-cpp", "libexec"));
		roots.push(api.join(prefix, "opt", "audio-cpp"));
		for (const version of cellarVersions(prefix)) {
			roots.push(api.join(prefix, "Cellar", "audio-cpp", version, "libexec"));
			roots.push(api.join(prefix, "Cellar", "audio-cpp", version));
		}
	}
	const useFs = platform === process.platform;
	return dedupe(roots.map((root) => normalizeAbsolute(api, canonicalOptRoot(normalizeAbsolute(api, root), api, useFs))));
}
/**
* Candidate roots derived from a program *folder* (for callers that only
* know the folder beside the program, such as the legacy catalog lookup).
* @param cliDir - folder that directly contains the program.
* @param options - platform and test seams.
* @returns the same candidates {@link installRootsForCli} would return.
*/
function installRootsForCliDir(cliDir, options = {}) {
	if (cliDir === "") return [];
	const platform = options.platform ?? process.platform;
	const api = pathApiFor(platform);
	return installRootsForCli(api.join(normalizeAbsolute(api, cliDir), platform === "win32" ? "audiocpp_cli.exe" : "audiocpp_cli"), options);
}
/**
* Plain candidate paths for files under every install root, in root order.
* Callers filter by existence, so extra candidates are harmless misses.
* @param cliPath - configured program path, any layout.
* @param relativePaths - one relative path (segments) per candidate shape.
* @param options - platform and test seams.
* @returns de-duplicated absolute candidate paths, best first.
*/
function installFileCandidates(cliPath, relativePaths, options = {}) {
	const api = pathApiFor(options.platform ?? process.platform);
	const candidates = [];
	for (const root of installRootsForCli(cliPath, options)) for (const relative of relativePaths) candidates.push(api.join(root, ...relative));
	return dedupe(candidates);
}
/**
* Folder the plugin should use for models when none is configured. Portable
* installs keep `models` beside the program. Homebrew installs use
* `<prefix>/var/audio-cpp/models`, the folder the formula points the tools
* at, so models survive `brew upgrade` instead of living in a versioned keg
* or beside the `bin` wrapper.
* @param cliPath - configured program path, any layout.
* @param options - platform and test seams.
* @returns the default models folder, or an empty string without a program.
*/
function defaultModelsRootForCli(cliPath, options = {}) {
	if (cliPath === "") return "";
	const api = pathApiFor(options.platform ?? process.platform);
	const prefix = brewPrefixForCliPath(cliPath, options);
	if (prefix !== void 0) return api.join(prefix, "var", "audio-cpp", "models");
	return api.join(api.dirname(normalizeAbsolute(api, cliPath)), "models");
}
//#endregion
//#region src/host/catalog.ts
/**
* audio.cpp model catalog and installed-package discovery.
*
* The release ships model_specs/*.json describing every family and package.
* A package is usable for dictation here when its family is an ASR family
* (category `asr` with an `asr` task), the package declares the GGUF format,
* and its whole declared file set is installable by the audio.cpp model
* manager. Single-GGUF packages are admitted as before; a package carrying
* several GGUF files is admitted only for a mono-task ASR family whose spec
* `sources` declare how the runtime combines the files — every required
* file/tensor other than the standalone GGUF itself must be one of the
* declared package files, never a guessed naming convention. A package is
* detected as installed when every declared file is present, non-empty, at
* the location described by the spec's target_directory.
*
* Speech-detection (VAD) families — specs whose tasks include `vad` — are
* parsed by the same package rules and tracked apart from ASR models
* (Catalog.vadModels/vadDownloads): they trim silence around dictations and
* are never offered as speech-recognition models.
*
* Reading-voice (TTS) families are admitted only when the spec is a
* mono-task `tts` family whose packages are single-GGUF and installable by
* the same rules, and whose request options never require a reference
* voice: a reading voice must work from the text alone, so cloning and
* multi-task families (where `tts` may mean "clone this reference") stay
* unlisted. Their built-in voices are read from the spec's `voice_id`
* request option (or its `ui.builtin_voices`) and tracked apart from ASR
* models (Catalog.ttsModels/ttsDownloads).
*/
/** Family preference for automatic selection; small, fast multilingual models first. */
const FAMILY_PREFERENCE = [
	"parakeet_tdt",
	"qwen3_asr",
	"crisperwhisper",
	"cohere_asr2",
	"cohere_asr",
	"nemotron_asr",
	"voxtral_realtime",
	"granite5asr",
	"canary_asr",
	"sense_asr"
];
function familyRank(family) {
	const index = FAMILY_PREFERENCE.indexOf(family);
	return index === -1 ? FAMILY_PREFERENCE.length : index;
}
function text(value) {
	return typeof value === "string" ? value.trim() : "";
}
function stringList(value) {
	if (!Array.isArray(value)) return [];
	return value.filter((item) => typeof item === "string" && item.trim() !== "").map((item) => item.trim());
}
function acceptsLanguageOption(options) {
	if (typeof options !== "object" || options === null) return false;
	const request = options.request;
	if (!Array.isArray(request)) return false;
	return request.some((entry) => typeof entry === "object" && entry !== null && entry.name === "language");
}
function requestOptionsOf(spec) {
	if (typeof spec.options !== "object" || spec.options === null) return [];
	const request = spec.options.request;
	if (!Array.isArray(request)) return [];
	return request.filter((entry) => typeof entry === "object" && entry !== null && !Array.isArray(entry));
}
/**
* Built-in voices a spec declares for read-aloud: the `ui` block's
* `builtin_voices`/`default_voice` when present (the list the binary
* accepts), otherwise the `voice_id` request option's enum and default.
* A blend expression (`a+b`) is never a declared voice — only exact
* listed entries are offered, so a stored selection always names one
* real packaged voice.
*/
function specVoices(spec) {
	if (typeof spec.ui === "object" && spec.ui !== null) {
		const ui = spec.ui;
		const voices = stringList(ui.builtin_voices);
		if (voices.length > 0) {
			const declaredDefault = text(ui.default_voice);
			return {
				voices,
				defaultVoice: declaredDefault !== "" && voices.includes(declaredDefault) ? declaredDefault : voices[0]
			};
		}
	}
	const voiceOption = requestOptionsOf(spec).find((entry) => entry.name === "voice_id");
	if (voiceOption !== void 0) {
		const voices = stringList(voiceOption.values);
		if (voices.length > 0) {
			const declaredDefault = text(voiceOption.default);
			return {
				voices,
				defaultVoice: declaredDefault !== "" && voices.includes(declaredDefault) ? declaredDefault : voices[0]
			};
		}
	}
	return {
		voices: [],
		defaultVoice: ""
	};
}
function isSafeRelativePath(value) {
	if (value === "" || isAbsolute(value)) return false;
	const normalized = value.replace(/\\/g, "/");
	if (/^[A-Za-z]:/.test(normalized) || normalized.startsWith("/")) return false;
	return !normalized.split("/").some((segment) => segment === "..");
}
function resolveUnder(root, ...parts) {
	if (root === "") return void 0;
	const base = resolve(root);
	const target = resolve(base, ...parts);
	const rel = relative(base, target);
	if (rel === "" || rel.startsWith("..") || isAbsolute(rel)) return void 0;
	return target;
}
function stripInstallPrefix(file, prefix) {
	const normalized = file.replace(/\\/g, "/").replace(/^\.\//, "");
	const cleanPrefix = prefix.replace(/\\/g, "/").replace(/\/+$/, "");
	if (cleanPrefix !== "" && normalized.startsWith(cleanPrefix + "/")) return normalized.slice(cleanPrefix.length + 1);
	return normalized;
}
/** Join POSIX-style segments, returning undefined when the result escapes its base. */
function joinPosix(...parts) {
	const segments = [];
	for (const part of parts) for (const segment of part.replace(/\\/g, "/").split("/")) {
		if (segment === "" || segment === ".") continue;
		if (segment === "..") return void 0;
		segments.push(segment);
	}
	return segments.join("/");
}
/**
* Required refs of one `files`/`tensors` map in a spec source, in declaration
* order. Entries are plain strings or `{ source, prefix? }` objects; anything
* else makes the map malformed (undefined), so a multi-GGUF package is never
* admitted on a half-understood declaration.
*/
function sourceRefs(value) {
	if (value === void 0) return [];
	if (typeof value !== "object" || value === null || Array.isArray(value)) return void 0;
	const refs = [];
	for (const entry of Object.values(value)) if (typeof entry === "string") refs.push(entry);
	else if (typeof entry === "object" && entry !== null && !Array.isArray(entry)) {
		const source = entry.source;
		if (typeof source !== "string") return void 0;
		refs.push(source);
	} else return;
	return refs;
}
function parseSourceRef(ref, roots) {
	const split = ref.indexOf(":");
	if (split <= 0) return void 0;
	const rootValue = roots[ref.slice(0, split)];
	if (rootValue === void 0) return void 0;
	return {
		rootValue,
		path: ref.slice(split + 1).replace(/\\/g, "/")
	};
}
/** The first GGUF source of a spec (the one the runtime selects for a GGUF package), parsed. */
function ggufSource(spec) {
	if (!Array.isArray(spec.sources)) return void 0;
	let source;
	for (const item of spec.sources) {
		if (typeof item !== "object" || item === null || Array.isArray(item)) continue;
		const candidate = item;
		if (text(candidate.format).toLowerCase() === "gguf") {
			source = candidate;
			break;
		}
	}
	if (source === void 0) return void 0;
	if (typeof source.roots !== "object" || source.roots === null || Array.isArray(source.roots)) return void 0;
	const roots = {};
	for (const [name, value] of Object.entries(source.roots)) {
		if (typeof value !== "string") return void 0;
		roots[name] = value.replace(/\\/g, "/");
	}
	const fileRefs = sourceRefs(source.files);
	const tensorRefs = sourceRefs(source.tensors);
	if (fileRefs === void 0 || tensorRefs === void 0) return void 0;
	return {
		roots,
		fileRefs,
		tensorRefs
	};
}
/**
* Whether the spec's GGUF source lays the package out as explicit files
* (no `$gguf` standalone root). Such entry GGUFs ship without an embedded
* model spec, so transcription must pass the catalog folder explicitly.
*/
function declaresExplicitEntry(spec) {
	const source = ggufSource(spec);
	return source !== void 0 && !Object.values(source.roots).includes("$gguf");
}
/**
* Entry GGUF declared by a spec's GGUF source, for a package carrying several
* GGUF files. The runtime hands every required file/tensor to the family code
* resolved from the `--model` file's folder, so the entry must be a GGUF the
* source explicitly names as a tensor file, and every other required ref
* (outside the standalone-GGUF root, which the entry file itself satisfies)
* must resolve to a declared package file. Candidates are tried from the
* last declared tensor GGUF backwards — in the families declaring this
* shape the final tensor is the main (decoder) weights file, which is also
* the file upstream documents as `--model`. Returns undefined when the spec
* declares no such source: the package then asks for files or resolution
* rules outside its own manifest and stays unlisted rather than half-backed.
*/
function declaredEntryPoint(spec, packageFiles) {
	const source = ggufSource(spec);
	if (source === void 0) return void 0;
	const { roots, fileRefs, tensorRefs } = source;
	const required = [];
	for (const ref of [...fileRefs, ...tensorRefs]) {
		const parsed = parseSourceRef(ref, roots);
		if (parsed === void 0) return void 0;
		required.push(parsed);
	}
	const candidates = [];
	for (const ref of tensorRefs) {
		const parsed = parseSourceRef(ref, roots);
		if (parsed.rootValue === "$gguf") continue;
		if (parsed.path.toLowerCase().endsWith(".gguf") && !candidates.includes(parsed.path)) candidates.push(parsed.path);
	}
	if (candidates.length === 0) return void 0;
	const declared = new Set(packageFiles);
	for (const candidate of [...candidates].reverse()) {
		if (!declared.has(candidate)) continue;
		const entryDir = candidate.includes("/") ? candidate.slice(0, candidate.lastIndexOf("/")) : "";
		if (required.every((ref) => {
			if (ref.rootValue === "$gguf") return ref.path === "";
			const resolved = joinPosix(entryDir, ref.rootValue === "." ? "" : ref.rootValue, ref.path);
			return resolved !== void 0 && declared.has(resolved);
		})) return candidate;
	}
}
function positiveByteCount(value) {
	return typeof value === "number" && Number.isFinite(value) && value > 0 ? Math.floor(value) : null;
}
/**
* Size a spec announces for one package, when it carries one at all.
* Current audio.cpp specs rarely declare sizes, so this stays opportunistic:
* only a plausible positive number counts, and anything else is reported as
* unknown rather than guessed.
*/
function announcedSizeBytes(pkg) {
	for (const value of [
		pkg.size_bytes,
		pkg.download_size_bytes,
		pkg.total_size_bytes,
		pkg.installed_size_bytes,
		pkg.size
	]) {
		const size = positiveByteCount(value);
		if (size !== null) return size;
	}
	if (typeof pkg.download === "object" && pkg.download !== null) {
		const download = pkg.download;
		for (const value of [
			download.size_bytes,
			download.download_size_bytes,
			download.total_size_bytes,
			download.size
		]) {
			const size = positiveByteCount(value);
			if (size !== null) return size;
		}
	}
	return null;
}
function firstExistingDir(candidates) {
	const seen = /* @__PURE__ */ new Set();
	for (const candidate of candidates) {
		const normalized = resolve(candidate);
		if (seen.has(normalized)) continue;
		seen.add(normalized);
		try {
			if (statSync(normalized).isDirectory()) return normalized;
		} catch {}
	}
}
/**
* Find the model_specs directory from the folder beside the program.
* A portable release keeps it there; a Homebrew install keeps it in the
* keg's `libexec` folder, reached through the `opt` link, the Cellar, or
* the exec wrapper target (see install-layout.ts). A shared model store
* sometimes keeps a sibling copy one level above the models folder.
*/
function findSpecsDir(cliDir, modelsRoot) {
	const candidates = [];
	if (cliDir !== "") candidates.push(join(cliDir, "model_specs"));
	if (cliDir !== "") for (const root of installRootsForCliDir(cliDir)) candidates.push(join(root, "model_specs"));
	if (modelsRoot !== "") {
		candidates.push(join(dirname(resolve(modelsRoot)), "model_specs"));
		candidates.push(join(resolve(modelsRoot), "model_specs"));
	}
	return firstExistingDir(candidates);
}
/**
* Find the model_specs directory for a configured program path, following
* symlinks and Homebrew exec wrappers to the real installation folder
* before falling back to the legacy beside-the-program and model-store
* locations.
*/
function findSpecsDirForCli(cliPath, modelsRoot) {
	if (cliPath === "") return findSpecsDir("", modelsRoot);
	const resolvedCli = resolve(cliPath);
	const candidates = [];
	for (const root of installRootsForCli(resolvedCli)) candidates.push(join(root, "model_specs"));
	const legacy = findSpecsDir(dirname(resolvedCli), modelsRoot);
	return firstExistingDir(candidates) ?? legacy;
}
/**
* Parse one family spec into compatible packages. Exported for unit tests.
*
* A package is compatible when it declares the GGUF format (or, with no format
* declared, ships at least one `.gguf` file) and every file it declares is a
* safe relative path the model manager can install under `target_directory`
* after `strip_prefix`. A package with several GGUF files additionally needs
* a mono-task ASR family and a spec `sources` declaration that resolves its
* entry GGUF (see declaredEntryPoint); otherwise it stays unlisted.
*/
/**
* Compatible packages of one spec, shared by the ASR and VAD parsers. A
* package carrying several GGUF files is admitted only when the caller
* allows it (`allowMultiGguf`: mono-task ASR families, and VAD families,
* whose runtime entry point the spec `sources` declaration must still
* resolve in full — see declaredEntryPoint).
*/
/** Download kinds the model managers can actually install today. */
const SUPPORTED_DOWNLOAD_KINDS = /* @__PURE__ */ new Set(["huggingface_snapshot", "modelscope_snapshot"]);
/**
* Effective download kind of one package: its own `download.kind`, else the
* spec's `package_defaults.download.kind`, else '' (undeclared, as in older
* catalogs). Packages declared with any other kind — notably 'unsupported',
* used when only a local conversion is approved — cannot be downloaded by
* either manager and must not be offered as downloads.
*/
function effectiveDownloadKind(spec, pkg) {
	const own = typeof pkg.download === "object" && pkg.download !== null ? text(pkg.download.kind) : "";
	if (own !== "") return own;
	const defaults = typeof spec.package_defaults === "object" && spec.package_defaults !== null ? spec.package_defaults : {};
	return text((typeof defaults.download === "object" && defaults.download !== null ? defaults.download : {}).kind);
}
function isSupportedDownloadKind(kind) {
	return kind === "" || SUPPORTED_DOWNLOAD_KINDS.has(kind);
}
function parseSpecPackages(spec, allowMultiGguf) {
	const packages = [];
	if (!Array.isArray(spec.packages)) return void 0;
	for (const item of spec.packages) {
		if (typeof item !== "object" || item === null) continue;
		const pkg = item;
		const id = text(pkg.id);
		const targetDirectory = text(pkg.target_directory);
		if (id === "" || targetDirectory === "" || !isSafeRelativePath(targetDirectory)) continue;
		const declaredFormat = text(pkg.format).toLowerCase();
		if (declaredFormat !== "" && declaredFormat !== "gguf") continue;
		if (!Array.isArray(pkg.files) || pkg.files.length === 0) continue;
		const stripPrefix = text(pkg.strip_prefix);
		const cleanPrefix = stripPrefix.replace(/\\/g, "/").replace(/\/+$/, "");
		const stripped = [];
		const seen = /* @__PURE__ */ new Set();
		let installable = true;
		for (const file of pkg.files) {
			if (typeof file !== "string") {
				installable = false;
				break;
			}
			const normalized = file.replace(/\\/g, "/").replace(/^\.\//, "");
			if (cleanPrefix !== "" && !normalized.startsWith(cleanPrefix + "/")) {
				installable = false;
				break;
			}
			const rel = stripInstallPrefix(file, stripPrefix);
			if (rel === "" || !isSafeRelativePath(rel)) {
				installable = false;
				break;
			}
			if (!seen.has(rel)) {
				seen.add(rel);
				stripped.push(rel);
			}
		}
		if (!installable || stripped.length === 0) continue;
		const ggufs = stripped.filter((file) => file.toLowerCase().endsWith(".gguf"));
		if (ggufs.length === 0) continue;
		let entry = ggufs[0];
		if (ggufs.length > 1) {
			if (!allowMultiGguf) continue;
			const declared = declaredEntryPoint(spec, stripped);
			if (declared === void 0) continue;
			entry = declared;
		}
		const downloadKind = effectiveDownloadKind(spec, pkg);
		packages.push({
			id,
			displayName: text(pkg.display_name),
			format: text(pkg.format) || "gguf",
			precision: text(pkg.precision),
			targetDirectory,
			packageFiles: stripped,
			modelRelativePath: entry,
			entryDeclaredBySpec: declaresExplicitEntry(spec),
			isDefault: pkg.default === true,
			sizeBytes: announcedSizeBytes(pkg),
			downloadKind,
			downloadable: isSupportedDownloadKind(downloadKind)
		});
	}
	return packages;
}
function familyView(spec, packages) {
	const family = text(spec.family);
	const languages = stringList(spec.languages).filter((lang) => lang !== "auto");
	const { voices, defaultVoice } = specVoices(spec);
	return {
		family,
		displayName: text(spec.display_name) || family,
		description: text(spec.description),
		status: text(spec.status),
		languages,
		acceptsLanguage: acceptsLanguageOption(spec.options),
		packages,
		voices,
		defaultVoice
	};
}
function parseSpec(raw) {
	if (typeof raw !== "object" || raw === null) return void 0;
	const spec = raw;
	if (text(spec.family) === "") return void 0;
	const tasks = stringList(spec.tasks);
	if (!tasks.includes("asr") || text(spec.category) !== "asr") return void 0;
	const packages = parseSpecPackages(spec, tasks.length === 1 && tasks[0] === "asr");
	return packages === void 0 ? void 0 : familyView(spec, packages);
}
/**
* Parse one speech-detection (VAD) family spec into compatible packages.
* Same installability rules as ASR packages; a multi-GGUF package needs a
* spec `sources` declaration resolving its entry GGUF. The families the
* current catalog ships (PulseVAD, FireRed VAD, GigaAM VAD) are all
* single-GGUF, offline-readable through `--task vad --segments-out`.
*/
function parseVadSpec(raw) {
	if (typeof raw !== "object" || raw === null) return void 0;
	const spec = raw;
	if (text(spec.family) === "") return void 0;
	if (!stringList(spec.tasks).includes("vad")) return void 0;
	const packages = parseSpecPackages(spec, true);
	return packages === void 0 ? void 0 : familyView(spec, packages);
}
/**
* Parse one reading-voice (TTS) family spec into compatible packages.
*
* Only families that read from the text alone are admitted: the spec's
* tasks must be exactly `tts` (mono-task), its category must be `tts` when
* declared, no request option may be required under a reference-voice
* name, and every admitted package is a single-GGUF package the manager
* can install whole (`allowMultiGguf: false`) — the same discipline as
* single-GGUF ASR packages, applied to the families whose runtime needs
* nothing beyond `--text`. Kokoro, Supertonic, Piper, and KittenTTS are
* the families this admits in current catalogs; cloning families (F5-TTS,
* Chatterbox, …) declare extra tasks or required reference inputs and
* stay unlisted.
*/
function parseTtsSpec(raw) {
	if (typeof raw !== "object" || raw === null) return void 0;
	const spec = raw;
	if (text(spec.family) === "") return void 0;
	const tasks = stringList(spec.tasks);
	if (tasks.length !== 1 || tasks[0] !== "tts") return void 0;
	const category = text(spec.category);
	if (category !== "" && category !== "tts") return void 0;
	if (requestOptionsOf(spec).some((entry) => entry.required === true && typeof entry.name === "string" && [
		"voice_ref",
		"reference_text",
		"ref_audio",
		"reference_audio",
		"voice_samples",
		"speaker_ref",
		"speaker_refs",
		"reference_voice"
	].includes(entry.name.toLowerCase()))) return void 0;
	const capabilities = typeof spec.capabilities === "object" && spec.capabilities !== null ? spec.capabilities.tts : void 0;
	if (Array.isArray(capabilities) && capabilities.some((cap) => typeof cap === "string" && [
		"multi_speaker",
		"speaker_reference",
		"voice_cloning"
	].includes(cap.toLowerCase()))) return;
	const packages = parseSpecPackages(spec, false);
	return packages === void 0 ? void 0 : familyView(spec, packages);
}
/** VAD family preference for trim detection: the tiny PulseVAD student first. */
const VAD_FAMILY_PREFERENCE = [
	"pulsevad",
	"firered_vad",
	"gigaam_vad"
];
function vadFamilyRank(family) {
	const index = VAD_FAMILY_PREFERENCE.indexOf(family);
	return index === -1 ? VAD_FAMILY_PREFERENCE.length : index;
}
function labelFor(family, pkg) {
	if (pkg.displayName !== "") return pkg.displayName;
	const precision = pkg.precision === "" ? "" : ` ${pkg.precision.toUpperCase()}`;
	return `${family.displayName}${precision}`;
}
function installedSize(path) {
	try {
		const stat = statSync(path);
		if (!stat.isFile() || stat.size <= 0) return null;
		return stat.size;
	} catch {
		return null;
	}
}
/**
* Whether a package is completely installed: every file the spec declares
* for it is present as a non-empty regular file at its expected location
* under the models folder. Returns the entry checkpoint path and the total
* occupied size (every declared file measured with stat) when complete.
* A package missing even one companion file is not installed — listing it
* would offer a model the CLI cannot load.
*/
function installedPackage(modelsRoot, pkg) {
	if (modelsRoot === "") return void 0;
	const entryPath = resolveUnder(modelsRoot, pkg.targetDirectory, pkg.modelRelativePath);
	if (entryPath === void 0) return void 0;
	let total = 0;
	for (const rel of pkg.packageFiles) {
		const path = resolveUnder(modelsRoot, pkg.targetDirectory, rel);
		const size = path === void 0 ? null : installedSize(path);
		if (size === null) return void 0;
		total += size;
	}
	return {
		path: entryPath,
		sizeBytes: total
	};
}
/** Read all specs in a directory with one parser, ignoring malformed entries. */
function readSpecsWith(specsDir, parse) {
	let entries;
	try {
		entries = readdirSync(specsDir).filter((name) => name.toLowerCase().endsWith(".json")).sort();
	} catch {
		return [];
	}
	const families = [];
	for (const entry of entries) try {
		const family = parse(JSON.parse(readFileSync(join(specsDir, entry), "utf8")));
		if (family !== void 0) families.push(family);
	} catch {}
	return families;
}
/** Read all ASR family specs in a directory, ignoring malformed entries. */
function readSpecs(specsDir) {
	return readSpecsWith(specsDir, parseSpec);
}
/** Read all speech-detection (VAD) family specs in a directory, ignoring malformed entries. */
function readVadSpecs(specsDir) {
	return readSpecsWith(specsDir, parseVadSpec);
}
/** Read all reading-voice (TTS) family specs in a directory, ignoring malformed entries. */
function readTtsSpecs(specsDir) {
	return readSpecsWith(specsDir, parseTtsSpec);
}
function toView(model) {
	return {
		id: model.id,
		family: model.family,
		familyName: model.familyName,
		label: model.label,
		precision: model.precision,
		sizeBytes: model.sizeBytes,
		languages: model.languages,
		acceptsLanguage: model.acceptsLanguage,
		status: model.status,
		voices: model.voices,
		defaultVoice: model.defaultVoice
	};
}
/** Build installed models and downloadable packages for the current folders. */
function readCatalog(cliPath, modelsRootSetting) {
	cliPath === "" || dirname(resolve(cliPath));
	const modelsRoot = modelsRootSetting !== "" ? resolve(modelsRootSetting) : cliPath === "" ? "" : defaultModelsRootForCli(cliPath);
	const specsDir = findSpecsDirForCli(cliPath, modelsRoot);
	if (specsDir === void 0) return {
		specsDir: void 0,
		families: [],
		models: [],
		downloads: [],
		vadModels: [],
		vadDownloads: [],
		ttsModels: [],
		ttsDownloads: []
	};
	const families = readSpecs(specsDir);
	const installed = [];
	const downloads = [];
	for (const family of families) {
		let familyInstalled = false;
		const compatible = [];
		for (const pkg of family.packages) {
			const found = installedPackage(modelsRoot, pkg);
			const view = {
				id: pkg.id,
				family: family.family,
				familyName: family.displayName,
				label: labelFor(family, pkg),
				precision: pkg.precision,
				sizeBytes: found?.sizeBytes ?? null,
				languages: family.languages,
				acceptsLanguage: family.acceptsLanguage,
				status: family.status,
				voices: family.voices,
				defaultVoice: family.defaultVoice
			};
			if (found !== void 0) {
				installed.push({
					...view,
					path: found.path,
					targetDirectory: pkg.targetDirectory,
					packageFiles: pkg.packageFiles,
					entryDeclaredBySpec: pkg.entryDeclaredBySpec
				});
				familyInstalled = true;
			} else compatible.push(pkg);
		}
		const downloadable = compatible.filter((pkg) => pkg.downloadable);
		const chosenDownload = downloadable.find((pkg) => pkg.isDefault) ?? downloadable[0];
		if (!familyInstalled && chosenDownload !== void 0) downloads.push({
			id: chosenDownload.id,
			family: family.family,
			familyName: family.displayName,
			label: labelFor(family, chosenDownload),
			precision: chosenDownload.precision,
			sizeBytes: chosenDownload.sizeBytes,
			languages: family.languages,
			acceptsLanguage: family.acceptsLanguage,
			status: family.status,
			voices: family.voices,
			defaultVoice: family.defaultVoice
		});
	}
	const compareInstalled = (a, b) => {
		const byFamily = a.familyName.localeCompare(b.familyName) || a.family.localeCompare(b.family);
		if (byFamily !== 0) return byFamily;
		const bySize = (a.sizeBytes ?? Number.MAX_SAFE_INTEGER) - (b.sizeBytes ?? Number.MAX_SAFE_INTEGER);
		return bySize !== 0 ? bySize : a.id.localeCompare(b.id);
	};
	installed.sort(compareInstalled);
	downloads.sort((a, b) => {
		const rank = familyRank(a.family) - familyRank(b.family);
		if (rank !== 0) return rank;
		const frA = a.languages.includes("fr") ? 0 : 1;
		const frB = b.languages.includes("fr") ? 0 : 1;
		if (frA !== frB) return frA - frB;
		return a.familyName.localeCompare(b.familyName) || a.id.localeCompare(b.id);
	});
	const vadFamilies = readVadSpecs(specsDir);
	const vadInstalled = [];
	const vadDownloads = [];
	for (const family of vadFamilies) {
		let familyInstalled = false;
		const compatible = [];
		for (const pkg of family.packages) {
			const found = installedPackage(modelsRoot, pkg);
			if (found !== void 0) {
				vadInstalled.push({
					id: pkg.id,
					family: family.family,
					familyName: family.displayName,
					label: labelFor(family, pkg),
					precision: pkg.precision,
					sizeBytes: found.sizeBytes,
					languages: family.languages,
					acceptsLanguage: family.acceptsLanguage,
					status: family.status,
					voices: family.voices,
					defaultVoice: family.defaultVoice,
					path: found.path,
					targetDirectory: pkg.targetDirectory,
					packageFiles: pkg.packageFiles,
					entryDeclaredBySpec: pkg.entryDeclaredBySpec
				});
				familyInstalled = true;
			} else compatible.push(pkg);
		}
		const downloadable = compatible.filter((pkg) => pkg.downloadable);
		const chosenDownload = downloadable.find((pkg) => pkg.isDefault) ?? downloadable[0];
		if (!familyInstalled && chosenDownload !== void 0) vadDownloads.push({
			id: chosenDownload.id,
			family: family.family,
			familyName: family.displayName,
			label: labelFor(family, chosenDownload),
			precision: chosenDownload.precision,
			sizeBytes: chosenDownload.sizeBytes,
			languages: family.languages,
			acceptsLanguage: family.acceptsLanguage,
			status: family.status,
			voices: family.voices,
			defaultVoice: family.defaultVoice
		});
	}
	vadInstalled.sort((a, b) => {
		const rank = vadFamilyRank(a.family) - vadFamilyRank(b.family);
		if (rank !== 0) return rank;
		const bySize = (a.sizeBytes ?? Number.MAX_SAFE_INTEGER) - (b.sizeBytes ?? Number.MAX_SAFE_INTEGER);
		return bySize !== 0 ? bySize : a.id.localeCompare(b.id);
	});
	vadDownloads.sort((a, b) => {
		const rank = vadFamilyRank(a.family) - vadFamilyRank(b.family);
		return rank !== 0 ? rank : a.familyName.localeCompare(b.familyName) || a.id.localeCompare(b.id);
	});
	const ttsFamilies = readTtsSpecs(specsDir);
	const ttsInstalled = [];
	const ttsDownloadsList = [];
	for (const family of ttsFamilies) {
		let familyInstalled = false;
		const compatible = [];
		for (const pkg of family.packages) {
			const found = installedPackage(modelsRoot, pkg);
			const view = {
				id: pkg.id,
				family: family.family,
				familyName: family.displayName,
				label: labelFor(family, pkg),
				precision: pkg.precision,
				sizeBytes: found?.sizeBytes ?? null,
				languages: family.languages,
				acceptsLanguage: family.acceptsLanguage,
				status: family.status,
				voices: family.voices,
				defaultVoice: family.defaultVoice
			};
			if (found !== void 0) {
				ttsInstalled.push({
					...view,
					path: found.path,
					targetDirectory: pkg.targetDirectory,
					packageFiles: pkg.packageFiles,
					entryDeclaredBySpec: pkg.entryDeclaredBySpec
				});
				familyInstalled = true;
			} else compatible.push(pkg);
		}
		const downloadable = compatible.filter((pkg) => pkg.downloadable);
		const chosenDownload = downloadable.find((pkg) => pkg.isDefault) ?? downloadable[0];
		if (!familyInstalled && chosenDownload !== void 0) ttsDownloadsList.push({
			id: chosenDownload.id,
			family: family.family,
			familyName: family.displayName,
			label: labelFor(family, chosenDownload),
			precision: chosenDownload.precision,
			sizeBytes: chosenDownload.sizeBytes,
			languages: family.languages,
			acceptsLanguage: family.acceptsLanguage,
			status: family.status,
			voices: family.voices,
			defaultVoice: family.defaultVoice
		});
	}
	ttsInstalled.sort((a, b) => {
		const rank = ttsFamilyRank(a.family) - ttsFamilyRank(b.family);
		if (rank !== 0) return rank;
		const size = (a.sizeBytes ?? Number.MAX_SAFE_INTEGER) - (b.sizeBytes ?? Number.MAX_SAFE_INTEGER);
		return size !== 0 ? size : a.id.localeCompare(b.id);
	});
	ttsDownloadsList.sort((a, b) => {
		const rank = ttsFamilyRank(a.family) - ttsFamilyRank(b.family);
		return rank !== 0 ? rank : a.familyName.localeCompare(b.familyName) || a.id.localeCompare(b.id);
	});
	return {
		specsDir,
		families,
		models: installed,
		downloads: downloads.map((view) => toView(view)),
		vadModels: vadInstalled,
		vadDownloads: vadDownloads.map((view) => toView(view)),
		ttsModels: ttsInstalled,
		ttsDownloads: ttsDownloadsList.map((view) => toView(view))
	};
}
/**
* Pick the speech-detection model for silence trimming: preferred family
* first (the tiny PulseVAD student), then the smallest installed package.
*/
function chooseVadModel(models) {
	return [...models].sort((a, b) => {
		const rank = vadFamilyRank(a.family) - vadFamilyRank(b.family);
		if (rank !== 0) return rank;
		const size = (a.sizeBytes ?? Number.MAX_SAFE_INTEGER) - (b.sizeBytes ?? Number.MAX_SAFE_INTEGER);
		return size !== 0 ? size : a.id.localeCompare(b.id);
	})[0];
}
/**
* Reading-voice family preference for automatic selection: Kokoro first
* (small, many built-in voices including French), then Supertonic
* (multilingual preset voices), Piper, and KittenTTS.
*/
const TTS_FAMILY_PREFERENCE = [
	"kokoro_tts",
	"supertonic",
	"piper_tts",
	"kitten_tts"
];
function ttsFamilyRank(family) {
	const index = TTS_FAMILY_PREFERENCE.indexOf(family);
	return index === -1 ? TTS_FAMILY_PREFERENCE.length : index;
}
/** Pick a recommended installed reading voice: preferred family first, then the smallest package. */
function chooseAutomaticTtsModel(models) {
	return [...models].sort((a, b) => {
		const rank = ttsFamilyRank(a.family) - ttsFamilyRank(b.family);
		if (rank !== 0) return rank;
		const size = (a.sizeBytes ?? Number.MAX_SAFE_INTEGER) - (b.sizeBytes ?? Number.MAX_SAFE_INTEGER);
		return size !== 0 ? size : a.id.localeCompare(b.id);
	})[0];
}
/** Pick a recommended installed model: preferred family first, then the smallest package. */
function chooseAutomaticModel(models) {
	return [...models].sort((a, b) => {
		const rank = familyRank(a.family) - familyRank(b.family);
		if (rank !== 0) return rank;
		const size = (a.sizeBytes ?? Number.MAX_SAFE_INTEGER) - (b.sizeBytes ?? Number.MAX_SAFE_INTEGER);
		return size !== 0 ? size : a.id.localeCompare(b.id);
	})[0];
}
/** Public helper used by the service to map protocol views back to files. */
function viewOf(model) {
	return toView(model);
}
function isStrictlyInside(base, target) {
	const rel = relative(base, target);
	return rel !== "" && rel !== ".." && !rel.startsWith(`..${sep}`) && !isAbsolute(rel);
}
/**
* Free bytes on the volume holding `path`, measured with statfs. A folder
* that does not exist yet is measured through its nearest existing ancestor
* (the volume the folder will live on). Null when nothing can be measured.
*/
function freeSpaceBytesForPath(path) {
	if (path === "") return null;
	let current = resolve(path);
	for (;;) try {
		const stats = statfsSync(current, { bigint: true });
		const free = stats.bsize * stats.bfree;
		if (free < 0n) return null;
		return free > BigInt(Number.MAX_SAFE_INTEGER) ? Number.MAX_SAFE_INTEGER : Number(free);
	} catch {
		const parent = dirname(current);
		if (parent === current) return null;
		current = parent;
	}
}
/**
* Remove one installed package's files from the models folder and return
* the bytes freed. Only the files the catalog declares for this package
* (plus the manager's per-package marker) are deleted: sibling precisions
* sharing the same folder keep their files, and folders are removed only
* once nothing else remains in them.
*
* Confinement is strict and Host-side: the package is re-resolved under
* the models folder, every target is validated before anything is
* deleted, and symlink escapes are refused. No client-supplied path ever
* reaches the filesystem through here.
*/
function deleteInstalledPackageFiles(modelsRoot, pkg) {
	if (modelsRoot === "" || !isSafeRelativePath(pkg.targetDirectory)) throw new VoiceCliError("forbidden", "refusing to remove a package outside the models folder");
	const base = resolve(modelsRoot);
	const packageDir = resolveUnder(base, pkg.targetDirectory);
	if (packageDir === void 0 || !isStrictlyInside(base, packageDir)) throw new VoiceCliError("forbidden", "refusing to remove a package outside the models folder");
	let realBase;
	let realPackageDir;
	try {
		realBase = realpathSync(base);
	} catch {
		throw new VoiceCliError("model-missing", "the models folder is missing");
	}
	try {
		realPackageDir = realpathSync(packageDir);
	} catch {
		throw new VoiceCliError("model-missing", "the installed package folder is missing");
	}
	if (!isStrictlyInside(realBase, realPackageDir)) throw new VoiceCliError("forbidden", "refusing to remove a package outside the models folder");
	const relatives = [...new Set(pkg.packageFiles)];
	if (/^[a-z0-9_]{1,128}$/.test(pkg.id)) relatives.push(`.audiocpp-package-${pkg.id}.json`);
	const targets = [];
	for (const rel of relatives) {
		if (!isSafeRelativePath(rel)) throw new VoiceCliError("forbidden", "refusing to remove a package outside the models folder");
		const absolute = resolveUnder(packageDir, rel);
		if (absolute === void 0 || !isStrictlyInside(packageDir, absolute)) throw new VoiceCliError("forbidden", "refusing to remove a package outside the models folder");
		let info;
		try {
			info = lstatSync(absolute);
		} catch {
			continue;
		}
		if (info.isDirectory() && !info.isSymbolicLink()) throw new VoiceCliError("forbidden", "refusing to remove a package outside the models folder");
		let real;
		try {
			real = realpathSync(absolute);
		} catch {
			continue;
		}
		if (!isStrictlyInside(realBase, real)) throw new VoiceCliError("forbidden", "refusing to remove a package outside the models folder");
		targets.push({
			absolute,
			size: info.isFile() ? info.size : 0
		});
	}
	let freed = 0;
	for (const target of targets) {
		rmSync(target.absolute, { force: true });
		freed += target.size;
	}
	const dirs = /* @__PURE__ */ new Set();
	const collectUpToBase = (start) => {
		let dir = start;
		while (dir !== base && isStrictlyInside(base, dir)) {
			dirs.add(dir);
			dir = dirname(dir);
		}
	};
	for (const target of targets) collectUpToBase(dirname(target.absolute));
	collectUpToBase(packageDir);
	for (const candidate of [...dirs].sort((a, b) => b.length - a.length)) try {
		rmdirSync(candidate);
	} catch {}
	return freed;
}
//#endregion
//#region src/host/cli.ts
/**
* audio.cpp inference CLI adapter: capability probes and one-shot transcription.
* Every process is spawned without a shell and receives argv entries as data.
*/
const OUTPUT_TAIL_BYTES = 64 * 1024;
function appendTail$1(current, chunk) {
	const next = current + chunk.toString("utf8");
	return next.length > OUTPUT_TAIL_BYTES ? next.slice(next.length - OUTPUT_TAIL_BYTES) : next;
}
/** Run a short diagnostic command and capture both streams, bounded. */
function captureCommand(file, args, options = { timeoutMs: 8e3 }) {
	return new Promise((resolve) => {
		let stdout = "";
		let stderr = "";
		let timedOut = false;
		let settled = false;
		let child;
		const finish = (result) => {
			if (settled) return;
			settled = true;
			clearTimeout(timer);
			resolve(result);
		};
		try {
			child = spawn(file, [...args], {
				cwd: options.cwd,
				env: options.env ?? process.env,
				shell: false,
				windowsHide: true,
				stdio: [
					"ignore",
					"pipe",
					"pipe"
				]
			});
		} catch (error) {
			resolve({
				code: null,
				stdout: "",
				stderr: String(error),
				timedOut: false,
				errorCode: "spawn-failed"
			});
			return;
		}
		const timer = setTimeout(() => {
			timedOut = true;
			try {
				child.kill();
			} catch {}
		}, options.timeoutMs);
		timer.unref?.();
		child.stdout?.on("data", (chunk) => {
			stdout = appendTail$1(stdout, chunk);
		});
		child.stderr?.on("data", (chunk) => {
			stderr = appendTail$1(stderr, chunk);
		});
		child.on("error", (error) => {
			finish({
				code: null,
				stdout,
				stderr: stderr + String(error),
				timedOut,
				errorCode: error.code ?? "spawn-failed"
			});
		});
		child.on("close", (code) => {
			finish({
				code,
				stdout,
				stderr,
				timedOut
			});
		});
	});
}
function parseVersionOutput(text) {
	return {
		version: /audio\.cpp\s+([^\s]+)/i.exec(text)?.[1],
		backends: /backends:\s*([^\r\n]+)/i.exec(text)?.[1]?.split(",").map((item) => item.trim().toLowerCase()).filter((item) => item !== "")
	};
}
function parseDevices(stdout) {
	const start = stdout.indexOf("{");
	if (start < 0) return [];
	let parsed;
	try {
		parsed = JSON.parse(stdout.slice(start));
	} catch {
		return [];
	}
	if (typeof parsed !== "object" || parsed === null) return [];
	const rawDevices = parsed.devices;
	if (!Array.isArray(rawDevices)) return [];
	const devices = [];
	for (const raw of rawDevices) {
		if (typeof raw !== "object" || raw === null) continue;
		const device = raw;
		if (typeof device.backend !== "string" || typeof device.index !== "number") continue;
		devices.push({
			backend: device.backend.toLowerCase().trim(),
			index: device.index,
			name: typeof device.name === "string" ? device.name.trim() : `${device.backend}${device.index}`,
			description: typeof device.description === "string" ? device.description.trim() : ""
		});
	}
	return devices;
}
/** Probe the configured CLI for its version and available inference devices. */
async function probeCli(cliPath) {
	if (cliPath === "") return { state: "not-configured" };
	try {
		if (!statSync(cliPath).isFile()) return { state: "missing" };
	} catch {
		return { state: "missing" };
	}
	const version = await captureCommand(cliPath, ["--version"], { timeoutMs: 8e3 });
	if (version.timedOut) return {
		state: "error",
		error: "timeout"
	};
	if (version.errorCode !== void 0 || version.code !== 0) return {
		state: "error",
		error: "spawn-failed"
	};
	const parsed = parseVersionOutput(version.stdout + "\n" + version.stderr);
	if (parsed.version === void 0) return {
		state: "error",
		error: "bad-output"
	};
	const devicesResult = await captureCommand(cliPath, ["--list-devices", "--json"], { timeoutMs: 12e3 });
	const devices = devicesResult.timedOut || devicesResult.code !== 0 ? [] : parseDevices(devicesResult.stdout);
	return {
		state: "ready",
		version: parsed.version,
		backends: parsed.backends ?? [],
		devices
	};
}
/** Resolve the configured backend and device index against probed devices. */
function resolveBackend(probe, requested) {
	const devices = probe.devices ?? [];
	const wanted = requested === "" || requested === "auto" ? "" : requested.toLowerCase();
	if (wanted === "") {
		if (devices.length > 0) {
			const first = devices[0];
			return {
				ok: true,
				args: [
					"--backend",
					first.backend,
					"--device",
					String(first.index)
				],
				backendId: first.backend
			};
		}
		const fromVersion = probe.backends?.[0];
		return fromVersion === void 0 ? {
			ok: true,
			args: [],
			backendId: ""
		} : {
			ok: true,
			args: ["--backend", fromVersion],
			backendId: fromVersion
		};
	}
	if (devices.length === 0) {
		if (probe.backends !== void 0 && probe.backends.length > 0 && !probe.backends.includes(wanted)) return {
			ok: false,
			code: "backend-unavailable"
		};
		return {
			ok: true,
			args: ["--backend", wanted],
			backendId: wanted
		};
	}
	const device = devices.find((candidate) => candidate.backend === wanted);
	if (device === void 0) return {
		ok: false,
		code: "backend-unavailable"
	};
	return {
		ok: true,
		args: [
			"--backend",
			device.backend,
			"--device",
			String(device.index)
		],
		backendId: device.backend
	};
}
/** Whether a path exists and is a regular file. */
function isFile$1(path) {
	try {
		return statSync(path).isFile();
	} catch {
		return false;
	}
}
/** Pick an ASCII-only working directory for CLI arguments when the default temp path is not ASCII. */
function defaultTempBase() {
	const candidates = [
		tmpdir(),
		process.env.SystemRoot !== void 0 ? join(process.env.SystemRoot, "Temp") : "",
		process.env.TEMP ?? ""
	];
	for (const candidate of candidates) {
		if (candidate === "" || !/^[\x20-\x7E]+$/.test(candidate)) continue;
		try {
			mkdirSync(candidate, { recursive: true });
			accessSync(candidate, constants.W_OK);
			return candidate;
		} catch {}
	}
	return tmpdir();
}
function truncate(text, max = 4e3) {
	return text.length > max ? text.slice(text.length - max) : text;
}
/**
* Transcription time budget for one recording: at least two minutes (slow
* machines still load the model for a short clip), otherwise four times the
* audio length. Callers pass the actual recording length so a two-minute
* dictation keeps today's budget while a ten-minute one gets its own.
*/
function transcriptionTimeoutMs(durationSeconds) {
	return Math.max(12e4, Math.ceil(durationSeconds * 4e3));
}
/**
* Run one transcription through audiocpp_cli with a temporary WAV and text file.
* All files and the child process are cleaned up before this settles.
*/
async function transcribeWithCli(request) {
	if (!isFile$1(request.cliPath)) throw new VoiceCliError("cli-missing");
	if (!isFile$1(request.modelPath)) throw new VoiceCliError("model-missing");
	if (request.signal?.aborted) throw new VoiceCliError("cancelled");
	const base = request.tempBase ?? defaultTempBase();
	mkdirSync(base, { recursive: true });
	const workDir = mkdtempSync(join(base, "dsh-voice-cli-"));
	const wavPath = join(workDir, "recording.wav");
	const textPath = join(workDir, "transcript.txt");
	const timeoutMs = request.timeoutMs ?? transcriptionTimeoutMs(600);
	try {
		writeFileSync(wavPath, request.audio, { mode: 384 });
		const args = [
			"--task",
			"asr",
			"--family",
			request.family,
			"--model",
			request.modelPath,
			...request.modelSpecDir !== void 0 && request.modelSpecDir !== "" ? ["--model-spec-override", request.modelSpecDir] : [],
			...request.backendArgs,
			"--audio",
			wavPath,
			"--text-out",
			textPath
		];
		if (request.language !== "" && request.language !== "auto") args.push("--language", request.language);
		let stdout = "";
		let stderr = "";
		const outcome = await new Promise((resolve) => {
			let settled = false;
			let timedOut = false;
			let cancelled = false;
			let child;
			const finish = (value) => {
				if (settled) return;
				settled = true;
				clearTimeout(timer);
				request.signal?.removeEventListener("abort", onAbort);
				resolve(value);
			};
			const kill = () => {
				try {
					child.kill();
				} catch {}
			};
			const onAbort = () => {
				cancelled = true;
				kill();
			};
			try {
				child = spawn(request.cliPath, args, {
					cwd: dirname(request.cliPath),
					env: process.env,
					shell: false,
					windowsHide: true,
					stdio: [
						"ignore",
						"pipe",
						"pipe"
					]
				});
			} catch (error) {
				resolve({
					code: null,
					signal: null,
					timedOut: false,
					cancelled: false,
					spawnError: error
				});
				return;
			}
			const timer = setTimeout(() => {
				timedOut = true;
				kill();
			}, timeoutMs);
			timer.unref?.();
			if (request.signal !== void 0) if (request.signal.aborted) onAbort();
			else request.signal.addEventListener("abort", onAbort, { once: true });
			child.stdout?.on("data", (chunk) => {
				stdout = truncate(stdout + chunk.toString("utf8"));
			});
			child.stderr?.on("data", (chunk) => {
				stderr = truncate(stderr + chunk.toString("utf8"));
			});
			child.on("error", (error) => {
				finish({
					code: null,
					signal: null,
					timedOut,
					cancelled,
					spawnError: error
				});
			});
			child.on("close", (code, signal) => {
				finish({
					code,
					signal,
					timedOut,
					cancelled
				});
			});
		});
		if (outcome.cancelled || request.signal?.aborted) throw new VoiceCliError("cancelled");
		if (outcome.spawnError !== void 0) throw new VoiceCliError(outcome.spawnError.code === "ENOENT" ? "cli-missing" : "cli-failed", "could not start the audio.cpp CLI", truncate(String(outcome.spawnError)));
		if (outcome.timedOut) throw new VoiceCliError("timeout", "transcription timed out");
		if (outcome.code !== 0 || outcome.signal !== null) throw new VoiceCliError("cli-failed", "audio.cpp CLI returned an error", truncate(`${stderr}\n${stdout}`));
		let transcript;
		try {
			transcript = readFileSync(textPath, "utf8");
		} catch (error) {
			throw new VoiceCliError("cli-failed", "audio.cpp CLI produced no transcript file", truncate(String(error)));
		}
		const cleaned = transcript.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n").trim();
		if (cleaned === "") throw new VoiceCliError("empty");
		return cleaned;
	} finally {
		try {
			rmSync(workDir, {
				recursive: true,
				force: true,
				maxRetries: 3,
				retryDelay: 50
			});
		} catch {}
	}
}
/**
* Parse the `--segments-out` JSON of the audio.cpp VAD task: a bare array of
* `{start_sample, end_sample, confidence}` objects (sample indices at the
* 16 kHz input rate; measured identical for the PulseVAD, FireRed VAD, and
* GigaAM VAD families of audio.cpp 0.9.9). An object wrapping the array
* under `segments` is accepted too. Malformed entries are dropped; a text
* that is not a segment list at all yields no segments, which callers treat
* as "nothing detected" (never as a reason to discard audio).
*/
function parseVadSegments(text) {
	let parsed;
	try {
		parsed = JSON.parse(text);
	} catch {
		return [];
	}
	const list = Array.isArray(parsed) ? parsed : typeof parsed === "object" && parsed !== null && Array.isArray(parsed.segments) ? parsed.segments : [];
	const segments = [];
	for (const entry of list) {
		if (typeof entry !== "object" || entry === null) continue;
		const start = entry.start_sample;
		const end = entry.end_sample;
		if (typeof start !== "number" || typeof end !== "number") continue;
		if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) continue;
		segments.push({
			startSample: Math.floor(start),
			endSample: Math.floor(end)
		});
	}
	segments.sort((a, b) => a.startSample - b.startSample);
	return segments;
}
/**
* Time budget for one VAD pass over a recording. Measured on audio.cpp
* 0.9.9 (PulseVAD 2.1K, CPU): about 10 ms of inference for 6 s of audio and
* about 150 ms for 120 s, plus roughly 100 ms of process start. The budget
* keeps orders of magnitude of headroom for slow machines while staying
* far below the transcription budget.
*/
function vadDetectionTimeoutMs(durationSeconds) {
	const scaled = Math.ceil(Math.max(0, durationSeconds) * 250);
	return Math.min(6e4, Math.max(15e3, scaled));
}
/**
* Run one offline speech-detection pass (`--task vad`) through audiocpp_cli
* with a temporary WAV and segments file, and return the detected speech
* segments in samples. A recording with no detected speech produces no
* segments file at all upstream; that case resolves to an empty list. All
* files and the child process are cleaned up before this settles.
*/
async function detectSpeechWithCli(request) {
	if (!isFile$1(request.cliPath)) throw new VoiceCliError("cli-missing");
	if (!isFile$1(request.modelPath)) throw new VoiceCliError("model-missing");
	if (request.signal?.aborted) throw new VoiceCliError("cancelled");
	const base = request.tempBase ?? defaultTempBase();
	mkdirSync(base, { recursive: true });
	const workDir = mkdtempSync(join(base, "dsh-voice-vad-"));
	const wavPath = join(workDir, "recording.wav");
	const segmentsPath = join(workDir, "segments.json");
	const timeoutMs = request.timeoutMs ?? vadDetectionTimeoutMs(600);
	try {
		writeFileSync(wavPath, request.audio, { mode: 384 });
		const args = [
			"--task",
			"vad",
			"--family",
			request.family,
			"--model",
			request.modelPath,
			...request.modelSpecDir !== void 0 && request.modelSpecDir !== "" ? ["--model-spec-override", request.modelSpecDir] : [],
			...request.backendArgs,
			"--audio",
			wavPath,
			"--segments-out",
			segmentsPath
		];
		let stdout = "";
		let stderr = "";
		const outcome = await new Promise((resolve) => {
			let settled = false;
			let timedOut = false;
			let cancelled = false;
			let child;
			const finish = (value) => {
				if (settled) return;
				settled = true;
				clearTimeout(timer);
				request.signal?.removeEventListener("abort", onAbort);
				resolve(value);
			};
			const kill = () => {
				try {
					child.kill();
				} catch {}
			};
			const onAbort = () => {
				cancelled = true;
				kill();
			};
			try {
				child = spawn(request.cliPath, args, {
					cwd: dirname(request.cliPath),
					env: process.env,
					shell: false,
					windowsHide: true,
					stdio: [
						"ignore",
						"pipe",
						"pipe"
					]
				});
			} catch (error) {
				resolve({
					code: null,
					signal: null,
					timedOut: false,
					cancelled: false,
					spawnError: error
				});
				return;
			}
			const timer = setTimeout(() => {
				timedOut = true;
				kill();
			}, timeoutMs);
			timer.unref?.();
			if (request.signal !== void 0) if (request.signal.aborted) onAbort();
			else request.signal.addEventListener("abort", onAbort, { once: true });
			child.stdout?.on("data", (chunk) => {
				stdout = truncate(stdout + chunk.toString("utf8"));
			});
			child.stderr?.on("data", (chunk) => {
				stderr = truncate(stderr + chunk.toString("utf8"));
			});
			child.on("error", (error) => {
				finish({
					code: null,
					signal: null,
					timedOut,
					cancelled,
					spawnError: error
				});
			});
			child.on("close", (code, signal) => {
				finish({
					code,
					signal,
					timedOut,
					cancelled
				});
			});
		});
		if (outcome.cancelled || request.signal?.aborted) throw new VoiceCliError("cancelled");
		if (outcome.spawnError !== void 0) throw new VoiceCliError(outcome.spawnError.code === "ENOENT" ? "cli-missing" : "cli-failed", "could not start the audio.cpp CLI", truncate(String(outcome.spawnError)));
		if (outcome.timedOut) throw new VoiceCliError("timeout", "speech detection timed out");
		if (outcome.code !== 0 || outcome.signal !== null) throw new VoiceCliError("cli-failed", "audio.cpp speech detection returned an error", truncate(`${stderr}\n${stdout}`));
		try {
			return parseVadSegments(readFileSync(segmentsPath, "utf8"));
		} catch {
			return [];
		}
	} finally {
		try {
			rmSync(workDir, {
				recursive: true,
				force: true,
				maxRetries: 3,
				retryDelay: 50
			});
		} catch {}
	}
}
/**
* Synthesis time budget for one read-aloud request: at least two minutes
* (the one-shot path pays a full model load even for a sentence — measured
* about 5.6 s cold on CPU for Kokoro Q8_0), then 25 ms per character of
* text (slow CPU synthesis runs well under real time), capped at ten
* minutes. Callers pass the actual text length.
*/
function synthesisTimeoutMs(textLength) {
	const scaled = Math.ceil(Math.max(0, textLength) * 25);
	return Math.min(6e5, Math.max(12e4, scaled));
}
/**
* Run one read-aloud synthesis through audiocpp_cli (`--task tts`) with a
* temporary output WAV, and return the WAV bytes. The verified upstream
* shape (audio.cpp 0.9.x docs and spike): `--task tts --family <family>
* --model <path> [--backend …] --text <text> --out <wav>`, with optional
* `--voice-id`/`--language` only when the caller resolved a declared
* voice/language for the selected model. All files and the child process
* are cleaned up before this settles.
*/
async function synthesizeWithCli(request) {
	if (!isFile$1(request.cliPath)) throw new VoiceCliError("cli-missing");
	if (!isFile$1(request.modelPath)) throw new VoiceCliError("model-missing");
	if (request.signal?.aborted) throw new VoiceCliError("cancelled");
	const text = request.text;
	if (text.trim() === "") throw new VoiceCliError("empty");
	if (text.length > 12e3) throw new VoiceCliError("text-too-long");
	const base = request.tempBase ?? defaultTempBase();
	mkdirSync(base, { recursive: true });
	const workDir = mkdtempSync(join(base, "dsh-voice-tts-"));
	const wavPath = join(workDir, "speech.wav");
	const timeoutMs = request.timeoutMs ?? synthesisTimeoutMs(text.length);
	try {
		const args = [
			"--task",
			"tts",
			"--family",
			request.family,
			"--model",
			request.modelPath,
			...request.modelSpecDir !== void 0 && request.modelSpecDir !== "" ? ["--model-spec-override", request.modelSpecDir] : [],
			...request.backendArgs,
			"--text",
			text,
			"--out",
			wavPath
		];
		if (request.voiceId !== "") args.push("--voice-id", request.voiceId);
		if (request.language !== "" && request.language !== "auto") args.push("--language", request.language);
		let stdout = "";
		let stderr = "";
		const outcome = await new Promise((resolve) => {
			let settled = false;
			let timedOut = false;
			let cancelled = false;
			let child;
			const finish = (value) => {
				if (settled) return;
				settled = true;
				clearTimeout(timer);
				request.signal?.removeEventListener("abort", onAbort);
				resolve(value);
			};
			const kill = () => {
				try {
					child.kill();
				} catch {}
			};
			const onAbort = () => {
				cancelled = true;
				kill();
			};
			try {
				child = spawn(request.cliPath, args, {
					cwd: dirname(request.cliPath),
					env: process.env,
					shell: false,
					windowsHide: true,
					stdio: [
						"ignore",
						"pipe",
						"pipe"
					]
				});
			} catch (error) {
				resolve({
					code: null,
					signal: null,
					timedOut: false,
					cancelled: false,
					spawnError: error
				});
				return;
			}
			const timer = setTimeout(() => {
				timedOut = true;
				kill();
			}, timeoutMs);
			timer.unref?.();
			if (request.signal !== void 0) if (request.signal.aborted) onAbort();
			else request.signal.addEventListener("abort", onAbort, { once: true });
			child.stdout?.on("data", (chunk) => {
				stdout = truncate(stdout + chunk.toString("utf8"));
			});
			child.stderr?.on("data", (chunk) => {
				stderr = truncate(stderr + chunk.toString("utf8"));
			});
			child.on("error", (error) => {
				finish({
					code: null,
					signal: null,
					timedOut,
					cancelled,
					spawnError: error
				});
			});
			child.on("close", (code, signal) => {
				finish({
					code,
					signal,
					timedOut,
					cancelled
				});
			});
		});
		if (outcome.cancelled || request.signal?.aborted) throw new VoiceCliError("cancelled");
		if (outcome.spawnError !== void 0) throw new VoiceCliError(outcome.spawnError.code === "ENOENT" ? "cli-missing" : "cli-failed", "could not start the audio.cpp CLI", truncate(String(outcome.spawnError)));
		if (outcome.timedOut) throw new VoiceCliError("timeout", "speech synthesis timed out");
		if (outcome.code !== 0 || outcome.signal !== null) throw new VoiceCliError("cli-failed", "audio.cpp CLI returned an error", truncate(`${stderr}\n${stdout}`));
		let audio;
		try {
			audio = readFileSync(wavPath);
		} catch (error) {
			throw new VoiceCliError("cli-failed", "audio.cpp CLI produced no speech file", truncate(String(error)));
		}
		if (!(audio.length >= 12 && audio.toString("ascii", 0, 4) === "RIFF" && audio.toString("ascii", 8, 12) === "WAVE") || audio.length === 0) throw new VoiceCliError("cli-failed", "audio.cpp CLI produced no usable speech audio");
		if (audio.length > 100663296) throw new VoiceCliError("cli-failed", "audio.cpp CLI produced unexpectedly large speech audio", `speech.wav is ${audio.length} bytes`);
		return new Uint8Array(audio);
	} finally {
		try {
			rmSync(workDir, {
				recursive: true,
				force: true,
				maxRetries: 3,
				retryDelay: 50
			});
		} catch {}
	}
}
//#endregion
//#region src/host/detect-cli.ts
/**
* Automatic discovery of the audio.cpp CLI on the Host machine.
*
* The search order is fixed and documented: first the Host process PATH,
* then the common POSIX install folders. On Windows the portable releases
* can be unpacked anywhere, so there is no folder that can be enumerated
* without guessing; Windows detection therefore relies on PATH alone.
* Every existing candidate must still pass the same `--version` check used
* by the regular CLI probe before it is offered, and no candidate is ever
* run through a shell.
*/
const VERSION_TIMEOUT_MS = 8e3;
function pathApi(platform) {
	return platform === "win32" ? win32 : posix;
}
/** Executable file name for the audio.cpp CLI on one platform. */
function cliExecutableName(platform = process.platform) {
	return platform === "win32" ? "audiocpp_cli.exe" : "audiocpp_cli";
}
/** Common POSIX folders checked after PATH, in order. */
function commonCliDirs(homeDir) {
	return [
		"/opt/homebrew/bin",
		"/usr/local/bin",
		"/home/linuxbrew/.linuxbrew/bin",
		posix.join(homeDir, ".local", "bin")
	];
}
function stripQuotes(value) {
	const trimmed = value.trim();
	if (trimmed.length >= 2 && trimmed.startsWith("\"") && trimmed.endsWith("\"")) return trimmed.slice(1, -1).trim();
	return trimmed;
}
/**
* Ordered, de-duplicated absolute candidate paths for the CLI.
*
* PATH entries are taken from the given environment (the Host process PATH
* in production, which on Windows can differ from a terminal's PATH). Empty
* and relative entries are skipped: an empty entry would mean the current
* folder, and running a program found there by surprise is never safe.
*/
function candidateCliPaths(options = {}) {
	const platform = options.platform ?? process.platform;
	const api = pathApi(platform);
	const env = options.env ?? process.env;
	const exeName = cliExecutableName(platform);
	const pathValue = platform === "win32" ? env.PATH ?? env.Path ?? "" : env.PATH ?? "";
	const separator = platform === "win32" ? ";" : ":";
	const dirs = [];
	for (const rawEntry of pathValue.split(separator)) {
		const entry = stripQuotes(rawEntry);
		if (entry === "" || !api.isAbsolute(entry)) continue;
		dirs.push(entry);
	}
	if (platform !== "win32") dirs.push(...commonCliDirs(options.homeDir ?? homedir()));
	const candidates = [];
	const seen = /* @__PURE__ */ new Set();
	for (const dir of dirs) {
		const candidate = api.resolve(api.join(dir, exeName));
		const key = platform === "win32" ? candidate.toLowerCase() : candidate;
		if (seen.has(key)) continue;
		seen.add(key);
		candidates.push(candidate);
	}
	return candidates;
}
/** Whether a path is an existing file that this platform can execute directly. */
function isExecutableFile(path, platform = process.platform) {
	try {
		if (!statSync(path).isFile()) return false;
	} catch {
		return false;
	}
	if (platform === "win32") return true;
	try {
		accessSync(path, constants.X_OK);
		return true;
	} catch {
		return false;
	}
}
/**
* The verification half of the regular CLI probe: run `--version` without a
* shell and accept the candidate only when it exits cleanly and reports an
* audio.cpp version. Returns the reported version, or undefined.
*/
async function probeCliVersion(path) {
	const result = await captureCommand(path, ["--version"], { timeoutMs: VERSION_TIMEOUT_MS });
	if (result.timedOut || result.errorCode !== void 0 || result.code !== 0) return void 0;
	return parseVersionOutput(result.stdout + "\n" + result.stderr).version;
}
/**
* Find the first candidate, in documented order, that passes `--version`.
* Returns undefined when no candidate is verified; never guesses.
*/
async function detectCli(options = {}) {
	const platform = options.platform ?? process.platform;
	const executable = options.isExecutableFile ?? ((path) => isExecutableFile(path, platform));
	const probe = options.probeVersion ?? probeCliVersion;
	for (const candidate of candidateCliPaths(options)) {
		if (!executable(candidate)) continue;
		const version = await probe(candidate);
		if (version !== void 0 && version !== "") return {
			path: candidate,
			version
		};
	}
}
//#endregion
//#region src/host/download.ts
/**
* Feature-detected model downloads through audio.cpp's own model manager.
* The native `audiocpp_model_manager` executable is preferred when the
* release ships it (beside the CLI, or in its `tools/` folder); otherwise the
* Python `tools/model_manager_v2.py` is used exactly as before. The plugin
* never reimplements package resolution or downloads weights itself.
*/
/** On-disk file name of the native manager for a platform. */
function nativeManagerFileName(platform = process.platform) {
	return platform === "win32" ? "audiocpp_model_manager.exe" : "audiocpp_model_manager";
}
/** Resolve a Python 3 executable, trying the configured path or common command names. */
async function resolvePython(requested) {
	const candidates = requested !== "" ? [requested] : process.platform === "win32" ? [
		"python",
		"py",
		"python3"
	] : ["python3", "python"];
	for (const candidate of candidates) {
		const result = await captureCommand(candidate, ["--version"], { timeoutMs: 5e3 });
		if (result.errorCode !== void 0 || result.timedOut) continue;
		if (result.code !== 0) continue;
		const version = /Python\s+(\d+\.\d+(?:\.\d+)?)/i.exec(result.stdout + "\n" + result.stderr)?.[1];
		if (version === void 0 || Number(version.split(".")[0]) < 3) continue;
		return {
			python: candidate,
			version
		};
	}
}
/**
* Absolute manager script path for the current settings. Without an
* explicit setting, the first `tools/model_manager_v2.py` found under any
* install root wins (portable folder, Homebrew `libexec`, or keg); when
* none exists yet, the legacy beside-the-program path is returned so the
* probe can report the manager as missing.
*/
function resolveManagerScript(settingsManagerPath, cliPath) {
	if (settingsManagerPath !== "") return resolve(settingsManagerPath);
	if (cliPath === "") return "";
	for (const candidate of installFileCandidates(cliPath, [["tools", "model_manager_v2.py"]])) if (isFile(candidate)) return resolve(candidate);
	return resolve(join(dirname(resolve(cliPath)), "tools", "model_manager_v2.py"));
}
function isFile(path) {
	try {
		return statSync(path).isFile();
	} catch {
		return false;
	}
}
/**
* Ordered native-manager candidates for one program path: beside the
* program first, then in `tools/`, then in a `bin/` folder under any
* install root (the Homebrew keg layout), following symlinks and exec
* wrappers. Exported for tests; existence is not checked here.
*/
function nativeManagerCandidates(cliPath, platform = process.platform) {
	if (cliPath === "") return [];
	const name = nativeManagerFileName(platform);
	return installFileCandidates(cliPath, [
		[name],
		["tools", name],
		["bin", name]
	], { platform });
}
/**
* Locate the native `audiocpp_model_manager` beside the CLI first, then in
* the release's `tools/` folder, then under any other install root (for
* example a Homebrew keg's `libexec/bin`). Returns undefined when no
* candidate exists.
*/
function resolveNativeManager(cliPath, platform = process.platform) {
	for (const candidate of nativeManagerCandidates(cliPath, platform)) if (isFile(candidate)) return resolve(candidate);
}
/**
* Pick the model manager for the current settings. An explicitly configured
* manager path always wins (a `.py` path stays a Python script, anything else
* is treated as the native executable). Without an explicit path, the native
* manager beside the CLI is preferred and the Python script in `tools/` is
* the fallback, returned even when missing so the probe can report why.
*/
function resolveManager(settingsManagerPath, cliPath, platform = process.platform) {
	if (settingsManagerPath !== "") {
		const path = resolve(settingsManagerPath);
		return path.toLowerCase().endsWith(".py") ? {
			kind: "python",
			path
		} : {
			kind: "native",
			path
		};
	}
	if (cliPath === "") return void 0;
	const native = resolveNativeManager(cliPath, platform);
	if (native !== void 0) return {
		kind: "native",
		path: native
	};
	return {
		kind: "python",
		path: resolveManagerScript("", cliPath)
	};
}
/**
* Probe whether a model manager is usable for downloads. The native manager
* needs no Python. For the Python manager, the script must exist and a
* Python 3 interpreter must be found.
*/
async function probeManager(requestedPython, resolution, specsDir) {
	if (specsDir === void 0) return {
		state: "unavailable",
		reason: "no-catalog"
	};
	if (resolution === void 0) return {
		state: "unavailable",
		reason: "manager-missing"
	};
	if (resolution.kind === "native") {
		if (!isFile(resolution.path)) return {
			state: "unavailable",
			reason: "manager-missing"
		};
		return {
			state: "ready",
			kind: "native",
			nativePath: resolution.path,
			specsDir
		};
	}
	if (resolution.path === "" || !isFile(resolution.path)) return {
		state: "unavailable",
		reason: "manager-missing"
	};
	const python = await resolvePython(requestedPython);
	if (python === void 0) return {
		state: "unavailable",
		reason: "python-missing"
	};
	return {
		state: "ready",
		kind: "python",
		pythonVersion: python.version,
		python: python.python,
		scriptPath: resolution.path,
		specsDir
	};
}
/**
* Build the manager invocation for one package. Both managers take the exact
* package ID and `--models-root`. The Python manager additionally reads
* `--specs-dir` and needs `--progress` for machine-readable output; the
* native manager embeds its catalog, accepts `--repository-root` instead
* (the folder holding `model_specs/`, which keeps it on the same catalog the
* settings page lists), and always reports progress.
*/
function buildDownloadLaunch(context) {
	if (context.kind === "native") return {
		command: context.nativePath ?? "",
		args: [
			"install",
			context.packageId,
			"--models-root",
			context.modelsRoot,
			"--repository-root",
			dirname(resolve(context.specsDir))
		],
		env: {}
	};
	return {
		command: context.python ?? "",
		args: [
			context.scriptPath ?? "",
			"--specs-dir",
			context.specsDir,
			"install",
			"--models-root",
			context.modelsRoot,
			"--progress",
			context.packageId
		],
		env: {
			PYTHONIOENCODING: "utf-8",
			PYTHONUNBUFFERED: "1"
		}
	};
}
/**
* Latest `downloaded=… total=…` pair in a text fragment. The Python manager
* (with `--progress`) prefixes it with `AUDIOCPP_PROGRESS`; the native
* manager prints the plain pair on stderr. Both are accepted.
*/
function findProgress(text) {
	let last;
	const pattern = /\bdownloaded=(\d+)\s+total=(\d+)/g;
	let match;
	while ((match = pattern.exec(text)) !== null) {
		const downloaded = Number(match[1]);
		const total = Number(match[2]);
		if (Number.isFinite(downloaded) && Number.isFinite(total)) last = {
			downloaded,
			total
		};
	}
	return last;
}
/** Owns at most one model-manager child process at a time. */
var DownloadManager = class {
	options;
	active;
	last = { state: "idle" };
	lastOutput = "";
	constructor(options = {}) {
		this.options = options;
	}
	status() {
		return { ...this.last };
	}
	/** Diagnostic tail from the last process, kept for Host logs. */
	diagnostics() {
		return this.lastOutput;
	}
	isRunning() {
		return this.active !== void 0;
	}
	start(context) {
		if (this.active !== void 0) return {
			ok: false,
			error: "busy"
		};
		const timeoutMs = this.options.timeoutMs ?? 1800 * 1e3;
		const launch = buildDownloadLaunch(context);
		let child;
		try {
			child = spawn(launch.command, launch.args, {
				cwd: context.cliDir !== "" ? context.cliDir : dirname(launch.command),
				env: {
					...process.env,
					...launch.env
				},
				shell: false,
				windowsHide: true,
				stdio: [
					"ignore",
					"pipe",
					"pipe"
				]
			});
		} catch (error) {
			this.last = {
				state: "failed",
				packageId: context.packageId,
				label: context.label,
				error: "spawn-failed"
			};
			this.lastOutput = String(error);
			this.options.onSettled?.(this.status(), this.lastOutput);
			return {
				ok: false,
				error: "spawn-failed"
			};
		}
		const active = {
			child,
			packageId: context.packageId,
			label: context.label,
			cancelled: false,
			timedOut: false
		};
		this.active = active;
		this.last = {
			state: "running",
			packageId: context.packageId,
			label: context.label,
			downloadedBytes: 0,
			totalBytes: 0
		};
		let progressTail = "";
		let output = "";
		let spawnError = false;
		const consume = (chunk) => {
			const text = chunk.toString("utf8");
			output = (output + text).slice(-8192);
			progressTail = (progressTail + text).slice(-8192);
			const progress = findProgress(progressTail);
			if (progress === void 0) return;
			const { downloaded, total } = progress;
			if (this.active !== active) return;
			this.last = {
				...this.last,
				downloadedBytes: downloaded,
				totalBytes: total,
				percent: total > 0 ? Math.max(0, Math.min(100, Math.floor(downloaded / total * 100))) : void 0
			};
		};
		child.stdout?.on("data", consume);
		child.stderr?.on("data", consume);
		const timer = setTimeout(() => {
			active.timedOut = true;
			try {
				child.kill();
			} catch {}
		}, timeoutMs);
		timer.unref?.();
		const settle = (code, signal) => {
			if (this.active !== active) return;
			clearTimeout(timer);
			this.active = void 0;
			this.lastOutput = output;
			let outcome;
			if (active.cancelled) outcome = {
				state: "cancelled",
				packageId: active.packageId,
				label: active.label
			};
			else if (active.timedOut) outcome = {
				state: "failed",
				packageId: active.packageId,
				label: active.label,
				error: "timeout"
			};
			else if (spawnError || code !== 0 || signal !== null) outcome = {
				state: "failed",
				packageId: active.packageId,
				label: active.label,
				error: spawnError ? "spawn-failed" : "download-failed"
			};
			else outcome = {
				state: "done",
				packageId: active.packageId,
				label: active.label,
				percent: 100
			};
			this.last = outcome;
			this.options.onSettled?.(this.status(), this.lastOutput);
		};
		child.on("error", () => {
			spawnError = true;
			try {
				child.kill();
			} catch {}
			settle(null, null);
		});
		child.on("close", (code, signal) => {
			settle(code, signal);
		});
		return { ok: true };
	}
	/** Request cancellation of the active download. Returns false when idle. */
	cancel() {
		const active = this.active;
		if (active === void 0) return false;
		active.cancelled = true;
		try {
			active.child.kill();
		} catch {}
		return true;
	}
	/** Stop any running child when the plugin unloads. */
	dispose() {
		this.cancel();
		this.last = { state: "idle" };
	}
};
//#endregion
//#region src/host/server.ts
/**
* Persistent audio.cpp server session: an optional alternative to the
* one-shot CLI transcription in cli.ts.
*
* The spike behind this module (scripts/audio-server-spike.mjs, idea #259)
* measured audio.cpp 0.9.7 with CrisperWhisper Q4_K on CUDA: a warm server
* answered a 7.4-second clip in about 240 ms where the one-shot CLI needed
* about 1450 ms, with identical text. The server keeps the model and its
* session loaded between requests (`audiocpp_server` holds one loaded model
* and one offline task session per active model id).
*
* This module is deliberately only a transport with a strict fallback
* contract: every failure raises AudioServerError (or VoiceCliError for a
* caller cancellation), and the service falls back to the one-shot CLI.
* The server is pinned to one model/backend combination at a time; any
* change restarts it. It binds loopback on a freshly picked free port, and
* readiness is never trusted from the port alone: the spawned child must
* still be alive, answer /health, and report the exact model id and path
* it was started with on /v1/models. That matters because a second
* audiocpp_server started on an occupied port did not exit promptly in
* the spike — it lingered without serving.
*
* The child is also started with `--max-loaded-models 1` and the configured
* `--idle-unload-ms` step: after that long without a load/run the server
* itself drops the resident model (freeing its RAM/VRAM) and reloads it
* lazily on the next request, so a warm-but-idle child does not hold the
* model forever. The triple readiness check above still runs at startup;
* reuse after an idle unload needs no extra check because the entry stays
* registered and the transcription request triggers the reload upstream.
*/
/** Model id the pinned server is started with (--model-id); stable across audio.cpp versions. */
const SERVER_MODEL_ID = "voice-cli";
const STARTUP_TIMEOUT_MS = 12e4;
const HEALTH_POLL_MS = 200;
const MODELS_TIMEOUT_MS = 15e3;
const FAILURE_COOLDOWN_MS = 6e4;
const STOP_GRACE_MS = 5e3;
const LOG_TAIL_CHARS = 64 * 1024;
/** Failure of the persistent server transport. The caller falls back to one-shot transcription. */
var AudioServerError = class extends Error {
	technical;
	constructor(message, technical) {
		super(message);
		this.name = "AudioServerError";
		this.technical = technical ?? message;
	}
};
/** Executable file name for the audio.cpp server on one platform. */
function serverExecutableName(platform = process.platform) {
	return platform === "win32" ? "audiocpp_server.exe" : "audiocpp_server";
}
/**
* Find the audio.cpp server program for a configured CLI path: beside the
* CLI first, then under the other install roots (Homebrew keg layout), in
* the same spirit as the model-manager resolution. Empty when none exists.
*/
function resolveServerPath(cliPath, platform = process.platform) {
	if (cliPath === "") return "";
	const name = serverExecutableName(platform);
	const candidates = [join(dirname(resolve(cliPath)), name), ...installFileCandidates(cliPath, [[name]], { platform })];
	const seen = /* @__PURE__ */ new Set();
	for (const candidate of candidates) {
		const key = platform === "win32" ? candidate.toLowerCase() : candidate;
		if (seen.has(key)) continue;
		seen.add(key);
		if (isFile$1(candidate)) return candidate;
	}
	return "";
}
/** Verify a server program answers --version like audio.cpp (same check the CLI probe uses). */
async function probeServerVersion(serverPath) {
	const result = await captureCommand(serverPath, ["--version"], { timeoutMs: 8e3 });
	if (result.timedOut || result.errorCode !== void 0 || result.code !== 0) return void 0;
	return parseVersionOutput(result.stdout + "\n" + result.stderr).version;
}
/** Parse a GET /v1/models body into its entries; malformed bodies yield no entries. */
function parseServerModels(text) {
	let parsed;
	try {
		parsed = JSON.parse(text);
	} catch {
		return [];
	}
	if (typeof parsed !== "object" || parsed === null) return [];
	const data = parsed.data;
	if (!Array.isArray(data)) return [];
	const entries = [];
	for (const raw of data) {
		if (typeof raw !== "object" || raw === null) continue;
		const entry = raw;
		if (typeof entry.id !== "string" || entry.id === "") continue;
		entries.push({
			id: entry.id,
			...typeof entry.path === "string" && entry.path !== "" ? { path: entry.path } : {},
			...typeof entry.loaded === "boolean" ? { loaded: entry.loaded } : {}
		});
	}
	return entries;
}
/** Whether two model paths name the same file, under the platform's case rules. */
function sameModelPath(left, right, platform = process.platform) {
	const a = resolve(left);
	const b = resolve(right);
	return platform === "win32" ? a.toLowerCase() === b.toLowerCase() : a === b;
}
function defaultSpawn(file, args, cwd) {
	return spawn(file, [...args], {
		cwd,
		env: process.env,
		shell: false,
		windowsHide: true,
		stdio: [
			"ignore",
			"pipe",
			"pipe"
		]
	});
}
function defaultFindFreePort() {
	return new Promise((resolvePromise, rejectPromise) => {
		const server = createServer();
		server.once("error", rejectPromise);
		server.listen(0, "127.0.0.1", () => {
			const address = server.address();
			const port = typeof address === "object" && address !== null ? address.port : 0;
			server.close(() => resolvePromise(port));
		});
	});
}
function sleep(ms) {
	return new Promise((resolveSleep) => setTimeout(resolveSleep, ms));
}
function appendTail(current, chunk) {
	const next = current + chunk.toString("utf8");
	return next.length > LOG_TAIL_CHARS ? next.slice(next.length - LOG_TAIL_CHARS) : next;
}
/**
* One pinned audiocpp_server child, reused across dictations.
* Not safe for concurrent transcribe calls; the service already serializes
* dictations, and ensure() still deduplicates a concurrent start.
*/
var PersistentAudioServer = class {
	deps;
	running;
	starting;
	startingChild;
	startingGeneration = 0;
	generation = 0;
	failure;
	constructor(deps = {}) {
		this.deps = deps;
	}
	now() {
		return this.deps.now?.() ?? Date.now();
	}
	fetchFn() {
		return this.deps.fetchFn ?? fetch;
	}
	/** Snapshot for status reporting; never starts anything. */
	state() {
		if (this.running !== void 0) return "ready";
		if (this.starting !== void 0) return "starting";
		if (this.failure !== void 0 && this.now() < this.failure.until) return "failed";
		return "stopped";
	}
	/** Whether a server child exists for this exact configuration and is alive. */
	reusable(key) {
		const running = this.running;
		if (running === void 0 || running.key !== key) return void 0;
		if (running.child.exitCode !== null || running.child.signalCode !== null) {
			this.running = void 0;
			return;
		}
		return running;
	}
	keyFor(request, serverPath) {
		return JSON.stringify([
			serverPath,
			resolve(request.modelPath),
			request.family,
			request.modelSpecDir ?? "",
			[...request.backendArgs],
			normalizeIdleUnloadMs(request.idleUnloadMs)
		]);
	}
	/** Signal a child the way plugin unload does elsewhere: dispatch the kill, do not wait here. */
	killChild(child) {
		try {
			child.kill();
		} catch {}
	}
	/** Remember a failure briefly so repeat dictations go straight to one-shot instead of retrying. */
	rememberFailure(key, technical) {
		this.failure = {
			key,
			until: this.now() + FAILURE_COOLDOWN_MS,
			technical
		};
	}
	async start(request, key, serverPath) {
		const probe = this.deps.probeVersion ?? probeServerVersion;
		let version;
		try {
			version = await probe(serverPath);
		} catch {
			version = void 0;
		}
		if (request.signal?.aborted) throw new VoiceCliError("cancelled");
		if (version === void 0) throw new AudioServerError("audio.cpp server did not answer its version probe", `audiocpp_server at ${serverPath} did not report a usable --version`);
		const port = await (this.deps.findFreePort ?? defaultFindFreePort)();
		if (request.signal?.aborted) throw new VoiceCliError("cancelled");
		const generation = ++this.generation;
		const args = [
			"--task",
			"asr",
			"--model",
			request.modelPath,
			"--family",
			request.family,
			...request.modelSpecDir !== void 0 && request.modelSpecDir !== "" ? ["--model-spec-override", request.modelSpecDir] : [],
			"--model-id",
			SERVER_MODEL_ID,
			...request.backendArgs,
			"--host",
			"127.0.0.1",
			"--port",
			String(port),
			"--no-ui",
			"--idle-unload-ms",
			String(normalizeIdleUnloadMs(request.idleUnloadMs)),
			"--max-loaded-models",
			"1"
		];
		let child;
		try {
			child = (this.deps.spawnProcess ?? defaultSpawn)(serverPath, args, dirname(serverPath));
		} catch (error) {
			throw new AudioServerError("audio.cpp server could not be started", String(error));
		}
		this.startingChild = child;
		this.startingGeneration = generation;
		let tail = "";
		child.stdout?.on("data", (chunk) => {
			tail = appendTail(tail, chunk);
		});
		child.stderr?.on("data", (chunk) => {
			tail = appendTail(tail, chunk);
		});
		const exited = new Promise((resolveExited) => {
			child.once("error", (error) => {
				resolveExited({
					code: null,
					signal: null,
					error: error.code ?? String(error)
				});
			});
			child.once("close", (code, signal) => {
				resolveExited({
					code,
					signal
				});
			});
		});
		const handleTail = () => tail.slice(-2e3);
		try {
			await this.waitReady(child, port, exited, handleTail, request.signal);
			await this.verifyModel(port, request, request.signal);
		} catch (error) {
			this.killChild(child);
			if (this.startingChild === child) this.startingChild = void 0;
			if (error instanceof VoiceCliError) throw error;
			const technical = error instanceof AudioServerError ? error.technical : `${error instanceof Error ? error.message : String(error)}; server log: ${handleTail()}`;
			this.rememberFailure(key, technical);
			throw new AudioServerError("audio.cpp server did not become ready", technical);
		}
		if (this.startingChild === child) this.startingChild = void 0;
		const running = {
			key,
			generation,
			child,
			port,
			exited,
			logTail: handleTail
		};
		exited.then(() => {
			if (this.running?.generation === generation) this.running = void 0;
		});
		this.running = running;
		this.failure = void 0;
		return running;
	}
	async waitReady(child, port, exited, logTail, signal) {
		const deadline = this.now() + (this.deps.startupTimeoutMs ?? STARTUP_TIMEOUT_MS);
		const fetchFn = this.fetchFn();
		for (;;) {
			if (signal?.aborted) throw new VoiceCliError("cancelled");
			if (child.exitCode !== null || child.signalCode !== null) {
				const outcome = await exited.catch(() => ({
					code: null,
					signal: null
				}));
				throw new AudioServerError("audio.cpp server exited during startup", `server exited (code ${outcome.code}, signal ${outcome.signal}); log: ${logTail()}`);
			}
			try {
				if ((await fetchFn(`http://127.0.0.1:${port}/health`, { signal: AbortSignal.timeout(2e3) })).ok) return;
			} catch {}
			if (this.now() >= deadline) throw new AudioServerError("audio.cpp server did not become ready in time", `no healthy /health answer within the startup budget; log: ${logTail()}`);
			await sleep(HEALTH_POLL_MS);
		}
	}
	async verifyModel(port, request, signal) {
		let body;
		try {
			const response = await this.fetchFn()(`http://127.0.0.1:${port}/v1/models`, { signal: AbortSignal.timeout(MODELS_TIMEOUT_MS) });
			body = await response.text();
			if (signal?.aborted) throw new VoiceCliError("cancelled");
			if (!response.ok) throw new AudioServerError("audio.cpp server did not report its models", `GET /v1/models returned HTTP ${response.status}: ${body.slice(0, 500)}`);
		} catch (error) {
			if (error instanceof VoiceCliError) throw error;
			if (error instanceof AudioServerError) throw error;
			throw new AudioServerError("audio.cpp server did not report its models", String(error));
		}
		const entry = parseServerModels(body).find((candidate) => candidate.id === SERVER_MODEL_ID);
		if (entry === void 0) throw new AudioServerError("audio.cpp server reported a different model than requested", `GET /v1/models has no "${SERVER_MODEL_ID}" entry: ${body.slice(0, 500)}`);
		if (entry.path !== void 0 && !sameModelPath(entry.path, request.modelPath)) throw new AudioServerError("audio.cpp server reported a different model than requested", `GET /v1/models reports ${entry.path}, expected ${resolve(request.modelPath)}`);
	}
	async ensure(request) {
		if (request.signal?.aborted) throw new VoiceCliError("cancelled");
		const serverPath = resolveServerPath(request.cliPath);
		const key = this.keyFor(request, serverPath);
		if (this.failure !== void 0 && this.failure.key === key && this.now() < this.failure.until) throw new AudioServerError("audio.cpp server is temporarily unavailable", this.failure.technical);
		if (serverPath === "") {
			const technical = `no audiocpp_server beside ${request.cliPath}`;
			this.rememberFailure(key, technical);
			throw new AudioServerError("audio.cpp server program not found beside the CLI", technical);
		}
		const warm = this.reusable(key);
		if (warm !== void 0) return warm;
		if (this.running !== void 0) await this.stop();
		if (this.starting !== void 0) {
			const started = await this.starting.catch(() => void 0);
			const ready = started !== void 0 && started.key === key ? started : this.reusable(key);
			if (ready !== void 0) return ready;
			if (this.failure !== void 0 && this.failure.key === key && this.now() < this.failure.until) throw new AudioServerError("audio.cpp server is temporarily unavailable", this.failure.technical);
		}
		const starting = this.start(request, key, serverPath);
		this.starting = starting;
		try {
			return await starting;
		} catch (error) {
			if (error instanceof AudioServerError) this.rememberFailure(key, error.technical);
			throw error;
		} finally {
			if (this.starting === starting) this.starting = void 0;
		}
	}
	/** Recycle a failed running server and remember the failure for the cooldown window. */
	async failRunning(running, technical) {
		this.rememberFailure(running.key, technical);
		if (this.running?.generation === running.generation) await this.stop();
		throw new AudioServerError("audio.cpp server transcription failed", technical);
	}
	/**
	* Transcribe one recording through the warm server.
	* Throws VoiceCliError('cancelled') when the caller cancels (the server
	* stays warm and reusable); every other failure is an AudioServerError
	* after recycling the server, so the caller can fall back to one-shot.
	*/
	async transcribe(request) {
		const running = await this.ensure(request);
		if (request.signal?.aborted) throw new VoiceCliError("cancelled");
		const form = new FormData();
		form.append("model", SERVER_MODEL_ID);
		if (request.language !== "") form.append("language", request.language);
		form.append("file", new Blob([request.audio], { type: "audio/wav" }), "recording.wav");
		const timeoutMs = request.timeoutMs ?? 12e4;
		let timedOut = false;
		const controller = new AbortController();
		const timer = setTimeout(() => {
			timedOut = true;
			controller.abort();
		}, timeoutMs);
		timer.unref?.();
		const signals = [controller.signal];
		if (request.signal !== void 0) signals.push(request.signal);
		let response;
		try {
			response = await this.fetchFn()(`http://127.0.0.1:${running.port}/v1/audio/transcriptions`, {
				method: "POST",
				body: form,
				signal: signals.length > 1 ? AbortSignal.any(signals) : controller.signal
			});
		} catch (error) {
			clearTimeout(timer);
			if (request.signal?.aborted && !timedOut) throw new VoiceCliError("cancelled");
			const detail = timedOut ? `server transcription exceeded ${timeoutMs} ms` : `server request failed: ${error instanceof Error ? error.message : String(error)}`;
			return await this.failRunning(running, detail);
		}
		const body = await response.text().catch(() => "");
		clearTimeout(timer);
		if (request.signal?.aborted && !timedOut) throw new VoiceCliError("cancelled");
		if (timedOut) return await this.failRunning(running, `server transcription exceeded ${timeoutMs} ms`);
		if (!response.ok) return await this.failRunning(running, `POST /v1/audio/transcriptions returned HTTP ${response.status}: ${body.slice(0, 1e3)}`);
		let parsed;
		try {
			parsed = JSON.parse(body);
		} catch {
			return await this.failRunning(running, `server returned a non-JSON transcription response: ${body.slice(0, 500)}`);
		}
		const text = typeof parsed?.text === "string" ? parsed.text.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n").trim() : "";
		if (text === "") return await this.failRunning(running, "server returned an empty transcription");
		return text;
	}
	/** Stop the warm server now and wait (bounded) for the child to exit. */
	async stop() {
		if (this.starting !== void 0) {
			const starting = this.starting;
			this.killChildGeneration();
			await starting.catch(() => void 0);
		}
		const running = this.running;
		if (running === void 0) return;
		this.running = void 0;
		this.generation += 1;
		this.killChild(running.child);
		if (await Promise.race([running.exited.then(() => "exited"), sleep(STOP_GRACE_MS).then(() => "timeout")]) === "timeout") {
			try {
				running.child.kill("SIGKILL");
			} catch {}
			await Promise.race([running.exited.catch(() => void 0), sleep(2e3)]);
		}
	}
	killChildGeneration() {
		this.generation += 1;
		if (this.startingChild !== void 0) {
			this.killChild(this.startingChild);
			this.startingChild = void 0;
		}
	}
	/**
	* Dispatch termination synchronously without waiting (plugin unload and
	* model-file removal). On Windows kill() is already process termination;
	* on POSIX it sends SIGTERM. A server that is still starting is killed too.
	*/
	stopNow() {
		this.killChildGeneration();
		const running = this.running;
		this.running = void 0;
		if (running !== void 0) this.killChild(running.child);
	}
	/** Stop the warm server when the Host plugin unloads. */
	dispose() {
		this.stopNow();
	}
};
//#endregion
//#region src/host/wav.ts
/** Strict validation of the canonical dictation WAV accepted by the Host. */
function fourCC(bytes, offset) {
	return String.fromCharCode(bytes[offset], bytes[offset + 1], bytes[offset + 2], bytes[offset + 3]);
}
/**
* Walk the RIFF chunks of a canonical 16 kHz mono PCM16 WAV.
* @throws VoiceCliError with invalid-audio on any deviation.
*/
function wavLayout(input) {
	if (input.byteLength < 44) throw new VoiceCliError("invalid-audio", "audio is too short");
	const view = new DataView(input.buffer, input.byteOffset, input.byteLength);
	if (fourCC(input, 0) !== "RIFF" || fourCC(input, 8) !== "WAVE") throw new VoiceCliError("invalid-audio", "not a RIFF/WAVE file");
	let offset = 12;
	let fmtOk = false;
	let dataOffset;
	let dataLength;
	while (offset + 8 <= input.byteLength) {
		const id = fourCC(input, offset);
		const size = view.getUint32(offset + 4, true);
		const body = offset + 8;
		if (id === "fmt ") {
			if (size < 16 || body + 16 > input.byteLength) throw new VoiceCliError("invalid-audio", "truncated fmt chunk");
			const format = view.getUint16(body, true);
			const channels = view.getUint16(body + 2, true);
			const rate = view.getUint32(body + 4, true);
			const bits = view.getUint16(body + 14, true);
			if (format !== 1 || channels !== 1 || rate !== 16e3 || bits !== 16) throw new VoiceCliError("invalid-audio", "expected 16 kHz mono PCM16 WAV");
			fmtOk = true;
		} else if (id === "data") {
			if (body + size > input.byteLength) throw new VoiceCliError("invalid-audio", "truncated data chunk");
			dataOffset = body;
			dataLength = size;
		}
		offset = body + size + size % 2;
	}
	if (!fmtOk || dataOffset === void 0 || dataLength === void 0) throw new VoiceCliError("invalid-audio", "missing fmt or data chunk");
	if (dataLength === 0) throw new VoiceCliError("invalid-audio", "empty recording");
	if (dataLength % 2 !== 0) throw new VoiceCliError("invalid-audio", "odd PCM16 byte length");
	return {
		dataOffset,
		dataLength,
		samples: dataLength / 2
	};
}
/**
* Validate a RIFF/WAVE recording as 16 kHz mono PCM16.
* The duration ceiling defaults to the two-minute default; the service
* passes the configured recording length (2, 5, or 10 minutes).
* @throws VoiceCliError with invalid-audio or audio-too-long.
*/
function validateWav(input, maxDurationSeconds = 120) {
	const { samples } = wavLayout(input);
	const durationSeconds = samples / AUDIO_SAMPLE_RATE;
	if (durationSeconds > maxDurationSeconds + .05) throw new VoiceCliError("audio-too-long", "recording exceeds the maximum duration");
	return {
		samples,
		durationSeconds
	};
}
function writeFourCC(bytes, offset, value) {
	for (let i = 0; i < 4; i++) bytes[offset + i] = value.charCodeAt(i);
}
/**
* Copy the PCM16 samples in `[startSample, endSample)` of a validated WAV
* into a fresh canonical 44-byte-header WAV. The kept samples are copied
* byte for byte, so trimming leading/trailing silence cannot alter the
* speech that remains.
* @throws VoiceCliError with invalid-audio on a malformed WAV or range.
*/
function sliceWavAudio(input, startSample, endSample) {
	const { dataOffset, samples } = wavLayout(input);
	const start = Math.floor(startSample);
	const end = Math.floor(endSample);
	if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end > samples || end <= start) throw new VoiceCliError("invalid-audio", "slice range outside the recording");
	const dataLength = (end - start) * 2;
	const out = new Uint8Array(44 + dataLength);
	const view = new DataView(out.buffer);
	writeFourCC(out, 0, "RIFF");
	view.setUint32(4, 36 + dataLength, true);
	writeFourCC(out, 8, "WAVE");
	writeFourCC(out, 12, "fmt ");
	view.setUint32(16, 16, true);
	view.setUint16(20, 1, true);
	view.setUint16(22, 1, true);
	view.setUint32(24, AUDIO_SAMPLE_RATE, true);
	view.setUint32(28, AUDIO_SAMPLE_RATE * 2, true);
	view.setUint16(32, 2, true);
	view.setUint16(34, 16, true);
	writeFourCC(out, 36, "data");
	view.setUint32(40, dataLength, true);
	out.set(input.subarray(dataOffset + start * 2, dataOffset + end * 2), 44);
	return out;
}
/**
* Tolerant PCM16 layout for TTS output WAVs (any sample rate): walk the
* RIFF chunks for `fmt ` and `data` without imposing the dictation
* recording shape.
* @throws VoiceCliError with invalid-audio on a malformed or non-PCM16 file.
*/
function ttsWavLayout(input) {
	if (input.byteLength < 44) throw new VoiceCliError("invalid-audio", "speech audio is too short");
	const view = new DataView(input.buffer, input.byteOffset, input.byteLength);
	if (fourCC(input, 0) !== "RIFF" || fourCC(input, 8) !== "WAVE") throw new VoiceCliError("invalid-audio", "speech is not a RIFF/WAVE file");
	let offset = 12;
	let channels;
	let sampleRate;
	let bitsPerSample;
	let dataOffset;
	let dataLength;
	while (offset + 8 <= input.byteLength) {
		const id = fourCC(input, offset);
		const size = view.getUint32(offset + 4, true);
		const body = offset + 8;
		if (id === "fmt ") {
			if (size < 16 || body + 16 > input.byteLength) throw new VoiceCliError("invalid-audio", "truncated fmt chunk");
			const format = view.getUint16(body, true);
			channels = view.getUint16(body + 2, true);
			sampleRate = view.getUint32(body + 4, true);
			bitsPerSample = view.getUint16(body + 14, true);
			if (format !== 1 || bitsPerSample !== 16 || channels === void 0 || channels < 1 || sampleRate === void 0 || sampleRate < 1) throw new VoiceCliError("invalid-audio", "speech is not PCM16 WAV");
		} else if (id === "data") {
			if (body + size > input.byteLength) throw new VoiceCliError("invalid-audio", "truncated data chunk");
			dataOffset = body;
			dataLength = size;
		}
		offset = body + size + size % 2;
	}
	if (channels === void 0 || sampleRate === void 0 || bitsPerSample === void 0 || dataOffset === void 0 || dataLength === void 0) throw new VoiceCliError("invalid-audio", "missing fmt or data chunk in speech audio");
	return {
		channels,
		sampleRate,
		bitsPerSample,
		dataOffset,
		dataLength
	};
}
/**
* Concatenate same-format PCM16 WAVs (the segments of one chunked
* synthesis) into one canonical WAV: the format of the first chunk wins
* and every chunk must match it exactly, payloads copied byte for byte.
* @throws VoiceCliError with invalid-audio on malformed or mixed formats.
*/
function concatWavAudio(chunks) {
	if (chunks.length === 0) throw new VoiceCliError("invalid-audio", "no speech segments to join");
	const layouts = chunks.map(ttsWavLayout);
	const first = layouts[0];
	for (const layout of layouts) if (layout.channels !== first.channels || layout.sampleRate !== first.sampleRate || layout.bitsPerSample !== first.bitsPerSample) throw new VoiceCliError("invalid-audio", "speech segments have mismatched WAV formats");
	const blockAlign = first.channels * 2;
	const dataLength = layouts.reduce((total, layout) => total + layout.dataLength, 0);
	const out = new Uint8Array(44 + dataLength);
	const view = new DataView(out.buffer);
	writeFourCC(out, 0, "RIFF");
	view.setUint32(4, 36 + dataLength, true);
	writeFourCC(out, 8, "WAVE");
	writeFourCC(out, 12, "fmt ");
	view.setUint32(16, 16, true);
	view.setUint16(20, 1, true);
	view.setUint16(22, first.channels, true);
	view.setUint32(24, first.sampleRate, true);
	view.setUint32(28, first.sampleRate * blockAlign, true);
	view.setUint16(32, blockAlign, true);
	view.setUint16(34, first.bitsPerSample, true);
	writeFourCC(out, 36, "data");
	view.setUint32(40, dataLength, true);
	let at = 44;
	for (let index = 0; index < chunks.length; index++) {
		const layout = layouts[index];
		out.set(chunks[index].subarray(layout.dataOffset, layout.dataOffset + layout.dataLength), at);
		at += layout.dataLength;
	}
	return out;
}
/**
* Padding kept around detected speech when trimming, in samples (250 ms):
* soft onsets and endings the detector rounded off stay in the recording.
*/
const VAD_TRIM_PADDING_SAMPLES = 4e3;
/**
* Trim silence before the first and after the last detected speech segment,
* keeping `paddingSamples` of context on each side. Interior silences are
* kept untouched (a slow phrase with pauses stays one recording), and with
* no detected speech the recording is returned unchanged — a detector that
* heard nothing must never discard a dictation the ASR model might catch.
* Returns the input unchanged when the trim would remove nothing.
*/
function trimWavToSpeech(input, segments, paddingSamples = VAD_TRIM_PADDING_SAMPLES) {
	if (segments.length === 0) return input;
	const { samples } = wavLayout(input);
	const padding = Math.max(0, Math.floor(paddingSamples));
	let start = samples;
	let end = 0;
	for (const segment of segments) {
		if (!Number.isFinite(segment.startSample) || !Number.isFinite(segment.endSample)) continue;
		start = Math.min(start, Math.floor(segment.startSample));
		end = Math.max(end, Math.floor(segment.endSample));
	}
	if (end <= start) return input;
	start = Math.max(0, start - padding);
	end = Math.min(samples, end + padding);
	if (start === 0 && end >= samples) return input;
	return sliceWavAudio(input, start, end);
}
//#endregion
//#region src/host/service.ts
/**
* Host-side orchestration for Voice CLI: settings probes, model status,
* dictation (one-shot by default, optional warm audio.cpp server with
* one-shot fallback), and optional model downloads.
*/
const PROBE_TTL_MS = 15e3;
const MANAGER_TTL_MS = 3e4;
const DETECTION_TTL_MS = 6e4;
/**
* Longest text one synthesis chunk may carry on the chunked retry path.
* Some reading models reject long inputs outright (KittenTTS caps its
* phoneme string near 510 symbols and does not segment internally), so a
* failed long synthesis is retried sentence by sentence under this bound
* and the WAV segments are concatenated back into one answer.
*/
const TTS_CHUNK_MAX_CHARS = 400;
/**
* Text cleanup before synthesis: emoji variation selectors (U+FE0E/U+FE0F)
* and zero-width joiners make some model tokenizers fail outright
* (Supertonic has no indexer entry for U+FE0F), while no reading voice
* pronounces them. Removing them cannot change what is spoken.
*/
function sanitizeTtsText(text) {
	return text.replace(/[\uFE0E\uFE0F\u200D]/g, "");
}
/** Pack a long text into sentence-boundaried chunks of at most `maxChars`. */
function splitTtsChunks(text, maxChars = TTS_CHUNK_MAX_CHARS) {
	const sentences = text.match(/[^.!?…\n]+[.!?…]+["')\]]*\s*|\n+|[^\n.!?…]+/g) ?? [text];
	const chunks = [];
	let current = "";
	const push = (piece) => {
		if (current !== "" && current.length + 1 + piece.length > maxChars) {
			chunks.push(current);
			current = piece;
		} else current = current === "" ? piece : `${current} ${piece}`;
	};
	for (const raw of sentences) {
		let piece = raw.replace(/\s+/g, " ").trim();
		while (piece.length > maxChars) {
			let cut = piece.lastIndexOf(" ", maxChars);
			if (cut <= 0) cut = maxChars;
			push(piece.slice(0, cut).trim());
			piece = piece.slice(cut).trim();
		}
		if (piece !== "") push(piece);
	}
	if (current !== "") chunks.push(current);
	return chunks.length > 0 ? chunks : [text];
}
function effectiveModelsRoot(settings) {
	if (settings.modelsRoot !== "") return resolve(settings.modelsRoot);
	if (settings.cliPath === "") return "";
	return defaultModelsRootForCli(settings.cliPath);
}
function managerInfoToView(manager) {
	const path = manager.nativePath ?? manager.scriptPath;
	return {
		state: manager.state,
		...manager.reason === void 0 ? {} : { reason: manager.reason },
		...manager.pythonVersion === void 0 ? {} : { pythonVersion: manager.pythonVersion },
		...manager.kind === void 0 ? {} : { kind: manager.kind },
		...path === void 0 || path === "" ? {} : { path },
		...manager.python === void 0 || manager.python === "" ? {} : { pythonPath: manager.python }
	};
}
var VoiceCliService = class {
	options;
	lifetime = new AbortController();
	downloadManager;
	audioServer;
	probeCache;
	catalogCache;
	managerCache;
	detectionCache;
	detectionInFlight;
	dictating = false;
	speaking = false;
	constructor(options) {
		this.options = options;
		this.audioServer = new PersistentAudioServer(options.audioServerDeps);
		this.downloadManager = new DownloadManager({
			timeoutMs: options.downloadTimeoutMs,
			onSettled: (outcome) => {
				this.catalogCache = void 0;
				if (outcome.state === "failed") {
					const diagnostics = this.downloadManager?.diagnostics() ?? "";
					console.warn(`[dsh-plugin-voice-cli] model download failed (${outcome.error ?? "unknown"}): ${diagnostics.slice(-2e3)}`);
				}
			}
		});
	}
	async probeFor(cliPath, force) {
		const now = Date.now();
		if (!force && this.probeCache !== void 0 && this.probeCache.key === cliPath && now - this.probeCache.at < PROBE_TTL_MS) return this.probeCache.value;
		const value = await (this.options.probeCli ?? probeCli)(cliPath);
		this.probeCache = {
			key: cliPath,
			value,
			at: now
		};
		return value;
	}
	/**
	* Search for a verified audio.cpp program. Results (including "none") are
	* cached briefly so status polls do not respawn candidates; a forced call
	* always searches again. Concurrent callers share one search.
	*/
	async detectCli(force = false) {
		const now = Date.now();
		if (!force && this.detectionCache !== void 0 && now - this.detectionCache.at < DETECTION_TTL_MS) return this.detectionCache.value;
		if (this.detectionInFlight !== void 0) return this.detectionInFlight;
		const search = (this.options.detectCli ?? detectCli)().then((value) => {
			this.detectionCache = {
				value,
				at: Date.now()
			};
			return value;
		}).finally(() => {
			if (this.detectionInFlight === search) this.detectionInFlight = void 0;
		});
		this.detectionInFlight = search;
		return search;
	}
	catalogFor(cliPath, modelsRoot, force) {
		const key = JSON.stringify([cliPath, modelsRoot]);
		if (!force && this.catalogCache !== void 0 && this.catalogCache.key === key) return this.catalogCache.value;
		const value = (this.options.readCatalog ?? readCatalog)(cliPath, modelsRoot);
		this.catalogCache = {
			key,
			value
		};
		return value;
	}
	async managerFor(settings, probe, catalog, force = false) {
		const cliDir = settings.cliPath === "" ? "" : dirname(resolve(settings.cliPath));
		const resolution = resolveManager(settings.modelManagerPath, settings.cliPath);
		const key = JSON.stringify([
			settings.pythonPath,
			resolution ?? null,
			catalog.specsDir ?? null,
			cliDir
		]);
		const now = Date.now();
		if (!force && this.managerCache !== void 0 && this.managerCache.key === key && now - this.managerCache.at < MANAGER_TTL_MS) return this.managerCache.value;
		const probed = await (this.options.probeManager ?? probeManager)(settings.pythonPath, resolution, catalog.specsDir);
		const value = {
			...probed,
			...probed.kind === void 0 && resolution !== void 0 ? { kind: resolution.kind } : {},
			...probed.nativePath === void 0 && probed.scriptPath === void 0 && resolution !== void 0 && resolution.path !== "" ? resolution.kind === "native" ? { nativePath: resolution.path } : { scriptPath: resolution.path } : {}
		};
		this.managerCache = {
			key,
			value,
			at: now
		};
		return value;
	}
	backendsFromProbe(probe) {
		const devices = probe.devices ?? [];
		const views = [];
		const seen = /* @__PURE__ */ new Set();
		for (const device of devices) {
			if (seen.has(device.backend)) continue;
			seen.add(device.backend);
			const description = device.description !== "" && device.description !== device.name ? ` (${device.description})` : "";
			views.push({
				id: device.backend,
				label: device.backend.toUpperCase(),
				deviceName: `${device.name}${description}`
			});
		}
		if (views.length === 0) for (const backend of probe.backends ?? []) {
			if (seen.has(backend)) continue;
			seen.add(backend);
			views.push({
				id: backend,
				label: backend.toUpperCase(),
				deviceName: ""
			});
		}
		return views;
	}
	resolveSelectedModel(settings, catalog) {
		if (settings.model !== "") {
			const active = catalog.models.find((model) => model.id === settings.model);
			return {
				active,
				auto: false,
				missingExplicit: active === void 0
			};
		}
		return {
			active: chooseAutomaticModel(catalog.models),
			auto: true,
			missingExplicit: false
		};
	}
	/** Reading-voice counterpart of resolveSelectedModel, against the TTS catalog. */
	resolveSelectedTtsModel(settings, catalog) {
		if (settings.ttsModel !== "") {
			const active = catalog.ttsModels.find((model) => model.id === settings.ttsModel);
			return {
				active,
				auto: false,
				missingExplicit: active === void 0
			};
		}
		return {
			active: chooseAutomaticTtsModel(catalog.ttsModels),
			auto: true,
			missingExplicit: false
		};
	}
	freeSpaceFor(settings) {
		const modelsRoot = effectiveModelsRoot(settings);
		if (modelsRoot === "") return null;
		try {
			return (this.options.freeSpaceBytes ?? freeSpaceBytesForPath)(modelsRoot);
		} catch {
			return null;
		}
	}
	/** Build the complete status document for the settings page and mic preflight. */
	async status(force = false) {
		const settings = this.options.getSettings();
		const probe = await this.probeFor(settings.cliPath, force);
		const detected = settings.cliPath === "" ? await this.detectCli(force).then((found) => found === void 0 ? void 0 : {
			path: found.path,
			version: found.version
		}) : void 0;
		const catalog = this.catalogFor(settings.cliPath, settings.modelsRoot, force);
		const manager = await this.managerFor(settings, probe, catalog, force);
		const selected = this.resolveSelectedModel(settings, catalog);
		const selectedTts = this.resolveSelectedTtsModel(settings, catalog);
		const vadModel = chooseVadModel(catalog.vadModels);
		const backends = probe.state === "ready" ? this.backendsFromProbe(probe) : [];
		let activeBackend = null;
		let backendOk = true;
		if (probe.state === "ready") {
			const resolution = resolveBackend(probe, settings.backend);
			if (resolution.ok) activeBackend = resolution.backendId === "" ? null : backends.find((backend) => backend.id === resolution.backendId) ?? {
				id: resolution.backendId,
				label: resolution.backendId.toUpperCase(),
				deviceName: ""
			};
			else backendOk = false;
		}
		const cli = probe.state === "ready" ? {
			state: "ready",
			...probe.version === void 0 ? {} : { version: probe.version },
			...probe.backends === void 0 ? {} : { backends: probe.backends }
		} : probe.state === "not-configured" ? { state: "not-configured" } : probe.state === "missing" ? { state: "missing" } : {
			state: "error",
			...probe.error === void 0 ? {} : { error: probe.error }
		};
		let setupIssue = "none";
		if (probe.state !== "ready") setupIssue = "cli";
		else if (catalog.specsDir === void 0) setupIssue = "catalog";
		else if (selected.active === void 0) setupIssue = "model";
		else if (!backendOk) setupIssue = "backend";
		const models = catalog.models.map(viewOf);
		const downloads = catalog.downloads;
		const download = this.downloadManager.status();
		const server = normalizePersistentServer(settings.persistentServer) === "on" ? { state: this.audioServer.state() } : { state: "off" };
		return {
			pluginVersion: PLUGIN_VERSION,
			settings,
			editable: this.options.isEditable?.() ?? false,
			maxDurationSeconds: normalizeMaxDurationSeconds(settings.maxDurationSeconds),
			silenceStopSeconds: normalizeSilenceStopSeconds(settings.silenceStopSeconds),
			vadModelId: vadModel?.id ?? "",
			vadDownloads: catalog.vadDownloads,
			server,
			cli,
			...detected === void 0 ? {} : { detectedCli: detected },
			catalog: { state: catalog.specsDir === void 0 ? "missing" : "ready" },
			modelId: selected.active?.id ?? "",
			autoModel: selected.auto,
			models,
			ttsModelId: selectedTts.active?.id ?? "",
			ttsAutoModel: selectedTts.auto,
			ttsModels: catalog.ttsModels.map(viewOf),
			ttsDownloads: catalog.ttsDownloads,
			languages: selected.active?.languages ?? [],
			backends,
			activeBackend,
			manager: managerInfoToView(manager),
			downloads,
			download,
			modelsRootFreeBytes: this.freeSpaceFor(settings),
			modelsRootResolved: effectiveModelsRoot(settings),
			ready: setupIssue === "none",
			setupIssue
		};
	}
	invalidateCaches() {
		this.probeCache = void 0;
		this.catalogCache = void 0;
		this.managerCache = void 0;
		this.detectionCache = void 0;
	}
	/**
	* Drop probe caches after a volatile configuration write, and stop any
	* warm persistent server: a saved change may alter the program, model,
	* backend, or the mode itself, and the next dictation must start the
	* exact configuration then in effect.
	*/
	refresh() {
		this.invalidateCaches();
		this.audioServer.stop().catch(() => {});
	}
	/** Validate and transcribe one WAV recording. Only one dictation runs at a time. */
	async transcribe(audio, signal) {
		if (this.dictating) throw new VoiceCliError("busy");
		this.dictating = true;
		try {
			if (this.lifetime.signal.aborted) throw new VoiceCliError("cancelled");
			if (signal?.aborted) throw new VoiceCliError("cancelled");
			const settings = this.options.getSettings();
			const validated = validateWav(audio, normalizeMaxDurationSeconds(settings.maxDurationSeconds));
			const probe = await this.probeFor(settings.cliPath, false);
			if (probe.state === "not-configured") throw new VoiceCliError("not-configured");
			if (probe.state === "missing") throw new VoiceCliError("cli-missing");
			if (probe.state !== "ready") throw new VoiceCliError("cli-failed", "audio.cpp CLI could not be probed");
			const catalog = this.catalogFor(settings.cliPath, settings.modelsRoot, false);
			if (catalog.specsDir === void 0) throw new VoiceCliError("catalog-missing");
			const selected = this.resolveSelectedModel(settings, catalog);
			if (selected.active === void 0) throw new VoiceCliError("model-missing");
			const backend = resolveBackend(probe, settings.backend);
			if (!backend.ok) throw new VoiceCliError("backend-unavailable");
			const language = settings.language === "" || settings.language === "auto" || !selected.active.acceptsLanguage || selected.active.languages.length > 0 && !selected.active.languages.includes(settings.language) ? "" : settings.language;
			const combinedSignal = signal === void 0 ? this.lifetime.signal : AbortSignal.any([signal, this.lifetime.signal]);
			let uploadAudio = audio;
			if (normalizeSilenceStopSeconds(settings.silenceStopSeconds) > 0) {
				const vadModel = chooseVadModel(catalog.vadModels);
				if (vadModel !== void 0) try {
					const segments = await (this.options.detectSpeech ?? detectSpeechWithCli)({
						cliPath: settings.cliPath,
						modelPath: vadModel.path,
						family: vadModel.family,
						...vadModel.entryDeclaredBySpec ? { modelSpecDir: catalog.specsDir } : {},
						backendArgs: backend.args,
						audio,
						signal: combinedSignal,
						timeoutMs: vadDetectionTimeoutMs(validated.durationSeconds),
						tempBase: this.options.tempBase
					});
					uploadAudio = trimWavToSpeech(audio, segments);
					if (uploadAudio !== audio) console.log(`[dsh-plugin-voice-cli] silence trim: ${segments.length} speech segment(s), ${audio.byteLength} -> ${uploadAudio.byteLength} bytes before transcription`);
				} catch (error) {
					if (combinedSignal.aborted) throw new VoiceCliError("cancelled");
					const detail = error instanceof Error ? error.message : String(error);
					console.warn(`[dsh-plugin-voice-cli] speech detection failed; transcribing the recording untrimmed: ${detail.slice(-2e3)}`);
				}
			}
			const run = this.options.transcribe ?? transcribeWithCli;
			const request = {
				cliPath: settings.cliPath,
				modelPath: selected.active.path,
				family: selected.active.family,
				...selected.active.entryDeclaredBySpec ? { modelSpecDir: catalog.specsDir } : {},
				backendArgs: backend.args,
				language,
				audio: uploadAudio,
				signal: combinedSignal,
				timeoutMs: transcriptionTimeoutMs(validated.durationSeconds),
				tempBase: this.options.tempBase
			};
			if (normalizePersistentServer(settings.persistentServer) === "on") try {
				return await this.audioServer.transcribe({
					...request,
					idleUnloadMs: normalizeIdleUnloadMs(settings.idleUnloadMs)
				});
			} catch (error) {
				if (error instanceof VoiceCliError) throw error;
				if (combinedSignal.aborted) throw new VoiceCliError("cancelled");
				const detail = error instanceof AudioServerError ? error.technical : error instanceof Error ? error.message : String(error);
				console.warn(`[dsh-plugin-voice-cli] persistent server failed; falling back to one-shot transcription: ${detail.slice(-2e3)}`);
			}
			return await run(request);
		} catch (error) {
			if (error instanceof VoiceCliError) {
				if (error.technical !== void 0) console.warn(`[dsh-plugin-voice-cli] transcription failed (${error.code}): ${error.technical}`);
				throw error;
			}
			const detail = error instanceof Error ? error.message : String(error);
			console.warn(`[dsh-plugin-voice-cli] transcription failed unexpectedly: ${detail}`);
			throw new VoiceCliError("cli-failed", "transcription failed", detail);
		} finally {
			this.dictating = false;
		}
	}
	/**
	* Synthesize one text locally with the selected reading voice and return
	* WAV bytes for the browser to play. One-shot CLI only: the persistent
	* audiocpp_server session is pinned to the ASR model/task for dictation,
	* so read-aloud pays a model load per request (a few seconds) instead of
	* competing with dictation for the warm server. Only one synthesis runs
	* at a time; a caller cancellation cancels the CLI child and is never
	* reported as a failure. No network is touched: the text goes to the
	* local CLI as a single argv entry and the audio comes back from its
	* temporary output file.
	*/
	async speak(text, signal) {
		if (this.speaking) throw new VoiceCliError("busy");
		this.speaking = true;
		try {
			if (this.lifetime.signal.aborted) throw new VoiceCliError("cancelled");
			if (signal?.aborted) throw new VoiceCliError("cancelled");
			const trimmed = sanitizeTtsText(text.trim());
			if (trimmed === "") throw new VoiceCliError("empty");
			if (trimmed.length > 12e3) throw new VoiceCliError("text-too-long");
			const speakText = trimmed;
			const settings = this.options.getSettings();
			const probe = await this.probeFor(settings.cliPath, false);
			if (probe.state === "not-configured") throw new VoiceCliError("not-configured");
			if (probe.state === "missing") throw new VoiceCliError("cli-missing");
			if (probe.state !== "ready") throw new VoiceCliError("cli-failed", "audio.cpp CLI could not be probed");
			const catalog = this.catalogFor(settings.cliPath, settings.modelsRoot, false);
			if (catalog.specsDir === void 0) throw new VoiceCliError("catalog-missing");
			const selected = this.resolveSelectedTtsModel(settings, catalog);
			if (selected.active === void 0) throw new VoiceCliError("model-missing");
			const backend = resolveBackend(probe, settings.backend);
			if (!backend.ok) throw new VoiceCliError("backend-unavailable");
			const voiceId = settings.ttsVoice !== "" && selected.active.voices.includes(settings.ttsVoice) ? settings.ttsVoice : "";
			const language = settings.ttsLanguage === "" || settings.ttsLanguage === "auto" || selected.active.languages.length > 0 && !selected.active.languages.includes(settings.ttsLanguage) ? "" : settings.ttsLanguage;
			const combinedSignal = signal === void 0 ? this.lifetime.signal : AbortSignal.any([signal, this.lifetime.signal]);
			const run = this.options.synthesize ?? synthesizeWithCli;
			const requestBase = {
				cliPath: settings.cliPath,
				modelPath: selected.active.path,
				family: selected.active.family,
				...selected.active.entryDeclaredBySpec ? { modelSpecDir: catalog.specsDir } : {},
				backendArgs: backend.args,
				language,
				signal: combinedSignal,
				tempBase: this.options.tempBase
			};
			const attempt = async (attemptText, attemptVoiceId) => run({
				...requestBase,
				text: attemptText,
				voiceId: attemptVoiceId,
				timeoutMs: synthesisTimeoutMs(attemptText.length)
			});
			try {
				return await attempt(speakText, voiceId);
			} catch (firstError) {
				if (!(firstError instanceof VoiceCliError) || firstError.code !== "cli-failed") throw firstError;
				let currentError = firstError;
				let effectiveVoiceId = voiceId;
				if (effectiveVoiceId !== "" && /voice/i.test(firstError.technical ?? "")) try {
					return await attempt(speakText, "");
				} catch (retryError) {
					if (!(retryError instanceof VoiceCliError) || retryError.code !== "cli-failed") throw retryError;
					currentError = retryError;
					effectiveVoiceId = "";
				}
				if (speakText.length > TTS_CHUNK_MAX_CHARS) try {
					const pieces = splitTtsChunks(speakText);
					const segments = [];
					for (const piece of pieces) segments.push(await attempt(piece, effectiveVoiceId));
					const joined = concatWavAudio(segments);
					if (joined.byteLength > 100663296) throw new VoiceCliError("cli-failed", "speech synthesis produced unexpectedly large audio");
					return joined;
				} catch {
					throw currentError;
				}
				throw currentError;
			}
		} catch (error) {
			if (error instanceof VoiceCliError) {
				if (error.technical !== void 0) console.warn(`[dsh-plugin-voice-cli] speech synthesis failed (${error.code}): ${error.technical}`);
				throw error;
			}
			const detail = error instanceof Error ? error.message : String(error);
			console.warn(`[dsh-plugin-voice-cli] speech synthesis failed unexpectedly: ${detail}`);
			throw new VoiceCliError("cli-failed", "speech synthesis failed", detail);
		} finally {
			this.speaking = false;
		}
	}
	/** Start installing one downloadable package from the current catalog. */
	async startDownload(packageId) {
		if (this.downloadManager.isRunning()) return {
			ok: false,
			error: "busy"
		};
		const settings = this.options.getSettings();
		const probe = await this.probeFor(settings.cliPath, false);
		const catalog = this.catalogFor(settings.cliPath, settings.modelsRoot, false);
		const target = catalog.downloads.find((option) => option.id === packageId) ?? catalog.vadDownloads.find((option) => option.id === packageId) ?? catalog.ttsDownloads.find((option) => option.id === packageId);
		if (target === void 0) throw new VoiceCliError("unknown-package");
		if (catalog.specsDir === void 0) throw new VoiceCliError("download-unavailable");
		const manager = await this.managerFor(settings, probe, catalog, true);
		if (!(manager.state === "ready" && (manager.kind === "native" && manager.nativePath !== void 0 && manager.nativePath !== "" || manager.kind === "python" && manager.python !== void 0 && manager.scriptPath !== void 0))) throw new VoiceCliError("download-unavailable");
		const modelsRoot = effectiveModelsRoot(settings);
		if (modelsRoot === "") throw new VoiceCliError("download-unavailable");
		if (target.sizeBytes !== null) {
			const freeBytes = this.freeSpaceFor(settings);
			if (freeBytes !== null && target.sizeBytes > freeBytes) throw new VoiceCliError("insufficient-disk-space", "not enough free space where models are stored", `package ${packageId} needs about ${target.sizeBytes} bytes, ${freeBytes} free on the models volume`);
		}
		const cliDir = settings.cliPath === "" ? "" : dirname(resolve(settings.cliPath));
		this.audioServer.stopNow();
		const result = this.downloadManager.start({
			kind: manager.kind,
			python: manager.python,
			scriptPath: manager.scriptPath,
			nativePath: manager.nativePath,
			specsDir: catalog.specsDir,
			modelsRoot,
			cliDir,
			packageId,
			label: target.label
		});
		if (!result.ok) return result.error === "busy" ? {
			ok: false,
			error: "busy"
		} : {
			ok: false,
			error: "spawn-failed"
		};
		return { ok: true };
	}
	cancelDownload() {
		return this.downloadManager.cancel();
	}
	/**
	* Remove one installed package's files from the models folder. The model
	* must be installed right now (resolved Host-side from the catalog, never
	* from a client path) and must not be the explicitly selected model:
	* switching the selection back to Automatic first is what unblocks it.
	* Removing the model Automatic would have picked is allowed; the next
	* status simply picks another one or none. Returns the bytes freed.
	*/
	removeInstalledModel(modelId) {
		if (this.downloadManager.isRunning()) throw new VoiceCliError("download-busy");
		if (this.dictating || this.speaking) throw new VoiceCliError("busy");
		const settings = this.options.getSettings();
		const catalog = this.catalogFor(settings.cliPath, settings.modelsRoot, false);
		const model = catalog.models.find((option) => option.id === modelId) ?? catalog.ttsModels.find((option) => option.id === modelId);
		if (model === void 0) throw new VoiceCliError("unknown-package");
		if (settings.model === modelId || settings.ttsModel === modelId) throw new VoiceCliError("model-active", "the selected model cannot be removed");
		this.audioServer.stopNow();
		const modelsRoot = effectiveModelsRoot(settings);
		if (modelsRoot === "") throw new VoiceCliError("model-missing");
		let freed;
		try {
			freed = deleteInstalledPackageFiles(modelsRoot, model);
		} catch (error) {
			if (error instanceof VoiceCliError) throw error;
			throw new VoiceCliError("internal", "could not remove the installed model", error instanceof Error ? error.message : String(error));
		}
		this.catalogCache = void 0;
		return freed;
	}
	isDownloading() {
		return this.downloadManager.isRunning();
	}
	/** Stop background work when the Host plugin unloads. */
	dispose() {
		this.lifetime.abort();
		this.audioServer.dispose();
		this.downloadManager.dispose();
		this.invalidateCaches();
	}
};
//#endregion
//#region src/index.ts
const inject = ["webServer"];
function describeError(error) {
	return error instanceof Error ? error.message : String(error);
}
/**
* Mount the Host service and its routes for the duration of the plugin fiber.
* @param ctx - Host plugin context.
* @param config - resolved, volatile plugin configuration.
*/
function apply(ctx, config) {
	const entry = ctx.fiber?.entry;
	const configEditor = () => {
		const candidate = ctx.get("configEditor");
		return candidate !== void 0 && typeof candidate.edit === "function" ? candidate : void 0;
	};
	const service = new VoiceCliService({
		getSettings: () => readSettings(config),
		isEditable: () => entry !== void 0 && configEditor() !== void 0
	});
	const saveSettings = async (patch) => {
		const editor = configEditor();
		if (editor === void 0 || entry === void 0) throw new VoiceCliError("config-unavailable", "settings cannot be saved in this profile");
		const validated = parseSettingsPatch(patch);
		if (!validated.ok) throw new VoiceCliError("invalid-request");
		try {
			await editor.edit(entry, (current) => ({
				...current,
				...validated.patch
			}));
		} catch (error) {
			throw new VoiceCliError("config-save-failed", "settings were not saved", describeError(error));
		}
	};
	ctx.effect(() => {
		const registered = [];
		try {
			for (const route of makeVoiceCliRoutes(service, saveSettings)) registered.push(ctx.webServer.register(route));
		} catch (error) {
			for (const dispose of registered) try {
				dispose();
			} catch {}
			service.dispose();
			throw error;
		}
		return () => {
			for (const dispose of registered) try {
				dispose();
			} catch {}
			service.dispose();
		};
	}, "voice-cli: routes and service");
}
//#endregion
export { Config, DEFAULT_SETTINGS, VoiceCliService, apply, candidateCliPaths, detectCli, inject, makeVoiceCliRoutes, parseSettingsPatch, probeCliVersion, readSettings };
