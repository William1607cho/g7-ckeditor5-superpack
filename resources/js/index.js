/**
 * g7-ckeditor5-superpack — 프론트 스크립트 (global 전략, 전 페이지 로드)
 *
 * CKEditor 5(`sirsoft-ckeditor5`)로 쓴 본문은 순수 HTML(`<a href>`·`<pre>`·마크다운 글자)로 저장된다.
 * 이 스크립트는 저장 데이터를 바꾸지 않고 화면에서만 다음을 한다.
 *
 *  방문자 화면(`.ck-content`, 편집 영역 제외)
 *   - 마크다운 문법을 서식으로 변환(제목·목록·인용·표·구분선·코드·링크·굵게·기울임)
 *   - 코드 블록에 복사 버튼
 *   - 이 플러그인 동영상 링크를 `<video>` 플레이어로
 *   - 단독 SNS 링크(YouTube·X·Instagram·TikTok)를 임베드로
 *   - 그 밖의 단독 외부 링크를 서버 프리뷰 API 로 OG 카드 / 최소 카드로
 *  글쓰기 화면(게시글 본문 에디터)
 *   - 동영상 업로드 바·라이브러리, 클립보드 이미지 붙여넣기와 업로드 보호(제출 대기·시간 초과)
 *   - 에디터 스타일(글자 크기·줄 간격 표식), 코드·코드 블록 버튼(`ClassicEditor.create` 감싸기)
 *   - 저장된 코드 표시 스타일(툴바 코드·마크다운 코드 같은 모양)
 *
 * 설정은 `window.G7Config.plugins['g7-ckeditor5-superpack']`(관리자 설정의 frontend_schema
 * 노출분)에서 읽는다. 기능이 꺼져 있으면 해당 처리를 건너뛴다.
 *
 * 구조(1.6.0): 이 파일(00)이 IIFE 를 열고 `99-tail.js` 가 닫는다. `01~09` 코어(설정·번역·
 * 유틸·영역·섹션 등록부·스케줄러), `10~79` 기능 섹션(각 조각 끝에서 `core.section()` 으로 등록),
 * `90` 부팅. 감시기 하나가 방문자 스캔(200ms 트레일링)·편집기 스캔(250ms 고정 창)을 요청한다.
 *
 * 설계 원칙:
 *  - **CKEditor 본체를 건드리지 않는다** — 저장 데이터는 그대로. 임베드·카드·서식은 화면에서만.
 *  - **멱등** — 처리 표시를 남겨 다시 돌아도 중복 생성이 없다.
 *  - **조용히 깨지지 않는다** — 임베드는 원문 링크 버튼을 남기고, 카드화 실패 시 원본 링크를 둔다.
 *    한 기능이 예외를 내면 그 기능만 건너뛰고 경고를 한 번 남긴다(`warnOnce`).
 *  - **SPA 대응** — DOMContentLoaded + rAF + 지연 재시도 + body MutationObserver.
 *
 * (레거시: `sirsoft-ckeditor5` 다운스트림 포크가 previewsInData:false 로 저장하던
 *  `<figure class="media"><oembed url></oembed></figure>` 형태도 함께 처리한다 — 있으면.)
 */
(function () {
  'use strict';

  var IDENTIFIER = 'g7-ckeditor5-superpack';

  var logger = (window.G7Core && window.G7Core.createLogger && window.G7Core.createLogger('Plugin:' + IDENTIFIER)) || {
    log: function () {},
    warn: function () {},
    error: function () {}
  };

  /* ================================================================ *
   *  설정
   * ================================================================ */

  function asBool(value, fallback) {
    if (value === undefined || value === null) return fallback;
    if (typeof value === 'string') return value !== 'false' && value !== '0' && value !== '';
    return Boolean(value);
  }

  function asInt(value, fallback, min, max) {
    var n = parseInt(value, 10);
    if (!isFinite(n)) n = fallback;
    return Math.max(min, Math.min(max, n));
  }

  function readSettings() {
    var s = (window.G7Config && window.G7Config.plugins && window.G7Config.plugins[IDENTIFIER]) || {};
    var ratio = String(s.sns_shorts_ratio || '9/16');
    if (!/^\d{1,2}\/\d{1,2}$/.test(ratio)) ratio = '9/16';
    return {
      snsEnabled: asBool(s.sns_enabled, true),
      snsYoutube: asBool(s.sns_youtube, true),
      snsTwitter: asBool(s.sns_twitter, true),
      snsInstagram: asBool(s.sns_instagram, true),
      snsTiktok: asBool(s.sns_tiktok, true),
      shortsRatio: ratio,
      linkcardEnabled: asBool(s.linkcard_enabled, true),
      linkcardMinimal: asBool(s.linkcard_minimal_enabled, true),
      imageSize: asInt(s.linkcard_image_size, 168, 80, 400),
      videoEnabled: asBool(s.video_enabled, true),
      videoMaxMb: asInt(s.video_max_mb, 200, 1, 2048),
      videoChunkMb: asInt(s.video_chunk_mb, 20, 1, 28),
      videoAllowMov: asBool(s.video_allow_mov, true),
      videoAllowWebm: asBool(s.video_allow_webm, true),
      videoAllowM4v: asBool(s.video_allow_m4v, false),
      mdEnabled: asBool(s.md_enabled, true),
      mdHeading: asBool(s.md_heading, true),
      mdBold: asBool(s.md_bold, true),
      mdItalic: asBool(s.md_italic, false),
      mdList: asBool(s.md_list, true),
      mdLink: asBool(s.md_link, true),
      mdCode: asBool(s.md_code, true),
      mdQuote: asBool(s.md_quote, true),
      mdTable: asBool(s.md_table, true),
      mdHr: asBool(s.md_hr, true),
      editorStyleEnabled: asBool(s.editor_style_enabled, false),
      editorFontSize: asInt(s.editor_font_size, 16, 12, 28),
      editorLineHeight: asLineHeight(s.editor_line_height, '1.6'),
      editorApplyToComments: asBool(s.editor_apply_to_comments, false),
      imagePasteEnabled: asBool(s.imagepaste_enabled, true),
      // 글 보기(1.7.0, 기본 꺼짐) — 켜짐 여부만 방문자에게 노출된다
      viewToc: asBool(s.view_toc_enabled, false),
      viewLightbox: asBool(s.view_lightbox_enabled, false),
      viewFold: asBool(s.view_fold_enabled, false),
      viewReadTime: asBool(s.view_readtime_enabled, false),
      // 글쓰기 도우미(1.7.0, 기본 꺼짐) — 켜짐 여부만 노출
      writeDraft: asBool(s.write_draft_enabled, false),
      writeCount: asBool(s.write_count_enabled, false),
      // 글자색·배경색(1.8.0, 기본 꺼짐) — 켜짐 여부만 노출, 추가 파일 없음(전역 72-font-color)
      fontColor: asBool(s.fontcolor_enabled, false)
    };
  }

  /** 줄간격은 Select 로 고정된 프리셋 값만 허용(임의 값 유입 방지, 레이아웃 파손 방어). */
  function asLineHeight(value, fallback) {
    var allowed = ['1.2', '1.4', '1.6', '1.8', '2.0'];
    var v = String(value == null ? '' : value);
    return allowed.indexOf(v) !== -1 ? v : fallback;
  }

  /** 설정 `codeformat_enabled`(기본 켜짐)를 에디터 생성 시점에 읽는다. */
  function codeFormatEnabled() {
    var s = (window.G7Config && window.G7Config.plugins && window.G7Config.plugins[IDENTIFIER]) || {};
    return asBool(s.codeformat_enabled, true);
  }

  function t(key, fallback) {
    var translate = window.G7Core && window.G7Core.t;
    if (typeof translate !== 'function') return fallback;
    var full = IDENTIFIER + '.' + key;
    var r = translate(full);
    return (typeof r === 'string' && r !== full) ? r : fallback;
  }

  /* ================================================================ *
   *  공통 유틸
   * ================================================================ */

  var EMBED_WRAPPER_CLASS = 'ck5-media-embed';
  // public_id 만 잡으면 되므로 상대/절대 URL 모두 매칭. 링크 텍스트는 상관 안 함.
  var VIDEO_URL_RE = /\/api\/plugins\/g7-ckeditor5-superpack\/video\/([a-f0-9]{32})\b/i;

  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function authToken() {
    try {
      if (window.G7Core && window.G7Core.apiClient && window.G7Core.apiClient.getToken) {
        return window.G7Core.apiClient.getToken() || '';
      }
    } catch (e) {}
    try { return localStorage.getItem('auth_token') || ''; } catch (e) { return ''; }
  }

  function isBareUrlLink(a) {
    var href = a.getAttribute('href') || '';
    if (!/^https?:\/\//i.test(href)) return false;
    var text = (a.textContent || '').trim();
    if (!/^https?:\/\//i.test(text)) return false;
    var norm = function (u) { return u.replace(/\/+$/, '').toLowerCase(); };
    return norm(text) === norm(href);
  }

  /** block(주로 <p>)의 유일한 의미 있는 자식이 맨URL 링크면 그 링크를 반환 */
  function soleLinkOf(block) {
    if ((block.textContent || '').trim() === '') return null;
    var els = [];
    for (var i = 0; i < block.children.length; i++) els.push(block.children[i]);
    if (els.length !== 1) return null;
    var only = els[0];
    if (only.tagName !== 'A') return null;
    if ((block.textContent || '').trim() !== (only.textContent || '').trim()) return null;
    return isBareUrlLink(only) ? only : null;
  }

  var warnedTags = {}; // warnOnce 가 이미 알린 대상

  /** 안전장치 공통: 예외로 건너뛴 대상(tag)을 console.warn 으로 한 번만 알린다(09a 방식, console.error 는 쓰지 않는다). */
  function warnOnce(tag, reason) {
    if (warnedTags[tag]) return;
    warnedTags[tag] = true;
    try { console.warn('[' + IDENTIFIER + '] ' + tag + ' skipped: ' + (reason && reason.message ? reason.message : reason)); } catch (e) {}
  }

  /** el 이 CKEditor 편집 영역(본문·댓글 편집기) 안이면 true. 편집 영역도 `.ck-content` 라 방문자 스캔에서 뺄 때 쓴다. */
  function isEditingArea(el) {
    return !!(el && el.closest && el.closest('.ck-editor__editable, .ck-editor'));
  }

  /** 살아있는 CKEditor 인스턴스를 컨테이너 근처에서 찾는다. */
  function editorInstanceNear(container) {
    var scopes = [container, container.parentElement, container.nextElementSibling];
    for (var i = 0; i < scopes.length; i++) {
      var sc = scopes[i];
      if (!sc || !sc.querySelectorAll) continue;
      var eds = sc.querySelectorAll('.ck-editor__editable_inline, .ck-editor__editable');
      for (var j = 0; j < eds.length; j++) {
        if (eds[j].ckeditorInstance) return eds[j].ckeditorInstance;
      }
    }
    return null;
  }

  /* ---------------------------------------------------------------- *
   *  화면 판별 (1.7.0) — 글 보기(B)·글쓰기 도우미(C) 범위
   * ---------------------------------------------------------------- */

  /**
   * 게시글 본문 에디터 컨테이너 판정 — 모든 기능이 이것만 쓴다(1.7.0, 1.5.0 코드 서식·에디터 스타일 결함 수정).
   * sirsoft-ckeditor5 1.1 부터 컨테이너에 `ckeditor5-wrapper` 클래스가 없고 `id="ckeditor5-<이름>"` 만 있다
   * (1.0 은 클래스). 둘 다 받는다. 댓글 에디터(g7-comment-editor 의 `.g7ce-wrapper`)는 제외.
   */
  var POST_EDITOR_SELECTORS = ['.ckeditor5-wrapper', 'div[id^="ckeditor5-"]'];
  var POST_EDITOR_SEL = POST_EDITOR_SELECTORS.join(', ');
  var COMMENT_EDITOR_SEL = '.g7ce-wrapper';

  /** el 이 게시글 본문 에디터 컨테이너이거나 그 안이면 true(댓글 에디터 안은 false) */
  function isPostEditorEl(el) {
    return !!(el && el.closest && el.closest(POST_EDITOR_SEL) && !el.closest(COMMENT_EDITOR_SEL));
  }

  /** CSS 선택자 목록: 본문 에디터 컨테이너 각각 뒤에 suffix 를 붙여 쉼표로 잇는다(앞에 prefix). 순수 함수. */
  function postEditorCss(suffix, prefix) {
    return POST_EDITOR_SELECTORS.map(function (s) { return (prefix || '') + s + (suffix ? ' ' + suffix : ''); }).join(',');
  }

  /** 문서의 본문 에디터 컨테이너 중 편집 영역을 품은 바깥쪽 것들(겹치면 바깥 하나) */
  function postEditorContainers(root) {
    var list = (root || document).querySelectorAll(POST_EDITOR_SEL);
    var out = [];
    for (var i = 0; i < list.length; i++) {
      var c = list[i];
      if (!c.querySelector('.ck-editor__editable') || c.closest(COMMENT_EDITOR_SEL)) continue;
      var parent = c.parentElement && c.parentElement.closest(POST_EDITOR_SEL);
      if (parent && out.indexOf(parent) !== -1) continue;
      out.push(c);
    }
    return out;
  }

  /** 템플릿 작성자용 본문 표식. 이 속성(또는 같은 이름의 클래스)이 본문 `.ck-content` 자신이나 조상에 있으면 그 본문만 쓴다. */
  var POST_BODY_ATTR = 'data-g7-post-body';
  var POST_BODY_CLASS = 'g7-post-body';

  /** 경로 종류: 'detail'(글 상세) · 'write'(사용자 글쓰기·수정) · ''(그 밖). wc-community routes.json 기준. */
  function routeKind(pathname) {
    var p = String(pathname == null ? (window.location && window.location.pathname) || '' : pathname).replace(/\/+$/, '');
    var m = p.match(/^\/board\/[^/]+\/([^/]+)(?:\/([^/]+))?$/);
    if (!m) return '';
    if (!m[2]) return m[1] === 'write' ? 'write' : 'detail';
    return m[2] === 'edit' ? 'write' : '';
  }

  /** 본문 후보에서 빼는 자리: 모달·대화상자, 댓글 영역, 댓글 승격 본문 */
  var NOT_POST_BODY = '[role="dialog"], [aria-modal="true"], [data-g7-anchor^="comment"], p[data-g7ce], .g7ce-wrapper';

  /**
   * 글 상세 화면의 글 본문 `.ck-content` 하나를 찾는다. 없으면 null.
   *  1. 표식(`data-g7-post-body` 속성 또는 `g7-post-body` 클래스)이 있으면 그 안(또는 그 자신)의 본문
   *  2. 없으면 추정: 글 상세 경로에서 `[data-g7-anchor="post-actions"]`(버튼 줄) 앞의 마지막 본문.
   *     버튼 줄이 없으면 글자가 가장 많은 본문.
   * 편집 영역·모달·댓글 영역 안의 `.ck-content` 는 후보가 아니다.
   */
  function findMainBody(root) {
    root = root || document;
    var marked = root.querySelector('[' + POST_BODY_ATTR + '], .' + POST_BODY_CLASS);
    if (marked) {
      if (marked.classList && marked.classList.contains('ck-content') && !isEditingArea(marked)) return marked;
      var inner = marked.querySelectorAll('.ck-content');
      for (var k = 0; k < inner.length; k++) {
        if (!isEditingArea(inner[k]) && !inner[k].closest(NOT_POST_BODY)) return inner[k];
      }
      return null;
    }
    if (routeKind() !== 'detail') return null;
    var all = root.querySelectorAll('.ck-content');
    var cands = [];
    for (var i = 0; i < all.length; i++) {
      var c = all[i];
      if (isEditingArea(c) || c.closest(NOT_POST_BODY)) continue;
      cands.push(c);
    }
    if (!cands.length) return null;
    var actions = root.querySelector('[data-g7-anchor="post-actions"]');
    if (actions && actions.compareDocumentPosition) {
      var best = null;
      for (var j = 0; j < cands.length; j++) {
        // 후보가 버튼 줄보다 앞(PRECEDING 아님 = 버튼 줄이 뒤 = FOLLOWING)
        if (cands[j].compareDocumentPosition(actions) & 4) best = cands[j];
      }
      return best;
    }
    var most = null;
    var mostLen = -1;
    for (var n = 0; n < cands.length; n++) {
      var len = (cands[n].textContent || '').length;
      if (len > mostLen) { most = cands[n]; mostLen = len; }
    }
    return most;
  }

  /* ---------------------------------------------------------------- *
   *  CKEditor 「Powered by」 배지 판정 (1.7.1) — 배지를 따지는 곳은 여기 한 곳뿐이다
   * ---------------------------------------------------------------- */

  /**
   * sirsoft-ckeditor5 가 싣는 CKEditor 5(43.x)는 라이선스 키가 없거나 'GPL' 이면, 편집 중(포커스)에
   * 「Powered by CKEditor」 배지를 편집 영역 오른쪽 아래 **테두리 위**(위치 'border', 기본값)에 띄운다.
   * 배지 높이의 절반쯤이 편집 영역 아래로 내려와, 에디터 바로 아래에 붙는 우리 표시(글자 수)를 가린다.
   * 배지는 라이선스 표시라 숨기지 않는다. 내려오는지만 판정하고, 표시 쪽이 여백을 둔다.
   *
   * 순수 함수. info = { hasPoweredBy, forceVisible, licenseKey, position }
   *  - hasPoweredBy: 에디터 UI 에 배지 기능이 있는가(배지 기능이 없는 판은 false → 여백 없음)
   *  - 뜨는 조건(43.x): forceVisible 이거나 라이선스 키가 없거나 'GPL'(유료 키는 유효하다고 본다)
   *  - 위치 'inside' 는 편집 영역 안에 떠서 아래 표시와 겹치지 않는다. 'border'(기본)만 true.
   */
  function badgeHangsBelow(info) {
    if (!info || !info.hasPoweredBy) return false;
    var pos = info.position == null || info.position === '' ? 'border' : String(info.position);
    if (pos !== 'border') return false;
    if (info.forceVisible) return true;
    var key = info.licenseKey;
    return key == null || key === '' || key === 'GPL';
  }

  /** 에디터 인스턴스에서 판정 재료를 읽는다. 읽지 못하면 '배지 없음' 쪽으로 둔다. */
  function poweredByInfo(editor) {
    var info = { hasPoweredBy: false, forceVisible: false, licenseKey: null, position: null };
    if (!editor || !editor.ui || !editor.ui.poweredBy || !editor.config || typeof editor.config.get !== 'function') return info;
    info.hasPoweredBy = true;
    try {
      var pb = editor.config.get('ui.poweredBy') || {};
      info.forceVisible = !!pb.forceVisible;
      info.position = pb.position || null;
    } catch (e) { /* 기본값(border) */ }
    try { info.licenseKey = editor.config.get('licenseKey'); } catch (e) { info.licenseKey = null; }
    return info;
  }

  /** 에디터 바로 아래에 붙는 우리 표시가 배지를 피해야 하는가 — 모든 기능이 이것만 쓴다(1.7.1). */
  function poweredByBadgeBelow(editor) {
    return badgeHangsBelow(poweredByInfo(editor));
  }

  function scanEditors() {
    // 동영상 업로드 바/이미지 복붙 둘 다 켜짐 여부를 각자 내부에서
    // 확인하므로(attachUploaderTo, attachPasteImageHandlerTo) 여기선 컨테이너 존재만
    // 확인한다. (이전엔 `if (!cfg.videoEnabled) return;` 로 videoEnabled 가
    // 꺼지면 이 순회 자체를 건너뛰었는데, 그러면 videoEnabled 와 무관한 다른
    // 기능까지 함께 막히므로 제거했다 — 각 attach 함수가 자기 설정을 스스로
    // 확인하는 현재 구조가 버그 없이 이미 검증됨, 원복하지 않고 유지)
    try { ensureChunks(readSettings(), 'editor'); } catch (e) { warnOnce('chunks (editor)', e); }
    // 본문 에디터 컨테이너(05-area 의 한 판정 — sirsoft 1.1 id 컨테이너·옛 클래스, 댓글 에디터 제외)
    var containers = postEditorContainers(document);
    for (var i = 0; i < containers.length; i++) {
      var cont = containers[i];
      if (!document.body.contains(cont)) continue;
      if (!editorInstanceNear(cont)) continue;
      runEditors(cont);
    }
    // 편집 스타일 표식은 위 컨테이너 목록과 무관하게 고정 구조로 찾는다.
    runEditorEnds();
  }

  /* ================================================================ *
   *  섹션 등록부 · 방문자 패스
   * ================================================================ *
   *  기능 섹션은 번들 평가 때 자기 조각 끝에서 `core.section(spec)` 으로 등록한다.
   *  등록부는 이 IIFE 안에만 있고 window 에 올리지 않는다.
   *  - 방문자 패스는 `order` 오름차순(같은 값은 등록 순)으로 섹션을 부른다. 결합 순서에 기대지 않는다.
   *  - `gate(cfg)` 가 있는 섹션 중 하나라도 참이어야 `.ck-content` 를 돈다. 모두 거짓이면
   *    게이트 없는 섹션만 root 에 한 번 부른다(1.5.0 scan 의 조기 반환과 같다).
   *  - 편집기 패스는 `editorOrder` 오름차순으로 컨테이너마다 `editor(container)` 를, 스캔 끝에
   *    `editorEnd()` 를 부른다. `boot(cfg)` 는 부팅 run() 첫머리에서 한 번.
   *  - `install()` 은 등록 직후 그 자리에서 바로 부른다(= 번들 평가 중 그 조각의 위치).
   *  - 받기만 하고 아직 부르지 않는 항목: settings·guard.
   *  - `load` 는 'eager'(전역 번들) 또는 'chunk'(지연 로드 묶음 파일, 07-chunks) 를 받는다.
   *  - `core.editorConfig(fn)`: 본문 에디터 생성 설정을 고치는 함수 목록(70-code-format 의 `ClassicEditor.create`
   *    감싸기가 등록 순서대로 부른다). fn(el, cfg) 는 고친 설정 복사본이나 cfg 를 그대로 돌려준다.
   */

  var sections = []; // 등록된 섹션 spec — 방문자 order 오름차순, order 없는 섹션은 뒤
  var editorSections = []; // 편집기 섹션 spec — editorOrder 오름차순, editorOrder 없는 섹션은 뒤
  var namespaces = {};
  var editorConfigHooks = []; // 본문 에디터 생성 설정 보강 함수(등록 순)

  var core = {
    id: IDENTIFIER,
    section: registerSection,
    ns: function (name) { return namespaces[name] || (namespaces[name] = {}); },
    editorConfig: function (fn) { if (typeof fn === 'function') editorConfigHooks.push(fn); }
  };

  function isVisitorSection(spec) {
    return spec.scope === 'visitor' || spec.scope === 'both';
  }

  function visitorOrderOf(spec) {
    return isVisitorSection(spec) ? spec.order : Infinity;
  }

  function isEditorSection(spec) {
    return spec.scope === 'editor' || spec.scope === 'both';
  }

  function editorOrderOf(spec) {
    return spec.editor ? spec.editorOrder : Infinity;
  }

  function registerSection(spec) {
    if (!spec || typeof spec.name !== 'string' || !spec.name) { logger.warn('section: name is required'); return; }
    for (var i = 0; i < sections.length; i++) {
      if (sections[i].name === spec.name) { logger.warn('section: duplicate name ' + spec.name); return; }
    }
    if (spec.load !== undefined && spec.load !== 'eager' && spec.load !== 'chunk') { logger.warn('section: load must be eager or chunk: ' + spec.name); return; }
    if (isVisitorSection(spec) && typeof spec.order !== 'number') { logger.warn('section: visitor order is required: ' + spec.name); return; }
    if (isEditorSection(spec) && spec.editor && typeof spec.editorOrder !== 'number') { logger.warn('section: editor order is required: ' + spec.name); return; }
    var at = sections.length;
    while (at > 0 && visitorOrderOf(sections[at - 1]) > visitorOrderOf(spec)) at--;
    sections.splice(at, 0, spec);
    if (isEditorSection(spec)) {
      var ea = editorSections.length;
      while (ea > 0 && editorOrderOf(editorSections[ea - 1]) > editorOrderOf(spec)) ea--;
      editorSections.splice(ea, 0, spec);
    }
    if (spec.install) spec.install();
  }

  /** 방문자 스캔 한 번 동안 섹션끼리 나누는 표시. once 는 1.5.0 의 `if (!didX) { …; didX = true; }` 와 같다. */
  function newVisitorContext() {
    var flags = {};
    return {
      once: function (key, fn) {
        if (flags[key]) return;
        fn();
        flags[key] = true;
      },
      has: function (key) { return !!flags[key]; }
    };
  }

  /** 게이트가 있는 방문자 섹션 중 하나라도 켜져 있으면 true */
  function visitorGateOpen(cfg) {
    for (var i = 0; i < sections.length; i++) {
      var s = sections[i];
      if (isVisitorSection(s) && typeof s.gate === 'function' && s.gate(cfg)) return true;
    }
    return false;
  }

  /** 게이트가 닫혔을 때: 게이트 없는 방문자 섹션만 root 에 한 번씩 */
  function runGateClosedVisitors(root, cfg) {
    for (var i = 0; i < sections.length; i++) {
      var s = sections[i];
      if (isVisitorSection(s) && typeof s.gate !== 'function' && s.visitor) s.visitor(root, cfg, null);
    }
  }

  /** `.ck-content` 하나(편집 영역 제외)에 켜진 방문자 섹션을 order 순으로 */
  function runVisitors(scope, cfg, ctx) {
    for (var i = 0; i < sections.length; i++) {
      var s = sections[i];
      if (!isVisitorSection(s) || !s.visitor) continue;
      if (s.enabled && !s.enabled(cfg)) continue;
      try { s.visitor(scope, cfg, ctx); } catch (e) { warnOnce('section ' + s.name + ' (visitor)', e); }
    }
  }

  /** 방문자 스캔 한 번이 끝난 뒤 (꺼진 섹션은 건너뛰고, 예외는 그 섹션만 건너뛴다) */
  function runVisitorEnds(ctx, cfg) {
    for (var i = 0; i < sections.length; i++) {
      var s = sections[i];
      if (!isVisitorSection(s) || !s.visitorEnd) continue;
      if (s.load === 'chunk' && s.enabled && !s.enabled(cfg)) continue;
      try { s.visitorEnd(ctx, cfg); } catch (e) { warnOnce('section ' + s.name + ' (visitorEnd)', e); }
    }
  }

  /** 부팅(run() 첫머리) 때 한 번 */
  function runBoots(cfg) {
    for (var i = 0; i < sections.length; i++) {
      if (sections[i].boot) sections[i].boot(cfg);
    }
  }

  /** 편집기 컨테이너 하나(편집기 인스턴스 확인 뒤)에 편집기 섹션을 editorOrder 순으로 */
  function runEditors(container) {
    for (var i = 0; i < editorSections.length; i++) {
      if (editorSections[i].editor) { try { editorSections[i].editor(container); } catch (e) { warnOnce('section ' + editorSections[i].name + ' (editor)', e); } }
    }
  }

  /** 편집기 스캔 한 번이 끝난 뒤(컨테이너 목록과 무관) */
  function runEditorEnds() {
    for (var i = 0; i < editorSections.length; i++) {
      if (editorSections[i].editorEnd) { try { editorSections[i].editorEnd(); } catch (e) { warnOnce('section ' + editorSections[i].name + ' (editorEnd)', e); } }
    }
  }

  /* ================================================================ *
   *  지연 로드 묶음 (1.7.0)
   * ================================================================ *
   *  글 보기(B)·글쓰기 도우미(C) 코드는 전역 번들에 넣지 않고 별도 파일(`dist/js/<묶음>.js`)로 둔다.
   *  기능이 켜져 있고 그 화면일 때만 `<script>` 하나를 넣어 불러온다(꺼져 있으면 요청 0).
   *  - 묶음 파일은 `window.__G7Ckeditor5Superpack.chunk(이름, function (core) { … })` 를 부르고,
   *    그 안에서 `core.section({ load: 'chunk', … })` 로 섹션을 등록한다. 등록 뒤 두 스캔을 다시 돈다.
   *  - 주소는 코어 공개 에셋 경로(`/api/plugins/assets/<id>/<경로>`, 확장자 없는 모드면 `?file=`)에
   *    `cache_version` 을 붙인다. 확장을 갱신하면 코어가 이 값을 바꾼다.
   *  - 묶음 선언(`declareChunk`)은 `want(cfg)`(설정)·`where(cfg)`(화면)·`phase`(visitor|editor)를 갖는다.
   */

  var chunks = {}; // 이름 -> { spec, state: idle|loading|ready|error }

  function declareChunk(spec) {
    chunks[spec.name] = { spec: spec, state: 'idle' };
  }

  /** 묶음 파일 주소 */
  function chunkUrl(name) {
    var c = window.G7Config || {};
    var path = 'dist/js/' + name + '.js';
    var v = c.cache_version;
    var mode = c.assetUrlMode || window.__g7AssetUrlMode || 'extension';
    var base = '/api/plugins/assets/' + IDENTIFIER;
    if (mode === 'extensionless') {
      return base + '?file=' + encodeURIComponent(path) + (v != null ? '&v=' + encodeURIComponent(v) : '');
    }
    return base + '/' + path + (v != null ? '?v=' + encodeURIComponent(v) : '');
  }

  /** 이 단계(visitor|editor)의 묶음 중 필요한 것을 불러온다. 스캔 첫머리에서 부른다. */
  function ensureChunks(cfg, phase) {
    for (var name in chunks) {
      if (!Object.prototype.hasOwnProperty.call(chunks, name)) continue;
      var c = chunks[name];
      if (c.state !== 'idle' || c.spec.phase !== phase) continue;
      var ok = false;
      try { ok = !!(c.spec.want(cfg) && c.spec.where(cfg)); } catch (e) { warnOnce('chunk ' + name + ' (check)', e); }
      if (ok) loadChunk(name);
    }
  }

  function loadChunk(name) {
    var c = chunks[name];
    c.state = 'loading';
    try {
      var s = document.createElement('script');
      s.async = true;
      s.src = chunkUrl(name);
      s.setAttribute('data-ck5sp-chunk', name);
      s.onerror = function () { c.state = 'error'; warnOnce('chunk ' + name, 'load failed'); };
      (document.head || document.body).appendChild(s);
    } catch (e) {
      c.state = 'error';
      warnOnce('chunk ' + name, e);
    }
  }

  /** 묶음 파일이 부른다. 선언되지 않았거나 이미 받은 묶음은 무시한다. */
  function acceptChunk(name, factory) {
    var c = chunks[name];
    if (!c || c.state === 'ready' || typeof factory !== 'function') return;
    c.state = 'ready';
    try { factory(core); } catch (e) { warnOnce('chunk ' + name, e); }
    window.setTimeout(kick, 0);
  }

  /* ---- 켜짐 판정 ---- */

  /** 로그인 사용자 uuid(코어 전역 상태 `_global.currentUser.uuid`), 없으면 '' */
  function currentUserUuid() {
    try {
      var st = (window.G7Core && window.G7Core.state && window.G7Core.state.get && window.G7Core.state.get()) || {};
      var u = (st._global && st._global.currentUser) || st.currentUser;
      return u && u.uuid ? String(u.uuid) : '';
    } catch (e) { return ''; }
  }

  /** 글 보기 기능 중 하나라도 켜져 있으면 true */
  function viewWanted(cfg) {
    return !!(cfg.viewToc || cfg.viewLightbox || cfg.viewFold || cfg.viewReadTime);
  }

  /** 글쓰기 도우미 묶음이 필요한가: 로그인 사용자 + 사용자 글쓰기·수정 화면 + 기능 하나라도 켜짐 */
  function writeWanted(cfg) {
    return !!((cfg.writeDraft || cfg.writeCount) && routeKind() === 'write' && currentUserUuid());
  }

  declareChunk({
    name: 'view',
    phase: 'visitor',
    want: viewWanted,
    where: function () { return !!findMainBody(); }
  });

  declareChunk({
    name: 'write',
    phase: 'editor',
    want: writeWanted,
    where: function () { return postEditorContainers(document).length > 0; }
  });

  // 글자 수(1.7.0): 켜져 있으면 빌드 내장 WordCount 를 사용자 글쓰기 화면의 본문 에디터에만 더한다.
  // 플러그인은 에디터 생성 때만 넣을 수 있어 전역에 둔다(화면 표시는 write 묶음, 로그인 사용자만).
  // 새로 고침 직후에는 에디터가 로그인 상태보다 먼저 만들어질 수 있어, 여기서는 로그인을 따지지 않는다.
  core.editorConfig(function (el, cfg) {
    var CK = window.CKEDITOR;
    if (!cfg || !CK || !CK.WordCount || !isPostEditorEl(el)) return cfg;
    if (!readSettings().writeCount || routeKind() !== 'write') return cfg;
    var plugins = Array.isArray(cfg.plugins) ? cfg.plugins : [];
    var extra = Array.isArray(cfg.extraPlugins) ? cfg.extraPlugins : [];
    if (plugins.indexOf(CK.WordCount) !== -1 || extra.indexOf(CK.WordCount) !== -1) return cfg;
    return Object.assign({}, cfg, { extraPlugins: extra.concat([CK.WordCount]) });
  });

  // 묶음이 쓰는 코어 도우미(묶음은 IIFE 밖에서 평가되므로 core 로만 받는다)
  core.t = function (key, fallback) { return t(key, fallback); };
  core.esc = esc;
  core.warnOnce = warnOnce;
  core.logger = logger;
  core.readSettings = readSettings;
  core.isEditingArea = isEditingArea;
  core.editorInstanceNear = editorInstanceNear;
  core.findMainBody = findMainBody;
  core.routeKind = routeKind;
  core.chunkUrl = chunkUrl;
  core.isPostEditorEl = isPostEditorEl;
  core.postEditorCss = postEditorCss;
  core.currentUserUuid = currentUserUuid;
  core.writeWanted = writeWanted;
  core.badgeHangsBelow = badgeHangsBelow;
  core.poweredByBadgeBelow = poweredByBadgeBelow;

  /* ================================================================ *
   *  통합 스캔
   * ================================================================ */

  // 방문자 처리는 등록된 섹션을 order 순으로 부른다(06-registry). 섹션 순서: 마크다운 10 → 코드 복사 20
  // → 동영상 30 → SNS 40 → 링크 카드 50.
  function scan(root) {
    root = root || document;
    var cfg = readSettings();
    pruneVisibleWaits();
    try { ensureChunks(cfg, 'visitor'); } catch (e) { warnOnce('chunks (visitor)', e); }
    if (!visitorGateOpen(cfg)) { runGateClosedVisitors(root, cfg); return; }

    var contents;
    try { contents = root.querySelectorAll('.ck-content'); } catch (e) { return; }
    if (!contents.length && root !== document) return;
    if (!contents.length) contents = document.querySelectorAll('.ck-content');
    if (!contents.length) return;

    var ctx = newVisitorContext();

    for (var c = 0; c < contents.length; c++) {
      var scope = contents[c];
      if (isEditingArea(scope)) continue; // 편집 영역은 방문자 변환 대상이 아니다
      runVisitors(scope, cfg, ctx);
    }

    runVisitorEnds(ctx, cfg);
  }

  /* ================================================================ *
   *  공용 화면 진입 관찰자 (1.7.0)
   * ================================================================ *
   *  IntersectionObserver 하나를 모든 기능이 같이 쓴다(섹션은 자기 관찰자를 만들지 않는다).
   *  `core.whenVisible(el, fn)`: el 이 화면(위아래 400px 여유 포함)에 들어오면 fn(el) 을 한 번 부른다.
   *  관찰자가 없는 브라우저는 바로 부른다. 화면에서 떨어져 나간 대상은 방문자 스캔마다 관찰을 푼다.
   */
  var visObserver = null;
  var visWaits = []; // { el, fns }

  function runVisibleFns(w) {
    for (var i = 0; i < w.fns.length; i++) {
      try { w.fns[i](w.el); } catch (e) { warnOnce('whenVisible', e); }
    }
  }

  function onIntersect(entries) {
    for (var i = 0; i < entries.length; i++) {
      if (!entries[i].isIntersecting && !(entries[i].intersectionRatio > 0)) continue;
      var el = entries[i].target;
      for (var j = 0; j < visWaits.length; j++) {
        if (visWaits[j].el !== el) continue;
        var w = visWaits.splice(j, 1)[0];
        if (visObserver) visObserver.unobserve(el);
        runVisibleFns(w);
        break;
      }
    }
  }

  function whenVisible(el, fn) {
    if (!el || typeof fn !== 'function') return;
    if (typeof IntersectionObserver === 'undefined') { runVisibleFns({ el: el, fns: [fn] }); return; }
    for (var i = 0; i < visWaits.length; i++) {
      if (visWaits[i].el === el) { visWaits[i].fns.push(fn); return; }
    }
    if (!visObserver) visObserver = new IntersectionObserver(onIntersect, { rootMargin: '400px 0px' });
    visWaits.push({ el: el, fns: [fn] });
    visObserver.observe(el);
  }

  /** 문서에서 떨어져 나간 대기 대상을 정리한다(React 가 본문을 다시 넣은 경우 등). */
  function pruneVisibleWaits() {
    if (!visWaits.length) return;
    visWaits = visWaits.filter(function (w) {
      if (w.el.isConnected !== false) return true;
      if (visObserver) visObserver.unobserve(w.el);
      return false;
    });
  }

  core.whenVisible = whenVisible;

  /* ================================================================ *
   *  관찰자 · 부팅
   * ================================================================ */

  // 스케줄러: 감시기 하나가 방문자·편집기 스캔 요청을 낸다. 두 요청의 타이머는 따로 둔다
  // (방문자 200ms 트레일링, 편집기 250ms 고정 창). 해제는 하지 않는다(페이지 수명).
  var observer = null;
  var rescanTimer = null;
  var editorScanTimer = null;

  /** 추가된 요소 중 .ck-content 이거나 그 안이거나 그것을 품은 것이 있으면 true(방문자 스캔 조건) */
  function hasContentAddition(records) {
    return records.some(function (r) {
      return Array.prototype.some.call(r.addedNodes, function (n) {
        return n.nodeType === 1
          && ((n.matches && (n.matches('.ck-content') || n.matches('.ck-content *')))
            || (n.querySelector && n.querySelector('.ck-content')));
      });
    });
  }

  /** 방문자 스캔 요청 */
  function requestVisitorScan() {
    // 트레일링 디바운스 — 대기 중이어도 타이머를 새로 잡는다. (기존엔 rescanTimer!==null 이면
    // 이벤트를 버려서, 콘텐츠가 두 번에 나눠 들어오면 뒤엣것을 놓쳤다.) scan() 은 멱등이라
    // 자기 변경으로 옵저버가 한 번 더 울려도 no-op 스캔 1회 후 멎는다.
    if (rescanTimer !== null) window.clearTimeout(rescanTimer);
    rescanTimer = window.setTimeout(function () {
      rescanTimer = null;
      scan(document);
    }, 200);
  }

  /** 편집기 스캔 요청: 첫 요청 기준 고정 창(대기 중이면 버린다) */
  function requestEditorScan() {
    if (editorScanTimer !== null) return;
    editorScanTimer = window.setTimeout(function () { editorScanTimer = null; scanEditors(); }, 250);
  }

  /** 방문자 스캔 뒤 편집기 스캔, 같은 자리에서 동기로 */
  function kick() {
    scan(document);
    scanEditors();
  }

  function ensureObserver() {
    if (observer || typeof MutationObserver === 'undefined') return;
    observer = new MutationObserver(function (records) {
      // 같은 변경 묶음에서 방문자 요청(조건부)이 먼저, 편집기 요청(무조건)이 그다음.
      // 방문자 판정이 실패해도 편집기 요청은 막지 않는다.
      var hit = false;
      try { hit = hasContentAddition(records); } catch (e) { warnOnce('scan observer', e); }
      if (hit) requestVisitorScan();
      requestEditorScan();
    });
    observer.observe(document.body, { childList: true, subtree: true });
  }

  function run() {
    runBoots(readSettings());
    ensureObserver();
    if (window.requestAnimationFrame) {
      requestAnimationFrame(function () { requestAnimationFrame(kick); });
    } else {
      kick();
    }
    window.setTimeout(kick, 400);
    window.setTimeout(kick, 900);
  }

  /* ================================================================ *
   *  마크다운 문법 → 서식 (렌더 시점 변환)
   * ================================================================ */

  var MD_STYLE_ID = 'ck5-md-style';

  function injectMarkdownStyle() {
    if (document.getElementById(MD_STYLE_ID)) return;
    var el = document.createElement('style');
    el.id = MD_STYLE_ID;
    /* 방문자 화면(HtmlContent)은 Tailwind Preflight 가 h1~h6 를 font-size/weight:inherit 로,
       ul/ol 를 list-style:none;padding:0 으로 리셋한다. 이 사이트엔 @tailwindcss/typography
       (`prose`) base 가 로드돼 있지 않아 `prose-h3:text-lg` 같은 유틸도 무효 → 우리가 만든
       <h3>/<ul> 등이 본문 텍스트와 똑같이 보인다. blockquote/code 처럼 생성 요소를 직접 스타일한다.
       (레이어 없는 <style> 이라 @layer base 인 Preflight 보다 캐스케이드 우선.) */
    el.textContent = ''
      + '.ck-content blockquote[data-ck5-md]{border-left:3px solid #cbd5e1;padding-left:.9em;color:#475569;margin:.8em 0;}'
      + 'html.dark .ck-content blockquote[data-ck5-md]{border-color:#475569;color:#94a3b8;}'
      + '.ck-content h1[data-ck5-md]{font-size:1.8em;font-weight:700;line-height:1.25;margin:.9em 0 .45em;}'
      + '.ck-content h2[data-ck5-md]{font-size:1.5em;font-weight:700;line-height:1.3;margin:.85em 0 .4em;}'
      + '.ck-content h3[data-ck5-md]{font-size:1.25em;font-weight:700;line-height:1.35;margin:.75em 0 .35em;}'
      + '.ck-content ul[data-ck5-md]{list-style:disc outside;padding-left:1.7em;margin:.6em 0;}'
      + '.ck-content ol[data-ck5-md]{list-style:decimal outside;padding-left:1.9em;margin:.6em 0;}'
      + '.ck-content ul[data-ck5-md]>li, .ck-content ol[data-ck5-md]>li{display:list-item;margin:.2em 0;}'
      + '.ck-content [data-ck5-md-inline] strong, .ck-content [data-ck5-md] strong{font-weight:700;}'
      + '.ck-content [data-ck5-md-inline] em, .ck-content [data-ck5-md] em{font-style:italic;}'
      + '.ck-content a[data-ck5-mda]{color:#2563eb;text-decoration:underline;}'
      + 'html.dark .ck-content a[data-ck5-mda]{color:#60a5fa;}'
      /* 표·구분선: CKEditor 5 content styles(표/HorizontalLine) 값에 맞춤. 열이 많은 표는 가로 스크롤. */
      + '.ck-content figure.table[data-ck5-md]{display:block;overflow-x:auto;margin:.9em 0;}'
      + '.ck-content figure.table[data-ck5-md]>table{border-collapse:collapse;border-spacing:0;width:100%;border:1px double #b3b3b3;}'
      + '.ck-content figure.table[data-ck5-md] th, .ck-content figure.table[data-ck5-md] td{min-width:2em;padding:.4em;border:1px solid #bfbfbf;text-align:left;vertical-align:top;}'
      + '.ck-content figure.table[data-ck5-md] th{font-weight:700;background:rgba(0,0,0,.05);}'
      + 'html.dark .ck-content figure.table[data-ck5-md]>table, html.dark .ck-content figure.table[data-ck5-md] th, html.dark .ck-content figure.table[data-ck5-md] td{border-color:#475569;}'
      + 'html.dark .ck-content figure.table[data-ck5-md] th{background:rgba(255,255,255,.06);}'
      + '.ck-content hr[data-ck5-md]{margin:15px 0;height:4px;background:#dedede;border:0;}'
      + 'html.dark .ck-content hr[data-ck5-md]{background:#475569;}';
    document.head.appendChild(el);
  }

  function mdEsc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  /** 한 텍스트 조각에 인라인 마크다운 적용 → HTML 문자열 (입력은 먼저 escape). */
  function mdInline(str, cfg) {
    var out = mdEsc(str);
    var stash = [];
    var keep = function (html) { stash.push(html); return '\u0001' + (stash.length - 1) + '\u0001'; };
    if (cfg.mdCode) {
      out = out.replace(/`([^`\n]+?)`/g, function (_, c) { return keep('<code data-ck5-mdc="1">' + c + '</code>'); });
    }
    if (cfg.mdLink) {
      out = out.replace(/\[([^\]\n]{1,200}?)\]\((https?:\/\/[^\s)]{1,500}?)\)/g, function (_, label, u) {
        return keep('<a data-ck5-mda="1" href="' + u.replace(/"/g, '%22') + '" target="_blank" rel="noopener noreferrer">' + label + '</a>');
      });
    }
    if (cfg.mdBold) {
      out = out.replace(/\*\*([^\s*][^*\n]*?[^\s*]|[^\s*])\*\*/g, '<strong>$1</strong>');
    }
    if (cfg.mdItalic) {
      out = out.replace(/(^|[^*\w])\*([^\s*][^*\n]*?[^\s*]|[^\s*])\*(?!\*)/g, '$1<em>$2</em>');
    }
    out = out.replace(/\u0001(\d+)\u0001/g, function (_, i) { return stash[+i]; });
    return out;
  }

  /** el 의 텍스트 노드들에 인라인 마크다운 적용 (사용자가 이미 서식 준 요소는 스킵). */
  function mdApplyInline(el, cfg) {
    if (!el || el.dataset.ck5MdInline === '1') return;
    if (el.querySelector('a, strong, b, em, i, code, s, u, mark, sub, sup')) { el.dataset.ck5MdInline = '1'; return; }
    var walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, null);
    var textNodes = [], n;
    while ((n = walker.nextNode())) {
      if (n.parentElement && n.parentElement.closest('code, pre, a')) continue;
      textNodes.push(n);
    }
    textNodes.forEach(function (tn) {
      var raw = tn.nodeValue;
      if (!/[*`[]/.test(raw)) return;
      var html = mdInline(raw, cfg);
      if (html === mdEsc(raw)) return;
      try {
        var frag = document.createRange().createContextualFragment(html);
        tn.parentNode.replaceChild(frag, tn);
      } catch (e) {}
    });
    el.dataset.ck5MdInline = '1';
  }

  /** 구분선 줄: 같은 기호 3개 이상만(`---`, `***`, `___`), 공백·다른 문자 섞이면 아님. */
  var MD_HR_RE = /^(?:-{3,}|\*{3,}|_{3,})$/;
  /** GFM 표 구분 행: `|---|:---:|` 형태, 파이프 필수(파이프 없는 `---` 는 구분선). 정렬 표기는 무시. */
  var MD_TABLE_DELIM_RE = /^\|?[ \t]*:?-+:?[ \t]*(?:\|[ \t]*:?-+:?[ \t]*)*\|?$/;

  /** 표 한 행 → 셀 문자열 배열 (양끝 파이프 제거, `\|` 는 셀 안의 문자 `|`). */
  function mdTableCells(line) {
    var s = line.trim();
    if (s.charAt(0) === '|') s = s.slice(1);
    if (s.slice(-1) === '|' && s.slice(-2) !== '\\|') s = s.slice(0, -1);
    var cells = [], buf = '';
    for (var i = 0; i < s.length; i++) {
      var ch = s.charAt(i);
      if (ch === '\\' && s.charAt(i + 1) === '|') { buf += '|'; i++; }
      else if (ch === '|') { cells.push(buf.trim()); buf = ''; }
      else buf += ch;
    }
    cells.push(buf.trim());
    return cells;
  }

  /** header 줄 + 다음 줄이 GFM 표 시작(헤더·구분 행 열 수 일치)이면 열 수, 아니면 0. */
  function mdTableCols(header, delim) {
    if (!header || !delim || header.indexOf('|') < 0 || delim.indexOf('|') < 0) return 0;
    if (!MD_TABLE_DELIM_RE.test(delim)) return 0;
    var n = mdTableCells(header).length;
    return n === mdTableCells(delim).length ? n : 0;
  }

  /**
   * `.ck-content` 안의 마크다운 문법을 실제 서식으로 바꾼다 (방문자 화면 전용 — 편집기
   * editable 에서는 실행 안 함). 다른 승격 패스보다 먼저 돌아 링크가 `<a>` 가 된 뒤
   * SNS/OG 카드 로직이 걸리게 한다.
   *
   * 오탐 방지: 블록 변환은 **줄 전체가 문법에 정확히 맞고**(공백 필수), 그 `<p>` 에 자식
   * 엘리먼트가 없을 때만. 목록·순서목록은 **2줄 이상 연속**일 때만(단일 "- 문장" 무시).
   * 기울임(`*x*`)은 기본 꺼짐. 사용자가 에디터 버튼으로 서식을 준 문단은 인라인 변환 스킵.
   */
  function renderMarkdown(scope, cfg) {
    if (isEditingArea(scope)) return; // 편집 중에는 변환 안 함

    // 블록 패스 + 인라인 패스 모두 멱등(변환 요소에 data-ck5-md* 마커). 스캔마다 다시 돌아도
    // 이미 변환된 건 건너뛰므로, 콘텐츠가 뒤늦게/다시 렌더돼도 스스로 따라잡는다.
    {
      injectMarkdownStyle();

      // Pasted markdown is often stored by CKEditor as <p>line1<br>line2<br>line3</p>
      // (soft breaks). The block logic below assumes one line per <p>, so split any
      // text-plus-<br>-only <p> that contains at least one block-markdown line into
      // one <p> per <br> segment. Non-markdown multi-line paragraphs are left alone.
      var BLOCK_MD_RE = /^(?:#{1,3}[ \t]|[-*+][ \t]|\d{1,3}\.[ \t]|>[ \t]?|```)/;
      var splitTargets = [];
      for (var si = 0; si < scope.children.length; si++) {
        var sc = scope.children[si];
        if (sc.dataset && sc.dataset.ck5Md) continue;
        if (!/^(P|DIV)$/.test(sc.tagName)) continue;
        if (sc.closest('.ck5-video, .' + EMBED_WRAPPER_CLASS + ', .ck5-linkcard, pre')) continue;
        if (!sc.querySelector('br')) continue;
        var onlyTextAndBr = true;
        for (var cn = sc.firstChild; cn; cn = cn.nextSibling) {
          if (cn.nodeType === 1 && cn.tagName !== 'BR') { onlyTextAndBr = false; break; }
        }
        if (onlyTextAndBr) splitTargets.push(sc);
      }
      splitTargets.forEach(function (pEl) {
        var segs = [], buf = '';
        for (var n = pEl.firstChild; n; n = n.nextSibling) {
          if (n.nodeType === 1 && n.tagName === 'BR') { segs.push(buf); buf = ''; }
          else if (n.nodeType === 3) buf += n.nodeValue;
        }
        segs.push(buf);
        var anyMd = segs.some(function (s) { return BLOCK_MD_RE.test((s || '').replace(/ /g, ' ').trim()); });
        if (!anyMd && (cfg.mdTable || cfg.mdHr)) {
          var tl = segs.map(function (s) { return (s || '').replace(/ /g, ' ').trim(); });
          anyMd = tl.some(function (s, ti) {
            return (cfg.mdHr && MD_HR_RE.test(s)) || (cfg.mdTable && mdTableCols(s, tl[ti + 1]) > 0);
          });
        }
        if (!anyMd) return;
        var frag = document.createDocumentFragment();
        segs.forEach(function (s) {
          var np = document.createElement('p');
          if ((s || '').replace(/ /g, ' ').trim() === '') np.appendChild(document.createElement('br'));
          else np.textContent = s;
          frag.appendChild(np);
        });
        pEl.replaceWith(frag);
      });

      var kids = [];
      for (var i = 0; i < scope.children.length; i++) {
        var k = scope.children[i];
        // 이미 변환된 블록(제목·목록·인용·코드·표·구분선)은 재스캔 때도 kids 에 "경계"로 남긴다.
        // 빠지면 그 앞뒤 줄이 연속으로 보여, 페이지의 반복 스캔에서 `- a` / `# 제목` / `- b` 가
        // 한 목록으로 합쳐지고 제목 뒤로 밀린다. 경계는 pure() 가 false 라 어떤 변환 대상도 아니다.
        if (k.dataset && k.dataset.ck5Md) { kids.push(k); continue; }
        if (/^(P|DIV)$/.test(k.tagName) && !k.closest('.ck5-video, .' + EMBED_WRAPPER_CLASS + ', .ck5-linkcard, pre')) kids.push(k);
      }
      var lineOf = function (el) {
        if (el.querySelector('br')) return null; // residual <br> <p> (not a split target) -> hold off block convert
        return (el.textContent || '').replace(/ /g, ' ').trim();
      };
      var pure = function (el) { return !(el.dataset && el.dataset.ck5Md) && !el.querySelector('*'); };
      var mergeList = function (kids, start, re, strip, tag) {
        var run = [start], j = start + 1;
        while (j < kids.length) {
          var l = lineOf(kids[j]);
          if (l && re.test(l) && pure(kids[j])) { run.push(j); j++; } else break;
        }
        if (run.length < 2) return -1;
        var list = document.createElement(tag);
        list.dataset.ck5Md = '1';
        run.forEach(function (ri) {
          var li = document.createElement('li');
          li.textContent = lineOf(kids[ri]).replace(strip, '');
          list.appendChild(li);
        });
        kids[run[0]].replaceWith(list);
        for (var d = run.length - 1; d >= 1; d--) kids[run[d]].remove();
        return run[run.length - 1];
      };

      var p = 0;
      while (p < kids.length) {
        var el = kids[p];
        var line = lineOf(el);
        if (line === null || line === '' || !pure(el)) { p++; continue; }

        var hm = cfg.mdHeading && line.match(/^(#{1,3})[ \t]+(\S.*)$/);
        if (hm) {
          var h = document.createElement('h' + hm[1].length);
          h.textContent = hm[2];
          h.dataset.ck5Md = '1';
          el.replaceWith(h); kids[p] = h; p++; continue;
        }
        if (cfg.mdList && /^[-*+][ \t]+\S/.test(line)) {
          var e1 = mergeList(kids, p, /^[-*+][ \t]+\S/, /^[-*+][ \t]+/, 'ul');
          if (e1 >= 0) { p = e1 + 1; continue; }
        }
        if (cfg.mdList && /^\d{1,3}\.[ \t]+\S/.test(line)) {
          var e2 = mergeList(kids, p, /^\d{1,3}\.[ \t]+\S/, /^\d{1,3}\.[ \t]+/, 'ol');
          if (e2 >= 0) { p = e2 + 1; continue; }
        }
        if (cfg.mdQuote && /^>[ \t]?/.test(line)) {
          var qrun = [p], qj = p + 1;
          while (qj < kids.length) {
            var q2 = lineOf(kids[qj]);
            if (q2 !== null && /^>[ \t]?/.test(q2) && pure(kids[qj])) { qrun.push(qj); qj++; } else break;
          }
          var bq = document.createElement('blockquote');
          bq.dataset.ck5Md = '1';
          qrun.forEach(function (ri, idx) {
            if (idx) bq.appendChild(document.createElement('br'));
            bq.appendChild(document.createTextNode(lineOf(kids[ri]).replace(/^>[ \t]?/, '')));
          });
          kids[qrun[0]].replaceWith(bq);
          for (var d3 = qrun.length - 1; d3 >= 1; d3--) kids[qrun[d3]].remove();
          p = qrun[qrun.length - 1] + 1; continue;
        }
        if (cfg.mdCode && /^```/.test(line)) {
          var end = -1;
          for (var f = p + 1; f < kids.length; f++) {
            var fl = lineOf(kids[f]);
            if (fl !== null && /^```\s*$/.test(fl) && !kids[f].dataset.ck5Md) { end = f; break; }
          }
          if (end > p) {
            var pre = document.createElement('pre');
            pre.className = 'ck5-md-pre'; pre.dataset.ck5Md = '1';
            var code = document.createElement('code');
            var lines = [];
            for (var g = p + 1; g < end; g++) lines.push(kids[g].textContent || '');
            code.textContent = lines.join('\n');
            pre.appendChild(code);
            kids[p].replaceWith(pre);
            for (var d4 = end; d4 >= p + 1; d4--) kids[d4].remove();
            p = end + 1; continue;
          }
        }
        // 표·구분선은 기존 요소 판정이 모두 빗나간 줄에만 적용(기존 변환 결과 불변).
        if (cfg.mdTable && p + 1 < kids.length && pure(kids[p + 1])) {
          var cols = mdTableCols(line, lineOf(kids[p + 1]));
          if (cols > 0) {
            var rowEnd = p + 2;
            while (rowEnd < kids.length) {
              var rl = lineOf(kids[rowEnd]);
              if (rl && rl.indexOf('|') >= 0 && pure(kids[rowEnd])) rowEnd++; else break;
            }
            var fig = document.createElement('figure');
            fig.className = 'table';
            fig.dataset.ck5Md = '1';
            var tbl = document.createElement('table');
            var addRow = function (parent, text, cellTag) {
              var tr = document.createElement('tr');
              var cells = mdTableCells(text);
              for (var ci = 0; ci < cols; ci++) {
                var cell = document.createElement(cellTag);
                cell.innerHTML = mdInline(ci < cells.length ? cells[ci] : '', cfg);
                cell.dataset.ck5MdInline = '1';
                tr.appendChild(cell);
              }
              parent.appendChild(tr);
            };
            var thead = document.createElement('thead');
            addRow(thead, line, 'th');
            tbl.appendChild(thead);
            if (rowEnd > p + 2) {
              var tbody = document.createElement('tbody');
              for (var r = p + 2; r < rowEnd; r++) addRow(tbody, lineOf(kids[r]), 'td');
              tbl.appendChild(tbody);
            }
            fig.appendChild(tbl);
            kids[p].replaceWith(fig);
            for (var d5 = rowEnd - 1; d5 >= p + 1; d5--) kids[d5].remove();
            kids.splice(p, rowEnd - p, fig);
            p++; continue;
          }
        }
        if (cfg.mdHr && MD_HR_RE.test(line)) {
          // 방문자 화면 전용 렌더라 에디터의 HorizontalLine 로드 여부와 무관하게 <hr>.
          // 토글이 꺼져 있으면 건드리지 않아 원문 글자(`---`) 그대로 보인다.
          var hrEl = document.createElement('hr');
          hrEl.dataset.ck5Md = '1';
          el.replaceWith(hrEl); kids[p] = hrEl; p++; continue;
        }
        p++;
      }
    }

    // 인라인 패스
    var inlineEls = scope.querySelectorAll('p, h1, h2, h3, li, blockquote');
    for (var m = 0; m < inlineEls.length; m++) {
      var ie = inlineEls[m];
      if (ie.closest('.ck5-video, .' + EMBED_WRAPPER_CLASS + ', .ck5-linkcard, pre')) continue;
      mdApplyInline(ie, cfg);
    }
  }

  // 다른 승격 패스보다 먼저 돌아 링크가 <a> 가 된 뒤 SNS/카드 패스가 걸리게 한다(order 10 = 맨 앞).
  core.section({
    name: 'markdown',
    scope: 'visitor',
    order: 10,
    load: 'eager',
    gate: function (cfg) { return cfg.mdEnabled; },
    enabled: function (cfg) { return cfg.mdEnabled; },
    styles: [MD_STYLE_ID],
    visitor: renderMarkdown
  });

  /* ================================================================ *
   *  SNS 임베드
   * ================================================================ */

  var EMBED_STYLE_ID = 'ck5-media-embed-style';

  var LABELS = { youtube: 'YouTube', twitter: 'X', instagram: 'Instagram', tiktok: 'TikTok', unknown: '' };

  var SCRIPTS = {
    twitter: {
      id: 'ck5-embed-twitter',
      src: 'https://platform.twitter.com/widgets.js',
      process: function () { if (window.twttr && window.twttr.widgets && window.twttr.widgets.load) window.twttr.widgets.load(); }
    },
    instagram: {
      id: 'ck5-embed-instagram',
      src: 'https://www.instagram.com/embed.js',
      process: function () { if (window.instgrm && window.instgrm.Embeds && window.instgrm.Embeds.process) window.instgrm.Embeds.process(); }
    },
    tiktok: {
      id: 'ck5-embed-tiktok',
      src: 'https://www.tiktok.com/embed.js',
      process: function () { reinjectTiktok(); }
    }
  };

  function bare(rawUrl) {
    return String(rawUrl).trim().replace(/^https?:\/\//i, '').replace(/^www\./i, '');
  }

  function detectPlatform(rawUrl) {
    var u = bare(rawUrl);
    if (/^(youtube\.com\/(watch\?|shorts\/|embed\/|live\/|v\/)|youtu\.be\/|m\.youtube\.com\/)/i.test(u)) return 'youtube';
    if (/^(twitter\.com|x\.com)\/[^/]+\/status(?:es)?\/\d+/i.test(u)) return 'twitter';
    if (/^instagram\.com\/(p|reel|reels|tv)\//i.test(u)) return 'instagram';
    if (/^(?:vm|vt)\.tiktok\.com\//i.test(u) || /^tiktok\.com\/(@[^/]+\/video\/\d+|t\/|embed\/)/i.test(u)) return 'tiktok';
    return 'unknown';
  }

  function youtubeId(rawUrl) {
    var u = bare(rawUrl);
    var m = u.match(/^youtu\.be\/([\w-]{6,})/i)
      || u.match(/[?&]v=([\w-]{6,})/i)
      || u.match(/^(?:m\.)?youtube\.com\/(?:shorts|embed|live|v)\/([\w-]{6,})/i);
    return m ? m[1] : null;
  }

  /** 임베드용 정규 URL — 추적/동의 파라미터 제거 (임베드 파서가 빈 박스를 만드는 원인) */
  function canonicalUrl(rawUrl, platform) {
    var noHash = String(rawUrl).trim().split('#')[0];
    var path = noHash.split('?')[0];
    var m;
    switch (platform) {
      case 'twitter':
        m = bare(path).match(/^(twitter\.com|x\.com)\/([^/]+)\/status(?:es)?\/(\d+)/i);
        return m ? 'https://' + m[1].toLowerCase() + '/' + m[2] + '/status/' + m[3] : path;
      case 'instagram':
        m = bare(path).match(/^instagram\.com\/(p|reel|reels|tv)\/([\w-]+)/i);
        return m ? 'https://www.instagram.com/' + (m[1] === 'reels' ? 'reel' : m[1]) + '/' + m[2] + '/' : path;
      case 'tiktok':
        m = bare(path).match(/^tiktok\.com\/(@[^/]+)\/video\/(\d+)/i);
        return m ? 'https://www.tiktok.com/' + m[1] + '/video/' + m[2] : path;
      case 'youtube': {
        var id = youtubeId(rawUrl);
        return id ? 'https://www.youtube.com/watch?v=' + id : path;
      }
      default:
        return path;
    }
  }

  /** 항상 남는 하단 링크 — pill 버튼, 화살표 없음 */
  function footLink(url, platform) {
    var label = LABELS[platform]
      ? t('content.media_embed.view_on', LABELS[platform] + '에서 보기').replace('{platform}', LABELS[platform])
      : t('content.media_embed.open_link', '링크 열기');
    return '<div class="ck5-media-embed__foot">'
      + '<a class="ck5-media-embed__btn" href="' + esc(url) + '" target="_blank" rel="noopener noreferrer">' + esc(label) + '</a>'
      + '</div>';
  }

  function unsupportedFallback(url) {
    return '<div class="ck5-media-embed__notice">'
      + esc(t('content.media_embed.unsupported', '지원하지 않는 임베드입니다. 링크로 표시합니다.'))
      + '</div>'
      + footLink(url, 'unknown');
  }

  function embedMarkup(platform, url, rawUrl) {
    var m;
    switch (platform) {
      case 'youtube': {
        var id = youtubeId(rawUrl);
        if (!id) return unsupportedFallback(url);
        var shortsClass = /\/shorts\//i.test(rawUrl) ? ' ck5-media-embed__yt--shorts' : '';
        // 1.7.0 facade: 처음에는 썸네일(유튜브 이미지 서버)과 재생 버튼만. 누르면 iframe 을 만든다(ytFacadePlay).
        return '<div class="ck5-media-embed__yt' + shortsClass + '" data-ck5-yt="' + esc(id) + '">'
          + '<button type="button" class="ck5-media-embed__ytplay" aria-label="' + esc(t('content.media_embed.play', 'YouTube 동영상 재생')) + '">'
          + '<img class="ck5-media-embed__ytthumb" src="https://i.ytimg.com/vi/' + esc(id) + '/hqdefault.jpg" alt="" '
          + 'loading="lazy" decoding="async" referrerpolicy="no-referrer">'
          + '<span class="ck5-media-embed__yticon" aria-hidden="true"></span>'
          + '</button>'
          + '</div>'
          + footLink(url, platform);
      }
      case 'twitter':
        return '<blockquote class="twitter-tweet" data-dnt="true"><a href="' + esc(url) + '"></a></blockquote>' + footLink(url, platform);
      case 'instagram':
        return '<blockquote class="instagram-media" data-instgrm-permalink="' + esc(url) + '" data-instgrm-version="14" '
          + 'style="max-width:540px;width:100%;margin:0 auto;"><a href="' + esc(url) + '"></a></blockquote>'
          + footLink(url, platform);
      case 'tiktok': {
        m = url.match(/\/video\/(\d+)/);
        var idAttr = m ? ' data-video-id="' + esc(m[1]) + '"' : '';
        return '<blockquote class="tiktok-embed" cite="' + esc(url) + '"' + idAttr + ' '
          + 'style="max-width:605px;min-width:325px;margin:0 auto;"><a href="' + esc(url) + '"></a></blockquote>'
          + footLink(url, platform);
      }
      default:
        return unsupportedFallback(url);
    }
  }

  /* ---- 유튜브 facade (1.7.0) ---- */

  /** 재생 버튼을 눌렀을 때: 버튼 자리에 youtube-nocookie iframe(자동 재생)을 만든다. */
  function ytFacadePlay(btn) {
    var box = btn.closest('[data-ck5-yt]');
    if (!box) return;
    var id = box.getAttribute('data-ck5-yt') || '';
    if (!/^[\w-]{6,}$/.test(id)) return;
    var iframe = document.createElement('iframe');
    iframe.src = 'https://www.youtube-nocookie.com/embed/' + id + '?autoplay=1';
    iframe.title = t('content.media_embed.yt_title', 'YouTube video');
    iframe.setAttribute('frameborder', '0');
    iframe.setAttribute('allow', 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share');
    iframe.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
    iframe.setAttribute('allowfullscreen', '');
    btn.replaceWith(iframe);
    box.setAttribute('data-ck5-yt-playing', '1');
    try { iframe.focus(); } catch (e) {}
  }

  var ytClickBound = false;

  /** 문서 클릭 위임 1개(부팅 때 한 번). 감시기·타이머는 만들지 않는다. */
  function bindYoutubeFacade() {
    if (ytClickBound || typeof document === 'undefined') return;
    ytClickBound = true;
    document.addEventListener('click', function (evt) {
      var btn = evt.target && evt.target.closest ? evt.target.closest('.ck5-media-embed__ytplay') : null;
      if (!btn) return;
      evt.preventDefault();
      try { ytFacadePlay(btn); } catch (e) { warnOnce('youtube facade', e); }
    });
  }

  /** 썸네일을 못 불러오면 그림만 숨긴다(검은 바탕 + 재생 버튼은 그대로). */
  function ytThumbFallback(wrapper) {
    var img = wrapper.querySelector('.ck5-media-embed__ytthumb');
    if (!img) return;
    img.addEventListener('error', function () { img.style.display = 'none'; }, { once: true });
  }

  var scriptStates = {}; // id -> 'loading' | 'ready' | 'error'

  function loadScript(platform) {
    var spec = SCRIPTS[platform];
    var state = scriptStates[spec.id];
    if (state === 'ready') { scheduleProcess(platform); return; }
    if (state === 'loading') return;
    if (document.getElementById(spec.id)) {
      scriptStates[spec.id] = 'ready';
      scheduleProcess(platform);
      return;
    }
    scriptStates[spec.id] = 'loading';
    var s = document.createElement('script');
    s.id = spec.id;
    s.async = true;
    s.src = spec.src;
    s.onload = function () { scriptStates[spec.id] = 'ready'; scheduleProcess(platform); };
    s.onerror = function () {
      scriptStates[spec.id] = 'error';
      logger.warn('임베드 스크립트 로드 실패 (' + platform + ') — 링크로 대체됩니다.');
    };
    document.body.appendChild(s);
  }

  /** TikTok embed.js 재삽입 (동적 삽입분 재스캔용) — 미변환 blockquote 가 남았을 때만 */
  function reinjectTiktok() {
    var bqs = document.querySelectorAll('blockquote.tiktok-embed');
    var pending = false;
    for (var i = 0; i < bqs.length; i++) {
      var bq = bqs[i];
      var next = bq.nextElementSibling;
      if (!bq.querySelector('iframe') && !(next && next.matches && next.matches('iframe'))) { pending = true; break; }
    }
    if (!pending) return;
    var spec = SCRIPTS.tiktok;
    var old = document.getElementById(spec.id);
    if (old) old.remove();
    var s = document.createElement('script');
    s.id = spec.id;
    s.async = true;
    s.src = spec.src;
    document.body.appendChild(s);
    scriptStates[spec.id] = 'ready';
  }

  function scheduleProcess(platform, attempt) {
    attempt = attempt || 0;
    var ready = platform === 'twitter' ? !!(window.twttr && window.twttr.widgets)
      : platform === 'instagram' ? !!(window.instgrm && window.instgrm.Embeds)
      : true;
    if (ready) {
      try { SCRIPTS[platform].process(); } catch (e) { logger.warn('임베드 처리 오류 (' + platform + ')', e); }
      return;
    }
    if (attempt >= 40) return;
    window.setTimeout(function () { scheduleProcess(platform, attempt + 1); }, 300);
  }

  var pendingPlatforms = {};
  var flushTimer = null;

  function queuePlatform(platform) {
    pendingPlatforms[platform] = true;
    if (flushTimer !== null) return;
    flushTimer = window.setTimeout(function () {
      flushTimer = null;
      var list = Object.keys(pendingPlatforms);
      pendingPlatforms = {};
      list.forEach(loadScript);
    }, 50);
  }

  function reprocessPresent() {
    ['twitter', 'instagram', 'tiktok'].forEach(function (p) {
      if (document.querySelector('.' + EMBED_WRAPPER_CLASS + '[data-ck5-embed-platform="' + p + '"]')
        && scriptStates[SCRIPTS[p].id] === 'ready') {
        scheduleProcess(p);
      }
    });
  }

  function injectEmbedStyle(cfg) {
    var existing = document.getElementById(EMBED_STYLE_ID);
    var W = '.' + EMBED_WRAPPER_CLASS;
    var P = function (name) { return W + '[data-ck5-embed-platform="' + name + '"]'; };
    var css = ''
      + W + '{margin:1.1em 0;max-width:100%;text-align:center;}'
      + W + '>iframe,' + W + '>.twitter-tweet{margin-left:auto!important;margin-right:auto!important;}'
      + W + ' blockquote{border:0!important;padding:0!important;margin-left:auto!important;margin-right:auto!important;font-style:normal!important;overflow:visible!important;}'
      + W + '__yt{position:relative;width:100%;max-width:720px;margin:0 auto;aspect-ratio:16/9;background:#000;border-radius:10px;overflow:hidden;}'
      + W + '__yt--shorts{max-width:300px;aspect-ratio:' + cfg.shortsRatio + ';}'
      + W + '__yt>iframe{position:absolute;inset:0;width:100%;height:100%;border:0;}'
      + W + '__ytplay{position:absolute;inset:0;width:100%;height:100%;padding:0;margin:0;border:0;background:#000;cursor:pointer;display:block;}'
      + W + '__ytthumb{width:100%;height:100%;max-width:none;margin:0!important;border-radius:0;object-fit:cover;display:block;opacity:.92;transition:opacity .15s;}'
      + W + '__ytplay:hover ' + W + '__ytthumb,' + W + '__ytplay:focus-visible ' + W + '__ytthumb{opacity:1;}'
      + W + '__yticon{position:absolute;left:50%;top:50%;width:68px;height:48px;margin:-24px 0 0 -34px;border-radius:12px;background:#f00;opacity:.9;box-shadow:0 2px 8px rgba(0,0,0,.35);transition:opacity .15s,transform .15s;}'
      + W + '__yticon::after{content:"";position:absolute;left:27px;top:14px;border-style:solid;border-width:10px 0 10px 17px;border-color:transparent transparent transparent #fff;}'
      + W + '__ytplay:hover ' + W + '__yticon,' + W + '__ytplay:focus-visible ' + W + '__yticon{opacity:1;transform:scale(1.06);}'
      + W + '__ytplay:focus-visible{outline:3px solid #60a5fa;outline-offset:-3px;}'
      + W + '[data-ck5-embed-wait] blockquote{min-height:120px;}'
      + W + '__notice{color:#6b7280;font-size:.875rem;line-height:1.5;margin-bottom:.35em;}'
      + 'html.dark ' + W + '__notice{color:#9ca3af;}'
      + W + '__foot{margin-top:.65em;text-align:center;line-height:1;}'
      + W + '__btn{display:inline-block;padding:6px 16px;border-radius:9999px;font-size:.8125rem;font-weight:600;text-decoration:none;line-height:1.5;background:#e5e7eb;color:#1f2937;transition:background .15s,color .15s,filter .15s;}'
      + W + '__btn:hover{background:#d1d5db;}'
      + 'html.dark ' + W + '__btn{background:#374151;color:#f3f4f6;}'
      + 'html.dark ' + W + '__btn:hover{background:#4b5563;}'
      + P('youtube') + ' ' + W + '__btn{background:#fee2e2;color:#b91c1c;}'
      + P('youtube') + ' ' + W + '__btn:hover{background:#fecaca;}'
      + 'html.dark ' + P('youtube') + ' ' + W + '__btn{background:#7f1d1d;color:#fecaca;}'
      + 'html.dark ' + P('youtube') + ' ' + W + '__btn:hover{background:#991b1b;}'
      + P('twitter') + ' ' + W + '__btn{background:#e5e7eb;color:#0f172a;}'
      + P('twitter') + ' ' + W + '__btn:hover{background:#cbd5e1;}'
      + 'html.dark ' + P('twitter') + ' ' + W + '__btn{background:#1f2937;color:#f8fafc;}'
      + 'html.dark ' + P('twitter') + ' ' + W + '__btn:hover{background:#334155;}'
      + P('instagram') + ' ' + W + '__btn{background:linear-gradient(95deg,#feda75,#fa7e1e 28%,#d62976 58%,#962fbf 82%,#4f5bd5);color:#fff;}'
      + P('instagram') + ' ' + W + '__btn:hover{filter:brightness(.93);}'
      + P('tiktok') + ' ' + W + '__btn{background:#111827;color:#fff;}'
      + P('tiktok') + ' ' + W + '__btn:hover{background:#000;}'
      + 'html.dark ' + P('tiktok') + ' ' + W + '__btn{background:#0b1220;}';
    if (existing) { existing.textContent = css; return; }
    var el = document.createElement('style');
    el.id = EMBED_STYLE_ID;
    el.textContent = css;
    document.head.appendChild(el);
  }

  /**
   * 임베드 대상 하나를 변환한다.
   * @param target  교체 대상 Element (본문 <p> 블록 또는 레거시 <figure.media>/<oembed>)
   * @param rawUrl  원본 URL
   * @param platform  detectPlatform 결과
   * @param cfg  설정
   */
  function transformEmbed(target, rawUrl, platform, cfg) {
    if (target.parentElement && target.parentElement.classList.contains(EMBED_WRAPPER_CLASS)) return;

    // 플랫폼이 꺼져 있으면: 임베드하지 않고 순수 링크로 남긴다 (레거시 <oembed> 는 <a> 로 환원).
    if (platform !== 'unknown' && !platformEnabled(cfg, platform)) {
      if (target.tagName === 'OEMBED' || (target.tagName === 'FIGURE' && target.classList.contains('media'))) {
        var p = document.createElement('p');
        var a = document.createElement('a');
        a.href = rawUrl;
        a.textContent = rawUrl;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        p.appendChild(a);
        target.replaceWith(p);
      }
      return;
    }

    var url = canonicalUrl(rawUrl, platform);
    var wrapper = document.createElement('div');
    wrapper.className = EMBED_WRAPPER_CLASS;
    wrapper.setAttribute('data-ck5-embed-platform', platform);
    wrapper.innerHTML = embedMarkup(platform, url, rawUrl);
    target.replaceWith(wrapper);

    if (platform === 'youtube') ytThumbFallback(wrapper);

    if (platform === 'twitter' || platform === 'instagram' || platform === 'tiktok') {
      // 외부 스크립트는 그 임베드가 화면 가까이 왔을 때 부른다(1.7.0, 공용 관찰자). 그 전에는 링크 자리만 있다.
      wrapper.setAttribute('data-ck5-embed-wait', '1');
      whenVisible(wrapper, function () {
        wrapper.removeAttribute('data-ck5-embed-wait');
        queuePlatform(platform);
      });
    }
  }

  /** 플랫폼별 렌더 허용 여부 (플랫폼 마스터 토글 && 개별 토글) */
  function platformEnabled(cfg, platform) {
    if (!cfg.snsEnabled) return false;
    switch (platform) {
      case 'youtube': return cfg.snsYoutube;
      case 'twitter': return cfg.snsTwitter;
      case 'instagram': return cfg.snsInstagram;
      case 'tiktok': return cfg.snsTiktok;
      default: return false;
    }
  }

  /* ================================================================ *
   *  SNS 임베드 — 방문자 패스 · 섹션 등록
   * ================================================================ */

  var reprocessTimers = []; // 임베드 재처리 타이머 id(scan 끝에서 갱신)

  /** 방문자 패스: 레거시 <oembed> 와 본문 단독 SNS 링크를 임베드로 바꾼다. */
  function snsEmbedVisitor(scope, cfg, ctx) {
    // 1a. 레거시 <oembed url> (previewsInData:false 로 저장됐던 형태)
    var oembeds = scope.querySelectorAll('oembed[url]');
    for (var i = 0; i < oembeds.length; i++) {
      var oe = oembeds[i];
      var rawOe = (oe.getAttribute('url') || '').trim();
      var figure = oe.closest('figure.media');
      var tgt = figure || oe;
      if (tgt.parentElement && tgt.parentElement.classList.contains(EMBED_WRAPPER_CLASS)) continue;
      if (!rawOe) { if (figure) figure.remove(); else oe.remove(); continue; }
      var poe = detectPlatform(rawOe);
      if (poe === 'unknown' && !cfg.linkcardEnabled) continue; // 알수없음 + 카드 꺼짐 → 그대로
      ctx.once('embed', function () { injectEmbedStyle(cfg); });
      transformEmbed(tgt, rawOe, poe, cfg);
    }

    // 1b. 본문 단독 SNS 링크
    var blocks = scope.querySelectorAll('p, div');
    for (var b = 0; b < blocks.length; b++) {
      var block = blocks[b];
      if (block.dataset.ck5Lc) continue;
      if (block.closest('.ck5-linkcard, .' + EMBED_WRAPPER_CLASS)) continue;
      var link = soleLinkOf(block);
      if (!link) continue;
      var raw = link.href;
      var platform = detectPlatform(raw);
      if (platform === 'unknown') continue; // 링크 카드 패스에서 처리
      // SNS 로 인식된 URL 은 (임베드하든 안 하든) 링크 카드 대상에서 제외 → 처리표시
      block.dataset.ck5Lc = 'sns';
      ctx.once('embed', function () { injectEmbedStyle(cfg); });
      transformEmbed(block, raw, platform, cfg);
    }
  }

  /** 방문자 스캔 끝: 이번 스캔에서 임베드를 만들었으면 재처리 타이머를 다시 잡는다. */
  function snsEmbedVisitorEnd(ctx) {
    if (!ctx.has('embed')) return;
    // 마지막 스캔 기준 2·5·10초 한 벌만 둔다(스캔마다 겹쳐 쌓이지 않게)
    reprocessTimers.forEach(function (id) { window.clearTimeout(id); });
    reprocessTimers = [2000, 5000, 10000].map(function (ms) { return window.setTimeout(reprocessPresent, ms); });
  }

  // SNS 패스 자체는 snsEnabled 로 막지 않는다(플랫폼별 판단은 transformEmbed 안). snsEnabled 는 게이트에만 쓴다.
  core.section({
    name: 'sns-embed',
    scope: 'visitor',
    order: 40,
    load: 'eager',
    gate: function (cfg) { return cfg.snsEnabled; },
    styles: [EMBED_STYLE_ID],
    boot: function () { bindYoutubeFacade(); },
    visitor: snsEmbedVisitor,
    visitorEnd: snsEmbedVisitorEnd
  });

  /* ================================================================ *
   *  링크 카드
   * ================================================================ */

  var API = '/api/plugins/' + IDENTIFIER + '/link-preview';
  var LINKCARD_STYLE_ID = 'ck5-linkcard-style';
  var MAX_INFLIGHT = 3;

  function cardHtml(url, p, cfg) {
    var title = (p.title || p.domain || url).trim();
    var desc = (p.description || '').trim();
    var domain = (p.domain || '').trim();
    var img = (p.image || '').trim();
    var imgPart = img
      ? '<div class="ck5-linkcard__thumb"><img src="' + esc(img) + '" alt="" loading="lazy" referrerpolicy="no-referrer"></div>'
      : '';
    return '<a class="ck5-linkcard' + (img ? '' : ' ck5-linkcard--noimg') + '" href="' + esc(url) + '" target="_blank" rel="noopener noreferrer nofollow">'
      + imgPart
      + '<div class="ck5-linkcard__body">'
      + '<div class="ck5-linkcard__title">' + esc(title) + '</div>'
      + (desc ? '<div class="ck5-linkcard__desc">' + esc(desc) + '</div>' : '')
      + '<div class="ck5-linkcard__domain">' + esc(domain || url) + '</div>'
      + '</div>'
      + '</a>';
  }

  function minimalCardHtml(url, p) {
    var title = (p.title || p.domain || url).trim();
    var domain = (p.domain || '').trim();
    var fav = (p.favicon || '').trim();
    var favPart = fav
      ? '<div class="ck5-linkcard__favwrap"><img class="ck5-linkcard__favicon" src="' + esc(fav) + '" alt="" referrerpolicy="no-referrer" width="18" height="18"></div>'
      : '';
    return '<a class="ck5-linkcard ck5-linkcard--minimal" href="' + esc(url) + '" target="_blank" rel="noopener noreferrer nofollow">'
      + favPart
      + '<div class="ck5-linkcard__body">'
      + '<div class="ck5-linkcard__title">' + esc(title) + '</div>'
      + '<div class="ck5-linkcard__domain">' + esc(domain || url) + '</div>'
      + '</div>'
      + '</a>';
  }

  var previewCache = {}; // url -> Preview
  var previewPending = {}; // url -> Promise (진행 중·429 재시도 대기 중, 같은 URL 은 요청을 공유)
  var inflight = 0;
  var fetchQueue = [];
  var RETRY_LATER = {};

  function pump() {
    while (inflight < MAX_INFLIGHT && fetchQueue.length > 0) {
      (fetchQueue.shift())();
    }
  }

  /**
   * 429 의 Retry-After(초)로 재시도 대기 시간(ms)을 정한다. 재시도하지 않으면 null.
   * 없음 → 2초, 10초 이하 → 그 값. 10초 초과·숫자 아님 → null. 둘 다 0~999ms 무작위 지연을 더한다.
   */
  function previewRetryDelay(retryAfter) {
    var jitter = Math.floor(Math.random() * 1000);
    if (retryAfter === null || retryAfter === undefined || String(retryAfter).trim() === '') return 2000 + jitter;
    var v = String(retryAfter).trim();
    if (!/^\d+$/.test(v)) return null;
    var sec = parseInt(v, 10);
    return sec > 10 ? null : sec * 1000 + jitter;
  }

  /** 요청 1회를 큐에 넣는다. 첫 429 는 캐시하지 않고 한 번만 다시 넣는다. */
  function requestPreview(url, retried, finish) {
    fetchQueue.push(function () {
      inflight++;
      var waitMs = null;
      var done = function (p) {
        inflight--;
        finish(p);
        pump();
      };
      fetch(API + '?url=' + encodeURIComponent(url), { headers: { Accept: 'application/json' } })
        .then(function (r) {
          if (r.status === 429 && !retried) {
            waitMs = previewRetryDelay(r.headers.get('Retry-After'));
            if (waitMs !== null) return RETRY_LATER;
          }
          return r.ok ? r.json() : Promise.reject(new Error('HTTP ' + r.status));
        })
        .then(function (p) {
          if (p === RETRY_LATER) {
            inflight--;
            pump();
            window.setTimeout(function () { requestPreview(url, true, finish); }, waitMs);
            return;
          }
          done(p && typeof p === 'object' ? p : { status: 'failed' });
        })
        .catch(function () { done({ status: 'failed' }); });
    });
    pump();
  }

  function getPreview(url) {
    if (previewCache[url]) return Promise.resolve(previewCache[url]);
    if (previewPending[url]) return previewPending[url];
    previewPending[url] = new Promise(function (resolve) {
      requestPreview(url, false, function (p) {
        previewCache[url] = p;
        delete previewPending[url];
        resolve(p);
      });
    });
    return previewPending[url];
  }

  function applyCard(target, url, p, kind, cfg) {
    var usable = p.status === 'ok' || (p.status === 'minimal' && cfg.linkcardMinimal);
    if (!usable) {
      target.dataset.ck5Lc = 'skip'; // 원본 링크 유지 + 재시도 방지
      return;
    }
    var minimal = p.status === 'minimal';

    var holder = document.createElement('div');
    holder.className = 'ck5-linkcard-wrap';
    holder.dataset.ck5Lc = 'done';
    holder.innerHTML = minimal ? minimalCardHtml(url, p) : cardHtml(url, p, cfg);

    var cardEl = holder.querySelector('.ck5-linkcard');

    var imgEl = holder.querySelector('.ck5-linkcard__thumb img');
    if (imgEl && cardEl) {
      var demote = function () { cardEl.classList.add('ck5-linkcard--noimg'); };
      imgEl.addEventListener('error', demote, { once: true });
      var to = window.setTimeout(function () {
        if (!imgEl.complete || imgEl.naturalWidth === 0) demote();
      }, 6000);
      imgEl.addEventListener('load', function () {
        window.clearTimeout(to);
        if (imgEl.naturalWidth < 120 || imgEl.naturalHeight < 120) demote();
      }, { once: true });
    }

    var favEl = holder.querySelector('.ck5-linkcard__favicon');
    if (favEl) {
      // 파비콘 칸은 CSS 로 숨겨 두고 불러오기에 성공했을 때만 보인다. 실패하면 숨긴 채로 둔다(카드 모양 불변).
      var showFav = function () {
        var w = favEl.closest('.ck5-linkcard__favwrap');
        if (w && favEl.naturalWidth > 0) w.classList.add('is-loaded');
      };
      if (favEl.complete) showFav();
      else favEl.addEventListener('load', showFav, { once: true });
    }

    if (kind === 'fallback') {
      target.innerHTML = '';
      target.appendChild(holder.firstElementChild);
      target.dataset.ck5Lc = 'done';
    } else {
      target.replaceWith(holder);
    }
  }

  function injectLinkCardStyle(cfg) {
    var sz = cfg.imageSize;
    var css = ''
      + '.ck5-linkcard-wrap{margin:1em 0;}'
      + '.ck5-linkcard{display:flex;align-items:stretch;gap:0;max-width:560px;margin:0 auto;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;text-decoration:none;background:#fff;transition:border-color .15s,box-shadow .15s,background .15s;}'
      + '.ck5-linkcard:hover{border-color:#cbd5e1;box-shadow:0 2px 10px rgba(15,23,42,.08);}'
      + '.ck5-linkcard__thumb{flex:0 0 ' + sz + 'px;width:' + sz + 'px;height:' + sz + 'px;background:#f1f5f9;overflow:hidden;}'
      + '.ck5-linkcard__thumb>img{width:' + sz + 'px;height:' + sz + 'px;object-fit:cover;object-position:center;display:block;}'
      + '.ck5-linkcard--noimg .ck5-linkcard__thumb{display:none;}'
      + '.ck5-linkcard__body{flex:1 1 auto;min-width:0;padding:12px 14px;display:flex;flex-direction:column;gap:4px;justify-content:center;}'
      + '.ck5-linkcard__title{font-weight:600;font-size:.9375rem;line-height:1.35;color:#0f172a;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;}'
      + '.ck5-linkcard__desc{font-size:.8125rem;line-height:1.45;color:#475569;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;}'
      + '.ck5-linkcard__domain{font-size:.75rem;color:#94a3b8;margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}'
      + '@media (max-width:520px){.ck5-linkcard{flex-direction:column;}.ck5-linkcard__thumb{flex-basis:auto;width:100%;height:' + sz + 'px;}.ck5-linkcard__thumb>img{width:100%;height:' + sz + 'px;}}'
      + 'html.dark .ck5-linkcard{background:#1e293b;border-color:#334155;}'
      + 'html.dark .ck5-linkcard:hover{border-color:#475569;box-shadow:0 2px 10px rgba(0,0,0,.35);}'
      + 'html.dark .ck5-linkcard__thumb{background:#0f172a;}'
      + 'html.dark .ck5-linkcard__title{color:#f1f5f9;}'
      + 'html.dark .ck5-linkcard__desc{color:#cbd5e1;}'
      + 'html.dark .ck5-linkcard__domain{color:#94a3b8;}'
      + '.ck5-linkcard--minimal{max-width:420px;border-style:dashed;background:#f8fafc;align-items:center;}'
      + '.ck5-linkcard--minimal:hover{border-color:#cbd5e1;box-shadow:none;}'
      + '.ck5-linkcard--minimal .ck5-linkcard__favwrap{flex:0 0 auto;display:flex;align-items:center;justify-content:center;padding-left:12px;}'
      + '.ck5-linkcard .ck5-linkcard__favwrap:not(.is-loaded){display:none;}'
      + '.ck5-linkcard__favicon{width:18px;height:18px;object-fit:contain;display:block;}'
      + '.ck5-linkcard--minimal .ck5-linkcard__body{padding:9px 12px;gap:2px;}'
      + '.ck5-linkcard--minimal .ck5-linkcard__title{font-size:.875rem;-webkit-line-clamp:1;}'
      + 'html.dark .ck5-linkcard--minimal{background:#0f172a;border-color:#334155;}'
      + 'html.dark .ck5-linkcard--minimal:hover{border-color:#475569;box-shadow:none;}'
      + '.ck-content [data-ck5-lc="skip"] > a,.ck-content [data-ck5-lc="pending"] > a{word-break:break-all;overflow-wrap:break-word;white-space:normal;display:inline-block;max-width:100%;}';
    var existing = document.getElementById(LINKCARD_STYLE_ID);
    if (existing) { existing.textContent = css; return; }
    var el = document.createElement('style');
    el.id = LINKCARD_STYLE_ID;
    el.textContent = css;
    document.head.appendChild(el);
  }

  /** 방문자 패스: 단독 일반 링크와 임베드 패스의 미지원 폴백 래퍼를 링크 카드로 바꾼다(SNS 패스 뒤). */
  function linkCardVisitor(scope, cfg, ctx) {
    var cardTargets = [];

    // 2a. 본문 단독 일반 링크 (SNS 아님)
    var lcBlocks = scope.querySelectorAll('p, div');
    for (var k = 0; k < lcBlocks.length; k++) {
      var lb = lcBlocks[k];
      if (lb.dataset.ck5Lc) continue;
      if (lb.closest('.ck5-linkcard, .' + EMBED_WRAPPER_CLASS)) continue;
      var la = soleLinkOf(lb);
      if (!la) continue;
      if (detectPlatform(la.href) !== 'unknown') continue; // SNS 는 임베드 패스 소관
      lb.dataset.ck5Lc = 'pending';
      cardTargets.push({ url: la.href, replace: lb, kind: 'link' });
    }

    // 2b. 임베드 패스가 만든 미지원 폴백 래퍼 (레거시 <oembed> unknown 등)
    var fbs = scope.querySelectorAll('.' + EMBED_WRAPPER_CLASS + '[data-ck5-embed-platform="unknown"]');
    for (var f = 0; f < fbs.length; f++) {
      var wrap = fbs[f];
      if (wrap.dataset.ck5Lc) continue;
      var fbLink = wrap.querySelector('a[href^="http"]');
      if (!fbLink) continue;
      wrap.dataset.ck5Lc = 'pending';
      cardTargets.push({ url: fbLink.href, replace: wrap, kind: 'fallback' });
    }

    if (cardTargets.length) {
      ctx.once('card', function () { injectLinkCardStyle(cfg); });
      cardTargets.forEach(function (tt) {
        getPreview(tt.url).then(function (p) {
          if (!tt.replace.isConnected) return;
          applyCard(tt.replace, tt.url, p, tt.kind, cfg);
        });
      });
    }
  }

  core.section({
    name: 'link-card',
    scope: 'visitor',
    order: 50,
    load: 'eager',
    gate: function (cfg) { return cfg.linkcardEnabled; },
    enabled: function (cfg) { return cfg.linkcardEnabled; },
    styles: [LINKCARD_STYLE_ID],
    visitor: linkCardVisitor
  });

  /* ================================================================ *
   *  로컬 동영상 — 렌더 승격 (방문자 화면)
   * ================================================================ */

  var VIDEO_STYLE_ID = 'ck5-video-style';

  /** URL(상대/절대 무관) 이 이 슈퍼팩의 동영상 서빙 엔드포인트면 public_id, 아니면 null */
  function videoIdOf(url) {
    var m = String(url || '').match(VIDEO_URL_RE);
    return m ? m[1].toLowerCase() : null;
  }

  function injectVideoStyle() {
    if (document.getElementById(VIDEO_STYLE_ID)) return;
    var el = document.createElement('style');
    el.id = VIDEO_STYLE_ID;
    el.textContent = ''
      + '.ck5-video{margin:1.1em 0;text-align:center;}'
      + '.ck5-video>video{max-width:100%;width:640px;max-height:70vh;border-radius:10px;background:#000;display:block;margin:0 auto;}'
      + '.ck5-video[data-size="sm"]>video{width:360px;}'
      + '.ck5-video[data-size="lg"]>video{width:960px;}'
      // 화면에 오기 전 자리(1.7.0) — 플레이어와 같은 폭·16:9 로 자리를 잡아 둔다
      + '.ck5-video__ph{max-width:100%;width:640px;aspect-ratio:16/9;max-height:70vh;border-radius:10px;background:#000;margin:0 auto;}'
      + '.ck5-video[data-size="sm"]>.ck5-video__ph{width:360px;}'
      + '.ck5-video[data-size="lg"]>.ck5-video__ph{width:960px;}'
      + '.ck5-video__foot{margin-top:.55em;text-align:center;line-height:1;}'
      + '.ck5-video__btn{display:inline-block;padding:6px 16px;border-radius:9999px;font-size:.8125rem;font-weight:600;text-decoration:none;background:#111827;color:#fff;transition:background .15s;}'
      + '.ck5-video__btn:hover{background:#000;}'
      + 'html.dark .ck5-video__btn{background:#1f2937;}'
      + 'html.dark .ck5-video__btn:hover{background:#374151;}';
    document.head.appendChild(el);
  }

  /**
   * 동영상 링크(<a>) 하나를 <video> 플레이어로 승격한다. 링크 텍스트가 파일명이든 URL이든
   * 무관하다(에디터가 파일명 텍스트로 삽입하므로). 교체 대상은 링크를 감싼 블록
   * (<figure>/<p>/<div>) — 그 블록 안에 링크 말고 다른 의미 있는 내용이 있으면 링크만 교체.
   */
  function promoteVideoAnchor(a) {
    var url = a.getAttribute('href') || a.href || '';
    var id = videoIdOf(url);
    if (!id) return;
    // 이미 처리됨?
    if (a.closest('.ck5-video')) return;
    if (a.dataset && a.dataset.ck5Video === 'done') return;

    var mime = (a.getAttribute('data-ck5-video-mime') || '').trim();
    var srcAttr = (a.getAttribute('data-ck5-video-src') || url).trim();
    var sizeM = url.match(/[?&]size=(sm|lg)\b/i);
    var size = sizeM ? sizeM[1].toLowerCase() : 'md';

    var wrap = document.createElement('div');
    wrap.className = 'ck5-video';
    wrap.setAttribute('data-ck5-video', id);
    if (size !== 'md') wrap.setAttribute('data-size', size);
    // <source type> 힌트가 있으면 붙이고, 없으면 서버 Content-Type 에 맡긴다.
    var videoInner = mime
      ? '<source src="' + esc(srcAttr) + '" type="' + esc(mime) + '">'
      : '';
    var playerHtml = '<video controls preload="metadata" playsinline' + (mime ? '' : ' src="' + esc(srcAttr) + '"') + '>'
      + videoInner
      + '</video>';
    // 1.7.0: 플레이어(메타데이터 요청)는 화면 가까이 왔을 때 만든다. 그 전에는 같은 크기의 자리만 둔다.
    wrap.innerHTML =
      '<div class="ck5-video__ph" aria-hidden="true"></div>'
      + '<div class="ck5-video__foot">'
      + '<a class="ck5-video__btn" href="' + esc(url) + '" target="_blank" rel="noopener noreferrer">'
      + esc(t('content.video.open', '동영상 원본 열기'))
      + '</a></div>';
    whenVisible(wrap, function () {
      var ph = wrap.querySelector('.ck5-video__ph');
      if (!ph) return;
      var holder = document.createElement('div');
      holder.innerHTML = playerHtml;
      ph.replaceWith(holder.firstElementChild);
    });

    // 승격 대상: figure.ck5sp-video-embed > (전체 교체) / 그 외엔 링크만 감싼 블록
    var block = a.closest('figure.ck5sp-video-embed, figure.ck5sp-video, p, div');
    if (block && block.classList
        && (block.classList.contains('ck5sp-video-embed') || block.classList.contains('ck5sp-video'))) {
      block.replaceWith(wrap);
      return;
    }
    if (block && block.parentElement) {
      var onlyThis = (block.textContent || '').trim() === (a.textContent || '').trim()
        && block.querySelectorAll('a, img, video, iframe').length <= 1;
      if (onlyThis && !block.classList.contains('ck-content')) {
        block.replaceWith(wrap);
        return;
      }
    }
    a.replaceWith(wrap);
  }

  /** 방문자 패스: 로컬 동영상 링크 → <video> 승격 */
  function videoRenderVisitor(scope, cfg, ctx) {
    // 링크 텍스트(파일명일 수도, URL일 수도)와 무관하게 href 패턴만으로 잡는다.
    var vAnchors = scope.querySelectorAll('a[href]');
    for (var vi = 0; vi < vAnchors.length; vi++) {
      var va = vAnchors[vi];
      if (!videoIdOf(va.getAttribute('href') || va.href)) continue;
      if (va.closest('.ck5-video')) continue;
      var vblk = va.closest('p, div, figure');
      if (vblk && vblk !== scope) vblk.dataset.ck5Lc = 'video';
      ctx.once('video', injectVideoStyle);
      promoteVideoAnchor(va);
    }
  }

  core.section({
    name: 'video-render',
    scope: 'visitor',
    order: 30,
    load: 'eager',
    gate: function (cfg) { return cfg.videoEnabled; },
    enabled: function (cfg) { return cfg.videoEnabled; },
    styles: [VIDEO_STYLE_ID],
    visitor: videoRenderVisitor
  });

  /* ================================================================ *
   *  로컬 동영상 — 편집 화면 업로드 UI (관리자)
   * ================================================================ */

  var UPLOAD_STYLE_ID = 'ck5-video-upload-style';
  var VIDEO_INIT = '/api/plugins/' + IDENTIFIER + '/video/upload/init';
  var VIDEO_CHUNK = '/api/plugins/' + IDENTIFIER + '/video/upload/chunk';
  var VIDEO_COMPLETE = '/api/plugins/' + IDENTIFIER + '/video/upload/complete';

  /** 설정에 따른 허용 동영상 확장자 목록 (소문자, .mp4 항상 포함) */
  function allowedVideoExts(cfg) {
    var e = ['mp4'];
    if (cfg.videoAllowMov) e.push('mov');
    if (cfg.videoAllowWebm) e.push('webm');
    if (cfg.videoAllowM4v) e.push('m4v');
    return e;
  }

  function injectUploadStyle() {
    if (document.getElementById(UPLOAD_STYLE_ID)) return;
    var el = document.createElement('style');
    el.id = UPLOAD_STYLE_ID;
    // 편집기 본문의 동영상 링크 = 박스형 카드. class/data-* 는 CKEditor Link 가 지우므로
    // (실측) **href 속성 선택자**로만 스타일. 조회 화면(.ck-content, editable 밖)엔 미적용.
    var VBOX = '.ck-editor__editable a[href*="/api/plugins/g7-ckeditor5-superpack/video/"]';
    el.textContent = ''
      + '.ck5sp-vbar{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin:6px 0 2px;font-size:13px;}'
      + '.ck5sp-vbar__btn{display:inline-flex;align-items:center;gap:6px;padding:6px 12px;border:1px solid #cbd5e1;border-radius:8px;background:#f8fafc;color:#0f172a;cursor:pointer;font-weight:600;line-height:1.2;}'
      + '.ck5sp-vbar__btn:hover{background:#eef2f7;}'
      + '.ck5sp-vbar__btn[disabled]{opacity:.55;cursor:default;}'
      + 'html.dark .ck5sp-vbar__btn{background:#1e293b;border-color:#334155;color:#e2e8f0;}'
      + '.ck5sp-vbar__hint{color:#64748b;}'
      + 'html.dark .ck5sp-vbar__hint{color:#94a3b8;}'
      + '.ck5sp-vbar__prog{flex:1 1 160px;min-width:120px;height:8px;border-radius:9999px;background:#e2e8f0;overflow:hidden;display:none;}'
      + 'html.dark .ck5sp-vbar__prog{background:#334155;}'
      + '.ck5sp-vbar__prog>span{display:block;height:100%;width:0;background:#2563eb;transition:width .2s;}'
      + '.ck5sp-vbar__msg{color:#b91c1c;}'
      + 'html.dark .ck5sp-vbar__msg{color:#fca5a5;}'
      // ---- 미디어 라이브러리 스트립 (편집기 위) ----
      + '.ck5sp-vlib{margin:6px 0 10px;border:1px solid #e2e8f0;border-radius:10px;background:#f8fafc;padding:8px 10px;}'
      + 'html.dark .ck5sp-vlib{background:#0f172a;border-color:#334155;}'
      + '.ck5sp-vlib[hidden]{display:none;}'
      + '.ck5sp-vlib__head{font-size:12px;font-weight:600;color:#475569;margin-bottom:6px;}'
      + 'html.dark .ck5sp-vlib__head{color:#94a3b8;}'
      + '.ck5sp-vlib__list{display:flex;flex-wrap:wrap;gap:10px;}'
      + '.ck5sp-vlib__card{width:210px;border:1px solid #e2e8f0;border-radius:8px;overflow:hidden;background:#fff;}'
      + 'html.dark .ck5sp-vlib__card{background:#1e293b;border-color:#334155;}'
      + '.ck5sp-vlib__card>video{display:block;width:100%;height:112px;object-fit:cover;background:#000;}'
      + '.ck5sp-vlib__name{font-size:11px;color:#475569;padding:5px 7px 0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}'
      + 'html.dark .ck5sp-vlib__name{color:#cbd5e1;}'
      + '.ck5sp-vlib__row{display:flex;align-items:center;gap:4px;padding:5px 7px 7px;}'
      + '.ck5sp-vlib__sz{border:1px solid #cbd5e1;background:#f1f5f9;color:#475569;border-radius:5px;font-size:10px;line-height:1;padding:3px 6px;cursor:pointer;}'
      + '.ck5sp-vlib__sz.is-on{background:#2563eb;border-color:#2563eb;color:#fff;}'
      + 'html.dark .ck5sp-vlib__sz{background:#334155;border-color:#475569;color:#cbd5e1;}'
      + '.ck5sp-vlib__ins{margin-left:auto;border:0;background:#2563eb;color:#fff;border-radius:6px;font-size:11px;font-weight:600;padding:4px 9px;cursor:pointer;}'
      + '.ck5sp-vlib__ins:hover{background:#1d4ed8;}'
      // ---- 편집기 본문 박스 카드 (href 속성 선택자, GHS 무관) ----
      + VBOX + '{display:flex!important;align-items:center;justify-content:center;box-sizing:border-box;'
      +   'width:480px;max-width:100%;min-height:120px;margin:10px auto;padding:12px 16px;'
      +   'border:1px solid #cbd5e1;border-radius:10px;background:#f1f5f9;color:#0f172a!important;'
      +   'font-weight:600;text-decoration:none!important;text-align:center;line-height:1.4;word-break:break-all;}'
      + VBOX + '::before{content:"\\25B6";margin-right:8px;color:#2563eb;font-size:13px;flex-shrink:0;}'
      + VBOX + '[href*="size=sm"]{width:320px;min-height:92px;}'
      + VBOX + '[href*="size=lg"]{width:640px;min-height:184px;}'
      + 'html.dark ' + VBOX + '{background:#1e293b;border-color:#334155;color:#e2e8f0!important;}'
      + 'html.dark ' + VBOX + '::before{color:#60a5fa;}';
    document.head.appendChild(el);
  }

  /** URL 에 size 힌트를 얹는다 ('md' 는 파라미터 없음 = 기본). GHS 는 href 쿼리는 보존함(실측). */
  function videoUrlWithSize(url, size) {
    var base = String(url).replace(/[?&]size=(sm|md|lg)\b/gi, '').replace(/[?&]$/, '');
    if (size === 'sm' || size === 'lg') {
      base += (base.indexOf('?') === -1 ? '?' : '&') + 'size=' + size;
    }
    return base;
  }

  /**
   * 동영상 링크 한 줄을 현재 커서 위치에 삽입한다.
   * 에디터가 포커스 아웃 등으로 선택이 유효하지 않으면 **문서 끝**에 삽입(자연스러운 폴백).
   *
   * CKEditor 5 43.3.1 은 GHS 와일드카드로도 `<video>`·`<a class>` 를 본문 모델에 담지
   * 못하므로(실측) 본문엔 순수 링크만. 편집 화면에선 href 속성 선택자 CSS 가 박스 카드로
   * 보이게 하고, 방문자 화면에선 렌더러가 `<video>` 로 승격한다.
   */
  function insertVideoLink(editor, url, name, size) {
    var u = videoUrlWithSize(url, size || 'md');
    var html = '<p><a href="' + esc(u) + '">' + esc(name || u) + '</a></p>';
    var mf;
    try {
      mf = editor.data.toModel(editor.data.processor.toView(html));
    } catch (e) {
      try { editor.setData((editor.getData() || '') + html); } catch (e1) {}
      try { editor.editing.view.focus(); } catch (e1) {}
      return;
    }
    var focused = false;
    try { focused = !!(editor.editing && editor.editing.view && editor.editing.view.document && editor.editing.view.document.isFocused); } catch (e) {}
    try {
      if (focused) editor.model.insertContent(mf);
      else editor.model.insertContent(mf, editor.model.document.getRoot(), 'end');
    } catch (e) {
      try { editor.setData((editor.getData() || '') + html); } catch (e2) {}
    }
    try { editor.editing.view.focus(); } catch (e) {}
  }

  function humanMb(bytes) { return (bytes / 1024 / 1024).toFixed(1); }

  /** 로그인 토큰이 있으면 Bearer 인증 헤더, 없으면 빈 객체(동영상 업로드·라이브러리 요청 공용). */
  function authHeaders() {
    var token = authToken();
    return token ? { Authorization: 'Bearer ' + token } : {};
  }

  /** 파일 하나를 청크로 업로드. onProgress(0..1), 완료 시 resolve({id,url,name}). */
  function chunkedUpload(file, cfg, onProgress) {
    var headers = authHeaders();
    var totalChunks = Math.max(1, Math.ceil(file.size / (cfg.videoChunkMb * 1024 * 1024)));

    return fetch(VIDEO_INIT, {
      method: 'POST',
      headers: Object.assign({ 'Content-Type': 'application/json', Accept: 'application/json' }, headers),
      body: JSON.stringify({ filename: file.name, size: file.size, mime: file.type || 'video/mp4', total_chunks: totalChunks })
    })
      .then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); })
      .then(function (res) {
        if (!res.ok) throw new Error(res.j && res.j.message ? res.j.message : 'init 실패');
        var sessionKey = res.j.session_key;
        var chunkSize = res.j.chunk_size || (cfg.videoChunkMb * 1024 * 1024);
        var count = Math.max(1, Math.ceil(file.size / chunkSize));

        var sendChunk = function (index) {
          if (index >= count) {
            return fetch(VIDEO_COMPLETE, {
              method: 'POST',
              headers: Object.assign({ 'Content-Type': 'application/json', Accept: 'application/json' }, headers),
              body: JSON.stringify({ session_key: sessionKey })
            }).then(function (r) {
              return r.json().then(function (j) {
                if (!r.ok) throw new Error(j && j.message ? j.message : 'complete 실패');
                return j;
              });
            });
          }
          var start = index * chunkSize;
          var blob = file.slice(start, Math.min(start + chunkSize, file.size));
          var fd = new FormData();
          fd.append('session_key', sessionKey);
          fd.append('index', String(index));
          fd.append('chunk', blob, 'chunk');
          return fetch(VIDEO_CHUNK, { method: 'POST', headers: headers, body: fd })
            .then(function (r) {
              return r.json().then(function (j) {
                if (!r.ok) throw new Error(j && j.message ? j.message : 'chunk ' + index + ' 실패');
                if (onProgress) onProgress((index + 1) / count);
                return sendChunk(index + 1);
              });
            });
        };
        return sendChunk(0);
      });
  }

  var VIDEO_META = '/api/plugins/' + IDENTIFIER + '/video/meta';

  /** 편집기 컨테이너 하나에 업로드 바 + 미디어 라이브러리를 붙인다 (중복 방지). */
  function attachUploaderTo(container) {
    if (container.__ck5spVideo) return;
    var cfg = readSettings();
    if (!cfg.videoEnabled) return;
    container.__ck5spVideo = true;
    injectUploadStyle();

    var exts = allowedVideoExts(cfg);
    var MIME = { mp4: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm' }; // 허용 확장자에 맞는 MIME 만
    var accept = exts.map(function (x) { return '.' + x; }).concat(exts.map(function (x) { return MIME[x]; }).filter(Boolean)).join(',');

    var bar = document.createElement('div');
    bar.className = 'ck5sp-vbar';
    bar.innerHTML =
      '<button type="button" class="ck5sp-vbar__btn">' + esc(t('editor.video.button', '동영상 업로드')) + '</button>'
      + '<span class="ck5sp-vbar__hint">' + esc(t('editor.video.hint', '{exts} · 최대 {max}MB').replace('{exts}', exts.map(function (x) { return x.toUpperCase(); }).join('/')).replace('{max}', String(cfg.videoMaxMb))) + '</span>'
      + '<span class="ck5sp-vbar__prog"><span></span></span>'
      + '<span class="ck5sp-vbar__msg"></span>'
      + '<input type="file" accept="' + accept + '" hidden>';
    try { container.parentNode.insertBefore(bar, container); } catch (e) { warnOnce('video upload bar', e); return; }

    var btn = bar.querySelector('.ck5sp-vbar__btn');
    var input = bar.querySelector('input[type=file]');
    var prog = bar.querySelector('.ck5sp-vbar__prog');
    var progFill = prog.firstElementChild;
    var msg = bar.querySelector('.ck5sp-vbar__msg');

    // ---- 미디어 라이브러리 ----
    var lib = document.createElement('div');
    lib.className = 'ck5sp-vlib';
    lib.hidden = true;
    lib.innerHTML = '<div class="ck5sp-vlib__head">' + esc(t('editor.video.library', '동영상 라이브러리')) + '</div><div class="ck5sp-vlib__list"></div>';
    var libList = lib.querySelector('.ck5sp-vlib__list');
    try { container.parentNode.insertBefore(lib, container); } catch (e) { warnOnce('video upload bar', e); return; }

    var libIndex = {}; // videoId -> card element

    function currentEditor() { return editorInstanceNear(container); }

    /** 라이브러리 카드 추가 (동영상 id 기준 중복 제거). */
    function addLibCard(url, name, mime) {
      var id = videoIdOf(url);
      if (!id || libIndex[id]) return;
      lib.hidden = false;

      var card = document.createElement('div');
      card.className = 'ck5sp-vlib__card';
      card.setAttribute('data-vid', id);
      var baseUrl = videoUrlWithSize(url, 'md'); // 파라미터 제거된 순수 URL

      var v = document.createElement('video');
      v.controls = true; v.preload = 'metadata'; v.playsInline = true; v.src = baseUrl;
      card.appendChild(v);

      var nameEl = document.createElement('div');
      nameEl.className = 'ck5sp-vlib__name';
      nameEl.textContent = name || id;
      nameEl.title = name || id;
      card.appendChild(nameEl);

      var row = document.createElement('div');
      row.className = 'ck5sp-vlib__row';
      var size = 'md';
      ['sm', 'md', 'lg'].forEach(function (s) {
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'ck5sp-vlib__sz' + (s === size ? ' is-on' : '');
        b.textContent = t('editor.video.size_' + s, s === 'sm' ? '소' : (s === 'lg' ? '대' : '중'));
        b.addEventListener('click', function (ev) {
          ev.stopPropagation();
          size = s;
          row.querySelectorAll('.ck5sp-vlib__sz').forEach(function (x) { x.classList.remove('is-on'); });
          b.classList.add('is-on');
        });
        row.appendChild(b);
      });
      var ins = document.createElement('button');
      ins.type = 'button';
      ins.className = 'ck5sp-vlib__ins';
      ins.textContent = t('editor.video.insert', '본문에 삽입');
      var doInsert = function () {
        var ed = currentEditor();
        if (!ed) { msg.style.color = ''; msg.textContent = t('editor.video.err_editor', '에디터를 찾지 못했습니다. 잠시 후 다시 시도하세요.'); return; }
        insertVideoLink(ed, baseUrl, name || id, size);
      };
      ins.addEventListener('click', function (ev) { ev.stopPropagation(); doInsert(); });
      row.appendChild(ins);
      card.appendChild(row);

      libIndex[id] = card;
      libList.appendChild(card);
    }

    /** 에디터 본문(getData)에 이미 들어 있는 동영상들을 라이브러리에 채운다 (수정 화면 대응). */
    function hydrateFromEditor() {
      var ed = currentEditor();
      if (!ed) return;
      var data = '';
      try { data = ed.getData() || ''; } catch (e) { return; }
      var ids = [], m, re = /\/api\/plugins\/g7-ckeditor5-superpack\/video\/([a-f0-9]{32})\b/gi;
      while ((m = re.exec(data)) !== null) {
        var id = m[1].toLowerCase();
        if (ids.indexOf(id) === -1 && !libIndex[id]) ids.push(id);
      }
      if (!ids.length) return;
      fetch(VIDEO_META, {
        method: 'POST',
        headers: Object.assign({ 'Content-Type': 'application/json', Accept: 'application/json' }, authHeaders()),
        body: JSON.stringify({ ids: ids })
      })
        .then(function (r) { return r.ok ? r.json() : []; })
        .then(function (list) {
          (Array.isArray(list) ? list : []).forEach(function (it) {
            if (it && it.url) addLibCard(it.url, it.name || '', it.mime || '');
          });
        })
        .catch(function () {});
    }
    // 편집기 콘텐츠가 늦게 세팅될 수 있어 몇 차례 시도
    [200, 800, 2000].forEach(function (ms) { window.setTimeout(hydrateFromEditor, ms); });

    btn.addEventListener('click', function () { msg.textContent = ''; input.click(); });

    input.addEventListener('change', function () {
      var file = input.files && input.files[0];
      input.value = '';
      if (!file) return;
      var c = readSettings();
      var ext = (file.name.split('.').pop() || '').toLowerCase();
      if (allowedVideoExts(c).indexOf(ext) === -1) { msg.style.color = ''; msg.textContent = t('editor.video.err_ext', 'MP4 파일만 업로드할 수 있습니다.'); return; }
      if (file.size > c.videoMaxMb * 1024 * 1024) {
        msg.style.color = '';
        msg.textContent = t('editor.video.err_size', '파일이 너무 큽니다 (최대 {max}MB).').replace('{max}', String(c.videoMaxMb)).replace('{cur}', humanMb(file.size));
        return;
      }
      var editor = currentEditor();
      if (!editor) { msg.style.color = ''; msg.textContent = t('editor.video.err_editor', '에디터를 찾지 못했습니다. 잠시 후 다시 시도하세요.'); return; }

      btn.disabled = true;
      prog.style.display = 'block';
      progFill.style.width = '0%';
      var origLabel = btn.textContent;
      btn.textContent = t('editor.video.uploading', '업로드 중…');

      chunkedUpload(file, c, function (p) { progFill.style.width = Math.round(p * 100) + '%'; })
        .then(function (r) {
          var nm = r.name || file.name;
          addLibCard(r.url, nm, r.mime || file.type || '');
          insertVideoLink(editor, r.url, nm, 'md'); // 업로드 시 1회 자동 삽입 (기존 UX 유지)
          msg.style.color = '';
          msg.textContent = t('editor.video.done', '삽입되었습니다. 저장하면 게시글에서 재생됩니다.');
          window.setTimeout(function () { if (msg && msg.textContent === t('editor.video.done', '삽입되었습니다. 저장하면 게시글에서 재생됩니다.')) msg.textContent = ''; }, 6000);
        })
        .catch(function (e) {
          msg.style.color = '';
          msg.textContent = (e && e.message) ? e.message : t('editor.video.err_generic', '업로드에 실패했습니다.');
        })
        .then(function () {
          btn.disabled = false;
          btn.textContent = origLabel;
          prog.style.display = 'none';
        });
    });
  }

  core.section({
    name: 'video-upload',
    scope: 'editor',
    editorOrder: 10,
    load: 'eager',
    styles: [UPLOAD_STYLE_ID],
    editor: attachUploaderTo
  });

  /* ================================================================ *
   *  클립보드 이미지 붙여넣기 — 웹페이지 "이미지 복사" → 우리 서버 업로드
   * ================================================================ *
   *  CKEditor5 네이티브 ImageUpload 의 clipboardInput 리스너는(dist/vendor
   *  ckeditor5.umd.js 실측) `dataTransfer.types` 에 `text/html` 이 있고 그
   *  값이 비어있지 않으면 — 파일 바이너리가 함께 있어도 — 그냥 return 하고
   *  업로드를 시도하지 않는다. 브라우저에서 웹페이지 이미지를 "이미지 복사"하면
   *  많은 사이트가 클립보드에 실제 이미지 바이너리와 `<img src="외부URL">`
   *  text/html 을 동시에 담으므로, 네이티브 경로로는 바이너리를 무시하고 외부
   *  URL 이 그대로 본문에 삽입된다(화면엔 정상 렌더 → 원본 삭제/핫링크 차단 시
   *  깨지는 조용한 실패).
   *
   *  여기서는 `document` 캡처 단계에서 paste 를 먼저 가로채(도달 순서상 항상
   *  에디터 자신의 리스너보다 앞선다) 클립보드 아이템 중 kind==='file' &&
   *  type이 'image/'로 시작하는 바이너리가 있으면, 그 즉시 htm 처리를 막고
   *  기존 로컬 업로드 경로(SimpleUploadAdapter → sirsoft-ckeditor5 업로드
   *  엔드포인트)를 그대로 쓰는 `uploadImage` 커맨드를 직접 실행한다. 서버로
   *  외부 URL 을 재요청(재호스팅)하는 방식은 이전 라운드에서 사이트별로
   *  불안정(CORS 차단·조용한 실패·우클릭 자체 차단)해 전량 롤백했으므로
   *  이번엔 시도하지 않는다 — 바이너리가 없으면 아무 것도 하지 않고 CKEditor5
   *  기본 동작에 맡긴다.
   *
   *  게시글 본문 편집기에만 적용한다. 댓글 에디터(`g7ce-wrapper` 안)는
   *  attachPasteImageHandlerTo 에서 명시적으로 건너뛴다(업로드 경로가 없음).
   */

  var pasteImageRoots = []; // [{ domRoot, editor }]
  var pasteImageListenerBound = false;

  /** 클립보드 아이템에서 이미지 파일 바이너리만 추출한다 (없으면 빈 배열). */
  function extractClipboardImageFiles(clipboardData) {
    var files = [];
    if (!clipboardData || !clipboardData.items) return files;
    for (var i = 0; i < clipboardData.items.length; i++) {
      var item = clipboardData.items[i];
      if (item && item.kind === 'file' && item.type && item.type.indexOf('image/') === 0) {
        var f = item.getAsFile();
        if (f) files.push(f);
      }
    }
    return files;
  }

  /**
   * sirsoft-ckeditor5 관리자 설정에 실제 저장된 업로드 최대 크기(MB)를 읽는다.
   * 서버 검증(`ImageUploadRequest`)이 이 값을 그대로 쓰므로, 클라이언트 사전
   * 차단 기준도 임의 숫자가 아니라 이 값을 그대로 따른다.
   */
  function getCkeditor5MaxUploadMb() {
    try {
      var gs = window.G7Core.state.get();
      var settings = (gs._global && gs._global.plugins && gs._global.plugins['sirsoft-ckeditor5'])
        || (gs.plugins && gs.plugins['sirsoft-ckeditor5']);
      var n = parseInt(settings && settings.imageMaxSizeMb, 10);
      return n > 0 ? n : null;
    } catch (e) {
      return null;
    }
  }

  /** 사용자 안내: G7Core 토스트(level = 'warning' | 'error')가 없으면 alert(이미지 업로드 기능 공용). */
  function notify(level, msg) {
    var toast = window.G7Core && window.G7Core.toast;
    if (toast && typeof toast[level] === 'function') toast[level](msg);
    else { try { window.alert(msg); } catch (e) {} }
  }

  /** 붙여넣은 파일들을 기존 로컬 이미지 업로드 경로(uploadImage 커맨드)로 넘긴다.
   * 서버 크기 제한을 이미 넘는 파일은 업로드를 아예 시도하지 않고 즉시 안내한다
   * (사후 타임아웃보다 나은 사용자 경험 — 불필요한 대기 자체를 없앤다).
   */
  function uploadPastedImages(editor, files) {
    var maxMb = getCkeditor5MaxUploadMb();
    var maxBytes = maxMb ? maxMb * 1024 * 1024 : null;
    var accepted = [];
    var rejected = [];
    for (var i = 0; i < files.length; i++) {
      if (maxBytes && files[i].size > maxBytes) rejected.push(files[i]);
      else accepted.push(files[i]);
    }
    if (rejected.length) {
      var msg = t('editor.image.too_large_client_check', '이미지 파일이 너무 큽니다(최대 {max}MB). 더 작은 이미지로 다시 시도해주세요.').replace('{max}', String(maxMb));
      notify('warning', msg);
    }
    if (!accepted.length) return;
    try {
      editor.execute('uploadImage', { file: accepted });
    } catch (e) {
      try { console.warn('[g7-ckeditor5-superpack] 클립보드 이미지 업로드 실행 실패:', e); } catch (e2) {}
    }
  }

  /** 붙여넣기 한 번: 등록된 편집 영역 안이고 이미지 바이너리가 있으면 가로채 업로드한다. */
  function handleImagePaste(evt) {
    for (var i = 0; i < pasteImageRoots.length; i++) {
      var entry = pasteImageRoots[i];
      if (!entry.domRoot || !entry.domRoot.isConnected || !entry.domRoot.contains(evt.target)) continue;

      var cd = evt.clipboardData || (evt.originalEvent && evt.originalEvent.clipboardData);
      var files = extractClipboardImageFiles(cd);
      if (!files.length) return; // 바이너리 없음 → CKEditor5 기본 동작에 맡김

      evt.preventDefault();
      evt.stopPropagation();
      if (evt.stopImmediatePropagation) evt.stopImmediatePropagation();
      uploadPastedImages(entry.editor, files);
      return;
    }
  }

  /** document 캡처 단계 paste 리스너를 1회만 등록한다. 처리 중 예외는 이 기능만 건너뛴다. */
  function ensurePasteImageListener() {
    if (pasteImageListenerBound || typeof document === 'undefined') return;
    pasteImageListenerBound = true;
    document.addEventListener('paste', function (evt) {
      try { handleImagePaste(evt); } catch (e) { warnOnce('image paste', e); }
    }, true);
  }

  /** 편집기 컨테이너 하나를 클립보드 이미지 붙여넣기 대상으로 등록한다 (중복 방지).
   * "이미지 복붙" 탭의 imagepaste_enabled 설정이 꺼져 있으면 등록 자체를 하지 않는다 —
   * pasteImageRoots 에 아무 것도 안 쌓이므로 document 캡처 리스너(ensurePasteImageListener)
   * 도 필요 없어져 결과적으로 이 플러그인의 클립보드 가로채기가 전부 비활성화되고
   * sirsoft-ckeditor5 기본 동작(스크린샷 붙여넣기는 계속 되지만 제출 방지 가드는 빠짐,
   * attachSubmitButtonUploadState/attachUploadTimeoutGuard 도 이 함수 안에서만 걸리므로
   * 같이 꺼진다)으로 돌아간다. */
  function attachPasteImageHandlerTo(container) {
    if (container.__ck5spPasteImage) return;
    var cfg = readSettings();
    if (!cfg.imagePasteEnabled) return;
    var editor = editorInstanceNear(container);
    if (!editor) return;
    var domRoot;
    try { domRoot = editor.editing.view.getDomRoot(); } catch (e) { return; }
    if (!domRoot) return;
    if (domRoot.closest('.g7ce-wrapper')) return; // 댓글 편집기는 이미지 업로드 경로가 없다
    container.__ck5spPasteImage = true;
    for (var pr = pasteImageRoots.length - 1; pr >= 0; pr--) {
      if (!pasteImageRoots[pr].domRoot || !pasteImageRoots[pr].domRoot.isConnected) pasteImageRoots.splice(pr, 1); // SPA 이동으로 끊긴 편집기 정리
    }
    pasteImageRoots.push({ domRoot: domRoot, editor: editor });
    ensurePasteImageListener();
    attachSubmitButtonUploadState(editor, domRoot);
    attachUploadTimeoutGuard(editor);
  }

  core.section({
    name: 'image-paste',
    scope: 'editor',
    editorOrder: 20,
    load: 'eager',
    editor: attachPasteImageHandlerTo
  });

  /* ================================================================ *
   *  이미지 업로드 완료 전 "글 작성 완료" 제출 방지
   * ================================================================ *
   *  실측 확인(재현): 이미지 붙여넣기(클립보드 파일이든 스크린샷이든 동일) 직후
   *  CKEditor5 는 모델에 `<img>` 를 즉시 넣지만 `src` 는 업로드가 끝나기 전까지
   *  아예 비워둔다(`ImageUploadEditing._uploadImage` — 벤더 소스 확인). 업로드가
   *  끝나기 전에 "글 작성 완료" 를 누르면 `editor.getData()` 가 그 순간의 상태
   *  그대로 `<img>`(src 속성 자체가 없음)를 돌려주고, 이 사이트의 게시글 폼은
   *  그 값을 그대로 저장한다 — 검증 결과 DB 에 `<figure class="image"><img></figure>`
   *  로 영구 저장되어 이미지 자리가 완전히 빈칸으로 남는다(재현 성공, 게시글 id
   *  38 로 실측). CKEditor5 는 이 상황을 위해 표준 `PendingActions` 플러그인을
   *  이미 제공한다(`FileRepository` 가 `requires` 로 자동 로드 — 별도 플러그인
   *  등록 불필요, 실측으로 `editor.plugins.get('PendingActions').hasAny` 가
   *  업로드 중 `true` 로 바뀌는 것 확인). 문제는 sirsoft-board 의 게시글 폼이
   *  이 표준 신호를 전혀 확인하지 않는다는 것(코드 전수 검색 결과 0건) — 그래서
   *  여기서 "글 작성 완료" 버튼 클릭을 캡처 단계에서 먼저 가로채, 등록된 에디터
   *  중 하나라도 업로드가 진행 중이면 표준 `PendingActions.hasAny` 를 근거로
   *  제출 자체를 막는다. sirsoft-board/sirsoft-basic 폼 정의(JSON)는 수정하지
   *  않는다(무변경 원칙) — 이 감시도 다른 슈퍼팩 기능과 동일하게 전역 스크립트의
   *  캡처 리스너로만 구현한다. 스크린샷 붙여넣기도 동일한 업로드 파이프라인을
   *  타므로 이 가드가 자동으로 함께 보호한다(신규 클립보드 붙여넣기 기능만의
   *  문제가 아니라 sirsoft-ckeditor5 의 기존 구조적 공백이었음).
   */

  var submitGuardBound = false;

  /** 폼 안에 등록된 에디터 중 업로드가 진행 중인 PendingActions 를 찾는다. */
  function findPendingUploadIn(form) {
    for (var i = 0; i < pasteImageRoots.length; i++) {
      var entry = pasteImageRoots[i];
      if (!entry.domRoot || !form.contains(entry.domRoot)) continue;
      try {
        var pa = entry.editor.plugins.get('PendingActions');
        if (pa && pa.hasAny) return pa;
      } catch (e) {}
    }
    return null;
  }

  /** document 캡처 단계에서 게시글 폼의 제출 버튼 클릭을 감시한다 (1회만 등록). */
  function ensureSubmitGuardListener() {
    if (submitGuardBound || typeof document === 'undefined') return;
    submitGuardBound = true;
    document.addEventListener('click', function (evt) {
      var btn = evt.target && evt.target.closest ? evt.target.closest('button') : null;
      if (!btn) return;
      var form = btn.closest('#form');
      if (!form) return;
      // 게시글 폼(#form) 안의 마지막 버튼 = "등록"/"저장" 버튼 (실측 확인 —
      // 취소·카테고리·에디터 툴바 버튼 등은 전부 그 앞에 렌더링됨).
      var formButtons = form.querySelectorAll('button');
      if (!formButtons.length || formButtons[formButtons.length - 1] !== btn) return;

      var pending = findPendingUploadIn(form);
      if (!pending) return; // 업로드 중인 게 없으면 그냥 통과 (정상 제출)

      evt.preventDefault();
      evt.stopPropagation();
      if (evt.stopImmediatePropagation) evt.stopImmediatePropagation();

      var msg = t('editor.image.upload_pending_submit_blocked', '이미지 업로드가 끝날 때까지 잠시만 기다려주세요. 업로드가 끝나면 다시 눌러주세요.');
      notify('warning', msg);
    }, true);
  }

  /* ================================================================ *
   *  등록 버튼 "업로드중" 상태 전환 (위 제출 차단의 1차 방어로 승격)
   * ================================================================ *
   *  위 캡처+토스트 가드는 이제 "혹시 몰라 남겨두는" 이중 안전장치일 뿐이고,
   *  주된 방어는 이 섹션 — 업로드 중에는 버튼을 비활성화(aria-busy)해 클릭이
   *  애초에 발생하지 않게 하고, 글자 문구가 있는 버튼이면 문구도 "업로드중"으로
   *  바꾼다(정상 흐름에서는 위 토스트가 뜰 일이 없다 — 버튼이 이미 막혀 있으므로).
   *  아이콘 전용 버튼은 문구를 바꾸지 않는다(findButtonLabelNode 주석).
   *
   *  여러 이미지가 동시에 업로드 중이어도 표준 `PendingActions.hasAny` 를
   *  그대로 신뢰한다 — `FileRepository` 는 `loaders` 컬렉션 길이가 0 으로
   *  돌아올 때만(즉 모든 로더가 끝났을 때만) pending action 을 제거하므로,
   *  "먼저 끝난 이미지 때문에 버튼이 풀리는" 경우는 표준 동작상 발생하지
   *  않는다(벤더 소스 `_updatePendingAction` 확인 — 별도 카운터 불필요).
   */

  /** 폼(#form) 안에서 제출 버튼(마지막 버튼)을 찾는다. 없으면 null. */
  function findFormSubmitButton(domRoot) {
    var form = domRoot && domRoot.closest ? domRoot.closest('#form') : null;
    if (!form) return null;
    var btns = form.querySelectorAll('button');
    return btns.length ? btns[btns.length - 1] : null;
  }

  /** 글자만 담은(자식 요소가 없고 글자가 있는) 요소면 true. */
  function isTextOnly(el) {
    return !!el && !el.firstElementChild && (el.textContent || '').trim() !== '';
  }

  /**
   * 버튼 안에서 문구를 바꿔도 되는 요소를 찾는다. 없으면 null.
   *
   * 버튼의 자식은 템플릿 렌더러(React)가 관리한다. 요소를 품은 노드의 textContent 를 덮어쓰면
   * React 가 아는 자식(아이콘 `<i>` 등)이 DOM 에서 떨어져 나가고, 다음 렌더에서 React 가 그 자식을
   * 바꾸려다 removeChild 예외를 낸다(아이콘 전용 저장 버튼에서 실측 — 아이콘이 사라지고 저장 때
   * "컴포넌트 로드 실패 [Icon]"). 그래서 글자만 담은 요소(문구 span, 또는 글자만 있는 버튼)일 때만 고르고,
   * 아이콘 전용 버튼은 문구를 건드리지 않는다.
   */
  function findButtonLabelNode(btn) {
    var span = btn.querySelector('span');
    if (isTextOnly(span)) return span;
    if (isTextOnly(btn)) return btn;
    return null;
  }

  /** 제출 버튼을 PendingActions.hasAny 에 묶어 "업로드중" 상태를 전환한다 (편집기당 1회). */
  function attachSubmitButtonUploadState(editor, domRoot) {
    var btn = findFormSubmitButton(domRoot);
    if (!btn || btn.__ck5spUploadStateBound) return;
    btn.__ck5spUploadStateBound = true;

    var pendingActions;
    try { pendingActions = editor.plugins.get('PendingActions'); } catch (e) { return; }
    if (!pendingActions) return;

    // 업로드 중에만 값이 있다. 문구·비활성은 실제 원래 값을 저장했다가 그대로 되돌린다(하드코딩 금지).
    // 툴팁(title·aria-label)은 건드리지 않는다. 아이콘 전용 버튼은 비활성·aria-busy 만 바꾼다.
    var busy = null; // null = 업로드중 상태 아님. { labelNode, label, disabled }

    function onHasAny(evt, name, value) {
      if (value) {
        if (busy === null) {
          var labelNode = findButtonLabelNode(btn);
          busy = { labelNode: labelNode, label: labelNode ? labelNode.textContent : null, disabled: btn.disabled };
        }
        if (busy.labelNode) busy.labelNode.textContent = t('editor.image.uploading_button_label', '업로드중');
        btn.disabled = true;
        btn.setAttribute('aria-busy', 'true');
      } else if (busy !== null) {
        if (busy.labelNode && busy.labelNode.isConnected) busy.labelNode.textContent = busy.label;
        btn.disabled = busy.disabled;
        btn.removeAttribute('aria-busy');
        busy = null;
      }
    }
    try { pendingActions.on('change:hasAny', onHasAny); } catch (e) { warnOnce('upload state', e); }
  }

  /* ================================================================ *
   *  업로드 멈춤(영구 pending) 안전장치 — 강제 타임아웃
   * ================================================================ *
   *  실측 확인: 3.7MB~8MB대 이미지를 실제로 붙여넣으면 서버 크기 제한
   *  (`imageMaxSizeMb`, 이 사이트는 50MB로 충분히 여유 — 크기 제한에 걸린
   *  게 아님)에는 안 걸리는데도 업로드가 끝나지도 실패하지도 않고 무한정
   *  멈춘다. 원인을 추적한 결과 — php-fpm 워커는 전부 idle(sleeping) 상태로
   *  실제 처리 중이 아니었고, Laravel 로그에도 해당 요청이 전혀 기록되지
   *  않았으며, Cloudflare Tunnel(cloudflared) 로그에 해당 업로드 요청마다
   *  `"Incoming request ended abruptly: context canceled"` 가 정확히 대응되는
   *  것을 확인했다 — 즉 서버(PHP)가 멈춘 게 아니라 **클라이언트→오리진 전송이
   *  중간에 끊기고, XHR 이 그 상태에서 load/error 이벤트를 받지 못해 영원히
   *  대기하는 것**이 근본 원인으로 보인다(정확한 원인 계층 — 터널/네트워크
   *  구간의 문제로 추정 — 은 이 플러그인의 코드 범위 밖이라 이번엔 근본
   *  차단 대신 클라이언트 타임아웃으로 사용자를 무한 대기에서 반드시
   *  풀어주는 안전장치를 넣는다).
   *
   *  `FileRepository.loaders` 컬렉션 레벨에서 건다 — 이 컬렉션은 트리거가
   *  클립보드 붙여넣기든 스크린샷 붙여넣기든 에디터의 다른 업로드 경로든
   *  전부 공유하므로, 이 안전장치는 자동으로 모든 업로드 경로에 공통 적용된다.
   *
   *  **실측으로 드러난 추가 함정**: 벤더 `Loader.abort()`는 상태를 `aborted`로
   *  바꾸고 어댑터의 `xhr.abort()`를 호출할 뿐 — 실제 정리(모델에서 이미지
   *  제거, `FileRepository.loaders`에서 제거, `PendingActions` 해제)는 그
   *  `xhr`가 비동기로 발화하는 네이티브 `abort` 이벤트를 CKEditor5 내부
   *  `ImageUploadEditing._readAndUpload`의 프라미스 체인이 받아야만 일어난다.
   *  이 사이트의 실제 정체 상황(업로드 바디는 100% 전송 완료됐지만 서버
   *  응답이 영영 안 오는 상태 — Cloudflare Tunnel 쪽 절단으로 추정)에서는
   *  **`xhr.abort()`를 호출해도 그 네이티브 `abort` 이벤트가 발화하지 않는
   *  것을 직접 재현·확인했다**(`loader.abort()`를 수동 호출한 뒤 여러 초를
   *  기다려도 `loaders.length`가 줄지 않고 `PendingActions.hasAny`도 계속
   *  `true`로 남음). 그래서 이 타임아웃 가드는 `loader.abort()` 호출에만
   *  기대지 않고, 그 비동기 콜백이 안 와도 사용자가 절대 갇히지 않도록
   *  **모델의 이미지 요소 제거 + `FileRepository.destroyLoader()` 호출을
   *  우리가 직접, 그 자리에서 수행**한다(둘 다 CKEditor5가 공개하는 표준
   *  API — 내부 전용 메서드를 억지로 파고든 게 아니다).
   */

  /** 업로드 하나가 이 시간(ms) 안에 끝나지 않으면 강제로 정리한다.
   * 서버 fastcgi_read_timeout(600s)보다 훨씬 짧게 잡아, 사용자가 실제로
   * 체감하기 전에 안내와 함께 풀어준다. */
  var UPLOAD_STUCK_TIMEOUT_MS = 45000;

  /** 모델에서 이 uploadId 를 가진 이미지 요소를 찾아 제거한다(있으면). */
  function removeStuckUploadImageElement(editor, uploadId) {
    var root = editor.model.document.getRoot();
    var target = null;
    var walker = editor.model.createRangeIn(root).getWalker({ ignoreElementEnd: true });
    for (var step = walker.next(); !step.done; step = walker.next()) {
      var value = step.value;
      var item = value.item;
      if (item.getAttribute && item.getAttribute('uploadId') === uploadId) {
        target = item;
        break;
      }
    }
    if (target) {
      editor.model.change(function (writer) { writer.remove(target); });
    }
  }

  /** 편집기 하나의 FileRepository 에 강제 타임아웃 가드를 붙인다(편집기당 1회). */
  function attachUploadTimeoutGuard(editor) {
    if (editor.__ck5spUploadTimeoutGuard) return;
    editor.__ck5spUploadTimeoutGuard = true;

    var fileRepo;
    try { fileRepo = editor.plugins.get('FileRepository'); } catch (e) { return; }
    if (!fileRepo) return;

    fileRepo.loaders.on('add', function (evt, loader) {
      var settled = false;

      var timer = window.setTimeout(function () {
        if (settled) return;
        settled = true;

        try { loader.abort(); } catch (e) {}
        // xhr.abort() 의 비동기 콜백을 기다리지 않고 즉시 직접 정리한다
        // (위 주석 — 이 환경에서 그 콜백이 오지 않는 경우를 실측 확인).
        try { removeStuckUploadImageElement(editor, loader.id); } catch (e) {}
        try { fileRepo.destroyLoader(loader); } catch (e) {}

        var msg = t('editor.image.upload_timeout', '이미지 업로드가 너무 오래 걸려 취소되었습니다. 파일 크기나 네트워크 상태를 확인한 뒤 다시 시도해주세요.');
        notify('error', msg);
      }, UPLOAD_STUCK_TIMEOUT_MS);

      function onRemoved(evt2, removedItem) {
        if (removedItem !== loader) return;
        settled = true;
        window.clearTimeout(timer);
        fileRepo.loaders.off('remove', onRemoved);
      }
      fileRepo.loaders.on('remove', onRemoved);
    });
  }

  // 제출 가드는 컨테이너마다 불리지만 document 리스너는 한 번만 건다(submitGuardBound).
  core.section({
    name: 'upload-guards',
    scope: 'editor',
    editorOrder: 30,
    load: 'eager',
    editor: ensureSubmitGuardListener
  });

  /* ================================================================ *
   *  에디터 스타일 — 본문 기본 글자크기·줄간격 (전역, 기본은 댓글 제외)
   * ================================================================ *
   *  - **게시글 본문(방문자 화면)**: `.ck-content.prose` — sirsoft-board 의
   *    `html_content` 확장 포인트가 붙이는 클래스 조합.
   *  - **댓글(방문자 화면)**: 댓글은 `.ck-content`/`prose` 경로를 전혀 타지 않는다
   *    (재조사 확인).
   *    sirsoft-board 코어 댓글 API 에는 `content_mode` 필드가 없어 댓글 본문은 항상
   *    `<p class="text-gray-700 dark:text-gray-300">…</p>` 로 text 바인딩(HTML
   *    이스케이프) 렌더링된다. 실제로 굵게·목록·표 등 서식이 보이는 것은
   *    g7-comment-editor 의 `upgradeRenderedComments()` 가 전역에서
   *    `p.text-gray-700` + `dark:text-gray-300` 조합을 스캔해 새니타이즈된 HTML 로
   *    `innerHTML` 승격시키는, sirsoft-board 렌더링과는 완전히 별개인 후처리
   *    경로 때문이다(승격 후에도 클래스는 그대로 `text-gray-700 dark:text-gray-300`
   *    이며 `ck-content`/`prose` 계열 클래스는 붙지 않음, 실브라우저 DOM 확인).
   *    따라서 `editor_apply_to_comments` 설정이 켜지면 g7-comment-editor 자신이
   *    승격 대상 판별에 쓰는 것과 동일한 조합인 `p.text-gray-700.dark\:text-gray-300`
   *    셀렉터를 규칙에 추가한다 — CSS는 DOM 클래스 기준으로 적용되므로 그 클래스를
   *    어느 플러그인이 렌더링/승격했는지는 무관하다(슈퍼팩·g7-comment-editor 어느
   *    쪽 파일도 건드리지 않음).
   *  - **편집 화면**: 표식은 CKEditor 가 관리하지 않는 **바깥 컨테이너**에 붙이고,
   *    CSS 는 그 아래 `.ck-editor__editable` 에 건다. 편집 루트(`getDomRoot()`)에
   *    직접 붙이면 CKEditor 렌더러가 포커스 전환 때 루트 class 를 다시 써서 표식이
   *    지워진다(1.5.0 에서 고침).
   *    - 게시글 본문 에디터: 코어 판정 `postEditorContainers()`(05-area) — sirsoft-ckeditor5 1.1 의
   *      `div#ckeditor5-<이름>`, 1.0 의 `div.ckeditor5-wrapper`. 편집기는 그 안에 생성
   *    - 댓글 에디터: `div.g7ce-wrapper` (g7-comment-editor 가 만드는 컨테이너).
   *      "댓글에도 적용" 옵션이 켜져 있을 때만 붙인다.
   *    컨테이너는 안에 `.ck-editor__editable` 이 있을 때만 대상이다.
   *
   * font-size/line-height 는 `ckeditor5.css`에 `.ck-content` 베이스 규칙이 아예
   * 없어(조사 확인) 경합 대상 자체가 없지만, 로드 순서가 결정론적이지 않은 동적
   * 주입 CSS(둘 다 런타임에 <head>/DOM 에 붙음)라는 특성상 `!important`로 안전하게
   * 고정한다.
   */

  var EDITOR_STYLE_ID = 'ck5sp-editor-style';
  var EDITOR_STYLE_MARKER = 'ck5sp-body-editor-style';
  var COMMENT_EDITOR_STYLE_MARKER = 'ck5sp-comment-editor-style';

  /**
   * 에디터 제목(CKEditor 기본 heading 옵션: 제목 1·2·3 = h2·h3·h4)의 크기·줄간격·여백·굵기.
   * 템플릿 Tailwind Preflight 가 h1~h6 를 `font-size/font-weight: inherit` 로 리셋해 제목이
   * 본문 크기로 보이므로 여기서 준다. em 은 본문 글자 크기(글자 크기) / 그 제목 자신의 크기(여백) 기준.
   * `!important` 는 쓰지 않는다 — 사용자가 인라인 style 로 준 크기가 이기게 한다.
   * 마크다운 변환 제목(`[data-ck5-md]`)은 자기 규칙(10 조각)이 있으므로 제외한다.
   */
  var EDITOR_HEADINGS = [
    ['h2', '1.5em', '1.2em', '.6em'],
    ['h3', '1.3em', '1.1em', '.5em'],
    ['h4', '1.15em', '1em', '.5em']
  ];

  function editorHeadingCss(scopes) {
    return EDITOR_HEADINGS.map(function (h) {
      var sel = scopes.map(function (s) { return s + ' ' + h[0] + ':not([data-ck5-md])'; }).join(',');
      return sel + '{font-size:' + h[1] + ';line-height:1.4;margin-top:' + h[2] + ';margin-bottom:' + h[3] + ';font-weight:700;}';
    }).join('');
  }

  /** 관리자 설정값으로 <style> 태그를 생성/갱신/제거한다(멱등). */
  function injectEditorStyleCss(cfg) {
    var existing = document.getElementById(EDITOR_STYLE_ID);
    if (!cfg.editorStyleEnabled) {
      if (existing) existing.remove();
      return;
    }
    var selectors = ['.ck-content.prose'];
    if (cfg.editorApplyToComments) selectors.push('p.text-gray-700.dark\\:text-gray-300');
    var editorScopes = ['.' + EDITOR_STYLE_MARKER + ' .ck-editor__editable', '.' + COMMENT_EDITOR_STYLE_MARKER + ' .ck-editor__editable'];
    var rule = 'font-size:' + cfg.editorFontSize + 'px!important;line-height:' + cfg.editorLineHeight + '!important;';
    var css = selectors.join(',') + '{' + rule + '}'
      + editorScopes.join(',') + '{' + rule + '}'
      + editorHeadingCss(selectors.concat(editorScopes));
    if (existing) {
      if (existing.textContent !== css) existing.textContent = css;
      return;
    }
    var el = document.createElement('style');
    el.id = EDITOR_STYLE_ID;
    el.textContent = css;
    document.head.appendChild(el);
  }

  /** 편집기 바깥 컨테이너 목록에 표식 클래스를 붙이거나 뗀다(안에 편집 영역이 있을 때만 붙임). */
  function markEditorContainers(list, marker, enabled) {
    for (var i = 0; i < list.length; i++) {
      var want = enabled && !!list[i].querySelector('.ck-editor__editable');
      if (list[i].classList.contains(marker) !== want) list[i].classList.toggle(marker, want);
    }
  }

  /**
   * 본문 에디터·댓글 에디터 컨테이너의 표식을 설정에 맞춘다(멱등).
   * 본문 에디터는 코어 판정(`postEditorContainers`, 05-area)을 쓴다 — sirsoft-ckeditor5 1.1 은 `div.ckeditor5-wrapper`
   * 가 없어 1.5.0~1.6.1 에서 글쓰기 화면 표식이 붙지 않았다(1.7.0 에서 고침).
   */
  function applyEditorStyleMarkers() {
    var cfg = readSettings();
    var on = !!cfg.editorStyleEnabled;
    markEditorContainers(postEditorContainers(document), EDITOR_STYLE_MARKER, on);
    markEditorContainers(document.querySelectorAll('div.g7ce-wrapper'), COMMENT_EDITOR_STYLE_MARKER, on && !!cfg.editorApplyToComments);
  }

  // 부팅 때 스타일 태그, 편집기 스캔 끝마다 표식(컨테이너 목록과 무관한 고정 구조).
  core.section({
    name: 'editor-style',
    scope: 'editor',
    load: 'eager',
    styles: [EDITOR_STYLE_ID],
    boot: injectEditorStyleCss,
    editorEnd: applyEditorStyleMarkers
  });

  /* ================================================================ *
   *  코드 서식 — 본문 에디터에 인라인 코드·코드 블록 버튼 (1.5.0)
   * ================================================================ *
   *  - sirsoft-ckeditor5 를 고치지 않고, 설치된 CKEditor 빌드의 Code·CodeBlock 플러그인을
   *    **게시글 본문 에디터에만** 넣는다. sirsoft 는 `extraPlugins` 를 넘기지 않고, 플러그인은
   *    생성 뒤에 더할 수 없으므로 `ClassicEditor.create` 를 감싸 config 복사본에 더한다.
   *  - UMD 는 `window.CKEDITOR = {}` 를 먼저 대입하고 `exports.ClassicEditor = …` 를 나중에
   *    채운다. 그래서 `window.CKEDITOR` 대입과 그 객체의 `ClassicEditor` 대입을 접근자로 잡아
   *    감싼다(이미 로드돼 있으면 바로 감싼다). g7-comment-editor 는 같은 ClassicEditor 를
   *    쓰지만, 대상 요소가 본문 에디터 컨테이너(코어 `isPostEditorEl`) 밖이므로 건드리지 않는다.
   *  - 어떤 예외도 에디터 생성을 막지 않는다: 원래 config 로 넘기고 console.warn 을 한 번만.
   *  - 저장된 코드의 표시 스타일은 설정과 무관하게 항상 넣는다(끄더라도 기존 글의 코드는 보여야 함).
   *    마크다운 변환 코드(`code[data-ck5-mdc]`, `pre.ck5-md-pre`)도 같은 규칙을 쓴다(1.6.0, 툴바 코드 모양).
   *    툴바 선택자는 그대로 두고 규칙마다 마크다운 선택자를 뒤에 더한다(툴바 쪽 우선순위를 바꾸지 않으려고).
   */

  var CODE_STYLE_ID = 'ck5sp-code-style';
  var codeFormatWarned = false;

  function codeFormatWarn(reason) {
    if (codeFormatWarned) return;
    codeFormatWarned = true;
    try { console.warn('[' + IDENTIFIER + '] code formatting disabled: ' + (reason && reason.message ? reason.message : reason)); } catch (e) {}
  }

  /** 툴바 항목 복사본에 name 을 after 바로 뒤(없으면 끝)에 넣는다. 이미 있으면 그대로. */
  function insertToolbarItem(items, name, after) {
    if (items.indexOf(name) !== -1) return;
    var i = items.indexOf(after);
    if (i === -1) items.push(name);
    else items.splice(i + 1, 0, name);
  }

  /** 본문 에디터면 Code·CodeBlock·툴바 항목을 더한 config 복사본을, 아니면 원래 cfg 를 돌려준다. */
  function codeFormatConfig(el, cfg) {
    if (!codeFormatEnabled()) return cfg;
    // 본문 에디터 판정은 코어 한 곳(05-area isPostEditorEl). 1.5.0~1.6.1 은 `.ckeditor5-wrapper` 만 봐서
    // sirsoft-ckeditor5 1.1(클래스 없음, id 컨테이너)에서 버튼이 들어가지 않았다(1.7.0 에서 고침).
    if (!isPostEditorEl(el)) return cfg;
    var CK = window.CKEDITOR;
    if (!CK || !CK.Code || !CK.CodeBlock) { codeFormatWarn('Code/CodeBlock not found in the CKEditor build'); return cfg; }
    if (!cfg || !Array.isArray(cfg.plugins) || !cfg.toolbar || !Array.isArray(cfg.toolbar.items)) { codeFormatWarn('unexpected editor config'); return cfg; }

    var extra = [];
    if (cfg.plugins.indexOf(CK.Code) === -1) extra.push(CK.Code);
    var addBlock = cfg.plugins.indexOf(CK.CodeBlock) === -1;
    if (addBlock) extra.push(CK.CodeBlock);

    var items = cfg.toolbar.items.slice();
    insertToolbarItem(items, 'code', 'strikethrough');
    insertToolbarItem(items, 'codeBlock', 'blockQuote');

    var next = Object.assign({}, cfg, {
      extraPlugins: (Array.isArray(cfg.extraPlugins) ? cfg.extraPlugins : []).concat(extra),
      toolbar: Object.assign({}, cfg.toolbar, { items: items })
    });
    // CKEditor 는 'Plain text' 라벨을 스스로 번역한다(ko: 평문). 이미 CodeBlock 이 있는 프리셋은 언어 설정도 그대로 둔다.
    if (addBlock && !cfg.codeBlock) next.codeBlock = { languages: [{ language: 'plaintext', label: 'Plain text' }] };
    return next;
  }

  /** 등록된 생성 설정 보강 함수(`core.editorConfig`)를 순서대로 적용한다. 하나가 예외를 내면 그것만 건너뛴다. */
  function applyEditorConfigHooks(el, cfg) {
    var next = cfg;
    for (var i = 0; i < editorConfigHooks.length; i++) {
      try {
        var r = editorConfigHooks[i](el, next);
        if (r) next = r;
      } catch (e) { warnOnce('editor config hook ' + i, e); }
    }
    return next;
  }

  /** 등록된 설정 보강을 적용해 원래 create 를 부른다(코드 서식이 첫 항목, 1.7.0 글자 수가 그다음). */
  function wrapClassicEditor(C) {
    if (!C || C.__ck5spCodeWrapped || typeof C.create !== 'function') return;
    var original = C.create;
    try {
      C.create = function (el, cfg) {
        return original.call(this, el, applyEditorConfigHooks(el, cfg));
      };
      C.__ck5spCodeWrapped = true;
    } catch (e) { codeFormatWarn(e); }
  }

  /** UMD exports 객체: ClassicEditor 가 있으면 바로, 나중에 대입되면 그때 감싼다. */
  function watchCkeditorExports(ck) {
    if (!ck || typeof ck !== 'object') return;
    var current = ck.ClassicEditor;
    if (current) wrapClassicEditor(current);
    var d = Object.getOwnPropertyDescriptor(ck, 'ClassicEditor');
    if (d && d.configurable === false) return;
    Object.defineProperty(ck, 'ClassicEditor', {
      configurable: true,
      enumerable: true,
      get: function () { return current; },
      set: function (v) { current = v; wrapClassicEditor(v); }
    });
  }

  function installCodeFormatHook() {
    try {
      var current = window.CKEDITOR;
      if (current) watchCkeditorExports(current);
      var d = Object.getOwnPropertyDescriptor(window, 'CKEDITOR');
      if (d && d.configurable === false) return;
      Object.defineProperty(window, 'CKEDITOR', {
        configurable: true,
        enumerable: true,
        get: function () { return current; },
        set: function (v) {
          current = v;
          try { watchCkeditorExports(v); } catch (e) { codeFormatWarn(e); }
        }
      });
    } catch (e) { codeFormatWarn(e); }
  }

  /** 저장된 코드 표시 스타일(설정 무관, 1회). */
  function injectCodeStyle() {
    if (document.getElementById(CODE_STYLE_ID)) return;
    var scopes = ['.ck-content.prose'].concat(postEditorCss('.ck-editor__editable').split(','));
    var sel = function (suffix, prefix) {
      return scopes.map(function (s) { return (prefix || '') + s + ' ' + suffix; }).join(',');
    };
    var inline = ':not(pre)>code:not([data-ck5-mdc])';
    var block = 'pre:not(.ck5-md-pre)';
    var mdInline = '.ck-content code[data-ck5-mdc]'; // 마크다운 인라인 코드(방문자 화면)
    var mdBlock = '.ck-content pre.ck5-md-pre'; // 마크다운 코드 블록(방문자 화면)
    var el = document.createElement('style');
    el.id = CODE_STYLE_ID;
    el.textContent = ''
      + sel(inline) + ',' + mdInline + '{font-size:.9em;padding:.1em .35em;border-radius:4px;background:#f1f5f9;color:#1e293b;}'
      + sel(block) + ',' + mdBlock + '{font-size:.9em;line-height:1.5;white-space:pre;overflow-x:auto;padding:.8em 1em;border-radius:6px;border:1px solid #e2e8f0;background:#f8fafc;color:#1e293b;}'
      + sel(block + '>code') + ',' + mdBlock + '>code' + '{font-size:inherit;background:transparent;padding:0;color:inherit;white-space:inherit;}'
      + sel(inline, 'html.dark ') + ',html.dark ' + mdInline + '{background:#334155;color:#e2e8f0;}'
      + sel(block, 'html.dark ') + ',html.dark ' + mdBlock + '{background:#0f172a;color:#e2e8f0;border-color:#334155;}'
      // 가로 스크롤바를 항상 보이게(macOS 는 평소 숨김). 웹킷 규칙은 Chrome·Safari 용이다.
      // Chrome 121+ 는 표준 scrollbar-* 가 있으면 웹킷 규칙을 무시하므로, 표준 속성은 Firefox 에만 준다.
      + sel(block + '::-webkit-scrollbar') + ',' + mdBlock + '::-webkit-scrollbar' + '{height:8px;}'
      + sel(block + '::-webkit-scrollbar-track') + ',' + mdBlock + '::-webkit-scrollbar-track' + '{background:#e2e8f0;border-radius:4px;}'
      + sel(block + '::-webkit-scrollbar-thumb') + ',' + mdBlock + '::-webkit-scrollbar-thumb' + '{background:#64748b;border-radius:4px;}'
      + sel(block + '::-webkit-scrollbar-track', 'html.dark ') + ',html.dark ' + mdBlock + '::-webkit-scrollbar-track' + '{background:#1e293b;}'
      + sel(block + '::-webkit-scrollbar-thumb', 'html.dark ') + ',html.dark ' + mdBlock + '::-webkit-scrollbar-thumb' + '{background:#94a3b8;}'
      + '@supports (-moz-appearance:none){'
      + sel(block) + ',' + mdBlock + '{scrollbar-width:thin;scrollbar-color:#64748b #e2e8f0;}'
      + sel(block, 'html.dark ') + ',html.dark ' + mdBlock + '{scrollbar-color:#94a3b8 #1e293b;}'
      + '}'
      // 언어가 plaintext 하나라 코드 블록 split button 의 언어 목록 화살표는 쓸모가 없다(본문 에디터만).
      + postEditorCss('.ck-code-block-dropdown .ck-splitbutton__arrow') + '{display:none;}';
    (document.head || document.documentElement).appendChild(el);
  }

  // install 은 등록 즉시(= 번들 평가 중 이 자리) 실행된다. 대입 훅은 CKEditor UMD 보다 먼저 걸려야 한다.
  core.section({
    name: 'code-format',
    scope: 'editor',
    load: 'eager',
    styles: [CODE_STYLE_ID],
    install: function () {
      // 생성 설정 보강의 첫 항목 — 코드 서식(1.5.0 동작 그대로). 그 뒤에 다른 기능이 core.editorConfig 로 더한다.
      editorConfigHooks.unshift(function (el, cfg) {
        try { return codeFormatConfig(el, cfg); } catch (e) { codeFormatWarn(e); return cfg; }
      });
      installCodeFormatHook();
      try { injectCodeStyle(); } catch (e) { codeFormatWarn(e); }
    }
  });

  /* ================================================================ *
   *  코드 블록 복사 버튼 — 방문자 본문 (1.5.0)
   * ================================================================ *
   *  - 방문자 본문(`.ck-content`)의 모든 `pre`(툴바 코드 블록·마크다운 ``` 코드 블록) 오른쪽
   *    위에 반투명 복사 버튼을 단다. 인라인 코드에는 달지 않는다. `codeformat_enabled` 와
   *    무관하게 항상 단다(기존 글의 코드 블록도 복사할 수 있어야 함).
   *  - 편집 영역(`.ck-editor__editable` 도 `.ck-content`)·댓글 편집기는 제외한다. 버튼이
   *    편집 모델에 섞여 저장되면 안 되기 때문이다.
   *  - 별도 감시기·타이머 없이 기존 `scan()` 경로에서 부른다. 이미 버튼이 있는 `pre` 는
   *    건너뛰므로 반복 호출해도 같다. 기존 노드를 옮기거나 감싸지 않고 버튼만 `pre` 첫
   *    자식으로 넣는다.
   *  - `position: sticky` 는 `pre` 콘텐츠 상자를 벗어나지 못해 가로 스크롤 시 밀려난다.
   *    그래서 절대 위치 + `pre` 의 scroll 이벤트에서 `translateX(scrollLeft)` 로 되돌린다.
   */

  var CODE_COPY_STYLE_ID = 'ck5sp-code-copy-style';
  var CODE_COPY_DONE_MS = 1500;
  var codeCopyWarned = false;

  var COPY_ICON = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">'
    + '<rect x="9" y="9" width="12" height="12" rx="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg>';
  var CHECK_ICON = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">'
    + '<polyline points="20 6 9 17 4 12"></polyline></svg>';

  function codeCopyWarn(reason) {
    if (codeCopyWarned) return;
    codeCopyWarned = true;
    try { console.warn('[' + IDENTIFIER + '] code copy failed: ' + (reason && reason.message ? reason.message : reason)); } catch (e) {}
  }

  /** 언어 파일에 키가 없으면 문서 언어(ko 여부)로 대체 문구를 고른다. */
  function codeCopyLabel(done) {
    var lang = (document.documentElement.getAttribute('lang') || '').toLowerCase();
    var ko = lang.indexOf('ko') === 0;
    return done
      ? t('content.code_copy.done', ko ? '복사됨' : 'Copied')
      : t('content.code_copy.label', ko ? '코드 복사' : 'Copy code');
  }

  function injectCodeCopyStyle() {
    if (document.getElementById(CODE_COPY_STYLE_ID)) return;
    var s = document.createElement('style');
    s.id = CODE_COPY_STYLE_ID;
    s.textContent = [
      // 첫 줄 위를 버튼 전용 띠로 비운다(원래 위 여백 + 36px). 화면만 바뀌고 저장·복사 텍스트에는 빈 줄이 없다.
      // 원래 위 여백: 툴바·마크다운 코드 블록 모두 .8em(70, 1.6.0 에서 마크다운도 툴바 모양).
      '.ck-content pre[data-ck5sp-copy]{position:relative;}',
      '.ck-content pre[data-ck5sp-copy][data-ck5sp-copy]:not(.ck5-md-pre){padding-top:calc(.8em + 36px);}',
      '.ck-content pre.ck5-md-pre[data-ck5sp-copy]{padding-top:calc(.8em + 36px);}',
      '.ck-content pre>.ck5sp-copy-btn{position:absolute;top:10px;right:.4em;z-index:1;display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;margin:0;padding:0;border:0;border-radius:6px;background:#e2e8f0;color:#334155;opacity:.5;cursor:pointer;font:inherit;line-height:1;transition:opacity .15s;}',
      '.ck-content pre>.ck5sp-copy-btn:hover,.ck-content pre>.ck5sp-copy-btn:focus-visible{opacity:1;}',
      '.ck-content pre>.ck5sp-copy-btn:focus-visible{outline:2px solid currentColor;outline-offset:1px;}',
      '.ck-content pre>.ck5sp-copy-btn svg{display:block;width:16px;height:16px;}',
      'html.dark .ck-content pre>.ck5sp-copy-btn{background:#334155;color:#e2e8f0;}',
      '@media print{.ck-content pre>.ck5sp-copy-btn{display:none;}}'
    ].join('\n');
    (document.head || document.documentElement).appendChild(s);
  }

  /** 복사할 텍스트: 직계 `code` 가 있으면 그 글자, 없으면 버튼을 뺀 `pre` 글자. */
  function codeCopyText(pre) {
    for (var i = 0; i < pre.children.length; i++) {
      if (pre.children[i].tagName === 'CODE') return pre.children[i].textContent;
    }
    var clone = pre.cloneNode(true);
    var btns = clone.querySelectorAll('.ck5sp-copy-btn');
    for (var j = 0; j < btns.length; j++) btns[j].parentNode.removeChild(btns[j]);
    return clone.textContent;
  }

  function copyByTextarea(text) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '0';
    ta.style.left = '-9999px';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    var ok = false;
    try {
      ta.select();
      ok = document.execCommand('copy');
    } catch (e) { ok = false; }
    document.body.removeChild(ta);
    return ok;
  }

  function copyCodeText(text, done) {
    var fallback = function (why) {
      if (copyByTextarea(text)) done();
      else codeCopyWarn(why || 'execCommand copy returned false');
    };
    var clip = navigator.clipboard;
    if (clip && typeof clip.writeText === 'function') {
      try {
        clip.writeText(text).then(done, function (err) { fallback(err); });
        return;
      } catch (e) { /* 아래 대체 경로 */ }
    }
    fallback();
  }

  function showCodeCopied(btn) {
    btn.setAttribute('data-state', 'done');
    btn.setAttribute('aria-label', codeCopyLabel(true));
    btn.innerHTML = CHECK_ICON;
    clearTimeout(btn._ck5spCopyTimer);
    btn._ck5spCopyTimer = setTimeout(function () {
      btn.removeAttribute('data-state');
      btn.setAttribute('aria-label', codeCopyLabel(false));
      btn.innerHTML = COPY_ICON;
    }, CODE_COPY_DONE_MS);
  }

  function attachCodeCopyButton(pre) {
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'ck5sp-copy-btn';
    btn.setAttribute('aria-label', codeCopyLabel(false));
    btn.innerHTML = COPY_ICON;
    btn.addEventListener('click', function (ev) {
      ev.preventDefault();
      ev.stopPropagation();
      copyCodeText(codeCopyText(pre), function () { showCodeCopied(btn); });
    });
    pre.setAttribute('data-ck5sp-copy', '1');
    pre.insertBefore(btn, pre.firstChild);
    if (!pre._ck5spCopyScroll) {
      pre._ck5spCopyScroll = true;
      pre.addEventListener('scroll', function () {
        var b = pre.querySelector(':scope > .ck5sp-copy-btn');
        if (b) b.style.transform = pre.scrollLeft ? 'translateX(' + pre.scrollLeft + 'px)' : '';
      }, { passive: true });
    }
  }

  /** 방문자 본문의 코드 블록마다 복사 버튼을 단다(이미 있으면 건너뜀). */
  function addCodeCopyButtons(root) {
    var pres;
    try { pres = (root || document).querySelectorAll('pre'); } catch (e) { return; }
    if (!pres.length) return;
    injectCodeCopyStyle();
    for (var i = 0; i < pres.length; i++) {
      var pre = pres[i];
      if (!pre.closest('.ck-content')) continue;
      if (pre.closest('.ck-editor__editable, .ck-editor, .g7ce-wrapper')) continue;
      if (pre.querySelector(':scope > .ck5sp-copy-btn')) continue;
      try { attachCodeCopyButton(pre); } catch (e) { codeCopyWarn(e); }
    }
  }

  // 게이트 없음: 다른 방문자 기능이 모두 꺼져 있어도 root 에 한 번 돈다(코드 복사는 설정 없이 항상 켜짐).
  core.section({
    name: 'code-copy',
    scope: 'visitor',
    order: 20,
    load: 'eager',
    styles: [CODE_COPY_STYLE_ID],
    visitor: addCodeCopyButtons
  });

  /* ================================================================ *
   *  글자색·배경색 — 본문 에디터에 FontColor·FontBackgroundColor 버튼 (1.8.0, 기본 꺼짐)
   * ================================================================ *
   *  - sirsoft-ckeditor5 의 `standard` 툴바는 두 플러그인을 싣지 않는다(`full` 만 싣는다).
   *    툴바 설정을 바꾸지 않고, 설치된 CKEditor 빌드(UMD)의 FontColor·FontBackgroundColor 를
   *    코드 서식과 같은 생성 설정 보강(`core.editorConfig`)으로 **사용자 글쓰기·수정 화면의 본문 에디터에만** 더한다
   *    (글쓰기 도우미 탭의 다른 기능과 같은 범위 — 댓글 입력창·관리자 화면 제외).
   *  - 이미 두 플러그인을 싣는 설정(`full`)이면 플러그인·버튼·색 목록을 하나도 더하지 않는다(중복 방지).
   *  - 색 목록은 라이트·다크 두 배경에서 모두 읽히는 짧은 목록으로 고정하고(직접 입력기 없음),
   *    문서에 쓰인 색 칸(documentColors)도 끈다 — 붙여 넣은 다른 색이 목록에 섞이지 않게.
   *  - 다크 모드 보정(설정 무관, 항상): 배경색이 칠해진 글자는 다크 모드에서도 어두운 글자로 보인다
   *    (밝은 배경 위 밝은 본문 글자 방지). 글자에 직접 준 색은 인라인 style 이 이 규칙보다 앞선다.
   *  - 어떤 예외도 에디터 생성을 막지 않는다(원래 config 로 넘기고 console.warn 한 번).
   *  - 1.6.0 섹션 구조: 감싼 함수 안에만 이름을 두고, 시험용 순수 함수는 `core.ns('font-color')` 로만 내보낸다.
   */
  (function (core) {
    'use strict';

    var COLOR_STYLE_ID = 'ck5sp-color-style';
    var COLOR_DARK_TEXT = '#1e293b';
    var warned = false;

    // 글자색: 흰 배경과 다크 배경(gray-800·900) 모두에서 대비 3:1 이상(1.8.0 측정, DECISIONS)
    // [색, 언어 키, 한국어 이름(번역이 없을 때)]
    var FONT_COLORS = [
      ['#dc2626', 'red', '빨강'],
      ['#cf5730', 'orange_dark', '진한 주황'],
      ['#d97757', 'orange', '주황'],
      ['#d97706', 'amber', '호박색'],
      ['#16a34a', 'green', '초록'],
      ['#0d9488', 'teal', '청록'],
      ['#0284c7', 'sky', '파랑'],
      ['#8b5cf6', 'purple', '보라'],
      ['#db2777', 'pink', '분홍'],
      ['#6b7280', 'gray', '회색']
    ];
    // 배경색: 밝은 파스텔(어두운 글자와 대비 7:1 이상). 다크 모드에서는 아래 보정으로 글자를 어둡게 한다.
    var BG_COLORS = [
      ['#fef08a', 'bg_yellow', '노랑'],
      ['#fed7aa', 'bg_orange', '주황'],
      ['#fbcfe8', 'bg_pink', '분홍'],
      ['#bbf7d0', 'bg_green', '초록'],
      ['#bfdbfe', 'bg_blue', '파랑'],
      ['#e5e7eb', 'bg_gray', '회색']
    ];
    // 두 버튼을 넣을 자리: 기본 서식 묶음의 끝(코드 서식이 켜져 있으면 인라인 코드 뒤)
    var TOOLBAR_AFTER = ['code', 'strikethrough', 'underline', 'italic', 'bold'];
    var BUTTONS = ['fontColor', 'fontBackgroundColor'];

    function warn(reason) {
      if (warned) return;
      warned = true;
      try { console.warn('[' + IDENTIFIER + '] font colors disabled: ' + (reason && reason.message ? reason.message : reason)); } catch (e) {}
    }

    /** 순수 함수: 툴바 항목 복사본에 두 버튼을 기본 서식 묶음 뒤에 넣는다. 이미 있는 이름은 넣지 않는다. */
    function insertColorButtons(items) {
      var out = (items || []).slice();
      var add = BUTTONS.filter(function (n) { return out.indexOf(n) === -1; });
      if (!add.length) return out;
      var at = -1;
      for (var i = 0; i < TOOLBAR_AFTER.length && at === -1; i++) at = out.indexOf(TOOLBAR_AFTER[i]);
      if (at === -1) return out.concat(add);
      Array.prototype.splice.apply(out, [at + 1, 0].concat(add));
      return out;
    }

    /** 순수 함수: 색 표 → CKEditor 색 설정(고정 목록, 한 줄에 columns 칸, 직접 입력기·문서 색 칸 없음). label(key, ko) 로 이름을 받는다. */
    function colorOptions(table, columns, label) {
      return {
        colors: table.map(function (c) { return { color: c[0], label: label ? label(c[1], c[2]) : c[2] }; }),
        columns: columns,
        documentColors: 0,
        colorPicker: false
      };
    }

    /** 본문 에디터(사용자 글쓰기 화면)면 두 플러그인·버튼·색 목록을 더한 config 복사본을, 아니면 cfg 를 돌려준다. */
    function fontColorConfig(el, cfg) {
      if (!readSettings().fontColor) return cfg;
      if (!isPostEditorEl(el) || routeKind() !== 'write') return cfg;
      var CK = window.CKEDITOR;
      if (!CK || !CK.FontColor || !CK.FontBackgroundColor) { warn('FontColor/FontBackgroundColor not found in the CKEditor build'); return cfg; }
      if (!cfg || !cfg.toolbar || !Array.isArray(cfg.toolbar.items)) { warn('unexpected editor config'); return cfg; }

      var plugins = Array.isArray(cfg.plugins) ? cfg.plugins : [];
      var extra = Array.isArray(cfg.extraPlugins) ? cfg.extraPlugins : [];
      var has = function (p) { return plugins.indexOf(p) !== -1 || extra.indexOf(p) !== -1; };
      // sirsoft `full` 처럼 이미 두 플러그인을 싣는 설정은 그 설정이 정한 대로 둔다(버튼·색 목록 포함).
      if (has(CK.FontColor) && has(CK.FontBackgroundColor)) return cfg;

      var add = [];
      if (!has(CK.FontColor)) add.push(CK.FontColor);
      if (!has(CK.FontBackgroundColor)) add.push(CK.FontBackgroundColor);
      var label = function (key, ko) { return t('editor.color.' + key, ko); };
      var next = Object.assign({}, cfg, {
        extraPlugins: extra.concat(add),
        toolbar: Object.assign({}, cfg.toolbar, { items: insertColorButtons(cfg.toolbar.items) })
      });
      if (!cfg.fontColor) next.fontColor = colorOptions(FONT_COLORS, 5, label);
      if (!cfg.fontBackgroundColor) next.fontBackgroundColor = colorOptions(BG_COLORS, 6, label);
      return next;
    }

    /** 다크 모드 보정 스타일(설정 무관, 1회): 배경색이 칠해진 글자를 어둡게. 표시 정책이 style 을 미룬 경우(data-g7-style)도 함께. */
    function injectColorStyle() {
      if (document.getElementById(COLOR_STYLE_ID)) return;
      var el = document.createElement('style');
      el.id = COLOR_STYLE_ID;
      el.textContent = ''
        + 'html.dark .ck-content span[style*="background-color"],'
        + 'html.dark .ck-content span[data-g7-style*="background-color"]'
        + '{color:' + COLOR_DARK_TEXT + ';}';
      (document.head || document.documentElement).appendChild(el);
    }

    var ns = core.ns('font-color');
    ns.insertColorButtons = insertColorButtons;
    ns.colorOptions = colorOptions;
    ns.tables = { font: FONT_COLORS, background: BG_COLORS };

    core.section({
      name: 'font-color',
      scope: 'editor',
      load: 'eager',
      styles: [COLOR_STYLE_ID],
      install: function () {
        // 생성 설정 보강 — 코드 서식(첫 항목)이 인라인 코드 버튼을 넣은 뒤에 불린다.
        core.editorConfig(function (el, cfg) {
          try { return fontColorConfig(el, cfg); } catch (e) { warn(e); return cfg; }
        });
        try { injectColorStyle(); } catch (e) { warn(e); }
      }
    });
  })(core);

  // 코어 ActionDispatcher 가 있으면 수동 트리거용 핸들러도 등록 (레이아웃 onMount 등에서 호출 가능)
  function registerHandlers(retry) {
    var dispatcher = window.G7Core && window.G7Core.getActionDispatcher && window.G7Core.getActionDispatcher();
    if (dispatcher) {
      dispatcher.registerHandler(IDENTIFIER + '.render', function () { scan(document); }, { category: 'plugin', source: IDENTIFIER });
      return;
    }
    if (!retry) return;
    var tries = 0;
    var timer = window.setInterval(function () {
      var d = window.G7Core && window.G7Core.getActionDispatcher && window.G7Core.getActionDispatcher();
      if (d) {
        d.registerHandler(IDENTIFIER + '.render', function () { scan(document); }, { category: 'plugin', source: IDENTIFIER });
        window.clearInterval(timer);
      } else if (++tries >= 50) {
        window.clearInterval(timer);
      }
    }, 100);
  }

  function init() {
    registerHandlers(true);
    run();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }

  window.__G7Ckeditor5Superpack = {
    rescan: function () { scan(document); },
    // 지연 로드 묶음 파일(dist/js/<이름>.js)이 부른다 — 07-chunks.js
    chunk: function (name, factory) { acceptChunk(name, factory); }
  };
})();
