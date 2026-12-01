/**
 * 글자색·배경색(1.8.0): 생성 설정 보강이 본문 에디터(사용자 글쓰기 화면)에만, 기본 서식 묶음 뒤에,
 * 중복 없이 두 플러그인·버튼을 더하는지. sirsoft `full` 처럼 이미 싣는 설정은 건드리지 않는지.
 * 전역 번들을 가짜 문서에서 돌리고, 가짜 ClassicEditor 를 window.CKEDITOR 에 넣어 create 감싸기를 통과시킨다.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadGlobal } from './harness.mjs';

/** closest(sel) 가 matches 의 선택자 중 하나가 sel 목록에 있으면 요소를 돌려주는 가짜 요소 */
const fakeEl = (matches) => ({ closest: (sel) => (matches.some((m) => sel.split(',').map((s) => s.trim()).includes(m)) ? {} : null) });
const POST = fakeEl(['div[id^="ckeditor5-"]']);

// sirsoft-ckeditor5 1.2.0 standard 툴바(이미지 업로드 켬)
const STANDARD = ['heading', '|', 'bold', 'italic', 'underline', 'strikethrough', '|', 'alignment', '|', 'link', 'blockQuote', '|',
  'bulletedList', 'numberedList', 'indent', 'outdent', '|', 'insertTable', 'uploadImage', '|', 'undo', 'redo'];

function boot({ path = '/board/free/write', settings = { fontcolor_enabled: true } } = {}) {
  const { core, win } = loadGlobal({ path, settings });
  const CK = {
    Code: { name: 'Code' }, CodeBlock: { name: 'CodeBlock' },
    FontColor: { name: 'FontColor' }, FontBackgroundColor: { name: 'FontBackgroundColor' },
  };
  win.CKEDITOR = CK; // 대입 접근자가 감싸기를 건다
  win.CKEDITOR.ClassicEditor = { create(el, cfg) { return cfg; } };
  return { core, win, CK };
}

const cfgOf = (items = STANDARD, plugins = []) => ({ plugins: plugins.slice(), toolbar: { items: items.slice() } });
const count = (arr, x) => arr.filter((v) => v === x).length;

test('기본(설정 없음)은 꺼짐: 플러그인·버튼을 더하지 않는다', () => {
  const { win, CK } = boot({ settings: {} });
  const out = win.CKEDITOR.ClassicEditor.create(POST, cfgOf());
  assert.equal((out.extraPlugins || []).includes(CK.FontColor), false);
  assert.equal(out.toolbar.items.includes('fontColor'), false);
  assert.equal(out.fontColor, undefined);
});

test('켜짐: 사용자 글쓰기 화면 본문 에디터에 두 플러그인과 버튼(인라인 코드 뒤)', () => {
  const { win, CK } = boot();
  const out = win.CKEDITOR.ClassicEditor.create(POST, cfgOf());
  assert.ok(out.extraPlugins.includes(CK.FontColor));
  assert.ok(out.extraPlugins.includes(CK.FontBackgroundColor));
  assert.ok(out.extraPlugins.includes(CK.Code)); // 코드 서식은 그대로
  assert.deepEqual(out.toolbar.items.slice(0, 9),
    ['heading', '|', 'bold', 'italic', 'underline', 'strikethrough', 'code', 'fontColor', 'fontBackgroundColor']);
  assert.equal(out.toolbar.items[9], '|');
  assert.ok(out.toolbar.items.includes('codeBlock'));
});

test('수정 화면(/edit)도 같다', () => {
  const { win, CK } = boot({ path: '/board/free/12/edit' });
  const out = win.CKEDITOR.ClassicEditor.create(POST, cfgOf());
  assert.ok(out.extraPlugins.includes(CK.FontColor));
});

test('코드 서식을 끄면 취소선 뒤에 넣는다', () => {
  const { win } = boot({ settings: { fontcolor_enabled: true, codeformat_enabled: false } });
  const out = win.CKEDITOR.ClassicEditor.create(POST, cfgOf());
  assert.deepEqual(out.toolbar.items.slice(2, 8), ['bold', 'italic', 'underline', 'strikethrough', 'fontColor', 'fontBackgroundColor']);
  assert.equal(out.toolbar.items.includes('code'), false);
});

test('sirsoft full 처럼 이미 두 플러그인을 싣는 설정은 그대로 둔다(중복 로드·버튼·색 목록 없음)', () => {
  const { win, CK } = boot({ settings: { fontcolor_enabled: true, codeformat_enabled: false } });
  const FULL = ['heading', '|', 'fontSize', 'fontColor', 'fontBackgroundColor', '|', 'bold', 'italic', 'underline', 'strikethrough', '|', 'undo'];
  const c = cfgOf(FULL, [CK.FontColor, CK.FontBackgroundColor]);
  const out = win.CKEDITOR.ClassicEditor.create(POST, c);
  assert.equal(out, c); // 코드 서식까지 끄면 같은 객체가 그대로 나온다
  assert.equal(count(out.toolbar.items, 'fontColor'), 1);
  assert.equal(count(out.toolbar.items, 'fontBackgroundColor'), 1);
  assert.equal(out.fontColor, undefined);
});

test('full + 코드 서식 켬: 코드 버튼만 더해지고 글자색은 한 번씩', () => {
  const { win, CK } = boot();
  const FULL = ['heading', '|', 'fontSize', 'fontColor', 'fontBackgroundColor', '|', 'bold', 'italic', 'underline', 'strikethrough', '|', 'blockQuote', 'undo'];
  const out = win.CKEDITOR.ClassicEditor.create(POST, cfgOf(FULL, [CK.FontColor, CK.FontBackgroundColor]));
  assert.equal(count(out.toolbar.items, 'fontColor'), 1);
  assert.equal(count(out.toolbar.items, 'fontBackgroundColor'), 1);
  assert.equal((out.extraPlugins || []).includes(CK.FontColor), false);
  assert.equal(out.fontColor, undefined);
});

test('한쪽만 실린 설정이면 빠진 플러그인만 더하고 버튼은 한 번씩', () => {
  const { win, CK } = boot();
  const out = win.CKEDITOR.ClassicEditor.create(POST, cfgOf(['bold', 'fontColor', 'italic'], [CK.FontColor]));
  const added = out.extraPlugins.filter((p) => p === CK.FontColor || p === CK.FontBackgroundColor); // vm 안 배열이라 길이·원소로 비교
  assert.equal(added.length, 1);
  assert.equal(added[0], CK.FontBackgroundColor);
  assert.equal(count(out.toolbar.items, 'fontColor'), 1);
  assert.equal(count(out.toolbar.items, 'fontBackgroundColor'), 1);
});

test('extraPlugins 로 이미 들어온 경우도 중복으로 넣지 않는다', () => {
  const { win, CK } = boot();
  const c = cfgOf();
  c.extraPlugins = [CK.FontColor, CK.FontBackgroundColor];
  const out = win.CKEDITOR.ClassicEditor.create(POST, c);
  assert.equal(count(out.extraPlugins, CK.FontColor), 1);
  assert.equal(count(out.extraPlugins, CK.FontBackgroundColor), 1);
});

test('댓글 에디터·바깥 요소·관리자 화면·글 보기 화면은 건드리지 않는다', () => {
  let { win, CK } = boot();
  for (const el of [fakeEl(['.g7ce-wrapper']), fakeEl(['div[id^="ckeditor5-"]', '.g7ce-wrapper']), fakeEl([])]) {
    const out = win.CKEDITOR.ClassicEditor.create(el, cfgOf());
    assert.equal((out.extraPlugins || []).includes(CK.FontColor), false);
  }
  for (const path of ['/admin/board/free/write', '/board/free/12', '/page/about']) {
    ({ win, CK } = boot({ path }));
    const out = win.CKEDITOR.ClassicEditor.create(POST, cfgOf());
    assert.equal((out.extraPlugins || []).includes(CK.FontColor), false, path);
    assert.equal(out.toolbar.items.includes('fontColor'), false, path);
  }
});

test('빌드에 플러그인이 없으면 설정을 그대로 넘긴다', () => {
  const { win } = loadGlobal({ path: '/board/free/write', settings: { fontcolor_enabled: true, codeformat_enabled: false } });
  win.CKEDITOR = {};
  win.CKEDITOR.ClassicEditor = { create(el, cfg) { return cfg; } };
  const c = cfgOf();
  assert.equal(win.CKEDITOR.ClassicEditor.create(POST, c), c);
});

test('색 설정: 고정 목록(글자 10 = 5칸 2줄·배경 6 = 한 줄), 직접 입력기·문서 색 칸 없음, 설정에 이미 있으면 그대로', () => {
  const { win } = boot();
  const out = win.CKEDITOR.ClassicEditor.create(POST, cfgOf());
  for (const [key, n, cols] of [['fontColor', 10, 5], ['fontBackgroundColor', 6, 6]]) {
    assert.equal(out[key].colors.length, n);
    assert.equal(out[key].colorPicker, false);
    assert.equal(out[key].documentColors, 0);
    assert.equal(out[key].columns, cols);
    for (const c of out[key].colors) assert.match(c.color, /^#[0-9a-f]{6}$/);
  }
  // 번역이 없으면 한국어 이름(G7Core.t 없음)
  assert.equal(out.fontColor.colors[0].label, '빨강');
  assert.ok(out.fontColor.colors.some((c) => c.color === '#d97757')); // 사이트 주황
  assert.ok(out.fontColor.colors.some((c) => c.color === '#cf5730'));

  const keep = cfgOf();
  keep.fontColor = { colors: ['red'] };
  const out2 = win.CKEDITOR.ClassicEditor.create(POST, keep);
  assert.deepEqual(out2.fontColor, { colors: ['red'] });
  assert.equal(out2.fontBackgroundColor.colors.length, 6);
});

test('insertColorButtons: 기준 버튼이 없으면 끝에, 이미 있는 이름은 건너뛴다(입력은 바꾸지 않음)', () => {
  const { core } = boot();
  const { insertColorButtons } = core.ns('font-color');
  const src = ['heading', 'link'];
  // vm 안에서 만든 배열이라 펼쳐서 비교한다
  assert.deepEqual([...insertColorButtons(src)], ['heading', 'link', 'fontColor', 'fontBackgroundColor']);
  assert.deepEqual(src, ['heading', 'link']);
  assert.deepEqual([...insertColorButtons(['bold', 'fontBackgroundColor', 'italic'])], ['bold', 'fontBackgroundColor', 'italic', 'fontColor']);
  assert.deepEqual([...insertColorButtons(['bold', 'italic', 'x'])], ['bold', 'italic', 'fontColor', 'fontBackgroundColor', 'x']);
});

test('섹션 구조(1.6.0): 감싼 함수 안에만 이름을 둔다 — 전역 core 에 새 이름 없음, ns 로만', () => {
  const { core } = boot();
  assert.equal(core.insertColorButtons, undefined);
  assert.equal(typeof core.ns('font-color').colorOptions, 'function');
  assert.equal(core.ns('font-color').tables.font.length, 10);
});

/* ---- 대비(WCAG 상대 휘도) — 색 목록이 두 모드에서 읽히는지 ---- */
const lum = (hex) => {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
const ratio = (a, b) => { const x = lum(a); const y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };

test('글자색 목록: 흰 배경·다크 배경(gray-800·900) 모두 대비 3:1 이상', () => {
  const { core } = boot();
  // 다크 배경: 스테이징 실측 oklch(0.278 0.033 256.848) ≈ #1e2939(gray-800), 페이지 바탕 gray-900
  for (const [hex] of core.ns('font-color').tables.font) {
    for (const bg of ['#ffffff', '#1e2939', '#1f2937', '#111827'])assert.ok(ratio(hex, bg) >= 3, `${hex} on ${bg} = ${ratio(hex, bg).toFixed(2)}`);
  }
});

test('배경색 목록: 어두운 글자(라이트 본문·다크 보정 #1e293b)와 대비 7:1 이상', () => {
  const { core } = boot();
  // 라이트 본문 글자: 스테이징 실측 oklch(0.21 0.034 264.665) ≈ #101828(gray-900)
  for (const [hex] of core.ns('font-color').tables.background) {
    for (const fg of ['#1e293b', '#1f2937', '#101828'])assert.ok(ratio(hex, fg) >= 7, `${fg} on ${hex} = ${ratio(hex, fg).toFixed(2)}`);
  }
});

test('다크 보정 스타일은 설정과 무관하게 한 번 들어간다(배경색 칠한 글자만)', () => {
  const { win } = loadGlobal({ path: '/board/free/12', settings: {} });
  const st = win.document.head.children.find((c) => c.id === 'ck5sp-color-style');
  assert.ok(st, 'style element');
  assert.match(st.textContent, /html\.dark \.ck-content span\[style\*="background-color"\]/);
  assert.match(st.textContent, /data-g7-style\*="background-color"/);
  assert.match(st.textContent, /color:#1e293b/);
});
