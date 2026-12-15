# CMDS Share user guide
Publish a note as a readable web page, then manage it according to the capabilities of the host you chose.

## Status and prerequisites
This guide covers **2.5.7**. Manual installation requires `main.js`, `manifest.json`, and `styles.css`.
- Obsidian **1.7.2+**. The manifest allows desktop and mobile; this documentation pass did not run a mobile acceptance test.
- Internet access and an account/token for your selected host. The default is **GitHub Pages**, not the managed CMDSPACE server.
- Permission to publish the note, its original Markdown, images, metadata, and theme assets. Prepare a separate non-sensitive example first.
- The plugin is MIT-licensed. Hosting plans, quotas, storage and traffic costs are separate and may change.

## Install
Use **Settings → Community plugins → Browse → CMDS Share → Install → Enable**. Review Obsidian's community-plugin notice first.
Alternatively, download the three files from [latest release](https://github.com/johnfkoo951/cmds-share/releases/latest), place them in `<vault>/.obsidian/plugins/cmds-share/`, reload Obsidian, and enable the plugin. Keep an existing `data.json` private and intact.

## Choose the host before sharing
A backend is the service that receives and serves your published note. Selecting a backend does not create an account or guarantee its optional capabilities.

| Provider | What you supply | Registry / view counts / revoke | Server-enforced expiry | Web dashboard |
|---|---|---|---|---|
| GitHub Pages (default) | Your GitHub token and repository | No | No | No |
| CMDSPACE | Invite token for the managed instance, or your own compatible server | Yes | Yes | Yes |
| Synology NAS | WebDAV credentials and a public serving URL | No | No | No |
| Supabase | Your project URL, anon key and public bucket/policies | No | No | No |
| Convex | Your deployed compatible backend and URLs | No governance registry | Yes, in compatible backend | No governance dashboard |

Static-host delete/upload operations are not the same as governance-server revoke/restore. A countdown badge or expiry metadata on a static page is **not access enforcement**. Choose a governance server if you require that behavior; do not promise expiration on GitHub Pages.

## First success: a public GitHub Pages example
**This workflow creates or uses a public repository and publishes content. Do not use a private note as the test.** A public repository can expose files through GitHub even before its Pages site is ready.
1. Create a GitHub personal access token using GitHub's settings. The plugin's simple setup flow documents a classic token with `repo` scope, which is broad: understand its permissions, keep it private, and revoke it if exposed. Fine-grained tokens require the correct repository/Pages permissions and are not a universal drop-in for auto-creation.
2. Open **Settings → CMDS Share**. Confirm **Active provider → GitHub Pages**.
3. Paste the token under **Personal access token** and confirm the **Repository** name (default `obsidian-shared-notes`).
4. Click **Set up repository**. The implementation can create a public repository, add `.nojekyll`, enable Pages, and record the URL. Review the selected owner/repository before doing this.
5. Run **Test connection**. Keep advanced branch/path/domain settings unchanged for the first test.
6. Open a note containing only a sample heading, paragraph, and an image you may publish. Run **Share current note to web**.
7. Review the encryption/expiry options, publish, and open the copied URL. New Pages content waits for GitHub's build; availability is not instant or guaranteed in 30 seconds.
8. Inspect the page's rendered content and **copy/download Markdown** controls in a signed-out browser. Original Markdown is part of the share, not merely an internal editing source.
9. Edit the example, re-share it, and verify the same link now shows the update after the host finishes processing.
A successful upload followed by a temporarily missing Pages page is not automatically a failed upload. Check the repository's Pages deployment before repeatedly publishing.

## Managed or self-hosted governance
The CMDSPACE option points by default to `https://share.cmdspace.work`. It is an **invite-only personal/team instance**, not an open self-service hosting promise. It needs a token and carries no uptime/SLA guarantee. Requests can be made through the [issue tracker](https://github.com/johnfkoo951/cmds-share/issues), without posting a token or private content.
An instance token can list and manage all shares on that instance. Treat it as a team-wide management credential, not an isolated per-note password. Use one instance for one person or a mutually trusting team.
For your own instance, follow [cmds-share-server](https://github.com/johnfkoo951/cmds-share-server), configure the server separately, and enter your **Server URL** and **API token**. The plugin cannot turn a plain bucket into a governance server by changing its URL.
The governance CMS reconciles local records with server registry state, including approximate views, revoked items, and orphaned records. Known preview bots are filtered, but view counts are not an exact count of people.

## Command reference
Open Ctrl/Cmd+P and search by CMDS Share. Some actions appear only when a relevant active/shared note exists.

| Exact command | Result |
|---|---|
| Share current note to web | Render and publish/update the active note; copy its URL |
| Copy share link of current note | Copy the known existing share URL without republishing |
| Delete shared note from server | Delete a shared note through the selected provider; an external write, not a local undo |
| Open CMS dashboard | Open the in-vault management view, not a promise of server features on every host |
| Browse all shared notes | Browse shares known to the plugin |

Use the CMS to inspect, re-share, or delete entries. Governance-host revocation keeps the stored file but serves a tombstone (HTTP 410), whereas deletion removes the registry entry and stored note. Restore is governance-specific. Neither revocation nor deletion can retrieve copies already downloaded by recipients or purge every cache/history.

## Before updating a share
For new shares, **Auto** follows the note's encryption flag. Updates keep protection and the absolute deadline instead of restarting a timer. If records conflict, encryption and the earlier deadline take precedence. Choose a new expiration explicitly for an expired link. Removing encryption or changing an existing deadline requires confirmation. **Encrypted updates generate a new key: send the entire new link again.** The title and separately uploaded assets remain outside encryption.

Open **Needs attention** in the CMS to review incomplete records and inconsistent note or server metadata. Absence from the server list is not proof of deletion. Updating the plugin does not republish or revoke existing links. Switch back to the original destination to update a share.

**Remove backlinks** restricts the graph to direct body links and tags. Even with **Remove frontmatter** off, only properties shown on the page are included in the Markdown download. Close a leading `---` YAML block before sharing.

## Settings reference

| Section | Actual controls and meaning |
|---|---|
| Vault Identity | Vault display name and Vault ID identify the publishing vault; do not casually change identity to bypass a conflict |
| Server Provider | Active provider chooses the destination for later operations |
| Sharing | Share title source; Show title heading; Skip title heading when the note starts with an H1; Properties (show folded / show unfolded / hide); Hidden properties; Share page theme (CMDS palettes, My Obsidian theme — colors only / full look); Shared theme capture (full look); Light/dark mode; Diagram renderer (Pele / Mermaid); Footer link and label; Encryption mode; Default expiration |
| Rendering | Remove backlinks; Remove frontmatter; Note width |
| Frontmatter Fields | Share field, Link field, Encrypted field, Expires field control names used in your notes |
| CMS Dashboard | Enable CMS dashboard; Auto refresh |
| Advanced | Debug mode; keep diagnostics free of secrets before sending them |
| CMDSPACE | Enabled, API token, Server URL |
| Synology NAS | Enabled, NAS URL, Username, Password, Shared folder, Public URL |
| GitHub Pages | Personal access token, Repository, setup action; advanced Enabled/Branch/Path/Custom domain |
| Supabase | Enabled, Project URL, Anon key, Bucket, Table name |
| Convex | Enabled, Deployment URL, Public URL |

Remove frontmatter strips leading YAML from the downloadable Markdown; the properties block on the page is controlled separately by **Properties**. It does not scrub arbitrary sensitive prose, comments or other original source content; backlink display controls are not a complete source sanitizer. Publish a clean source note and inspect the downloadable Markdown. Switching providers does not migrate every old share or revoke the old host's URLs.

## Images, links, and page features
The publisher uses Obsidian rendering to approximate the note's reading view. With **My Obsidian theme — full look**, the page also loads a snapshot of your theme CSS (app styles, community theme, enabled snippets, Style Settings), captured on first share or with **Capture current theme**. The snapshot is frozen: changing your Obsidian theme later does not restyle shares until you capture again and re-share, and earlier pages keep the CSS they were published with. The CSS file is public on the host even for encrypted notes. Pages offer a table of contents, heading links, code copying, light/dark mode, and graph/TOC display controls. Complex plugins, scripts, local-file references, and every custom theme are not guaranteed to work in a standalone browser.
YouTube embeds (`![](https://youtu.be/…)`) play on the page. Obsidian's in-app player only answers the Obsidian app, so the page uses the `youtube-nocookie.com` player that Obsidian itself uses on the web.
Before sharing Eagle material, prefer a readable cloud URL or a supported image that Share can upload. `file://` is machine-local and `eagle://` navigates into a desktop app; neither is a public image host. Test from a device without your local library.
The page also carries Markdown copy/download tools. A graph may reveal link/tag names; encrypted shares omit that graph metadata. Always review source and rendered output, not just the visible first screen.

### Title heading
With **Show title heading** on (default), the share title — taken from **Share title source** — appears as a page heading, so the note body needs no `# Title` line. **Skip title heading when the note starts with an H1** (on by default) leaves it out when the first line after the frontmatter is already an H1; turn it off to show both.

### Properties
Shared notes show the note's properties (YAML frontmatter) under the title as a block readers can fold and unfold. **Properties** sets how it starts: **Show, folded** (default), **Show, unfolded**, or **Hide**. Tags appear as tag pills, list values as pills, `[[links]]` as their link text, web URLs as links and true/false as check boxes. Some values are always left out: CMDS Share's own fields (`cmds_share`, `cmds_share_link`, …), empty values, links into apps on your computer (`obsidian://`, `file://`, other non-web schemes) and absolute local paths. Add any other names to **Hidden properties** (comma-separated). Properties are visible to anyone with the link; on encrypted shares they are encrypted with the body. Drawings, canvases and Bases have no properties block.

### Diagrams
Mermaid blocks are drawn on the reader's side. With **Diagram renderer → Pele** (default), the page loads [Pele](https://github.com/obsidianmd/pele) from jsDelivr, pinned to one version and checked with Subresource Integrity. Pele's SVG takes its colors from the share palette, so a diagram follows light/dark switching without being redrawn. Comment directives from the cmds-pele theme work in the fence: `%% @key: A, B` emphasizes nodes, `%% @interp: C` marks interpretation nodes, `%% @aux: D` mutes context nodes, `%% @alt: …` sets the accessible label. Any diagram Pele cannot draw, or a page where Pele fails to load, falls back to Mermaid; if Mermaid also fails, the source is shown. **Mermaid** loads the latest Mermaid release for every diagram.

### Drawings, canvases, and bases
The same share command works on Excalidraw drawings (`.excalidraw.md`), canvases (`.canvas`), and bases (`.base`):
- **Excalidraw** is exported through the Excalidraw plugin (it must be enabled). Large custom fonts are uploaded once as separate assets.
- **Canvas** keeps groups, colors, connections, and labels; readers drag to pan, use Ctrl/⌘ + scroll or pinch to zoom, and can go fullscreen.
- **Bases** (Obsidian 1.10+) are evaluated by Obsidian itself — filters, formulas, sorting, and groups apply — and published as tables (card views as cards). Every matching row of every **published view** becomes public — the share dialog lists the base's views so you can leave private ones (internal costs, drafts) out; a re-share remembers the choice. Tables open in **Fit** mode like Obsidian (one line per row, columns sized to content, widths you set in Obsidian are kept); readers can switch to **Wrap**, drag column edges to resize (double-click to reset), and click a row to expand it — choices are remembered per page in their browser. The plugin adds a **Share snapshot** view type to the Bases view menu, which previews exactly what a share will show.

Bases and canvases have no frontmatter, so the link is not written into the file. Instead every shared file — of any kind — shows a **globe button in its view header**: hover for the URL, click for open / copy / re-share / unshare. Renaming or moving a shared file keeps its link. On the CMDSPACE server, each share records its kind (note, drawing, canvas, base) and the dashboard shows it.

## Encryption and privacy
Encryption is optional **AES-256-GCM** of the note payload before upload. The decryption key travels after `#` in the share URL; ordinary browser requests do not send that fragment to the server. Anyone who receives the **full URL** receives the key. This is link-based access, not named-user authentication, DRM, or a guarantee against forwarding.
**Embedded images are uploaded unencrypted**, including for encrypted notes. Their content-addressed/unlisted URLs are not access controls. Do not rely on note encryption to protect confidential screenshots, faces, diagrams, or scanned documents. The Markdown source is inside the encrypted payload, but image bytes are not.
Other boundaries:
- Plain HTML/source published to a public repository or host is public; an obscure short ID is not secrecy.
- Host operators process network requests. GitHub/Supabase/NAS/Convex and governance hosting have their own logging, retention, policies, and costs.
- API tokens, passwords, encryption keys, share records and settings need careful local backup. Do not upload `data.json` to an issue or public repo.
- Git history, caches and recipients' saved copies may retain earlier public content. Enabling encryption later does not erase an earlier plaintext publication.
- A service token with management access is not the decryption key, and the URL key is not a server-management credential.

## Troubleshooting

| Symptom | Safe next check |
|---|---|
| GitHub token rejected | Token expiry, repo/Pages permissions, intended account and repository; never paste the token into a support issue |
| Repo exists but Pages setup fails | Public repository status, enabled Pages and branch/path permissions; inspect GitHub's error before retrying |
| New link is 404 | Pages deployment/build completion, correct base URL and custom domain |
| Image missing | External readability, local file references, provider image URL, and browser network errors |
| Expiry/revoke/views unavailable | Check the host capability table; a static host cannot enforce governance features |
| HTTP 410 | Share may be expired or revoked on the governance server; use the instance's management controls |
| HTTP 409 across vaults | Resolve the vault-identity/ownership conflict; do not overwrite another vault's share |
| Encrypted page will not open | Use the complete URL including `#` fragment; missing key cannot be recovered merely from server ciphertext |
| CMS shows unexpected old entries | Check the selected provider and originating vault; provider switching is not migration |

## Update, support, and credits
Back up your plugin settings and important original notes before updating. Use community updates or one release's complete three-file set. Verify a non-sensitive publish/update/delete cycle on the same host before returning to regular work.
[Web manual](https://apps.cmdspace.work/plugins/cmds-share/) | [Releases](https://github.com/johnfkoo951/cmds-share/releases) | [Issues](https://github.com/johnfkoo951/cmds-share/issues).
Provide plugin/Obsidian version, OS, provider, sanitized error and minimal sample Markdown. Do not attach full encrypted URLs, tokens, private notes, or a settings file.
MIT © **Yohan Koo (CMDSPACE)**, https://cmdspace.work. [LICENSE](https://github.com/johnfkoo951/cmds-share/blob/main/LICENSE).

## Verification scope
Compared `manifest.json`, `src/main.ts`, `src/settings.ts`, `src/types.ts`, `src/providers.ts`, and `src/crypto.ts` with the existing documentation and public release/registry records. No actual publishing, repository creation, token issuance, deletion, or mobile test was performed for this manual. No current UI screenshot is claimed or fabricated.
