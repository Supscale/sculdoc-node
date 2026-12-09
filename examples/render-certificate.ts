// End-to-end tour of the client against a Sculdoc API: validate data against the contract of a pinned version,
// render it, render a batch of two documents as a ZIP archive, then handle a typed error.
//
//   SCULDOC_API_KEY  API key of the organization (required)
//   SCULDOC_URL      origin of the API (default https://sculdoc.com)
//   SCULDOC_TEMPLATE slug of a published template (default certificate)
//   SCULDOC_VERSION  version number to pin (default 1)
//   SCULDOC_DATA     JSON file with data following the contract of that version (required)
//   SCULDOC_OUT      directory of the rendered PDF (default: the current directory)
//
//   node examples/render-certificate.ts
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
// #region sample
import { SculdocClient, ValidationError } from '@supscale/sculdoc-client';

// #endregion

const env = (name: string, fallback?: string): string => {
	const value = process.env[name] || fallback;
	if (value === undefined) throw new Error(`${name} is required`);
	return value;
};

const template = env('SCULDOC_TEMPLATE', 'certificate');
const version = Number(env('SCULDOC_VERSION', '1'));
const data: unknown = JSON.parse(await readFile(env('SCULDOC_DATA'), 'utf8'));
// #region sample
const client = new SculdocClient({
	baseUrl: env('SCULDOC_URL', 'https://sculdoc.com'),
	apiKey: env('SCULDOC_API_KEY'),
});
// #endregion

// 1. Dry run: the data is checked against the contract of the version, every issue with its JSON path
const report = await client.validate({ template, version, data });
if (!report.valid) {
	for (const issue of report.issues) console.error(`${issue.path}: ${issue.message}`);
	process.exit(1);
}
console.log(`data valid for ${template} v${version}`);

// 2. Synchronous render of the pinned version (production callers never render `latest`)
// #region sample
const pdf = await client.render({ template, version, data });
const file = join(env('SCULDOC_OUT', '.'), `${template}-v${version}.pdf`);
await writeFile(file, await pdf.bytes());
// #endregion
console.log(`render ${pdf.renderId}: ${pdf.pages} page(s), sha256 ${pdf.sha256} -> ${file}`);

// 3. Batch of two documents in one ZIP archive, polled with exponential backoff; the idempotency key makes a retry
//    of this call return the same job
const job = await client.runJob(
	{
		template,
		version,
		items: [
			{ data, filename: 'first.pdf' },
			{ data, filename: 'second.pdf' },
		],
		output: 'zip',
	},
	{ idempotencyKey: `example-${crypto.randomUUID()}` },
);
const archive = await client.jobOutput(job.id);
console.log(`job ${job.id}: ${archive.contentType}, ${archive.size} bytes, ${archive.url}`);

// 4. Typed errors: data the contract refuses is a ValidationError (422) with its stable code and issues
try {
	await client.render({ template, version, data: {} });
	throw new Error('empty data should have been refused');
} catch (e) {
	if (!(e instanceof ValidationError)) throw e;
	console.log(`refused as expected: ${e.status} ${e.code}, ${e.issues.length} issue(s), request ${e.requestId}`);
}
