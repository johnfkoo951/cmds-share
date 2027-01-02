import {
	Plugin,
	Notice,
	TFile,
} from 'obsidian';
import {
	CMDSShareSettings,
	DEFAULT_SETTINGS,
	SharedNote,
	CMS_VIEW_TYPE,
} from './types';
import { splitNote } from './properties';
import { ShareApiService } from './api';
import { isStoredShare, shareDefaults } from './share-policy';
import { RemoteNoteMeta } from './providers';
import { CMDSShareSettingTab } from './settings';
import { CMSView } from './cms';
import { ShareOptionsModal, ConfirmDeleteModal, SharedNotesModal, BaseViewChoice } from './modals';
import { generateShortId, sha256 } from './crypto';
import { detectShareKind, displayBasename, listBaseViews, registerBaseSnapshotView } from './renderers';
import { refreshLinkFieldActions, registerLinkFieldActions, registerViewShareActions } from './property-actions';
import { ThemeSnapshotStore } from './theme-snapshot';

interface SavedData {
	settings?: Partial<CMDSShareSettings>;
	sharedNotes?: Record<string, unknown>;
	providers?: unknown;
}

export default class CMDSSharePlugin extends Plugin {
	settings: CMDSShareSettings;
	api: ShareApiService;
	themeStore: ThemeSnapshotStore;
	private sharedNotes = new Map<string, SharedNote>();
	readonly incompleteShares = new Map<string, unknown>();

	async onload(): Promise<void> {
		await this.loadSettings();
		this.themeStore = new ThemeSnapshotStore(this.app, this);
		this.api = new ShareApiService(this.settings, this.themeStore);

		this.registerView(CMS_VIEW_TYPE, (leaf) => new CMSView(leaf, this));
		registerBaseSnapshotView(this);

		this.addCommand({
			id: 'share-note',
			name: 'Share current note to web',
			checkCallback: (checking: boolean) => {
				const file = this.app.workspace.getActiveFile();
				if (file && detectShareKind(file, this.app)) {
					if (!checking) {
						void this.shareNote(file);
					}
					return true;
				}
				return false;
			},
		});

		this.addCommand({
			id: 'delete-shared-note',
			name: 'Delete shared note from server',
			checkCallback: (checking: boolean) => {
				const file = this.app.workspace.getActiveFile();
				if (file && this.isNoteShared(file.path)) {
					if (!checking) {
						void this.deleteCurrentSharedNote(file);
					}
					return true;
				}
				return false;
			},
		});

		this.addCommand({
			id: 'copy-share-link',
			name: 'Copy share link of current note',
			checkCallback: (checking: boolean) => {
				const file = this.app.workspace.getActiveFile();
				if (file && this.isNoteShared(file.path)) {
					if (!checking) {
						this.copyShareLink(file);
					}
					return true;
				}
				return false;
			},
		});

		this.addCommand({
			id: 'open-cms',
			name: 'Open CMS dashboard',
			callback: () => {
				void this.openCMS();
			},
		});

		this.addCommand({
			id: 'browse-shared-notes',
			name: 'Browse all shared notes',
			callback: () => {
				this.browseSharedNotes();
			},
		});

		this.addSettingTab(new CMDSShareSettingTab(this.app, this));

		// the share checkbox in frontmatter is a control, not just a record:
		// unchecking it takes the page down, re-checking restores a revoked one
		this.registerEvent(
			this.app.metadataCache.on('changed', (file) => { void this.onShareFieldChanged(file); })
		);
		registerLinkFieldActions(this);
		registerViewShareActions(this);

		// shares are keyed by path — follow renames/moves so links stay attached
		this.registerEvent(this.app.vault.on('rename', (file, oldPath) => {
			const note = this.sharedNotes.get(oldPath);
			if (!(file instanceof TFile)) return;
			if (this.incompleteShares.has(file.path) || this.sharedNotes.has(file.path)) return;
			if (this.incompleteShares.has(oldPath)) {
				this.incompleteShares.set(file.path, this.incompleteShares.get(oldPath));
				this.incompleteShares.delete(oldPath);
				void this.saveSharedNotes();
				return;
			}
			if (!note) return;
			this.sharedNotes.delete(oldPath);
			note.filePath = file.path;
			this.sharedNotes.set(file.path, note);
			void this.saveSharedNotes();
			refreshLinkFieldActions(this);
		}));

		this.addRibbonIcon('share-2', 'CMDS Share', () => {
			const file = this.app.workspace.getActiveFile();
			if (file && detectShareKind(file, this.app)) {
				void this.shareNote(file);
			} else {
				void this.openCMS();
			}
		});

		this.registerEvent(
			this.app.workspace.on('file-menu', (menu, file) => {
				if (file instanceof TFile && detectShareKind(file, this.app)) {
					menu.addItem((item) => {
						item
							.setTitle('Share to web')
							.setIcon('share-2')
							.onClick(() => { void this.shareNote(file); });
					});

					if (this.isNoteShared(file.path)) {
						menu.addItem((item) => {
							item
								.setTitle('Copy share link')
								.setIcon('link')
								.onClick(() => this.copyShareLink(file));
						});
					}
				}
			})
		);
	}

	onunload(): void {}

	async loadSettings(): Promise<void> {
		const data = (await this.loadData()) as SavedData | null;
		// Load before any settings migration writes the combined data file.
		for (const [path, value] of Object.entries(data?.sharedNotes ?? {})) {
			if (isStoredShare(path, value)) this.sharedNotes.set(path, value);
			else this.incompleteShares.set(path, value);
		}
		const saved: Partial<CMDSShareSettings> = data?.settings || (data as Partial<CMDSShareSettings> | null) || {};
		this.settings = Object.assign({}, DEFAULT_SETTINGS, saved);
		// deep-merge provider configs so new default fields survive old data.json files
		this.settings.providers = { ...DEFAULT_SETTINGS.providers };
		const savedProviders = (saved.providers ?? {}) as Partial<Record<keyof typeof DEFAULT_SETTINGS.providers, object>>;
		const mergedProviders = this.settings.providers as unknown as Record<string, object>;
		for (const key of Object.keys(DEFAULT_SETTINGS.providers) as (keyof typeof DEFAULT_SETTINGS.providers)[]) {
			mergedProviders[key] = Object.assign(
				{},
				DEFAULT_SETTINGS.providers[key],
				savedProviders[key]
			);
		}
		// old data.json files carry empty-string URLs for the cloud slot — treat as unset
		if (!this.settings.providers.cloud.apiUrl) {
			this.settings.providers.cloud.apiUrl = DEFAULT_SETTINGS.providers.cloud.apiUrl;
		}
		if (!this.settings.providers.cloud.publicUrl) {
			this.settings.providers.cloud.publicUrl = this.settings.providers.cloud.apiUrl;
		}

		let dirty = false;
		if (!this.settings.uid) {
			this.settings.uid = generateShortId(16);
			dirty = true;
		}
		if (!this.settings.vaultId) {
			this.settings.vaultId = await this.computeVaultId();
			dirty = true;
		}
		if (!this.settings.vaultName) {
			this.settings.vaultName = this.app.vault.getName();
			dirty = true;
		}
		if (dirty) await this.saveSettings();
	}

	private async computeVaultId(): Promise<string> {
		const adapter = this.app.vault.adapter as { basePath?: string; getBasePath?: () => string };
		const basePath: string = adapter.basePath
			|| adapter.getBasePath?.()
			|| this.app.vault.getName();
		const hash = await sha256(`cmds-share:${basePath}`);
		return hash.slice(0, 16);
	}

	async saveSettings(): Promise<void> {
		await this.saveSharedNotes();
		if (this.api) {
			this.api.updateSettings(this.settings);
		}
	}

	private async saveSharedNotes(): Promise<void> {
		await this.saveData({
			settings: this.settings,
			sharedNotes: Object.fromEntries([...this.incompleteShares, ...this.sharedNotes]),
		});
	}

	async shareNote(file: TFile): Promise<void> {
		const existing = this.sharedNotes.get(file.path);
		if (this.incompleteShares.has(file.path)) {
			new Notice('Incomplete share record. Check the dashboard before sharing this file again.');
			return;
		}
		const provider = this.api.getActiveProvider();
		if (existing && (existing.provider !== this.settings.activeProvider || !provider
			|| provider.getPublicUrl(`${existing.shortId}.html`) !== existing.url.split('#')[0])) {
			new Notice('Switch back to the original publishing destination to update this link.');
			return;
		}
		const remote = existing && provider?.list
			? (await this.api.listRemoteNotes())?.find(r => r.shortId === existing.shortId) ?? null
			: undefined;
		const modified = file.stat.mtime;
		const fm = this.app.metadataCache.getFileCache(file)?.frontmatter;
		const defaults = shareDefaults(this.settings, fm, existing, remote);
		let baseViews: BaseViewChoice | undefined;
		if (detectShareKind(file, this.app) === 'base') {
			const names = await listBaseViews(this.app, file);
			const all = names.map((_, i) => i);
			const previous = existing?.baseViews?.filter(i => i < names.length);
			baseViews = { names, selected: previous?.length ? previous : all };
		}
		const modal = new ShareOptionsModal(this.app, this.settings, defaults, !!existing, baseViews);
		modal.open();
		const response = await modal.getResponse();

		if (response.action === 'cancel') {
			return;
		}

		const content = await this.app.vault.read(file);
		if (modified !== file.stat.mtime || provider !== this.api.getActiveProvider() || existing !== this.sharedNotes.get(file.path)) {
			new Notice('The file or sharing settings changed. Reopen the share window.');
			return;
		}
		let title: string;
		try { title = this.extractTitle(file, content); }
		catch { new Notice('Check the YAML block before sharing.'); return; }

		const reuseShortId = existing?.shortId;
		const expiresAt = response.expiration === 'keep' ? defaults.expiresAt : this.calculateExpiration(response.expiration);
		if (response.expiration && (!expiresAt || expiresAt <= Date.now())) {
			new Notice('Choose a valid expiration before sharing.');
			return;
		}

		new Notice(`Sharing: ${title}...`);
		const result = await this.api.shareNote(file, content, title, this.app, reuseShortId, {
			encrypted: response.encrypted,
			confirmedPlaintext: defaults.encrypted && !response.encrypted,
			expiresAt,
			baseViews: response.baseViews,
		});

		if (!result.success) {
			new Notice(`Failed to share: ${result.error}`);
			return;
		}

		const now = Date.now();
		const sharedNote: SharedNote = {
			id: existing?.id || result.shortId || generateShortId(8),
			filePath: file.path,
			url: result.url || '',
			shortId: result.shortId || existing?.shortId || '',
			title,
			status: 'published',
			encrypted: result.encrypted ?? response.encrypted,
			provider: this.settings.activeProvider,
			kind: result.kind,
			vaultId: this.settings.vaultId,
			vaultName: this.settings.vaultName,
			createdAt: existing?.createdAt ?? now,
			updatedAt: now,
			expiresAt,
			baseViews: result.kind === 'base' ? response.baseViews : undefined,
		};

		this.sharedNotes.set(file.path, sharedNote);
		const failures: string[] = [];
		try { await this.saveSharedNotes(); } catch { failures.push('share history'); }
		try { await this.updateFrontmatter(file, sharedNote); } catch { failures.push('note properties'); }
		refreshLinkFieldActions(this);
		try { await navigator.clipboard.writeText(sharedNote.url); } catch { failures.push('clipboard'); }
		if (failures.length) {
			new Notice(`Published, but could not update: ${failures.join(', ')}. Copy the new link from the dashboard before closing the app.`, 15000);
			return;
		}
		// say when a share will die — silent expiry surprised us once already
		const expiryNote = expiresAt ? ` · expires ${new Date(expiresAt).toLocaleString()}` : '';
		// GitHub Pages rebuilds the site on every push — a fresh link 404s for ~1 min
		const pagesNote = this.settings.activeProvider === 'github' ? ' · GitHub Pages is building, ~1 min' : '';
		const shareUrl = result.url || '';
		new Notice(createFragment(frag => {
			frag.appendText((existing ? 'Re-shared! URL copied' : 'Shared! URL copied') + expiryNote + pagesNote);
			frag.createEl('br');
			frag.createEl('a', { text: shareUrl, href: shareUrl, cls: 'cmds-share-notice-link' });
		}), 8000);
		if (pagesNote) {
			void this.api.waitForGitHubPages(now).then(live => {
				new Notice(live ? `Live: ${title}` : `GitHub Pages build not confirmed for ${title} — check the repo's Pages settings`, 6000);
			});
		}
	}

	async deleteSharedNote(note: SharedNote): Promise<boolean> {
		const success = await this.api.deleteNote(note);

		if (success) {
			this.sharedNotes.delete(note.filePath);
			await this.saveSharedNotes();
			refreshLinkFieldActions(this);

			const file = this.app.vault.getAbstractFileByPath(note.filePath);
			if (file instanceof TFile) {
				await this.removeFrontmatter(file);
			}
		}

		return success;
	}

	private async deleteCurrentSharedNote(file: TFile): Promise<void> {
		const note = this.sharedNotes.get(file.path);
		if (!note) {
			new Notice('Note is not shared');
			return;
		}

		const modal = new ConfirmDeleteModal(this.app, note);
		modal.open();
		const confirmed = await modal.getResult();

		if (!confirmed) {
			return;
		}

		const success = await this.deleteSharedNote(note);
		if (success) {
			new Notice('Shared note deleted');
		} else {
			new Notice('Failed to delete shared note');
		}
	}

	private copyShareLink(file: TFile): void {
		const note = this.sharedNotes.get(file.path);
		if (!note) {
			new Notice('Note is not shared');
			return;
		}

		navigator.clipboard.writeText(note.url).then(
			() => new Notice('Share link copied to clipboard'),
			() => new Notice('Could not copy the share link'),
		);
	}

	private browseSharedNotes(): void {
		const notes = Array.from(this.sharedNotes.values());
		if (notes.length === 0) {
			new Notice('No shared notes yet');
			return;
		}

		const modal = new SharedNotesModal(this.app, notes, (note) => {
			const file = this.app.vault.getAbstractFileByPath(note.filePath);
			if (file instanceof TFile) {
				void this.app.workspace.getLeaf().openFile(file);
			}
		});
		modal.open();
	}

	async openCMS(): Promise<void> {
		const existing = this.app.workspace.getLeavesOfType(CMS_VIEW_TYPE);
		if (existing.length > 0) {
			await this.app.workspace.revealLeaf(existing[0]);
			return;
		}

		const leaf = this.app.workspace.getRightLeaf(false);
		if (leaf) {
			await leaf.setViewState({
				type: CMS_VIEW_TYPE,
				active: true,
			});
			await this.app.workspace.revealLeaf(leaf);
		}
	}

	getSharedNotes(): SharedNote[] {
		return Array.from(this.sharedNotes.values());
	}

	/**
	 * Pull the server-side registry (CMDSPACE provider) and merge view counts /
	 * revocation / expiry status into local records. Returns the remote list so
	 * the CMS can surface orphans, or null when the provider can't list.
	 */
	async reconcileSharedNotes(): Promise<RemoteNoteMeta[] | null> {
		const remote = await this.api.listRemoteNotes();
		if (!remote) return null;

		const byShortId = new Map(remote.map(r => [r.shortId, r]));
		let dirty = false;

		for (const note of this.sharedNotes.values()) {
			if (note.provider !== this.settings.activeProvider) continue;
			const r = byShortId.get(note.shortId);
			if (!r) continue;

			const status: SharedNote['status'] = r.revoked
				? 'archived'
				: r.expiresAt && r.expiresAt < Date.now()
					? 'expired'
					: 'published';

			if (note.viewCount !== r.viewCount || note.revoked !== r.revoked || note.status !== status) {
				note.viewCount = r.viewCount;
				note.revoked = r.revoked;
				note.status = status;
				dirty = true;
			}
		}

		if (dirty) await this.saveSharedNotes();
		return remote;
	}

	async revokeSharedNote(note: SharedNote, revoked: boolean): Promise<boolean> {
		if (note.provider !== this.settings.activeProvider) return false;
		const success = await this.api.revokeNote(note.shortId, revoked);
		if (success) {
			note.revoked = revoked;
			note.status = revoked ? 'archived' : 'published';
			this.sharedNotes.set(note.filePath, note);
			await this.saveSharedNotes();
		}
		return success;
	}

	isNoteShared(filePath: string): boolean {
		return this.sharedNotes.has(filePath);
	}

	private extractTitle(file: TFile, content: string): string {
		const fm = this.app.metadataCache.getFileCache(file)?.frontmatter;
		const kind = detectShareKind(file, this.app);

		switch (this.settings.titleSource) {
			case 'h1': {
				// a drawing's markdown holds element text, not a document heading
				if (kind !== 'note') break;
				const h1Match = splitNote(content).body.match(/^#\s+(.+)$/m);
				if (h1Match) return h1Match[1].trim();
				break;
			}
			case 'alias': {
				const aliases: unknown = fm?.aliases ?? fm?.alias;
				const first: unknown = Array.isArray(aliases) ? aliases[0] : aliases;
				if (first && typeof first === 'string' && first.trim()) return first.trim();
				break;
			}
			case 'frontmatter': {
				if (fm?.title && typeof fm.title === 'string' && fm.title.trim()) return fm.title.trim();
				break;
			}
		}

		return displayBasename(file);
	}

	private calculateExpiration(expiration: string): number | undefined {
		if (!expiration) return undefined;

		const now = Date.now();
		const durations: Record<string, number> = {
			'1 hour': 60 * 60 * 1000,
			'1 day': 24 * 60 * 60 * 1000,
			'7 days': 7 * 24 * 60 * 60 * 1000,
			'30 days': 30 * 24 * 60 * 60 * 1000,
			'90 days': 90 * 24 * 60 * 60 * 1000,
		};

		const duration = durations[expiration];
		return duration ? now + duration : undefined;
	}

	/** Paths with a share-field reaction in flight — metadata fires on every keystroke. */
	private shareFieldBusy = new Set<string>();

	private async onShareFieldChanged(file: TFile): Promise<void> {
		const note = this.sharedNotes.get(file.path);
		if (!note || this.shareFieldBusy.has(file.path)) return;
		const value: unknown = this.app.metadataCache.getFileCache(file)?.frontmatter?.[this.settings.shareField];
		// only an explicit true/false is a decision — a missing field is not
		if (typeof value !== 'boolean') return;
		if (value === !note.revoked) return; // already in that state
		await this.setShareState(file, value);
	}

	getSharedNote(filePath: string): SharedNote | undefined {
		return this.sharedNotes.get(filePath);
	}

	/**
	 * Take a share down (false) or bring a revoked one back (true). Servers
	 * that can revoke do so reversibly; file-hosting backends can only delete,
	 * which needs explicit confirmation. The frontmatter checkbox always ends
	 * up matching the real state.
	 */
	async setShareState(file: TFile, shared: boolean): Promise<void> {
		const note = this.sharedNotes.get(file.path);
		if (!note || this.shareFieldBusy.has(file.path)) return;
		// revoke calls go to the active provider, so only use it for notes shared there
		const canRevoke = note.provider === this.settings.activeProvider && !!this.api.getActiveProvider()?.revoke;

		this.shareFieldBusy.add(file.path);
		try {
			if (!shared && !note.revoked) {
				if (canRevoke) {
					const ok = await this.revokeSharedNote(note, true);
					new Notice(ok ? `Unshared: ${note.title} (re-check "${this.settings.shareField}" to restore)` : `Failed to unshare ${note.title}`);
					await this.setShareField(file, !ok);
					return;
				}
				const modal = new ConfirmDeleteModal(this.app, note);
				modal.open();
				if (await modal.getResult()) {
					const ok = await this.deleteSharedNote(note);
					new Notice(ok ? `Deleted: ${note.title}` : `Failed to delete ${note.title}`);
					if (!ok) await this.setShareField(file, true);
				} else {
					await this.setShareField(file, true);
				}
			} else if (shared && note.revoked) {
				if (!canRevoke) {
					new Notice('Restore is only available on the provider this note was shared to');
					await this.setShareField(file, false);
					return;
				}
				const ok = await this.revokeSharedNote(note, false);
				new Notice(ok ? `Restored: ${note.title}` : `Failed to restore ${note.title}`);
				await this.setShareField(file, ok);
			}
		} finally {
			this.shareFieldBusy.delete(file.path);
			this.refreshCMS();
			refreshLinkFieldActions(this);
		}
	}

	private async setShareField(file: TFile, value: boolean): Promise<void> {
		if (!this.hasFrontmatter(file)) return;
		const current: unknown = this.app.metadataCache.getFileCache(file)?.frontmatter?.[this.settings.shareField];
		if (current === value) return;
		await this.app.fileManager.processFrontMatter(file, (frontmatter: Record<string, unknown>) => {
			frontmatter[this.settings.shareField] = value;
		});
	}

	private refreshCMS(): void {
		for (const leaf of this.app.workspace.getLeavesOfType(CMS_VIEW_TYPE)) {
			if (leaf.view instanceof CMSView) void leaf.view.render();
		}
	}

	/** Only markdown has frontmatter — .base is YAML, .canvas is JSON; writing either corrupts it. */
	private hasFrontmatter(file: TFile): boolean {
		return file.extension.toLowerCase() === 'md';
	}

	private async updateFrontmatter(file: TFile, note: SharedNote): Promise<void> {
		if (!this.hasFrontmatter(file)) return;
		await this.app.fileManager.processFrontMatter(file, (frontmatter: Record<string, unknown>) => {
			frontmatter[this.settings.shareField] = true;
			frontmatter[this.settings.linkField] = note.url;
			
			if (note.encrypted) {
				frontmatter[this.settings.encryptedField] = true;
			} else {
				delete frontmatter[this.settings.encryptedField];
			}
			
			if (note.expiresAt) {
				frontmatter[this.settings.expiresField] = new Date(note.expiresAt).toISOString();
			} else {
				delete frontmatter[this.settings.expiresField];
			}
		});
	}

	private async removeFrontmatter(file: TFile): Promise<void> {
		if (!this.hasFrontmatter(file)) return;
		await this.app.fileManager.processFrontMatter(file, (frontmatter: Record<string, unknown>) => {
			delete frontmatter[this.settings.shareField];
			delete frontmatter[this.settings.linkField];
			delete frontmatter[this.settings.encryptedField];
			delete frontmatter[this.settings.expiresField];
		});
	}
}
