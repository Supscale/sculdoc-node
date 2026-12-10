// The client against a fake API (fetch): authentication, streamed renders, warnings, jobs with backoff, typed errors,
// webhook signatures (vector shared with the Java, C# and Python clients).
import { describe, expect, it } from 'vitest';
import {
	type ApiWarning,
	GoneError,
	ImportFailedError,
	isSignEvent,
	JobFailedError,
	JobTimeoutError,
	NotFoundError,
	RateLimitError,
	SculdocClient,
	ValidationError,
	verifyWebhook,
	WebhookSignatureError,
} from '../src/index.js';

interface Seen {
	method: string;
	url: string;
	key: string | null;
	accept: string | null;
	idempotencyKey: string | null;
	body: unknown;
	form: FormData | undefined;
	contentType: string | null;
}

function fakeApi(answer: (seen: Seen, n: number) => Response) {
	const seen: Seen[] = [];
	const f: typeof fetch = async (input, init) => {
		const headers = new Headers(init?.headers);
		const s = {
			method: init?.method ?? 'GET',
			url: String(input),
			key: headers.get('x-api-key'),
			accept: headers.get('accept'),
			idempotencyKey: headers.get('idempotency-key'),
			contentType: headers.get('content-type'),
			body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined,
			form: init?.body instanceof FormData ? init.body : undefined,
		};
		seen.push(s);
		return answer(s, seen.length);
	};
	return { seen, fetch: f };
}

// The file part of a multipart body sent by the client.
function fileOf(part: FormDataEntryValue | null | undefined): File {
	if (!(part instanceof File)) throw new Error('no file part');
	return part;
}

const job = (status: string, extra: object = {}) => ({
	id: 'job_1',
	status,
	queue: 'light',
	error: null,
	...extra,
});
const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
	new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });

describe('renders', () => {
	it('authenticates, prefixes /v1 and streams the PDF with what the API reported', async () => {
		const api = fakeApi(
			() =>
				new Response(new Uint8Array([37, 80, 68, 70]), {
					headers: {
						'x-sculdoc-render-id': 'r_1',
						'x-sculdoc-version-resolved': '3',
						'x-sculdoc-pages': '2',
						'x-sculdoc-pdf-sha256': 'ab',
						'x-sculdoc-warning': 'version.latest',
					},
				}),
		);
		const warned: ApiWarning[] = [];
		const client = new SculdocClient({
			baseUrl: 'https://api.test/',
			apiKey: 'sk_1',
			fetch: api.fetch,
			onWarning: (w) => warned.push(w),
		});
		const pdf = await client.render(
			{ template: 'certificat', version: 'latest', data: { a: 1 } },
			{ idempotencyKey: 'k1' },
		);
		expect(api.seen[0]).toMatchObject({
			method: 'POST',
			url: 'https://api.test/v1/renders',
			key: 'sk_1',
			accept: 'application/pdf',
			idempotencyKey: 'k1',
			body: { template: 'certificat', version: 'latest', data: { a: 1 } },
		});
		expect(pdf).toMatchObject({ renderId: 'r_1', version: 3, pages: 2, sha256: 'ab' });
		expect(await pdf.bytes()).toEqual(new Uint8Array([37, 80, 68, 70]));
		expect(warned).toEqual([{ code: 'version.latest', message: expect.stringContaining('resolved to 3') }]);
		expect(api.seen[0]?.body).not.toHaveProperty('retention');
		expect(pdf.retention).toBeUndefined();
	});

	it('sends the retention asked and reads the retention applied (session 82)', async () => {
		const api = fakeApi((s) =>
			s.url.endsWith('/jobs')
				? json({ ...job('queued'), warnings: [] }, 202)
				: new Response(new Uint8Array([37, 80, 68, 70]), {
						headers: { 'x-sculdoc-render-id': 'r_2', 'x-sculdoc-retention': 'until_download' },
					}),
		);
		const client = new SculdocClient({ baseUrl: 'https://api.test', apiKey: 'sk_1', fetch: api.fetch });
		const pdf = await client.render({
			template: 'certificat',
			version: 1,
			data: {},
			retention: { mode: 'until_download' },
		});
		expect(api.seen[0]?.body).toMatchObject({ retention: { mode: 'until_download' } });
		expect(pdf.retention).toBe('until_download');
		await client.submitJob({ template: 'certificat', version: 1, data: {}, retention: { mode: 'days', days: 30 } });
		expect(api.seen[1]?.body).toMatchObject({ retention: { mode: 'days', days: 30 } });
	});
});

describe('jobs', () => {
	it('waits with backoff until the job succeeds', async () => {
		const api = fakeApi((_, n) =>
			n === 1 ? json({ ...job('queued'), warnings: [] }, 202) : json(job(n < 4 ? 'running' : 'succeeded')),
		);
		const client = new SculdocClient({ baseUrl: 'https://api.test', apiKey: 'sk_1', fetch: api.fetch });
		const done = await client.runJob({ template: 'certificat', version: 1, data: {} }, { initialDelayMs: 1 });
		expect(done.status).toBe('succeeded');
		expect(api.seen.map((s) => `${s.method} ${s.url}`)).toEqual([
			'POST https://api.test/v1/jobs',
			'GET https://api.test/v1/jobs/job_1',
			'GET https://api.test/v1/jobs/job_1',
			'GET https://api.test/v1/jobs/job_1',
		]);
	});

	it('reports a failed job and a wait that times out', async () => {
		const failed = fakeApi(() => json(job('failed', { error: { code: 'render.timeout', message: 'too long' } })));
		const client = new SculdocClient({ baseUrl: 'https://api.test', apiKey: 'sk_1', fetch: failed.fetch });
		await expect(client.waitForJob('job_1')).rejects.toThrow(JobFailedError);
		await expect(client.waitForJob('job_1')).rejects.toThrow('render.timeout');
		const stuck = fakeApi(() => json(job('running')));
		const slow = new SculdocClient({ baseUrl: 'https://api.test', apiKey: 'sk_1', fetch: stuck.fetch });
		await expect(slow.waitForJob('job_1', { timeoutMs: 20, initialDelayMs: 5 })).rejects.toThrow(JobTimeoutError);
	});
});

describe('imports', () => {
	const imp = (status: string, extra: object = {}) => ({
		id: 'imp_1',
		status,
		error: null,
		templateId: null,
		...extra,
	});

	it('uploads the PDF to the signed URL without the API key, creates the import, waits and reads the candidates', async () => {
		const upload = {
			uploadId: '01ABCDEFGHJKMNPQRSTVWXYZ00',
			url: 'https://storage.test/bucket/source.pdf?X-Goog-Signature=s',
			method: 'PUT',
			headers: { 'content-type': 'application/pdf', 'x-goog-content-length-range': '0,52428800' },
			maxBytes: 52428800,
			expiresAt: '2026-10-21T12:00:00Z',
		};
		const api = fakeApi((s, n) =>
			n === 1
				? json(upload, 201)
				: n === 2
					? new Response(null, { status: 200 })
					: n === 3
						? json(imp('queued'), 202)
						: s.url.endsWith('/candidates?status=safe')
							? json({
									importId: 'imp_1',
									templateId: 'tpl_1',
									total: 1,
									safe: 1,
									suspect: 0,
									candidates: [],
								})
							: json(imp(n < 5 ? 'running' : 'succeeded', { templateId: 'tpl_1' })),
		);
		const client = new SculdocClient({ baseUrl: 'https://api.test', apiKey: 'sk_1', fetch: api.fetch });
		const done = await client.imports.run(new Uint8Array([37, 80, 68, 70]), {
			fileName: 'facture.pdf',
			mode: 'background',
			folderId: 'fld_1',
			initialDelayMs: 1,
		});
		expect(done).toMatchObject({ status: 'succeeded', templateId: 'tpl_1' });
		const [ask, put, create] = api.seen;
		expect(`${ask?.method} ${ask?.url}`).toBe('POST https://api.test/v1/imports/uploads');
		expect(ask?.body).toEqual({ type: 'pdf' });
		expect(`${put?.method} ${put?.url}`).toBe(`PUT ${upload.url}`);
		expect(put?.key).toBeNull();
		expect(put?.contentType).toBe('application/pdf');
		expect(create?.body).toEqual({
			upload: upload.uploadId,
			fileName: 'facture.pdf',
			mode: 'background',
			folderId: 'fld_1',
		});
		expect((await client.imports.candidates('imp_1', { status: 'safe' })).safe).toBe(1);
	});

	it('announces a Word document by its signature (session 61)', async () => {
		const upload = { uploadId: 'up_1', type: 'docx', url: 'https://storage.test/up', method: 'PUT', headers: {} };
		const api = fakeApi((_s, n) =>
			n === 1 ? json(upload, 201) : n === 2 ? new Response(null, { status: 200 }) : json(imp('queued'), 202),
		);
		const client = new SculdocClient({ baseUrl: 'https://api.test', apiKey: 'sk_1', fetch: api.fetch });
		// a ZIP package (PK\x03\x04): a .docx
		await client.imports.create(new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0, 0]));
		const [ask, put, create] = api.seen;
		expect(ask?.body).toEqual({ type: 'docx' });
		expect(`${put?.method} ${put?.url}`).toBe('PUT https://storage.test/up');
		expect(create?.body).toEqual({ upload: 'up_1', fileName: 'document.docx' });
	});

	it('reports a failed import', async () => {
		const api = fakeApi(() => json(imp('failed', { error: { code: 'pdf.encrypted', message: 'password' } })));
		const client = new SculdocClient({ baseUrl: 'https://api.test', apiKey: 'sk_1', fetch: api.fetch });
		await expect(client.imports.wait('imp_1')).rejects.toThrow(ImportFailedError);
		await expect(client.imports.wait('imp_1')).rejects.toThrow('pdf.encrypted');
	});

	it('creates a new draft of a template in flow mode and lists the imports of the key', async () => {
		const api = fakeApi(() => json(imp('queued'), 202));
		const client = new SculdocClient({ baseUrl: 'https://api.test', apiKey: 'sk_1', fetch: api.fetch });
		await client.imports.fromAsset('a'.repeat(64), { mode: 'flow', templateId: 'tpl_1' });
		await client.imports.list({ mine: true, templateId: 'tpl_1' });
		const [create, list] = api.seen;
		expect(create?.body).toEqual({ asset: 'a'.repeat(64), mode: 'flow', templateId: 'tpl_1' });
		expect(`${list?.method} ${list?.url}`).toBe('GET https://api.test/v1/imports?mine=true&templateId=tpl_1');
	});
});

describe('errors', () => {
	const error = (status: number, code: string, extra: object = {}, headers: Record<string, string> = {}) =>
		fakeApi(() =>
			json({ error: { code, message: code, issues: [], ...extra }, requestId: 'req_1' }, status, headers),
		);

	it('types the errors by status, with the issues and the request id', async () => {
		const missing = new SculdocClient({ baseUrl: 'https://a', apiKey: 'k', fetch: error(404, 'not_found').fetch });
		await expect(missing.getJob('x')).rejects.toBeInstanceOf(NotFoundError);
		const issues = [{ path: '$.customer.name', message: 'required' }];
		const invalid = new SculdocClient({
			baseUrl: 'https://a',
			apiKey: 'k',
			fetch: error(422, 'validation', { issues }).fetch,
		});
		const e = await invalid.render({ template: 't', version: 1, data: {} }).catch((x: unknown) => x);
		expect(e).toBeInstanceOf(ValidationError);
		expect(e).toMatchObject({ status: 422, code: 'validation', issues, requestId: 'req_1' });
	});

	it('gives the delay of a rate limit, from the body or the Retry-After header', async () => {
		const body = new SculdocClient({
			baseUrl: 'https://a',
			apiKey: 'k',
			fetch: error(429, 'rate_limited', { retryAfter: 7 }).fetch,
		});
		await expect(body.getJob('x')).rejects.toMatchObject({ retryAfter: 7 });
		const header = new SculdocClient({
			baseUrl: 'https://a',
			apiKey: 'k',
			fetch: error(429, 'quota', {}, { 'retry-after': '30' }).fetch,
		});
		const e = await header.getJob('x').catch((x: unknown) => x);
		expect(e).toBeInstanceOf(RateLimitError);
		expect(e).toMatchObject({ retryAfter: 30 });
	});

	it('gives the render of a document not kept (session 82)', async () => {
		const render = { id: 'r_1', status: 'succeeded', pdfSha256: 'ab', manifest: { engine: 'typst' } };
		const gone = new SculdocClient({
			baseUrl: 'https://a',
			apiKey: 'k',
			fetch: fakeApi(() =>
				json(
					{
						error: { code: 'document.not_retained', message: 'not kept', issues: [] },
						requestId: 'r',
						render,
					},
					410,
				),
			).fetch,
		});
		const e = await gone.getDocument('r_1').catch((x: unknown) => x);
		expect(e).toBeInstanceOf(GoneError);
		expect(e).toMatchObject({ code: 'document.not_retained', render });
		const archived = new SculdocClient({
			baseUrl: 'https://a',
			apiKey: 'k',
			fetch: error(410, 'version.archived').fetch,
		});
		await expect(archived.version('t', 1)).rejects.toMatchObject({ code: 'version.archived', render: undefined });
	});
});

describe('webhooks', () => {
	const secret = 'whsec_test';
	const body =
		'{"id":"evt_01","type":"job.completed","createdAt":"2026-10-04T12:00:00.000Z","organizationId":"org_01","data":{"jobId":"job_01","status":"succeeded"}}';
	const header = 't=1791115200,v1=7821363be60f94fbf29213bc52d0edcf9bd23b9b45f7f0a2b50d2200afc0b8de';

	it('accepts a signed delivery and returns its event', async () => {
		const event = await verifyWebhook(secret, header, body, { now: 1791115200 + 60 });
		expect(event).toMatchObject({ id: 'evt_01', type: 'job.completed', data: { jobId: 'job_01' } });
	});

	it('refuses a tampered body, another secret and an old timestamp', async () => {
		const now = 1791115200;
		await expect(verifyWebhook(secret, header, body.replace('job_01', 'job_02'), { now })).rejects.toThrow(
			WebhookSignatureError,
		);
		await expect(verifyWebhook('whsec_other', header, body, { now })).rejects.toThrow(WebhookSignatureError);
		await expect(verifyWebhook(secret, header, body, { now: now + 301 })).rejects.toThrow('tolerance');
		await expect(verifyWebhook(secret, undefined, body, { now })).rejects.toThrow('malformed');
	});
});

describe('Sculdoc Sign', () => {
	it('unblocks a recipient of the Advanced level (session 67)', async () => {
		const api = fakeApi(() => Response.json({ id: 'env_1', status: 'sent' }));
		const client = new SculdocClient({ baseUrl: 'https://api.test', apiKey: 'sk_sign', fetch: api.fetch });
		await client.sign.unblockOtp('env_1', 'rcp_1');
		expect(api.seen[0]).toMatchObject({
			method: 'POST',
			url: 'https://api.test/v1/sign/envelopes/env_1/recipients/rcp_1/otp/unblock',
		});
	});

	it('changes a draft before it is sent (session 92)', async () => {
		const api = fakeApi(() => Response.json({ id: 'env_1', status: 'draft' }));
		const client = new SculdocClient({ baseUrl: 'https://api.test', apiKey: 'sk_sign', fetch: api.fetch });
		await client.sign.update('env_1', {
			title: 'Devis v2',
			recipients: [{ id: 'rcp_1', name: 'Ada', email: 'ada@example.com' }],
		});
		expect(api.seen[0]).toMatchObject({
			method: 'PATCH',
			url: 'https://api.test/v1/sign/envelopes/env_1',
			body: { title: 'Devis v2', recipients: [{ id: 'rcp_1', name: 'Ada', email: 'ada@example.com' }] },
		});
	});

	it('creates an envelope from a PDF uploaded as multipart or from a render, and reads its documents', async () => {
		const api = fakeApi((s) =>
			s.url.endsWith('/document?version=final')
				? new Response(new Uint8Array([37, 80, 68, 70]), { headers: { 'content-type': 'application/pdf' } })
				: Response.json(
						{ id: 'env_1', status: s.body && (s.body as { send?: boolean }).send ? 'sent' : 'draft' },
						{ status: s.method === 'POST' ? 201 : 200 },
					),
		);
		const client = new SculdocClient({ baseUrl: 'https://api.test', apiKey: 'sk_sign', fetch: api.fetch });
		const recipients = [{ name: 'Ada', email: 'ada@example.com' }];
		const env = await client.sign.create(new Uint8Array([1, 2, 3]), 'contrat.pdf', {
			title: 'Contrat',
			recipients,
			keepDocuments: false,
		});
		expect(env.status).toBe('draft');
		expect(api.seen[0]).toMatchObject({
			method: 'POST',
			url: 'https://api.test/v1/sign/envelopes',
			key: 'sk_sign',
			contentType: null,
		});
		const form = api.seen[0]?.form;
		expect(JSON.parse(String(form?.get('envelope')))).toEqual({
			title: 'Contrat',
			recipients,
			keepDocuments: false,
		});
		const part = fileOf(form?.get('document'));
		expect(part.name).toBe('contrat.pdf');
		expect(part.type).toBe('application/pdf');
		expect([...new Uint8Array(await part.arrayBuffer())]).toEqual([1, 2, 3]);
		await client.sign.fromRender('rnd_1', { title: 'Contrat', recipients });
		expect(api.seen[1]?.body).toMatchObject({ renderId: 'rnd_1' });
		const pdf = await client.sign.document('env_1');
		expect(new TextDecoder().decode(pdf)).toBe('%PDF');
		expect(api.seen[2]).toMatchObject({ method: 'GET', accept: 'application/pdf' });
		await client.sign.cancel('env_1', 'Erreur');
		expect(api.seen[3]).toMatchObject({
			url: 'https://api.test/v1/sign/envelopes/env_1/cancel',
			body: { reason: 'Erreur' },
		});
		// session 66: reminder of some recipients, correction of an address, duplication, filters
		await client.sign.remind('env_1', ['rcp_1']);
		expect(api.seen[4]).toMatchObject({ method: 'POST', body: { recipientIds: ['rcp_1'] } });
		await client.sign.reassign('env_1', 'rcp_1', { email: 'ada@example.org' });
		expect(api.seen[5]).toMatchObject({
			url: 'https://api.test/v1/sign/envelopes/env_1/recipients/rcp_1/reassign',
			body: { email: 'ada@example.org' },
		});
		await client.sign.duplicate('env_1');
		expect(api.seen[6]?.url).toBe('https://api.test/v1/sign/envelopes/env_1/duplicate');
		await client.sign.list({ q: 'ada', from: '2026-11-01' });
		expect(api.seen[7]?.url).toBe('https://api.test/v1/sign/envelopes?q=ada&from=2026-11-01');
		// the type of document of the guide, with the confirmation of a level under its minimum (session 69)
		await client.sign.fromRender('rnd_2', {
			title: 'Bail',
			recipients,
			documentType: 'residential-lease',
			levelAcknowledged: true,
		});
		expect(api.seen[8]?.body).toMatchObject({ documentType: 'residential-lease', levelAcknowledged: true });
		await client.sign.guide();
		expect(api.seen[9]).toMatchObject({ method: 'GET', url: 'https://api.test/v1/sign/guide' });
	});

	it('verifies a signed PDF (multipart) or a digest recorded by an envelope', async () => {
		const api = fakeApi(() => json({ verdict: 'unsigned', signatures: [], record: null }));
		const client = new SculdocClient({ baseUrl: 'https://api.test', apiKey: 'sk_sign', fetch: api.fetch });
		const v = await client.sign.verify(new Uint8Array([37, 80, 68, 70]), 'final.pdf');
		expect(v.verdict).toBe('unsigned');
		expect(api.seen[0]).toMatchObject({ method: 'POST', url: 'https://api.test/v1/sign/public/verify' });
		expect(fileOf(api.seen[0]?.form?.get('document')).name).toBe('final.pdf');
		await client.sign.verifyDigest('env_1', 'a'.repeat(64));
		expect(api.seen[1]).toMatchObject({
			contentType: 'application/json',
			body: { envelopeId: 'env_1', sha256: 'a'.repeat(64) },
		});
	});

	it('recognizes the webhook events of Sign', async () => {
		const secret = 'whsec_test';
		const now = 1_764_000_000;
		const body = JSON.stringify({
			id: 'evt_1',
			type: 'envelope.completed',
			createdAt: '2026-11-28T10:00:00.000Z',
			organizationId: 'org_1',
			data: { envelopeId: 'env_1', title: 'Contract', status: 'completed', finalSha256: 'f', proofSha256: 'p' },
		});
		const key = await crypto.subtle.importKey(
			'raw',
			new TextEncoder().encode(secret),
			{ name: 'HMAC', hash: 'SHA-256' },
			false,
			['sign'],
		);
		const mac = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${now}.${body}`));
		const v1 = [...new Uint8Array(mac)].map((b) => b.toString(16).padStart(2, '0')).join('');
		const event = await verifyWebhook(secret, `t=${now},v1=${v1}`, body, { now });
		expect(isSignEvent(event)).toBe(true);
		if (isSignEvent(event)) expect(event.data.finalSha256).toBe('f');
	});
});
