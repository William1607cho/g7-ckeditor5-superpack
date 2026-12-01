# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.8.0] - 2026-12-01

### Added

- **Text and background color buttons (off by default).** A new switch
  `fontcolor_enabled` in the **Writing helpers** tab adds **Text color** and
  **Background color** buttons to the post body editor on the user write and edit
  screens (not the comment box, not admin screens). The buttons sit right after the
  basic formatting buttons: after *Code* when code formatting is on, otherwise after
  *Strikethrough*. They use the FontColor and FontBackgroundColor plugins of the
  CKEditor 5 build already shipped with `sirsoft-ckeditor5`; no package is added and
  the `sirsoft-ckeditor5` toolbar setting is not changed.
  - Fixed color lists, no free color picker and no "document colors" row: 10 text
    colors (including the site oranges `#d97757` and `#cf5730`), each with at least
    3:1 contrast on the white page and on the dark-mode page, and 6 light background
    colors with at least 7:1 contrast against dark text. *Remove color* is in both.
  - If the editor already loads both plugins (the `full` toolbar), nothing is added:
    no second plugin, button or color list.
  - Only the on/off value is exposed to the page settings. No extra file is loaded.
- **Dark mode: text on a background color stays dark.** In dark mode, text inside a
  span with a background color is shown in a dark color (`#1e293b`), so light body
  text never sits on a light fill. A color set on the text itself still wins. This
  rule is always on, also for existing posts and when the switch is off.

### Changed

- README (English): the core admin settings group is now called **Content** (was
  "Body content").

### Notes

- **Pasted colors.** The editor already keeps the inline styles of pasted text (its
  HTML support allows all styles), so text pasted from a web page, Word or Google
  Docs keeps its color with or without the new buttons. Measured on staging with the
  switch off and on: the same colors were kept. With the buttons on, *Remove color*
  clears them. Markdown conversion and image paste work the same with the switch on.
- Turning the switch off removes only the buttons; colors in existing posts are kept
  on the post page and in the editor.

### Internal

- New piece `resources/js/src/72-font-color.js` (1.6.0 section structure, wrapped,
  shares only through `core.ns('font-color')`), registered through
  `core.editorConfig` after code formatting and the character count.
- `readSettings().fontColor`; the setting is declared in all eight places.
- Tests: `tests/js/font-color.test.mjs` (16, including list contrast);
  `SettingsConsistencyTest` counts the new exposed key.

## [1.7.1] - 2026-11-16

### Fixed

- **The character count was hidden behind the "Powered by CKEditor" badge.** The
  CKEditor build shipped with `sirsoft-ckeditor5` (no license key) shows a "Powered
  by CKEditor" badge on the bottom-right border of the editing area while you type.
  Half of the badge hangs below the editor and covered the right end of the
  character count line. When the editor has that badge, the count line now sits
  14px below the editor (the lower half of the badge plus a small gap); without the
  badge it keeps its old spacing. The badge itself is not hidden or moved, and
  `sirsoft-ckeditor5` is not changed. The draft notice and the video upload bar sit
  above the editor and were not affected.

### Notes

- **Core 7.1.6 "Insert media" button.** A video added with that button (an external
  video address, CKEditor *mediaEmbed*) is saved in the core's own format, which this
  plugin does not process: it gets neither the YouTube thumbnail-first player nor
  the lazy connection. Paste the link on its own line instead (the superpack
  embed). To hide the core button, turn off external video embedding in the admin
  **Body content** settings. Documentation only.
- **Video upload does not follow the board's "Use file attachments" setting.**
  Upload requests carry no board, so the upload endpoints (admin only) accept files
  on any write screen. Documented as a known limitation; no code change.

### Internal

- One check in the global script decides whether the badge hangs below the editor
  (`badgeHangsBelow`, pure; `poweredByBadgeBelow`, reads the editor's
  `ui.poweredBy`, `ui.poweredBy` config and `licenseKey`). Bundles get it as a core
  helper; with an older global script the count line keeps the old spacing.

### Tests

- `tests/js/powered-by.test.mjs`: the badge check (no badge feature, no key / GPL,
  paid key, `forceVisible`, `inside` position, unreadable config) and the count
  line class and spacing (`node --test`, no DOM).

## [1.7.0] - 2026-11-10

### Changed (no setting — applies to existing posts after updating)

- **YouTube embeds show a thumbnail and a play button first.** The video
  thumbnail is loaded from the YouTube image server (lazy, no referrer); clicking
  the play button creates the `youtube-nocookie.com` player in the same box and
  starts playback. Until then no player page or script is loaded. Bot (SSR) pages
  are unchanged — they never ran the script and still show the plain link.
- **Embeds and local videos connect when they come into view.** X, Instagram and
  TikTok scripts are requested only when the first embed is near the viewport;
  local video players (and their metadata request) are created at the same
  moment, with a same-size placeholder before that.

### Added

- **Post view** settings tab (all off by default; post body on the post detail
  screen only — not pages, the original-post box of a reply, terms dialogs or
  comments):
  - **Table of contents** for 3+ headings (toolbar or Markdown), with on-screen
    heading anchors; collapsible, collapsed on narrow screens.
  - **Image lightbox** for body images (the original-image link added by
    `g7-image-delivery`, or images outside any link): previous/next, arrow keys,
    swipe, Esc, focus trap. Images linked to another address are left alone.
  - **Collapsible sections** from a `[접기] title` line to a `[/접기]` line. With
    the setting off, the marker text stays visible in existing posts.
  - **Reading time** line ("about N min") at the top of the body.
- **Writing helpers** settings tab (all off by default; post body editor on the
  user write and edit screens only — not the comment box or admin screens):
  - **Draft autosave and restore** in the browser for signed-in users: offered on
    return, removed on a successful submit, 7-day expiry, 500 KB per draft, 10
    drafts per user. Nothing is saved while the private-post option is checked.
  - **Character count** (with and without spaces) under the editor, using the
    CKEditor build's own WordCount plugin.
- Post view and writing-helper code lives in two separate files (`dist/js/view.js`,
  `dist/js/write.js`) that are loaded only when one of their features is on and
  the screen needs it. With everything off, no extra file is requested.
- Six new settings are exposed to the page settings, on/off only:
  `view_toc_enabled`, `view_lightbox_enabled`, `view_fold_enabled`,
  `view_readtime_enabled`, `write_draft_enabled`, `write_count_enabled`. The
  writing-helper file is loaded only for a signed-in user on the write screen.
- Template authors can mark the post body with a `data-g7-post-body` attribute
  (or a `g7-post-body` class) on the body element or a wrapper. Without the marker
  the body is detected from the post detail route and the post action row.

### Security

- **Link previews block multicast addresses** (`224.0.0.0/4`, `ff00::/8`), which
  PHP's global-range check lets through.
- **Rejected addresses are no longer stored as failed cache rows**; they are
  remembered for 10 minutes in the application cache instead.
- **Bot challenge pages** (Cloudflare "Just a moment…", `cf-mitigated`
  header, DDoS-Guard, captcha pages) are no longer turned into minimal cards and
  are not cached anywhere. Before, their title was cached for the success TTL.

### Fixed

- **Code formatting buttons were missing since sirsoft-ckeditor5 1.1.** That version
  no longer puts the `ckeditor5-wrapper` class on the editor container (only
  `id="ckeditor5-<name>"`), and code formatting (1.5.0) looked for the class, so the
  *Code* and *Code block* buttons were not added to the post editor. The editor-style
  font size / line height and the code display style were not applied in the write
  screen either. All features now share one post-editor check that accepts both
  forms and still skips the comment editor.
- **Link previews of non-UTF-8 pages** (EUC-KR, Shift_JIS, GBK, Big5, Latin-1, …)
  are converted to UTF-8 using the response or `<meta>` charset instead of showing
  replacement characters.

### Internal

- One shared `IntersectionObserver` (`core.whenVisible`) for every feature.
- Sections may be registered from a lazy bundle (`load: 'chunk'`) through
  `window.__G7Ckeditor5Superpack.chunk(name, factory)`.
- The `ClassicEditor.create` wrapper now applies a list of config hooks
  (`core.editorConfig`); code formatting is the first, the character count's
  WordCount plugin the second.
- `scripts/build-js.sh` builds three bundles; `--check` covers all of them.
- One post-editor check in the core (`isPostEditorEl`, `postEditorCss`,
  `postEditorContainers`): the sirsoft-ckeditor5 1.1 container id
  (`id="ckeditor5-<name>"`) or the older `ckeditor5-wrapper` class, never inside the
  comment editor.

### Tests

- PHP unit tests for the multicast ranges, `LinkPreviewCharset`,
  `BotChallengeDetector` and settings consistency (eight places, exposed keys). JS
  tests (`node --test`, no DOM) for the route kind, bundle URL, writing-helper
  loading condition, code-formatting post-editor check, table-of-contents model,
  fold markers, reading time, lightbox targets, character count and draft keys.

## [1.6.1] - 2026-10-11

### Fixed

- **Icon-only submit buttons keep their icon while an image uploads.** During an
  image upload (paste, screenshot paste, or the toolbar image button) the post
  form's submit button is disabled and marked busy. The "Uploading" label is now
  written only into an element that holds text alone (a label `span`, or a
  text-only button). Before, a button with no label `span` had its whole
  content replaced, which detached the template's icon: the icon vanished, and
  saving then showed "component failed to load [Icon]" for a moment because the
  page renderer could no longer find the node it owned. The tooltip (`title`,
  `aria-label`) is left as it is, and the button's earlier disabled state is
  restored when the upload ends.

### Tests

- `tests/js/upload-guards.test.mjs` runs the shipped script on a fake editor
  with an icon-only button and with a labeled button (`node --test`, DOM from
  `happy-dom` given by `HAPPY_DOM_FROM`; skipped when it cannot be found).

## [1.6.0] - 2026-09-25

### Changed

- **Markdown code looks like toolbar code.** Markdown code (inline and fenced
  blocks) now uses the same size, spacing, colors, borders, dark mode, and the
  always-visible horizontal scrollbar on long lines as toolbar code. In light
  mode a Markdown code block now has a light background instead of a dark one.

### Internal

- The front-end pieces in `resources/js/src/` are renumbered into bands (`00`
  head, `01`–`09` core, `10`–`79` features, `90` boot, `99` tail), and shared
  helpers move into core pieces. Code is only moved; behavior is unchanged.
- Viewer-side features (Markdown, code copy, video, SNS embeds, link cards)
  register themselves as sections, and the page scan calls them in a fixed
  order; behavior is unchanged.
- Editor-side features (video upload, image paste, upload guards, editor style,
  code formatting) register as sections too; the code-formatting hook still
  installs at the same point while the script loads. Behavior is unchanged.
- The page watcher is merged into one MutationObserver that requests viewer
  scans (200 ms, restarted on each change) and editor scans (250 ms, fixed
  window) with the same delays and order as before; behavior is unchanged.
- If a feature throws (a section hook, the upload bar insert, image paste,
  the upload-state hook, or the watcher's viewer check), only that feature is
  skipped and a single console warning is logged; the rest keeps running.
- The README "Development" section describes the source layout, the core,
  section registry and scheduler, the safety rule, and the steps (with the
  settings checklist) for adding a feature section.

No settings or database changes when updating from 1.5.0.

## [1.5.0] - 2026-09-25

### Added

- **Code formatting buttons in the post editor.** The post editor toolbar gets
  *Code* (after *Strikethrough*) and *Code block* (after *Block quote*), using the
  Code and CodeBlock plugins that ship in the installed CKEditor build.
  `sirsoft-ckeditor5` is not modified, and the comment editor is left alone. Code
  is saved as `<code>` and `<pre><code class="language-plaintext">`, so wiki
  links and Markdown marks inside it stay as typed. No autoformat or shortcuts are
  added. A new *Code formatting* settings tab turns the buttons off (on by
  default); saved code is always styled for display (smaller monospace, soft
  background, sideways scroll for long lines, dark-mode colors). The code block
  button has no language arrow (plain text is the only language), and a code
  block's horizontal scrollbar stays visible (8px, light and dark colors) so long
  lines don't look cut off on macOS.
- **Copy button on code blocks.** Every code block in a viewed post — toolbar code
  blocks and Markdown ```` ``` ```` blocks — gets a small half-transparent copy
  button in its top-right corner (it stays there while the block scrolls sideways;
  full opacity on hover or keyboard focus). The block's top padding grows by 36px
  so the button sits in an empty strip above the first line and never covers long
  lines; this is display only, no blank line is saved or copied. It copies the code
  exactly as shown, indentation and tabs included, using the Clipboard API with a
  hidden-textarea fallback, and shows a check mark for 1.5 seconds. Inline code gets
  no button, the editors (post and comment) get none, and the button is hidden when
  printing. It is shown regardless of the *Code formatting* setting.

### Changed

- **The plugin's routes no longer share a rate-limit counter with the rest of the
  site.** Before, they used Laravel's unnamed `throttle:N,1`. That key is the member
  id or the visitor IP, with no route in it. So every public Gnuboard7 API (board
  lists, menus, widgets at 600/minute) counted against the same number. A visitor
  who had just browsed a few pages could hit the link-preview limit of 30 on the
  first card, and the link stayed a plain link.
  - Each route group now has its own named limiter. The key is `user:<id>` for a
    signed-in member and `ip:<address>` otherwise.

    | Limiter | Routes | Per minute |
    |---|---|---|
    | `g7-ckeditor5-superpack.link-preview` | `GET link-preview` | 60 (was 30) |
    | `g7-ckeditor5-superpack.video-session` | `POST video/upload/init`, `POST video/upload/complete` | 60 |
    | `g7-ckeditor5-superpack.video-chunk` | `POST video/upload/chunk` | 1200 |
    | `g7-ckeditor5-superpack.video-meta` | `POST video/meta` | 120 |
    | `g7-ckeditor5-superpack.video-serve` | `GET video/{id}` | 600 |

  - Over the limit, the response is the same `429` as before.
  - The limiters are registered when the plugin boots, so they also work with a
    route cache.
  - The limit on real outbound link-preview fetches is unchanged (120 per minute
    site-wide, 20 per minute per host).
- **Behind a reverse proxy**, set `TRUSTED_PROXIES` in the core `.env`. Otherwise
  every visitor is seen as the proxy's address and shares one link-preview
  allowance. Check it with `php artisan trusted-proxy:status`.
- **A link card that gets a 429 is retried once instead of giving up.** The retry
  waits for `Retry-After` (up to 10 seconds, or 2 seconds when the header is
  missing) plus up to 1 second of jitter. Cards for the same address now share one
  request.

### Fixed

- **Editor style no longer drops out while you edit.** The font size and line height
  from "Editor style" fell back to the page default when the editor gained or lost
  focus, and stayed that way until something else changed on the page. The marker
  class now sits on the editor's outer container, which CKEditor does not rewrite.
- **The comment box follows "Apply to comments too".** Before, the comment editor
  picked up the post editor's font size and line height whether that option was on
  or off. Now it gets them only when the option is on.
- **Headings from the toolbar look like headings again.** With "Editor style" on,
  Heading 1/2/3 (`h2`/`h3`/`h4`) showed at body size in the editor and on the post
  page, because the theme resets heading sizes to `inherit`. They now get 1.5 / 1.3 /
  1.15 times the body size, bold, with their own line height and spacing. Sizes set
  inline with the font-size tool still win, and Markdown headings keep their own
  styles.
- **The post editor no longer runs the visitor-side link processing.** Bare links in
  the editor were being marked for SNS embeds, link cards and video, and each one
  fired a link-preview request while you wrote. Editing areas are now skipped.
- **Only one video upload bar per post editor.** CKEditor's `ckeditor5-*` style and
  script tags in `<head>` were taken for editor containers, which put extra upload
  bars inside `<head>`. Only containers that actually hold an editor are used now.
- **Image pasting is no longer intercepted in the comment box.** The comment editor
  has no image upload, but pasted images were caught and then dropped. The
  paste handler and upload timeout guard are now attached to the post editor only.
- **Missing translations added.** The image paste size notice, the "wait for the
  upload" notice, the "Uploading" button label, the upload timeout notice and the
  copy button labels now come from the language files (English and Korean) instead
  of built-in Korean text.
- **Minimal link cards no longer jump after they appear.** The favicon slot stays
  hidden until the icon actually loads, so a blocked favicon no longer removes the
  slot and shifts the title.
- **Stale editors are dropped from the image paste list**, so the list no longer
  grows as you move between pages.
- **Embed re-processing is scheduled once per scan burst** (2, 5 and 10 seconds
  after the last scan) instead of stacking new timers on every scan.
- **The video file picker filter follows the allowed formats**, so formats that are
  turned off are no longer offered.

### Internal

- The front-end source is split by feature into 14 numbered pieces in
  `resources/js/src/`. `scripts/build-js.sh` joins them in name order into
  `dist/js/plugin.iife.js` and `resources/js/index.js` (the two files are always
  identical); `--check` verifies that both are up to date. The shipped script is
  that joined result. `scripts/` is not included in release archives.

## [1.4.0] - 2026-09-17

### Security

- **Link-preview address checks no longer rely on Gnuboard7's validator alone.** On
  PHP 8.2 that validator lets through CGNAT `100.64.0.0/10` (the range Tailscale
  uses), `198.18.0.0/15`, `192.0.0.0/24`, and IPv4-mapped IPv6 such as
  `http://[::ffff:127.0.0.1]/`. The last one reaches the server's own loopback.
  - Every hop now requires `FILTER_FLAG_GLOBAL_RANGE` plus a plugin block list:
    `100.64.0.0/10`, `198.18.0.0/15`, `192.0.0.0/24`, `0.0.0.0/8`, `fc00::/7`,
    `fe80::/10`, `64:ff9b::/96`, `2002::/16`.
  - IPv4-mapped / IPv4-compatible addresses are checked by their embedded IPv4.
  - Numeric host forms (`2130706433`, `0177.0.0.1`, `0x7f.1`) are checked as the
    address they resolve to.
- **Bounded downloads.** Pages are fetched by a new curl-based fetcher instead of
  Laravel's HTTP client.
  - The connection is pinned to the checked IP, and proxy environment variables are
    ignored.
  - The server sends `Accept-Encoding: identity` and refuses compressed responses.
    This rules out decompression bombs.
  - A non-HTML `Content-Type` is dropped before any body is read.
  - The body is cut at 1 MiB. Before, the whole response was buffered in memory.
  - Timeouts: 3 s to connect, 8 s in total across all redirect hops. Before, the
    limit was 5 s per hop, up to about 20 s.
- **Rate limits.**
  - Real outbound fetches are limited to 120 per minute site-wide and 20 per minute
    per target host. Cache hits don't count. Over the limit, the endpoint answers
    `failed` without caching it.
  - The route limit is lowered from 60 to 30 requests per minute per IP.

### Added

- **`g7-ckeditor5-superpack:prune-link-previews`** (`--dry-run`, `--scheduled`).
  - Deletes link-card cache rows past their TTL (success / failure TTL settings,
    defaults 7 days / 24 hours).
  - Keeps the table at 50,000 rows at most by removing the oldest first.
  - Scheduled daily at `30 0 * * *`, 30 minutes after the video prune.
  - Before this, expired rows were never deleted.

### Fixed

- A 3xx on the last allowed request now counts as `failed`. Before, a card could be
  built from the redirect page's `<title>`.
- A redirect `Location` (or `og:image`) with a non-HTTP scheme is no longer glued onto
  the current path as if it were relative.
- `og:image` / favicon URLs longer than the column size are dropped instead of being
  cut into broken URLs.
- Invalid UTF-8 in fetched titles is replaced instead of causing a database error.
- Two requests saving the same new link at the same time no longer fail. The row the
  other request saved is used instead.
- Failure log entries record only the host and the curl error code, not the full URL.

## [1.3.1] - 2026-09-15

### Fixed

- **Single list lines separated by a converted block are no longer merged.** A
  lone `- item` line, a converted heading / blockquote / fenced code block, and
  another lone `- item` line (e.g. `- a`, `# Heading`, `- b`) used to end up as one
  `<ul>` placed *before* the heading, because the page's repeated scans skipped
  already-converted blocks when looking for consecutive lines. Converted blocks now
  stay in place as boundaries, so the lines render in their original order and
  repeated scans give the same result. This was listed as a known issue in 1.3.0 and
  predates it. Output for every other markdown case is unchanged (verified against
  1.2.1 and 1.3.0 with the same corpus in Chromium).

### Changed

- **`md_hr` off now leaves the line as literal text** (`---`), as in 1.2.1, instead of
  hiding it. With the toggle on (default), whole-line `---` / `***` / `___` still
  renders as `<hr>`.

## [1.3.0] - 2026-09-15

### Added

- **Markdown tables** (`md_table`, on by default) — a GFM table (a header row
  immediately followed by a delimiter row such as `|---|:---:|` with the same column
  count) is rendered as `<figure class="table"><table>` on the visitor-facing page.
  The first row becomes `<th>` header cells; bold, links and inline code inside cells
  are converted too; `\|` is a literal pipe inside a cell. Column alignment marks
  (`:---`, `---:`) are ignored. Tables pasted as `<br>`-joined lines are split per
  line first, like the other block elements. Many-column tables get horizontal
  overflow instead of breaking the layout.
- **Horizontal rules** (`md_hr`, on by default) — a whole line of `---`, `***` or
  `___` (3+) is rendered as `<hr>`, regardless of the `sirsoft-ckeditor5` toolbar
  setting (the conversion is render-time, so the editor's HorizontalLine plugin is
  not involved). (1.3.0 hid the line when the toggle was off; see 1.3.1.)
- Both elements get a checkbox in the *Markdown auto-convert* settings tab. Existing
  installs pick up the defaults without re-saving settings.

### Notes

- As before, nothing is stored differently: the post body keeps the literal
  markdown text, and re-opening the post in the editor shows it unchanged.
- Output for the existing elements (headings, bold, italic, lists, links, code,
  blockquotes) is unchanged; this was verified by rendering the same corpus with
  1.2.1 and 1.3.0 in Chromium and comparing the resulting DOM.

## [1.2.1] - 2026-09-12

### Changed

- **PNG→WebP conversion is now fully self-contained in this plugin — no core
  patch required.** In 1.2.0 the conversion engine
  (`App\Support\ImageResizer::convertPngToWebpInPlace()`) and the download-filename
  fix lived outside this package, in Gnuboard7 core and in `sirsoft-ckeditor5`; the
  `imagepaste_webp_enabled` toggle was a silent no-op without that patch. Both are
  now implemented inside the plugin (`ImagePasteWebpConverter`,
  `ImagePasteWebpConversionListener`, `CorrectDownloadFilenameExtension`) and wired
  in purely through filter hooks the host code already exposes and a scoped
  response middleware — no other plugin, module, or core file is modified. The
  matching core patch has been fully reverted on the reference install (verified
  byte-identical to the pristine upstream `sirsoft-ckeditor5` source after
  reverting). This is an internal restructuring; behavior and settings are
  unchanged for existing installs.
- As a side effect, the download-filename fix now also covers `sirsoft-board` and
  `sirsoft-page` attachment downloads/previews, which 1.2.0 could not reach (no
  filter hook existed at those serve points; the new middleware works from
  response headers alone, so it doesn't need one).

## [1.2.0] - 2026-09-12

### Added

- **Image paste** — a new admin tab with two independent toggles (both on by
  default):
  - **Auto-upload pasted clipboard images** (`imagepaste_enabled`) — pasting an
    image copied or dragged from another site into the post body editor uploads it
    automatically through the existing local upload pipeline (CKEditor 5's standard
    `uploadImage` command), as long as the clipboard actually holds image binary
    data rather than just an HTML reference to it. This replaces an earlier
    rehosting-based approach (the server re-fetching the external URL) that was
    tried and dropped for reliability reasons — success no longer depends on the
    source site's CORS/hotlink policy. Turning this off fully restores
    `sirsoft-ckeditor5`'s native paste behavior; plain screenshot pasting is
    unaffected either way, since it already went through that native path.
  - **Auto-convert uploaded PNG images to WebP** (`imagepaste_webp_enabled`) —
    mitigates browsers re-encoding pasted images as PNG (which inflates file size)
    by re-compressing PNG uploads to WebP server-side, lossless first with a
    high-quality lossy fallback, never producing a larger file than the original.
    **This toggle ships in the plugin, but the code it controls does not** — see
    "Known limitations" in the README and the `Plugin` class docblock in
    `plugin.php`. Without a companion server-side patch (present on the
    william-cho.com install this plugin was built for, not included in this
    package), the toggle is a no-op.

### Fixed

- Submitting a post ("글 작성 완료") while a pasted image is still uploading used to
  save the post with an empty `<img>` (no `src`). The submit button is now locked
  while any registered editor has an upload in flight, using CKEditor 5's standard
  `PendingActions` plugin. This is a general fix, not gated by either toggle above —
  it also retroactively covers plain screenshot pasting, which had the same
  pre-existing gap.

## [1.1.0] - 2026-09-11

### Added

- **Editor style** — a new admin tab sets a site-wide base font size (12–28px) and
  line height (1.2 / 1.4 / 1.6 / 1.8 / 2.0) for the post body, applied to both the
  writing screen and the published post via a `.ck-content.prose` CSS rule. Off by
  default, and already-published posts are affected too since the rule targets the
  render class rather than stored content.
  - An **Also apply to comments** option extends the same font size / line height to
    rendered comments. Comments don't share the post body's `.ck-content`/`prose`
    rendering path, so this targets the comment paragraph directly
    (`p.text-gray-700.dark:text-gray-300`).
  - Settings: master on/off, base font size, line height, apply-to-comments toggle.

## [1.0.0] - 2026-09-10

### Added

- Initial public release. A standalone Gnuboard7 plugin that adds four render-time
  enhancements to `sirsoft-ckeditor5` posts **without modifying the editor**. Stored
  content stays as plain `<a href>` links and original text; all conversion happens
  on the visitor-facing page via one globally-loaded script
  (`loading.strategy: "global"`), plus editor-side UI injected through
  `element.ckeditorInstance`.

- **SNS embeds** — a YouTube / X (Twitter) / Instagram / TikTok link on its own line
  is rendered as a platform embed. YouTube uses a `youtube-nocookie.com/embed`
  iframe; the others load the official embed script once. Every embed keeps a
  permanent "view on …" link, and tracking / consent query parameters are stripped
  before embedding. A legacy `<figure class="media"><oembed url>` shape is still
  handled if present.
  Settings: master on/off, per-platform on/off, YouTube Shorts aspect ratio.

- **External link cards** — any other bare external link becomes an OpenGraph card
  (thumbnail + title + summary + domain) or a minimal card (favicon + title +
  domain), falling back to the plain link on failure. Metadata is fetched by
  `GET /api/plugins/g7-ckeditor5-superpack/link-preview` with SSRF defenses
  (private/loopback/metadata-IP blocking, resolved-IP re-validation, pinned
  `CURLOPT_RESOLVE`, manual redirect hops) and cached in `g7_superpack_link_previews`.
  Settings: master on/off, minimal-card on/off, thumbnail size, success/failure cache
  TTL.

- **Local video upload** — an *Upload video* button above the editor uploads MP4 /
  MOV / WebM in chunks (`init` → `chunk` × N → `complete`), assembled server-side with
  `stream_copy_to_stream`. On the write screen a media-library strip shows a
  `<video controls>` card for every video referenced by the current post (hydrated
  from the body on an edit screen); clicking a card inserts its link at the cursor,
  with S / M / L size presets carried as `?size=`. On the visitor page any
  `…/video/{32-hex}` link is promoted to a `<video controls>` player. Serving uses
  `BinaryFileResponse` (`Range` → `206`) with the correct per-container MIME type.
  - Formats: `.mp4` always, `.mov` / `.webm` on by default, `.m4v` opt-in; the
    filename's container family (ISO-BMFF `ftyp` / EBML) must match the actual magic
    bytes.
  - Security: size cap (hard cap 2048 MB), container-signature check, admin-gated
    upload endpoints, public serve via an unguessable 32-hex id, storage separated
    from board attachments. Tables: `g7_superpack_video_uploads`,
    `g7_superpack_video_upload_sessions`.
  - A daily `g7-ckeditor5-superpack:prune-videos` command clears expired sessions
    always, and deletes unreferenced expired video files only when auto-delete
    retention (days) is greater than 0 (default 0 = keep forever).
  - Settings: master on/off, max file size, chunk size, allowed extensions,
    auto-delete retention.

- **Markdown auto-convert** — literal markdown marks (`##`, `**bold**`, `- item`, …)
  in a stored post are turned into real formatting on view; the stored body is left
  byte-for-byte unchanged and conversion never runs inside the editor. Supported:
  headings, bold, italic (off by default), unordered / ordered lists (2+ consecutive
  lines), links, inline + fenced code, blockquote — each with its own on/off.
  Multi-line markdown pasted as one `<p>` with `<br>` soft-breaks is split per line
  first. False-positive guards keep prose `#`, `####`, a lone `- item`, `2024. text`,
  and whitespace-wrapped `*` untouched. The markdown pass runs first, so a
  `[text](url)` is a real `<a>` before the SNS / card passes see it. Conversion is
  idempotent, and the plugin ships its own CSS for the elements it generates (the
  visitor template's Tailwind Preflight resets headings and list markers).
  Settings: master on/off plus a per-element on/off.

- **Admin settings screen** with four tabs, one per feature. Values the front-end
  script needs are exposed through `frontend_schema` and read from
  `window.G7Config.plugins['g7-ckeditor5-superpack']` — no extra API call.

- **`sirsoft-ckeditor5` is never modified** — it is a runtime dependency
  (`>= 1.0.3`, declared in `plugin.json`), referenced only. The editor button and
  media library are injected by the global script, not a CKEditor plugin.
