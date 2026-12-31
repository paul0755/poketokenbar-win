"use strict";
/**
 * 토큰 → 포켓몬 진화 단계.
 *
 * 임계값은 실제 사용량을 보고 정했다. 하루 5천만~1억 토큰을 쓰는 사람에게
 * "1억에 부화"는 너무 멀고, "100만에 최종진화"는 하루 만에 끝난다.
 * 첫날 부화하고, 한 주 열심히 쓰면 최종 진화하는 감각을 목표로 했다.
 */
const fs = require("node:fs");
const path = require("node:path");
const forms = require("./forms"); // 🔄 폼 체인지 — 로토무 · 영물폼 · 블랙/화이트 큐레무

const STAGES = [
  { key: "egg", at: 0, label: "알" },
  { key: "baby", at: 5_000_000, label: "1차 진화" },
  { key: "mid", at: 80_000_000, label: "2차 진화" },
  { key: "final", at: 400_000_000, label: "3차 진화" },
  { key: "master", at: 1_500_000_000, label: "마스터" },
];
// 이름은 알에서 깬 첫 모습부터 1차 · 2차 · 3차로 센다. 처음엔 부화 · 1차 진화 · 최종 진화였는데,
// "부화"는 야생에서 잡은 첫 모습에도 붙어 알이 깨기를 기다리는 아이처럼 보였고 칸 이름이 들쭉날쭉했다.
// 2단 라인은 2차에서 마지막 모습이 되고 3차 칸이 없다 — 2차 다음이 곧장 마스터(9억, 아래 stagesOf)

/**
 * 진화 라인. ids/names는 STAGES와 같은 길이로 맞춘다.
 * 마스터는 최종 진화와 같은 종이지만 이로치(shiny)로 보여준다 — 보상.
 *
 * 손으로 적지 않는다 — 도감 번호도 한국어 이름도 반드시 틀린다.
 * scripts/build-lines.mjs 가 PokéAPI에서 받아 생성한다:
 *
 *   node scripts/build-lines.mjs
 *
 * 생성물을 커밋해두므로 앱 실행 시에는 네트워크를 타지 않는다.
 */
const LINES = require("./lines.json");

/**
 * 2단 진화 라인(가디 → 윈디처럼 2차에서 마지막 모습이 되는 라인)은 3차 칸이 없다.
 * 3차 칸에도 2차와 같은 종이 들어 있어서, 4억에서 모습은 그대로인데 "3차 진화"라고 하고
 * 진화 알림까지 떴다. 이제 2차 다음이 곧장 마스터(졸업)이고, 마스터 문턱은 9억이다
 * (3단 라인은 15억 그대로 — 진화가 한 번 적은 만큼 덜 키워도 되게 한 절충).
 *
 * 그래서 이 라인의 문턱표는 3차(final)와 마스터를 둘 다 9억에 둔다. stageFor 는 넘은 칸 중
 * 마지막을 고르니 3차(3)로 머무는 일이 없다 — 2차(2)에서 바로 마스터(4)로 간다.
 * 서버(server/src/wallet.js shopPrice)도 같은 셈을 한다.
 */
const TWO_STAGE_MASTER = 900_000_000;
const STAGES_TWO = STAGES.map((s) => (s.key === "final" || s.key === "master" ? { ...s, at: TWO_STAGE_MASTER } : s));
const isTwoStage = (L) => Boolean(L && !L.single && L.ids[1] !== L.ids[2] && L.ids[2] === L.ids[3] && L.ids[3] === L.ids[4]);
const TWO = LINES.map(isTwoStage);
/** 이 라인의 단계 문턱표. 라인을 모르면(알 · 1차만 볼 때) 기본표 */
const stagesOf = (lineIndex) => (lineIndex != null && TWO[lineIndex % LINES.length] ? STAGES_TWO : STAGES);

const NATURES = require("./natures.json");

/**
 * 희귀도. 공식 포획률(3~255, 낮을수록 희귀)을 5등급으로 묶는다.
 *
 * 경계는 실제 분포를 보고 잡았다. 221개 라인의 포획률은
 * 30 이하 4개 / 45 이하 44개 / 120 이하 65개 / 나머지 156개로
 * 45와 120 부근에 계단이 있다. 그 계단을 등급 경계로 썼다.
 *
 * 가중치 차이는 4배까지만 둔다. 포획률을 그대로 쓰면 85배가 되어
 * 가장 희귀한 종이 1/12,000이 된다 — 평생 안 나오는 건 등급이 아니라 부재다.
 *
 * ★5 는 전설과 같은 포획률 3 만이다(진화 라인으로는 메탕뿐). 처음엔 30 이하를 ★5 로 묶어
 * 타만타(25) · 니로우 · 피오네(30)가 전설과 같은 별이었는데, 원작에서 이들은 전설보다
 * 8~10배 잘 잡힌다 — ★4 로 내렸다.
 */
const RARITY = [
  { max: 3, weight: 5, label: "초희귀", stars: 5 },
  { max: 45, weight: 8, label: "희귀", stars: 4 },
  { max: 90, weight: 11, label: "보기 드묾", stars: 3 },
  { max: 150, weight: 15, label: "보통", stars: 2 },
  { max: Infinity, weight: 20, label: "흔함", stars: 1 },
];

/**
 * 진화하지 않는 종(전설·환상·메타몽 등) — lines.json 의 single. 알에서는 안 나오고 야생에서만
 * 만난다. 다섯 칸이 같은 종이라 모습은 그대로고 레벨만 오른다. 마스터에 닿으면 이로치.
 */
const isSingle = (lineIndex) => Boolean((LINES[lineIndex] || {}).single);

/**
 * 야생에서 만날 가중치. 진화 라인과 진화 없는 보통 종은 희귀도 그대로, 전설은 아주 드물게.
 * 하루 4~10번 나오는데 전설이 몇 주에 한 번쯤 — 전체의 0.7% 남짓이 되게 잡았다.
 */
const LEGEND_WEIGHT = 0.6;
const MYTHICAL_WEIGHT = 0.3;
function wildWeight(lineIndex) {
  const L = LINES[lineIndex];
  if (L && L.single && L.legendary) return L.mythical ? MYTHICAL_WEIGHT : LEGEND_WEIGHT;
  return rarityOf(lineIndex).weight;
}

/**
 * 별은 포획률로 정하되 진화 단계 수로 한 번 더 묶는다 — 3단 진화는 ★3 이상, 2단 진화는 ★3 까지.
 * 포획률만 쓰면 스라크 · 만타인(2단)이 ★4 로 스타팅(3단)과 같고, 구구 · 캐터피(3단)는 ★1 이었다.
 * 세 번 진화하는 아이가 더 귀해야 키우는 맛이 난다. 진화 없는 종은 포획률 그대로.
 * 포획 확률(captureRate)과 판매가(포획률로 센다 — 서버와 같은 표)는 바꾸지 않는다.
 */
const STAR3 = RARITY.find((r) => r.stars === 3);
const formsOf = (L) => new Set(L.ids.slice(1, 4)).size;

function rarityOf(lineIndex) {
  const L = LINES[lineIndex % LINES.length];
  const cr = L.captureRate ?? 45;
  let tier = RARITY.find((r) => cr <= r.max);
  if (!L.single) {
    const forms = formsOf(L);
    if (forms >= 3 && tier.stars < 3) tier = STAR3;
    if (forms <= 2 && tier.stars > 3) tier = STAR3;
  }
  return { ...tier, captureRate: cr, legendary: Boolean(L.legendary) };
}

/** 각 라인의 뽑기 확률(%) — 설명용. 진화 없는 종은 알에서 안 나오니 야생에서 만날 확률 */
function rollChance(lineIndex) {
  if (isSingle(lineIndex)) {
    const total = LINES.reduce((a, _, i) => a + wildWeight(i), 0);
    return (wildWeight(lineIndex) / total) * 100;
  }
  const total = LINES.reduce((a, _, i) => a + (isSingle(i) ? 0 : rarityOf(i).weight), 0);
  return (rarityOf(lineIndex).weight / total) * 100;
}

/** 야생 — 진화 없는 종(전설 포함)도 나온다 */
function rollWild() {
  const weights = LINES.map((_, i) => wildWeight(i));
  const total = weights.reduce((a, b) => a + b, 0);
  let r = Math.random() * total;
  for (let i = 0; i < weights.length; i++) {
    r -= weights[i];
    if (r <= 0) return i;
  }
  return 0;
}

/**
 * 전설의 알(상점 · 체육관 배지 8개) — 전설 중 하나를 고르게 뽑는다. 환상의 포켓몬은 뺀다(야생에서만 만나는 특별함으로 둔다).
 * 키우는 아이와 같은 종은 피한다(roll 과 같은 이유).
 *
 * owned — 이미 가진 횟수(라인 → 몇 마리, 박스 + 졸업). 60🍬 를 들여 깼는데 있는 전설이 또 나오면 서운하다 —
 * 아직 없는 전설에서만 뽑는다. 다 모았으면 가장 적게 가진 전설들 중에서(그때부터는 겹칠 수밖에 없다)
 */
function rollLegend(exclude = null, owned = null) {
  const pool = LINES.map((_, i) => i).filter((i) => i !== exclude && LINES[i].single && LINES[i].legendary && !LINES[i].mythical);
  const has = (i) => (owned && (owned.get(String(i)) || 0)) || 0;
  const least = Math.min(...pool.map(has));
  const pick = pool.filter((i) => has(i) === least);
  return pick[Math.floor(Math.random() * pick.length)];
}

/**
 * 뽑기. 희귀도로 가중치를 준다.
 *
 * 지금 키우는 것은 제외한다 — 뽑았는데 같은 게 또 나오면 뽑은 것 같지가 않다.
 */
function roll(exclude = null) {
  if (LINES.length < 2) return 0;
  // 진화 없는 종은 알에서 안 나온다 — 야생에서만(rollWild)
  const weights = LINES.map((_, i) => (i === exclude || isSingle(i) ? 0 : rarityOf(i).weight));
  const total = weights.reduce((a, b) => a + b, 0);
  let r = Math.random() * total;
  for (let i = 0; i < weights.length; i++) {
    r -= weights[i];
    if (r <= 0) return i;
  }
  return weights.findIndex((w) => w > 0); // 부동소수점 보정
}

/**
 * 최소 ★등급을 보장하는 뽑기.
 *
 * 후보를 등급으로 먼저 거르고 그 안에서 가중치를 적용한다.
 * "★4 이상 확정"이 ★4만 나온다는 뜻이 되면 안 된다 — ★5도 나와야 한다.
 */
function rollAtLeast(minStars, exclude = null) {
  const pool = LINES.map((_, i) => i).filter(
    (i) => i !== exclude && !isSingle(i) && rarityOf(i).stars >= minStars,
  );
  if (!pool.length) return roll(exclude); // 그런 등급이 없으면 일반 뽑기로
  const weights = pool.map((i) => rarityOf(i).weight);
  const total = weights.reduce((a, b) => a + b, 0);
  let r = Math.random() * total;
  for (let k = 0; k < pool.length; k++) {
    r -= weights[k];
    if (r <= 0) return pool[k];
  }
  return pool[pool.length - 1];
}

/** 이로치가 나올 확률. 부적을 사면 두 배가 된다. */
const SHINY_BASE = 1 / 128;
function rollShiny(hasCharm = false) {
  return Math.random() < (hasCharm ? SHINY_BASE * 2 : SHINY_BASE);
}

/** 성격 하나를 뽑는다. 능력치 보정은 표시용이고 게임에 영향은 없다. */
function rollNature() {
  return Math.floor(Math.random() * NATURES.length);
}

/** 성장량 → 단계 번호(0 알 ~ 4 마스터). 마스터 문턱이 라인마다 달라서 line 을 같이 준다 */
function stageFor(total, lineIndex = null) {
  const S = stagesOf(lineIndex);
  let i = 0;
  for (let k = 0; k < S.length; k++) if (total >= S[k].at) i = k;
  return i;
}

/**
 * 마스터(졸업)까지 컸나.
 * 💎 마스터가 맞는 메가스톤을 지니면 늘 메가진화해 있다 — ⚡ 에너지 없이, 바탕화면 펫 · 박스 그림도 메가.
 * 결투 · 레이드에는 메가인 채로 나온다(battle.run 의 pre — 컷인 · "반응했다" 없이. 판 결과는 pre 든 아니든 같다).
 * mega.js · battle.js 는 친선 코드의 버전 지문(friend.js)에 들어가 있어 여기에 둔다
 */
const isMaster = (total, lineIndex = null) => stagesOf(lineIndex)[stageFor(total, lineIndex)].key === "master";

/**
 * 변하지않는돌을 지니면 성장이 어디서 멈추나 — 다음에 "종이 바뀌는" 단계 바로 앞.
 *
 * 2단 진화 라인은 1차와 최종이 같은 종이라, 1차에서 최종으로 가는 건 진화가 아니다.
 * 마스터도 같은 종의 이로치(졸업 보상)라 막지 않는다. 앞으로 종이 바뀔 일이 없으면
 * null — 돌을 지녀도 막을 게 없다. 알(부화)도 진화가 아니라서 null.
 */
function stoneCap(lineIndex, total) {
  const L = LINES[lineIndex % LINES.length];
  const S = stagesOf(lineIndex);
  const s = stageFor(total, lineIndex);
  if (!L || s === 0) return null;
  for (let k = s + 1; k < S.length; k++) {
    if (S[k].key === "master") break;
    if (L.ids[k] !== L.ids[s]) return S[k].at - 1;
  }
  return null;
}

/**
 * 상점이 사 주는 값(🪙) — 포획률 × 진화 단계 × 이로치, 전설은 기본 15. 화면에 보일 값이다.
 * 실제로 주는 건 서버(server/src/wallet.js shopPrice)가 같은 셈으로 다시 센다 — 그래서 별이 아니라
 * 서버와 같은 포획률 표로 센다. ★5 경계를 3 으로 내렸을 때 별로 세면 옛 앱 · 서버와 값이 어긋났다
 * (포획률 30 이하는 ★4 여도 🪙8)
 */
const RATE_COINS = [[30, 8], [45, 5], [90, 3], [150, 2], [Infinity, 1]];
const STAGE_COINS = [0, 1, 1.5, 2, 3];
function shopPrice(lineIndex, total, shiny) {
  const L = LINES[lineIndex];
  const st = stageFor(total, lineIndex);
  if (!L || !st) return 0;
  const base = L.single && L.legendary ? 15 : RATE_COINS.find(([max]) => (L.captureRate ?? 45) <= max)[1];
  return Math.max(1, Math.round(base * STAGE_COINS[st] * (shiny ? 3 : 1)));
}

/**
 * 다음 단계까지 얼마나 남았나 (마스터면 next: null).
 * 2단 라인은 3차 칸이 마스터와 같은 문턱이라 건너뛴다 — 2차 다음 목표는 곧장 마스터
 */
function progress(total, lineIndex = null) {
  const S = stagesOf(lineIndex);
  const i = stageFor(total, lineIndex);
  if (!S[i + 1]) return { ratio: 1, remaining: 0, next: null };
  const next = S[stageFor(S[i + 1].at, lineIndex)];
  const from = S[i].at;
  return {
    ratio: Math.min(1, (total - from) / (next.at - from)),
    remaining: next.at - total,
    next: next.label,
  };
}

function describe(total, lineIndex = 0, opts = {}) {
  const L = LINES[lineIndex % LINES.length];
  const S = stagesOf(lineIndex);
  const i = stageFor(total, lineIndex);
  if (L.single) return describeSingle(L, total, i, opts);
  const f = i > 0 ? formOf(L.ids[i], opts) : null;
  return {
    line: L.line,
    name: f ? f.name : L.names[i],
    stageIndex: i,
    stage: S[i],
    dexId: f ? f.id : L.ids[i], // 🔄 폼이면 폼 번호 — 그림 · 능력치가 이 번호를 본다
    dex: L.ids[i], // 도감 번호(정렬 · 검색 · 도감)
    form: f ? f.key : null,
    isEgg: S[i].key === "egg",
    // 마스터는 보상으로 이로치가 되고, 부화 때 이로치로 태어난 개체는 처음부터 이로치다.
    // 빛가림돌을 지녔으면(opts.plain) 마스터가 돼도 원래 색 — 태어난 이로치는 그대로
    isShiny: (S[i].key === "master" && !opts.plain) || Boolean(opts.shiny),
    progress: progress(total, lineIndex),
  };
}

/**
 * 진화 없는 종. 부화·1차·최종이 같은 모습이라 단계 이름 대신 "전설의 포켓몬" 같은 이름을 쓰고,
 * 다음 목표는 곧장 마스터(이로치)다. stageIndex 도 마스터 전까지 1 로 둔다 — 알림이 레벨이
 * 오를 때마다 "진화했다"고 하지 않게(notify 는 stageIndex 가 오르면 진화로 본다).
 * 크기는 다 자란 모습(final)으로 그린다.
 */
function describeSingle(L, total, i, opts) {
  const master = STAGES[i].key === "master";
  const kind = L.mythical ? "환상의 포켓몬" : L.legendary ? "전설의 포켓몬" : "진화 없음";
  // 전설의 알(상점)에서 나온 아이는 알부터 시작한다 — 알 칸은 보통 알과 같게, 깨면 "전설의 포켓몬"
  const egg = i === 0;
  const label = master ? STAGES[4].label : egg ? STAGES[0].label : kind;
  const from = STAGES[1].at;
  const to = STAGES[4].at;
  const f = egg ? null : formOf(L.ids[i], opts); // 🔄 알은 원래 모습으로
  return {
    line: L.line,
    name: f ? f.name : L.names[i],
    stageIndex: master ? 4 : egg ? 0 : 1, // 알 → 1 로 오를 때 "깨어났다" 알림이 뜬다
    stage: { ...STAGES[i], key: master ? "master" : egg ? "egg" : "final", label },
    dexId: f ? f.id : L.ids[i],
    dex: L.ids[i],
    form: f ? f.key : null,
    isEgg: i === 0,
    isShiny: (master && !opts.plain) || Boolean(opts.shiny),
    single: true,
    progress: master
      ? { ratio: 1, remaining: 0, next: null }
      : egg
      ? { ratio: Math.max(0, Math.min(1, total / from)), remaining: from - total, next: kind }
      : { ratio: Math.max(0, Math.min(1, (total - from) / (to - from))), remaining: to - total, next: "마스터(이로치)" },
  };
}

/**
 * 진화 트리. 같은 종이 연속으로 나오는 칸은 합친다.
 *
 * 2단 진화 라인은 '1차'와 '최종'이 같은 종이라 그대로 그리면
 * 같은 그림이 두 번 나온다. 종이 바뀌는 지점만 노드로 만든다.
 * 마스터는 종이 같아도 이로치라 항상 따로 세운다.
 */
function evolutionTree(lineIndex, total, opts = {}) {
  const L = LINES[lineIndex % LINES.length];
  const S = stagesOf(lineIndex);
  const now = stageFor(total, lineIndex);
  const nodes = [];

  for (let i = 1; i < S.length; i++) {
    const ev = formOf(L.ids[i], opts); // 🌅 각성의돌로 갈린 아이는 진화 줄에도 엘레이드 · 눈여아로(폼 체인지는 원래 모습 그대로)
    const evo = ev && ev.evo ? ev : null;
    const dexId = evo ? evo.id : L.ids[i];
    const isShiny = (S[i].key === "master" && !opts.plain) || Boolean(opts.shiny); // describe 와 같게 — 태어난 이로치는 모든 모습이
    const prev = nodes[nodes.length - 1];
    if (prev && prev.dexId === dexId && S[i].key !== "master") { // 마스터는 빛가림돌로 같은 색이어도 따로 세운다
      // 같은 종이 이어진다 — 노드를 늘리지 않고 도달 여부만 갱신한다
      prev.reached = prev.reached || total >= S[i].at;
      continue;
    }
    nodes.push({
      name: evo ? evo.name : L.names[i],
      dexId,
      isShiny,
      at: S[i].at,
      stageIndex: i,
      reached: total >= S[i].at,
      current: i === now,
    });
  }

  // 합쳐진 칸 때문에 current가 사라질 수 있다. 도달한 마지막 노드를 현재로 본다.
  if (!nodes.some((n) => n.current)) {
    const last = [...nodes].reverse().find((n) => n.reached);
    if (last) last.current = true;
  }
  return nodes;
}

const BASE = "https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon";

/**
 * 스프라이트를 받아 디스크에 캐시한다. 오프라인에서도 떠야 한다.
 *
 * kind "still" — 정적 PNG. 트레이 아이콘용(nativeImage는 GIF를 움직이지 못한다)
 * kind "anim"  — 5세대 흑백 애니메이션 GIF. 팝오버·펫용
 * kind "back"  — 같은 GIF 의 뒷모습. 결투 화면에서 내 쪽은 뒤에서 본다(앞에 상대, 뒤에 나)
 * kind "3d" · "3dback" — 💎 메가진화(mega.js). Showdown 의 3D 모델 GIF. 흑백 도트에는 메가 폼이 없다
 */
async function spritePath(dexId, cacheDir, { kind = "still", shiny = false } = {}) {
  if (!dexId) return null;
  fs.mkdirSync(cacheDir, { recursive: true });
  const sd = kind === "3d" || kind === "3dback";
  const gif = kind === "anim" || kind === "back" || sd;
  const name = `${dexId}${shiny ? "-shiny" : ""}.${gif ? "gif" : "png"}`;
  const file = path.join(cacheDir, gif ? `${kind}-${name}` : name);
  if (fs.existsSync(file) && fs.statSync(file).size > 0) return file;

  const url = sd
    ? `${BASE}/other/showdown/${kind === "3dback" ? "back/" : ""}${shiny ? "shiny/" : ""}${dexId}.gif`
    : gif
      ? `${BASE}/versions/generation-v/black-white/animated/${kind === "back" ? "back/" : ""}${shiny ? "shiny/" : ""}${dexId}.gif`
      : `${BASE}/${shiny ? "shiny/" : ""}${dexId}.png`;

  // 타임아웃이 없으면 네트워크가 먹통일 때 호출부가 영영 resolve되지 않는다.
  const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error(`스프라이트 실패 ${url}: HTTP ${res.status}`);
  fs.writeFileSync(file, Buffer.from(await res.arrayBuffer()));
  return file;
}

/**
 * 이로치가 없는 종도 있다. 실패하면 일반 스프라이트로 떨어진다.
 *
 * 실패를 조용히 삼키면 안 된다 — GIF가 안 받아지는데도 앱은 멀쩡해 보이고,
 * 정적 이미지가 뜨는 이유를 아무도 알 수 없게 된다.
 */
async function spriteWithFallback(mon, cacheDir, kind) {
  if (!mon.dexId) return null;
  if (mon.isShiny) {
    try { return await spritePath(mon.dexId, cacheDir, { kind, shiny: true }); }
    catch (e) { console.error("[sprite] 이로치 실패 " + mon.dexId + " " + kind + ": " + e.message); }
  }
  try { return await spritePath(mon.dexId, cacheDir, { kind }); }
  catch (e) { console.error("[sprite] 실패 " + mon.dexId + " " + kind + ": " + e.message); return null; }
}

/**
 * describe 에 넘길 모습 옵션 — 태어난 이로치인가, 빛가림돌을 지녀 마스터가 돼도 빛나지 않나.
 * 박스의 아이는 hold 로, 코드로 받은 아이는 plain 으로 온다.
 */
const look = (m) => ({ shiny: Boolean(m && m.shiny), plain: Boolean(m && (m.plain || m.shade || m.hold === "shade")), form: (m && m.form) || null }); // 🌑 빛가림돌(m.shade · 옛 세이브는 hold) · 🔄 폼

/** 🔄 describe 의 opts.form 이 이 모습(dex)의 폼이면 그 폼 */
function formOf(dex, opts) {
  return opts && opts.form ? forms.find(dex, opts.form) : null;
}

module.exports = { look, STAGES, TWO_STAGE_MASTER, stagesOf, isTwoStage, LINES, NATURES, RARITY, SHINY_BASE, rarityOf, rollChance, roll, rollAtLeast, rollWild, rollLegend, isSingle, shopPrice, rollShiny, rollNature, stageFor, isMaster, stoneCap, progress, describe, evolutionTree, spritePath, spriteWithFallback };
