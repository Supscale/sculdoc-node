/**
 * Sculdoc API client: a thin `fetch` layer over the types generated from the OpenAPI document (generated/api.ts).
 * API key authentication, synchronous renders streamed as PDF, jobs with exponential backoff, contracts of template
 * versions, typed errors, and the warnings of the API (`version.latest`: pin a version in production).
 * @module
 */
import { errorFromResponse, ImportFailedError, ImportTimeoutError, JobFailedError, JobTimeoutError } from './errors.js';
import type { components, paths } from './generated/api.js';

type Schemas = components['schemas'];
/** Body of a synchronous render: template, version, data (or a sample), profile, locale, seal, retention. */
export type RenderRequest = Schemas['RenderRequest'];
/** Body of an asynchronous job: one document, or a batch (`items`) with its `output`. */
export type JobRequest = Schemas['JobRequest'];
/**
 * Retention asked for a document: `{ mode: 'days', days }` (bounded by the plan), `{ mode: 'until_download' }` (deleted
 * after its first download, 24 hours at the latest) or `{ mode: 'none' }` (never stored: synchronous renders only).
 * Without it, the setting of the organization applies.
 */
export type RetentionRequest = Schemas['RetentionRequest'];
/** The retention that applies to a document: its mode, days, term and first download. */
export type AppliedRetention = Schemas['AppliedRetention'];
/** Mode of an applied retention: `organization`, `legal` (legal hold of the template), `days`, `until_download`, `none`. */
export type RetentionMode = AppliedRetention['mode'];
/** One document of a batch: its data (or a sample), file name and metadata. */
export type BatchItem = Schemas['BatchItem'];
/** A render: status, template and version, profile, pages, digests, manifest, error. */
export type Render = Schemas['Render'];
/** A render with its download link, post-processing and seal details. */
export type RenderDetail = Schemas['RenderDetail'];
/** A stored PDF: time-limited signed URL, digest, size and page count. */
export type Document = Schemas['Document'];
/** An asynchronous job: status, progress, error, output. */
export type Job = Schemas['Job'];
/** A submitted job, with the warnings of the API. */
export type JobAccepted = Schemas['JobAccepted'];
/** One document of a batch: status, render id, pages, error. */
export type JobItem = Schemas['JobItem'];
/** Signed URL of the output of a batch (ZIP archive or merged PDF). */
export type JobOutput = Schemas['JobOutput'];
/** Result of a dry run: `valid`, the issues with their JSON paths, the warnings. */
export type Validation = Schemas['Validation'];
/** A template of the organization. */
export type Template = Schemas['Template'];
/** A published version of a template, as listed. */
export type VersionSummary = Schemas['VersionSummary'];
/** A published version of a template: document, data schema, samples, fingerprints, engine. */
export type Version = Schemas['Version'];
/** A warning of the API (stable `code`, English `message`), e.g. `version.latest`. */
export type ApiWarning = Schemas['Warning'];
/** A PDF or Word import: status, options, created template, report. */
export type Import = Schemas['Import'];
/** A variable candidate found by an import, to confirm in the editor. */
export type ImportCandidate = Schemas['ImportCandidate'];
/** The variable candidates of an import. */
export type ImportCandidates = Schemas['ImportCandidates'];
/** One page of imports and the cursor of the next page. */
export type ImportList = Schemas['ImportList'];
/** An envelope of Sculdoc Sign: a PDF sent for signature, its recipients and its state (keys of access `sign`). */
export type SignEnvelope = Schemas['SignEnvelope'];
/** An envelope with its chained journal and the check of its chain. */
export type SignEnvelopeDetail = Schemas['SignEnvelopeDetail'];
/** Body of the creation of an envelope. */
export type SignEnvelopeCreate = Schemas['SignEnvelopeCreate'];
/** An envelope with its fields and what was read of its document (page sizes, fields of the PDF, anchors, warnings). */
export type SignEnvelopePlaced = Schemas['SignEnvelopePlaced'];
export type SignEnvelopeUpdate = Schemas['SignEnvelopeUpdate'];
/**
 * A field given at the creation: a signature field of the PDF by its `name`, or coordinates (`page` from 0, `x`, `y`
 * of its bottom left corner from the bottom left of the page, `w`, `h`, `unit` `pt` or `mm`).
 */
export type SignFieldInput = Schemas['SignFieldInput'];
/** The fields of a draft placed by hand: rectangles in points from the bottom left, or fields of the PDF by name. */
export type SignFieldsUpdate =
	paths['/sign/envelopes/{id}/fields']['put']['requestBody']['content']['application/json'];
/** A recipient of an envelope: name, e-mail, role (`signer`, `approver`, `cc`), order, verifications and the level they make. */
export type SignRecipientInput = Schemas['SignRecipientInput'];
/** State of an envelope: `draft`, `sent`, `completed`, `declined`, `expired`, `canceled`. */
export type SignEnvelopeStatus = Schemas['SignEnvelopeStatus'];
/** The guide of the levels: types of documents, their recommended and minimum levels, the signature policy. */
export type SignGuide = Schemas['SignGuide'];
/** One page of envelopes and the cursor of the next page. */
export type SignEnvelopeList = paths['/sign/envelopes']['get']['responses']['200']['content']['application/json'];
/** The envelopes of the organization at a glance: drafts, awaiting signatures, closed this month. */
export type SignOverview = Schemas['SignOverview'];
/**
 * What the public verification read of a PDF: each signature, the `verdict` (`valid`, `modified`, `invalid`,
 * `unsigned`), the PAdES level, and the `record` of Sculdoc Sign (the envelope whose document it is).
 */
export type SignVerification = Schemas['SignVerification'];
/** What Sculdoc checks before a signature: `email_link`, `email_code`, `sms_code` (`identity`: not available yet). */
export type SignVerificationKind = Schemas['SignVerificationKind'];
/** A set of verifications: `simple` (link), `reinforced` (link and code by SMS), `advanced` (with identity: not available yet). */
export type SignPreset = Schemas['SignPreset'];
/**
 * The fields of an envelope without its document; `send: true` sends it at once. The API applies the defaults:
 * parallel order, French, 30 days, a page of signatures for the signers no field places, no confirmation of a level
 * under the minimum of `documentType`, the documents kept (`keepDocuments: false` keeps the evidence only).
 */
export type SignEnvelopeOptions = Omit<
	SignEnvelopeCreate,
	| 'renderId'
	| 'document'
	| 'send'
	| 'signingOrder'
	| 'locale'
	| 'expiresInDays'
	| 'signaturePage'
	| 'levelAcknowledged'
	| 'keepDocuments'
> &
	Partial<
		Pick<
			SignEnvelopeCreate,
			| 'send'
			| 'signingOrder'
			| 'locale'
			| 'expiresInDays'
			| 'signaturePage'
			| 'levelAcknowledged'
			| 'keepDocuments'
		>
	>;
/** Signed upload of `POST /imports/uploads`: where to `PUT` the PDF or the Word document of an import. */
export interface ImportUpload {
	uploadId: string;
	type: 'pdf' | 'docx';
	url: string;
	method: 'PUT';
	headers: Record<string, string>;
	maxBytes: number;
	expiresAt: string;
}
/**
 * Options of a PDF or Word import. An import creates a template (in `folderId`, the root by default) whose draft is the
 * imported document. A Word document is imported in `flow` mode only, alone and without OCR.
 */
export interface ImportOptions {
	/**
	 * `flow` (default): paragraphs, rows, tables and running headers; `zones`: absolute zones; `background` keeps the
	 * source page as a background (standard profile only).
	 */
	mode?: 'flow' | 'zones' | 'background';
	/** Output profile of the created template. */
	profile?: 'standard' | 'archive' | 'accessible';
	/** Name of the created template; the file name by default. */
	templateName?: string;
	/** Folder of the created template; required for a key limited to a folder. */
	folderId?: string;
	/** Import as a new draft of this existing template, which replaces its draft (`folderId` and `templateName` are ignored). */
	templateId?: string;
	/** Name of the uploaded file. */
	fileName?: string;
	/** Read scanned pages with OCR (the text is imported over the page image). */
	ocr?: boolean;
	/** Semantic pass by an LLM (names and types of the variables); the setting of the organization by default. */
	llm?: boolean;
	/** Batch whose exemplars follow several models: refuse it (`reject`) or import the largest group (`largest`). */
	clusters?: 'reject' | 'largest';
}
const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
// A Word document by its signature: a ZIP package (.docx, .dotx, .docm) or a compound file (.doc, a protected package,
// both refused by the API with their own code); the API reads the type of the file from its bytes again.
async function sourceType(file: Uint8Array | Blob): Promise<'pdf' | 'docx'> {
	const head = file instanceof Blob ? new Uint8Array(await file.slice(0, 4).arrayBuffer()) : file.subarray(0, 4);
	const zip = head[0] === 0x50 && head[1] === 0x4b && head[2] === 0x03 && head[3] === 0x04;
	return zip || (head[0] === 0xd0 && head[1] === 0xcf) ? 'docx' : 'pdf';
}
const IMPORT_FIELDS = ['mode', 'profile', 'templateName', 'folderId', 'templateId', 'ocr', 'llm', 'clusters'] as const;
const importFields = (o: ImportOptions) =>
	Object.fromEntries(IMPORT_FIELDS.flatMap((k) => (o[k] === undefined ? [] : [[k, o[k]]])));
/** Body of a dry run: template, version and data. */
export type ValidateRequest = paths['/validate']['post']['requestBody']['content']['application/json'];
/** Filters and pagination of the documents of a batch: `status`, `limit`, `cursor`. */
export type JobItemsQuery = NonNullable<paths['/jobs/{jobId}/items']['get']['parameters']['query']>;
/** One page of the documents of a batch, and `nextCursor` (`null` on the last page). */
export type JobItemsPage = paths['/jobs/{jobId}/items']['get']['responses']['200']['content']['application/json'];
/** JSON Schema 2020-12 of the data of a version. */
export type DataSchema = Record<string, unknown>;
/** A version number, or `'latest'` (reported with the warning `version.latest`: pin a number in production). */
export type VersionRef = number | 'latest';

/** Options of {@link SculdocClient}. */
export interface ClientOptions {
	/** Origin of the API, without the `/v1` prefix (added by the client), e.g. `https://sculdoc.com`. */
	baseUrl: string;
	/** API key of the organization, sent in the `x-api-key` header. */
	apiKey: string;
	/** `fetch` implementation to use (proxy, instrumentation, tests); the global `fetch` by default. */
	fetch?: typeof fetch;
	/** Receives the warnings of the API, e.g. `version.latest` when a call does not pin a version; `console.warn` by default. */
	onWarning?: (warning: ApiWarning) => void;
}

/** Options of one request. */
export interface RequestOptions {
	/**
	 * Renders and jobs: a replay with the same key within 24 hours returns the first result; the same key with a
	 * different request is a {@link ConflictError}.
	 */
	idempotencyKey?: string;
	/** Aborts the request. */
	signal?: AbortSignal;
}

/** Polling of a job or an import, with exponential backoff. */
export interface WaitOptions {
	/** Time to wait for the end, in milliseconds; 10 minutes by default. */
	timeoutMs?: number;
	/** Delay before the second poll, in milliseconds, doubled after each poll; 500 ms by default. */
	initialDelayMs?: number;
	/** Longest delay between two polls, in milliseconds; 15 s by default. */
	maxDelayMs?: number;
	/** Aborts the wait. */
	signal?: AbortSignal;
}

/** A synchronous render: the PDF as a stream (read it once), and what the API reported about it. */
export interface RenderedPdf {
	/**
	 * Id of the render and of the stored document ({@link SculdocClient.getDocument}); with the retention `none` or
	 * `until_download`, the document is not stored (this response was its download).
	 */
	renderId: string;
	/** Retention applied to the document (header `x-sculdoc-retention`); undefined when the API did not report it. */
	retention: RetentionMode | undefined;
	/** Version that was rendered (`latest` resolved). */
	version: number | undefined;
	/** Page count of the PDF. */
	pages: number | undefined;
	/** SHA-256 digest of the PDF, in hexadecimal. */
	sha256: string | undefined;
	/** Warnings of the API (also passed to `onWarning`). */
	warnings: ApiWarning[];
	/** The PDF, streamed: read it once, here or with {@link RenderedPdf.bytes}. */
	body: ReadableStream<Uint8Array>;
	/** Reads the whole PDF. */
	bytes(): Promise<Uint8Array>;
}

const sleep = (ms: number, signal?: AbortSignal) =>
	new Promise<void>((resolve, reject) => {
		const timer = setTimeout(resolve, ms);
		signal?.addEventListener(
			'abort',
			() => {
				clearTimeout(timer);
				reject(signal.reason);
			},
			{ once: true },
		);
	});

const RETENTION_MODES: readonly string[] = ['organization', 'legal', 'days', 'until_download', 'none'];
const isRetentionMode = (v: string | null): v is RetentionMode => v !== null && RETENTION_MODES.includes(v);

const segment = (v: string | number) => encodeURIComponent(String(v));
// A multipart body: the PDF in the part `document`, and the other fields as text.
const pdfForm = (pdf: Uint8Array | Blob, fileName: string, fields: Record<string, string> = {}): FormData => {
	const form = new FormData();
	for (const [k, v] of Object.entries(fields)) form.set(k, v);
	form.set(
		'document',
		pdf instanceof Blob ? pdf : new Blob([new Uint8Array(pdf)], { type: 'application/pdf' }),
		fileName,
	);
	return form;
};

/**
 * Client of the Sculdoc API, authenticated with an API key of the organization.
 *
 * @example
 * ```ts
 * const sculdoc = new SculdocClient({ baseUrl: 'https://sculdoc.com', apiKey: process.env.SCULDOC_API_KEY ?? '' });
 * const pdf = await sculdoc.render({ template: 'invoice', version: 3, data });
 * ```
 */
export class SculdocClient {
	private readonly f: typeof fetch;
	private readonly base: string;
	/** @param o Origin of the API, API key and options. */
	constructor(private readonly o: ClientOptions) {
		this.f = o.fetch ?? fetch;
		this.base = `${o.baseUrl.replace(/\/+$/, '')}/v1`;
	}

	private warn(warnings: readonly ApiWarning[] | undefined): void {
		const report = this.o.onWarning ?? ((w: ApiWarning) => console.warn(`sculdoc: ${w.code}: ${w.message}`));
		for (const w of warnings ?? []) report(w);
	}

	/**
	 * Calls any operation of the API, with the authentication and the typed errors of the client. Prefer the
	 * dedicated methods.
	 * @param method HTTP method.
	 * @param path Path after `/v1`, e.g. `/engines`.
	 * @throws {SculdocApiError} on any non-2xx answer.
	 */
	async call(
		method: string,
		path: string,
		o: RequestOptions & { body?: unknown; form?: FormData; accept?: string } = {},
	): Promise<Response> {
		const headers = new Headers({ 'x-api-key': this.o.apiKey, accept: o.accept ?? 'application/json' });
		// a multipart body gets its content type (and boundary) from fetch
		if (o.body !== undefined && !o.form) headers.set('content-type', 'application/json');
		if (o.idempotencyKey) headers.set('idempotency-key', o.idempotencyKey);
		const res = await this.f(`${this.base}${path}`, {
			method,
			headers,
			...(o.form ? { body: o.form } : o.body !== undefined ? { body: JSON.stringify(o.body) } : {}),
			...(o.signal ? { signal: o.signal } : {}),
		});
		if (!res.ok) throw await errorFromResponse(res);
		return res;
	}

	// The shapes are those of the OpenAPI document the API answers to (generated/api.ts).
	private async json<T>(
		method: string,
		path: string,
		o: RequestOptions & { body?: unknown; form?: FormData } = {},
	): Promise<T> {
		return (await (await this.call(method, path, o)).json()) as T;
	}

	// ---- renders --------------------------------------------------------------------------------------------------

	/**
	 * Renders one document synchronously; the PDF is streamed. Larger documents and batches go through jobs
	 * ({@link SculdocClient.runJob}). `request.retention` chooses how long the PDF is kept: with `until_download`,
	 * this response is its download, and with `none` it is never stored.
	 * @throws {ValidationError} when the data does not match the contract of the version (`data.invalid`), or the
	 * retention is refused (`retention.*`).
	 * @throws {GoneError} on the replay of an idempotency key of a document not kept (`document.not_retained`, with
	 * its `render`).
	 */
	async render(request: RenderRequest, o: RequestOptions = {}): Promise<RenderedPdf> {
		const res = await this.call('POST', '/renders', { ...o, body: request, accept: 'application/pdf' });
		const resolved = res.headers.get('x-sculdoc-version-resolved');
		const warnings = (res.headers.get('x-sculdoc-warning') ?? '')
			.split(',')
			.map((code) => code.trim())
			.filter(Boolean)
			.map((code) => ({
				code,
				message:
					code === 'version.latest'
						? `version "latest" resolved to ${resolved ?? '?'}: pin a version number in production`
						: code,
			}));
		this.warn(warnings);
		const pages = res.headers.get('x-sculdoc-pages');
		const body = res.body ?? new ReadableStream<Uint8Array>({ start: (c) => c.close() });
		const retention = res.headers.get('x-sculdoc-retention');
		return {
			renderId: res.headers.get('x-sculdoc-render-id') ?? '',
			retention: isRetentionMode(retention) ? retention : undefined,
			version: resolved ? Number(resolved) : undefined,
			pages: pages ? Number(pages) : undefined,
			sha256: res.headers.get('x-sculdoc-pdf-sha256') || undefined,
			warnings,
			body,
			bytes: async () => new Uint8Array(await new Response(body).arrayBuffer()),
		};
	}

	/** Details of a render. */
	getRender(id: string): Promise<RenderDetail> {
		return this.json('GET', `/renders/${segment(id)}`);
	}

	/**
	 * Time-limited signed URL of a stored PDF: the id of a render, or of an item of a batch. A document kept until its
	 * first download has a link of the API served once.
	 * @throws {GoneError} when the document is deleted (`document.expired`) or not kept (`document.not_retained`, with
	 * its `render`).
	 */
	getDocument(id: string): Promise<Document> {
		return this.json('GET', `/documents/${segment(id)}`);
	}

	// ---- jobs -----------------------------------------------------------------------------------------------------

	/**
	 * Submits an asynchronous job: one document, or a batch (`items`). Give a `callbackUrl` to be notified instead
	 * of polling.
	 */
	async submitJob(request: JobRequest, o: RequestOptions = {}): Promise<JobAccepted> {
		const job = await this.json<JobAccepted>('POST', '/jobs', { ...o, body: request });
		this.warn(job.warnings);
		return job;
	}

	/** Status of a job. */
	getJob(id: string, o: { signal?: AbortSignal } = {}): Promise<Job> {
		return this.json('GET', `/jobs/${segment(id)}`, o);
	}

	/**
	 * Polls a job with exponential backoff until it ends.
	 * @returns The succeeded job.
	 * @throws {JobFailedError} when the job failed.
	 * @throws {JobTimeoutError} when the wait timed out (the job goes on).
	 */
	async waitForJob(id: string, o: WaitOptions = {}): Promise<Job> {
		const deadline = Date.now() + (o.timeoutMs ?? 600_000);
		let delay = o.initialDelayMs ?? 500;
		for (;;) {
			const job = await this.getJob(id, o.signal ? { signal: o.signal } : {});
			if (job.status === 'succeeded') return job;
			if (job.status === 'failed') throw new JobFailedError(job);
			const left = deadline - Date.now();
			if (left <= 0) throw new JobTimeoutError(job);
			await sleep(Math.min(delay, left), o.signal);
			delay = Math.min(delay * 2, o.maxDelayMs ?? 15_000);
		}
	}

	/** Submits a job and waits for its end ({@link SculdocClient.submitJob}, then {@link SculdocClient.waitForJob}). */
	async runJob(request: JobRequest, o: RequestOptions & WaitOptions = {}): Promise<Job> {
		const job = await this.submitJob(request, o);
		return this.waitForJob(job.id, o);
	}

	/** One page of the documents of a batch; pass `nextCursor` as `cursor` for the next one. */
	jobItems(id: string, query: JobItemsQuery = {}): Promise<JobItemsPage> {
		const q = new URLSearchParams(Object.entries(query).map(([k, v]) => [k, String(v)])).toString();
		return this.json('GET', `/jobs/${segment(id)}/items${q ? `?${q}` : ''}`);
	}

	/** Time-limited signed URL of the ZIP archive or of the merged PDF of a succeeded batch. */
	jobOutput(id: string): Promise<JobOutput> {
		return this.json('GET', `/jobs/${segment(id)}/output`);
	}

	// ---- PDF imports ------------------------------------------------------------------------------------------------

	/**
	 * PDF and Word imports: a PDF or a Word document (.docx) becomes a new template whose draft reproduces the
	 * document, with the sample `importé` and the variable candidates to review in the editor. Requires an API key with `publish` access; events
	 * `import.completed` and `import.failed`.
	 */
	readonly imports = {
		/**
		 * Uploads a PDF or a Word document (50 MB at most) straight to the storage through a signed URL, never with
		 * the API key, then creates the import. A Word document is recognized by its content.
		 */
		create: async (file: Uint8Array | Blob, o: ImportOptions = {}): Promise<Import> => {
			const type = await sourceType(file);
			const upload = await this.json<ImportUpload>('POST', '/imports/uploads', { body: { type } });
			const mime = type === 'docx' ? DOCX_MIME : 'application/pdf';
			const body = file instanceof Blob ? file : new Blob([new Uint8Array(file)], { type: mime });
			const put = await this.f(upload.url, { method: upload.method, headers: upload.headers, body });
			if (!put.ok) throw await errorFromResponse(put);
			return this.json('POST', '/imports', {
				body: { upload: upload.uploadId, fileName: o.fileName ?? `document.${type}`, ...importFields(o) },
			});
		},
		/**
		 * Imports a batch of 2 to 50 exemplars of one model, each uploaded to its signed URL. What varies between them
		 * is a sure variable, each exemplar becomes a sample, and pages or blocks missing from some become conditional.
		 */
		createBatch: async (
			files: { pdf: Uint8Array | Blob; fileName: string }[],
			o: Omit<ImportOptions, 'fileName'> = {},
		): Promise<Import> => {
			const uploads = [];
			for (const f of files) {
				const upload = await this.json<ImportUpload>('POST', '/imports/uploads');
				const body =
					f.pdf instanceof Blob ? f.pdf : new Blob([new Uint8Array(f.pdf)], { type: 'application/pdf' });
				const put = await this.f(upload.url, { method: upload.method, headers: upload.headers, body });
				if (!put.ok) throw await errorFromResponse(put);
				uploads.push({ upload: upload.uploadId, fileName: f.fileName });
			}
			return this.json('POST', '/imports', { body: { uploads, ...importFields(o) } });
		},
		/** Imports a PDF already deposited as an asset (`POST /assets`), by its SHA-256 digest. */
		fromAsset: (sha256: string, o: Omit<ImportOptions, 'fileName'> = {}): Promise<Import> =>
			this.json('POST', '/imports', { body: { asset: sha256, ...o } }),
		/** Status and report of an import. */
		get: (id: string, o: { signal?: AbortSignal } = {}): Promise<Import> =>
			this.json('GET', `/imports/${segment(id)}`, o),
		/** One page of imports; `templateId`: the imports of a template; `mine`: only those launched by this API key. */
		list: (
			query: {
				status?: Import['status'];
				templateId?: string;
				mine?: boolean;
				limit?: number;
				cursor?: string;
			} = {},
		): Promise<ImportList> => {
			const q = new URLSearchParams(
				Object.entries(query).flatMap(([k, v]) => (v === undefined ? [] : [[k, String(v)]])),
			).toString();
			return this.json('GET', `/imports${q ? `?${q}` : ''}`);
		},
		/** Variable candidates of an import: `safe` ones, or `suspect` ones to confirm. */
		candidates: (id: string, o: { status?: 'safe' | 'suspect' } = {}): Promise<ImportCandidates> =>
			this.json('GET', `/imports/${segment(id)}/candidates${o.status ? `?status=${o.status}` : ''}`),
		/**
		 * Polls an import until it ends.
		 * @throws {ImportFailedError} when the import failed.
		 * @throws {ImportTimeoutError} when the wait timed out (the import goes on).
		 */
		wait: async (id: string, o: WaitOptions = {}): Promise<Import> => {
			const deadline = Date.now() + (o.timeoutMs ?? 600_000);
			let delay = o.initialDelayMs ?? 500;
			for (;;) {
				const imp = await this.imports.get(id, o.signal ? { signal: o.signal } : {});
				if (imp.status === 'succeeded') return imp;
				if (imp.status === 'failed') throw new ImportFailedError(imp);
				const left = deadline - Date.now();
				if (left <= 0) throw new ImportTimeoutError(imp);
				await sleep(Math.min(delay, left), o.signal);
				delay = Math.min(delay * 2, o.maxDelayMs ?? 15_000);
			}
		},
		/** Creates an import and waits for its end. */
		run: async (pdf: Uint8Array | Blob, o: ImportOptions & WaitOptions = {}): Promise<Import> =>
			this.imports.wait((await this.imports.create(pdf, o)).id, o),
		/** Creates a batch import and waits for its end. */
		runBatch: async (
			files: { pdf: Uint8Array | Blob; fileName: string }[],
			o: Omit<ImportOptions, 'fileName'> & WaitOptions = {},
		): Promise<Import> => this.imports.wait((await this.imports.createBatch(files, o)).id, o),
	};

	// ---- Sculdoc Sign -----------------------------------------------------------------------------------------------

	/**
	 * Sculdoc Sign: any PDF (or a render of the organization) sent to recipients who sign it through the link e-mailed
	 * to them; the last signature seals the final document with its evidence file (events `envelope.*`, `recipient.*`).
	 */
	readonly sign = {
		/**
		 * A PDF (25 MB at most, uploaded as multipart) and its recipients; a draft unless `send: true`. The anchors of
		 * its text (`{{sign:client}}`, `{{sign:client:initials}}`) place the fields of each recipient by its `key`.
		 */
		create: (pdf: Uint8Array | Blob, fileName: string, o: SignEnvelopeOptions): Promise<SignEnvelopePlaced> =>
			this.json('POST', '/sign/envelopes', { form: pdfForm(pdf, fileName, { envelope: JSON.stringify(o) }) }),
		/** The stored PDF of a render of the organization, sent for signature as it is. */
		fromRender: (renderId: string, o: SignEnvelopeOptions): Promise<SignEnvelopePlaced> =>
			this.json('POST', '/sign/envelopes', { body: { ...o, renderId } }),
		get: (id: string): Promise<SignEnvelopeDetail> => this.json('GET', `/sign/envelopes/${segment(id)}`),
		/** `q`: title, or name or e-mail of a recipient; `from` and `to`: days of creation (`YYYY-MM-DD`, UTC). */
		list: (
			query: {
				status?: SignEnvelopeStatus;
				q?: string;
				from?: string;
				to?: string;
				limit?: number;
				cursor?: string;
			} = {},
		): Promise<SignEnvelopeList> => {
			const q = new URLSearchParams(
				Object.entries(query).flatMap(([k, v]) => (v === undefined ? [] : [[k, String(v)]])),
			).toString();
			return this.json('GET', `/sign/envelopes${q ? `?${q}` : ''}`);
		},
		send: (id: string): Promise<SignEnvelope> => this.json('POST', `/sign/envelopes/${segment(id)}/send`),
		/** Changes a draft before it is sent: its terms and, when given, the whole list of its recipients. */
		update: (id: string, body: SignEnvelopeUpdate): Promise<SignEnvelopePlaced> =>
			this.json('PATCH', `/sign/envelopes/${segment(id)}`, { body }),
		/** Places the fields of a draft (they replace all its fields). */
		setFields: (id: string, body: SignFieldsUpdate): Promise<SignEnvelopePlaced> =>
			this.json('PUT', `/sign/envelopes/${segment(id)}/fields`, { body }),
		/** A page of the original (from 0) as a PNG, 600, 1000 or 1600 pixels wide. */
		page: async (id: string, page: number, width: 600 | 1000 | 1600 = 1000): Promise<Uint8Array> =>
			new Uint8Array(
				await (
					await this.call('GET', `/sign/envelopes/${segment(id)}/pages/${page}?width=${width}`, {
						accept: 'image/png',
					})
				).arrayBuffer(),
			),
		/** Every recipient awaited, or those given; besides, the API reminds them on the days of `reminderDays`. */
		remind: (id: string, recipientIds?: string[]): Promise<{ reminded: number }> =>
			this.json('POST', `/sign/envelopes/${segment(id)}/remind`, recipientIds ? { body: { recipientIds } } : {}),
		/** Corrects the address (and name) of a recipient who has not signed: a new link, the former one revoked. */
		reassign: (id: string, recipientId: string, to: { email: string; name?: string }): Promise<SignEnvelope> =>
			this.json('POST', `/sign/envelopes/${segment(id)}/recipients/${segment(recipientId)}/reassign`, {
				body: to,
			}),
		/**
		 * Unblocks a recipient blocked by wrong one-time codes (their number checked with them): the
		 * wrong codes before no longer count.
		 */
		unblockOtp: (id: string, recipientId: string): Promise<SignEnvelope> =>
			this.json('POST', `/sign/envelopes/${segment(id)}/recipients/${segment(recipientId)}/otp/unblock`),
		/** A new draft with the document, the terms and the recipients of an envelope. */
		duplicate: (id: string): Promise<SignEnvelope> => this.json('POST', `/sign/envelopes/${segment(id)}/duplicate`),
		overview: (): Promise<SignOverview> => this.json('GET', '/sign/overview'),
		/**
		 * A signing URL (one hour) for a recipient your application identified itself: open it in a new window or a web
		 * view (the page refuses to be framed); the evidence file says so (`sender-app`).
		 */
		signingUrl: (id: string, recipientId: string): Promise<{ url: string; expiresAt: string }> =>
			this.json('POST', `/sign/envelopes/${segment(id)}/recipients/${segment(recipientId)}/signing-url`),
		cancel: (id: string, reason?: string): Promise<SignEnvelope> =>
			this.json('POST', `/sign/envelopes/${segment(id)}/cancel`, { body: { reason: reason ?? null } }),
		/** Deletes a draft only: a sent envelope is kept (cancel it). */
		delete: async (id: string): Promise<void> => {
			await this.call('DELETE', `/sign/envelopes/${segment(id)}`);
		},
		/**
		 * The PDF: `final` (sealed, evidence file attached) once completed, `current` (as it stands, with the signatures
		 * applied so far), `prepared` (the document the recipients sign: page of signatures added, anchors masked), or the
		 * `original`.
		 */
		document: async (
			id: string,
			version: 'final' | 'current' | 'prepared' | 'original' = 'final',
		): Promise<Uint8Array> =>
			new Uint8Array(
				await (
					await this.call('GET', `/sign/envelopes/${segment(id)}/document?version=${version}`, {
						accept: 'application/pdf',
					})
				).arrayBuffer(),
			),
		proof: async (id: string): Promise<Uint8Array> =>
			new Uint8Array(
				await (
					await this.call('GET', `/sign/envelopes/${segment(id)}/proof`, { accept: 'application/pdf' })
				).arrayBuffer(),
			),
		/**
		 * The guide « which level for which document » (public): each `documentType` with its recommended and minimum
		 * levels. An envelope under the minimum of its type is refused unless `levelAcknowledged: true`.
		 */
		guide: (): Promise<SignGuide> => this.json('GET', '/sign/guide'),
		/** The image of the signature a recipient drew, typed or imported (PNG), once they signed. */
		appearance: async (id: string, recipientId: string): Promise<Uint8Array> =>
			new Uint8Array(
				await (
					await this.call(
						'GET',
						`/sign/envelopes/${segment(id)}/recipients/${segment(recipientId)}/appearance`,
						{
							accept: 'image/png',
						},
					)
				).arrayBuffer(),
			),
		/**
		 * Public verification of a signed PDF (read in memory, never stored; anyone may call it): each signature, the
		 * verdict (`valid`, `modified`, `invalid`, `unsigned`) and the envelope of Sculdoc Sign it belongs to.
		 */
		verify: (pdf: Uint8Array | Blob, fileName = 'document.pdf'): Promise<SignVerification> =>
			this.json('POST', '/sign/public/verify', { form: pdfForm(pdf, fileName) }),
		/** Whether an envelope recorded a document of this SHA-256 digest (`record`), without sending the PDF. */
		verifyDigest: (envelopeId: string, sha256: string): Promise<SignVerification> =>
			this.json('POST', '/sign/public/verify', { body: { envelopeId, sha256 } }),
	};

	// ---- contracts --------------------------------------------------------------------------------------------------

	/** Dry run: checks data against the contract of a version, without rendering; every issue has a JSON path. */
	async validate(request: ValidateRequest): Promise<Validation> {
		const v = await this.json<Validation>('POST', '/validate', { body: request });
		this.warn(v.warnings);
		return v;
	}

	/** Templates of the organization, or of one folder. */
	async templates(o: { folderId?: string } = {}): Promise<Template[]> {
		const q = o.folderId ? `?folderId=${segment(o.folderId)}` : '';
		return (await this.json<{ templates: Template[] }>('GET', `/templates${q}`)).templates;
	}

	/** Published versions of a template. */
	async versions(template: string): Promise<VersionSummary[]> {
		return (await this.json<{ versions: VersionSummary[] }>('GET', `/templates/${segment(template)}/versions`))
			.versions;
	}

	/** One published version of a template. */
	version(template: string, version: VersionRef): Promise<Version> {
		return this.json('GET', `/templates/${segment(template)}/versions/${segment(version)}`);
	}

	/** Data contract of a version: a JSON Schema 2020-12. */
	schema(template: string, version: VersionRef): Promise<DataSchema> {
		return this.json('GET', `/templates/${segment(template)}/versions/${segment(version)}/schema`);
	}
}
