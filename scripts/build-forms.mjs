/**
 * 🔄 폼 체인지 — 로토무 5폼 · 토네로스 · 볼트로스 · 랜드로스 영물폼 · 블랙 · 화이트 큐레무 · 스카이폼 쉐이미 · 오리진폼 기라티나 · 디아루가 · 펄기아를
 * src/main/species.json 에 폼 번호(10008 …)로 더하고, 없는 기술(얼음볼트 · 콜드플레어)을 moves.json 에 더한다.
 * 🌅 각성의돌로 갈리는 엘레이드(475) · 눈여아(478)도 제 번호로 더한다(없는 특성은 abilities.json 에).
 * 폼의 이름 · 도구 · 전용 기술 같은 규칙은 src/main/forms.js 에 있다 — 이 스크립트는 데이터만 만든다.
 *
 * ── 어떻게 만드나 ──
 * 폼 = 원래 종(같은 도감 번호) 그대로 + 폼의 타입 · 종족값 · 특성.
 * 기술머신 · 알기술은 원래 종 것을 그대로 쓴다 — 폼을 바꿔도 가르친 기술이 그대로 맞고, 친선 코드 검사(friend.validate)도 같다.
 * 레벨업 기술은 원래 종(black-white)에서 폼이 다른 것만 바꾼다:
 *   영물폼 · 블랙/화이트 큐레무는 블랙2 · 화이트2 에서 나왔다. 그 세대의 "원래 종 기술"과 "폼 기술"을 견주어
 *   폼에만 있는 기술은 더하고(큐레무 — 크로스썬더 · 얼음볼트 / 크로스플레임 · 콜드플레어), 원래 종에만 있는 기술은 뺀다.
 *   로토무 폼의 전용 기술(form-change — 오버히트 · 하이드로펌프 …)은 여기 넣지 않는다. forms.js 가 늘 쓰는 기술로 붙인다.
 *
 * 기존 항목은 건드리지 않는다(JSON 을 다시 써도 같은 글자). 다시 돌려도 같은 결과.
 *
 *   node scripts/build-forms.mjs
 */
import fs from "node:fs";
import path from "node:path";

const CACHE = path.join(process.cwd(), ".cache-pokeapi");
const OUT = path.join(process.cwd(), "src", "main");
// 10245 · 10246 디아루가 · 펄기아 오리진폼은 레전드 아르세우스에서 나와 5세대 기술표가 없다 — 레벨업 기술은 원래 종 그대로
const FORM_IDS = [10006, 10007, 10008, 10009, 10010, 10011, 10012, 10019, 10020, 10021, 10022, 10023, 10245, 10246];
const BW = "black-white";
const B2 = "black-2-white-2";

fs.mkdirSync(CACHE, { recursive: true });
async function getJson(url) {
  const key = path.join(CACHE, url.replace(/[^a-z0-9]/gi, "_").slice(-120) + ".json");
  if (fs.existsSync(key)) return JSON.parse(fs.readFileSync(key, "utf8"));
  const res = await fetch(url, { signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`HTTP ${res.status} ${url}`);
  const j = await res.json();
  fs.writeFileSync(key, JSON.stringify(j), "utf8");
  return j;
}
const ko = (arr, fallback) => {
  const hit = (arr || []).find((n) => n.language && n.language.name === "ko");
  return hit ? hit.name : fallback;
};
const idOf = (url) => Number(url.match(/\/(\d+)\/?$/)[1]);

/** 그 세대의 레벨업 기술 Map(id → 가장 낮은 레벨) */
function levelMoves(p, group) {
  const out = new Map();
  for (const m of p.moves) {
    for (const d of m.version_group_details) {
      if (d.version_group.name !== group || d.move_learn_method.name !== "level-up") continue;
      const id = idOf(m.move.url);
      const lv = d.level_learned_at || 1;
      if (!out.has(id) || out.get(id) > lv) out.set(id, lv);
    }
  }
  return out;
}

const speciesFile = path.join(OUT, "species.json");
const movesFile = path.join(OUT, "moves.json");
const SPECIES = JSON.parse(fs.readFileSync(speciesFile, "utf8"));
const MOVES = JSON.parse(fs.readFileSync(movesFile, "utf8"));
const ORDER = ["hp", "attack", "defense", "special-attack", "special-defense", "speed"];

const needMoves = new Set();
for (const id of FORM_IDS) {
  const p = await getJson(`https://pokeapi.co/api/v2/pokemon/${id}`);
  const dex = idOf(p.species.url);
  const base = SPECIES[dex];
  if (!base) throw new Error(`원래 종 ${dex} 이 species.json 에 없다`);
  const bp = await getJson(`https://pokeapi.co/api/v2/pokemon/${dex}`);
  // 폼이 나온 세대에서 견준다 — 블랙 · 화이트에 없으면(영물폼 · 큐레무 합체) 블랙2 · 화이트2
  const group = levelMoves(p, BW).size ? BW : B2;
  const fm = levelMoves(p, group);
  const bm = fm.size ? levelMoves(bp, group) : new Map(); // 그 세대에 폼 기술표가 없으면(오리진폼) 원래 종 기술 그대로
  const moves = new Map(base.moves.map(([m, lv]) => [m, lv]));
  for (const m of bm.keys()) if (!fm.has(m)) moves.delete(m);
  for (const [m, lv] of fm) if (!bm.has(m)) { moves.set(m, lv); if (!MOVES[m]) needMoves.add(m); }
  SPECIES[id] = {
    dex: id,
    types: p.types.sort((a, b) => a.slot - b.slot).map((t) => idOf(t.type.url)),
    base: ORDER.map((k) => (p.stats.find((x) => x.stat.name === k) || {}).base_stat || 0),
    abilities: p.abilities.sort((a, b) => a.slot - b.slot).map((a) => ({ id: idOf(a.ability.url), hidden: Boolean(a.is_hidden) })),
    genderRate: base.genderRate,
    moves: [...moves.entries()].sort((a, b) => a[1] - b[1] || a[0] - b[0]),
    egg: base.egg,
    tm: base.tm,
  };
  const diff = [...moves.keys()].filter((m) => !base.moves.some(([x]) => x === m));
  console.log(`${id} ${p.name} ← ${dex} (${group}) 더한 기술 ${diff.join(",") || "없음"}`);
  // 로토무 폼 전용 기술 — forms.js 의 move 와 맞나 보려고 찍는다
  const fc = p.moves.filter((m) => m.version_group_details.some((d) => d.move_learn_method.name === "form-change")).map((m) => idOf(m.move.url));
  if (fc.length) console.log(`   form-change ${fc.join(",")}`);
}

// 🌅 각성의돌 진화 — 엘레이드 · 눈여아. 폼이 아니라 제 도감 번호가 있는 종이지만, 라인(lines.json)은 한 줄이라
// 가디안 · 얼음귀신 자리를 forms.js 의 진화 갈래(evo)로 바꿔 쓴다. 데이터는 build-profiles.mjs 와 같은 꼴(블랙 · 화이트 기술표)
const EVO_IDS = [475, 478];
const ABILITIES_FILE = path.join(OUT, "abilities.json");
const ABILITIES = JSON.parse(fs.readFileSync(ABILITIES_FILE, "utf8"));
for (const dex of EVO_IDS) {
  const p = await getJson(`https://pokeapi.co/api/v2/pokemon/${dex}`);
  const s = await getJson(`https://pokeapi.co/api/v2/pokemon-species/${dex}`);
  const lv = new Map();
  const tm = new Set();
  for (const m of p.moves) {
    for (const d of m.version_group_details) {
      if (d.version_group.name !== BW) continue;
      const id = idOf(m.move.url);
      const how = d.move_learn_method.name;
      if (how === "machine") tm.add(id);
      else if (how === "level-up") { const at = d.level_learned_at || 1; if (!lv.has(id) || lv.get(id) > at) lv.set(id, at); }
    }
  }
  for (const id of [...lv.keys(), ...tm]) if (!MOVES[id]) needMoves.add(id);
  const abilities = p.abilities.sort((a, b) => a.slot - b.slot).map((a) => ({ id: idOf(a.ability.url), hidden: Boolean(a.is_hidden) }));
  for (const { id } of abilities) {
    if (ABILITIES[id]) continue;
    const a = await getJson(`https://pokeapi.co/api/v2/ability/${id}`);
    const txt = (a.flavor_text_entries || []).find((e) => e.language && e.language.name === "ko");
    ABILITIES[id] = { n: ko(a.names, a.name), d: txt ? txt.flavor_text.replace(/\s+/g, " ") : null };
    console.log(`특성 ${id} ${ABILITIES[id].n}`);
  }
  SPECIES[dex] = {
    dex,
    types: p.types.sort((a, b) => a.slot - b.slot).map((t) => idOf(t.type.url)),
    base: ORDER.map((k) => (p.stats.find((x) => x.stat.name === k) || {}).base_stat || 0),
    abilities,
    genderRate: typeof s.gender_rate === "number" ? s.gender_rate : -1,
    moves: [...lv.entries()].sort((a, b) => a[1] - b[1] || a[0] - b[0]),
    egg: [],
    tm: [...tm].sort((a, b) => a - b),
  };
  console.log(`${dex} ${ko(s.names, p.name)} 레벨업 ${lv.size} · 기술머신 ${tm.size} · 특성 ${abilities.map((a) => a.id).join(",")}`);
}

// 없는 기술 — build-profiles.mjs 와 같은 꼴로
for (const id of needMoves) {
  const m = await getJson(`https://pokeapi.co/api/v2/move/${id}`);
  const meta = m.meta || {};
  const e = { n: ko(m.names, m.name), t: m.type ? idOf(m.type.url) : null, p: m.power ?? null, a: m.accuracy ?? null, pp: m.pp ?? null, c: m.damage_class ? m.damage_class.name : null };
  if (m.priority) e.pr = m.priority;
  if (m.target) e.tg = m.target.name;
  if (meta.ailment && meta.ailment.name !== "none") { e.ail = meta.ailment.name; if (meta.ailment_chance) e.ac = meta.ailment_chance; }
  if (meta.drain) e.dr = meta.drain;
  if (meta.healing) e.hl = meta.healing;
  if (meta.crit_rate) e.cr = meta.crit_rate;
  if (meta.flinch_chance) e.fl = meta.flinch_chance;
  if (meta.min_hits) e.hits = [meta.min_hits, meta.max_hits || meta.min_hits];
  const st = (m.stat_changes || []).map((c) => [c.stat.name, c.change]);
  if (st.length) { e.st = st; if (meta.stat_chance) e.sc = meta.stat_chance; }
  MOVES[id] = e;
  console.log(`기술 ${id} ${e.n}`, JSON.stringify(e));
}

fs.writeFileSync(speciesFile, JSON.stringify(SPECIES), "utf8");
fs.writeFileSync(movesFile, JSON.stringify(MOVES), "utf8");
fs.writeFileSync(ABILITIES_FILE, JSON.stringify(ABILITIES), "utf8");
console.log("species.json · moves.json · abilities.json 을 썼습니다");
