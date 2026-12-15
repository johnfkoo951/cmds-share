import {
	App,
	Modal,
	Setting,
	FuzzySuggestModal,
} from 'obsidian';
import { CMDSShareSettings, SharedNote, EXPIRATION_OPTIONS, PROVIDER_DISPLAY_NAMES } from './types';
import { ShareDefaults, protectionWarning } from './share-policy';

export interface ShareOptionsResponse {
	action: 'share' | 'cancel';
	encrypted: boolean;
	expiration: string;
	/** Bases: indexes of the views to publish. */
	baseViews?: number[];
}

/** A base's views, offered as checkboxes so private views stay out of a share. */
export interface BaseViewChoice {
	names: string[];
	selected: number[];
}

export class ShareOptionsModal extends Modal {
	private settings: CMDSShareSettings;
	private response: Partial<ShareOptionsResponse> = {};
	private resolvePromise?: (value: ShareOptionsResponse) => void;

	private baseViews?: BaseViewChoice;
	private shareBtn?: HTMLButtonElement;

	constructor(app: App, settings: CMDSShareSettings, private defaults: ShareDefaults, private updating: boolean, baseViews?: BaseViewChoice) {
		super(app);
		this.settings = settings;
		this.baseViews = baseViews;
		if (baseViews) this.response.baseViews = [...baseViews.selected];
		this.response.encrypted = defaults.encrypted;
		this.response.expiration = updating ? (defaults.expiresAt != null ? 'keep' : '') : settings.defaultExpiration;
	}

	onOpen(): void {
		const { contentEl } = this;
		contentEl.empty();
		contentEl.addClass('cmds-share-options-modal');

		contentEl.createEl('h2', { text: this.updating ? 'Update shared page' : 'Share note' });

		const providerName = PROVIDER_DISPLAY_NAMES[this.settings.activeProvider];
		contentEl.createEl('p', { 
			text: `Sharing to: ${providerName}`,
			cls: 'cmds-share-provider-info'
		});

		new Setting(contentEl)
			.setName('Encrypt note')
			.setDesc('Encrypt the body and Markdown, not the title or separate assets. Each encrypted update needs a new full link.')
			.addToggle(toggle => toggle
				.setValue(this.response.encrypted || false)
				.onChange(value => {
					this.response.encrypted = value;
					refreshWarning();
				}));

		const serverExpiry = this.settings.activeProvider === 'cloud' || this.settings.activeProvider === 'convex';
		new Setting(contentEl)
			.setName('Expiration')
			.setDesc(serverExpiry
				? 'The server controls access after expiration.'
				: 'The page hides its content after this time. The file itself stays in your repo/storage — delete the share to remove it.')
			.addDropdown(dropdown => {
				if (this.defaults.expiresAt != null) {
					dropdown.addOption('keep', `Keep: ${new Date(this.defaults.expiresAt).toLocaleString()}`);
				}
				for (const opt of EXPIRATION_OPTIONS) dropdown.addOption(opt.value, opt.label);
				dropdown.setValue(this.response.expiration ?? '').onChange(value => {
					this.response.expiration = value;
					refreshWarning();
				});
			});

		const warning = contentEl.createDiv({ cls: 'cmds-share-warning' });
		const confirmation = new Setting(contentEl).setName('I understand and want to publish with these settings');
		const check = confirmation.controlEl.createEl('input', { type: 'checkbox' });
		check.setAttr('aria-label', 'Confirm sharing changes');
		const refreshButton = () => {
			if (this.shareBtn) this.shareBtn.disabled = (!!this.baseViews?.names.length && this.response.baseViews?.length === 0)
				|| (!confirmation.settingEl.hidden && !check.checked)
				|| (this.response.expiration === 'keep' && (this.defaults.expiresAt ?? 0) <= Date.now());
		};
		const refreshWarning = () => {
			const message = protectionWarning(this.defaults, !!this.response.encrypted, this.response.expiration ?? '');
			const expired = this.response.expiration === 'keep' && (this.defaults.expiresAt ?? 0) <= Date.now();
			warning.setText(expired ? `${message} Choose a new expiration to continue.` : message);
			warning.hidden = !message && !expired;
			confirmation.settingEl.hidden = !message || expired;
			check.checked = false;
			refreshButton();
		};
		check.addEventListener('change', refreshButton);

		if (this.baseViews && this.baseViews.names.length > 1) {
			new Setting(contentEl)
				.setName('Views to publish')
				.setDesc('Every row a published view matches becomes public. Leave out views meant for you only.')
				.setHeading();
			this.baseViews.names.forEach((name, i) => {
				new Setting(contentEl)
					.setName(name)
					.setClass('cmds-share-view-pick')
					.addToggle(toggle => toggle
						.setValue(this.response.baseViews?.includes(i) ?? true)
						.onChange(value => {
							const set = new Set(this.response.baseViews ?? []);
							if (value) set.add(i); else set.delete(i);
							this.response.baseViews = [...set].sort((a, b) => a - b);
							refreshButton();
						}));
			});
		}

		const buttonContainer = contentEl.createDiv({ cls: 'cmds-share-buttons' });

		buttonContainer.createEl('button', { text: 'Cancel' })
			.addEventListener('click', () => {
				this.response.action = 'cancel';
				this.close();
			});

		const shareBtn = buttonContainer.createEl('button', { text: 'Share', cls: 'mod-cta' });
		this.shareBtn = shareBtn;
		refreshWarning();
		shareBtn.addEventListener('click', () => {
			this.response.action = 'share';
			this.close();
		});
	}

	onClose(): void {
		if (this.resolvePromise) {
			this.resolvePromise({
				action: this.response.action ?? 'cancel',
				encrypted: this.response.encrypted ?? false,
				expiration: this.response.expiration ?? '',
				baseViews: this.response.baseViews,
			});
		}
	}

	getResponse(): Promise<ShareOptionsResponse> {
		return new Promise(resolve => {
			this.resolvePromise = resolve;
		});
	}
}

export class SharedNotesModal extends FuzzySuggestModal<SharedNote> {
	private notes: SharedNote[];
	private onSelect: (note: SharedNote) => void;

	constructor(app: App, notes: SharedNote[], onSelect: (note: SharedNote) => void) {
		super(app);
		this.notes = notes;
		this.onSelect = onSelect;
		this.setPlaceholder('Search shared notes...');
	}

	getItems(): SharedNote[] {
		return this.notes;
	}

	getItemText(note: SharedNote): string {
		return `${note.title} (${note.filePath})`;
	}

	onChooseItem(note: SharedNote): void {
		this.onSelect(note);
	}

	renderSuggestion(match: { item: SharedNote }, el: HTMLElement): void {
		const note = match.item;
		const container = el.createDiv({ cls: 'cmds-share-suggestion' });

		const titleDiv = container.createDiv({ cls: 'cmds-share-suggestion-title' });
		titleDiv.createSpan({ text: note.title });
		if (note.encrypted) {
			titleDiv.createSpan({ text: ' 🔒', cls: 'cmds-share-encrypted-icon' });
		}

		const metaDiv = container.createDiv({ cls: 'cmds-share-suggestion-meta' });
		metaDiv.createSpan({ text: PROVIDER_DISPLAY_NAMES[note.provider] });
		metaDiv.createSpan({ text: ' • ' });
		metaDiv.createSpan({ text: this.formatDate(note.updatedAt) });
		if (note.viewCount !== undefined) {
			metaDiv.createSpan({ text: ` • ${note.viewCount} views` });
		}
	}

	private formatDate(timestamp: number): string {
		return new Date(timestamp).toLocaleDateString();
	}
}

export class ConfirmDeleteModal extends Modal {
	private note: SharedNote;
	private resolvePromise?: (confirmed: boolean) => void;

	constructor(app: App, note: SharedNote) {
		super(app);
		this.note = note;
	}

	onOpen(): void {
		const { contentEl } = this;
		contentEl.empty();
		contentEl.addClass('cmds-share-confirm-modal');

		contentEl.createEl('h2', { text: 'Delete Shared Note' });
		contentEl.createEl('p', { 
			text: `Are you sure you want to delete "${this.note.title}" from the server?`
		});
		contentEl.createEl('p', {
			text: 'This will make the shared link inaccessible.',
			cls: 'cmds-share-warning'
		});

		const buttonContainer = contentEl.createDiv({ cls: 'cmds-share-buttons' });

		buttonContainer.createEl('button', { text: 'Cancel' })
			.addEventListener('click', () => {
				this.resolvePromise?.(false);
				this.close();
			});

		const deleteBtn = buttonContainer.createEl('button', { text: 'Delete', cls: 'mod-warning' });
		deleteBtn.addEventListener('click', () => {
			this.resolvePromise?.(true);
			this.close();
		});
	}

	onClose(): void {
		if (this.resolvePromise) {
			this.resolvePromise(false);
		}
	}

	getResult(): Promise<boolean> {
		return new Promise(resolve => {
			this.resolvePromise = resolve;
		});
	}
}
