/**
 * Typed errors of the Sculdoc API: one class per status a caller handles differently, all carrying the stable
 * machine code, the JSON paths of validation issues and the request id to quote to support.
 * @module
 */
import type { components } from './generated/api.js';

/** Body of an error answer of the API. */
export type ApiErrorBody = components['schemas']['Error'];
/** A validation issue: the JSON path of the value at fault and an English message. */
export interface Issue {
	/** JSON path of the value at fault, e.g. `$.customer.name`. */
	path: string;
	/** English message, for logs. */
	message: string;
}

/** Base class of every error thrown by the client. */
export class SculdocError extends Error {
	override name = 'SculdocError';
}

/** Any non-2xx answer of the API; the subclasses below narrow it by status. */
export class SculdocApiError extends SculdocError {
	override name = 'SculdocApiError';
	/** HTTP status. */
	readonly status: number;
	/** Stable machine code, e.g. `data.invalid` (catalogue in the API reference); `http.<status>` without a body. */
	readonly code: string;
	/** Validation issues, each with its JSON path. */
	readonly issues: Issue[];
	/** Id of the request, to quote to support. */
	readonly requestId: string | undefined;
	constructor(status: number, body: ApiErrorBody | undefined, fallback = `HTTP ${status}`) {
		super(body?.error.message ?? fallback);
		this.status = status;
		this.code = body?.error.code ?? `http.${status}`;
		this.issues = body?.error.issues ?? [];
		this.requestId = body?.requestId;
	}
}

/** 400: malformed request (JSON body, parameters). */
export class BadRequestError extends SculdocApiError {
	override name = 'BadRequestError';
}
/** 401: missing or revoked API key. */
export class AuthenticationError extends SculdocApiError {
	override name = 'AuthenticationError';
}
/** 403: the API key may not do this (access, folder scope, allowed IPs) or the plan does not include the feature. */
export class PermissionDeniedError extends SculdocApiError {
	override name = 'PermissionDeniedError';
}
/** 404: template, version, render, job… not found in the organization of the key. */
export class NotFoundError extends SculdocApiError {
	override name = 'NotFoundError';
}
/** 409: conflict with the current state (idempotency key reused with another request, concurrent publication…). */
export class ConflictError extends SculdocApiError {
	override name = 'ConflictError';
}
/**
 * 410: archived version, document deleted by the retention policy (`document.expired`), or not kept as its caller asked
 * (`document.not_retained`, with its `render`).
 */
export class GoneError extends SculdocApiError {
	override name = 'GoneError';
	/** `document.not_retained`: the render, with its manifest and the SHA-256 of the PDF. */
	readonly render: components['schemas']['Render'] | undefined;
	constructor(status: number, body: ApiErrorBody | undefined, render?: components['schemas']['Render']) {
		super(status, body);
		this.render = render;
	}
}
/** 422: data refused by the contract of the version (`issues`), publication refused, unpinned version refused. */
export class ValidationError extends SculdocApiError {
	override name = 'ValidationError';
}
/** 429: rate limit of the key or quota of the organization. */
export class RateLimitError extends SculdocApiError {
	override name = 'RateLimitError';
	/** Seconds before the same request may succeed; undefined when waiting does not help (e.g. storage full). */
	readonly retryAfter: number | undefined;
	constructor(status: number, body: ApiErrorBody | undefined, retryAfter: number | undefined) {
		super(status, body);
		this.retryAfter = body?.error.retryAfter ?? retryAfter;
	}
}

/** A job that ended in `failed`; `job.error` tells why. */
export class JobFailedError extends SculdocError {
	override name = 'JobFailedError';
	constructor(readonly job: components['schemas']['Job']) {
		super(`job ${job.id} failed${job.error ? `: ${job.error.code}: ${job.error.message}` : ''}`);
	}
}

/** `waitForJob` gave up before the job ended; the job goes on (wait again, or use a webhook). */
export class JobTimeoutError extends SculdocError {
	override name = 'JobTimeoutError';
	constructor(readonly job: components['schemas']['Job']) {
		super(`job ${job.id} still ${job.status} after the wait timeout`);
	}
}

/** An import that ended in `failed`; `import_.error` tells why. */
export class ImportFailedError extends SculdocError {
	override name = 'ImportFailedError';
	constructor(readonly import_: components['schemas']['Import']) {
		super(`import ${import_.id} failed${import_.error ? `: ${import_.error.code}: ${import_.error.message}` : ''}`);
	}
}

/** `imports.wait` gave up before the import ended; the import goes on. */
export class ImportTimeoutError extends SculdocError {
	override name = 'ImportTimeoutError';
	constructor(readonly import_: components['schemas']['Import']) {
		super(`import ${import_.id} still ${import_.status} after the wait timeout`);
	}
}

/** A webhook delivery whose signature or timestamp does not check out. */
export class WebhookSignatureError extends SculdocError {
	override name = 'WebhookSignatureError';
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isErrorBody = (v: unknown): v is ApiErrorBody =>
	isRecord(v) && isRecord(v.error) && typeof v.error.code === 'string' && typeof v.error.message === 'string';
// The render beside the error of `document.not_retained`, as the API documents it.
const isRender = (v: unknown): v is components['schemas']['Render'] =>
	isRecord(v) && typeof v.id === 'string' && typeof v.status === 'string';

/** The typed error of a non-2xx answer of the API. */
export async function errorFromResponse(res: Response): Promise<SculdocApiError> {
	const parsed: unknown = await res.json().catch(() => undefined);
	const body = isErrorBody(parsed)
		? { ...parsed, error: { ...parsed.error, issues: parsed.error.issues ?? [] } }
		: undefined;
	switch (res.status) {
		case 400:
			return new BadRequestError(res.status, body);
		case 401:
			return new AuthenticationError(res.status, body);
		case 403:
			return new PermissionDeniedError(res.status, body);
		case 404:
			return new NotFoundError(res.status, body);
		case 409:
			return new ConflictError(res.status, body);
		case 410:
			return new GoneError(
				res.status,
				body,
				isRecord(parsed) && isRender(parsed.render) ? parsed.render : undefined,
			);
		case 422:
			return new ValidationError(res.status, body);
		case 429: {
			const header = Number(res.headers.get('retry-after'));
			return new RateLimitError(res.status, body, Number.isFinite(header) && header > 0 ? header : undefined);
		}
		default:
			return new SculdocApiError(res.status, body);
	}
}
