/**
 * Receiving webhooks and job callbacks: each delivery is a POST of a JSON envelope signed with HMAC-SHA256 over
 * `<timestamp>.<raw body>` (`X-Sculdoc-Signature: t=<unix seconds>,v1=<hex>`). Check the signature on the raw body
 * (before any JSON parsing), refuse old timestamps (replays) and dedupe on the event id: deliveries are retried.
 * @module
 */
import { WebhookSignatureError } from './errors.js';

/** Header of the signature of a delivery (lowercase, as Node.js exposes request headers). */
export const SIGNATURE_HEADER = 'x-sculdoc-signature';

/** Types of the events delivered by webhooks and job callbacks. */
export type WebhookEventType =
	| 'job.completed'
	| 'job.failed'
	| 'job.lost'
	| 'version.published'
	| 'version.deprecated'
	| 'import.completed'
	| 'import.failed'
	| 'library.version.published'
	| 'conformance.failed'
	// Sculdoc Sign
	| 'envelope.sent'
	| 'envelope.viewed'
	| 'recipient.signed'
	| 'recipient.declined'
	| 'envelope.completed'
	| 'envelope.expired'
	| 'envelope.canceled'
	// seal mandates
	| 'seal_mandate.activated'
	| 'seal_mandate.canceled'
	| 'seal_mandate.revoked'
	| 'seal_mandate.expired';

/**
 * Payload of the events of Sculdoc Sign (`envelope.*`, `recipient.*`): the envelope, and the recipient (`recipient.*`,
 * `envelope.viewed`), the reason (`recipient.declined`, `envelope.canceled`) or the digests (`envelope.completed`).
 */
// a type alias (not an interface): assignable to the default payload `Record<string, unknown>`
export type SignWebhookData = {
	envelopeId: string;
	title: string;
	/** State of the envelope after the event: `sent`, `completed`, `declined`, `expired`, `canceled`. */
	status: string;
	recipientId?: string;
	email?: string;
	reason?: string | null;
	/** SHA-256 of the final document (`envelope.completed`). */
	finalSha256?: string;
	/** SHA-256 of the evidence file (`envelope.completed`). */
	proofSha256?: string;
};

/** Whether an event is one of Sculdoc Sign, whose `data` is a {@link SignWebhookData}. */
export const isSignEvent = (event: WebhookEvent): event is WebhookEvent<SignWebhookData> =>
	event.type.startsWith('envelope.') || event.type.startsWith('recipient.');

/** Envelope of a delivered event. */
export interface WebhookEvent<T = Record<string, unknown>> {
	/** Id of the event: dedupe on it, a delivery may be retried. */
	id: string;
	/** Type of the event. */
	type: WebhookEventType;
	/** Time of the event (ISO 8601). */
	createdAt: string;
	/** Organization the event belongs to. */
	organizationId: string;
	/** Payload of the event, which depends on its type. */
	data: T;
}

/** Options of {@link verifyWebhook}. */
export interface VerifyOptions {
	/** Largest accepted gap between the signature timestamp and now, in seconds; 300 by default. */
	toleranceSeconds?: number;
	/** Current time in unix seconds (tests). */
	now?: number;
}

const hex = (bytes: ArrayBuffer): string =>
	[...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('');

function equal(a: string, b: string): boolean {
	if (a.length !== b.length) return false;
	let diff = 0;
	for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
	return diff === 0;
}

/**
 * Verifies a webhook delivery and returns its event.
 * @param secret The `whsec_…` secret of the subscription, or the callback secret of the organization for the
 * `callbackUrl` of a job.
 * @param signature Value of the `X-Sculdoc-Signature` header.
 * @param body Raw body of the request, before any JSON parsing.
 * @throws {WebhookSignatureError} when the header is malformed, the timestamp out of tolerance or the signature wrong.
 */
export async function verifyWebhook<T = Record<string, unknown>>(
	secret: string,
	signature: string | null | undefined,
	body: string | Uint8Array,
	o: VerifyOptions = {},
): Promise<WebhookEvent<T>> {
	const fields = new Map(
		(signature ?? '').split(',').map((part) => {
			const i = part.indexOf('=');
			return [part.slice(0, i).trim(), part.slice(i + 1).trim()] as const;
		}),
	);
	const t = Number(fields.get('t'));
	const v1 = fields.get('v1');
	if (!Number.isInteger(t) || !v1) throw new WebhookSignatureError('malformed signature header');
	const now = o.now ?? Math.floor(Date.now() / 1000);
	if (Math.abs(now - t) > (o.toleranceSeconds ?? 300)) throw new WebhookSignatureError('timestamp out of tolerance');
	const raw = typeof body === 'string' ? body : new TextDecoder().decode(body);
	const encoder = new TextEncoder();
	const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, [
		'sign',
	]);
	const expected = hex(await crypto.subtle.sign('HMAC', key, encoder.encode(`${t}.${raw}`)));
	if (!equal(expected, v1.toLowerCase())) throw new WebhookSignatureError('signature mismatch');
	// signed by the API with the shared secret: the envelope has the documented shape
	return JSON.parse(raw) as WebhookEvent<T>;
}
