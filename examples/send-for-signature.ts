// Tour of Sculdoc Sign against a Sculdoc API: render a document and send it for signature by its render id, upload a
// PDF whose anchors place the fields, send it, hand a signing URL to a recipient, verify a PDF, then cancel both
// envelopes and handle a typed error. Two keys: one of access `render` renders, one of access `sign` sends.
//
//   SCULDOC_API_KEY   API key of access `render` (or `publish`) of the organization (required)
//   SCULDOC_SIGN_KEY  API key of access `sign` of the same organization (required)
//   SCULDOC_URL       origin of the API (default https://sculdoc.com)
//   SCULDOC_TEMPLATE  slug of a published template (default certificate)
//   SCULDOC_VERSION   version number to pin (default 1)
//   SCULDOC_DATA      JSON file with data following the contract of that version (required)
//   SCULDOC_SIGN_PDF  PDF with the anchors {{sign:client}} and {{sign:provider}} (required:
//                     examples/sign/service-agreement.pdf of the repository)
//
//   node examples/send-for-signature.ts
import { readFile } from 'node:fs/promises';
import { ConflictError, SculdocClient } from '@supscale/sculdoc-client';

const env = (name: string, fallback?: string): string => {
	const value = process.env[name] || fallback;
	if (value === undefined) throw new Error(`${name} is required`);
	return value;
};

const baseUrl = env('SCULDOC_URL', 'https://sculdoc.com');
// #region sample
// one key renders, the other sends for signature
const renderer = new SculdocClient({ baseUrl, apiKey: env('SCULDOC_API_KEY') });
const sculdoc = new SculdocClient({ baseUrl, apiKey: env('SCULDOC_SIGN_KEY') });
// #endregion

// 1. Generate, then have it signed: the stored PDF of a render is sent as it is (a page of signatures is added for
//    the signer no field places); the `simple` preset verifies the signer by the link e-mailed to them
const template = env('SCULDOC_TEMPLATE', 'certificate');
const version = Number(env('SCULDOC_VERSION', '1'));
const data: unknown = JSON.parse(await readFile(env('SCULDOC_DATA'), 'utf8'));
// #region sample
const rendered = await renderer.render({ template, version, data });
const fromRender = await sculdoc.sign.fromRender(rendered.renderId, {
	title: `${template} v${version}`,
	recipients: [{ key: 'client', name: 'Ada Example', email: 'ada@example.com', preset: 'simple' }],
	send: true,
});
// #endregion
await rendered.bytes();
console.log(`envelope ${fromRender.id} (render ${rendered.renderId}): ${fromRender.status}`);

// 2. Upload a PDF: its anchors place the fields of each recipient by its key; the client also confirms a code
//    e-mailed to them, and only the evidence is kept once the envelope is closed (`keepDocuments: false`)
const pdf = await readFile(env('SCULDOC_SIGN_PDF'));
const draft = await sculdoc.sign.create(new Uint8Array(pdf), 'service-agreement.pdf', {
	title: 'Service agreement',
	documentType: 'service-agreement',
	recipients: [
		{ key: 'client', name: 'Ada Example', email: 'ada@example.com', verifications: ['email_link', 'email_code'] },
		{ key: 'provider', name: 'Grace Example', email: 'grace@example.com', preset: 'simple' },
	],
	keepDocuments: false,
});
for (const r of draft.recipients) {
	const fields = draft.fields.filter((f) => f.recipientId === r.id).map((f) => `${f.type} (${f.source})`);
	console.log(`  ${r.key}: level ${r.level}, ${r.verifications.join('+')}, fields ${fields.join(', ')}`);
}

// 3. Send the draft, then hand a signing URL (one hour) to a recipient your application identified itself
const sent = await sculdoc.sign.send(draft.id);
const provider = sent.recipients.find((r) => r.key === 'provider');
if (!provider) throw new Error('no provider in the envelope');
const link = await sculdoc.sign.signingUrl(sent.id, provider.id);
console.log(`envelope ${sent.id}: ${sent.status}, signing URL of ${provider.name} until ${link.expiresAt}`);
const detail = await sculdoc.sign.get(sent.id);
console.log(`journal: ${detail.events.length} event(s), chain ${detail.chain.valid ? 'valid' : 'BROKEN'}`);

// 4. Public verification of a PDF (anyone may call it): the document to sign carries no signature yet
const prepared = await sculdoc.sign.document(sent.id, 'prepared');
const verification = await sculdoc.sign.verify(prepared, 'service-agreement.pdf');
console.log(`verification of the document to sign: ${verification.verdict}`);

// 5. Cancel both envelopes; a canceled envelope cannot be sent again: a ConflictError with its stable code
for (const id of [fromRender.id, sent.id]) await sculdoc.sign.cancel(id, 'Example');
try {
	await sculdoc.sign.send(sent.id);
	throw new Error('a canceled envelope should not be sent');
} catch (e) {
	if (!(e instanceof ConflictError)) throw e;
	console.log(`refused as expected: ${e.status} ${e.code}, request ${e.requestId}`);
}
