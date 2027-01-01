import { App, PluginSettingTab, Setting, Notice, requireApiVersion, SettingDefinitionItem } from 'obsidian';
import { PELE_VERSION } from './pele';
import type CMDSSharePlugin from './main';
import {
	ServerProviderType,
	PROVIDER_DISPLAY_NAMES,
	SUPPORTED_PROVIDERS,
	EXPIRATION_OPTIONS,
	CMDSShareSettings,
} from './types';

/** One line of the settings screen. */
interface SettingRow {
	/** Needed when two rows of a section read the same. */
	id?: string;
	name: string;
	desc?: string;
	/** Text only, with nothing to set: left out of the settings search. */
	note?: boolean;
	build: (row: Setting) => unknown;
}

interface SettingSection {
	heading?: string;
	/** Needed when two headings read the same. */
	id?: string;
	rows: SettingRow[];
}

/**
 * The screen is one list, `sections()`. Obsidian 1.13 and later draws it
 * through `getSettingDefinitions()` and finds each row in the settings search;
 * older versions draw the same list in `display()`.
 */
export class CMDSShareSettingTab extends PluginSettingTab {
	plugin: CMDSSharePlugin;

	constructor(app: App, plugin: CMDSSharePlugin) {
		super(app, plugin);
		this.plugin = plugin;
	}

	getSettingDefinitions(): SettingDefinitionItem[] {
		return this.sections().map(({ heading, id, rows }) => ({
			type: 'group' as const,
			heading,
			id: id ?? heading ?? 'about',
			items: rows.map(({ id: rowId, name, desc, note, build }) => ({
				id: rowId ?? name,
				name,
				desc,
				searchable: !note,
				// a returned value would be taken for a clean-up function
				render: (row: Setting) => { build(row); },
			})),
		}));
	}

	/** Obsidian before 1.13. */
	display(): void {
		this.drawRows();
	}

	private drawRows(): void {
		const { containerEl } = this;
		containerEl.empty();
		for (const { heading, rows } of this.sections()) {
			if (heading) new Setting(containerEl).setName(heading).setHeading();
			for (const { name, desc, build } of rows) {
				const row = new Setting(containerEl).setName(name);
				if (desc) row.setDesc(desc);
				build(row);
			}
		}
	}

	/** Draw again after a change that shows, hides or renames other rows. */
	private redraw(): void {
		if (requireApiVersion('1.13.0')) this.update();
		else this.drawRows();
	}

	private sections(): SettingSection[] {
		const s = this.plugin.settings;
		return [
			{
				heading: 'Vault Identity',
				rows: [
					{
						name: 'Vault display name',
						desc: 'Shown in CMS to distinguish notes from different vaults',
						build: (row) => row
							.addText(text => text
								.setPlaceholder('e.g. CMDS Local')
								.setValue(this.plugin.settings.vaultName)
								.onChange(async (value) => {
									this.plugin.settings.vaultName = value || this.plugin.app.vault.getName();
									await this.plugin.saveSettings();
								})),
					},
					{
						name: 'Vault ID',
						desc: 'Auto-generated. Used to group shares from this vault server-side.',
						build: (row) => row
							.addText(text => text
								.setValue(this.plugin.settings.vaultId)
								.setDisabled(true)),
					},
				],
			},
			{
				heading: 'Server Provider',
				rows: [
					{
						name: 'Active provider',
						desc: 'Select which server to use for sharing notes',
						build: (row) => row
							.addDropdown(dropdown => {
								SUPPORTED_PROVIDERS.forEach(provider => {
									dropdown.addOption(provider, PROVIDER_DISPLAY_NAMES[provider]);
								});
								dropdown
									.setValue(this.plugin.settings.activeProvider)
									.onChange(async (value: ServerProviderType) => {
										this.plugin.settings.activeProvider = value;
										await this.plugin.saveSettings();
										this.redraw();
									});
							}),
					},
				],
			},
			...this.providerSections(),
			{
				heading: 'Sharing',
				rows: [
					{
						name: 'Share title source',
						desc: 'Where the shared page title comes from. Falls back to the file name when the chosen source is missing.',
						build: (row) => row
							.addDropdown(dropdown => dropdown
								.addOption('filename', 'File name (default)')
								.addOption('h1', 'First H1 heading')
								.addOption('alias', 'First alias')
								.addOption('frontmatter', 'Frontmatter title field')
								.setValue(this.plugin.settings.titleSource || 'filename')
								.onChange(async (value) => {
									this.plugin.settings.titleSource = value as CMDSShareSettings['titleSource'];
									await this.plugin.saveSettings();
								})),
					},
					{
						name: 'Show title heading',
						desc: 'Display the share title (from the source above) as a heading at the top of the shared page, so the note body does not need its own "# Title" line.',
						build: (row) => row
							.addToggle(toggle => toggle
								.setValue(this.plugin.settings.showTitleHeading)
								.onChange(async (value) => {
									this.plugin.settings.showTitleHeading = value;
									await this.plugin.saveSettings();
									this.redraw();
								})),
					},
					{
						name: 'Skip title heading when the note starts with an H1',
						desc: 'If the first line after the frontmatter is already a "# Heading", do not add the title again. Turn off to always show the title heading, even above an existing H1.',
						build: (row) => row
							.setDisabled(!this.plugin.settings.showTitleHeading)
							.addToggle(toggle => toggle
								.setValue(this.plugin.settings.skipTitleHeadingIfH1)
								.setDisabled(!this.plugin.settings.showTitleHeading)
								.onChange(async (value) => {
									this.plugin.settings.skipTitleHeadingIfH1 = value;
									await this.plugin.saveSettings();
								})),
					},
					{
						name: 'Properties',
						desc: 'Show the note\'s properties (YAML frontmatter) under the title on shared pages. Readers can fold and unfold them; this sets how they start. Anyone with the link can read them.',
						build: (row) => row
							.addDropdown(dropdown => dropdown
								.addOption('collapsed', 'Show, folded (default)')
								.addOption('expanded', 'Show, unfolded')
								.addOption('hidden', 'Hide')
								.setValue(this.plugin.settings.propertiesView || 'collapsed')
								.onChange(async (value) => {
									this.plugin.settings.propertiesView = value as CMDSShareSettings['propertiesView'];
									await this.plugin.saveSettings();
									this.redraw();
								})),
					},
					...(s.propertiesView === 'hidden' ? [] : [{
						name: 'Hidden properties',
						desc: 'Property names never shown on shared pages, separated by commas. CMDS Share\'s own fields, empty values, links into apps on your computer (obsidian://, file://…) and local file paths are always left out.',
						build: (row) => row
								.addText(text => text
									.setPlaceholder('author, status')
									.setValue(this.plugin.settings.hiddenProperties || '')
									.onChange(async (value) => {
										this.plugin.settings.hiddenProperties = value;
										await this.plugin.saveSettings();
									})),
					} satisfies SettingRow]),
					{
						name: 'Share page theme',
						desc: 'How shared pages look. "Colors only" keeps CMDS typography in your theme\'s colors; "Full look" ships your Obsidian theme itself — fonts, headings, callouts, Style Settings options — so the page reads like your vault.',
						build: (row) => row
							.addDropdown(dropdown => dropdown
								.addOption('cmds', 'CMDS (default)')
								.addOption('mono', 'Mono')
								.addOption('sepia', 'Sepia')
								.addOption('ocean', 'Ocean')
								.addOption('obsidian', 'My Obsidian theme — colors only')
								.addOption('obsidian-native', 'My Obsidian theme — full look')
								.setValue(this.plugin.settings.shareTheme || 'cmds')
								.onChange(async (value) => {
									this.plugin.settings.shareTheme = value as CMDSShareSettings['shareTheme'];
									await this.plugin.saveSettings();
									this.redraw();
								})),
					},
					...(s.shareTheme === 'obsidian-native' ? [this.themeSnapshotRow()] : []),
					{
						name: 'Light/dark mode',
						desc: 'Which mode shared pages open in. "Viewer\'s choice" follows the reader\'s system setting and shows a toggle; a fixed mode hides it.',
						build: (row) => row
							.addDropdown(dropdown => dropdown
								.addOption('auto', 'Viewer\'s choice')
								.addOption('light', 'Always light')
								.addOption('dark', 'Always dark')
								.setValue(this.plugin.settings.shareColorMode || 'auto')
								.onChange(async (value) => {
									this.plugin.settings.shareColorMode = value as CMDSShareSettings['shareColorMode'];
									await this.plugin.saveSettings();
								})),
					},
					{
						name: 'Diagram renderer',
						desc: `How Mermaid blocks are drawn on shared pages. Pele (${PELE_VERSION}, pinned) draws SVG that follows the page palette in light and dark mode and falls back to Mermaid for any diagram it cannot draw. Mermaid loads the latest Mermaid release.`,
						build: (row) => row
							.addDropdown(dropdown => dropdown
								.addOption('pele', 'Pele (recommended)')
								.addOption('mermaid', 'Mermaid')
								.setValue(this.plugin.settings.diagramRenderer || 'pele')
								.onChange(async (value) => {
									this.plugin.settings.diagramRenderer = value as CMDSShareSettings['diagramRenderer'];
									await this.plugin.saveSettings();
								})),
					},
					{
						name: 'Footer link (bio / landing URL)',
						desc: 'Shown at the very bottom of every shared page — your personal site, bio, or landing page. Leave empty to hide.',
						build: (row) => row
							.addText(text => text
								.setPlaceholder('https://your-site.com')
								.setValue(this.plugin.settings.footerLinkUrl)
								.onChange(async (value) => {
									this.plugin.settings.footerLinkUrl = value.trim();
									await this.plugin.saveSettings();
								})),
					},
					{
						name: 'Footer link label',
						desc: 'Optional display text for the footer link. Defaults to the domain.',
						build: (row) => row
							.addText(text => text
								.setPlaceholder('e.g. CMDSPACE')
								.setValue(this.plugin.settings.footerLinkLabel)
								.onChange(async (value) => {
									this.plugin.settings.footerLinkLabel = value.trim();
									await this.plugin.saveSettings();
								})),
					},
					{
						name: 'Encryption mode',
						desc: 'Default for new shares. Updates keep existing protection unless you confirm a change.',
						build: (row) => row
							.addDropdown(dropdown => dropdown
								.addOption('auto', 'Auto (based on frontmatter)')
								.addOption('always', 'Always encrypt')
								.addOption('never', 'Never encrypt')
								.setValue(this.plugin.settings.encryptionMode)
								.onChange(async (value) => {
									this.plugin.settings.encryptionMode = value as 'auto' | 'always' | 'never';
									await this.plugin.saveSettings();
								})),
					},
					{
						name: 'Default expiration',
						desc: 'Default expiration time for shared notes',
						build: (row) => row
							.addDropdown(dropdown => {
								EXPIRATION_OPTIONS.forEach(opt => {
									dropdown.addOption(opt.value, opt.label);
								});
								dropdown
									.setValue(this.plugin.settings.defaultExpiration)
									.onChange(async (value) => {
										this.plugin.settings.defaultExpiration = value;
										await this.plugin.saveSettings();
									});
							}),
					},
					{
						name: 'Remove backlinks',
						desc: 'Remove backlinks and limit the graph to direct body links and tags.',
						build: (row) => row
							.addToggle(toggle => toggle
								.setValue(this.plugin.settings.removeBacklinks)
								.onChange(async (value) => {
									this.plugin.settings.removeBacklinks = value;
									await this.plugin.saveSettings();
								})),
					},
					{
						name: 'Remove frontmatter',
						desc: 'Omit YAML from the Markdown download. When off, only properties shown on the page are included.',
						build: (row) => row
							.addToggle(toggle => toggle
								.setValue(this.plugin.settings.removeFrontmatter)
								.onChange(async (value) => {
									this.plugin.settings.removeFrontmatter = value;
									await this.plugin.saveSettings();
								})),
					},
					{
						name: 'Note width',
						desc: 'Maximum width of shared notes',
						build: (row) => row
							.addText(text => text
								.setPlaceholder('750px')
								.setValue(this.plugin.settings.noteWidth)
								.onChange(async (value) => {
									this.plugin.settings.noteWidth = value || '750px';
									await this.plugin.saveSettings();
								})),
					},
				],
			},
			{
				heading: 'Frontmatter Fields',
				rows: [
					{
						name: 'Share field',
						desc: 'Frontmatter field to check for share status',
						build: (row) => row
							.addText(text => text
								.setPlaceholder('share')
								.setValue(this.plugin.settings.shareField)
								.onChange(async (value) => {
									this.plugin.settings.shareField = value || 'share';
									await this.plugin.saveSettings();
								})),
					},
					{
						name: 'Link field',
						desc: 'Frontmatter field to store share link',
						build: (row) => row
							.addText(text => text
								.setPlaceholder('share_link')
								.setValue(this.plugin.settings.linkField)
								.onChange(async (value) => {
									this.plugin.settings.linkField = value || 'share_link';
									await this.plugin.saveSettings();
								})),
					},
					{
						name: 'Encrypted field',
						desc: 'Frontmatter field to indicate encryption',
						build: (row) => row
							.addText(text => text
								.setPlaceholder('share_encrypted')
								.setValue(this.plugin.settings.encryptedField)
								.onChange(async (value) => {
									this.plugin.settings.encryptedField = value || 'share_encrypted';
									await this.plugin.saveSettings();
								})),
					},
					{
						name: 'Expires field',
						desc: 'Frontmatter field to store expiration date',
						build: (row) => row
							.addText(text => text
								.setPlaceholder('share_expires')
								.setValue(this.plugin.settings.expiresField)
								.onChange(async (value) => {
									this.plugin.settings.expiresField = value || 'share_expires';
									await this.plugin.saveSettings();
								})),
					},
				],
			},
			{
				heading: 'CMS Dashboard',
				rows: [
					{
						name: 'Enable CMS dashboard',
						desc: 'Show CMS dashboard for managing shared notes',
						build: (row) => row
							.addToggle(toggle => toggle
								.setValue(this.plugin.settings.enableCMS)
								.onChange(async (value) => {
									this.plugin.settings.enableCMS = value;
									await this.plugin.saveSettings();
								})),
					},
					{
						name: 'Auto refresh',
						desc: 'Automatically refresh CMS dashboard',
						build: (row) => row
							.addToggle(toggle => toggle
								.setValue(this.plugin.settings.cmsAutoRefresh)
								.onChange(async (value) => {
									this.plugin.settings.cmsAutoRefresh = value;
									await this.plugin.saveSettings();
								})),
					},
				],
			},
			{
				heading: 'Advanced',
				rows: [
					{
						name: 'Debug mode',
						desc: 'Enable debug logging',
						build: (row) => row
							.addToggle(toggle => toggle
								.setValue(this.plugin.settings.debugMode)
								.onChange(async (value) => {
									this.plugin.settings.debugMode = value;
									await this.plugin.saveSettings();
								})),
					},
				],
			},
			{ rows: [this.footerRow()] },
		];
	}

	private providerSections(): SettingSection[] {
		switch (this.plugin.settings.activeProvider) {
			case 'cloud':
				return this.cloudSections();
			case 'synology':
				return this.synologySections();
			case 'github':
				return this.gitHubSections();
			case 'supabase':
				return this.supabaseSections();
			case 'convex':
				return this.convexSections();
			default:
				return [];
		}
	}

	private cloudSections(): SettingSection[] {
		return [
			{
				heading: 'CMDSPACE',
				rows: [
					this.noteRow('cmdspace-about', (infoEl) => {
						infoEl.createEl('p', { text: 'CMDSPACE governance server — server-side share registry with view counts, expiry, and revocation. Paste your API token and enable.' });
						const inviteEl = infoEl.createEl('p');
						inviteEl.createEl('strong', { text: 'Invite-only: ' });
						inviteEl.appendText('this is the maintainer’s personal instance and requires a token issued by the maintainer — there is no sign-up. Request one via a GitHub issue titled “Token request”, or self-host your own server (free, ~10 min) and point the Server URL below at it. Other backends (NAS, GitHub Pages, Supabase, Convex) need no token from anyone.');
						const issueLink = infoEl.createEl('p');
						issueLink.createEl('a', { text: 'Token request → GitHub issues', href: 'https://github.com/johnfkoo951/cmds-share/issues' });
						issueLink.appendText('  ·  ');
						issueLink.createEl('a', { text: 'Self-host guide → cmds-share-server', href: 'https://github.com/johnfkoo951/cmds-share-server' });
					}),
					{
						name: 'Enabled',
						build: (row) => row
							.addToggle(toggle => toggle
								.setValue(this.plugin.settings.providers.cloud.enabled)
								.onChange(async (value) => {
									this.plugin.settings.providers.cloud.enabled = value;
									await this.plugin.saveSettings();
								})),
					},
					{
						name: 'API token',
						desc: 'Token issued for this device (x-cmds-token)',
						build: (row) => row
							.addText(text => {
								text.inputEl.type = 'password';
								text
									.setPlaceholder('your-token')
									.setValue(this.plugin.settings.providers.cloud.apiKey)
									.onChange(async (value) => {
										this.plugin.settings.providers.cloud.apiKey = value.trim();
										await this.plugin.saveSettings();
									});
							}),
					},
					{
						name: 'Server URL',
						desc: 'Governance server endpoint (also the public share URL base)',
						build: (row) => row
							.addText(text => text
								.setPlaceholder('https://share.cmdspace.work')
								.setValue(this.plugin.settings.providers.cloud.apiUrl)
								.onChange(async (value) => {
									const url = value.trim().replace(/\/$/, '') || 'https://share.cmdspace.work';
									this.plugin.settings.providers.cloud.apiUrl = url;
									this.plugin.settings.providers.cloud.publicUrl = url;
									await this.plugin.saveSettings();
								})),
					},
					this.testConnectionRow(),
				],
			},
		];
	}

	private synologySections(): SettingSection[] {
		return [
			{
				heading: 'Synology NAS',
				rows: [
					this.noteRow('synology-about', (infoEl) => {
						infoEl.createEl('p', { text: 'Host shared notes on your Synology NAS via WebDAV.' });
					}),
					{
						name: 'Enabled',
						build: (row) => row
							.addToggle(toggle => toggle
								.setValue(this.plugin.settings.providers.synology.enabled)
								.onChange(async (value) => {
									this.plugin.settings.providers.synology.enabled = value;
									await this.plugin.saveSettings();
								})),
					},
					{
						name: 'NAS URL',
						desc: 'WebDAV endpoint URL',
						build: (row) => row
							.addText(text => text
								.setPlaceholder('https://nas.example.com:5006')
								.setValue(this.plugin.settings.providers.synology.nasUrl)
								.onChange(async (value) => {
									this.plugin.settings.providers.synology.nasUrl = value.trim();
									await this.plugin.saveSettings();
								})),
					},
					{
						name: 'Username',
						build: (row) => row
							.addText(text => text
								.setValue(this.plugin.settings.providers.synology.username)
								.onChange(async (value) => {
									this.plugin.settings.providers.synology.username = value.trim();
									await this.plugin.saveSettings();
								})),
					},
					{
						name: 'Password',
						build: (row) => row
							.addText(text => {
								text.inputEl.type = 'password';
								text
									.setValue(this.plugin.settings.providers.synology.password)
									.onChange(async (value) => {
										this.plugin.settings.providers.synology.password = value;
										await this.plugin.saveSettings();
									});
							}),
					},
					{
						name: 'Shared folder',
						desc: 'Path on NAS to store shared notes',
						build: (row) => row
							.addText(text => text
								.setPlaceholder('/web/shared-notes')
								.setValue(this.plugin.settings.providers.synology.sharedFolder)
								.onChange(async (value) => {
									this.plugin.settings.providers.synology.sharedFolder = value.trim();
									await this.plugin.saveSettings();
								})),
					},
					{
						name: 'Public URL',
						desc: 'Public URL for accessing shared notes',
						build: (row) => row
							.addText(text => text
								.setPlaceholder('https://notes.example.com')
								.setValue(this.plugin.settings.providers.synology.publicUrl)
								.onChange(async (value) => {
									this.plugin.settings.providers.synology.publicUrl = value.trim();
									await this.plugin.saveSettings();
								})),
					},
					this.testConnectionRow(),
				],
			},
		];
	}

	private gitHubSections(): SettingSection[] {
		const gh = this.plugin.settings.providers.github;
		let showStatus = () => { /* set when the status line is drawn */ };
		return [
			{
				heading: 'GitHub Pages',
				rows: [
					this.noteRow('github-about', (infoEl) => {
						infoEl.createEl('p', { text: 'Free hosting on your own GitHub account — no sign-up, no token from anyone else. Two steps:' });
						const stepsEl = infoEl.createEl('ol');
						const li1 = stepsEl.createEl('li');
						li1.appendText('Create a GitHub token with the ');
						li1.createEl('code', { text: 'repo' });
						li1.appendText(' scope: ');
						li1.createEl('a', { text: 'github.com/settings/tokens/new', href: 'https://github.com/settings/tokens/new?scopes=repo&description=CMDS%20Share' });
						li1.appendText(' → paste it below.');
						stepsEl.createEl('li', { text: 'Click "Set up repository" — the plugin creates the repo (if needed) and enables GitHub Pages for you.' });
						infoEl.createEl('p', { text: 'Shared notes are public web pages in a public repo. Use E2E encryption for anything sensitive. The first page takes about a minute to go live while GitHub builds the site.' });
					}),
					{
						name: 'Personal access token',
						desc: 'Classic token with "repo" scope (fine-grained: Contents + Pages + Administration write)',
						build: (row) => row
							.addText(text => {
								text.inputEl.type = 'password';
								text
									.setPlaceholder('ghp_xxxx')
									.setValue(gh.token)
									.onChange(async (value) => {
										gh.token = value.trim();
										await this.plugin.saveSettings();
									});
							}),
					},
					this.noteRow('github-status', (statusEl) => {
						showStatus = () => {
							statusEl.empty();
							if (gh.repo) {
								const p = statusEl.createEl('p');
								p.appendText('Repository: ');
								p.createEl('a', { text: gh.repo, href: `https://github.com/${gh.repo}` });
								if (gh.pagesUrl) {
									p.appendText(' · Site: ');
									p.createEl('a', { text: gh.pagesUrl, href: gh.pagesUrl });
								} else {
									p.appendText(' · Pages URL unknown — run "Set up repository" once');
								}
							} else {
								statusEl.createEl('p', { text: 'No repository yet. Leave the name as-is and click "Set up repository".' });
							}
						};
						showStatus();
					}),
					{
						name: 'Repository',
						desc: 'Name, or owner/name to use an existing repo. Created for you if it does not exist.',
						build: (row) => row
							.addText(text => text
								.setPlaceholder('obsidian-shared-notes')
								.setValue(gh.repo)
								.onChange(async (value) => {
									gh.repo = value.trim();
									gh.pagesUrl = '';
									await this.plugin.saveSettings();
									showStatus();
								}))
							.addButton(button => button
								.setButtonText('Set up repository')
								.setCta()
								.onClick(async () => {
									button.setDisabled(true).setButtonText('Setting up…');
									try {
										const result = await this.plugin.api.setupGitHub();
										if (result.success) {
											gh.repo = result.repo || gh.repo;
											gh.branch = result.branch || gh.branch;
											gh.pagesUrl = result.pagesUrl || '';
											gh.enabled = true;
											await this.plugin.saveSettings();
											new Notice(`✓ ${result.message}`);
											this.redraw();
										} else {
											new Notice(`✗ ${result.message}`, 8000);
										}
									} finally {
										button.setDisabled(false).setButtonText('Set up repository');
									}
								})),
					},
				],
			},
			{
				heading: 'Advanced',
				id: 'github-advanced',
				rows: [
					{
						name: 'Enabled',
						build: (row) => row
							.addToggle(toggle => toggle
								.setValue(gh.enabled)
								.onChange(async (value) => {
									gh.enabled = value;
									await this.plugin.saveSettings();
								})),
					},
					{
						name: 'Branch',
						desc: 'Branch GitHub Pages serves from',
						build: (row) => row
							.addText(text => text
								.setPlaceholder('main')
								.setValue(gh.branch)
								.onChange(async (value) => {
									gh.branch = value.trim() || 'main';
									await this.plugin.saveSettings();
								})),
					},
					{
						name: 'Path',
						desc: 'Directory in the repo for notes',
						build: (row) => row
							.addText(text => text
								.setPlaceholder('notes')
								.setValue(gh.path)
								.onChange(async (value) => {
									gh.path = value.trim() || 'notes';
									await this.plugin.saveSettings();
								})),
					},
					{
						name: 'Custom domain',
						desc: 'Only if you pointed a domain at this Pages site',
						build: (row) => row
							.addText(text => text
								.setPlaceholder('notes.example.com')
								.setValue(gh.customDomain || '')
								.onChange(async (value) => {
									gh.customDomain = value.trim();
									await this.plugin.saveSettings();
								})),
					},
					this.testConnectionRow(),
				],
			},
		];
	}

	private supabaseSections(): SettingSection[] {
		return [
			{
				heading: 'Supabase',
				rows: [
					this.noteRow('supabase-about', (infoEl) => {
						infoEl.createEl('p', { text: 'Host shared notes on Supabase Storage.' });
						const stepsEl = infoEl.createEl('ol');
						stepsEl.createEl('li', { text: 'Create a Supabase project' });
						stepsEl.createEl('li', { text: 'Create a public storage bucket' });
						stepsEl.createEl('li', { text: 'Copy project URL and anon key from settings' });
					}),
					{
						name: 'Enabled',
						build: (row) => row
							.addToggle(toggle => toggle
								.setValue(this.plugin.settings.providers.supabase.enabled)
								.onChange(async (value) => {
									this.plugin.settings.providers.supabase.enabled = value;
									await this.plugin.saveSettings();
								})),
					},
					{
						name: 'Project URL',
						build: (row) => row
							.addText(text => text
								.setPlaceholder('https://xxx.supabase.co')
								.setValue(this.plugin.settings.providers.supabase.projectUrl)
								.onChange(async (value) => {
									this.plugin.settings.providers.supabase.projectUrl = value.trim();
									await this.plugin.saveSettings();
								})),
					},
					{
						name: 'Anon key',
						build: (row) => row
							.addText(text => {
								text.inputEl.type = 'password';
								text
									.setPlaceholder('eyJhbGc...')
									.setValue(this.plugin.settings.providers.supabase.anonKey)
									.onChange(async (value) => {
										this.plugin.settings.providers.supabase.anonKey = value.trim();
										await this.plugin.saveSettings();
									});
							}),
					},
					{
						name: 'Bucket',
						desc: 'Storage bucket name',
						build: (row) => row
							.addText(text => text
								.setPlaceholder('shared-notes')
								.setValue(this.plugin.settings.providers.supabase.bucket)
								.onChange(async (value) => {
									this.plugin.settings.providers.supabase.bucket = value.trim() || 'shared-notes';
									await this.plugin.saveSettings();
								})),
					},
					{
						name: 'Table name',
						desc: 'Database table for metadata (optional)',
						build: (row) => row
							.addText(text => text
								.setPlaceholder('shared_notes')
								.setValue(this.plugin.settings.providers.supabase.tableName)
								.onChange(async (value) => {
									this.plugin.settings.providers.supabase.tableName = value.trim() || 'shared_notes';
									await this.plugin.saveSettings();
								})),
					},
					this.testConnectionRow(),
				],
			},
		];
	}

	private convexSections(): SettingSection[] {
		return [
			{
				heading: 'Convex',
				rows: [
					this.noteRow('convex-about', (infoEl) => {
						infoEl.createEl('p', { text: 'Host shared notes on Convex serverless backend.' });
					}),
					{
						name: 'Enabled',
						build: (row) => row
							.addToggle(toggle => toggle
								.setValue(this.plugin.settings.providers.convex.enabled)
								.onChange(async (value) => {
									this.plugin.settings.providers.convex.enabled = value;
									await this.plugin.saveSettings();
								})),
					},
					{
						name: 'Deployment URL',
						build: (row) => row
							.addText(text => text
								.setPlaceholder('https://xxx.convex.cloud')
								.setValue(this.plugin.settings.providers.convex.deploymentUrl)
								.onChange(async (value) => {
									this.plugin.settings.providers.convex.deploymentUrl = value.trim();
									await this.plugin.saveSettings();
								})),
					},
					{
						name: 'Public URL',
						desc: 'Public URL for accessing shared notes',
						build: (row) => row
							.addText(text => text
								.setPlaceholder('https://notes.example.com')
								.setValue(this.plugin.settings.providers.convex.publicUrl)
								.onChange(async (value) => {
									this.plugin.settings.providers.convex.publicUrl = value.trim();
									await this.plugin.saveSettings();
								})),
					},
					this.testConnectionRow(),
				],
			},
		];
	}

	private testConnectionRow(): SettingRow {
		return {
			name: 'Test connection',
			desc: 'Verify provider configuration',
			build: (row) => row
				.addButton(button => button
					.setButtonText('Test')
					.onClick(async () => {
						const connected = await this.plugin.api.testConnection();
						if (connected) {
							new Notice('✓ Connection successful');
						} else {
							new Notice('✗ Connection failed. Check your settings.');
						}
					})),
		};
	}

	/** The frozen theme behind "full look" shares, with a re-capture button. */
	private themeSnapshotRow(): SettingRow {
		const snap = this.plugin.settings.themeSnapshot;
		const captured = snap ? new Date(snap.capturedAt).toLocaleDateString() : '';
		return {
			name: snap ? `Shared theme: "${snap.name}"` : 'Shared theme: not captured yet',
			desc: snap
				? `Captured ${captured} · ${Math.round(snap.bytes / 1024)} KB. Shares use this frozen copy, so you can change your Obsidian theme freely afterwards. To share with a different theme, switch to it in Obsidian and capture again — pages shared earlier keep their look until you re-share them.`
				: 'Your current Obsidian theme is captured automatically on the next share, or capture it now.',
			build: (row) => row.addButton(button => button
				.setButtonText(snap ? 'Capture current theme' : 'Capture now')
				.setCta()
				.onClick(async () => {
					button.setDisabled(true);
					try {
						const meta = await this.plugin.themeStore.capture();
						new Notice(`Captured "${meta.name}" for shared pages`);
					} catch (e) {
						new Notice(`Theme capture failed: ${e instanceof Error ? e.message : String(e)}`);
					}
					this.redraw();
				})),
		};
	}

	/** A row of text over the full width. */
	private noteRow(id: string, write: (el: HTMLElement) => void): SettingRow {
		return {
			id,
			name: '',
			note: true,
			build: (row) => write(row.setClass('cmds-share-note').descEl.createDiv({ cls: 'cmds-share-provider-info' })),
		};
	}

	private footerRow(): SettingRow {
		return this.noteRow('footer', (noteEl) => {
			const footerEl = noteEl.createDiv({ cls: 'cmds-share-footer' });
			footerEl.createDiv({ text: `CMDS Share v${this.plugin.manifest.version}`, cls: 'cmds-share-footer-version' });
			const linksEl = footerEl.createDiv();
			linksEl.createSpan({ text: 'CMDSPACE ' });
			const eduLink = linksEl.createEl('a', { text: 'Education', href: 'https://class.cmdspace.kr/' });
			eduLink.setAttr('target', '_blank');
			linksEl.createSpan({ text: ' · ' });
			const ghLink = linksEl.createEl('a', { text: 'GitHub', href: 'https://github.com/johnfkoo951/cmds-share' });
			ghLink.setAttr('target', '_blank');
		});
	}
}
