const test = require('node:test');
const assert = require('node:assert/strict');
const { buildSync } = require('esbuild');
const yaml = require('yaml');

// Run the actual TypeScript and template, substituting only Obsidian's runtime APIs.
const bundle = buildSync({
	stdin: { resolveDir: __dirname, contents: `
		export {default as Plugin} from './src/main';
		export {ShareApiService} from './src/api';
		export {CMSView} from './src/cms';
		export {ShareOptionsModal} from './src/modals';
		export {DEFAULT_SETTINGS} from './src/types';
		export {splitNote} from './src/properties';
		export * from './src/share-policy';` },
	external: ['obsidian'], platform: 'node', bundle: true, write: false,
	loader: { '.css': 'text', '.txt': 'text' },
}).outputFiles[0].text;
class Stub {}
class TFile {}
const obsidian = { Plugin: Stub, ItemView: Stub, PluginSettingTab: Stub, Modal: Stub, FuzzySuggestModal: Stub,
	TFile, Notice: Stub, parseYaml: yaml.parse, stringifyYaml: yaml.stringify };
const loaded = { exports: {} };
new Function('module', 'exports', 'require', bundle)(loaded, loaded.exports, id => id === 'obsidian' ? obsidian : require(id));
const { Plugin, ShareApiService, ShareOptionsModal, DEFAULT_SETTINGS: settings, splitNote, shareDefaults, protectionWarning } = loaded.exports;
const file = Object.assign(new TFile(), { path: 'test.md', name: 'test.md', basename: 'test', extension: 'md' });
const deadline = Date.now() + 86400000;
const existing = { filePath: file.path, title: 'test', shortId: 'abc', provider: 'github', status: 'published',
	url: 'https://example.invalid/abc#test', updatedAt: Date.now(), encrypted: true, expiresAt: deadline };

for (const mode of ['auto', 'never', 'always']) {
	test(`${mode}: first share defaults and protected re-share`, () => {
		const s = { ...settings, encryptionMode: mode, defaultExpiration: '90 days' };
		const fm = { [s.encryptedField]: true };
		const first = new ShareOptionsModal({}, s, shareDefaults(s, fm), false);
		assert.equal(first.response.encrypted, mode !== 'never');
		assert.equal(first.response.expiration, '90 days');
		assert.equal(shareDefaults(s, {}).encrypted, mode === 'always');
		const d = shareDefaults(s, {}, existing);
		const update = new ShareOptionsModal({}, s, d, true);
		assert.equal(update.response.encrypted, true);
		assert.equal(update.response.expiration, 'keep');
		assert.equal(d.expiresAt, deadline);
		assert.match(protectionWarning(d, false, 'keep'), /not be encrypted/);
		assert.match(protectionWarning(d, true, ''), /deadline/);
	});
}

test('disagreement, revocation, unverified records and expired links require confirmation', () => {
	const plain = { ...existing, encrypted: false, url: 'https://example.invalid/abc', expiresAt: undefined };
	const fm = { [settings.encryptedField]: true, [settings.expiresField]: new Date(deadline).toISOString() };
	const d = shareDefaults(settings, fm, plain, { ...existing, expiresAt: deadline - 1000 });
	assert.equal(d.encrypted, true);
	assert.equal(d.expiresAt, deadline - 1000);
	assert.ok(d.warnings.length);
	assert.ok(shareDefaults(settings, {}, plain, null).warnings.length);
	assert.ok(shareDefaults(settings, {}, plain, { ...plain, revoked: true }).warnings.length);
	assert.ok(shareDefaults(settings, {}, { ...plain, expiresAt: 1 }).warnings.length);
	assert.equal(shareDefaults(settings, {}, plain).warnings.length, 0);
});

test('incomplete entries survive a migration write but never reach the normal CMS list', async () => {
	const plugin = new Plugin();
	const sharedNotes = { 'test.md': existing, 'partial.md': { shortId: 'other', success: true }, 'missing.md': null };
	plugin.loadData = async () => ({ settings: { vaultId: 'local', vaultName: 'fixture' }, sharedNotes });
	let saved;
	plugin.saveData = async data => { saved = data; };
	await plugin.loadSettings();
	assert.deepEqual(plugin.getSharedNotes(), [existing]);
	assert.equal(plugin.incompleteShares.size, 2);
	assert.deepEqual(saved.sharedNotes, sharedNotes);
	await plugin.shareNote({ path: 'partial.md' }); // must stop before any API operation
});

test('turning protections off removes stale managed values, not custom data', async () => {
	const plugin = new Plugin();
	plugin.settings = settings;
	const fm = { other: 1 };
	plugin.app = { fileManager: { processFrontMatter: (_, edit) => edit(fm) } };
	await plugin.updateFrontmatter(file, existing);
	assert.equal(fm[settings.expiresField], new Date(deadline).toISOString());
	await plugin.updateFrontmatter(file, { encrypted: false, url: 'new' });
	assert.deepEqual(fm, { other: 1, [settings.shareField]: true, [settings.linkField]: 'new' });
});

async function publish(content, options = {}, encrypted = false) {
	const service = new ShareApiService({ ...settings, ...options });
	let html;
	service.provider = { getPublicUrl: () => 'https://example.invalid/abc', upload: async page => {
		html = page;
		return { success: true };
	} };
	service.renderByKind = async (_, __, body) => ({ html: `<p>${body}</p>` });
	const app = { vault: { getAbstractFileByPath: path => path === file.path ? file : null },
		metadataCache: { resolvedLinks: { 'PrivateBacklink.md': { 'test.md': 1 }, 'test.md': { 'PrivateProperty.md': 1 } },
			getFileCache: () => ({ frontmatter: { tags: ['PrivateTag'] }, tags: [{ tag: '#PublicTag' }] }) } };
	const result = await service.shareNote(file, content, 'Sample', app, 'abc', { encrypted });
	return { result, html };
}

for (const nl of ['\n', '\r\n']) {
	test(`YAML boundary and download policy for ${JSON.stringify(nl)}`, async () => {
		const input = '﻿' + ['---', 'visible: PublicField', 'internal: PrivateField', 'cmds_share_link: old-link',
			'local: file:///example', '---', '본문', '---', '끝'].join(nl);
		const body = ['본문', '---', '끝'].join(nl);
		assert.equal(splitNote(input).body, body);
		assert.equal(splitNote(`---${nl}---${nl}body`).body, 'body');
		for (const propertiesView of ['hidden', 'collapsed']) {
			for (const removeFrontmatter of [true, false]) {
				const { result, html } = await publish(input, { propertiesView, removeFrontmatter, hiddenProperties: 'INTERNAL' });
				assert.ok(result.success, result.error);
				const md = Buffer.from(html.match(/id="md-source">([^<]*)/)[1], 'base64').toString();
				assert.doesNotMatch(html + md, /PrivateField|old-link|file:\/\/\/example|PrivateProperty|PrivateBacklink|PrivateTag/);
				assert.match(html, /PublicTag/);
				assert.equal(html.includes('PublicField'), propertiesView !== 'hidden');
				if (removeFrontmatter || propertiesView === 'hidden') assert.equal(md, body);
				else assert.match(md, /visible: PublicField/);
			}
		}
	});
}

test('ambiguous YAML stops before uploading', async () => {
	const { result, html } = await publish('---\ninternal: private\n---not-a-delimiter');
	assert.equal(result.success, false);
	assert.equal(html, undefined);
});

test('encrypted pages exclude cleartext body, properties, source and graph', async () => {
	const { result, html } = await publish('---\nvisible: PrivateField\n---\nPrivateBody', {}, true);
	assert.ok(result.success, result.error);
	assert.match(result.url, /#.+/);
	assert.doesNotMatch(html, /PrivateBody|PrivateField|id="md-source"|id="graph-data"/);
	assert.match(html, /id="encrypted-data"/);
});

test('a fresh encryption flag cannot be lost to a stale metadata cache', async () => {
	const { result, html } = await publish('---\ncmds_share_encrypted: true\n---\nbody');
	assert.equal(result.success, false);
	assert.equal(html, undefined);
});

test('a different destination blocks updates before reading or uploading the note', async () => {
	const plugin = new Plugin();
	plugin.settings = settings;
	plugin.sharedNotes.set(file.path, existing);
	plugin.api = { getActiveProvider: () => ({ getPublicUrl: () => 'https://another.invalid/abc' }) };
	await plugin.shareNote(file);
	assert.equal(plugin.getSharedNote(file.path), existing);
});

test('CMS uses remote protection without replacing local links or conflating hosts', () => {
	const view = new loaded.exports.CMSView({}, { settings: { activeProvider: 'cloud' } });
	const cloud = { ...existing, provider: 'cloud', status: 'expired', expiresAt: 1 };
	const remote = { shortId: existing.shortId, encrypted: false, revoked: false };
	view.remote = [remote];
	view.registry.set(remote.shortId, remote);
	assert.equal(view.isLive(cloud), true);
	assert.equal(view.matchesFilter(cloud, 'encrypted'), false);
	assert.equal(view.matchesFilter(existing, 'encrypted'), true);
	assert.equal(view.stateOf({ ...cloud, shortId: 'unknown' }).key, 'unknown');
	assert.equal(cloud.encrypted, true);
	assert.equal(cloud.expiresAt, 1);
});
