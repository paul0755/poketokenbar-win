"use strict";
/**
 * 🧠 오늘의 개발 퀴즈 — 하루 한 문제, 기회 한 번. 날짜(내 PC 날짜)로 문제를 고르므로 같은 날이면 모두 같은 문제다.
 *
 * 요일마다 난이도: 월 · 화 · 수 쉬움, 목 · 금 보통, 토 · 일 어려움. 난이도마다 문제 순서를 한 번 섞어 두고
 * 그 순서대로 하루에 하나씩 넘긴다 — 한 바퀴(약 반년)를 다 돌기 전에는 같은 문제가 다시 나오지 않는다.
 * 보기 순서도 날짜로 섞는다(quiz.json 은 c[0] 이 정답).
 *
 * save.quiz = { day, pick, ok, got(그날 받은 보상 글), right(맞힌 수), streak(연속 정답), best, last(마지막으로 맞힌 날), log[{ d, pick, ok }] }
 */
const BANK = require("./quiz.json");

const TIERS = ["easy", "mid", "hard"];
const TIER_NAME = { easy: "쉬움", mid: "보통", hard: "어려움" };
/** 요일(월=0) → [난이도, 그 주 안에서 몇 번째] */
const WEEK = [["easy", 0], ["easy", 1], ["easy", 2], ["mid", 0], ["mid", 1], ["hard", 0], ["hard", 1]];
const PER_WEEK = { easy: 3, mid: 2, hard: 2 };
const EPOCH = Date.UTC(2024, 0, 1); // 월요일
const LOG_DAYS = 7; // 지난 문제 다시 보기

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

/** 그날 문제 — 보기는 섞은 순서, answer 는 섞은 뒤 정답 칸 */
function questionFor(key) {
  const n = dayNum(key);
  const [tier, slot] = WEEK[mod(n, 7)];
  const list = BANK[tier];
  const id = ORDER[tier][mod(Math.floor(n / 7) * PER_WEEK[tier] + slot, list.length)];
  const item = list[id];
  const p = perm(item.c.length, 0xc0ffee ^ (n * 2654435761));
  return { day: key, tier, tierName: TIER_NAME[tier], id, cat: item.cat, q: item.q, choices: p.map((i) => item.c[i]), answer: p.indexOf(0), e: item.e };
}

const state = (save) => {
  if (!save.quiz || typeof save.quiz !== "object") save.quiz = {};
  const s = save.quiz;
  if (!Array.isArray(s.log)) s.log = [];
  return s;
};

/** 지금 이어지고 있는 연속 정답 — 어제도 오늘도 못 맞혔으면 끊긴 것 */
function liveStreak(save, key) {
  const s = save.quiz || {};
  if (!s.last || !s.streak) return 0;
  const gap = dayNum(key) - dayNum(s.last);
  return gap <= 1 ? s.streak : 0;
}

/** 화면용 — 아직 안 풀었으면 정답 · 해설은 보내지 않는다 */
function view(save, key) {
  const s = save.quiz || {};
  const q = questionFor(key);
  const done = s.day === key;
  const out = {
    day: key, tier: q.tier, tierName: q.tierName, cat: q.cat, q: q.q, choices: q.choices, done,
    right: s.right || 0, streak: liveStreak(save, key), best: s.best || 0,
  };
  if (done) Object.assign(out, { pick: s.pick, ok: Boolean(s.ok), answer: q.answer, e: q.e, got: Array.isArray(s.got) ? s.got : [] });
  // 지난 7일 — 날이 지났으니 정답을 보여 준다. 내가 고른 것이 있으면 같이
  const n = dayNum(key);
  const mine = new Map((s.log || []).map((x) => [x.d, x]));
  out.past = [];
  for (let k = 1; k <= LOG_DAYS; k++) {
    const d = keyOf(n - k);
    const p = questionFor(d);
    const m = mine.get(d);
    out.past.push({ day: d, tierName: p.tierName, cat: p.cat, q: p.q, a: p.choices[p.answer], e: p.e, mine: m ? p.choices[m.pick] : null, ok: m ? Boolean(m.ok) : null });
  }
  return out;
}

/** 답하기 — 하루 한 번. 돌려주는 것: { ok, answer, e, streak, right, best } 또는 { already } */
function answer(save, key, pick) {
  const s = state(save);
  if (s.day === key) return { already: true };
  const q = questionFor(key);
  const i = Number(pick);
  if (!Number.isInteger(i) || i < 0 || i >= q.choices.length) return { bad: true };
  const ok = i === q.answer;
  const prev = liveStreak(save, key);
  s.day = key;
  s.pick = i;
  s.ok = ok;
  if (ok) {
    s.right = (s.right || 0) + 1;
    s.streak = prev + 1;
    s.last = key;
    s.best = Math.max(s.best || 0, s.streak);
  } else s.streak = 0;
  s.log = [...s.log.filter((x) => x.d !== key), { d: key, pick: i, ok }].slice(-LOG_DAYS - 1);
  return { ok, tier: q.tier, answer: q.answer, e: q.e, streak: s.streak, right: s.right || 0, best: s.best || 0 };
}

module.exports = { BANK, TIERS, TIER_NAME, questionFor, view, answer, liveStreak, dayNum, keyOf };
