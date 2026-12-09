<picture>
	<source media="(prefers-color-scheme: light)" srcset="https://raw.githubusercontent.com/Supscale/sculdoc-node/main/.github/assets/banner-light.png">
	<img alt="Sculdoc TypeScript SDK: PDF documents, exact at every render" src="https://raw.githubusercontent.com/Supscale/sculdoc-node/main/.github/assets/banner-dark.png">
</picture>

# Sculdoc TypeScript SDK

[![npm](https://img.shields.io/npm/v/@supscale/sculdoc-client)](https://www.npmjs.com/package/@supscale/sculdoc-client)
[![Node.js](https://img.shields.io/node/v/@supscale/sculdoc-client)](https://nodejs.org)
[![Types](https://img.shields.io/npm/types/@supscale/sculdoc-client)](https://www.npmjs.com/package/@supscale/sculdoc-client)
[![License: Apache-2.0](https://img.shields.io/badge/license-Apache--2.0-blue)](https://github.com/Supscale/sculdoc-node/blob/main/LICENSE)
[![Docs](https://img.shields.io/badge/docs-sculdoc.com-7c3aed)](https://sculdoc.com/en/docs/integration)

The official TypeScript client of the [Sculdoc](https://sculdoc.com) API: generate PDF documents from versioned
templates, one at a time or in batches, check data against the contract of a template version, send any PDF for
signature with Sculdoc Sign, and verify webhooks.

- **Streamed synchronous renders** and **asynchronous jobs** (batches as a ZIP archive or a merged PDF), polled with
  exponential backoff.
- **Typed errors**, one class per HTTP status, each carrying the stable machine `code` of the API.
- **Data contracts**: validate data against a pinned template version, read its JSON Schema.
- **Webhook verification**: HMAC-SHA256, constant-time comparison, replay window.
- **PDF imports**: turn an existing PDF into a template draft.
- **Sculdoc Sign**: send a render or any PDF for signature (anchors, verifications, presets), follow, remind, cancel,
  download the signed document and its evidence file, verify a signed PDF.
- Types generated from the OpenAPI document of the API. No runtime dependency: runs wherever `fetch` and Web Crypto
  are available (Node.js 20+, Deno, Bun, edge runtimes).

## Why Sculdoc

- **Exact at every render.** The same template version and the same data give the same PDF, today and in ten years:
  the layout engine, the fonts and the assets are frozen with each version.
- **Versioned templates.** Every publication is an immutable version with its changelog. Your code pins the version it
  was tested with, and the data it sends is checked against the contract of that version (a JSON Schema).
- **Compliant documents.** PDF/A-2b for archiving, PDF/UA-1 for accessibility, Factur-X invoices, and an advanced
  electronic seal with a time stamp.
- **Sculdoc Sign.** Send any PDF for electronic signature, choose how each signer is verified, and keep the signed
  document with its evidence file.

Templates are designed in the Sculdoc editor (or written as code with the
[CLI](https://github.com/Supscale/sculdoc-cli)); this client renders them from your application.

## Contents

- [Why Sculdoc](#why-sculdoc)
- [Installation](#installation)
- [Quick start](#quick-start)
- [Authentication](#authentication)
- [Synchronous renders](#synchronous-renders)
- [Jobs and batches](#jobs-and-batches)
- [Retention](#retention)
- [Data contracts](#data-contracts)
- [Errors](#errors)
- [Retries and idempotency](#retries-and-idempotency)
- [Pagination](#pagination)
- [Webhooks](#webhooks)
- [PDF imports](#pdf-imports)
- [Sculdoc Sign](#sculdoc-sign)
- [Reference](#reference)
- [Example](#example)
- [Versioning](#versioning)
- [Support](#support)
- [Security](#security)
- [License](#license)

## Installation

```bash
npm install @supscale/sculdoc-client
# or: pnpm add @supscale/sculdoc-client · yarn add @supscale/sculdoc-client · bun add @supscale/sculdoc-client
```

It runs on Node.js 20 or later, and on any runtime with `fetch` and Web Crypto (Deno, Bun, edge runtimes). It has no
runtime dependency.

## Quick start

```ts
import { writeFile } from 'node:fs/promises';
import { SculdocClient } from '@supscale/sculdoc-client';

const sculdoc = new SculdocClient({ baseUrl: 'https://sculdoc.com', apiKey: process.env.SCULDOC_API_KEY ?? '' });

const pdf = await sculdoc.render({ template: 'invoice', version: 3, data: { number: 'INV-0042' } });
await writeFile('invoice.pdf', await pdf.bytes());
console.log(`render ${pdf.renderId}: ${pdf.pages} page(s), sha256 ${pdf.sha256}`);
```

## Authentication

Every call is authenticated with an **API key of your organization**, sent in the `x-api-key` header. Create keys in
the Sculdoc dashboard (Settings → API keys) and keep them out of your source code.

| Access | Allows |
|---|---|
| `render` | Read published templates and their contracts, render documents, run jobs, download documents |
| `publish` | Everything `render` allows, plus creating templates, saving drafts, uploading assets and fonts, publishing versions and importing PDFs |

A key can also be limited to a folder of templates and to a list of IP ranges. `baseUrl` is the origin of the API,
without the `/v1` prefix (the client adds it).

```ts
const sculdoc = new SculdocClient({
	baseUrl: 'https://sculdoc.com',
	apiKey: process.env.SCULDOC_API_KEY ?? '',
	onWarning: (w) => logger.warn({ code: w.code }, w.message), // console.warn by default
	fetch: instrumentedFetch, // optional: proxy, tracing, tests
});
```

## Synchronous renders

`render` returns the PDF as a stream, with what the API reported about it. Read the body once, with `bytes()` or by
consuming `body` (a `ReadableStream`).

```ts
import { createWriteStream } from 'node:fs';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

const pdf = await sculdoc.render(
	{ template: 'certificate', version: 1, data, profile: 'archive', locale: 'en' },
	{ idempotencyKey: `certificate-${data.number}` },
);
await pipeline(Readable.fromWeb(pdf.body), createWriteStream('certificate.pdf'));
```

| Field | Description |
|---|---|
| `renderId` | Id of the render and of the stored document: `getDocument(renderId)` returns a signed URL later |
| `retention` | Retention applied to the document: `organization`, `legal`, `days`, `until_download` or `none` |
| `version` | Version that was rendered |
| `pages`, `sha256` | Page count and SHA-256 digest of the PDF |
| `warnings` | Warnings of the API (also passed to `onWarning`) |

**Pin the version in production.** A template version is immutable: a pinned caller always gets the same layout and
the same data contract. `version: 'latest'` is accepted with the warning `version.latest`, and refused with
`422 version.unpinned` when your organization requires pinned versions.

Output profiles: `standard` (default), `archive` (PDF/A) and `accessible` (PDF/UA). `seal: { level: 'b-t' }` applies
the advanced electronic seal of the organization (PAdES) when its plan includes it.

## Jobs and batches

Large documents and batches go through asynchronous jobs. `runJob` submits a job and waits for it to end; the output
of a batch is a ZIP archive (`output: 'zip'`, the default), one merged PDF (`'merged'`) or separate documents only
(`'separate'`).

```ts
const job = await sculdoc.runJob(
	{
		template: 'certificate',
		version: 1,
		items: [
			{ data: first, filename: 'CE-0042.pdf' },
			{ data: second, filename: 'CE-0043.pdf' },
		],
		output: 'zip',
	},
	{ idempotencyKey: 'certificates-2026-11-18', timeoutMs: 300_000 },
);
const archive = await sculdoc.jobOutput(job.id); // { url, expiresAt, contentType, sha256, size, pages }
```

- `submitJob(request)` returns at once; `waitForJob(id, options)` polls with exponential backoff (500 ms, doubled up
  to 15 s, for 10 minutes at most by default) and returns the succeeded job, or throws `JobFailedError` (`job.error`
  tells why) or `JobTimeoutError` (the job goes on).
- Rather than polling, pass a `callbackUrl` in the request, or subscribe to the `job.completed` webhook.
- `jobItems(id, { status, limit, cursor })` lists the documents of a batch, page by page.

## Retention

By default, a document is kept as long as the setting of your organization says. `retention` chooses otherwise for
one render or one job:

| `retention` | The PDF |
|---|---|
| `{ mode: 'days', days: 30 }` | Kept that many days, at most what your plan keeps (`422 retention.exceeds_plan`) |
| `{ mode: 'until_download' }` | Deleted after its first download, 24 hours at the latest; a synchronous PDF response is that download |
| `{ mode: 'none' }` | Handed back in the response, never stored: synchronous renders only (`422 retention.async_none` for jobs) |

```ts
const pdf = await sculdoc.render({ template: 'payslip', version: 2, data, retention: { mode: 'none' } });
console.log(pdf.retention); // 'none': save the PDF now, Sculdoc does not keep it
```

A document not kept answers `410 document.not_retained` (`GoneError`, its `render` beside the error): on
`getDocument`, on the replay of the idempotency key of a render `none`, and after the single download of an
`until_download` document. Sculdoc always keeps the journal of the render, its manifest and the SHA-256 of the PDF. A
template under legal hold refuses any `retention` (`422 retention.legal_hold`), and an organization may disallow a
mode (`422 retention.mode_not_allowed`).

## Data contracts

Every published version has a data contract: a JSON Schema 2020-12 derived from the template. Data is validated
against it on every render; `validate` runs the same check without rendering.

```ts
const report = await sculdoc.validate({ template: 'certificate', version: 1, data });
if (!report.valid) for (const issue of report.issues) console.error(`${issue.path}: ${issue.message}`);

const schema = await sculdoc.schema('certificate', 1); // JSON Schema of the data
```

For typed data and functions pinned to a version, generate an SDK with the Sculdoc CLI:
`sculdoc sdk generate --template certificate@1 --lang ts --out sdk/`.

## Errors

Every non-2xx answer throws a subclass of `SculdocApiError`. It carries the HTTP `status`, the stable machine `code`
(for example `data.invalid` or `quota.key_renders_per_minute`), an English `message` meant for logs, the validation
`issues` (each with a JSON `path`) and the `requestId` to quote to support.

| Class | Status | Typical codes |
|---|---|---|
| `BadRequestError` | 400 | `bad_request` (malformed body or parameters) |
| `AuthenticationError` | 401 | `unauthorized` (missing or revoked key) |
| `PermissionDeniedError` | 403 | `forbidden` (key access or folder scope), `api_key.ip_not_allowed`, `plan.feature_required` |
| `NotFoundError` | 404 | `not_found` (template, version, render or job unknown in the organization) |
| `ConflictError` | 409 | `idempotency.mismatch` (key reused with another request) |
| `GoneError` | 410 | `version.archived`, `document.expired` (deleted by the retention policy), `document.not_retained` (`render` gives the render and its manifest) |
| `ValidationError` | 422 | `data.invalid` (data refused by the contract), `version.unpinned`, `render.limits` |
| `RateLimitError` | 429 | `quota.*`; `retryAfter` gives the seconds to wait |
| `SculdocApiError` | other | `unavailable` (503: retry later) |

```ts
import { RateLimitError, SculdocApiError, ValidationError } from '@supscale/sculdoc-client';

try {
	await sculdoc.render({ template: 'certificate', version: 1, data });
} catch (e) {
	if (e instanceof ValidationError) for (const i of e.issues) console.error(`${i.path}: ${i.message}`);
	else if (e instanceof RateLimitError) console.error(`rate limited: retry in ${e.retryAfter ?? 60} s`);
	else if (e instanceof SculdocApiError) console.error(`${e.status} ${e.code} (request ${e.requestId})`);
	else throw e;
}
```

`JobFailedError`, `JobTimeoutError`, `ImportFailedError`, `ImportTimeoutError` and `WebhookSignatureError` derive
from `SculdocError`, the base class of every error thrown by the client. The complete catalogue of codes is in the
[API reference](https://sculdoc.com/en/docs/api).

## Retries and idempotency

The client never retries on its own. Retry on `RateLimitError` (after `retryAfter` seconds) and on `503
unavailable`; do not retry other 4xx errors. Send an `idempotencyKey` with renders and jobs: a replay within 24 hours
returns the first result instead of rendering again, and the same key with a different request is a `ConflictError`.

```ts
async function withRetry<T>(call: () => Promise<T>, attempts = 3): Promise<T> {
	for (let n = 1; ; n++) {
		try {
			return await call();
		} catch (e) {
			const retryable = e instanceof RateLimitError || (e instanceof SculdocApiError && e.status === 503);
			if (!retryable || n === attempts) throw e;
			const seconds = e instanceof RateLimitError && e.retryAfter ? e.retryAfter : 2 ** n;
			await new Promise((resolve) => setTimeout(resolve, seconds * 1000));
		}
	}
}

const pdf = await withRetry(() => sculdoc.render(request, { idempotencyKey: 'INV-0042' }));
```

## Pagination

Lists that can grow return one page and a `nextCursor`, `null` on the last page:

```ts
let cursor: string | undefined;
do {
	const page = await sculdoc.jobItems(job.id, { status: 'failed', limit: 100, ...(cursor ? { cursor } : {}) });
	for (const item of page.items) console.log(item.index, item.error);
	cursor = page.nextCursor ?? undefined;
} while (cursor);
```

## Webhooks

Webhook deliveries and job callbacks are signed with HMAC-SHA256 over `<timestamp>.<raw body>`, in the
`X-Sculdoc-Signature` header (`t=<unix seconds>,v1=<hex>`). Verify the **raw** body, before parsing it:

```ts
import express from 'express';
import { SIGNATURE_HEADER, verifyWebhook, WebhookSignatureError } from '@supscale/sculdoc-client';

app.post('/webhooks/sculdoc', express.raw({ type: 'application/json' }), async (req, res) => {
	let event;
	try {
		event = await verifyWebhook(process.env.SCULDOC_WEBHOOK_SECRET ?? '', req.get(SIGNATURE_HEADER), req.body);
	} catch (e) {
		if (e instanceof WebhookSignatureError) return res.sendStatus(400);
		throw e;
	}
	if (!(await alreadyProcessed(event.id))) await handle(event); // deliveries may be retried: dedupe on the id
	res.sendStatus(200);
});
```

The secret is the `whsec_…` secret of the subscription, or the callback secret of the organization for the
`callbackUrl` of a job. Timestamps more than 5 minutes away are refused (`toleranceSeconds`). Event types:
`job.completed`, `job.failed`, `job.lost`, `version.published`, `version.deprecated`, `import.completed`,
`import.failed`, `library.version.published`, `conformance.failed`; Sculdoc Sign: `envelope.sent`, `envelope.viewed`,
`recipient.signed`, `recipient.declined`, `envelope.completed`, `envelope.expired`, `envelope.canceled` (`isSignEvent`
narrows `data` to `SignWebhookData`: `envelopeId`, `title`, `status`, and the recipient, the reason or the digests);
seal mandates: `seal_mandate.activated`, `seal_mandate.canceled`, `seal_mandate.revoked`, `seal_mandate.expired`.

## PDF imports

An import turns an existing PDF into a new template whose draft reproduces the document, with the variable
candidates to review in the editor (API key with `publish` access).

```ts
import { readFile } from 'node:fs/promises';

const imp = await sculdoc.imports.run(await readFile('invoice.pdf'), { fileName: 'invoice.pdf', folderId });
const { candidates } = await sculdoc.imports.candidates(imp.id, { status: 'suspect' });
```

The PDF (50 MB at most) is uploaded straight to the storage through a signed URL, never with the API key. Options:
`mode` (`flow` by default, `zones` or `background`), `profile`, `templateName`, `folderId`, `templateId` (a new
draft of an existing template), `ocr`, `llm`, and `clusters` for batches of 2 to 50 exemplars of one model
(`imports.createBatch`, `imports.runBatch`). `imports.wait` throws `ImportFailedError` or `ImportTimeoutError`.

## Sculdoc Sign

Sculdoc Sign sends a PDF to recipients who sign it through the link e-mailed to them; the last signature seals the
final document with its evidence file. The calls need an API key with `sign` access (it sees the envelopes only):
render with a `render` key, then send with a `sign` key.

```ts
const signer = new SculdocClient({ baseUrl: 'https://sculdoc.com', apiKey: process.env.SCULDOC_SIGN_KEY ?? '' });

// generate, then have it signed: the stored PDF of a render, sent as it is
const envelope = await signer.sign.fromRender(pdf.renderId, {
	title: 'Contract INV-0042',
	documentType: 'service-agreement',
	recipients: [{ key: 'client', name: 'Ada Lovelace', email: 'ada@example.com', preset: 'reinforced', phone: '+33612345678' }],
	send: true,
});

// any PDF, uploaded as multipart: the anchors {{sign:client}} of its text place the fields of the recipient `client`
const draft = await signer.sign.create(await readFile('agreement.pdf'), 'agreement.pdf', {
	title: 'Service agreement',
	recipients: [{ key: 'client', name: 'Ada Lovelace', email: 'ada@example.com', verifications: ['email_link', 'email_code'] }],
	keepDocuments: false, // keep the evidence only, once the envelope is closed
});
await signer.sign.send(draft.id);
```

- **Recipients**: `name`, `email`, `role` (`signer`, `approver`, `cc`), `routingOrder` (with `signingOrder:
  'sequential'`), and what Sculdoc checks before their signature: `verifications` (`email_link`, `email_code`,
  `sms_code`) or a `preset` (`simple`, `reinforced`: link and code by SMS to `phone`). The level is deduced from them;
  `sign.guide()` gives the recommended and minimum level of each `documentType` (an envelope under the minimum is
  refused unless `levelAcknowledged: true`).
- **Fields**: anchors in the text of the PDF (`{{sign:<key>}}`, `{{sign:<key>:initials}}`, `:date`, `:name`, with an
  optional size `:60x20` in mm), signature fields already in the PDF or coordinates (`fields`), or `sign.setFields` on
  a draft; a page of signatures is added for the signers no field places (`signaturePage`).
- **Follow-up**: `sign.get` (journal and check of its chain), `sign.list`, `sign.overview`, `sign.remind`,
  `sign.reassign` (correct an address), `sign.unblockOtp`, `sign.signingUrl` (a one-hour link for a recipient your
  application identified), `sign.cancel`, `sign.duplicate`, `sign.delete` (a draft).
- **Documents**: `sign.document(id, 'final' | 'prepared' | 'original')`, `sign.proof(id)` (the evidence file),
  `sign.page(id, page)` (PNG of a page), `sign.appearance(id, recipientId)`.
- **Verification**: `sign.verify(pdf)` checks every signature of a PDF and finds its envelope; `sign.verifyDigest`
  asks whether an envelope recorded a document of this SHA-256. Public: any key, or none, may call it.

Errors of Sign are the typed errors above with a `sign.*` code, e.g. `ConflictError` `sign.not_draft` when sending an
envelope already sent, `ValidationError` `sign.level_below_minimum`.

## Reference

| Method | Description |
|---|---|
| `render(request, options?)` | Synchronous render, PDF streamed (`RenderedPdf`) |
| `getRender(id)` | Details of a render |
| `getDocument(id)` | Signed URL of a stored PDF (a render, or an item of a batch) |
| `submitJob(request, options?)` | Submit an asynchronous job (one document or a batch) |
| `getJob(id)` | Status of a job |
| `waitForJob(id, options?)` | Poll until the job ends |
| `runJob(request, options?)` | `submitJob`, then `waitForJob` |
| `jobItems(id, query?)` | Documents of a batch, paginated |
| `jobOutput(id)` | Signed URL of the ZIP archive or merged PDF of a batch |
| `validate(request)` | Check data against the contract of a version, without rendering |
| `templates({ folderId? })` | Templates of the organization, or of one folder |
| `versions(template)` | Versions of a template |
| `version(template, version)` | One version (a number or `'latest'`) |
| `schema(template, version)` | JSON Schema of the data of a version |
| `imports.create`, `createBatch`, `fromAsset`, `get`, `list`, `candidates`, `wait`, `run`, `runBatch` | PDF imports |
| `sign.create`, `fromRender`, `get`, `list`, `send`, `setFields`, `page`, `remind`, `reassign`, `unblockOtp`, `duplicate`, `overview`, `signingUrl`, `cancel`, `delete`, `document`, `proof`, `appearance`, `guide`, `verify`, `verifyDigest` | Sculdoc Sign |
| `call(method, path, options?)` | Any other operation of the API, with typed errors |
| `verifyWebhook(secret, signature, body, options?)` | Verify a webhook delivery and return its event |

Request and response types (`RenderRequest`, `JobRequest`, `Job`, `Validation`…) are exported, as are the OpenAPI
`components` and `paths` types for any other operation.

## Example

`examples/render-certificate.ts`, shipped in this package, validates data, renders a pinned version, runs a batch
and handles a typed error. `examples/send-for-signature.ts` sends a render for signature by its id, uploads a PDF
whose anchors place the fields, sends it, hands a signing URL to a recipient, verifies a PDF and cancels. They run
against any Sculdoc API:

```bash
SCULDOC_API_KEY=sk_… SCULDOC_TEMPLATE=certificate SCULDOC_VERSION=1 SCULDOC_DATA=data.json \
	node node_modules/@supscale/sculdoc-client/examples/render-certificate.ts
SCULDOC_API_KEY=sk_… SCULDOC_SIGN_KEY=sk_… SCULDOC_TEMPLATE=certificate SCULDOC_VERSION=1 SCULDOC_DATA=data.json \
	SCULDOC_SIGN_PDF=agreement.pdf node node_modules/@supscale/sculdoc-client/examples/send-for-signature.ts
```

## Versioning

The official clients (TypeScript, Python, Java, .NET, PHP and Go) share one version number and are released together,
following [Semantic Versioning](https://semver.org): a minor version adds operations of the API, and only a major
version removes or changes one. They call version 1 of the API (`/v1`), whose changes are only additions: a client
keeps working when the API evolves. Each release is described in
[CHANGELOG.md](https://github.com/Supscale/sculdoc-node/blob/main/CHANGELOG.md).

## Support

- [Integration guide](https://sculdoc.com/en/docs/integration) · [Webhooks](https://sculdoc.com/en/docs/webhooks)
- [Sculdoc Sign](https://sculdoc.com/en/docs/sign) · [Levels of signature](https://sculdoc.com/en/docs/sign-levels)
- [API reference](https://sculdoc.com/en/docs/api)
- Questions and bug reports: [issues of this repository](https://github.com/Supscale/sculdoc-node/issues), or
  [contact@supscale.com](mailto:contact@supscale.com).

## Security

Please do not report a vulnerability in a public issue: follow
[SECURITY.md](https://github.com/Supscale/sculdoc-node/blob/main/SECURITY.md).

## License

[Apache-2.0](https://github.com/Supscale/sculdoc-node/blob/main/LICENSE). Copyright 2026 Supscale.
