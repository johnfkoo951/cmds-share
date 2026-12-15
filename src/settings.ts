import { App, PluginSettingTab, Setting, Notice } from 'obsidian';
import { PELE_VERSION } from './pele';
import type CMDSSharePlugin from './main';
import {
	ServerProviderType,
	PROVIDER_DISPLAY_NAMES,
	SUPPORTED_PROVIDERS,
	EXPIRATION_OPTIONS,
	CMDSShareSettings,
} from './types';

export class CMDSShareSettingTab extends PluginSettingTab {
	plugin: CMDSSharePlugin;

	constructor(app: App, plugin: CMDSSharePlugin) {
		super(app, plugin);
		this.plugin = plugin;
	}

	/** The frozen theme behind "full look" shares, with a re-capture button. */
	private renderThemeSnapshot(containerEl: HTMLElement): void {
		const snap = this.plugin.settings.themeSnapshot;
		const setting = new Setting(containerEl).setClass('cmds-share-theme-snapshot');
		if (snap) {
			const captured = new Date(snap.capturedAt).toLocaleDateString();
			setting.setName(`Shared theme: "${snap.name}"`);
			setting.setDesc(`Captured ${captured} · ${Math.round(snap.bytes / 1024)} KB. Shares use this frozen copy, so you can change your Obsidian theme freely afterwards. To share with a different theme, switch to it in Obsidian and capture again — pages shared earlier keep their look until you re-share them.`);
		} else {
			setting.setName('Shared theme: not captured yet');
			setting.setDesc('Your current Obsidian theme is captured automatically on the next share, or capture it now.');
		}
		setting.addButton(button => button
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
				this.display();
			}));
	}

	display(): void {
		const { containerEl } = this;
		containerEl.empty();

		// Vault Identity
		new Setting(containerEl).setName('Vault Identity').setHeading();

		new Setting(containerEl)
			.setName('Vault display name')
			.setDesc('Shown in CMS to distinguish notes from different vaults')
			.addText(text => text
				.setPlaceholder('e.g. CMDS Local')
				.setValue(this.plugin.settings.vaultName)
				.onChange(async (value) => {
					this.plugin.settings.vaultName = value || this.plugin.app.vault.getName();
					await this.plugin.saveSettings();
				}));

		new Setting(containerEl)
			.setName('Vault ID')
			.setDesc('Auto-generated. Used to group shares from this vault server-side.')
			.addText(text => text
				.setValue(this.plugin.settings.vaultId)
				.setDisabled(true));

		// Provider Selection
		new Setting(containerEl).setName('Server Provider').setHeading();

		new Setting(containerEl)
			.setName('Active provider')
			.setDesc('Select which server to use for sharing notes')
			.addDropdown(dropdown => {
				SUPPORTED_PROVIDERS.forEach(provider => {
					dropdown.addOption(provider, PROVIDER_DISPLAY_NAMES[provider]);
				});
				dropdown
					.setValue(this.plugin.settings.activeProvider)
					.onChange(async (value: ServerProviderType) => {
						this.plugin.settings.activeProvider = value;
						await this.plugin.saveSettings();
						this.display();
					});
			});

		// Provider-specific settings
		this.renderProviderSettings(containerEl);

		// Sharing Options
		new Setting(containerEl).setName('Sharing').setHeading();

		new Setting(containerEl)
			.setName('Share title source')
			.setDesc('Where the shared page title comes from. Falls back to the file name when the chosen source is missing.')
			.addDropdown(dropdown => dropdown
				.addOption('filename', 'File name (default)')
				.addOption('h1', 'First H1 heading')
				.addOption('alias', 'First alias')
				.addOption('frontmatter', 'Frontmatter title field')
				.setValue(this.plugin.settings.titleSource || 'filename')
				.onChange(async (value) => {
					this.plugin.settings.titleSource = value as CMDSShareSettings['titleSource'];
					await this.plugin.saveSettings();
				}));

		new Setting(containerEl)
			.setName('Show title heading')
			.setDesc('Display the share title (from the source above) as a heading at the top of the shared page, so the note body does not need its own "# Title" line.')
			.addToggle(toggle => toggle
				.setValue(this.plugin.settings.showTitleHeading)
				.onChange(async (value) => {
					this.plugin.settings.showTitleHeading = value;
					await this.plugin.saveSettings();
					this.display();
				}));

		new Setting(containerEl)
			.setName('Skip title heading when the note starts with an H1')
			.setDesc('If the first line after the frontmatter is already a "# Heading", do not add the title again. Turn off to always show the title heading, even above an existing H1.')
			.setDisabled(!this.plugin.settings.showTitleHeading)
			.addToggle(toggle => toggle
				.setValue(this.plugin.settings.skipTitleHeadingIfH1)
				.setDisabled(!this.plugin.settings.showTitleHeading)
				.onChange(async (value) => {
					this.plugin.settings.skipTitleHeadingIfH1 = value;
					await this.plugin.saveSettings();
				}));

		new Setting(containerEl)
			.setName('Properties')
			.setDesc('Show the note\'s properties (YAML frontmatter) under the title on shared pages. Readers can fold and unfold them; this sets how they start. Anyone with the link can read them.')
			.addDropdown(dropdown => dropdown
				.addOption('collapsed', 'Show, folded (default)')
				.addOption('expanded', 'Show, unfolded')
				.addOption('hidden', 'Hide')
				.setValue(this.plugin.settings.propertiesView || 'collapsed')
				.onChange(async (value) => {
					this.plugin.settings.propertiesView = value as CMDSShareSettings['propertiesView'];
					await this.plugin.saveSettings();
					this.display();
				}));

		if (this.plugin.settings.propertiesView !== 'hidden') {
			new Setting(containerEl)
				.setName('Hidden properties')
				.setDesc('Property names never shown on shared pages, separated by commas. CMDS Share\'s own fields, empty values, links into apps on your computer (obsidian://, file://…) and local file paths are always left out.')
				.addText(text => text
					.setPlaceholder('author, status')
					.setValue(this.plugin.settings.hiddenProperties || '')
					.onChange(async (value) => {
						this.plugin.settings.hiddenProperties = value;
						await this.plugin.saveSettings();
					}));
		}

		new Setting(containerEl)
			.setName('Share page theme')
			.setDesc('How shared pages look. "Colors only" keeps CMDS typography in your theme\'s colors; "Full look" ships your Obsidian theme itself — fonts, headings, callouts, Style Settings options — so the page reads like your vault.')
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
					this.display();
				}));

		if (this.plugin.settings.shareTheme === 'obsidian-native') {
			this.renderThemeSnapshot(containerEl);
		}

		new Setting(containerEl)
			.setName('Light/dark mode')
			.setDesc('Which mode shared pages open in. "Viewer\'s choice" follows the reader\'s system setting and shows a toggle; a fixed mode hides it.')
			.addDropdown(dropdown => dropdown
				.addOption('auto', 'Viewer\'s choice')
				.addOption('light', 'Always light')
				.addOption('dark', 'Always dark')
				.setValue(this.plugin.settings.shareColorMode || 'auto')
				.onChange(async (value) => {
					this.plugin.settings.shareColorMode = value as CMDSShareSettings['shareColorMode'];
					await this.plugin.saveSettings();
				}));

		new Setting(containerEl)
			.setName('Diagram renderer')
			.setDesc(`How Mermaid blocks are drawn on shared pages. Pele (${PELE_VERSION}, pinned) draws SVG that follows the page palette in light and dark mode and falls back to Mermaid for any diagram it cannot draw. Mermaid loads the latest Mermaid release.`)
			.addDropdown(dropdown => dropdown
				.addOption('pele', 'Pele (recommended)')
				.addOption('mermaid', 'Mermaid')
				.setValue(this.plugin.settings.diagramRenderer || 'pele')
				.onChange(async (value) => {
					this.plugin.settings.diagramRenderer = value as CMDSShareSettings['diagramRenderer'];
					await this.plugin.saveSettings();
				}));

		new Setting(containerEl)
			.setName('Footer link (bio / landing URL)')
			.setDesc('Shown at the very bottom of every shared page — your personal site, bio, or landing page. Leave empty to hide.')
			.addText(text => text
				.setPlaceholder('https://your-site.com')
				.setValue(this.plugin.settings.footerLinkUrl)
				.onChange(async (value) => {
					this.plugin.settings.footerLinkUrl = value.trim();
					await this.plugin.saveSettings();
				}));

		new Setting(containerEl)
			.setName('Footer link label')
			.setDesc('Optional display text for the footer link. Defaults to the domain.')
			.addText(text => text
				.setPlaceholder('e.g. CMDSPACE')
				.setValue(this.plugin.settings.footerLinkLabel)
				.onChange(async (value) => {
					this.plugin.settings.footerLinkLabel = value.trim();
					await this.plugin.saveSettings();
				}));

		new Setting(containerEl)
			.setName('Encryption mode')
			.setDesc('Default for new shares. Updates keep existing protection unless you confirm a change.')
			.addDropdown(dropdown => dropdown
				.addOption('auto', 'Auto (based on frontmatter)')
				.addOption('always', 'Always encrypt')
				.addOption('never', 'Never encrypt')
				.setValue(this.plugin.settings.encryptionMode)
				.onChange(async (value) => {
					this.plugin.settings.encryptionMode = value as 'auto' | 'always' | 'never';
					await this.plugin.saveSettings();
				}));

		new Setting(containerEl)
			.setName('Default expiration')
			.setDesc('Default expiration time for shared notes')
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
			});

		new Setting(containerEl)
			.setName('Remove backlinks')
			.setDesc('Remove backlinks and limit the graph to direct body links and tags.')
			.addToggle(toggle => toggle
				.setValue(this.plugin.settings.removeBacklinks)
				.onChange(async (value) => {
					this.plugin.settings.removeBacklinks = value;
					await this.plugin.saveSettings();
				}));

		new Setting(containerEl)
			.setName('Remove frontmatter')
			.setDesc('Omit YAML from the Markdown download. When off, only properties shown on the page are included.')
			.addToggle(toggle => toggle
				.setValue(this.plugin.settings.removeFrontmatter)
				.onChange(async (value) => {
					this.plugin.settings.removeFrontmatter = value;
					await this.plugin.saveSettings();
				}));

		new Setting(containerEl)
			.setName('Note width')
			.setDesc('Maximum width of shared notes')
			.addText(text => text
				.setPlaceholder('750px')
				.setValue(this.plugin.settings.noteWidth)
				.onChange(async (value) => {
					this.plugin.settings.noteWidth = value || '750px';
					await this.plugin.saveSettings();
				}));

		// Frontmatter Fields
		new Setting(containerEl).setName('Frontmatter Fields').setHeading();

		new Setting(containerEl)
			.setName('Share field')
			.setDesc('Frontmatter field to check for share status')
			.addText(text => text
				.setPlaceholder('share')
				.setValue(this.plugin.settings.shareField)
				.onChange(async (value) => {
					this.plugin.settings.shareField = value || 'share';
					await this.plugin.saveSettings();
				}));

		new Setting(containerEl)
			.setName('Link field')
			.setDesc('Frontmatter field to store share link')
			.addText(text => text
				.setPlaceholder('share_link')
				.setValue(this.plugin.settings.linkField)
				.onChange(async (value) => {
					this.plugin.settings.linkField = value || 'share_link';
					await this.plugin.saveSettings();
				}));

		new Setting(containerEl)
			.setName('Encrypted field')
			.setDesc('Frontmatter field to indicate encryption')
			.addText(text => text
				.setPlaceholder('share_encrypted')
				.setValue(this.plugin.settings.encryptedField)
				.onChange(async (value) => {
					this.plugin.settings.encryptedField = value || 'share_encrypted';
					await this.plugin.saveSettings();
				}));

		new Setting(containerEl)
			.setName('Expires field')
			.setDesc('Frontmatter field to store expiration date')
			.addText(text => text
				.setPlaceholder('share_expires')
				.setValue(this.plugin.settings.expiresField)
				.onChange(async (value) => {
					this.plugin.settings.expiresField = value || 'share_expires';
					await this.plugin.saveSettings();
				}));

		// CMS Settings
		new Setting(containerEl).setName('CMS Dashboard').setHeading();

		new Setting(containerEl)
			.setName('Enable CMS dashboard')
			.setDesc('Show CMS dashboard for managing shared notes')
			.addToggle(toggle => toggle
				.setValue(this.plugin.settings.enableCMS)
				.onChange(async (value) => {
					this.plugin.settings.enableCMS = value;
					await this.plugin.saveSettings();
				}));

		new Setting(containerEl)
			.setName('Auto refresh')
			.setDesc('Automatically refresh CMS dashboard')
			.addToggle(toggle => toggle
				.setValue(this.plugin.settings.cmsAutoRefresh)
				.onChange(async (value) => {
					this.plugin.settings.cmsAutoRefresh = value;
					await this.plugin.saveSettings();
				}));

		// Debug
		new Setting(containerEl).setName('Advanced').setHeading();

		new Setting(containerEl)
			.setName('Debug mode')
			.setDesc('Enable debug logging')
			.addToggle(toggle => toggle
				.setValue(this.plugin.settings.debugMode)
				.onChange(async (value) => {
					this.plugin.settings.debugMode = value;
					await this.plugin.saveSettings();
				}));

		// Footer
		containerEl.createEl('hr', { cls: 'cmds-share-footer-rule' });

		const footerEl = containerEl.createEl('div', { cls: 'cmds-share-footer' });
		footerEl.createEl('div', { text: `CMDS Share v${this.plugin.manifest.version}`, cls: 'cmds-share-footer-version' });
		
		const linksEl = footerEl.createEl('div');
		linksEl.createSpan({ text: 'CMDSPACE ' });
		const eduLink = linksEl.createEl('a', { text: 'Education', href: 'https://class.cmdspace.kr/' });
		eduLink.setAttr('target', '_blank');
		linksEl.createSpan({ text: ' · ' });
		const ghLink = linksEl.createEl('a', { text: 'GitHub', href: 'https://github.com/johnfkoo951/cmds-share' });
		ghLink.setAttr('target', '_blank');
	}

	private renderProviderSettings(containerEl: HTMLElement): void {
		const provider = this.plugin.settings.activeProvider;
		const providerContainer = containerEl.createDiv({ cls: 'cmds-share-provider-settings' });

		switch (provider) {
			case 'cloud':
				this.renderCloudSettings(providerContainer);
				break;
			case 'synology':
				this.renderSynologySettings(providerContainer);
				break;
			case 'github':
				this.renderGitHubSettings(providerContainer);
				break;
			case 'supabase':
				this.renderSupabaseSettings(providerContainer);
				break;
			case 'convex':
				this.renderConvexSettings(providerContainer);
				break;
		}
	}

	private renderCloudSettings(containerEl: HTMLElement): void {
		new Setting(containerEl).setName('CMDSPACE').setHeading();

		const infoEl = containerEl.createEl('div', { cls: 'setting-item-description cmds-share-provider-info' });
		infoEl.createEl('p', { text: 'CMDSPACE governance server — server-side share registry with view counts, expiry, and revocation. Paste your API token and enable.' });
		const inviteEl = infoEl.createEl('p');
		inviteEl.createEl('strong', { text: 'Invite-only: ' });
		inviteEl.appendText('this is the maintainer’s personal instance and requires a token issued by the maintainer — there is no sign-up. Request one via a GitHub issue titled “Token request”, or self-host your own server (free, ~10 min) and point the Server URL below at it. Other backends (NAS, GitHub Pages, Supabase, Convex) need no token from anyone.');
		const issueLink = infoEl.createEl('p');
		issueLink.createEl('a', { text: 'Token request → GitHub issues', href: 'https://github.com/johnfkoo951/cmds-share/issues' });
		issueLink.appendText('  ·  ');
		issueLink.createEl('a', { text: 'Self-host guide → cmds-share-server', href: 'https://github.com/johnfkoo951/cmds-share-server' });

		new Setting(containerEl)
			.setName('Enabled')
			.addToggle(toggle => toggle
				.setValue(this.plugin.settings.providers.cloud.enabled)
				.onChange(async (value) => {
					this.plugin.settings.providers.cloud.enabled = value;
					await this.plugin.saveSettings();
				}));

		new Setting(containerEl)
			.setName('API token')
			.setDesc('Token issued for this device (x-cmds-token)')
			.addText(text => {
				text.inputEl.type = 'password';
				text
					.setPlaceholder('your-token')
					.setValue(this.plugin.settings.providers.cloud.apiKey)
					.onChange(async (value) => {
						this.plugin.settings.providers.cloud.apiKey = value.trim();
						await this.plugin.saveSettings();
					});
			});

		new Setting(containerEl)
			.setName('Server URL')
			.setDesc('Governance server endpoint (also the public share URL base)')
			.addText(text => text
				.setPlaceholder('https://share.cmdspace.work')
				.setValue(this.plugin.settings.providers.cloud.apiUrl)
				.onChange(async (value) => {
					const url = value.trim().replace(/\/$/, '') || 'https://share.cmdspace.work';
					this.plugin.settings.providers.cloud.apiUrl = url;
					this.plugin.settings.providers.cloud.publicUrl = url;
					await this.plugin.saveSettings();
				}));

		this.addTestConnectionButton(containerEl);
	}

	private renderSynologySettings(containerEl: HTMLElement): void {
		new Setting(containerEl).setName('Synology NAS').setHeading();

		const infoEl = containerEl.createEl('div', { cls: 'setting-item-description cmds-share-provider-info' });
		infoEl.createEl('p', { text: 'Host shared notes on your Synology NAS via WebDAV.' });

		new Setting(containerEl)
			.setName('Enabled')
			.addToggle(toggle => toggle
				.setValue(this.plugin.settings.providers.synology.enabled)
				.onChange(async (value) => {
					this.plugin.settings.providers.synology.enabled = value;
					await this.plugin.saveSettings();
				}));

		new Setting(containerEl)
			.setName('NAS URL')
			.setDesc('WebDAV endpoint URL')
			.addText(text => text
				.setPlaceholder('https://nas.example.com:5006')
				.setValue(this.plugin.settings.providers.synology.nasUrl)
				.onChange(async (value) => {
					this.plugin.settings.providers.synology.nasUrl = value.trim();
					await this.plugin.saveSettings();
				}));

		new Setting(containerEl)
			.setName('Username')
			.addText(text => text
				.setValue(this.plugin.settings.providers.synology.username)
				.onChange(async (value) => {
					this.plugin.settings.providers.synology.username = value.trim();
					await this.plugin.saveSettings();
				}));

		new Setting(containerEl)
			.setName('Password')
			.addText(text => {
				text.inputEl.type = 'password';
				text
					.setValue(this.plugin.settings.providers.synology.password)
					.onChange(async (value) => {
						this.plugin.settings.providers.synology.password = value;
						await this.plugin.saveSettings();
					});
			});

		new Setting(containerEl)
			.setName('Shared folder')
			.setDesc('Path on NAS to store shared notes')
			.addText(text => text
				.setPlaceholder('/web/shared-notes')
				.setValue(this.plugin.settings.providers.synology.sharedFolder)
				.onChange(async (value) => {
					this.plugin.settings.providers.synology.sharedFolder = value.trim();
					await this.plugin.saveSettings();
				}));

		new Setting(containerEl)
			.setName('Public URL')
			.setDesc('Public URL for accessing shared notes')
			.addText(text => text
				.setPlaceholder('https://notes.example.com')
				.setValue(this.plugin.settings.providers.synology.publicUrl)
				.onChange(async (value) => {
					this.plugin.settings.providers.synology.publicUrl = value.trim();
					await this.plugin.saveSettings();
				}));

		this.addTestConnectionButton(containerEl);
	}

	private renderGitHubSettings(containerEl: HTMLElement): void {
		new Setting(containerEl).setName('GitHub Pages').setHeading();
		const gh = this.plugin.settings.providers.github;

		const infoEl = containerEl.createEl('div', { cls: 'setting-item-description cmds-share-provider-info' });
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

		new Setting(containerEl)
			.setName('Personal access token')
			.setDesc('Classic token with "repo" scope (fine-grained: Contents + Pages + Administration write)')
			.addText(text => {
				text.inputEl.type = 'password';
				text
					.setPlaceholder('ghp_xxxx')
					.setValue(gh.token)
					.onChange(async (value) => {
						gh.token = value.trim();
						await this.plugin.saveSettings();
					});
			});

		const statusEl = containerEl.createEl('div', { cls: 'setting-item-description cmds-share-provider-info' });
		const renderStatus = () => {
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
		renderStatus();

		new Setting(containerEl)
			.setName('Repository')
			.setDesc('Name, or owner/name to use an existing repo. Created for you if it does not exist.')
			.addText(text => text
				.setPlaceholder('obsidian-shared-notes')
				.setValue(gh.repo)
				.onChange(async (value) => {
					gh.repo = value.trim();
					gh.pagesUrl = '';
					await this.plugin.saveSettings();
					renderStatus();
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
							this.display();
						} else {
							new Notice(`✗ ${result.message}`, 8000);
						}
					} finally {
						button.setDisabled(false).setButtonText('Set up repository');
					}
				}));

		new Setting(containerEl).setName('Advanced').setHeading();

		new Setting(containerEl)
			.setName('Enabled')
			.addToggle(toggle => toggle
				.setValue(gh.enabled)
				.onChange(async (value) => {
					gh.enabled = value;
					await this.plugin.saveSettings();
				}));

		new Setting(containerEl)
			.setName('Branch')
			.setDesc('Branch GitHub Pages serves from')
			.addText(text => text
				.setPlaceholder('main')
				.setValue(gh.branch)
				.onChange(async (value) => {
					gh.branch = value.trim() || 'main';
					await this.plugin.saveSettings();
				}));

		new Setting(containerEl)
			.setName('Path')
			.setDesc('Directory in the repo for notes')
			.addText(text => text
				.setPlaceholder('notes')
				.setValue(gh.path)
				.onChange(async (value) => {
					gh.path = value.trim() || 'notes';
					await this.plugin.saveSettings();
				}));

		new Setting(containerEl)
			.setName('Custom domain')
			.setDesc('Only if you pointed a domain at this Pages site')
			.addText(text => text
				.setPlaceholder('notes.example.com')
				.setValue(gh.customDomain || '')
				.onChange(async (value) => {
					gh.customDomain = value.trim();
					await this.plugin.saveSettings();
				}));

		this.addTestConnectionButton(containerEl);
	}

	private renderSupabaseSettings(containerEl: HTMLElement): void {
		new Setting(containerEl).setName('Supabase').setHeading();

		const infoEl = containerEl.createEl('div', { cls: 'setting-item-description cmds-share-provider-info' });
		infoEl.createEl('p', { text: 'Host shared notes on Supabase Storage.' });
		const stepsEl = infoEl.createEl('ol');
		stepsEl.createEl('li', { text: 'Create a Supabase project' });
		stepsEl.createEl('li', { text: 'Create a public storage bucket' });
		stepsEl.createEl('li', { text: 'Copy project URL and anon key from settings' });

		new Setting(containerEl)
			.setName('Enabled')
			.addToggle(toggle => toggle
				.setValue(this.plugin.settings.providers.supabase.enabled)
				.onChange(async (value) => {
					this.plugin.settings.providers.supabase.enabled = value;
					await this.plugin.saveSettings();
				}));

		new Setting(containerEl)
			.setName('Project URL')
			.addText(text => text
				.setPlaceholder('https://xxx.supabase.co')
				.setValue(this.plugin.settings.providers.supabase.projectUrl)
				.onChange(async (value) => {
					this.plugin.settings.providers.supabase.projectUrl = value.trim();
					await this.plugin.saveSettings();
				}));

		new Setting(containerEl)
			.setName('Anon key')
			.addText(text => {
				text.inputEl.type = 'password';
				text
					.setPlaceholder('eyJhbGc...')
					.setValue(this.plugin.settings.providers.supabase.anonKey)
					.onChange(async (value) => {
						this.plugin.settings.providers.supabase.anonKey = value.trim();
						await this.plugin.saveSettings();
					});
			});

		new Setting(containerEl)
			.setName('Bucket')
			.setDesc('Storage bucket name')
			.addText(text => text
				.setPlaceholder('shared-notes')
				.setValue(this.plugin.settings.providers.supabase.bucket)
				.onChange(async (value) => {
					this.plugin.settings.providers.supabase.bucket = value.trim() || 'shared-notes';
					await this.plugin.saveSettings();
				}));

		new Setting(containerEl)
			.setName('Table name')
			.setDesc('Database table for metadata (optional)')
			.addText(text => text
				.setPlaceholder('shared_notes')
				.setValue(this.plugin.settings.providers.supabase.tableName)
				.onChange(async (value) => {
					this.plugin.settings.providers.supabase.tableName = value.trim() || 'shared_notes';
					await this.plugin.saveSettings();
				}));

		this.addTestConnectionButton(containerEl);
	}

	private renderConvexSettings(containerEl: HTMLElement): void {
		new Setting(containerEl).setName('Convex').setHeading();

		const infoEl = containerEl.createEl('div', { cls: 'setting-item-description cmds-share-provider-info' });
		infoEl.createEl('p', { text: 'Host shared notes on Convex serverless backend.' });

		new Setting(containerEl)
			.setName('Enabled')
			.addToggle(toggle => toggle
				.setValue(this.plugin.settings.providers.convex.enabled)
				.onChange(async (value) => {
					this.plugin.settings.providers.convex.enabled = value;
					await this.plugin.saveSettings();
				}));

		new Setting(containerEl)
			.setName('Deployment URL')
			.addText(text => text
				.setPlaceholder('https://xxx.convex.cloud')
				.setValue(this.plugin.settings.providers.convex.deploymentUrl)
				.onChange(async (value) => {
					this.plugin.settings.providers.convex.deploymentUrl = value.trim();
					await this.plugin.saveSettings();
				}));

		new Setting(containerEl)
			.setName('Public URL')
			.setDesc('Public URL for accessing shared notes')
			.addText(text => text
				.setPlaceholder('https://notes.example.com')
				.setValue(this.plugin.settings.providers.convex.publicUrl)
				.onChange(async (value) => {
					this.plugin.settings.providers.convex.publicUrl = value.trim();
					await this.plugin.saveSettings();
				}));

		this.addTestConnectionButton(containerEl);
	}

	private addTestConnectionButton(containerEl: HTMLElement): void {
		new Setting(containerEl)
			.setName('Test connection')
			.setDesc('Verify provider configuration')
			.addButton(button => button
				.setButtonText('Test')
				.onClick(async () => {
					const connected = await this.plugin.api.testConnection();
					if (connected) {
						new Notice('✓ Connection successful');
					} else {
						new Notice('✗ Connection failed. Check your settings.');
					}
				}));
	}
}
