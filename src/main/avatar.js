/**
 * 🧑 트레이너 아바타 — 부품 번호만 다룬다. 그림은 src/renderer/avatar.js, 부품 목록은 avatar.json(서버도 같은 파일).
 *
 * save.avatar = { on, tag, s, h, hc, t, tc, b, bc, hat, ac, sh, acc, e, m, z }
 *   on: 방에 둘지 · tag: 이름표를 늘 보일지(내 화면에서만 — 남에게 보내지 않는다) · 나머지는 부품 · 색 · 키(z) 번호.
 * 보상 부품(커플티 · 챔피언 망토 · 금빛 망토 · 배지 모자 · 졸업 모자 · 왕관 · 레이드 모자 · 메가 팔찌 · 반짝 안경)은
 * 가졌는지를 그때그때 조건으로 본다 — 세이브에 "얻음"을 적지 않는다. 그래서 커플이 풀리면 커플티는 고른 채로 남아도
 * 보이는 모습은 기본 옷으로 돌아간다(shown). "title:X" 는 칭호 X 를 얻었는지(save.titles — 한 번 얻으면 남는다).
 */
const CAT = require("./avatar.json");

const SLOTS = ["h", "t", "b", "hat", "acc", "e", "m"]; // 고르는 부품
const NUMS = { ...CAT.colors, ...CAT.sizes }; // 색 · 키 — 칸 수만 있다
const KEYS = [...SLOTS, ...Object.keys(NUMS)];
const DEFAULT = { on: true, tag: false, ...CAT.default };

const size = (k) => (NUMS[k] != null ? NUMS[k] : CAT[k].length);
const okNum = (k, v) => Number.isInteger(v) && v >= 0 && v < size(k);

/** 세이브를 고친다 — 모르는 번호는 기본으로 */
function normalize(save) {
  const a = save.avatar && typeof save.avatar === "object" ? save.avatar : {};
  const out = { on: a.on == null ? DEFAULT.on : Boolean(a.on), tag: Boolean(a.tag) };
  for (const k of KEYS) out[k] = okNum(k, a[k]) ? a[k] : DEFAULT[k];
  save.avatar = out;
  return out;
}

/** 보상 부품을 가졌나 — ctx: { couple(커플티 받음), champ, badges, grad, titles(save.titles) } */
function unlocked(part, ctx) {
  if (!part || !part.unlock) return true;
  const u = part.unlock;
  if (u === "couple") return Boolean(ctx.couple);
  if (u === "champ") return (ctx.champ || 0) > 0;
  if (u === "badge8") return (ctx.badges || 0) >= 8;
  if (u === "grad10") return (ctx.grad || 0) >= 10;
  if (u.startsWith("title:")) return Boolean((ctx.titles || {})[u.slice(6)]);
  return false;
}

/** 남에게 보이는 모습 — 못 가진 보상 부품은 기본으로(꺼 두었으면 null). on · tag 는 빼고 번호만 */
function shown(av, ctx) {
  if (!av || !av.on) return null;
  const o = {};
  for (const k of KEYS) o[k] = av[k];
  for (const k of SLOTS) if (!unlocked(CAT[k][o[k]], ctx)) o[k] = DEFAULT[k];
  return o;
}

/** 고르는 화면용 목록 */
function parts(ctx) {
  const o = {};
  for (const k of SLOTS) o[k] = CAT[k].map((p, i) => ({ i, id: p.id, name: p.name, locked: !unlocked(p, ctx), how: p.how || "" }));
  return { ...o, colors: CAT.colors, sizes: CAT.sizes, sizeNames: CAT.sizeNames };
}

/** 바꾸기 — patch: { k: 번호 … } · { on } · { tag }. 무작위처럼 여러 칸을 한 번에 바꿀 수 있다(하나라도 틀리면 아무것도 안 바꾼다) */
function set(save, patch, ctx) {
  const a = normalize(save);
  if (!patch || typeof patch !== "object") return { ok: false, reason: "바꿀 것이 없습니다" };
  const next = {};
  for (const k of KEYS) {
    if (!(k in patch)) continue;
    const v = patch[k];
    if (!okNum(k, v)) return { ok: false, reason: "없는 부품입니다" };
    if (SLOTS.includes(k) && !unlocked(CAT[k][v], ctx)) return { ok: false, reason: `아직 없습니다 — ${CAT[k][v].how}` };
    next[k] = v;
  }
  Object.assign(a, next);
  if ("on" in patch) a.on = Boolean(patch.on);
  if ("tag" in patch) a.tag = Boolean(patch.tag);
  return { ok: true };
}

/** 서버 · 남의 앱이 보낸 번호 검사 — 없는 칸은 기본(옛 앱), 틀린 번호가 하나라도 있으면 null(서버 guild.js 와 같은 규칙) */
function clean(v) {
  if (!v || typeof v !== "object") return null;
  const o = {};
  for (const k of KEYS) {
    if (v[k] == null) { o[k] = CAT.default[k]; continue; }
    const n = Number(v[k]);
    if (!okNum(k, n)) return null;
    o[k] = n;
  }
  return o;
}

module.exports = { CAT, SLOTS, KEYS, DEFAULT, normalize, unlocked, shown, parts, set, clean };
