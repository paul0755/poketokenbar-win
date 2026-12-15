"use strict";
/**
 * 친선 배틀 코드 — 서버 없이 친구와 싸운다.
 *
 * 내 팀(한 마리)을 글자 한 줄로 만들어 메신저로 보낸다. 친구가 붙여 넣으면
 * 그 아이와 Lv.50 으로 싸운다. 앱은 여전히 아무것도 보내지 않는다 — 사람이 복사한다.
 *
 * ── 두 PC에서 같은 결투 ──
 * 난수 씨앗을 두 코드에서 만든다(seedOf). 순서도 코드로 정한다(order). 그래서
 * 서로 코드를 바꿔 넣으면 양쪽 PC에서 똑같은 결투가 나온다. 같은 두 코드로는
 * 몇 번을 돌려도 같은 결과다 — 마음에 들 때까지 다시 돌릴 수 없다.
 *
 * ── 교환 코드 (PTBT-) ──
 * 같은 꼴로 한 마리를 통째로 보낸다(encodeTrade). 보내는 쪽 박스에서 빠지고 받는 쪽에
 * 들어간다. nonce 로 같은 코드를 두 번 받지 못하게 한다(index.js). 결투가 아니라서
 * 데이터 버전은 따지지 않는다 — 버전이 달라도 아이는 옮길 수 있어야 한다.
 *
 * ── 막지 못하는 것 ──
 * 세이브는 내 PC의 파일이라 조작을 막을 수 없다. 여기서 거르는 건 "말이 안 되는
 * 값"뿐이다(개체값 31 초과, 그 종이 못 배우는 기술). 그래서 보상이 없는 친선이다.
 */
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const poke = require("./world").pack; // 🌏 지금 세계의 종 데이터(포켓몬이면 pokemon.js 그대로)

const SPECIES = require("./species.json");
const mega = require("./mega");
const profile = require("./profile");
const forms = require("./forms"); // 🔄 폼 체인지

const PREFIX = "PTB1";
const GENDERS = ["무성", "수컷", "암컷"];

/**
 * 데이터 버전. 종·기술·타입 사전과 결투 규칙이 같아야 같은 씨앗으로 같은 결투가 나온다.
 * 파일 내용으로 지문을 떠서 코드에 싣는다. 앱을 업데이트하면 바뀔 수 있다.
 */
let dv = null;
function dataVersion() {
  if (dv) return dv;
  const h = crypto.createHash("sha1");
  // profile·friend 도 넣는다 — 레벨·기술을 정하는 방식이 바뀌면 같은 코드로 다른 결투가 나온다. ✨ ability.js 는 특성 규칙
  for (const f of ["species.json", "moves.json", "types.json", "battle.js", "ability.js", "profile.js", "friend.js", "mega.js", "mega.json", "forms.js"]) h.update(fs.readFileSync(path.join(__dirname, f)));
  return (dv = h.digest("hex").slice(0, 8));
}

/** 복사하다 한 글자 빠진 걸 잡아내는 짧은 확인값. 보안용이 아니다 */
function fnv(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}
const check = (body) => fnv(body).toString(36).padStart(7, "0").slice(-5);

/**
 * 코드로 만든다. grown 은 난이도를 반영한 실효 성장량 — 받는 쪽은 그 값을 그대로 쓴다.
 * nonce 를 넣어 같은 아이라도 등록할 때마다 다른 코드(= 다른 씨앗)가 된다.
 */
function encode(mon, grown, trainer) {
  const body = Buffer.from(
    JSON.stringify([
      1,
      dataVersion(),
      String(trainer || "").slice(0, 16),
      crypto.randomBytes(3).toString("hex"),
      [
        mon.line,
        mon.nature ?? 0,
        mon.shiny ? 1 : 0,
        mon.ivs || [0, 0, 0, 0, 0, 0],
        Math.max(0, GENDERS.indexOf(mon.gender)),
        mon.ability ?? 0,
        mon.eggMoves || [],
        mon.tmMoves || [],
        Math.round(grown),
        lvOf(mon, grown), // 변하지않는돌을 지녀 모습이 멈춘 아이의 레벨용 성장량. 아니면 0
        plainOf(mon), // 빛가림돌 — 마스터여도 원래 색. 옛 앱은 이 칸을 모르고 넘어간다(이로치로 보인다)
        megaOf(mon), // 💎 지닌 메가스톤(mega-charizard-x). 없으면 0 — 친선 결투는 에너지 없이 메가진화한다
        moveSetOf(mon, grown), // 💿 기술 관리에서 고른 기술(넷까지). 없으면 0 — 자동(레벨업 넷 + 기술머신 전부)
        forgotOf(mon, grown), // 🗑 잊은 레벨업 기술. 없으면 0 — 자동일 때 그 기술을 빼고 넷을 센다
        formKeyOf(mon), // 🔄 폼(heat · therian · black …). 없으면 0
      ],
    ]),
  ).toString("base64url");
  return `${PREFIX}-${body}-${check(body)}`;
}

/**
 * 교환 코드. 친선 코드와 같은 내용에 "누가 처음 키웠나"(ot)와 받은 날을 더한다.
 * nonce 를 길게 둔다 — 같은 코드 두 번 받기를 이 값으로 막는다.
 */
function encodeTrade(mon, grown, trainer) {
  const body = Buffer.from(
    JSON.stringify([
      1,
      dataVersion(),
      String(trainer || "").slice(0, 16),
      crypto.randomBytes(6).toString("hex"),
      [
        mon.line,
        mon.nature ?? 0,
        mon.shiny ? 1 : 0,
        mon.ivs || [0, 0, 0, 0, 0, 0],
        Math.max(0, GENDERS.indexOf(mon.gender)),
        mon.ability ?? 0,
        mon.eggMoves || [],
        mon.tmMoves || [],
        Math.round(grown),
        String(mon.ot || trainer || "").slice(0, 16),
        mon.caughtAt || null,
        // 지닌 도구 — 1 변하지않는돌, 2 빛가림돌, 💎 메가스톤은 이름 그대로. 옛 앱은 1 만 알고 나머지는 넘어간다.
        // 🌑 빛가림돌은 물건 칸과 따로라 맨 끝 칸(shade)에 싣는다. 물건 칸이 비었으면 옛 앱도 받게 여기에도 2 를 적는다
        mega.isStone(mon.hold) ? mon.hold : mon.hold === "everstone" ? 1 : shadeOf(mon) ? 2 : 0,
        lvOf(mon, grown),
        mon.plus || 0, // ✨ 강화 +N — 옛 앱은 모르고 넘어간다(받으면 +0)
        shadeOf(mon) ? 1 : 0, // 🌑 빛가림돌 — 메가스톤 · 변하지않는돌과 같이 지닐 수 있다
      ],
    ]),
  ).toString("base64url");
  return `PTBT-${body}-${check(body)}`;
}

function decodeTrade(code) {
  const s = String(code || "").replace(/\s+/g, "");
  if (/^PTB1-/.test(s)) return { error: "친선 배틀 코드입니다. 교환 코드(PTBT-…)를 넣어 주세요." };
  const m = /^PTBT-([A-Za-z0-9_-]+)-([0-9a-z]{5})$/.exec(s);
  if (!m) return { error: "교환 코드가 아닙니다. PTBT- 로 시작하는 한 줄을 통째로 붙여 넣어 주세요." };
  if (check(m[1]) !== m[2]) return { error: "코드가 중간에 잘렸거나 바뀌었습니다. 다시 복사해 주세요." };
  let arr;
  try {
    arr = JSON.parse(Buffer.from(m[1], "base64url").toString("utf8"));
  } catch {
    return { error: "코드를 읽지 못했습니다." };
  }
  const [ver, , trainer, nonce, d] = arr || [];
  if (ver !== 1 || !Array.isArray(d) || typeof nonce !== "string") return { error: "이 앱이 모르는 형식의 코드입니다." };
  const [line, nature, shiny, ivs, g, ability, eggMoves, tmMoves, grown, ot, caughtAt, hold, lv, plus, shadeF] = d;
  const mon = { line, nature, shiny: Boolean(shiny), ivs, gender: GENDERS[g], ability, eggMoves, tmMoves };
  if (lv) mon.lvGrown = lv;
  // ✨ 강화 +N — 옛 앱이 만든 코드엔 없다
  if (plus != null && !isInt(plus, 0, 5)) return { error: "말이 안 되는 값이 들어 있습니다 — 강화" };
  if (plus) mon.plus = plus;
  const why = validate(mon, grown);
  if (why) return { error: "말이 안 되는 값이 들어 있습니다 — " + why };
  const item0 = mega.isStone(hold) && mega.lineFits(poke.LINES[line].ids, hold) ? hold : HOLDS[hold - 1] || null;
  const shade = item0 === "shade" || shadeF === 1; // 🌑 따로 실린 빛가림돌(옛 앱의 코드는 물건 칸에 2)
  const item = item0 === "shade" ? null : item0; // 물건 칸 — 변하지않는돌 · 메가스톤
  if (shade) mon.plain = true; // 받는 쪽이 모습을 그릴 때(이름 · 알림)
  return { code: s, trainer: String(trainer || ""), nonce, mon, grown, ot: String(ot || trainer || ""), caughtAt: caughtAt || null, hold: item === "everstone", item, shade };
}

/**
 * 코드를 읽는다. 틀린 데가 있으면 { error } — 사람이 고칠 수 있게 무엇이 틀렸는지 말한다.
 */
function decode(code) {
  const s = String(code || "").replace(/\s+/g, "");
  const m = /^PTB1-([A-Za-z0-9_-]+)-([0-9a-z]{5})$/.exec(s);
  if (!m) return { error: "친선 배틀 코드가 아닙니다. PTB1- 로 시작하는 한 줄을 통째로 붙여 넣어 주세요." };
  if (check(m[1]) !== m[2]) return { error: "코드가 중간에 잘렸거나 바뀌었습니다. 다시 복사해 주세요." };
  let arr;
  try {
    arr = JSON.parse(Buffer.from(m[1], "base64url").toString("utf8"));
  } catch {
    return { error: "코드를 읽지 못했습니다." };
  }
  const [ver, data, trainer, nonce, d] = arr || [];
  if (ver !== 1 || !Array.isArray(d)) return { error: "이 앱이 모르는 형식의 코드입니다." };
  if (data !== dataVersion()) {
    return { error: "앱 버전이 달라 같은 결투가 나오지 않습니다. 둘 다 최신 버전으로 맞춰 주세요.", versionMismatch: true };
  }
  const [line, nature, shiny, ivs, g, ability, eggMoves, tmMoves, grown, lv, plain, stone, moveSet, forgot, form] = d;
  const mon = { line, nature, shiny: Boolean(shiny), ivs, gender: GENDERS[g], ability, eggMoves, tmMoves };
  if (lv) mon.lvGrown = lv;
  if (plain === 1) mon.plain = true;
  if (form) {
    // 🔄 그 라인의 폼만 — 기술 검사(validate)가 폼의 기술로 보도록 먼저 붙인다
    if (typeof form !== "string" || !poke.LINES[line] || !forms.lineFits(poke.LINES[line].ids, form)) return { error: "말이 안 되는 값이 들어 있습니다 — 폼" };
    mon.form = form;
    if (!forms.evoFits(mon)) return { error: "말이 안 되는 값이 들어 있습니다 — 성별과 진화" }; // 🌅 엘레이드는 수컷 · 눈여아는 암컷
  }
  if (moveSet) mon.moveSet = moveSet; // 💿 고른 기술(validate 가 거른다)
  if (forgot) mon.moveForgot = forgot; // 🗑 잊은 레벨업 기술
  const why = validate(mon, grown);
  if (why) return { error: "말이 안 되는 값이 들어 있습니다 — " + why };
  if (stone && !(mega.isStone(stone) && mega.lineFits(poke.LINES[line].ids, stone))) return { error: "말이 안 되는 값이 들어 있습니다 — 메가스톤" };
  if (stone) mon.hold = stone;
  return { code: s, trainer: String(trainer || ""), nonce, mon: { id: "friend-" + nonce, ...mon }, grown };
}

/** 지닐 수 있는 도구 — 교환 코드에는 이 순서 + 1 로 싣는다(0 은 없음) */
const HOLDS = ["everstone", "shade"];
/** 💿 친선 코드에 싣는 고른 기술 — 지금 쓸 수 있는 것만. 없으면 0 */
const moveSetOf = (mon, grown) => profile.cleanMoveSet(mon, grown) || 0;
/** 🗑 친선 코드에 싣는 잊은 레벨업 기술. 없으면 0 */
const forgotOf = (mon, grown) => { const f = profile.cleanForgot(mon, grown); return f.length ? f : 0; };

/** 💎 친선 코드에 싣는 메가스톤 — 그 라인에 맞는 돌만. 메가진화를 꺼 두었으면(megaOff) 싣지 않는다 */
const megaOf = (mon) => (!mon.megaOff && mega.isStone(mon.hold) && poke.LINES[mon.line] && mega.lineFits(poke.LINES[mon.line].ids, mon.hold) ? mon.hold : 0);
/** 🔄 친선 코드에 싣는 폼 — 그 라인에 맞는 것만. 없으면 0 */
const formKeyOf = (mon) => (mon.form && poke.LINES[mon.line] && forms.lineFits(poke.LINES[mon.line].ids, mon.form) ? mon.form : 0);
/** 🌑 빛가림돌을 지녔나 — 물건 칸과 따로(m.shade). 옛 세이브 · 옛 코드는 물건 칸(hold)에 */
const shadeOf = (mon) => Boolean(mon.shade || mon.hold === "shade");
/** 빛가림돌을 지녀 마스터가 돼도 빛나지 않는 아이인가 */
const plainOf = (mon) => (mon.plain || shadeOf(mon) ? 1 : 0);

/** 레벨용 성장량 — 모습보다 더 자랐을 때만 싣는다(돌을 지닌 아이). 아니면 0 */
const lvOf = (mon, grown) => (mon.lvGrown > grown ? Math.round(mon.lvGrown) : 0);

const isInt = (x, lo, hi) => Number.isInteger(x) && x >= lo && x <= hi;

/**
 * 말이 되는 값인가. 원작 규칙과 데이터 사전 범위 안인지만 본다 — 키운 기록이 진짜인지는
 * 알 수 없다(세이브가 그 사람 PC에 있다). 틀린 이유를 한 줄로 돌려준다. 맞으면 null.
 */
function validate(mon, grown) {
  const L = poke.LINES[mon.line];
  if (!Number.isInteger(mon.line) || !L) return "없는 포켓몬";
  if (!Number.isFinite(grown) || grown < 0 || grown > 5e9) return "성장량";
  if (mon.lvGrown != null && (!Number.isFinite(mon.lvGrown) || mon.lvGrown <= grown || mon.lvGrown > 5e9)) return "레벨";
  if (poke.stageFor(grown) === 0) return "알은 싸울 수 없습니다";
  if (!isInt(mon.nature, 0, poke.NATURES.length - 1)) return "성격";
  if (!Array.isArray(mon.ivs) || mon.ivs.length !== 6 || !mon.ivs.every((v) => isInt(v, 0, 31))) return "개체값";
  if (!mon.gender) return "성별";
  const base = SPECIES[L.ids[1]];
  // 특성 칸은 지금 모습에서 찾는다 — 진화하면 칸이 늘어나는 라인이 있어(철시드 1칸 → 너트령 2칸) 라인에서 가장 많은 칸까지 된다
  const slots = Math.max(...L.ids.filter(Boolean).map((id) => profile.abilitySlots(mon.line, id).length));
  if (!base || !isInt(mon.ability, 0, slots - 1)) return "특성";
  const egg = new Set(base.egg || []);
  if (!Array.isArray(mon.eggMoves) || mon.eggMoves.length > 2 || !mon.eggMoves.every((id) => egg.has(id))) return "패시브스킬";
  // 기술머신은 라인의 어느 모습에서 배웠든 된다 — 진화 전에 배운 기술을 들고 간다
  // 🌅 각성의돌로 갈린 아이는 그 종(엘레이드 · 눈여아)의 기술머신도
  const tm = new Set(L.ids.filter(Boolean).flatMap((id) => [id, forms.evoDex(mon, id)]).flatMap((id) => (SPECIES[id] || {}).tm || []));
  if (!Array.isArray(mon.tmMoves) || mon.tmMoves.length > 100 || !mon.tmMoves.every((id) => tm.has(id))) return "기술머신";
  // 🗑 잊은 기술 — 그 아이가 배웠던 레벨업 기술만
  if (mon.moveForgot != null) {
    const lv = profile.levelPool(mon, grown);
    if (!Array.isArray(mon.moveForgot) || mon.moveForgot.length > 200 || !mon.moveForgot.every((id) => lv.has(id))) return "잊은 기술";
  }
  // 💿 고른 기술 — 그 아이가 떠올릴 수 있는 기술(레벨업 · 기술머신) 가운데 넷까지
  if (mon.moveSet != null) {
    const pool = new Set(profile.movePool(mon, grown).map((x) => x.id));
    if (!Array.isArray(mon.moveSet) || mon.moveSet.length > profile.MOVE_SET_MAX || !mon.moveSet.every((id) => pool.has(id))) return "기술";
  }
  return null;
}

/**
 * 두 코드로 정하는 것 — 누가 왼쪽(0)인지와 난수 씨앗.
 * 어느 PC에서 돌려도 같은 값이 나와야 하므로 코드 문자열만 본다.
 */
function order(codeA, codeB) {
  return codeA <= codeB ? [0, 1] : [1, 0];
}
const seedOf = (codeA, codeB) => fnv([codeA, codeB].sort().join("|"));

/** mulberry32 — 씨앗 하나로 같은 수열을 낸다. Math.random 대신 결투에 넘긴다 */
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

module.exports = { encode, decode, encodeTrade, decodeTrade, validate, order, seedOf, rng, dataVersion };
