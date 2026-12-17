"use strict";
/**
 * 🧠 오늘의 개발 퀴즈 — 스톱 앤 고. 하루 세 문제를 쉬움 → 보통 → 어려움 차례로.
 * 맞힐 때마다 판돈(POT)이 커지고, 🛑 스톱하면 그때까지 쌓은 것을 받고, ▶ 고하면 다음 문제로.
 * 틀리면 그날 쌓은 것을 모두 잃는다. 세 문제를 다 맞히면 가장 큰 판돈.
 *
 * 문제는 날짜(내 PC 날짜)로 고르므로 같은 날이면 모두 같은 문제다. 난이도마다 문제 순서를 한 번 섞어 두고
 * 하루에 하나씩 넘긴다 — 한 바퀴(가장 짧은 난이도 기준 약 두 달)를 돌기 전에는 같은 문제가 다시 나오지 않는다.
 * 보기 순서도 날짜로 섞는다(quiz.json 은 c[0] 이 정답).
 *
 * save.quiz = {
 *   day, picks[](그날 고른 보기들), stage(맞힌 문제 수), done, result("stop" | "clear" | "fail"), got(그날 받은 보상 글), paid(서버에서 코인을 받았나),
 *   right(맞힌 문제 수 누적), streak(첫 문제를 맞힌 연속 일수), best, last(첫 문제를 맞힌 마지막 날), log[{ d, picks, result }],
 *   hist{ "YYYY-MM-DD": { n(맞힌 문제 수), r(result), p(picks) } } — 🌱 잔디 · 그날 문제 다시 보기. 1년 남짓만 둔다
 * }
 */
const BANK = require("./quiz.json");

const TIERS = ["easy", "mid", "hard"];
const TIER_NAME = { easy: "쉬움", mid: "보통", hard: "어려움" };
const EPOCH = Date.UTC(2024, 0, 1);
const LOG_DAYS = 7; // 지난 문제 다시 보기
const HIST_DAYS = 371; // 🌱 잔디 — 53주

const dayNum = (key) => {
  const [y, m, d] = String(key).split("-").map(Number);
  return Math.round((Date.UTC(y, m - 1, d) - EPOCH) / 864e5);
};
const keyOf = (n) => new Date(EPOCH + n * 864e5).toISOString().slice(0, 10);
const mod = (a, n) => ((a % n) + n) % n;

/** 씨앗으로 늘 같은 순서를 내는 난수(mulberry32) */
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function perm(n, seed) {
  const r = rng(seed);
  const a = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
const ORDER = Object.fromEntries(TIERS.map((t, k) => [t, perm(BANK[t].length, 0x5eed + k * 7919)]));

/** 그날 k번째(0 쉬움 · 1 보통 · 2 어려움) 문제 — 보기는 섞은 순서, answer 는 섞은 뒤 정답 칸 */
function questionFor(key, k) {
  const n = dayNum(key);
  const tier = TIERS[k];
  const list = BANK[tier];
  const id = ORDER[tier][mod(n, list.length)];
  const item = list[id];
  const p = perm(item.c.length, 0xc0ffee ^ (n * 2654435761) ^ (k * 40503));
  return { day: key, k, tier, tierName: TIER_NAME[tier], id, cat: item.cat, q: item.q, choices: p.map((i) => item.c[i]), answer: p.indexOf(0), e: item.e };
}
const dayQuestions = (key) => TIERS.map((_, k) => questionFor(key, k));

/** 그날 기록 — 날이 바뀌었으면 새로. 옛 꼴(한 문제짜리)은 그날 것만 버린다 */
function state(save, key) {
  if (!save.quiz || typeof save.quiz !== "object") save.quiz = {};
  const s = save.quiz;
  if (!Array.isArray(s.log)) s.log = [];
  if (s.day !== key || !Array.isArray(s.picks)) Object.assign(s, { day: key, picks: [], stage: 0, done: false, result: null, got: [], paid: false });
  return s;
}

/** 지금 이어지고 있는 연속 기록(첫 문제를 맞힌 날) — 어제도 오늘도 못 맞혔으면 끊긴 것 */
function liveStreak(save, key) {
  const s = save.quiz || {};
  if (!s.last || !s.streak) return 0;
  return dayNum(key) - dayNum(s.last) <= 1 ? s.streak : 0;
}

/** 판돈 — 몇 문제째까지 맞혔을 때 받는 사탕(누적이 아니라 그 자리의 총액) */
const potAt = (pots, stage) => (stage > 0 ? pots[stage - 1] : 0);

/**
 * 지난 날 스톱도 고도 안 하고 남겨 둔 판 — 받은 것으로 친다(앱을 끄고 자정이 지났을 때).
 * 돌려주는 것: 받을 판돈이 있으면 { day, stage } 아니면 null
 */
function settle(save, key) {
  const s = save.quiz;
  if (!s || !Array.isArray(s.picks) || !s.day || s.day === key || s.done || !(s.stage > 0)) return null;
  s.done = true;
  s.result = "stop";
  logDay(s);
  return { day: s.day, stage: s.stage };
}

function logDay(s) {
  s.log = [...s.log.filter((x) => x.d !== s.day), { d: s.day, picks: s.picks.slice(), result: s.result }].slice(-LOG_DAYS - 1);
  if (!s.hist || typeof s.hist !== "object" || Array.isArray(s.hist)) s.hist = {};
  s.hist[s.day] = { n: s.stage || 0, r: s.result, p: s.picks.slice() };
  const keys = Object.keys(s.hist).sort();
  for (const k of keys.slice(0, Math.max(0, keys.length - HIST_DAYS))) delete s.hist[k];
}

/** 끝난 날들 — hist, 없으면(잔디 전에 푼 날) log 에서. { day: { n, r, p } } */
function histOf(save) {
  const s = save.quiz || {};
  const h = {};
  for (const x of Array.isArray(s.log) ? s.log : []) {
    if (!x || !x.d || !Array.isArray(x.picks)) continue;
    h[x.d] = { n: x.result === "fail" ? Math.max(0, x.picks.length - 1) : x.picks.length, r: x.result || null, p: x.picks };
  }
  if (s.hist && typeof s.hist === "object") Object.assign(h, s.hist);
  return h;
}

/** 지난 하루 — 날이 지났으니 정답을 보여 준다. 내가 고른 것이 있으면 같이 */
function pastDay(day, m) {
  const picks = m && Array.isArray(m.p) ? m.p : [];
  return {
    day, result: m ? m.r || null : null,
    qs: dayQuestions(day).map((p, k) => ({ tierName: p.tierName, cat: p.cat, q: p.q, a: p.choices[p.answer], e: p.e, mine: k < picks.length ? p.choices[picks[k]] : null, ok: k < picks.length ? picks[k] === p.answer : null })),
  };
}

/** 🌱 잔디에서 고른 지난 날 — 오늘보다 앞이고 1년 남짓 안쪽만. 아니면 null */
function dayView(save, key, day) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(day || ""))) return null;
  const gap = dayNum(key) - dayNum(day);
  if (!(gap >= 1 && gap <= HIST_DAYS) || keyOf(dayNum(day)) !== day) return null;
  return pastDay(day, histOf(save)[day]);
}

/** 화면용 — 아직 안 푼 문제의 정답 · 해설은 보내지 않는다. 다음 문제는 분야 · 난이도만. 판이 끝나면(틀림 · 스톱) 남은 문제도 다 보여 준다 */
function view(save, key, pots) {
  const s = save.quiz && save.quiz.day === key && Array.isArray(save.quiz.picks) ? save.quiz : { picks: [], stage: 0, done: false, result: null, got: [] };
  const qs = dayQuestions(key);
  const steps = qs.map((q, k) => {
    const base = { tier: q.tier, tierName: q.tierName, cat: q.cat, pot: pots[k] };
    if (k < s.picks.length) return { ...base, q: q.q, choices: q.choices, pick: s.picks[k], answer: q.answer, ok: s.picks[k] === q.answer, e: q.e };
    if (k === s.picks.length && !s.done) return { ...base, q: q.q, choices: q.choices, now: true };
    if (s.done) return { ...base, q: q.q, choices: q.choices, answer: q.answer, e: q.e, rest: true }; // 판이 끝났으니 못 푼 문제도 정답 · 해설까지
    return base;
  });
  const out = {
    day: key, steps, stage: s.stage, done: Boolean(s.done), result: s.result, pot: potAt(pots, s.stage), got: s.got || [],
    right: (save.quiz || {}).right || 0, streak: liveStreak(save, key), best: (save.quiz || {}).best || 0,
  };
  // 지난 7일 — 날이 지났으니 정답을 보여 준다. 내가 고른 것이 있으면 같이
  const n = dayNum(key);
  const h = histOf(save);
  out.past = [];
  for (let d = 1; d <= LOG_DAYS; d++) out.past.push(pastDay(keyOf(n - d), h[keyOf(n - d)]));
  // 🌱 잔디 — [날, 맞힌 문제 수, 결과]. 오늘은 푸는 중이면 "now"
  out.grass = Object.entries(h).filter(([d]) => n - dayNum(d) >= 1 && n - dayNum(d) <= HIST_DAYS).map(([d, v]) => [d, v.n || 0, v.r || null]);
  if (s.picks.length) out.grass.push([key, s.stage || 0, s.done ? s.result : "now"]);
  return out;
}

/**
 * 지금 문제에 답하기. 돌려주는 것:
 *   { ok, k, tier, first(첫 문제를 맞혀 연속 기록이 올랐나), streak, stage, done, result, lost(틀려서 잃은 판돈 자리) }
 *   또는 { already } · { bad }
 */
function answer(save, key, pick) {
  const s = state(save, key);
  if (s.done) return { already: true };
  const k = s.picks.length;
  if (k > s.stage) return { bad: true }; // 맞힌 뒤에만 다음으로 — 생길 일은 없다
  const q = questionFor(key, k);
  const i = Number(pick);
  if (!Number.isInteger(i) || i < 0 || i >= q.choices.length) return { bad: true };
  const ok = i === q.answer;
  s.picks.push(i);
  let first = false;
  if (ok) {
    s.stage = k + 1;
    s.right = (s.right || 0) + 1;
    if (k === 0) {
      first = true;
      s.streak = liveStreak(save, key) + 1;
      s.last = key;
      s.best = Math.max(s.best || 0, s.streak);
    }
    if (s.stage >= TIERS.length) { s.done = true; s.result = "clear"; }
  } else {
    s.done = true;
    s.result = "fail";
    if (k === 0) s.streak = 0;
  }
  if (s.done) logDay(s);
  return { ok, k, tier: q.tier, first, streak: s.streak || 0, stage: s.stage, done: s.done, result: s.result, lost: ok ? 0 : s.stage };
}

/** 🛑 스톱 — 맞힌 데까지 받고 끝낸다. 돌려주는 것: { stage } 또는 { bad } */
function stop(save, key) {
  const s = state(save, key);
  if (s.done || !(s.stage > 0) || s.picks.length !== s.stage) return { bad: true };
  s.done = true;
  s.result = "stop";
  logDay(s);
  return { stage: s.stage };
}

module.exports = { BANK, TIERS, TIER_NAME, HIST_DAYS, questionFor, dayQuestions, view, dayView, answer, stop, settle, liveStreak, potAt, dayNum, keyOf };
