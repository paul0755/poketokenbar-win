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
 * ⏱ 제한 시간 — 문제는 "열기"(첫 문제 · ▶ 고)를 눌러야 보이고, 연 때부터 LIMIT 초 안에 답해야 한다. 넘기면 틀린 것.
 * 시계는 main 이 잰다(open.at) — 창을 닫았다 열거나 앱을 껐다 켜도 그대로 간다. 서버는 보기 번호만 받으므로
 * 시간 초과는 틀린 보기 하나를 골라 둔 것으로 보내고, 화면에는 to(초과한 문제 자리)로 ⏰ 를 보인다.
 *
 * 📅 주말(토 · 일)은 쉰다 — 문제를 열 수 없다. 연속 기록은 평일로 센다(금 → 월도 이어진 것, prevDay).
 *
 * 🛡 방어권 — 서버 지갑에 있다(코인으로 산다). 틀리면(시간 초과도) 그 자리에서 쓸지 고른다(pend).
 * 쓰면 그 문제를 넘기고 다음 문제로 — 판돈은 맞힌 문제 수만큼(올클리어는 아니다). 하루 한 번(sh = 쓴 자리).
 * 마지막 문제에서 쓰면 쌓은 판돈을 지키고 끝난다. 서버에는 { picks, shield: sh } 로 보내 서버가 하나를 뺀다.
 *
 * save.quiz = {
 *   day, picks[](그날 고른 보기들), stage(맞힌 문제 수), done, result("stop" | "clear" | "fail"), got(그날 받은 보상 글), paid(서버에서 코인을 받았나),
 *   open{ k, at }(연 문제와 연 때), to(시간을 넘긴 문제 자리 — 없으면 null),
 *   pend(틀려서 🛡 방어권을 쓸지 고르는 중), sh(방어권을 쓴 문제 자리 — 없으면 null), shields(지갑의 방어권 수 — 화면용으로 받아 둔 것),
 *   right(맞힌 문제 수 누적), streak(첫 문제를 맞힌 연속 일수), best, last(첫 문제를 맞힌 마지막 날), log[{ d, picks, result }],
 *   hist{ "YYYY-MM-DD": { n(맞힌 문제 수), r(result), p(picks), t(시간 초과 자리), s(방어권 자리) } } — 🌱 잔디 · 그날 문제 다시 보기. 1년 남짓만 둔다
 * }
 */
const BANK = require("./quiz.json");

const TIERS = ["easy", "mid", "hard"];
const TIER_NAME = { easy: "쉬움", mid: "보통", hard: "어려움" };
const EPOCH = Date.UTC(2024, 0, 1);
const LOG_DAYS = 7; // 지난 문제 다시 보기
const HIST_DAYS = 371; // 🌱 잔디 — 53주
const LIMIT = { easy: 15, mid: 15, hard: 15 }; // ⏱ 문제를 연 뒤 답할 시간(초) — 난이도마다 따로 줄 수 있다
const GRACE = 3000; // 화면 → main 이 늦게 닿는 몫(ms)

const dayNum = (key) => {
  const [y, m, d] = String(key).split("-").map(Number);
  return Math.round((Date.UTC(y, m - 1, d) - EPOCH) / 864e5);
};
const keyOf = (n) => new Date(EPOCH + n * 864e5).toISOString().slice(0, 10);
const mod = (a, n) => ((a % n) + n) % n;
/** 📅 쉬는 날 — 토 · 일(EPOCH 2024-01-01 은 월요일) */
const isOff = (key) => mod(dayNum(key), 7) >= 5;
/** 바로 앞 퀴즈 날(평일) — 월요일이면 금요일 */
function prevDay(key) {
  let n = dayNum(key) - 1;
  while (mod(n, 7) >= 5) n--;
  return keyOf(n);
}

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
  if (s.day !== key || !Array.isArray(s.picks)) Object.assign(s, { day: key, picks: [], stage: 0, done: false, result: null, got: [], paid: false, open: null, to: null, pend: false, sh: null });
  return s;
}

/** 지금 이어지고 있는 연속 기록(첫 문제를 맞힌 날) — 바로 앞 평일에도 오늘도 못 맞혔으면 끊긴 것. 주말은 건너뛴다 */
function liveStreak(save, key) {
  const s = save.quiz || {};
  if (!s.last || !s.streak) return 0;
  return s.last >= prevDay(key) ? s.streak : 0;
}

/** 🛡 방어권을 쓴 판은 그 자리 하나만큼 맞힌 수보다 앞서 간다 */
const ahead = (s) => (s.sh != null ? 1 : 0);

/** 판돈 — 몇 문제째까지 맞혔을 때 받는 사탕(누적이 아니라 그 자리의 총액) */
const potAt = (pots, stage) => (stage > 0 ? pots[stage - 1] : 0);

/**
 * 지난 날 스톱도 고도 안 하고 남겨 둔 판 — 받은 것으로 친다(앱을 끄고 자정이 지났을 때).
 * 돌려주는 것: 받을 판돈이 있으면 { day, stage } 아니면 null
 */
function settle(save, key) {
  const s = save.quiz;
  if (!s || !Array.isArray(s.picks) || !s.day || s.day === key || s.done) return null;
  if (s.pend) { lose(s, s.picks.length - 1); return null; } // 🛡 쓸지 안 고른 채 날이 지났다 — 틀린 것으로
  if (!(s.stage > 0)) return null;
  s.done = true;
  s.result = "stop";
  logDay(s);
  return { day: s.day, stage: s.stage };
}

function logDay(s) {
  s.log = [...s.log.filter((x) => x.d !== s.day), { d: s.day, picks: s.picks.slice(), result: s.result }].slice(-LOG_DAYS - 1);
  if (!s.hist || typeof s.hist !== "object" || Array.isArray(s.hist)) s.hist = {};
  s.hist[s.day] = { n: s.stage || 0, r: s.result, p: s.picks.slice(), ...(s.to != null ? { t: s.to } : {}), ...(s.sh != null ? { s: s.sh } : {}) };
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
  const to = m && Number.isInteger(m.t) ? m.t : -1;
  const sh = m && Number.isInteger(m.s) ? m.s : -1;
  return {
    day, result: m ? m.r || null : null, off: isOff(day) && !m,
    qs: dayQuestions(day).map((p, k) => ({ tierName: p.tierName, cat: p.cat, q: p.q, a: p.choices[p.answer], e: p.e, mine: k === to ? "⏰ 시간 초과" : k < picks.length ? p.choices[picks[k]] : null, ok: k < picks.length ? picks[k] === p.answer : null, shield: k === sh })),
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
  const off = isOff(key) && !s.picks.length; // 📅 주말 — 0.37.0 까지 주말에 시작한 판은 그대로 끝낸다
  const qs = dayQuestions(key);
  let hit = 0; // 그 자리까지 맞힌 수
  const steps = qs.map((q, k) => {
    // 판돈 — 그 문제를 맞히면 받는 자리. 🛡 방어권으로 넘긴 문제가 있으면 한 칸씩 밀린다(맞힌 수만큼)
    const right = k < s.picks.length && s.picks[k] === q.answer;
    if (right) hit++;
    // 푼 문제 — 맞혔으면 받은 자리, 틀렸으면 맞혔을 때 받았을 자리
    const pot = k < s.picks.length ? pots[right ? hit - 1 : hit] : pots[(s.stage || 0) + (k - s.picks.length)];
    const base = { tier: q.tier, tierName: q.tierName, cat: q.cat, pot, limit: LIMIT[q.tier] };
    if (k < s.picks.length) return { ...base, q: q.q, choices: q.choices, pick: s.picks[k], answer: q.answer, ok: s.picks[k] === q.answer, e: q.e, timeout: s.to === k, shield: s.sh === k };
    if (off) return base;
    if (k === s.picks.length && !s.done && !s.pend) {
      // 아직 안 연 문제는 글도 보내지 않는다 — 열어야 ⏱ 시계가 돈다
      if (!(s.open && s.open.k === k)) return { ...base, now: true, closed: true };
      return { ...base, q: q.q, choices: q.choices, now: true, until: s.open.at + LIMIT[q.tier] * 1000 };
    }
    if (s.done) return { ...base, q: q.q, choices: q.choices, answer: q.answer, e: q.e, rest: true }; // 판이 끝났으니 못 푼 문제도 정답 · 해설까지
    return base;
  });
  const out = {
    day: key, steps, stage: s.stage, done: Boolean(s.done), result: s.result, pot: potAt(pots, s.stage), got: s.got || [],
    off, pend: Boolean(s.pend), sh: s.sh != null ? s.sh : null, shields: (save.quiz || {}).shields || 0, last: s.picks.length >= TIERS.length,
    right: (save.quiz || {}).right || 0, streak: liveStreak(save, key), best: (save.quiz || {}).best || 0,
  };
  // 지난 7일 — 날이 지났으니 정답을 보여 준다. 내가 고른 것이 있으면 같이
  const n = dayNum(key);
  const h = histOf(save);
  out.past = [];
  for (let d = 1; d <= LOG_DAYS; d++) {
    const k = keyOf(n - d);
    if (!isOff(k) || h[k]) out.past.push(pastDay(k, h[k])); // 📅 주말은 푼 날만
  }
  // 🌱 잔디 — [날, 맞힌 문제 수, 결과]. 오늘은 푸는 중이면 "now"
  out.grass = Object.entries(h).filter(([d]) => n - dayNum(d) >= 1 && n - dayNum(d) <= HIST_DAYS).map(([d, v]) => [d, v.n || 0, v.r || null]);
  if (s.picks.length) out.grass.push([key, s.stage || 0, s.done ? s.result : "now"]);
  return out;
}

/** ⏱ 지금 문제를 연 때부터 답할 수 있는 마지막 때(ms) — 안 열었으면 null */
function deadline(s) {
  const k = s && Array.isArray(s.picks) ? s.picks.length : -1;
  if (!s || s.done || !s.open || s.open.k !== k || k >= TIERS.length) return null;
  return s.open.at + LIMIT[TIERS[k]] * 1000;
}

/** 지금 문제 열기(첫 문제 · ▶ 고) — 이미 열었으면 시계를 다시 돌리지 않는다. 돌려주는 것: { k } · { already } · { bad } */
function open(save, key, now = Date.now()) {
  if (isOff(key) && !(save.quiz && save.quiz.day === key && (save.quiz.picks || []).length)) return { off: true };
  const s = state(save, key);
  if (s.done) return { already: true };
  const k = s.picks.length;
  if (s.pend || k > s.stage + ahead(s) || k >= TIERS.length) return { bad: true };
  if (!(s.open && s.open.k === k)) s.open = { k, at: now };
  return { k };
}

/** 틀림 · 시간 초과로 판을 끝낸다 */
function lose(s, k) {
  s.done = true;
  s.result = "fail";
  s.open = null;
  s.pend = false;
  if (k === 0) s.streak = 0;
  logDay(s);
}

/** 틀렸다 — 🛡 방어권이 있고 오늘 아직 안 썼으면 쓸지 고르게(pend), 아니면 끝 */
function missed(s, k, shields) {
  s.open = null;
  if (k === 0) s.streak = 0;
  if (s.sh == null && shields > 0) { s.pend = true; return; }
  lose(s, k);
}

/**
 * ⏱ 열어 둔 문제의 시간이 지났으면 틀린 것으로 끝낸다(앱을 껐다 켰을 때 · 화면이 못 알렸을 때). 날짜는 안 가린다.
 * 돌려주는 것: 끝냈으면 { k, stage } 아니면 null
 */
function expire(save, now = Date.now(), shields = 0) {
  const s = save.quiz;
  const end = deadline(s);
  if (end == null || now <= end + GRACE) return null;
  const k = s.picks.length;
  const q = questionFor(s.day, k);
  s.picks.push((q.answer + 1) % q.choices.length); // 서버는 보기 번호만 받는다 — 틀린 보기로
  s.to = k;
  missed(s, k, shields);
  return { k, stage: s.stage, pend: Boolean(s.pend) };
}

/**
 * 🛡 틀린 뒤 — 방어권을 쓸지(use) 말지. 쓰면 그 문제를 넘기고 다음 문제로(마지막 문제였으면 쌓은 판돈을 받고 끝).
 * 돌려주는 것: { used, done, result, stage } · { bad }
 */
function shield(save, key, use) {
  const s = state(save, key);
  if (!s.pend || s.done) return { bad: true };
  const k = s.picks.length - 1;
  if (!use) { lose(s, k); return { used: false, done: true, result: s.result, stage: s.stage }; }
  s.pend = false;
  s.sh = k;
  if (s.picks.length >= TIERS.length) {
    s.done = true;
    s.result = s.stage > 0 ? "stop" : "fail";
    logDay(s);
  }
  return { used: true, done: Boolean(s.done), result: s.result, stage: s.stage };
}

/**
 * 지금 문제에 답하기. pick 이 null 이면 "시간 다 됐다"(화면 시계). 돌려주는 것:
 *   { ok, k, tier, first(첫 문제를 맞혀 연속 기록이 올랐나), streak, stage, done, result, lost(틀려서 잃은 판돈 자리), timeout }
 *   또는 { already } · { bad } · { closed }(안 연 문제) · { early }(시간이 아직 남았는데 null)
 */
function answer(save, key, pick, now = Date.now(), shields = 0) {
  const s = state(save, key);
  if (s.done) return { already: true };
  const k = s.picks.length;
  if (s.pend || k > s.stage + ahead(s)) return { bad: true }; // 맞힌 뒤에만 다음으로 — 생길 일은 없다
  const end = deadline(s);
  if (end == null) return { closed: true };
  const q = questionFor(key, k);
  const late = pick == null ? now >= end - GRACE : now > end + GRACE;
  if (pick == null && !late) return { early: true };
  if (late) {
    expire(save, end + GRACE + 1, shields);
    return { ok: false, k, tier: q.tier, first: false, streak: s.streak || 0, stage: s.stage, done: Boolean(s.done), result: s.result, lost: s.stage, timeout: true, pend: Boolean(s.pend) };
  }
  const i = Number(pick);
  if (!Number.isInteger(i) || i < 0 || i >= q.choices.length) return { bad: true };
  const ok = i === q.answer;
  s.picks.push(i);
  s.open = null;
  let first = false;
  if (ok) {
    s.stage = (s.stage || 0) + 1; // 맞힌 문제 수 — 🛡 방어권으로 넘긴 문제가 있으면 자리(k + 1)보다 하나 적다
    s.right = (s.right || 0) + 1;
    if (k === 0) {
      first = true;
      s.streak = liveStreak(save, key) + 1;
      s.last = key;
      s.best = Math.max(s.best || 0, s.streak);
    }
    if (s.stage >= TIERS.length) { s.done = true; s.result = "clear"; }
    else if (s.picks.length >= TIERS.length) { s.done = true; s.result = "stop"; } // 🛡 방어권으로 끝까지 — 맞힌 수만큼
    if (s.done) logDay(s);
  } else missed(s, k, shields);
  return { ok, k, tier: q.tier, first, streak: s.streak || 0, stage: s.stage, done: Boolean(s.done), result: s.result, lost: ok ? 0 : s.stage, pend: Boolean(s.pend) };
}

/** 🛑 스톱 — 맞힌 데까지 받고 끝낸다. 돌려주는 것: { stage } 또는 { bad } */
function stop(save, key) {
  const s = state(save, key);
  if (s.done || s.pend || !(s.stage > 0) || s.picks.length !== s.stage + ahead(s)) return { bad: true };
  if (s.open && s.open.k === s.picks.length) return { opened: true }; // 다음 문제를 보고 나서 멈출 수는 없다
  s.done = true;
  s.result = "stop";
  logDay(s);
  return { stage: s.stage };
}

module.exports = { BANK, TIERS, TIER_NAME, HIST_DAYS, LIMIT, GRACE, questionFor, dayQuestions, view, dayView, open, expire, answer, shield, stop, settle, liveStreak, potAt, dayNum, keyOf, isOff, prevDay };
