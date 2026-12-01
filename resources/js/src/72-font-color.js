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
   */

  var COLOR_STYLE_ID = 'ck5sp-color-style';
  var COLOR_DARK_TEXT = '#1e293b';
  var colorWarned = false;

  // 글자색: 흰 배경과 다크 배경(gray-800·900) 모두에서 대비 3:1 이상(1.8.0 측정, DECISIONS)
  var FONT_COLORS = [
    ['#dc2626', 'red', '빨강', 'Red'],
    ['#cf5730', 'orange_dark', '진한 주황', 'Dark orange'],
    ['#d97757', 'orange', '주황', 'Orange'],
    ['#d97706', 'amber', '호박색', 'Amber'],
    ['#16a34a', 'green', '초록', 'Green'],
    ['#0d9488', 'teal', '청록', 'Teal'],
    ['#0284c7', 'sky', '파랑', 'Blue'],
    ['#8b5cf6', 'purple', '보라', 'Purple'],
    ['#db2777', 'pink', '분홍', 'Pink'],
    ['#6b7280', 'gray', '회색', 'Gray']
  ];
  // 배경색: 밝은 파스텔(어두운 글자와 대비 10:1 이상). 다크 모드에서는 위 보정으로 글자를 어둡게 한다.
  var BG_COLORS = [
    ['#fef08a', 'bg_yellow', '노랑', 'Yellow'],
    ['#fed7aa', 'bg_orange', '주황', 'Orange'],
    ['#fbcfe8', 'bg_pink', '분홍', 'Pink'],
    ['#bbf7d0', 'bg_green', '초록', 'Green'],
    ['#bfdbfe', 'bg_blue', '파랑', 'Blue'],
    ['#e5e7eb', 'bg_gray', '회색', 'Gray']
  ];
  // 두 버튼을 넣을 자리: 기본 서식 묶음의 끝(코드 서식이 켜져 있으면 인라인 코드 뒤)
  var COLOR_TOOLBAR_AFTER = ['code', 'strikethrough', 'underline', 'italic', 'bold'];
  var COLOR_BUTTONS = ['fontColor', 'fontBackgroundColor'];

  function colorWarn(reason) {
    if (colorWarned) return;
    colorWarned = true;
    try { console.warn('[' + IDENTIFIER + '] font colors disabled: ' + (reason && reason.message ? reason.message : reason)); } catch (e) {}
  }

  /** 설정 `fontcolor_enabled`(기본 꺼짐)를 에디터 생성 시점에 읽는다. */
  function fontColorEnabled() {
    var s = (window.G7Config && window.G7Config.plugins && window.G7Config.plugins[IDENTIFIER]) || {};
    return asBool(s.fontcolor_enabled, false);
  }

  /** 순수 함수: 툴바 항목 복사본에 두 버튼을 기본 서식 묶음 뒤에 넣는다. 이미 있는 이름은 넣지 않는다. */
  function insertColorButtons(items) {
    var out = (items || []).slice();
    var add = COLOR_BUTTONS.filter(function (n) { return out.indexOf(n) === -1; });
    if (!add.length) return out;
    var at = -1;
    for (var i = 0; i < COLOR_TOOLBAR_AFTER.length && at === -1; i++) at = out.indexOf(COLOR_TOOLBAR_AFTER[i]);
    if (at === -1) return out.concat(add);
    Array.prototype.splice.apply(out, [at + 1, 0].concat(add));
    return out;
  }

  /** 순수 함수: 색 표 → CKEditor 색 설정(고정 목록, 직접 입력기·문서 색 칸 없음). label(key, ko) 로 이름을 받는다. */
  function colorOptions(table, label) {
    return {
      colors: table.map(function (c) { return { color: c[0], label: label ? label(c[1], c[2]) : c[2] }; }),
      columns: 5,
      documentColors: 0,
      colorPicker: false
    };
  }

  /** 본문 에디터(사용자 글쓰기 화면)면 두 플러그인·버튼·색 목록을 더한 config 복사본을, 아니면 cfg 를 돌려준다. */
  function fontColorConfig(el, cfg) {
    if (!fontColorEnabled()) return cfg;
    if (!isPostEditorEl(el) || routeKind() !== 'write') return cfg;
    var CK = window.CKEDITOR;
    if (!CK || !CK.FontColor || !CK.FontBackgroundColor) { colorWarn('FontColor/FontBackgroundColor not found in the CKEditor build'); return cfg; }
    if (!cfg || !cfg.toolbar || !Array.isArray(cfg.toolbar.items)) { colorWarn('unexpected editor config'); return cfg; }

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
    if (!cfg.fontColor) next.fontColor = colorOptions(FONT_COLORS, label);
    if (!cfg.fontBackgroundColor) next.fontBackgroundColor = colorOptions(BG_COLORS, label);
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

  core.section({
    name: 'font-color',
    scope: 'editor',
    load: 'eager',
    styles: [COLOR_STYLE_ID],
    install: function () {
      // 생성 설정 보강 — 코드 서식(첫 항목)이 인라인 코드 버튼을 넣은 뒤에 불린다.
      core.editorConfig(function (el, cfg) {
        try { return fontColorConfig(el, cfg); } catch (e) { colorWarn(e); return cfg; }
      });
      try { injectColorStyle(); } catch (e) { colorWarn(e); }
    }
  });

  // 단위 시험용(순수 함수)
  core.insertColorButtons = insertColorButtons;
  core.colorOptions = colorOptions;
  core.fontColorTables = { font: FONT_COLORS, background: BG_COLORS };

