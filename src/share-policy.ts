import { CMDSShareSettings, SharedNote, SUPPORTED_PROVIDERS } from './types';
import type { RemoteNoteMeta } from './providers';

export function isStoredShare(path: string, value: unknown): value is SharedNote {
	if (!value || typeof value !== 'object') return false;
	const n = value as Partial<SharedNote>;
	return !!path && n.filePath === path && typeof n.title === 'string'
		&& typeof n.url === 'string' && !!n.url && typeof n.shortId === 'string' && !!n.shortId
		&& !!n.provider && SUPPORTED_PROVIDERS.includes(n.provider)
		&& typeof n.encrypted === 'boolean' && Number.isFinite(n.updatedAt)
		&& (n.expiresAt == null || Number.isFinite(n.expiresAt))
		&& (n.baseViews == null || Array.isArray(n.baseViews));
}

export interface ShareDefaults {
	encrypted: boolean;
	expiresAt?: number;
	warnings: string[];
}

/** No remote argument for static hosts. Null means the registry could not verify the share. */
export function shareDefaults(settings: CMDSShareSettings, fm?: Record<string, unknown>,
	note?: SharedNote, remote?: RemoteNoteMeta | null): ShareDefaults {
	const flag = fm?.[settings.encryptedField];
	const mode = settings.encryptionMode;
	const warnings: string[] = [];
	const encrypted = mode === 'always' || (mode === 'auto' && flag === true)
		|| !!(note && (note.encrypted || remote?.encrypted || flag === true || note.url.includes('#')));
	if (!note) return { encrypted, warnings };

	if (remote === null) warnings.push('The server record could not be verified.');
	if (remote && (remote.encrypted !== note.encrypted || remote.expiresAt !== note.expiresAt)) {
		warnings.push(`Server: ${remote.encrypted ? 'encrypted' : 'not encrypted'}, ${remote.expiresAt ? 'expires ' + new Date(remote.expiresAt).toLocaleString() : 'no expiration'}.`);
	}
	if ((typeof flag === 'boolean' && flag !== note.encrypted) || note.url.includes('#') !== note.encrypted) {
		warnings.push('Encryption information differs between the note and the saved link.');
	}
	if ((mode === 'never' && encrypted) || (mode === 'always' && !note.encrypted)) {
		warnings.push('The encryption default conflicts with this share.');
	}
	const raw = fm?.[settings.expiresField];
	const date = typeof raw === 'string' ? Date.parse(raw) : NaN;
	if (raw != null && date !== note.expiresAt) warnings.push('The note and saved expiration differ.');
	// Never extend a deadline implicitly, even when records disagree.
	const deadlines = [note.expiresAt, remote?.expiresAt, date].filter((t): t is number => typeof t === 'number' && Number.isFinite(t));
	const expiresAt = deadlines.length ? Math.min(...deadlines) : undefined;
	if (note.revoked || remote?.revoked || note.status !== 'published' || (expiresAt != null && expiresAt <= Date.now())) {
		warnings.push('Sharing again can reactivate a revoked or expired link.');
	}
	return { encrypted, expiresAt, warnings };
}

export function protectionWarning(defaults: ShareDefaults, encrypted: boolean, expiration: string): string {
	const reasons = [...defaults.warnings];
	if (defaults.encrypted && !encrypted) reasons.push('The updated page will not be encrypted.');
	if (defaults.expiresAt != null && expiration !== 'keep') reasons.push('This replaces or removes the previous deadline.');
	return reasons.join(' ');
}
