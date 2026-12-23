/**
 * 코인 지갑 — 몰에서 쓰는 화폐(🪙). 지갑 번호 하나에 Durable Object 하나.
 *
 * 사탕은 각자 PC 세이브에 있어서 고치면 그만이다. 코인은 처음부터 서버가 잔액을 들고 있다 —
 * 가짜로 결제하거나 같은 코인을 두 번 쓸 수 없다. 그래서 코인은 서버가 확인할 수 있는
 * 일로만 생긴다:
 *
 *   출석           CHECKIN        하루 한 번 (그 사람 PC 의 날짜, 서버 시각 ±36시간 안)
 *   사탕 환전      EXCHANGE_RATE  🍬1 → 🪙5, 하루 EXCHANGE_MAX 번까지. 사탕은 서버가 확인할 수
 *                                 없어서(세이브에 있다) 하루 한도로 묶는다
 *   상점에 팔기    shopPrice      인기 없는 아이를 상점이 사 준다(박스 정리). 값은 서버가 센다.
 *                                 포켓몬도 세이브에 있어서 가짜를 팔 수 있다 — 하루 SELL_MAX 마리,
 *                                 🪙SELL_COINS 까지로 묶는다. 값을 낮게 둔 것도 그래서다 — 좋은 아이는
 *                                 몰에서 사람에게 파는 게 이득이어야 몰이 돈다
 *   몰 판매 대금 · 길드 주간 보상  — 길드 객체가 credit 으로 넣는다(아래)
 *   개발 퀴즈      QUIZ_COINS     하루 한 판(스톱 앤 고). 고른 보기를 받아 서버가 채점한다 — 문제는 앱과 같은
 *                                 src/main/quiz.js · quiz.json 으로 날짜에서 고른다. 다 맞힌 데까지의 판돈, 하나라도
 *                                 틀리면 0. 첫 문제를 QUIZ_STREAK 일 연속 맞힐 때마다 QUIZ_STREAK_COINS 더
 *                                 (0.38.0 부터 주말은 쉰다 — 연속은 평일로 센다. 금 → 월도 이어진 것)
 *                                 🛡 방어권(QUIZ_SHIELD_COINS 에 하나, QUIZ_SHIELD_MAX 개까지) — 틀린 문제 하나를 넘기고
 *                                 다음 문제로. 그 판의 판돈은 맞힌 문제 수만큼, 올클리어는 아니다. 하루 한 번
 *
 * ── 코인 → 사탕 (candy) ──
 * 사탕 환전의 반대. 🪙CANDY_COINS 에 🍬1, 하루 CANDY_MAX 개까지. 사탕 → 코인(🍬1 → 🪙5)보다
 * 훨씬 비싸서 오가며 불릴 수 없다. 사탕은 앱이 세이브에 더한다 — 서버는 코인만 뺀다.
 *
 * ── 코인 꾸미기 (buy) ──
 * 코인이 빠져나가는 곳. 코인으로만 사는 배경·가구(src/main/deco.json — 앱과 같은 파일)를 산다.
 * 값은 서버가 카탈로그에서 정하고, 산 것은 지갑에 적어 둔다(deco). 사탕 가구는 세이브에만
 * 있어서 고치면 생기지만, 코인 꾸미기는 길드 객체가 지갑의 산 목록과 맞춰 보고 안 산 것은
 * 길드 방에서 지운다(guild.js). 되팔기 · 선물은 없다 — 쓴 코인은 그대로 사라진다.
 *
 * ── 전설의 조각 (레이드 · raid.js) ──
 * 길드 레이드에서 보스를 쓰러뜨리면 그 전설의 조각이 들어온다(shard — 길드 객체만 부른다). 같은 전설의
 * 조각 SHARD_NEED 개면 그 전설을 받는다(redeem — 앱이 박스에 넣는다). 보스가 매주 바뀌어서 같은 조각은
 * 잘 모이지 않는다 — 다른 전설의 조각 SWAP_RATE 개를 원하는 전설의 조각 1개로 바꾼다(swap).
 * 조각도 한 주에 한 길드에서만 받는다(raidWeeks, 주간 코인 보상과 같다). rid 로 같은 보상을 두 번 받지 않는다.
 *
 * ── 계정 없이 ──
 * 만들 때 지갑 번호와 열쇠를 한 번 준다. 서버에는 열쇠의 해시만 둔다. 열쇠를 잃으면 지갑도
 * 잃는다(앱은 세이브에 두고, 세이브 백업에 같이 들어간다).
 *
 * ── 부계정으로 코인 모으기 막기 ──
 * 계정이 없으니 지갑은 몇 개든 만들 수 있다. 지갑마다 코인이 생기고 그걸 몰에서 한 지갑으로
 * 몰아줄 수 있으면 경제가 무너진다. 그래서
 *   - 처음 지원금이 없다. 지갑을 만드는 것만으로는 코인이 생기지 않는다
 *   - 같은 인터넷 주소(IP)에서는 하루 GATE_PER_DAY 개까지만 만든다. 같은 사무실 동료가 같은
 *     주소를 쓸 수 있어 넉넉히 잡았다. 주소는 저장하지 않고 해시로만 센다(gate)
 *   - 새 지갑은 BUY_WAIT_MS 가 지나야 몰에서 살 수 있다(market.js). 파는 건 바로 된다
 * 완전히 막을 수는 없다 — 몰이 길드 안에서만 돌아서, 길드장이 낯선 길드원을 내보낼 수 있다.
 *
 * ── 길드 주간 보상은 주마다 길드 하나에서만 ──
 * 서버는 같은 사람인지 모른다(계정이 없다). 세이브를 하나 더 쓰거나 서버를 직접 부르면 같은 지갑으로
 * 여러 길드에 들어가 길드마다 주간 보상(1위 · 칭호 · 공동 목표)을 받을 수 있었다. 그래서 지갑이
 * 주마다 "그 주 보상을 준 길드"를 적어 두고(guildWeeks), 같은 주 보상을 다른 길드가 넣으려 하면
 * 409 로 거절한다. 같은 길드는 그 주에 여러 번(1위 + 칭호 + 목표) 넣을 수 있다.
 * 묶을 때가 아니라 넣을 때 본다 — 묶을 때만 보면, 길드 A 에 묶고 보상을 받은 뒤 B 로 옮겨 또 받는다.
 * 앱을 그대로 쓰는 사람은 한 번에 한 길드라 걸리지 않는다(길드를 나가면 그 길드의 내 기록도 지워진다).
 *
 * ── 주소 (walletRoute) ──
 *   POST /wallet                          만들기            → { walletId, key, balance }
 *   POST /wallet/w0123456789ab            보기   { key }    → { balance, checkin, exLeft, log }
 *   POST /wallet/w0123456789ab/checkin    출석   { key, day }
 *   POST /wallet/w0123456789ab/exchange   환전   { key, day, n }
 *   POST /wallet/w0123456789ab/sell       상점에 팔기 { key, day, mon: { line, grown, shiny } }
 *   POST /wallet/w0123456789ab/buy        코인 꾸미기 사기 { key, item }  → { ...보기, item }
 *   POST /wallet/w0123456789ab/candy      코인 → 사탕 { key, day, n }    → { ...보기, got, paid }
 *   POST /wallet/w0123456789ab/redeem     조각으로 전설 받기 { key, line } → { ...보기, line }
 *   POST /wallet/w0123456789ab/swap       조각 바꾸기 { key, from, to }   → { ...보기 }
 *   POST /wallet/w0123456789ab/quiz       개발 퀴즈 { key, day, picks[], shield(방어권을 쓴 문제 자리 · 없으면 -1) }
 *                                                                   → { ...보기, got, bonus, streak, shieldUsed }
 *   POST /wallet/w0123456789ab/shield     🛡 퀴즈 방어권 사기 { key }   → { ...보기, paid }
 *
 * debit · credit 은 밖에서 부를 수 없다 — walletRoute 가 넘기지 않고, 길드 객체(몰·주간 보상)만
 * 지갑 객체를 직접 부른다. debit 은 그래도 열쇠를 본다(사는 사람이 열쇠를 넘겨야 빠진다).
 */

import LINES from "../../src/main/lines.json" with { type: "json" };
import DECO from "../../src/main/deco.json" with { type: "json" };
import QUIZ from "../../src/main/quiz.js"; // 🧠 개발 퀴즈 — 앱과 같은 문제 고르기(채점)

/** 코인 꾸미기 카탈로그 — id → { name, coins } (배경·가구 id 는 겹치지 않는다) */
export const DECO_ITEMS = new Map([...DECO.themes, ...DECO.furni].map((d) => [d.id, d]));
export const DECO_THEMES = new Set(DECO.themes.map((d) => d.id));
/** 조각이 될 수 있는 라인 — 전설 · 환상. 레이드 보스(raid.js BOSSES)와 같은 목록이라 noRaid 는 뺀다 */
const LEGEND_LINES = new Set(LINES.map((l, i) => (l.single && l.legendary && !l.noRaid ? i : -1)).filter((i) => i >= 0));
export const SHARD_NEED = 5;
export const SWAP_RATE = 2;

export const GATE_PER_DAY = 5;
export const BUY_WAIT_MS = 86_400_000; // 하루
const GATE_SALT = "poketokenbar-wallet-gate"; // 주소를 그대로 두지 않으려는 것 — 비밀은 아니다
export const SELL_MAX = 10;
export const SELL_COINS = 100;
// 앱 pokemon.js 의 STAGES · RARITY 와 같아야 한다(값이 같게 보인다)
const STAGE_AT = [0, 5_000_000, 80_000_000, 400_000_000, 1_500_000_000];
// 2단 진화 라인(가디 → 윈디)은 3차 칸이 없고 9억이면 마스터 — 앱 pokemon.js stagesOf 와 같다(0.14.4)
const STAGE_AT_TWO = [0, 5_000_000, 80_000_000, 900_000_000, 900_000_000];
const isTwoStage = (L) => Boolean(L && !L.single && L.ids[1] !== L.ids[2] && L.ids[2] === L.ids[3] && L.ids[3] === L.ids[4]);
const STAGE_MUL = [0, 1, 1.5, 2, 3];
const STAR_COINS = [[30, 8], [45, 5], [90, 3], [150, 2], [Infinity, 1]]; // 포획률 이하 → 코인

/** 상점이 사 주는 값 — 희귀도 × 진화 단계 × 이로치. 전설은 기본 15 */
export function shopPrice(mon) {
  const L = LINES[mon.line];
  if (!L || !Number.isFinite(mon.grown) || mon.grown < STAGE_AT[1]) return 0; // 알은 안 산다
  const at = isTwoStage(L) ? STAGE_AT_TWO : STAGE_AT;
  let st = 0;
  for (let i = 0; i < at.length; i++) if (mon.grown >= at[i]) st = i;
  const base = L.single && L.legendary ? 15 : STAR_COINS.find(([max]) => (L.captureRate ?? 45) <= max)[1];
  return Math.max(1, Math.round(base * STAGE_MUL[st] * (mon.shiny ? 3 : 1)));
}
export const CHECKIN = 10;
export const EXCHANGE_RATE = 5;
export const EXCHANGE_MAX = 5;
export const CANDY_COINS = 20; // 코인 → 사탕 — 사탕 하나 값
export const CANDY_MAX = 5; // 하루 사탕 몇 개까지
export const QUIZ_COINS = [10, 25, 60]; // 🧠 개발 퀴즈 — 1 · 2 · 3문제째까지 맞히고 끝냈을 때(그 자리의 총액)
export const QUIZ_STREAK = 5; // 첫 문제를 이만큼 연속(평일)으로 맞힐 때마다 — 0.37.0 까지 7일
export const QUIZ_SHIELD_COINS = 15; // 🛡 퀴즈 방어권 하나
export const QUIZ_SHIELD_MAX = 5; // 모아 둘 수 있는 방어권
export const QUIZ_STREAK_COINS = 30;
const LOG_KEEP = 30;

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json; charset=utf-8" } });
const fail = (reason, status = 400) => json({ ok: false, reason }, status);

async function sha256(s) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
const randomHex = (n) => [...crypto.getRandomValues(new Uint8Array(n))].map((b) => b.toString(16).padStart(2, "0")).join("");

export const WALLET_ID = /^w[0-9a-f]{12}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
/** 그 사람 PC 의 날짜가 말이 되나 — 서버 시각에서 ±36시간(시간대 차이) 안 */
const sane = (day) => DAY.test(day) && Math.abs(Date.parse(day + "T12:00:00Z") - Date.now()) < 36 * 3_600_000;
const memo = (s) => String(s ?? "").replace(/[\u0000-\u001f]/g, "").slice(0, 40);
const GUILD_WEEKS_KEEP = 26; // 주간 보상을 준 길드를 기억하는 주 — 길드의 주간 기록과 같다

export class Wallet {
  constructor(state) {
    this.store = state.storage;
  }

  view(w) {
    return {
      ok: true,
      balance: w.balance,
      created: w.created,
      canBuyAt: w.created + BUY_WAIT_MS, // 새 지갑은 이때부터 몰에서 살 수 있다
      checkin: w.checkin || "",
      exDay: w.ex.day,
      exLeft: EXCHANGE_MAX - w.ex.n,
      sellDay: (w.sell || {}).day || "",
      sellLeft: SELL_MAX - ((w.sell || {}).n || 0),
      sellCoinsLeft: SELL_COINS - ((w.sell || {}).coins || 0),
      deco: w.deco || [], // 산 코인 꾸미기
      cbDay: (w.cb || {}).day || "",
      cbLeft: CANDY_MAX - ((w.cb || {}).n || 0), // 코인 → 사탕 오늘 남은 개수
      candyCoins: CANDY_COINS,
      shards: w.shards || {}, // 전설의 조각 { 라인: 개수 }
      quizShield: w.quizShield || 0, // 🛡 퀴즈 방어권
      quizShieldCoins: QUIZ_SHIELD_COINS,
      quizShieldMax: QUIZ_SHIELD_MAX,
      shardNeed: SHARD_NEED,
      swapRate: SWAP_RATE,
      log: w.log.slice(-LOG_KEEP).reverse(),
    };
  }

  async save(w, delta, why) {
    w.log.push({ at: Date.now(), d: delta, memo: memo(why), bal: w.balance });
    if (w.log.length > LOG_KEEP * 2) w.log = w.log.slice(-LOG_KEEP);
    await this.store.put("w", w);
  }

  async fetch(request) {
    const action = new URL(request.url).pathname.slice(1);
    let body;
    try {
      body = await request.json();
    } catch {
      return fail("잘못된 요청입니다");
    }
    if (action === "gate") {
      const n = (await this.store.get("n")) || 0;
      if (n >= GATE_PER_DAY) return fail(`이 인터넷 주소에서는 오늘 지갑을 ${GATE_PER_DAY}개까지 만들 수 있습니다. 내일 다시 시도해 주세요`, 429);
      await this.store.put("n", n + 1);
      return json({ ok: true, n: n + 1 });
    }

    let w = await this.store.get("w");

    if (action === "create") {
      if (w) return fail("이미 있는 지갑", 409);
      const key = randomHex(16);
      w = { id: body.id, keyHash: await sha256(key), balance: 0, created: Date.now(), checkin: "", ex: { day: "", n: 0 }, log: [] };
      await this.save(w, 0, "지갑 만듦");
      return json({ ok: true, walletId: body.id, key, balance: w.balance, created: w.created });
    }
    if (!w) return fail("없는 지갑입니다", 404);

    // 길드 객체만 부른다 — 판매 대금 · 주간 보상. 주간 보상은 guild · week 를 같이 보낸다
    if (action === "credit") {
      const n = Number(body.amount);
      if (!Number.isSafeInteger(n) || n <= 0 || n > 1_000_000) return fail("금액이 맞지 않습니다");
      if (body.guild && body.week) {
        const guild = String(body.guild).slice(0, 8);
        const week = String(body.week).slice(0, 10);
        w.guildWeeks = w.guildWeeks || {};
        const paidBy = w.guildWeeks[week];
        if (paidBy && paidBy !== guild) return fail("이 지갑은 그 주 길드 보상을 이미 다른 길드에서 받았습니다", 409);
        w.guildWeeks[week] = guild;
        const weeks = Object.keys(w.guildWeeks).sort();
        for (const k of weeks.slice(0, Math.max(0, weeks.length - GUILD_WEEKS_KEEP))) delete w.guildWeeks[k];
      }
      w.balance += n;
      await this.save(w, n, body.memo);
      return json({ ok: true, balance: w.balance });
    }

    // 길드 객체만 부른다 — 레이드 조각. 한 주에 한 길드, 같은 보상(rid)은 한 번만
    if (action === "shard") {
      const line = Number(body.line);
      const n = Number(body.n);
      if (!LEGEND_LINES.has(line) || !Number.isInteger(n) || n < 1 || n > 10) return fail("조각이 맞지 않습니다");
      const guild = String(body.guild || "").slice(0, 8);
      const week = String(body.week || "").slice(0, 10);
      const rid = String(body.rid || "").slice(0, 40);
      w.shardGot = w.shardGot || [];
      if (rid && w.shardGot.includes(rid)) return json({ ok: true, dup: true });
      w.raidWeeks = w.raidWeeks || {};
      if (w.raidWeeks[week] && w.raidWeeks[week] !== guild) return fail("이 지갑은 그 주 레이드 조각을 이미 다른 길드에서 받았습니다", 409);
      w.raidWeeks[week] = guild;
      const weeks = Object.keys(w.raidWeeks).sort();
      for (const k of weeks.slice(0, Math.max(0, weeks.length - GUILD_WEEKS_KEEP))) delete w.raidWeeks[k];
      if (rid) w.shardGot = [...w.shardGot, rid].slice(-60);
      w.shards = w.shards || {};
      w.shards[line] = (w.shards[line] || 0) + n;
      await this.save(w, 0, `레이드 조각 ${n}개 (${LINES[line].names[1]})`);
      return json({ ok: true, shards: w.shards });
    }

    if (typeof body.key !== "string" || w.keyHash !== (await sha256(body.key))) return fail("지갑 열쇠가 맞지 않습니다", 403);

    if (action === "redeem") {
      const line = Number(body.line);
      if (!LEGEND_LINES.has(line)) return fail("전설의 조각이 아닙니다");
      w.shards = w.shards || {};
      const have = w.shards[line] || 0;
      if (have < SHARD_NEED) return fail(`조각이 모자랍니다 (${have} / ${SHARD_NEED})`, 402);
      w.shards[line] = have - SHARD_NEED;
      if (!w.shards[line]) delete w.shards[line];
      await this.save(w, 0, `조각으로 전설 받기 (${LINES[line].names[1]})`);
      return json({ ...this.view(w), line });
    }

    if (action === "swap") {
      const from = Number(body.from);
      const to = Number(body.to);
      if (!LEGEND_LINES.has(from) || !LEGEND_LINES.has(to) || from === to) return fail("바꿀 조각을 골라 주세요");
      w.shards = w.shards || {};
      if ((w.shards[from] || 0) < SWAP_RATE) return fail(`조각이 모자랍니다 (${SWAP_RATE}개가 1개가 됩니다)`, 402);
      w.shards[from] -= SWAP_RATE;
      if (!w.shards[from]) delete w.shards[from];
      w.shards[to] = (w.shards[to] || 0) + 1;
      await this.save(w, 0, `조각 바꾸기 (${LINES[from].names[1]} ${SWAP_RATE} → ${LINES[to].names[1]} 1)`);
      return json(this.view(w));
    }

    if (action === "view") return json(this.view(w));

    if (action === "checkin") {
      if (!sane(body.day)) return fail("날짜가 맞지 않습니다. PC 시계를 확인해 주세요");
      if (w.checkin === body.day) return fail("오늘 출석 코인은 이미 받았습니다");
      if (w.checkin && body.day < w.checkin) return fail("날짜가 맞지 않습니다");
      w.checkin = body.day;
      w.balance += CHECKIN;
      await this.save(w, CHECKIN, "출석");
      return json({ ...this.view(w), got: CHECKIN });
    }

    if (action === "quiz") {
      // 🧠 개발 퀴즈 — 그날 판을 끝냈을 때(스톱 · 올클리어 · 틀림) 한 번. 같은 날 다시 오면 그때 준 것을 그대로 돌려준다
      if (!sane(body.day)) return fail("날짜가 맞지 않습니다. PC 시계를 확인해 주세요");
      const picks = body.picks;
      if (!Array.isArray(picks) || picks.length < 1 || picks.length > QUIZ_COINS.length || !picks.every((p) => Number.isInteger(p) && p >= 0 && p < 4)) return fail("잘못된 답입니다");
      const q = w.quiz || {};
      if (q.day === body.day) return json({ ...this.view(w), got: q.got || 0, bonus: q.bonus || 0, streak: q.streak || 0, again: true });
      if (q.day && body.day < q.day) return fail("날짜가 맞지 않습니다");
      const ok = picks.map((p, k) => p === QUIZ.questionFor(body.day, k).answer);
      const last = picks.length - 1;
      const sh = Number.isInteger(body.shield) && body.shield >= 0 && body.shield <= last ? body.shield : -1;
      // 틀린 문제 다음으로는 갈 수 없다 — 🛡 방어권을 쓴 자리만 넘어갈 수 있다. 그 밖에 틀린 게 마지막이 아니면 잘못 온 것
      if (ok.slice(0, -1).some((x, k) => !x && k !== sh)) return fail("잘못된 답입니다");
      // 방어권 — 그 자리를 틀렸고 지갑에 하나 있어야 쓴다. 없으면(앱이 잘못 셌다) 거기서 틀린 것으로 끝
      const shieldUsed = sh >= 0 && !ok[sh] && (w.quizShield || 0) > 0;
      const right = ok.filter(Boolean).length;
      const failed = (!ok[last] && last !== sh) || (sh >= 0 && !ok[sh] && !shieldUsed);
      const all = right === picks.length;
      const got = failed || !right ? 0 : QUIZ_COINS[right - 1];
      if (shieldUsed) w.quizShield -= 1;
      let streak = 0;
      // 연속 — 지난번 첫 문제를 맞힌 날이 바로 앞 평일(또는 그 뒤 주말 — 0.37.0 까지는 주말에도 풀었다)이면 이어진다
      if (ok[0]) streak = q.first && q.first < body.day && q.first >= QUIZ.prevDay(body.day) ? (q.streak || 0) + 1 : 1;
      const bonus = ok[0] && streak % QUIZ_STREAK === 0 ? QUIZ_STREAK_COINS : 0;
      w.quiz = { day: body.day, got, bonus, streak, first: ok[0] ? body.day : q.first || "" };
      w.balance += got + bonus;
      await this.save(w, got + bonus, `개발 퀴즈 ${got ? `${right}문제${shieldUsed ? " · 🛡" : ""}` : "실패"}${bonus ? ` · ${streak}일 연속` : ""}`);
      return json({ ...this.view(w), got, bonus, streak, shieldUsed, all });
    }

    if (action === "exchange") {
      const n = Number(body.n);
      if (!sane(body.day)) return fail("날짜가 맞지 않습니다. PC 시계를 확인해 주세요");
      if (!Number.isInteger(n) || n < 1 || n > EXCHANGE_MAX) return fail("환전은 한 번에 사탕 1~5개입니다");
      if (w.ex.day !== body.day) w.ex = { day: body.day, n: 0 };
      if (w.ex.n + n > EXCHANGE_MAX) return fail(`오늘 환전 한도(사탕 ${EXCHANGE_MAX}개)를 넘습니다. 남은 한도 ${EXCHANGE_MAX - w.ex.n}개`);
      w.ex.n += n;
      w.balance += n * EXCHANGE_RATE;
      await this.save(w, n * EXCHANGE_RATE, `사탕 ${n}개 환전`);
      return json({ ...this.view(w), got: n * EXCHANGE_RATE });
    }

    if (action === "shield") {
      // 🛡 퀴즈 방어권 — 코인으로 하나씩
      const have = w.quizShield || 0;
      if (have >= QUIZ_SHIELD_MAX) return fail(`방어권은 ${QUIZ_SHIELD_MAX}개까지 모아 둘 수 있습니다`, 409);
      if (w.balance < QUIZ_SHIELD_COINS) return fail(`코인이 모자랍니다 (🪙${w.balance} / 🪙${QUIZ_SHIELD_COINS})`, 402);
      w.balance -= QUIZ_SHIELD_COINS;
      w.quizShield = have + 1;
      await this.save(w, -QUIZ_SHIELD_COINS, "🛡 퀴즈 방어권");
      return json({ ...this.view(w), paid: QUIZ_SHIELD_COINS });
    }

    if (action === "candy") {
      const n = Number(body.n);
      if (!sane(body.day)) return fail("날짜가 맞지 않습니다. PC 시계를 확인해 주세요");
      if (!Number.isInteger(n) || n < 1 || n > CANDY_MAX) return fail(`사탕은 한 번에 1~${CANDY_MAX}개까지 삽니다`);
      if (!w.cb || w.cb.day !== body.day) w.cb = { day: body.day, n: 0 };
      if (w.cb.n + n > CANDY_MAX) return fail(`오늘 코인으로 살 수 있는 사탕(${CANDY_MAX}개)을 넘습니다. 남은 한도 ${CANDY_MAX - w.cb.n}개`);
      const paid = n * CANDY_COINS;
      if (w.balance < paid) return fail(`코인이 모자랍니다 (🪙${w.balance} / 🪙${paid})`, 402);
      w.cb.n += n;
      w.balance -= paid;
      await this.save(w, -paid, `사탕 ${n}개 사기`);
      return json({ ...this.view(w), got: n, paid });
    }

    if (action === "sell") {
      if (!sane(body.day)) return fail("날짜가 맞지 않습니다. PC 시계를 확인해 주세요");
      const mon = body.mon || {};
      const price = shopPrice({ line: Number(mon.line), grown: Number(mon.grown), shiny: Boolean(mon.shiny) });
      if (!price) return fail("상점에서 사지 않는 포켓몬입니다");
      if (!w.sell || w.sell.day !== body.day) w.sell = { day: body.day, n: 0, coins: 0 };
      if (w.sell.n >= SELL_MAX) return fail(`오늘은 상점에 ${SELL_MAX}마리까지 팔 수 있습니다`);
      const got = Math.min(price, SELL_COINS - w.sell.coins);
      if (got <= 0) return fail(`오늘 상점에서 받을 수 있는 코인(🪙${SELL_COINS})을 다 받았습니다`);
      w.sell.n += 1;
      w.sell.coins += got;
      w.balance += got;
      await this.save(w, got, "상점에 팔기");
      return json({ ...this.view(w), got, price });
    }

    if (action === "buy") {
      const it = DECO_ITEMS.get(String(body.item || ""));
      if (!it) return fail("없는 물건입니다");
      w.deco = w.deco || [];
      if (w.deco.includes(it.id)) return fail("이미 가지고 있습니다", 409);
      if (w.balance < it.coins) return fail(`코인이 모자랍니다 (🪙${w.balance} / 🪙${it.coins})`, 402);
      w.balance -= it.coins;
      w.deco.push(it.id);
      await this.save(w, -it.coins, `꾸미기 · ${it.name}`);
      return json({ ...this.view(w), item: it.id });
    }

    // 길드 객체만 부른다 — 몰에서 살 때. 사는 사람의 열쇠는 위에서 이미 봤다
    if (action === "debit") {
      const n = Number(body.amount);
      if (!Number.isSafeInteger(n) || n <= 0) return fail("금액이 맞지 않습니다");
      if (w.balance < n) return fail(`코인이 모자랍니다 (🪙${w.balance})`, 402);
      w.balance -= n;
      await this.save(w, -n, body.memo);
      return json({ ok: true, balance: w.balance });
    }

    return fail("모르는 요청입니다", 404);
  }
}

/** 지갑 객체 — 길드 객체가 판매 대금 · 주간 보상을 넣고, 몰에서 살 때 뺀다 */
export const walletStub = (env, id) => env.WALLETS.get(env.WALLETS.idFromName(id));
export async function walletCall(env, id, action, body) {
  const res = await walletStub(env, id).fetch("https://wallet/" + action, { method: "POST", body: JSON.stringify(body) });
  return { status: res.status, ...(await res.json().catch(() => ({ ok: false, reason: "지갑 응답을 읽지 못했습니다" }))) };
}

/** Worker 쪽 — 밖에서 부를 수 있는 건 만들기 · 보기 · 출석 · 환전 · 상점에 팔기 · 꾸미기 사기 · 사탕 사기 · 조각 쓰기 · 개발 퀴즈뿐이다 */
export async function walletRoute(request, env, id, action) {
  if (request.method !== "POST") return fail("POST 로 보내 주세요", 405);
  const len = Number(request.headers.get("content-length") || 0);
  if (len > 4096) return fail("요청이 너무 큽니다", 413);
  if (!id) {
    // 같은 주소에서 하루 몇 개까지 — 주소는 해시로만 센다
    const ip = request.headers.get("CF-Connecting-IP") || "local";
    const day = new Date().toISOString().slice(0, 10);
    const tag = (await sha256(GATE_SALT + ip)).slice(0, 24);
    const gate = await walletStub(env, `gate:${day}:${tag}`).fetch("https://wallet/gate", { method: "POST", body: "{}" });
    if (gate.status !== 200) return gate;
    for (let i = 0; i < 5; i++) {
      const wid = "w" + randomHex(6);
      const res = await walletStub(env, wid).fetch("https://wallet/create", { method: "POST", body: JSON.stringify({ id: wid }) });
      if (res.status !== 409) return res;
    }
    return fail("지갑을 만들지 못했습니다. 다시 시도해 주세요", 503);
  }
  if (!["checkin", "exchange", "sell", "buy", "candy", "redeem", "swap", "quiz", "shield"].includes(action || "") && action) return fail("모르는 요청입니다", 404);
  return walletStub(env, id).fetch("https://wallet/" + (action || "view"), { method: "POST", body: await request.text() });
}
