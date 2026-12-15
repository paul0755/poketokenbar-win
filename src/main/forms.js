"use strict";
/**
 * 🔄 폼 체인지 — 모습이 여럿인 포켓몬(5세대까지). 메가진화처럼 결투 중에만 바뀌는 게 아니라,
 * 원작처럼 도구로 바꾸면 그 모습으로 계속 지낸다(박스 · 펫 · 결투 · 길드 모두).
 *
 *   📖 로토무 카탈로그 — 로토무 ↔ 히트 · 워시 · 프로스트 · 스핀 · 커트 로토무. 폼마다 전용 기술 하나를 늘 쓴다
 *      (오버히트 · 하이드로펌프 · 눈보라 · 에어슬래시 · 리프스톰 — 원작도 폼을 바꾸면 그 기술을 배운다)
 *   🪞 비추는거울     — 토네로스 · 볼트로스 · 랜드로스 화신폼 ↔ 영물폼
 *   🧬 유전자쐐기     — 큐레무 + 제크로무 → 블랙큐레무, 큐레무 + 레시라무 → 화이트큐레무.
 *      합체한 짝은 박스에서 빠져 큐레무 안에 들어간다(mon.fused). 분리하면 그대로 돌아온다
 *   🌸 그라시데아꽃   — 쉐이미 랜드폼 ↔ 스카이폼(원작의 밤 · 얼음 상태에서 돌아오는 규칙은 없다 — 바꾼 대로 지낸다)
 *   💠 백금옥         — 기라티나 어나더폼 ↔ 오리진폼(원작은 지니면 바뀐다 — 여기선 지닌 물건 칸을 쓰지 않는다)
 *   💎 큰금강옥 · ⚪ 큰백옥 — 디아루가 · 펄기아 ↔ 오리진폼(레전드 아르세우스)
 *
 * 🌅 각성의돌 — 성별로 갈리는 진화(evo). 원작처럼 수컷 킬리아 → 엘레이드, 암컷 눈꼬마 → 눈여아.
 *   이 앱의 라인은 한 줄이라(랄토스 → 킬리아 → 가디안) 갈래를 폼처럼 mon.form 으로 둔다 — 가디안 · 얼음귀신 자리(dex)가
 *   엘레이드 · 눈여아(id, 제 도감 번호)로 바뀐다. 토큰으로 자라니 돌은 진화 전 모습(from)에 쓰고, 그 자리에 닿을 때 갈린다.
 *   맞는 성별에만 쓸 수 있고 되돌릴 수 없다. 🔄 폼 칸 · 폼 고르기(byDex · hasForms)에는 나오지 않는다
 *
 * ── 데이터 ──
 * 폼은 species.json 에 폼 번호(PokéAPI 의 10008 …)로 들어 있다(scripts/build-forms.mjs) — 타입 · 종족값 · 특성 · 레벨업 기술.
 * 기술머신 · 알기술은 원래 종 것 그대로다. 그림도 폼 번호로 받는다.
 * 그래서 "지금 모습의 번호"만 폼 번호로 바꾸면(dexFor) 이름 · 그림 · 능력치 · 특성 · 기술이 다 따라온다.
 *
 * mon.form 은 폼 열쇠(heat · therian · black …). 원래 모습이면 없다. 알일 때는 원래 모습으로 그린다.
 * 디지털 월드에는 없다.
 */

const FORMS = [
  { dex: 479, key: "heat", id: 10008, name: "히트로토무", short: "히트", tool: "rotom-catalog", move: 315 },
  { dex: 479, key: "wash", id: 10009, name: "워시로토무", short: "워시", tool: "rotom-catalog", move: 56 },
  { dex: 479, key: "frost", id: 10010, name: "프로스트로토무", short: "프로스트", tool: "rotom-catalog", move: 59 },
  { dex: 479, key: "fan", id: 10011, name: "스핀로토무", short: "스핀", tool: "rotom-catalog", move: 403 },
  { dex: 479, key: "mow", id: 10012, name: "커트로토무", short: "커트", tool: "rotom-catalog", move: 437 },
  { dex: 641, key: "therian", id: 10019, name: "토네로스(영물폼)", short: "영물폼", tool: "reveal-glass" },
  { dex: 642, key: "therian", id: 10020, name: "볼트로스(영물폼)", short: "영물폼", tool: "reveal-glass" },
  { dex: 645, key: "therian", id: 10021, name: "랜드로스(영물폼)", short: "영물폼", tool: "reveal-glass" },
  { dex: 492, key: "sky", id: 10006, name: "쉐이미(스카이폼)", short: "스카이폼", tool: "gracidea" },
  { dex: 487, key: "origin", id: 10007, name: "기라티나(오리진폼)", short: "오리진폼", tool: "griseous-orb" },
  { dex: 483, key: "origin", id: 10245, name: "디아루가(오리진폼)", short: "오리진폼", tool: "adamant-crystal" },
  { dex: 484, key: "origin", id: 10246, name: "펄기아(오리진폼)", short: "오리진폼", tool: "lustrous-globe" },
  { dex: 646, key: "black", id: 10022, name: "블랙큐레무", short: "블랙", tool: "dna-splicers", partner: 644 },
  { dex: 646, key: "white", id: 10023, name: "화이트큐레무", short: "화이트", tool: "dna-splicers", partner: 643 },
  // 🌅 진화 갈래 — 폼 번호가 아니라 제 도감 번호
  { dex: 282, key: "gallade", id: 475, name: "엘레이드", short: "엘레이드", tool: "dawn-stone", evo: true, from: [280, 281], gender: "수컷" },
  { dex: 362, key: "froslass", id: 478, name: "눈여아", short: "눈여아", tool: "dawn-stone", evo: true, from: [361], gender: "암컷" },
];

/** 원래 모습의 이름(폼 고르기 단추) — 원작 표기 */
const BASE_NAME = { 492: "랜드폼", 487: "어나더폼", 483: "디아루가", 484: "펄기아", 479: "로토무", 641: "화신폼", 642: "화신폼", 645: "화신폼", 646: "큐레무" };

/** 도구 — 한 번 사면 계속 쓴다(save.items[id] = 1). 상점에는 그 도구를 쓸 아이가 박스에 있을 때만 나온다 */
const TOOLS = {
  "rotom-catalog": { id: "rotom-catalog", name: "로토무 카탈로그", icon: "📖", dex: [479], desc: "로토무를 히트 · 워시 · 프로스트 · 스핀 · 커트 로토무로" },
  "reveal-glass": { id: "reveal-glass", name: "비추는거울", icon: "🪞", dex: [641, 642, 645], desc: "토네로스 · 볼트로스 · 랜드로스를 화신폼 ↔ 영물폼으로" },
  gracidea: { id: "gracidea", name: "그라시데아꽃", icon: "🌸", dex: [492], desc: "쉐이미를 랜드폼 ↔ 스카이폼으로" },
  "griseous-orb": { id: "griseous-orb", name: "백금옥", icon: "💠", dex: [487], desc: "기라티나를 어나더폼 ↔ 오리진폼으로" },
  "adamant-crystal": { id: "adamant-crystal", name: "큰금강옥", icon: "💎", dex: [483], desc: "디아루가를 원래 모습 ↔ 오리진폼으로" },
  "lustrous-globe": { id: "lustrous-globe", name: "큰백옥", icon: "⚪", dex: [484], desc: "펄기아를 원래 모습 ↔ 오리진폼으로" },
  "dna-splicers": { id: "dna-splicers", name: "유전자쐐기", icon: "🧬", dex: [646], desc: "큐레무를 제크로무와 합체해 블랙큐레무, 레시라무와 합체해 화이트큐레무로" },
  "dawn-stone": { id: "dawn-stone", name: "각성의돌", icon: "🌅", dex: [280, 281, 361], evo: true, desc: "수컷 랄토스 · 킬리아는 엘레이드로, 암컷 눈꼬마는 눈여아로 진화하게" },
};
const TOOL_PRICE = 10; // 🍬 — 메가스톤과 같다. 한 번만 산다

const BY_ID = new Map(FORMS.map((f) => [f.id, f]));
const byDex = (dex) => FORMS.filter((f) => f.dex === Number(dex) && !f.evo);
/** 이 모습(dexId)의 이 폼 — 없으면 null */
const find = (dex, key) => FORMS.find((f) => f.dex === Number(dex) && f.key === key) || null;
/** 폼 번호 → 폼(그림 · 결투에서 원래 도감 번호가 필요할 때) */
const byId = (id) => BY_ID.get(Number(id)) || null;
/** 폼이 있는 종인가 */
const hasForms = (dex) => FORMS.some((f) => f.dex === Number(dex) && !f.evo);
/** 그 종을 바꾸는 도구 */
const toolFor = (dex) => Object.values(TOOLS).find((t) => t.dex.includes(Number(dex))) || null;

/** 지금 모습(원래 도감 번호 dex)에서 mon.form 이 뜻하는 폼 — 맞지 않으면(진화 전 · 다른 종) null */
const formOf = (mon, dex) => (mon && mon.form ? find(dex, mon.form) : null);
/** 지금 모습의 번호 — 폼이면 폼 번호, 아니면 그대로. 이름 · 그림 · 능력치 · 특성 · 기술이 다 이 번호를 본다 */
const dexFor = (mon, dex) => {
  const f = formOf(mon, dex);
  return f ? f.id : dex;
};
/** 폼 열쇠가 그 라인(ids)에 맞나 — 친선 · 교환 코드를 받을 때 */
const lineFits = (ids, key) => (ids || []).some((d) => d && find(d, key));
/** 🌅 이 모습(진화 전 dex)에서 각성의돌로 고를 수 있는 진화 갈래 */
const evoFrom = (dex) => FORMS.filter((f) => f.evo && f.from.includes(Number(dex)));
/** 🌅 라인의 이 자리(dex)가 이 아이에겐 어떤 종인가 — 진화 갈래면 그 종(엘레이드 …), 아니면 그대로. 폼 체인지는 보지 않는다 */
const evoDex = (mon, dex) => {
  const f = formOf(mon, dex);
  return f && f.evo ? f.id : dex;
};
/** 🌅 진화 갈래가 성별에 맞나 — 아니면(친선 코드를 고쳐 쓴 것) false */
const evoFits = (mon) => !FORMS.some((f) => f.evo && f.key === (mon && mon.form) && f.gender !== mon.gender);
/** 로토무 폼의 전용 기술(늘 쓴다) — 없으면 null */
const moveOf = (mon, dex) => {
  const f = formOf(mon, dex);
  return f && f.move ? f.move : null;
};

module.exports = { FORMS, TOOLS, TOOL_PRICE, BASE_NAME, byDex, find, byId, hasForms, toolFor, formOf, dexFor, lineFits, moveOf, evoFrom, evoDex, evoFits };
