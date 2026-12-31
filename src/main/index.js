"use strict";
const { app, Tray, BrowserWindow, Menu, ipcMain, nativeImage, screen, Notification, shell, dialog, powerMonitor, globalShortcut } = require("electron");
const fs = require("node:fs");
const path = require("node:path");
const { pathToFileURL, fileURLToPath } = require("node:url");
const usage = require("./usage");
const ledger = require("./ledger"); // 로그가 지워져도 줄지 않는 누적(tokens.json)
/*
 * 🌏 세계 — 포켓몬 세계 / 디지털 월드. 켤 때 정한다(world.js). poke 는 그 세계의 종 데이터다 —
 * 포켓몬 세계면 pokemon.js 그대로라 이 파일의 나머지는 세계를 몰라도 된다. 디지털 월드에서만 다른 곳은
 * world.isDigimon 으로 가른다(결투 · 야생 · 길드 · 지갑은 아직 포켓몬 세계에만).
 */
const world = require("./world");
const poke = world.pack;
const limits = require("./limits");
const box = require("./box");
const profile = require("./profile");
const notify = require("./notify");
const update = require("./update");
const backup = require("./backup");
const battle = require("./battle");
const mega = require("./mega"); // 💎 메가진화
const forms = require("./forms"); // 🔄 폼 체인지 — 로토무 · 영물폼 · 블랙/화이트 큐레무
const enhance = require("./enhance"); // ✨ 강화 · 💊 특성캡슐
const AB = require("./ability");
const SPECIES = require("./species.json");
const MOVES = require("./moves.json"); // 🔄 로토무 폼 전용 기술 이름
const wild = require("./wild");
const friend = require("./friend");
const raidbattle = require("./raidbattle");
const room = require("./room");
const avatar = require("./avatar"); // 🧑 트레이너 아바타 — 부품 번호
const titles = require("./titles"); // 🎖️ 칭호
const quiz = require("./quiz"); // 🧠 오늘의 개발 퀴즈
const HALL = require("./hall.json"); // 길드 홀 꾸미기 카탈로그 — 서버와 같은 파일
const burning = require("./burning");
const gym = require("./gym");
const report = require("./report");
const BERRIES = require("./berries.json");

/**
 * 데이터 폴더.
 *
 * 기본값은 Electron이 주는 userData(%APPDATA%\PokeTokenBar)다. 그런데 그 경로는
 * 샌드박스 안에서 도는 프로그램에게는 다른 곳을 가리킨다. Windows가 조용히
 * 사본으로 돌리기 때문인데, 경로 문자열도 realpath도 똑같이 나와서 아무도
 * 틀렸다고 말해 주지 않는다. 같은 파일을 서로 다르게 읽고 각자 맞다고 우긴다.
 *
 * 그래서 폴더를 AppData 밖으로 뺄 수 있게 둔다. 다른 드라이브에 두거나
 * 통째로 백업하고 싶을 때도 쓸모가 있다.
 *
 *   1) POKETOKENBAR_DATA 환경변수
 *   2) 실행 파일 옆의 data-dir.txt 첫 줄
 */
const DATA_DIR_FILE = path.join(path.dirname(app.getPath("exe")), "data-dir.txt");
const DEFAULT_DATA = app.getPath("userData");

function dataDirOverride() {
  const fromEnv = (process.env.POKETOKENBAR_DATA || "").trim();
  if (fromEnv) return fromEnv;
  try {
    const first = fs.readFileSync(DATA_DIR_FILE, "utf8").split(/\r?\n/)[0].trim();
    if (first) return first;
  } catch {}
  return "";
}

(function applyDataDir() {
  const dir = dataDirOverride();
  if (!dir) return;
  try {
    fs.mkdirSync(dir, { recursive: true });
    app.setPath("userData", dir);
  } catch (e) {
    // 못 쓰는 폴더가 적혀 있다고 앱이 안 뜨면 곤란하다. 기본 폴더로 돌아간다.
    console.error("[data] 지정한 폴더를 쓸 수 없어 기본 폴더로 갑니다 (" + (e.code || e.message) + "): " + dir);
  }
})();

(function seedDataDir() {
  // 옮긴 폴더가 비어 있으면 원래 쓰던 세이브를 한 번 가져온다.
  // 이게 없으면 폴더를 바꾼 순간 알부터 다시 키우게 된다.
  const to = app.getPath("userData");
  if (to === DEFAULT_DATA) return;
  const src = path.join(DEFAULT_DATA, "save.json");
  const dst = path.join(to, "save.json");
  try {
    if (!fs.existsSync(dst) && fs.existsSync(src)) {
      fs.copyFileSync(src, dst);
      console.log("[data] 쓰던 세이브를 새 폴더로 가져왔습니다: " + dst);
    }
  } catch (e) {
    console.error("[data] 세이브를 옮기지 못했습니다 (" + (e.code || e.message) + ")");
  }
})();

const CACHE = path.join(app.getPath("userData"), "sprites");
// 세계마다 세이브 · 백업이 따로다 — 포켓몬 세계는 예전 이름 그대로(save.json)
const SAVE = path.join(app.getPath("userData"), world.saveName);
const BACKUPS = path.join(app.getPath("userData"), world.backupsName);

let tray = null;
let win = null; // 팝오버
let lastStats = null;
let lastUsage = null; // 마지막 스캔 결과. 설정 화면의 경로 진단에 쓴다

/* ---------------- 🧬 조그레스(합체 진화) — 디지털 월드 ----------------
 * 어떤 디지몬은 둘이 합쳐야만 된다(worlds/digimon.js 의 FUSE). 단계를 넘어도 저절로 그쪽으로 가지 않고,
 * "합체" 탭에서 밑동 · 짝 · 💠 비트로 한다. 밑동이 결과 모습이 되고, 짝은 합쳐져 박스에서 빠진다.
 * 밑동은 이번 단계를 절반 넘게 자랐어야 한다(궁극체는 언제든). 즐겨찾기한 아이는 짝으로 쓰지 않는다(놓아주기와 같다)
 */
/* ---------------- ⚔️ 필드 배틀 — 디지털 월드 ----------------
 * 포켓몬식 턴 결투 대신, 디지털 초원에서 둘이 알아서 뛰어다니며 싸운다. 나는 테이머 — 게이지로 명령하고
 * 게이지가 꽉 차면 싸우는 중에 진화시킨다(renderer/digibattle.js 가 판을 돌린다).
 * 여기서는 판에 들어갈 두 디지몬(성장기 ~ 지금 모습)을 넘기고, 끝나면 전적만 남긴다.
 * 보상은 없다 — 화폐(비트)는 실제로 쓴 토큰에서만 나온다는 원칙
 */
let fieldNow = null; // { a, b, at } — 지금 벌어진 판. 끝을 한 번만 받는다
const FIELD_MIN_MS = 5000;
async function fieldSetup({ a, b } = {}) {
  if (!poke.battleForms) return { ok: false, reason: "필드 배틀은 디지털 월드에만 있습니다" };
  const sp = growthSpeed();
  const A = box.find(save.box, a);
  if (!A) return { ok: false, reason: "내보낼 디지몬을 골라 주세요" };
  const ea = box.effOf(A, sp);
  const fa = poke.battleForms(A, ea);
  if (!fa) return { ok: false, reason: "디지타마는 싸울 수 없습니다" };
  const lvA = profile.levelOf(ea);
  let B = null, fb, lvB;
  if (b && b !== "wild") {
    B = box.find(save.box, b);
    if (!B) return { ok: false, reason: "없는 상대입니다" };
    if (B.id === A.id) return { ok: false, reason: "서로 다른 두 디지몬을 골라 주세요" };
    const eb = box.effOf(B, sp);
    fb = poke.battleForms(B, eb);
    if (!fb) return { ok: false, reason: "디지타마는 싸울 수 없습니다" };
    lvB = profile.levelOf(eb);
  } else {
    fb = poke.wildForms(fa.length);
    lvB = Math.max(1, Math.min(100, lvA + Math.floor(Math.random() * 7) - 3));
  }
  const art = (forms) => Promise.all(forms.map(async (f) => {
    const p = await poke.spriteWithFallback({ dexId: f.id }, CACHE, "anim");
    return { ...f, url: p ? pathToFileURL(p).href : null };
  }));
  fieldNow = { a: A.id, b: B ? B.id : null, at: Date.now() };
  return {
    ok: true,
    me: { id: A.id, lv: lvA, forms: await art(fa), record: A.record || { w: 0, l: 0 } },
    foe: { id: B ? B.id : null, wild: !B, lv: lvB, forms: await art(fb), record: B ? B.record || { w: 0, l: 0 } : null },
  };
}
/** result: "win" | "lose" | "draw" — 내(a) 쪽에서 본 결과 */
function fieldEnd({ a, result } = {}) {
  const f = fieldNow;
  if (!f || f.a !== a || Date.now() - f.at < FIELD_MIN_MS) return { ok: false, reason: "끝낼 판이 없습니다" };
  fieldNow = null;
  const A = box.find(save.box, f.a), B = f.b ? box.find(save.box, f.b) : null;
  const bump = (m, k) => { if (m) m.record = { w: (m.record || {}).w || 0, l: (m.record || {}).l || 0, [k]: ((m.record || {})[k] || 0) + 1 }; };
  if (result === "win") { bump(A, "w"); bump(B, "l"); }
  else if (result === "lose") { bump(A, "l"); bump(B, "w"); }
  writeSave();
  refresh(true);
  return { ok: true, record: A ? A.record : null };
}

async function jogressList() {
  if (!poke.fuseOptions) return { ok: false, reason: "합체 진화는 디지털 월드에만 있습니다" };
  const sp = growthSpeed();
  const seen = poke.seenIds(save.maxStage);
  const mons = save.box.map((m) => ({ m, eff: box.effOf(m, sp) }));
  const card = async ({ m, eff }) => {
    const d = poke.describe(eff, m.line);
    const p = await poke.spriteWithFallback(d, CACHE, "anim");
    return { id: m.id, name: d.name, stage: d.stage.label, attr: d.attr, fav: Boolean(m.fav), active: m.id === save.activeId, url: p ? pathToFileURL(p).href : null };
  };
  const list = [];
  for (const x of mons) {
    const opts = poke.fuseOptions(x.m, x.eff);
    if (!opts.length) continue;
    const options = [];
    for (const o of opts) {
      const partners = [];
      for (const y of mons) if (y.m.id !== x.m.id && poke.fits(o.partner.spec, poke.keyNow(y.m, y.eff))) partners.push(await card(y));
      const p = await poke.spriteWithFallback({ dexId: o.toId }, CACHE, "anim");
      const known = seen.has(o.toId); // 만난 적 없는 결과는 이름 · 그림을 가린다(실루엣)
      options.push({ to: o.to, name: known ? o.name : null, level: o.level, cost: priceOf(o.cost), need: o.partner.text, partners, ready: o.ready, ratio: o.ratio, url: p ? pathToFileURL(p).href : null, known });
    }
    list.push({ base: await card(x), options });
  }
  return { ok: true, list, bits: candy().left };
}

async function jogressDo({ baseId, partnerId, to } = {}) {
  if (!poke.fuseOptions) return { ok: false, reason: "합체 진화는 디지털 월드에만 있습니다" };
  const a = box.find(save.box, baseId), b = box.find(save.box, partnerId);
  if (!a || !b || a === b) return { ok: false, reason: "합칠 두 디지몬을 골라 주세요" };
  if (b.fav) return { ok: false, reason: "즐겨찾기한 아이는 합체 재료로 쓸 수 없습니다. ♥ 를 먼저 풀어 주세요" };
  const sp = growthSpeed();
  const ea = box.effOf(a, sp), eb = box.effOf(b, sp);
  const o = poke.fuseOptions(a, ea).find((x) => x.to === to);
  if (!o) return { ok: false, reason: "이 디지몬은 그 모습으로 합체할 수 없습니다" };
  if (!o.ready) return { ok: false, reason: `아직 진화 데이터가 모자랍니다 (${Math.round(o.ratio * 100)}% — 50% 를 넘으면 합칠 수 있습니다)` };
  if (!poke.fits(o.partner.spec, poke.keyNow(b, eb))) return { ok: false, reason: `짝이 맞지 않습니다 — ${o.partner.text}` };
  const cost = priceOf(o.cost);
  if (candy().left < cost) return { ok: false, reason: CUR.lack + ` (💠${cost} 필요)` };

  const nameA = poke.describe(ea, a.line).name, nameB = poke.describe(eb, b.line).name;
  save.candySpent = (save.candySpent ?? 0) + cost;
  const r = poke.applyFuse(a, ea, to);
  if (!r) { save.candySpent -= cost; return { ok: false, reason: "합치지 못했습니다" }; }
  // 결과 단계의 문턱까지 채운다 — 한 단계 위로 합치면 그 단계에 막 들어선 모습이 된다
  const at = poke.STAGES[r.stage].at;
  if (ea < at) a.fed = (a.fed || 0) + (at - ea);
  // 짝은 합쳐져 사라진다
  holdBack(b);
  save.box = save.box.filter((x) => x.id !== b.id);
  save.petIds = save.petIds.filter((x) => x !== b.id);
  if (save.activeId === b.id) save.activeId = a.id;
  destroyPet(b.id);
  // 도감 — 합쳐진 모습을 만났다
  const ef = box.effOf(a, sp);
  const st = poke.stageFor(ef, a.line);
  a.maxStage = Math.max(a.maxStage ?? -1, st);
  save.maxStage[a.line] = Math.max(save.maxStage[a.line] ?? -1, st);
  save.fusions = (save.fusions || 0) + 1;
  const d = poke.describe(ef, a.line);
  const p = await poke.spriteWithFallback(d, CACHE, "anim");
  writeSave();
  syncPets();
  refresh(true);
  pushDex();
  pushShop();
  return { ok: true, message: `🧬 ${nameA} + ${nameB} → ${d.name}!`, result: { name: d.name, stage: d.stage.label, url: p ? pathToFileURL(p).href : null }, cost };
}

/* ---------------- 🌏 세계 ---------------- */

/**
 * 화폐 — 포켓몬 세계는 🍬 이상한사탕, 디지털 월드는 💠 비트(디지몬 게임의 돈). 세는 법은 같다(25M 마다 1).
 * lack 는 "모자랍니다" 앞 — 받침에 따라 이/가가 갈려서 통째로 둔다
 */
const CUR = world.isDigimon
  ? { name: "비트", icon: "💠", time: "비트 타임", lack: "비트가 모자랍니다" }
  : { name: "사탕", icon: "🍬", time: "사탕 타임", lack: "사탕이 모자랍니다" };

/** 화면에 알릴 세계 — 지금 세계와 바꿀 수 있는 세계(시작했나) */
function worldView() {
  const dir = app.getPath("userData");
  return {
    id: world.id,
    label: world.label,
    icon: world.icon,
    locked: world.envLocked,
    cur: CUR,
    list: Object.values(world.WORLDS).map((w) => ({ id: w.id, label: w.label, icon: w.icon, started: world.started(dir, w.id), current: w.id === world.id })),
  };
}

/**
 * 세계를 바꾼다 — 다음 세계를 적고 앱을 다시 켠다. 켜 둔 채로 갈아 끼우면 곳곳에 쥔 상태(박스 · 펫 · 타이머)가
 * 옛 세계를 가리킨 채 남는다. 몇 초면 다시 뜨고, 그 사이 쓴 토큰은 각 세계가 다음에 켜질 때 따라잡는다.
 */
function switchWorld(id) {
  if (id === world.id) return { ok: false, reason: "이미 " + world.label + "입니다" };
  if (world.envLocked) return { ok: false, reason: "POKETOKENBAR_WORLD 환경변수로 정해져 있어 바꿀 수 없습니다" };
  if (!world.choose(id)) return { ok: false, reason: "모르는 세계입니다" };
  writeSave();
  setTimeout(() => {
    app.relaunch();
    app.quit();
  }, 300);
  return { ok: true };
}

/** 트레이 메뉴 — 다른 세계로 */
function worldMenu() {
  if (world.envLocked) return [];
  return Object.values(world.WORLDS)
    .filter((w) => w.id !== world.id)
    .map((w) => ({
      label: `${w.icon} ${w.label}로 가기${world.started(app.getPath("userData"), w.id) ? "" : " (처음 — 오늘부터 함께 자랍니다)"}`,
      click: () => switchWorld(w.id),
    }));
}

/**
 * 이상한사탕 1개의 값. 하루 5천만~1억을 쓰면 하루 2~4개다.
 *
 * 뽑기가 공짜 버튼이면 희귀도가 의미를 잃는다. ★5가 1/739여도
 * 1초에 한 번 누르면 10분이면 나온다. 화폐는 "실제로 쓴 토큰"이어야 한다.
 */
const CANDY_PER = 25_000_000;

/**
 * 상점.
 *
 * 알 값은 "며칠 치인가"로 잡았다. 하루 3개쯤 들어온다.
 *
 * 처음엔 3/12/35 였는데 너무 비쌌다. 박스가 생기기 전에는 알을 사면
 * 키우던 아이를 잃는 거라 값이 곧 망설임의 이유였는데, 이제는 그냥
 * 늘어나기만 한다. 모으는 재미보다 굴리는 재미가 맞다.
 * 슈퍼·전설 알이 등급을 "확정"하는 것은 가중치를 없애는 게 아니라
 * 후보를 그 등급 이상으로 좁히는 것이다 — ★4 알에서 ★5도 나온다.
 */
/**
 * 사탕 하나로 밀어 넣는 성장량.
 *
 * CANDY_PER(2500만)보다 한참 적게 잡았다. 같게 두면 토큰을 사탕으로
 * 바꿨다 되돌리는 것뿐이라 아무 선택도 아니게 된다. 손해를 감수하고
 * 특정 아이에게 몰아주는 것이 이 물건의 값어치다.
 */
const CANDY_FEED = 10_000_000;

/* ---------------- 결투 · 나무열매 ---------------- */

/**
 * 하루에 보상을 받는 결투 횟수.
 *
 * 결투는 공짜 버튼이다. 보상에 상한이 없으면 눌러서 열매를 무한히 모으고,
 * 열매가 곧 "토큰 경험치 2배"라 토큰을 안 써도 자라는 길이 열린다.
 * 화폐는 실제로 쓴 토큰이어야 한다는 원칙(CANDY_PER)을 지킨다.
 */
const BATTLE_REWARDS_PER_DAY = 5;

/*
 * 🧠 오늘의 개발 퀴즈(quiz.js) — 스톱 앤 고. 하루 세 문제(쉬움 → 보통 → 어려움), 맞힐 때마다 판돈이 커진다.
 * 🛑 스톱하면 그 판돈을 받고, 틀리면 그날 판돈을 잃는다. 보상은 🪙 코인 — 판을 끝내면 고른 보기를 서버 지갑에
 * 보내고 서버가 채점해 넣는다(server/src/wallet.js quiz). 첫 문제를 평일 5일 연속 맞히면 코인 더 + ⚡ 메가 에너지.
 * 코인 지갑이 서버에 있어서 출석처럼 온라인을 켰을 때만, 포켓몬 세계에서만 연다.
 * 서버에 못 보냈으면(오프라인) 다음 갱신 때 다시 보낸다 — 서버는 같은 날을 두 번 주지 않는다.
 * ⏱ 문제는 열어야 보이고 연 때부터 제한 시간(문제마다 15초)이 간다 — 넘기면 틀린 것(quiz.js LIMIT).
 * 📅 주말은 쉰다 · 연속은 평일로. 🛡 방어권(서버 지갑, 코인으로 산다) — 틀린 문제 하나를 넘기고 다음 문제로.
 */
const QUIZ_POTS = [10, 25, 60]; // 화면에 보일 판돈 — 서버 wallet.js QUIZ_COINS 와 같게
const QUIZ_STREAK = 5; // 서버 QUIZ_STREAK — 평일 연속
const QUIZ_STREAK_COINS = 30; // 서버 QUIZ_STREAK_COINS
const QUIZ_SHIELD_COINS = 15; // 서버 QUIZ_SHIELD_COINS — 지갑 보기에서 받으면 그것을 쓴다
const QUIZ_SHIELD_MAX = 5;
const quizShields = () => (save.quiz && save.quiz.shields) || 0;
/** 🛡 지갑 보기에서 방어권 수를 받아 둔다(화면용 — 쓸 때는 서버가 다시 센다) */
function quizShieldsFrom(r) {
  if (!r || r.quizShield == null) return;
  if (!save.quiz || typeof save.quiz !== "object") save.quiz = {};
  const s = save.quiz;
  // 오늘 판에서 쓴 방어권은 판을 보낼 때 서버가 뺀다 — 아직 안 보냈으면 미리 빼 둔 채로
  s.shields = Math.max(0, r.quizShield - (s.sh != null && !s.paid ? 1 : 0));
  if (r.quizShieldCoins) s.shieldCoins = r.quizShieldCoins;
}
const quizOn = () => !world.isDigimon && Boolean(onlineCfg().enabled);
let quizSending = null;
let quizTriedAt = 0;
/** 끝낸 판을 서버에 보낸다(코인 받기). 이미 받았거나 보낼 것이 없으면 그대로 */
async function quizClaim() {
  const s = save.quiz;
  if (!s || !s.done || s.paid || !Array.isArray(s.picks) || !s.picks.length || !quizOn()) return null;
  if (quizSending) return quizSending;
  quizTriedAt = Date.now();
  quizSending = (async () => {
    const e = await walletEnsure();
    if (!e.ok) return e;
    const day = s.day;
    const r = await walletCall(`/${save.wallet.id}/quiz`, { key: save.wallet.key, day, picks: s.picks, shield: s.sh != null ? s.sh : -1 });
    if (!r.ok || save.quiz !== s || s.day !== day) return r;
    s.paid = true;
    quizShieldsFrom(r);
    const got = [];
    if (r.got) got.push(`🪙${r.got}`);
    if (s.sh != null && r.shieldUsed === false) got.push("🛡 방어권이 지갑에 없어 틀린 것으로 끝났어요");
    if (r.bonus) {
      const mega_ = !world.isDigimon && megaEnergy() < mega.MAX;
      if (mega_) save.megaEnergy = megaEnergy() + 1;
      got.push(`${mega_ ? "⚡ 메가 에너지 1 + " : ""}🪙${r.bonus} (${r.streak}일 연속!)`);
    }
    s.got = got;
    writeSave();
    refresh(true); // 새 칭호(titleView 가 준다) · 홈 퀴즈 칸
    return { ok: true, got, balance: r.balance };
  })();
  try {
    return await quizSending;
  } finally {
    quizSending = null;
  }
}
/** ⏱ 열어 둔 채 시간이 지난 문제는 틀린 것으로, 지난 날 스톱도 고도 안 하고 남겨 둔 판은 받은 것으로(앱을 끄고 자정이 지났을 때) */
const quizSettle = () => {
  const late = quiz.expire(save, Date.now(), quizShields());
  return Boolean(quiz.settle(save, todayKey()) || late);
};
function quizView() {
  if (quizSettle()) writeSave();
  const s = save.quiz || {};
  // 못 보낸 판 — 1분에 한 번만 다시 보낸다
  if (s.done && !s.paid && !quizSending && Date.now() - quizTriedAt > 60_000) quizClaim().catch(() => {});
  return { ...quiz.view(save, todayKey(), QUIZ_POTS), on: quizOn(), paid: Boolean(s.paid) || !s.done, every: QUIZ_STREAK, bonus: QUIZ_STREAK_COINS, cur: "🪙", shieldCoins: s.shieldCoins || QUIZ_SHIELD_COINS, shieldMax: QUIZ_SHIELD_MAX };
}
/** 판이 끝났을 때 — 코인을 받고 화면에 보낼 답을 만든다 */
async function quizFinish(extra) {
  writeSave();
  const c = await quizClaim();
  if (!c || !c.ok) refresh(true);
  return { ok: true, ...extra, got: c && c.ok ? c.got : [], sent: Boolean(c && c.ok), reason: c && !c.ok ? c.reason : null, quiz: quizView() };
}
async function quizAnswer(i) {
  if (!quizOn()) return { ok: false, reason: "온라인 기능을 켜면 개발 퀴즈를 풀 수 있습니다(코인 지갑)" };
  quizSettle();
  const old = save.quiz;
  if (old && old.day !== todayKey() && old.done && !old.paid) await quizClaim().catch(() => {}); // 어제 판을 먼저 보낸다
  const r = quiz.answer(save, todayKey(), i, Date.now(), quizShields());
  if (r.already) return { ok: false, reason: "오늘 퀴즈는 끝났습니다. 내일 새 문제가 나옵니다", quiz: quizView() };
  if (r.closed) return { ok: false, reason: "문제를 먼저 열어 주세요" };
  if (r.early) return { ok: false, reason: "아직 시간이 남았어요" };
  if (r.bad) return { ok: false, reason: "보기를 골라 주세요" };
  const extra = { right: r.ok, k: r.k, result: r.result, lost: r.ok ? 0 : quiz.potAt(QUIZ_POTS, r.lost), timeout: Boolean(r.timeout), pend: Boolean(r.pend) };
  if (r.done) return quizFinish(extra);
  writeSave();
  refresh(true);
  return { ok: true, ...extra, got: [], quiz: quizView() };
}
/** ⏱ 지금 문제 열기(첫 문제 · ▶ 고) — 연 때부터 제한 시간이 간다 */
async function quizOpen() {
  if (!quizOn()) return { ok: false, reason: "온라인 기능을 켜면 개발 퀴즈를 풀 수 있습니다(코인 지갑)" };
  quizSettle();
  const old = save.quiz;
  if (old && old.day !== todayKey() && old.done && !old.paid) await quizClaim().catch(() => {}); // 어제 판을 먼저 보낸다
  const r = quiz.open(save, todayKey());
  if (r.off) return { ok: false, reason: "주말에는 퀴즈가 쉽니다. 월요일에 새 문제가 나옵니다", quiz: quizView() };
  if (r.already) return { ok: false, reason: "오늘 퀴즈는 끝났습니다. 내일 새 문제가 나옵니다", quiz: quizView() };
  if (r.bad) return { ok: false, reason: "지금은 열 수 없습니다" };
  writeSave();
  refresh(true);
  return { ok: true, quiz: quizView() };
}
/** 🛡 틀린 뒤 — 방어권을 쓸지(use) 말지. 쓰면 하나를 미리 빼 두고(서버는 판을 보낼 때 뺀다) 다음 문제로 */
async function quizShieldUse(use) {
  if (!quizOn()) return { ok: false, reason: "온라인 기능을 켜면 개발 퀴즈를 풀 수 있습니다(코인 지갑)" };
  quizSettle();
  if (use && quizShields() < 1) return { ok: false, reason: "방어권이 없습니다", quiz: quizView() };
  const r = quiz.shield(save, todayKey(), Boolean(use));
  if (r.bad) return { ok: false, reason: "지금은 방어권을 쓸 수 없습니다", quiz: quizView() };
  if (r.used) save.quiz.shields = quizShields() - 1;
  const extra = { used: r.used, result: r.result, stage: r.stage, lost: r.used ? 0 : quiz.potAt(QUIZ_POTS, r.stage) };
  if (r.done) return quizFinish(extra);
  writeSave();
  refresh(true);
  return { ok: true, ...extra, got: [], quiz: quizView() };
}
/** 🛡 방어권 사기 — 코인은 서버 지갑에서 빠진다 */
async function quizShieldBuy() {
  if (!quizOn()) return { ok: false, reason: "온라인 기능을 켜면 개발 퀴즈를 풀 수 있습니다(코인 지갑)" };
  const e = await walletEnsure();
  if (!e.ok) return e;
  const r = await walletCall(`/${save.wallet.id}/shield`, { key: save.wallet.key });
  if (!r.ok) return r;
  quizShieldsFrom(r);
  coinCache = { balance: r.balance, at: Date.now() };
  writeSave();
  refresh(true);
  return { ok: true, paid: r.paid, balance: r.balance, quiz: quizView() };
}
/** 🛑 스톱 — 맞힌 데까지의 판돈을 받는다 */
async function quizStop() {
  if (!quizOn()) return { ok: false, reason: "온라인 기능을 켜면 개발 퀴즈를 풀 수 있습니다(코인 지갑)" };
  quizSettle();
  const r = quiz.stop(save, todayKey());
  if (r.opened) return { ok: false, reason: "다음 문제를 연 뒤에는 멈출 수 없습니다" };
  if (r.bad) return { ok: false, reason: "지금은 멈출 수 없습니다" };
  return quizFinish({ stage: r.stage });
}

/**
 * 실시간 배틀 중계 서버 기본 주소 — server/ 를 Cloudflare 에 올린 것.
 * 설정 › 온라인 기능에서 바꿀 수 있다. 직접 띄운 로컬 서버(npm run dev)는 ws://127.0.0.1:8787.
 */
const DEFAULT_RELAY = "wss://poketokenbar-relay.yezandi.workers.dev";
const onlineCfg = () => {
  const o = save.online || {};
  return { enabled: Boolean(o.enabled), relay: String(o.relay || "").trim() || DEFAULT_RELAY, custom: String(o.relay || "").trim() };
};

/**
 * 나무열매 하나가 두 배로 쳐 주는 토큰 양. 좋아하는 맛이면 두 배 더 오래 간다.
 * 하루 5천만~1억을 쓰니 보통 열매 하나가 반나절 남짓이다.
 * 아무리 먹여도 BOOST_CAP 까지만 쌓인다 — 열매를 모아 한 번에 몰아주는 걸 막는다.
 */
const BOOST_PLAIN = 20_000_000;
const BOOST_LIKED = 40_000_000;
const BOOST_CAP = 100_000_000;

/**
 * 성격 → 좋아하는/싫어하는 맛. 원작 규칙이다: 올려 주는 능력치의 맛을 좋아하고
 * 내리는 능력치의 맛을 싫어한다. 노력·온순처럼 보정이 없는 성격은 가리는 게 없다.
 */
const FLAVOR_OF_STAT = { 공격: "spicy", 방어: "sour", 특수공격: "dry", 특수방어: "bitter", 스피드: "sweet" };
const FLAVOR_KO = { spicy: "매운맛", dry: "떫은맛", sweet: "단맛", bitter: "쓴맛", sour: "신맛" };
function tasteOf(m) {
  const n = poke.NATURES[m.nature ?? 0] || {};
  if (!n.up || !n.down || n.up === n.down) return { likes: null, dislikes: null };
  return { likes: FLAVOR_OF_STAT[n.up] || null, dislikes: FLAVOR_OF_STAT[n.down] || null };
}

const todayKey = () => usage.localDay(); // 로컬 날짜. 자정에 횟수가 다시 찬다

/** 오늘 남은 보상 횟수 */
function battleRewardsLeft() {
  if (save.battleDay !== todayKey()) return BATTLE_REWARDS_PER_DAY;
  return Math.max(0, BATTLE_REWARDS_PER_DAY - (save.battleRewards || 0));
}

/** 가방 — 화면에 보일 나무열매 목록 */
const berryBag = () =>
  BERRIES.map((b) => ({ key: b.k, name: b.n, flavor: b.f, flavorName: FLAVOR_KO[b.f], count: (save.berries || {})[b.k] || 0 }));

/**
 * 결투. 계산은 여기서 끝까지 하고 화면에는 사건 목록만 넘긴다(battle.js 참고).
 * 승패와 보상을 렌더러가 정하지 않게.
 */
/**
 * level 이 50이면 둘 다 Lv.50 으로 맞춘다. 실제 레벨로 붙이면 Lv.6 과 Lv.60 이
 * 한 방에 끝나서 볼 게 없다 — 그래서 기본은 맞추기다. 그 외 값은 받지 않는다.
 */
async function startBattle(idA, idB, level) {
  const a = box.find(save.box, idA);
  const b = box.find(save.box, idB);
  if (!a || !b) return { ok: false, reason: "없는 아이입니다" };
  if (a.id === b.id) return { ok: false, reason: "서로 다른 두 마리를 골라 주세요" };
  const ga = box.effOf(a, growthSpeed());
  const gb = box.effOf(b, growthSpeed());
  if (!poke.stageFor(ga) || !poke.stageFor(gb)) return { ok: false, reason: "알은 싸울 수 없습니다" };
  // 💎 둘 다 내 아이다 — 메가진화 한 번에 에너지 하나씩. 하나뿐이면 왼쪽(A)이 먼저.
  // 마스터는 늘 메가진화해 있다 — 에너지 없이 메가인 채로 나온다(pre)
  const fa = megaFormOf(a, ga);
  const fb = megaFormOf(b, gb);
  const pa = Boolean(fa) && megaPerm(ga, a.line);
  const pb = Boolean(fb) && megaPerm(gb, b.line);
  const sa = fa && (pa || megaEnergy() >= 1) ? { form: fa, pre: pa } : null;
  const sb = fb && (pb || megaEnergy() - (sa && !pa ? 1 : 0) >= 1) ? { form: fb, pre: pb } : null;
  const r = battle.run(box.withLv(a, growthSpeed()), ga, box.withLv(b, growthSpeed()), gb, Math.random, { level: level === 50 ? 50 : null, mega: [sa, sb] });
  if (!r) return { ok: false, reason: "결투를 시작하지 못했습니다" };
  spendMega(r.fighters.filter((f) => f.mega && !f.mega.pre).length);
  await megaArt(r.fighters);

  // 전적은 개체에 남긴다. 놓아주면 같이 사라진다
  if (r.winner != null) {
    const w = r.winner === 0 ? a : b;
    const l = r.winner === 0 ? b : a;
    w.record = { w: ((w.record || {}).w || 0) + 1, l: (w.record || {}).l || 0 };
    l.record = { w: (l.record || {}).w || 0, l: ((l.record || {}).l || 0) + 1 };
  }

  // 보상 — 승부가 났을 때만, 하루 상한까지
  let reward = null;
  if (r.winner != null && battleRewardsLeft() > 0) {
    if (save.battleDay !== todayKey()) { save.battleDay = todayKey(); save.battleRewards = 0; }
    save.battleRewards = (save.battleRewards || 0) + 1;
    const berry = BERRIES[Math.floor(Math.random() * BERRIES.length)];
    save.berries = save.berries || {};
    save.berries[berry.k] = (save.berries[berry.k] || 0) + 1;
    reward = { key: berry.k, name: berry.n, flavorName: FLAVOR_KO[berry.f] };
  }
  writeSave();
  refresh(true);
  return { ok: true, ...r, reward, rewardsLeft: battleRewardsLeft(), megaEnergy: megaEnergy() };
}

/* ---------------- 💎 메가진화 (mega.js) ---------------- */

/*
 * ⚡ 메가 에너지 — 장부(tokens.json)가 늘어난 만큼 megaAcc 에 쌓아 PER_CHARGE 마다 하나, MAX 개까지.
 * 처음엔 0개. 가득 차 있는 동안 쓴 토큰은 쌓이지 않는다("모아 두는" 게 아니라 "다시 차는" 것).
 * 포켓몬 세계에만 있다 — 디지털 월드에 가 있던 동안 쓴 토큰도 돌아오면 장부로 따라잡는다.
 */
const megaOn = () => !world.isDigimon && save.megaOn !== false;
const megaEnergy = () => (world.isDigimon ? 0 : Math.max(0, Math.min(mega.MAX, save.megaEnergy || 0)));
function megaCharge(total) {
  if (world.isDigimon) return false;
  if (typeof save.megaLast !== "number") { save.megaLast = total; return false; }
  const d = Math.max(0, total - save.megaLast);
  save.megaLast = total;
  if (!d) return false;
  let e = megaEnergy();
  if (e >= mega.MAX) { save.megaAcc = 0; return false; }
  let acc = (save.megaAcc || 0) + d;
  const was = e;
  while (acc >= mega.PER_CHARGE && e < mega.MAX) { acc -= mega.PER_CHARGE; e++; }
  save.megaEnergy = e;
  save.megaAcc = e >= mega.MAX ? 0 : acc;
  return e !== was;
}
function spendMega(n) {
  if (!n) return;
  save.megaEnergy = Math.max(0, megaEnergy() - n);
}
/** 이 아이가 지금 메가진화할 수 있는 폼 — 맞는 돌을 지녔고, 그 종의 모습이고, 메가진화 쓰기가 켜져 있을 때 */
function megaFormOf(m, grown) {
  if (!megaOn() || !m || !mega.isStone(m.hold)) return null;
  const d = poke.describe(grown ?? box.effOf(m, growthSpeed()), m.line, poke.look(m));
  return mega.formFor(m.hold, d.dexId);
}
/** 마스터(졸업)까지 컸나 — 맞는 돌을 지닌 마스터는 늘 메가진화해 있다(에너지 없이 · 메가인 채로 나온다) */
const megaPerm = (grown, line) => !world.isDigimon && poke.isMaster(grown, line);
/** 메가 폼 그림(Showdown 3D) — 앞모습 · 뒷모습 */
async function megaUrl(id, shiny, back = false) {
  const p = await poke.spriteWithFallback({ dexId: id, isShiny: Boolean(shiny) }, CACHE, back ? "3dback" : "3d").catch(() => null);
  return p ? pathToFileURL(p).href : null;
}
/** 결투 결과의 fighters 에 메가 그림을 붙인다(megaUrl · megaBackUrl) */
async function megaArt(fighters) {
  await Promise.all((fighters || []).map(async (f) => {
    if (!f || !f.mega) return;
    [f.megaUrl, f.megaBackUrl] = await Promise.all([megaUrl(f.mega.id, f.mega.shiny), megaUrl(f.mega.id, f.mega.shiny, true)]);
  }));
}
/** 친선 · 실시간 · 길드 결투 코드에 싣는 꼴 — 메가진화를 꺼 두었으면 돌을 싣지 않는다 */
const codeMon = (m) => ({ ...box.withLv(m, growthSpeed()), megaOff: !megaOn() });

function megaToggle(on) {
  if (world.isDigimon) return { ok: false, reason: "디지털 월드에는 메가진화가 없습니다" };
  save.megaOn = Boolean(on);
  guildTeam = { key: "", code: "" }; // 길드에 올린 대표 코드도 다시
  writeSave();
  refresh(true);
  pushShop();
  return { ok: true, on: save.megaOn };
}

/** 화면에 보일 메가 상태 */
const megaView = () =>
  world.isDigimon ? null : {
    energy: megaEnergy(), max: mega.MAX, on: save.megaOn !== false,
    acc: Math.round(save.megaAcc || 0), per: mega.PER_CHARGE, price: priceOf(mega.STONE_PRICE),
    pet: megaPetLeft(), petMinutes: mega.PET_MINUTES, petTokens: mega.PET_TOKENS,
  };

/*
 * 바탕화면 펫의 메가진화 — 🔥 버닝 타임에 10분 안에 PET_TOKENS 를 쓰면 10분 동안, 맞는 돌을 지닌 펫이 메가진화한다.
 * 에너지는 쓰지 않는다(보여 주기). 시각은 세이브에 두지 않는다 — 껐다 켜면 끝난다.
 */
let megaPetUntil = 0;
const megaPetLeft = () => Math.max(0, megaPetUntil - Date.now());
function megaPetTick(events, burnOn) {
  if (world.isDigimon || !megaOn() || !burnOn) return;
  const now = Date.now();
  const since = now - mega.PET_MINUTES * 60_000;
  let n = 0;
  for (const e of events || []) if (e.t > since && e.t <= now) n += e.n;
  if (n < mega.PET_TOKENS) return;
  const fresh = megaPetUntil <= now;
  megaPetUntil = now + mega.PET_MINUTES * 60_000;
  if (fresh) console.log(`[mega] 버닝 타임 ${Math.round(n / 1e6)}M — 펫 메가진화 ${mega.PET_MINUTES}분`);
}

/**
 * 박스 한 칸의 메가 정보 — 지닌 돌, 지금 메가진화할 수 있는 폼, 펫이 메가진화 중이면 그 그림(petUrl).
 * perm — 마스터라 늘 메가진화해 있다. 펫 창 · 박스 그림이 늘 메가(petUrl)
 */
async function megaBox(m, d) {
  if (world.isDigimon || !d.dexId) return null;
  const ids = mega.lineDex((poke.LINES[m.line] || {}).ids, m.gender); // 🌅 엘레이드 · 눈여아 갈래까지 — 그 성별이 갈 수 있을 때만
  const fits = megaBag().filter((x) => ids.has(x.dex)).map(({ id, name, n }) => ({ id, name, n })); // 가방에 있는, 이 아이가 지닐 수 있는 돌
  const f = mega.stoneForm(m.hold);
  if (!f) return fits.length ? { id: null, fits } : null;
  const ready = d.dexId === f.dex;
  const perm = ready && megaOn() && d.stage.key === "master";
  const pet = perm || (ready && megaOn() && megaPetLeft() > 0) ? await megaUrl(f.id, d.isShiny) : null;
  return { id: m.hold, stone: f.stoneName, form: f.name, verb: f.primal ? "원시회귀" : "메가진화", ready, perm, petUrl: pet, fits }; // 🌊🌋 원시가이오가 · 원시그란돈은 "원시회귀"
}

/** 가방의 메가스톤 — { id, name, form, dex, n } */
const megaBag = () =>
  world.isDigimon ? [] : mega.FORMS.map((f) => ({ id: mega.itemOf(f), name: f.stoneName, form: f.name, dex: f.dex, n: (save.items || {})[mega.itemOf(f)] || 0 })).filter((x) => x.n > 0);

/* ---------------- 친선 배틀 (friend.js) ---------------- */

/** 내 팀 등록 — 이 코드를 친구에게 보낸다 */
function friendRegister(id, trainer) {
  const m = box.find(save.box, id);
  if (!m) return { ok: false, reason: "없는 아이입니다" };
  const grown = box.effOf(m, growthSpeed());
  if (!poke.stageFor(grown)) return { ok: false, reason: "알은 등록할 수 없습니다" };
  save.trainerName = String(trainer || "").trim().slice(0, 16);
  const code = friend.encode(codeMon(m), grown, save.trainerName);
  save.friendTeam = { code, monId: id, at: Date.now() };
  writeSave();
  refresh(true);
  return { ok: true, code };
}

/** 받은 코드 미리 보기 — 붙여 넣자마자 누구인지 보여 준다 */
async function friendInspect(code) {
  const d = friend.decode(code);
  if (d.error) return { ok: false, reason: d.error };
  const desc = poke.describe(d.grown, d.mon.line, poke.look(d.mon));
  const sp = await poke.spriteWithFallback(desc, CACHE, "anim");
  return {
    ok: true,
    trainer: d.trainer,
    name: desc.name,
    stage: desc.stage.label,
    shiny: d.mon.shiny,
    url: sp ? pathToFileURL(sp).href : null,
    self: Boolean(save.friendTeam && save.friendTeam.code === d.code),
  };
}

/**
 * 친선 배틀. 등록한 내 코드와 친구 코드로 싸운다 — 둘 다 Lv.50, 씨앗은 두 코드에서.
 * 누가 왼쪽인지도 코드로 정해서 양쪽 PC가 같은 판을 돌린다. 화면에는 늘 내가
 * 왼쪽에 서도록 결과만 뒤집어 넘긴다. 보상은 없다 — 가짜 코드로 열매를 찍을 수 있다.
 */
/**
 * 실시간 배틀에서 내가 내보낸 팀. 친선 배틀 등록(friendTeam)과 따로 둔다 — 실시간 배틀은
 * 그 칸에서 고른 아이로 싸우고, 친구에게 보내 둔 친선 코드를 건드리면 안 된다.
 * 방이 끝나면 의미가 없어서 저장하지 않는다.
 */
let liveTeam = null; // { code, monId }

function liveRegister(id) {
  const m = box.find(save.box, id);
  if (!m) return { ok: false, reason: "없는 아이입니다" };
  const grown = box.effOf(m, growthSpeed());
  if (!poke.stageFor(grown)) return { ok: false, reason: "알은 싸울 수 없습니다" };
  liveTeam = { code: friend.encode(codeMon(m), grown, save.trainerName), monId: id };
  return { ok: true, code: liveTeam.code, name: poke.describe(grown, m.line, poke.look(m)).name };
}

async function friendBattle(code, opts = {}) {
  // opts.team — 길드 결투. 길드에 올려 둔 내 대표 팀 코드로 싸운다
  const team = opts.team ? { code: opts.team } : opts.live ? liveTeam : save.friendTeam;
  if (!team) return { ok: false, reason: opts.live ? "실시간 배틀에서 내 포켓몬을 골라 주세요" : "먼저 내 팀을 등록해 코드를 만들어 주세요" };
  const mine = friend.decode(team.code);
  if (mine.error) return { ok: false, reason: "등록한 내 코드가 이 버전과 맞지 않습니다. 다시 등록해 주세요" };
  const theirs = friend.decode(code);
  if (theirs.error) return { ok: false, reason: theirs.error };
  if (theirs.code === mine.code) return { ok: false, reason: "내 코드입니다. 친구의 코드를 넣어 주세요" };

  const [i, j] = friend.order(mine.code, theirs.code);
  const sides = [mine, theirs];
  const L = sides[i];
  const R = sides[j];
  // 💎 코드에 실린 메가스톤으로 — 에너지는 쓰지 않는다(상대 PC 의 에너지는 모른다). 맞는 모습이 아니면 battle.run 이 거른다
  const sp = (x) => (mega.stoneForm(x.mon.hold) ? { form: mega.stoneForm(x.mon.hold), pre: megaPerm(x.grown, x.mon.line) } : null);
  const r = battle.run(L.mon, L.grown, R.mon, R.grown, friend.rng(friend.seedOf(mine.code, theirs.code)), { level: 50, mega: [sp(L), sp(R)] });
  if (!r) return { ok: false, reason: "결투를 시작하지 못했습니다" };
  await megaArt(r.fighters);

  // 내가 오른쪽이었으면 화면용으로 뒤집는다 — 계산은 그대로, 보는 쪽만 바뀐다
  const flip = i === 1;
  const sw = (k) => (flip && k >= 0 ? 1 - k : k);
  const fighters = flip ? [r.fighters[1], r.fighters[0]] : r.fighters;
  const log = flip ? r.log.map((e) => ({ ...e, side: sw(e.side) })) : r.log;
  const winner = r.winner == null ? null : sw(r.winner);

  // 앞모습 · 뒷모습 둘 다 — 결투 화면은 내 아이를 뒤에서 본다. 메타몽이 변신하면 서로의 그림을 빌린다
  const sprite = async (x, kind) => {
    const p = await poke.spriteWithFallback(poke.describe(x.grown, x.mon.line, poke.look(x.mon)), CACHE, kind);
    return p ? pathToFileURL(p).href : null;
  };
  const [urls, backs] = await Promise.all(["anim", "back"].map((kind) => Promise.all([mine, theirs].map((x) => sprite(x, kind)))));
  fighters[0] = { ...fighters[0], url: urls[0], backUrl: backs[0], label: (mine.trainer ? mine.trainer + "의 " : "") + fighters[0].name };
  fighters[1] = { ...fighters[1], url: urls[1], backUrl: backs[1], label: (theirs.trainer ? theirs.trainer + "의 " : "친구의 ") + fighters[1].name };

  const rec = save.friendRecord || (save.friendRecord = { w: 0, l: 0, d: 0 });
  if (winner == null) rec.d++;
  else if (winner === 0) rec.w++;
  else rec.l++;
  writeSave();
  refresh(true);
  return { ok: true, friendly: true, winner, turns: r.turns, fighters, log, reward: null, rewardsLeft: battleRewardsLeft() };
}

/* ---------------- 체육관 (gym.js) ---------------- */

/**
 * 한 주에 질 수 있는 횟수. 이기면 줄지 않는다 — 강하게 키운 사람이 한 주에 여러 개를 따는 건 막지 않고,
 * 운으로 될 때까지 누르는 것만 막는다. 월요일에 다시 찬다(전설의 알 · 마스터볼과 같은 주).
 */
const GYM_TRIES = 5;
const GYM_CANDY = 5; // 배지를 처음 땄을 때 사탕

const gymTriesLeft = () => (save.gymWeek === localMonday() ? Math.max(0, GYM_TRIES - (save.gymLoss || 0)) : GYM_TRIES);
/** n 번째 체육관이 열렸나 — 앞 체육관의 배지가 있어야 한다 */
const gymOpen = (n) => n === 0 || (save.badges || []).includes(gym.GYMS[n - 1].id);

async function spriteUrl(desc, kind = "anim") {
  const p = await poke.spriteWithFallback(desc, CACHE, kind);
  return p ? pathToFileURL(p).href : null;
}

/** 관장 팀 그림 — 카드에 늘어놓는 작은 그림 */
const teamArt = (g) =>
  Promise.all(
    g.team.map(async (t, k) => {
      const { mon, grown } = gym.leaderMon(g, k);
      const d = poke.describe(grown, mon.line, {});
      return { name: d.name, lv: t.lv, url: await spriteUrl(d) };
    }),
  );

/** 체육관 목록 — 배지 케이스 · 관장 카드 · 관장 팀 그림. 챔피언 로드(road)도 같이 */
async function gymList() {
  const badges = save.badges || [];
  const gyms = await Promise.all(
    gym.GYMS.map(async (g, n) => ({
      id: g.id, n, name: g.name, title: g.title, type: g.type, typeName: g.typeName, badge: g.badge, intro: g.intro,
      got: badges.includes(g.id),
      open: gymOpen(n),
      team: await teamArt(g),
    })),
  );
  return { gyms, tries: gymTriesLeft(), max: GYM_TRIES, badges: badges.length, legend: Boolean(save.gymLegend), candy: GYM_CANDY, weekly: await weeklyView(), road: await roadView() };
}

/* ---------------- 🎫 주간 도전 (gym.weeklyOf) ---------------- */

/**
 * 스토리 배지 8개 뒤에 열린다. 매주 바뀌는 상대 여덟 — 순서 없이 아무나 골라 붙고, 이기면 그 주의 증표 하나(🍬WEEK_CANDY).
 * 증표는 월요일에 모두 사라진다. 그 주에 여덟 개를 다 모으면 그 주 🏆 챔피언 로드가 열린다.
 * 지면 이번 주 횟수가 하나 준다(체육관 · 챔피언 로드와 따로). 이미 받은 증표의 상대와 다시 붙어도 보상은 없다.
 */
const WEEK_TRIES = 5;
const WEEK_CANDY = 2;
const weeklyOpen = () => (save.badges || []).length >= gym.GYMS.length;
/** 이번 주 진행 — { week, got(증표를 받은 상대 id), loss }. 주가 바뀌었으면 새로 */
function weeklyNow() {
  const wk = localMonday();
  if (!save.weekly || save.weekly.week !== wk) save.weekly = { week: wk, got: [], loss: 0 };
  return save.weekly;
}
const weeklyGot = () => (save.weekly && save.weekly.week === localMonday() ? save.weekly.got || [] : []);
const weeklyTriesLeft = () => (save.weekly && save.weekly.week === localMonday() ? Math.max(0, WEEK_TRIES - (save.weekly.loss || 0)) : WEEK_TRIES);

async function weeklyView() {
  const stages = gym.weeklyOf(localMonday());
  const got = weeklyGot();
  return {
    open: weeklyOpen(), week: localMonday(), got: got.length, total: stages.length,
    tries: weeklyTriesLeft(), max: WEEK_TRIES, candy: WEEK_CANDY, all: save.weeklyAll || 0,
    stages: await Promise.all(
      stages.map(async (g) => ({
        id: g.id, k: g.k, name: g.name, title: g.title, type: g.type, typeName: g.typeName, token: g.token, intro: g.intro,
        got: got.includes(g.id),
        team: await teamArt(g),
      })),
    ),
  };
}

async function weeklyChallenge(id, ids) {
  if (!weeklyOpen()) return { ok: false, reason: "체육관 배지 8개를 모두 모아야 열립니다" };
  if (weeklyTriesLeft() <= 0) return { ok: false, reason: "이번 주 주간 도전 횟수를 다 썼습니다. 월요일에 다시 찹니다" };
  const stages = gym.weeklyOf(localMonday());
  const g = stages.find((x) => x.id === id);
  if (!g) return { ok: false, reason: "이번 주에는 나오지 않는 상대입니다" };
  const f = await fightLeader(g, ids, 3, `${g.name}의 `);
  if (!f.ok) return f;

  const wk = weeklyNow();
  let reward = null;
  if (f.win) {
    if (!wk.got.includes(g.id)) {
      wk.got.push(g.id);
      save.weeklyAll = (save.weeklyAll || 0) + 1;
      save.candyBonus = (save.candyBonus ?? 0) + WEEK_CANDY;
      reward = { token: g.token, candy: WEEK_CANDY, count: wk.got.length, total: stages.length, road: wk.got.length >= stages.length };
    }
  } else {
    wk.loss = (wk.loss || 0) + 1;
  }
  writeSave();
  refresh(true);
  return {
    ok: true, weekly: true, win: f.win, reward, tries: weeklyTriesLeft(), max: WEEK_TRIES,
    gym: { id: g.id, name: g.name, title: g.title, token: g.token, intro: g.intro, win: g.win, lose: g.lose, size: g.team.length, lead: `${g.title} ${g.name}` },
    mine: f.mine.map((x) => x.m.id),
    rounds: f.rounds,
  };
}

/* ---------------- 🏆 챔피언 로드 (gym.roadOf) ---------------- */

/**
 * 그 주의 🎫 증표 8개를 모으면 열린다(주간 도전). 매주 관장 셋의 재대결 → 챔피언. 한 관문씩 차례로 깨고, 진행은 그 주 안에서 이어진다.
 * 지면 이번 주 횟수가 하나 준다(체육관과 따로). 이번 주 챔피언을 이긴 뒤에도 다시 붙을 수 있다(보상 없음).
 *
 * 보상 — 관문마다 🍬ROAD_CANDY, 챔피언 🍬CHAMP_CANDY, 처음으로 챔피언이 되면 마스터볼 하나.
 * 기록 — 챔피언이 된 횟수 · 연속 주 · 최고 연속 · 이긴 팀(명예의 전당, 12주까지).
 */
const ROAD_TRIES = 5;
const ROAD_PICK = 6;
const ROAD_CANDY = 3;
const CHAMP_CANDY = 15;

/** 이번 주 증표를 다 모았나. 0.23.0 전에 이번 주 로드를 이미 시작했으면 그 주는 그대로 연다 */
const roadOpen = () => weeklyOpen() && (weeklyGot().length >= gym.weeklyOf(localMonday()).length || roadCleared() > 0);
/** 이번 주 진행 — { week, cleared, loss }. 주가 바뀌었으면 새로 */
function roadNow() {
  const wk = localMonday();
  if (!save.road || save.road.week !== wk) save.road = { week: wk, cleared: 0, loss: 0 };
  return save.road;
}
const roadCleared = () => (save.road && save.road.week === localMonday() ? save.road.cleared || 0 : 0);
const roadTriesLeft = () => (save.road && save.road.week === localMonday() ? Math.max(0, ROAD_TRIES - (save.road.loss || 0)) : ROAD_TRIES);
/** 지금 이어지는 연속 주 — 이번 주나 지난 주에 챔피언이었으면 그 값, 아니면 끊긴 것 */
function champStreak() {
  const c = save.champion;
  if (!c || !c.last) return 0;
  const wk = localMonday();
  return c.last === wk || c.last === report.prevKey(wk) ? c.streak || 0 : 0;
}

async function roadView() {
  const stages = gym.roadOf(localMonday());
  const cleared = roadCleared();
  const c = save.champion || {};
  const hall = await Promise.all(
    (c.hall || []).slice(-5).reverse().map(async (h) => ({
      week: h.week,
      team: await Promise.all((h.team || []).map(async (x) => ({ name: x.name, url: x.dexId ? await spriteUrl({ dexId: x.dexId, isShiny: x.shiny }, "still") : null }))),
    })),
  );
  return {
    open: roadOpen(), week: localMonday(), cleared, total: stages.length,
    tries: roadTriesLeft(), max: ROAD_TRIES, pick: ROAD_PICK, candy: ROAD_CANDY, champCandy: CHAMP_CANDY,
    record: { clears: c.clears || 0, streak: champStreak(), best: c.best || 0 },
    hall,
    stages: await Promise.all(
      stages.map(async (g, k) => ({
        id: g.id, base: g.base, champ: Boolean(g.champ), name: g.name, title: g.title, type: g.type, typeName: g.typeName, intro: g.intro,
        state: k < cleared ? "done" : k === cleared ? "now" : "lock",
        team: await teamArt(g),
      })),
    ),
  };
}

async function roadChallenge(ids) {
  if (!roadOpen()) return { ok: false, reason: weeklyOpen() ? "이번 주 증표 8개를 모두 모아야 열립니다" : "체육관 배지 8개를 모두 모아야 열립니다" };
  if (roadTriesLeft() <= 0) return { ok: false, reason: "이번 주 챔피언 로드 도전 횟수를 다 썼습니다. 월요일에 다시 찹니다" };
  const stages = gym.roadOf(localMonday());
  const rd = roadNow();
  const again = rd.cleared >= stages.length; // 이번 주 챔피언을 이미 이겼다 — 챔피언과 다시
  const k = Math.min(rd.cleared, stages.length - 1);
  const g = stages[k];
  const f = await fightLeader(g, ids, ROAD_PICK, g.champ ? `챔피언 ${g.name}의 ` : `${g.name}의 `);
  if (!f.ok) return f;

  let reward = null;
  if (f.win && !again) {
    rd.cleared = k + 1;
    if (g.champ) {
      const c = (save.champion = save.champion || { clears: 0, streak: 0, best: 0, last: null, hall: [] });
      const wk = localMonday();
      c.streak = c.last === report.prevKey(wk) ? (c.streak || 0) + 1 : 1;
      c.last = wk;
      c.clears = (c.clears || 0) + 1;
      c.best = Math.max(c.best || 0, c.streak);
      const team = f.mine.map((x) => {
        const d = poke.describe(x.grown, x.m.line, poke.look(x.m));
        return { name: d.name, dexId: d.dexId || null, shiny: Boolean(d.isShiny) };
      });
      c.hall = [...(c.hall || []), { week: wk, team }].slice(-12);
      save.candyBonus = (save.candyBonus ?? 0) + CHAMP_CANDY;
      const first = c.clears === 1;
      if (first) {
        save.balls = save.balls || { great: 0, ultra: 0 };
        save.balls.master = (save.balls.master || 0) + 1;
      }
      reward = { champ: true, candy: CHAMP_CANDY, streak: c.streak, clears: c.clears, masterBall: first };
    } else {
      save.candyBonus = (save.candyBonus ?? 0) + ROAD_CANDY;
      const nx = stages[k + 1];
      reward = { stage: k + 1, total: stages.length, candy: ROAD_CANDY, next: nx.champ ? `챔피언 ${nx.name}` : `관장 ${nx.name}` };
    }
  } else if (!f.win) {
    rd.loss = (rd.loss || 0) + 1;
  }
  writeSave();
  refresh(true);
  return {
    ok: true, road: true, win: f.win, reward, again, tries: roadTriesLeft(), max: ROAD_TRIES,
    gym: { id: g.id, name: g.name, title: g.title, intro: g.intro, win: g.win, lose: g.lose, size: g.team.length, lead: g.champ ? `챔피언 ${g.name}` : `관장 ${g.name}`, stage: k + 1, total: stages.length, champ: Boolean(g.champ) },
    mine: f.mine.map((x) => x.m.id),
    rounds: f.rounds,
  };
}

/**
 * 관장(또는 챔피언) 한 명과 붙는다 — 고른 아이 max 마리까지, 고른 순서대로. 계산은 여기서 끝내고
 * 화면에는 판마다의 결투(rounds)만 넘긴다. 보상 · 횟수는 부른 쪽이 정한다.
 */
async function fightLeader(g, ids, max, prefix) {
  const pick = [...new Set(Array.isArray(ids) ? ids : [])].slice(0, max).map((id) => box.find(save.box, id));
  if (!pick.length || pick.some((m) => !m)) return { ok: false, reason: "함께 싸울 아이를 골라 주세요" };
  const mine = pick.map((m) => ({ m, mon: box.withLv(m, growthSpeed()), grown: box.effOf(m, growthSpeed()) }));
  if (mine.some((x) => !poke.stageFor(x.grown))) return { ok: false, reason: "알은 싸울 수 없습니다" };
  for (const x of mine) {
    x.mega = megaFormOf(x.m, x.grown); // 💎
    x.perm = Boolean(x.mega) && megaPerm(x.grown, x.m.line); // 마스터 — 늘 메가(에너지 없이)
  }

  const res = gym.challenge(mine, g, Math.random, { budget: megaEnergy() });
  if (!res) return { ok: false, reason: "결투를 시작하지 못했습니다" };
  spendMega(res.megaUsed);

  // 그림 — 내 쪽은 뒷모습도. 판마다 다시 받지 않게 아이마다 한 번씩
  const foe = g.team.map((_, k) => gym.leaderMon(g, k));
  const look = async (x, back) => {
    const d = poke.describe(x.grown, x.mon.line, poke.look(x.mon));
    return { url: await spriteUrl(d), backUrl: back ? await spriteUrl(d, "back") : null };
  };
  const [myArt, foeArt] = await Promise.all([Promise.all(mine.map((x) => look(x, true))), Promise.all(foe.map((x) => look(x, false)))]);
  let prev = [null, null];
  const rounds = res.rounds.map(({ a, b, r }) => {
    // 이어서 나온 쪽은 깎인 체력 · 상태이상을 들고 들어온다 — 화면도 그 체력에서 시작한다
    const st = [prev[0] && prev[0].a === a ? prev[0].status : null, prev[1] && prev[1].b === b ? prev[1].status : null];
    const fighters = [
      { ...r.fighters[0], ...myArt[a], status: st[0], label: r.fighters[0].name },
      { ...r.fighters[1], ...foeArt[b], status: st[1], label: `${prefix}${r.fighters[1].name}` },
    ];
    prev = [{ a, status: r.end[0].status }, { b, status: r.end[1].status }];
    return { a, b, winner: r.winner, turns: r.turns, fighters, log: r.log };
  });
  await Promise.all(rounds.map((x) => megaArt(x.fighters))); // 같은 그림은 디스크 캐시에서
  return { ok: true, win: res.win, mine, rounds, megaUsed: res.megaUsed };
}

/**
 * 도전. ids 는 내 아이 1~3마리, 고른 순서대로 나간다. 계산은 여기서 끝내고 화면에는 판마다의 결투만 넘긴다.
 * 이미 딴 체육관도 다시 도전할 수 있다(보상은 없다). 지면 이번 주 횟수가 하나 준다.
 */
async function gymChallenge(gymId, ids) {
  if (gymId === "road") return roadChallenge(ids);
  if (String(gymId).startsWith("w-")) return weeklyChallenge(gymId, ids);
  const n = gym.GYMS.findIndex((g) => g.id === gymId);
  const g = gym.GYMS[n];
  if (!g) return { ok: false, reason: "없는 체육관입니다" };
  if (!gymOpen(n)) return { ok: false, reason: `${gym.GYMS[n - 1].badge}가 있어야 도전할 수 있습니다` };
  if (gymTriesLeft() <= 0) return { ok: false, reason: "이번 주 도전 횟수를 다 썼습니다. 월요일에 다시 찹니다" };
  const f = await fightLeader(g, ids, 3, `${g.name}의 `);
  if (!f.ok) return f;
  const res = { win: f.win };
  const { mine, rounds } = f;

  let reward = null;
  if (res.win) {
    save.badges = save.badges || [];
    if (!save.badges.includes(g.id)) {
      save.badges.push(g.id);
      save.candyBonus = (save.candyBonus ?? 0) + GYM_CANDY;
      reward = { badge: g.badge, candy: GYM_CANDY, count: save.badges.length };
      // 배지 8개 — 전설의 알 하나. 키우던 아이는 그대로 둔다(상점 알과 달리 바로 바꾸지 않는다)
      if (save.badges.length >= gym.GYMS.length && !save.gymLegend) {
        const line = poke.rollLegend(null, ownedCount());
        const egg = box.make(line, poke.rollNature(), poke.rollShiny(Boolean(save.charm)));
        save.box.push(egg);
        if (!save.seen.includes(line)) save.seen.push(line);
        save.gymLegend = true;
        reward.legend = true;
      }
    }
  } else {
    if (save.gymWeek !== localMonday()) { save.gymWeek = localMonday(); save.gymLoss = 0; }
    save.gymLoss = (save.gymLoss || 0) + 1;
  }
  writeSave();
  refresh(true);
  return {
    ok: true, win: res.win, reward, tries: gymTriesLeft(), max: GYM_TRIES,
    gym: { id: g.id, name: g.name, title: g.title, badge: g.badge, intro: g.intro, win: g.win, lose: g.lose, size: g.team.length },
    mine: mine.map((x) => x.m.id),
    rounds,
  };
}

/* ---------------- 교환 (friend.js encodeTrade) ---------------- */

/**
 * 교환으로 진화하는가. 원작에서 교환으로 진화하는 아이(윤겔라·근육몬·데구리·고우스트 등)가
 * 그 모습으로 오면 다음 단계까지 단번에 자란다. lines.json 의 trade 는 PokéAPI 진화
 * 체인에서 뽑은 "교환하면 진화하는 칸"이다(build-lines).
 */
function tradeEvolves(line, grown) {
  const L = poke.LINES[line];
  const st = poke.stageFor(grown, line);
  return Boolean(L && L.trade && L.trade.includes(st) && poke.STAGES[st + 1]) ? st : -1;
}

/**
 * 보낸다 — 박스에서 빠지고 코드가 나온다. 되돌릴 수 없어서 한 번 묻는다.
 * 실수로 보냈으면 그 코드를 내가 다시 받으면 돌아온다(아래 tradeReceive).
 */
async function tradeSend(id) {
  // 교환 보내기는 길드 몰로 바뀌었다. 이미 보낸 코드는 0.8.x 동안 받을 수 있다(tradeReceive)
  if (id !== "__legacy__") return { ok: false, reason: "교환 보내기는 없어졌습니다. 방 탭의 길드 › 상점 탭의 길드 몰을 쓰세요" };
  const m = box.find(save.box, id);
  if (!m) return { ok: false, reason: "없는 아이입니다" };
  if (save.box.length <= 1) return { ok: false, reason: "마지막 한 마리는 보낼 수 없습니다" };
  const grown = box.effOf(m, growthSpeed());
  if (!poke.stageFor(grown)) return { ok: false, reason: "알은 보낼 수 없습니다" };
  const name = poke.describe(grown, m.line, poke.look(m)).name;
  const r = await dialog.showMessageBox(win && win.isVisible() ? win : null, {
    type: "question",
    buttons: ["보내기", "취소"],
    defaultId: 1,
    cancelId: 1,
    title: "교환 보내기",
    message: `${battle.josa(name, "을를")} 교환으로 보냅니다.`,
    detail:
      "박스에서 빠지고 교환 코드가 나옵니다. 그 코드를 친구에게 보내세요. 실수였다면 그 코드를 내가 다시 받으면 돌아옵니다." +
      (holdName(m.hold) ? `\n\n지니고 있는 ${holdName(m.hold)}도 함께 갑니다.` : ""),
  });
  if (r.response !== 0) return { ok: false };

  const code = friend.encodeTrade({ ...box.withLv(m, growthSpeed()), ot: m.ot || save.trainerName }, grown, save.trainerName);
  save.box = save.box.filter((x) => x.id !== id);
  save.petIds = (save.petIds || []).filter((x) => x !== id);
  if (save.activeId === id) save.activeId = save.box[0].id; // 키우던 아이를 보냈으면 다른 아이가 자란다
  save.tradeSent = [...(save.tradeSent || []), { code, name, at: Date.now() }].slice(-5);
  destroyPet(id);
  writeSave();
  syncPets();
  refresh(true);
  pushDex();
  return { ok: true, code, name };
}

/** 받기 전에 미리 본다 — 누구인지, 교환으로 진화하는지, 이미 받은 코드인지 */
async function tradeInspect(code) {
  const d = friend.decodeTrade(code);
  if (d.error) return { ok: false, reason: d.error };
  const desc = poke.describe(d.grown, d.mon.line, poke.look(d.mon));
  const sp = await poke.spriteWithFallback(desc, CACHE, "anim");
  const evo = d.hold ? -1 : tradeEvolves(d.mon.line, d.grown);
  return {
    ok: true,
    trainer: d.trainer,
    ot: d.ot,
    name: desc.name,
    stage: desc.stage.label,
    shiny: d.mon.shiny,
    url: sp ? pathToFileURL(sp).href : null,
    evolvesTo: evo >= 0 ? poke.LINES[d.mon.line].names[evo + 1] : null,
    stone: Boolean(d.hold),
    shade: Boolean(d.shade),
    used: (save.tradeReceived || []).includes(d.nonce),
    mine: (save.tradeSent || []).some((x) => x.code === d.code),
  };
}

/**
 * 받는다. 같은 코드는 한 번만. 성장량은 난이도와 무관하게 그대로 옮긴다(fed) —
 * 보낸 사람 화면과 같은 모습·레벨로 도착해야 한다.
 * 교환으로 진화하는 모습이면 다음 단계 문턱까지 채워 준다 — 원작의 교환 진화.
 */
function tradeReceive(code) {
  const d = friend.decodeTrade(code);
  if (d.error) return { ok: false, reason: d.error };
  save.tradeReceived = save.tradeReceived || [];
  if (save.tradeReceived.includes(d.nonce)) return { ok: false, reason: "이미 받은 코드입니다. 같은 코드는 한 번만 받을 수 있습니다" };

  let grown = d.grown;
  const evo = d.hold ? -1 : tradeEvolves(d.mon.line, grown);
  const before = poke.describe(grown, d.mon.line, poke.look(d.mon)).name;
  if (evo >= 0) grown = Math.max(grown, poke.stagesOf(d.mon.line)[evo + 1].at);
  const st = poke.stageFor(grown, d.mon.line);
  const { lvGrown, plain, ...dm } = d.mon; // lvGrown 은 세이브에 넣지 않는다 — 아래에서 fed 로 옮긴다. plain 은 hold 로
  const m = {
    id: box.newId(),
    ...dm,
    raw: 0,
    bonus: 0,
    boost: 0,
    fed: grown,
    maxStage: st,
    caughtAt: d.caughtAt || new Date().toISOString().slice(0, 10),
    graduatedAt: null,
    ot: d.ot, // 처음 키운 트레이너
    traded: new Date().toISOString().slice(0, 10),
  };
  if (d.hold) {
    // 같이 온 돌. 멈출 자리가 없는 모습이면(그럴 일은 드물다) 가방에 넣어 준다
    const cap = poke.stoneCap(m.line, grown);
    // 돌을 지닌 채 쌓인 레벨은 fed 로 그대로 옮기고, 모습은 holdCap 에서 멈춘다
    if (cap != null) Object.assign(m, { hold: "everstone", holdCap: cap, fed: Math.max(grown, lvGrown || 0) });
    else save.items = { ...(save.items || {}), everstone: stoneCount() + 1 };
  }
  if (d.shade) m.shade = true; // 🌑 같이 온 빛가림돌 — 졸업해도 원래 색(물건 칸과 따로)
  if (mega.isStone(d.item)) m.hold = d.item; // 💎 같이 온 메가스톤
  save.box.push(m);
  if (!save.seen.includes(m.line)) save.seen.push(m.line);
  save.maxStage[m.line] = Math.max(save.maxStage[m.line] ?? -1, st);
  save.tradeReceived = [...save.tradeReceived, d.nonce].slice(-500);
  writeSave();
  refresh(true);
  pushDex();

  const after = poke.describe(grown, m.line, poke.look(m)).name;
  const mine = (save.tradeSent || []).some((x) => x.code === d.code);
  if (save.notifyEnabled && Notification.isSupported() && evo >= 0) {
    new Notification({ title: `${battle.josa(before, "이가")} 진화했다!`, body: `교환으로 ${after}(으)로 진화했습니다`, silent: false }).show();
  }
  return { ok: true, name: after, before, evolved: evo >= 0, returned: mine };
}

/**
 * 나무열매 먹이기. 싫어하는 맛이면 안 먹는다 — 열매도 그대로 남는다.
 */
function feedBerry(id, key) {
  const m = box.find(save.box, id);
  const b = BERRIES.find((x) => x.k === key);
  if (!m || !b) return { ok: false, reason: "없는 아이나 열매입니다" };
  if (!((save.berries || {})[key] > 0)) return { ok: false, reason: b.n + "이(가) 없습니다" };
  const name = poke.describe(box.effOf(m, growthSpeed()), m.line, poke.look(m)).name;
  const t = tasteOf(m);
  if (t.dislikes === b.f) return { ok: false, reason: `${name}은(는) ${FLAVOR_KO[b.f]}을 싫어해서 먹지 않았습니다` };
  if ((m.boost || 0) >= BOOST_CAP) return { ok: false, reason: `${name}은(는) 배가 불러서 더 먹지 못합니다` };
  const liked = t.likes === b.f;
  m.boost = Math.min(BOOST_CAP, (m.boost || 0) + (liked ? BOOST_LIKED : BOOST_PLAIN));
  save.berries[key] -= 1;
  writeSave();
  refresh(true);
  return {
    ok: true,
    liked,
    message: liked
      ? `${name}은(는) ${b.n}을 맛있게 먹었다! 토큰 경험치 2배가 오래 갑니다`
      : `${name}은(는) ${b.n}을 먹었다. 토큰 경험치 2배`,
  };
}

/* ---------------- 길드 (server/src/guild.js) ----------------
   길드원들의 방과 포켓몬을 모아 본다. 내 방은 "방 사진"(guildSnap)으로 올리고, 남의 방은
   받아서 방 탭이 그대로 그린다. 길드원과는 올려 둔 대표 팀 코드로 바로 친선 배틀을 한다 —
   상대가 꺼져 있어도 된다(친선 배틀은 두 코드만 있으면 같은 결투가 나온다).
   온라인 기능을 켰을 때만 서버에 닿는다. 토큰은 길드 순위용 합계(이번 주·오늘·버닝 몫)만,
   그것도 공개를 켰을 때만 보낸다(guildShare). 기록(로그) 자체는 보내지 않는다. */

const httpBase = () => onlineCfg().relay.replace(/^ws(s?):/, "http$1:").replace(/\/+$/, "");
const guildCall = (path, body) => serverCall("/guild" + path, body);

/** 중계 서버에 HTTP 로 묻는다 — 길드 · 지갑 · 몰이 같이 쓴다 */
async function serverCall(path, body) {
  if (!onlineCfg().enabled) return { ok: false, reason: "설정 › 온라인 기능을 켜야 쓸 수 있습니다", offline: true };
  try {
    const res = await fetch(httpBase() + path, {
      method: body ? "POST" : "GET",
      headers: body ? { "content-type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(10_000),
    });
    const text = await res.text().catch(() => "");
    let j = null;
    try { j = JSON.parse(text); } catch {}
    if (j) return { ...j, status: res.status };
    // 길드가 생기기 전 서버는 모르는 주소에 이름표만 돌려준다
    if (text.startsWith("PokeTokenBar relay")) return { ok: false, reason: "이 중계 서버는 아직 길드를 모릅니다. 서버를 새로 배포해야 합니다(server/README.md)" };
    return { ok: false, reason: `서버 응답을 읽지 못했습니다 (${res.status})` };
  } catch {
    return { ok: false, reason: "서버에 닿지 못했습니다. 인터넷이나 설정 › 온라인 기능의 서버 주소를 확인해 주세요" };
  }
}

/**
 * 길드에 올리는 대표 팀 코드 — 방에 둔 첫 아이(없으면 키우는 아이).
 * 친선 코드는 만들 때마다 nonce 가 달라서, 아이·레벨이 그대로면 전에 만든 걸 다시 쓴다.
 * 안 그러면 갱신할 때마다 코드가 바뀌어 매번 올리게 된다.
 */
let guildTeam = { key: "", code: "" };

/**
 * 길드 대표 포켓몬 — 길드 홀에 서고, 길드원 결투 · 레이드에서 남의 도전에 함께 나가는 아이.
 * 길드 탭에서 고른 아이(save.guildRep). 안 골랐거나 그 아이가 없어졌으면(팔았거나 맡겼으면) 방의 첫 아이
 */
const guildRepPicked = () => {
  const m = save.guildRep && box.find(save.box, save.guildRep);
  return m && !isEggMon(m) ? m : null;
};
const guildRepMon = () => guildRepPicked() || box.find(save.box, room.monsIn(save, isEggMon)[0]) || box.active(save);

function guildTeamCode() {
  const m = guildRepMon();
  if (!m || isEggMon(m)) return "";
  const grown = box.effOf(m, growthSpeed());
  const p = profile.build(box.withLv(m, growthSpeed()), grown);
  const key = [m.id, poke.stageFor(grown, m.line), p ? p.level : 0, (m.tmMoves || []).length, (m.moveSet || []).join("."), (m.moveForgot || []).join("."), m.nature, save.trainerName, m.hold || "", m.shade ? "shade" : "", megaOn(), m.form || ""].join("|");
  if (guildTeam.key !== key) guildTeam = { key, code: friend.encode(codeMon(m), grown, save.trainerName) };
  return guildTeam.code;
}

/**
 * 레이드 후보 — 남의 도전에서 함께 나갈 아이들(대표 빼고 RAID_LINEUP - 1 마리).
 * 레벨 높은 순(같으면 많이 자란 순). 받는 쪽이 대표와 합쳐 다시 레벨 순으로 세운다(raidAttack) — 방 배치와 상관없이.
 * 대표 코드처럼 아이 · 레벨이 그대로면 전에 만든 코드를 다시 쓴다.
 */
let guildBench = { key: "", codes: [] };
function guildBenchCodes() {
  const rep = guildRepMon();
  const sp = growthSpeed();
  const pick = save.box
    .filter((m) => m && m !== rep && raidFighter(m.id))
    .map((m) => { const grown = box.effOf(m, sp), p = profile.build(box.withLv(m, sp), grown); return { m, grown, p, lv: p ? p.level : 0 }; })
    .sort((a, b) => b.lv - a.lv || b.grown - a.grown)
    .slice(0, RAID_LINEUP - 1);
  const rows = pick.map(({ m, grown, p }) => {
    return { m, grown, key: [m.id, poke.stageFor(grown, m.line), p ? p.level : 0, (m.tmMoves || []).length, (m.moveSet || []).join("."), (m.moveForgot || []).join("."), m.nature, m.hold || "", m.shade ? "shade" : "", m.form || ""].join("|") };
  });
  const key = rows.map((x) => x.key).join(",") + "|" + save.trainerName + "|" + megaOn();
  if (guildBench.key !== key) guildBench = { key, codes: rows.map(({ m, grown }) => friend.encode(codeMon(m), grown, save.trainerName)) };
  return guildBench.codes;
}

/** 이 모습을 만났나 — 디지털 월드는 길마다 지나온 모습을 모아서(같은 디지몬이 여러 길에 있다) */
function seenTest() {
  const ids = poke.seenIds ? poke.seenIds(save.maxStage) : null;
  const evo = ids ? null : evoSeen();
  return (sp) => (ids ? ids.has(sp.dexId) : sp.evo ? evo.has(sp.dexId) : (save.maxStage[sp.line] ?? -1) >= sp.stage);
}

/**
 * 🌅 만난 진화 갈래(엘레이드 · 눈여아) 번호 — 그 모습까지 키운 아이가 박스에 있거나 그 모습으로 졸업했으면.
 * 한 번 만나면 save.evoSeen 에 남긴다(놓아줘도 도감은 그대로)
 */
function evoSeen() {
  const seen = new Set(save.evoSeen || []);
  const n = seen.size;
  for (const m of save.box || []) {
    if (!m || !m.form || isEggMon(m)) continue;
    const d = poke.describe(box.effOf(m, growthSpeed()), m.line, poke.look(m));
    const f = forms.byId(d.dexId);
    if (f && f.evo) seen.add(f.id);
  }
  for (const g of save.graduated || []) { const f = forms.byId(g.dexId); if (f && f.evo) seen.add(f.id); }
  if (seen.size !== n) save.evoSeen = [...seen]; // 다음 저장 때 같이 남는다
  return seen;
}

const dexCount = () => ({
  seen: dexSpecies().filter(seenTest()).length,
  total: dexSpecies().length,
});

/*
 * 🎖️ 칭호 — 조건에 쓸 숫자들(titles.js DEFS 의 n). 레이드 막타 · 방 꾸미기만 따로 세고 나머지는 세이브에 이미 있다.
 * 박스에 있는 아이로 세는 것(색다른 · 전설 · 메가)도 한 번 얻으면 놓아줘도 칭호는 남는다
 */
function titleCtx() {
  const bx = save.box || [];
  if (save.decoN == null) { decoTick(); save.decoN--; } // 처음 — 가진 가구 수에서 시작
  return {
    lastHits: save.lastHits || 0,
    deco: save.decoN || 0,
    badges: (save.badges || []).length,
    champ: (save.champion || {}).clears || 0,
    dex: dexCount().seen,
    grads: (save.graduated || []).length,
    wins: ((save.friendRecord || {}).w || 0) + bx.reduce((a, m) => a + ((m.record || {}).w || 0), 0),
    weekTop: (save.weekTop || []).length,
    couple: coupleLive() ? coupleDays(save.couple.since) : 0, // 💞 맺은 지 며칠째(헤어지면 0 — 칭호도 지운다)
    shiny: bx.filter((m) => m.shiny && !isEggMon(m)).length,
    legend: bx.filter((m) => !isEggMon(m) && (poke.LINES[m.line] || {}).legendary).length,
    mega: world.isDigimon ? 0 : bx.filter((m) => mega.stoneForm(m.hold)).length,
    tokens: lastTotal || 0,
    quizRight: (save.quiz || {}).right || 0, // 🧠 퀴즈 맞힌 수
    quizBest: (save.quiz || {}).best || 0, // 🧠 퀴즈 가장 긴 연속 정답
  };
}
/** 칭호 보기 — 새로 넘긴 조건이 있으면 이때 준다(fresh: 화면이 "새 칭호" 알림을 띄운다) */
function titleView() {
  const ctx = titleCtx();
  const fresh = titles.award(save, ctx);
  if (fresh.length) writeSave();
  return { ...titles.view(save, ctx), fresh };
}

/** 내 방 사진. 서버가 꼴을 다시 본다(guild.js cleanSnap) */
function guildSnap() {
  const st = roomState();
  // 고른 대표 포켓몬을 맨 앞에 — 홀에는 첫 아이가 선다(방에 두지 않은 아이면 방 사진에도 같이 나온다)
  const rep = guildRepPicked();
  const ids = rep ? [rep.id, ...st.mons.filter((id) => id !== rep.id)].slice(0, 5) : st.mons;
  const mons = ids
    .map((id) => box.find(save.box, id))
    .filter(Boolean)
    .map((m) => {
      const e = box.effOf(m, growthSpeed());
      const d = poke.describe(e, m.line, poke.look(m));
      const p = profile.build(box.withLv(m, growthSpeed()), e);
      return { line: m.line, dexId: d.dexId, name: m.nick || d.name, shiny: d.isShiny, stage: d.stage.key, level: p ? p.level : 1 }; // ✏️ 길드원 · 커플에게도 별명으로
    });
  return {
    trainer: save.trainerName || "",
    theme: st.theme,
    furni: st.furni.filter((f) => f.on).map((f) => f.id),
    statue: st.furni.some((f) => f.id === "statue" && f.on) ? st.statue : null,
    pos: Object.fromEntries(Object.entries(st.pos || {}).filter(([id]) => st.furni.some((f) => f.id === id && f.on))), // 놓은 가구의 옮긴 자리만
    mons,
    dex: dexCount(),
    graduated: st.graduated,
    lastGrad: st.lastGrad || "",
    wins: st.wins,
    team: guildTeamCode(),
    bench: guildBenchCodes(), // 레이드에서 대표가 쓰러지면 나갈 아이들
    // 공개를 끈 사람은 아예 보내지 않는다 — 서버에도 남지 않는다
    usage: save.guildShare !== false && guildUsage ? guildUsage : null,
    weekTop: (save.weekTop || []).length,
    mate: mateArt(), // 💞 커플 액자 · 커플티에 그릴 상대 대표(종 · 이로치)와 커플티에 찍는 상대 애칭
    av: avatar.shown(avatar.normalize(save), avatarCtx()), // 🧑 아바타 부품 번호(꺼 두었으면 null)
    badges: (save.badges || []).length, // 체육관 배지 수 — 길드원 목록 · 방의 배지 진열장
    champ: (save.champion || {}).clears || 0, // 챔피언 횟수
    walletId: (save.wallet && save.wallet.id) || "", // 길드 주간 코인 보상을 넣을 곳
    title: titles.worn(save), // 🎖️ 달고 있는 칭호(번호만 — 받은 쪽이 titles.js 표로 그린다)
  };
}

/**
 * 길드 순위에 올릴 내 사용량 — 합계뿐이다(이번 주 · 오늘 · 이번 주 중 버닝타임에 쓴 몫 ·
 * 칭호용 시간대별 몫: 아침 6~10 · 코어 10~16 · 야근 18~24 · 새벽 0~6시). 버닝 몫도 시간대도
 * 내 버닝타임 설정과 상관없이 고정이다(burning.GUILD_TIME — 10~16시 · 18시~자정) — 사람마다 다르면
 * 견줄 수 없고, 하루 종일 버닝으로 잡은 사람이 🔥 몫 · 버닝 MVP 를 다 가져간다(0.19.0 전에는 내 설정으로 셌다).
 * 주는 홈의 "이번 주"와 같은 월요일 0시 시작. 언제 기준인지(weekKey·dayKey)를 같이 보내서
 * 지난주에 마지막으로 올린 사람의 숫자가 이번 주 순위에 섞이지 않게 한다.
 */
let guildUsage = null;
const dayKey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
function weekUsage(u) {
  const now = new Date();
  const monday = new Date(now);
  monday.setHours(0, 0, 0, 0);
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
  const prevMonday = new Date(monday);
  prevMonday.setDate(prevMonday.getDate() - 7);
  /** [from, to) 사이의 합계 — 전체 · 버닝 몫 · 시간대별 몫 */
  const sum = (from, to) => {
    const s = { week: 0, burn: 0, morning: 0, core: 0, night: 0, dawn: 0 };
    for (const e of u.events || []) {
      if (e.t < from || e.t >= to) continue;
      s.week += e.n;
      if (burning.multAt(e.t, burning.GUILD_TIME) > 1) s.burn += e.n; // 모두 같은 시간 — 내 설정(burn)이 아니다
      const h = new Date(e.t).getHours();
      if (h < 6) s.dawn += e.n;
      else if (h < 10) s.morning += e.n;
      else if (h < 16) s.core += e.n;
      else if (h >= 18) s.night += e.n;
    }
    for (const k of Object.keys(s)) s[k] = Math.round(s[k]);
    return s;
  };
  const cur = sum(monday.getTime(), Infinity);
  return {
    ...cur,
    week: Math.round(u.week || 0), // 홈의 "이번 주"와 같은 값
    today: Math.round(u.today || 0),
    weekKey: dayKey(monday),
    weekStart: monday.getTime(), // 내 PC 시간대의 월요일 0시 — 서버가 "지난주에 이미 길드원이었나"를 이걸로 본다
    dayKey: dayKey(now),
    // 지난주 최종 합계. 주가 바뀌기 직전 몇 분(마지막으로 올린 뒤 쓴 몫)이나, 일요일 밤 앱이
    // 꺼져 있던 동안 쓴 몫이 지난주 칸에 빠지지 않게 서버가 이걸로 지난주를 마무리한다.
    // 이번 주 내내 같은 값이라 이것 때문에 더 자주 올리지는 않는다
    prev: { ...sum(prevMonday.getTime(), monday.getTime()), weekKey: dayKey(prevMonday) },
  };
}

/** 내 칸 열쇠가 더는 안 맞는다 — 내보내졌거나 길드가 없어졌다. 화면이 알려 주고 지운다 */
function guildGone(r) {
  if (save.guild && (r.status === 403 || r.status === 404)) {
    save.guild.gone = r.status === 404 ? "길드가 없어졌습니다" : "길드에서 내보내졌습니다";
    writeSave();
    refresh(true);
  }
}

/**
 * 지갑 열쇠를 같이 보낼 때 — 서버가 그 지갑이 정말 내 것인지 본다(열쇠는 저장하지 않는다).
 *   - 아직 길드에서 내 지갑이 확인되지 않았을 때: 확인되면 주간 보상 · 목표 보상이 그 지갑으로 간다
 *   - 방에 코인 꾸미기가 있을 때: 정말 산 것인지 보고 안 산 것은 지운다(guild.js checkDeco)
 * 둘 다 아니면 보내지 않는다
 */
const walletKeyFor = (snap, g = save.guild) =>
  save.wallet && save.wallet.key && (!(g && g.walletOk) || room.isCoin(snap.theme) || snap.furni.some(room.isCoin)) ? { walletKey: save.wallet.key } : {};

let guildPushed = { body: "", room: "", at: 0 };
/**
 * 바뀐 게 있으면 올린다. 갱신마다 불리지만 같으면 보내지 않는다.
 * 방이 바뀌면 1분에 한 번까지, 토큰 합계만 바뀌면 5분에 한 번까지 — 토큰은 쓰는 동안
 * 늘 바뀌어서, 그대로 두면 길드원 모두가 1분마다 서버를 두드린다.
 */
async function guildPush(force = false) {
  if (world.isDigimon) return; // 길드 기록은 포켓몬 세계 기준 — 디지털 월드의 박스로 덮지 않는다
  const g = save.guild;
  if (!g || g.gone || !onlineCfg().enabled || !save.trainerName) return;
  const snap = guildSnap();
  const body = JSON.stringify(snap);
  const roomPart = JSON.stringify({ ...snap, usage: snap.usage ? true : null });
  const gap = roomPart !== guildPushed.room ? 60_000 : 5 * 60_000;
  if (!force && (body === guildPushed.body || Date.now() - guildPushed.at < gap)) return;
  guildPushed = { body, room: roomPart, at: Date.now() };
  const r = await guildCall(`/${g.code}/update`, { memberId: g.memberId, key: g.key, member: snap, ...walletKeyFor(snap) });
  if (r.ok && Boolean(r.leader) !== Boolean(g.leader)) { g.leader = Boolean(r.leader); writeSave(); }
  if (r.ok && r.walletOk != null && Boolean(r.walletOk) !== Boolean(g.walletOk)) { g.walletOk = Boolean(r.walletOk); writeSave(); }
  if (!r.ok) {
    if (r.status === 429) guildPushed.body = guildPushed.room = ""; // 너무 잦았다 — 다음 갱신 때 다시
    guildGone(r);
  }
  guildPushOthers(snap, force).catch(() => {});
  return r;
}

/* ---------------- 🏰 여러 길드 ---------------- */

const MAX_GUILDS = 5; // 지금 길드 + 다른 길드
let otherPushed = new Map(); // code → { body, at }
const myGuilds = () => [save.guild, ...(save.guilds || [])].filter(Boolean);

/**
 * 지금 보고 있지 않은 길드에도 내 칸을 올린다 — 그 길드의 홀 · 방 · 주간 순위에 내가 그대로 있게.
 * 지금 길드보다 드물게(바뀐 게 있으면 10분에 한 번). 주간 보상은 서버가 지갑마다 한 길드에서만 준다
 */
async function guildPushOthers(snap, force = false) {
  for (const g of save.guilds || []) {
    if (g.gone) continue;
    const body = JSON.stringify(snap);
    const p = otherPushed.get(g.code);
    if (!force && p && (p.body === body || Date.now() - p.at < 10 * 60_000)) continue;
    otherPushed.set(g.code, { body, at: Date.now() });
    const r = await guildCall(`/${g.code}/update`, { memberId: g.memberId, key: g.key, member: snap, ...walletKeyFor(snap, g) });
    if (r.ok) {
      let dirty = false;
      if (Boolean(r.leader) !== Boolean(g.leader)) { g.leader = Boolean(r.leader); dirty = true; }
      if (r.walletOk != null && Boolean(r.walletOk) !== Boolean(g.walletOk)) { g.walletOk = Boolean(r.walletOk); dirty = true; }
      if (dirty) writeSave();
    } else if (r.status === 403 || r.status === 404) {
      g.gone = r.status === 404 ? "길드가 없어졌습니다" : "길드에서 내보내졌습니다";
      writeSave();
      refresh(true);
    } else if (r.status === 429) otherPushed.delete(g.code);
  }
}

/** 새로 든 길드를 지금 길드로 — 보던 길드는 다른 길드 목록으로 */
function guildAdd(g) {
  if (save.guild && !save.guild.gone) save.guilds = [save.guild, ...(save.guilds || []).filter((x) => x.code !== save.guild.code)];
  save.guilds = (save.guilds || []).filter((x) => x.code !== g.code);
  save.guild = g;
  guildPushed = { body: "", room: "", at: Date.now() };
  guildCache = null;
}

/** 더 들 수 있나 — 이미 든 길드 · 칸 수 */
function guildRoomFor(code) {
  const live = myGuilds().filter((g) => !g.gone);
  if (code && live.some((g) => g.code === code)) return { ok: false, reason: "이미 들어가 있는 길드입니다" };
  if (live.length >= MAX_GUILDS) return { ok: false, reason: `길드는 ${MAX_GUILDS}곳까지 들 수 있습니다. 한 곳을 나간 뒤에 들어가 주세요` };
  return { ok: true };
}

/** 🏰 보는 길드 바꾸기 — 홀 · 결투 · 몰 · 레이드가 그 길드 것이 된다 */
function guildSwitch(code) {
  const g = (save.guilds || []).find((x) => x.code === String(code || ""));
  if (!g) return { ok: false, reason: "들어가 있지 않은 길드입니다" };
  save.guilds = [...(save.guild ? [save.guild] : []), ...save.guilds.filter((x) => x !== g)];
  save.guild = g;
  guildPushed = { body: "", room: "", at: 0 };
  guildCache = null;
  writeSave();
  refresh(true);
  guildPush(true).catch(() => {});
  return { ok: true, message: `🏰 ${g.name}(으)로 왔습니다` };
}

function setTrainer(trainer) {
  const t = String(trainer || "").trim().slice(0, 16);
  if (!t) return false;
  save.trainerName = t;
  return true;
}

async function guildCreate({ name, trainer, listed = false } = {}) {
  const room0 = guildRoomFor(null); // 🏰 여러 길드 — 칸이 남았나
  if (!room0.ok) return room0;
  if (!setTrainer(trainer)) return { ok: false, reason: "트레이너 이름을 넣어 주세요" };
  if (!String(name || "").trim()) return { ok: false, reason: "길드 이름을 넣어 주세요" };
  const snap = guildSnap();
  const r = await guildCall("", { name: String(name).trim().slice(0, 20), listed: Boolean(listed), member: snap, ...walletKeyFor(snap) });
  if (!r.ok) return r;
  guildAdd({ code: r.code, name: r.name, memberId: r.memberId, key: r.key, leader: true, walletOk: Boolean(r.walletOk) });
  writeSave();
  refresh(true);
  return { ok: true, code: r.code, message: `길드 "${r.name}"를 만들었습니다. ${r.listed ? "길드 목록에 올렸습니다" : "코드를 친구에게 알려 주세요"}` };
}

async function guildJoin({ code, trainer } = {}) {
  if (!setTrainer(trainer)) return { ok: false, reason: "트레이너 이름을 넣어 주세요" };
  const c = String(code || "").toUpperCase().replace(/^GLD-?/, "").replace(/[^A-Z0-9]/g, "");
  if (!/^[A-HJ-NP-Z2-9]{8}$/.test(c)) return { ok: false, reason: "길드 코드는 8글자입니다 (예: GLD-ABCD2345)" };
  const room0 = guildRoomFor(c); // 🏰 여러 길드 — 이미 든 길드 · 칸 수
  if (!room0.ok) return room0;
  const snap = guildSnap();
  const r = await guildCall(`/${c}/join`, { member: snap, ...walletKeyFor(snap) });
  if (!r.ok) return r;
  guildAdd({ code: c, name: r.name, memberId: r.memberId, key: r.key, leader: false, walletOk: Boolean(r.walletOk) });
  writeSave();
  refresh(true);
  return { ok: true, message: `길드 "${r.name}"에 들어왔습니다` };
}

/**
 * 길드 목록 — 길드장이 목록에 올린 길드들(server/src/directory.js). 코드를 몰라도 골라 들어간다.
 * 목록에는 길드 요약만 있다(이름 · 소개 · 인원 · 길드장 이름 · 이번 주 활동한 인원 · 홀 장식 수)
 */
async function guildList() {
  const r = await serverCall("/guilds");
  if (!r.ok) return { ok: false, reason: r.offline ? r.reason : "길드 목록을 불러오지 못했습니다" };
  return { ok: true, guilds: r.guilds || [], now: r.now || Date.now() };
}

/**
 * 길드 랭킹 — 목록에 올린 길드끼리, 내 PC 의 이번 주와 지난주(server/src/directory.js).
 * 길드마다 합계 · 쓴 사람 수 · 목표 진행만 온다. 줄 세우는 기준은 화면이 고른다
 */
async function guildRank() {
  const r = await serverCall("/guilds/rank?week=" + localMonday());
  if (!r.ok) return { ok: false, reason: r.offline || r.status === 400 ? r.reason : "길드 랭킹을 불러오지 못했습니다" };
  return { ok: true, week: r.week, prev: r.prev, guilds: r.guilds || [] };
}

/** 내 길드를 목록에 올리기 · 내리기, 소개 글 — 길드장만 */
async function guildListing({ listed, intro } = {}) {
  const g = save.guild;
  if (!g || g.gone) return { ok: false, reason: "길드에 들어가 있지 않습니다" };
  if (!g.leader) return { ok: false, reason: "길드장만 바꿀 수 있습니다" };
  const r = await guildCall(`/${g.code}/listing`, { memberId: g.memberId, key: g.key, listed: Boolean(listed), intro: String(intro || "").trim().slice(0, 60) });
  if (!r.ok) { guildGone(r); return r; }
  return { ok: true, listed: r.listed, intro: r.intro, message: r.listed ? "길드 목록에 올렸습니다 — 누구나 목록에서 찾아 들어올 수 있습니다" : "길드 목록에서 내렸습니다 — 코드로만 들어올 수 있습니다" };
}

async function guildLeave() {
  const g = save.guild;
  if (!g) return { ok: true };
  await marketReclaimAll().catch(() => {}); // 몰에 맡겨 둔 아이부터 돌려받는다(내보내졌어도 지갑 열쇠로)
  if (!g.gone) {
    const r = await guildCall(`/${g.code}/leave`, { memberId: g.memberId, key: g.key });
    // 이미 내보내졌거나 길드가 없으면 서버에 지울 것도 없다 — 내 쪽만 지우면 된다
    if (!r.ok && r.status !== 403 && r.status !== 404) return r;
  }
  // 🏰 다른 길드가 있으면 그 길드로 — 내보내진(gone) 길드보다 남아 있는 길드부터
  const rest = (save.guilds || []).filter((x) => x.code !== g.code);
  const next = rest.find((x) => !x.gone) || rest[0] || null;
  save.guilds = rest.filter((x) => x !== next);
  save.guild = next;
  otherPushed.delete(g.code);
  guildPushed = { body: "", room: "", at: 0 };
  guildCache = null;
  writeSave();
  refresh(true);
  if (next) guildPush(true).catch(() => {});
  return { ok: true, message: next ? `길드 "${g.name}"에서 나왔습니다 — 🏰 ${next.name}(으)로 왔습니다` : "길드에서 나왔습니다" };
}

/**
 * 트레이너 이름 바꾸기 — 길드에 들어간 뒤에도. 바로 길드에 올린다(방 사진의 trainer).
 * 이미 지난 주간 기록 · 몰에 올려 둔 매물 · 이미 만든 친선 코드에는 옛 이름이 남는다
 */
async function guildRename(trainer) {
  const before = save.trainerName;
  if (!setTrainer(trainer)) return { ok: false, reason: "트레이너 이름을 넣어 주세요" };
  if (save.trainerName === before) return { ok: true, message: "이름이 그대로입니다" };
  writeSave();
  refresh(true);
  if (!save.guild || save.guild.gone) return { ok: true, message: `이름을 "${save.trainerName}"(으)로 바꿨습니다` };
  const r = await guildPush(true).catch(() => null);
  if (r && r.status === 429) return { ok: true, message: `이름을 "${save.trainerName}"(으)로 바꿨습니다. 길드에는 잠시 뒤에 올라갑니다` };
  if (r && !r.ok) return { ok: false, reason: `이름은 바꿨지만 길드에 올리지 못했습니다 — ${r.reason || "다음 갱신 때 다시 올립니다"}` };
  return { ok: true, message: `이름을 "${save.trainerName}"(으)로 바꿨습니다` };
}

/** 길드 대표 포켓몬 고르기 — id 가 없으면 방의 첫 아이로 */
async function guildRep(id) {
  const m = id ? box.find(save.box, String(id)) : null;
  if (id && (!m || isEggMon(m))) return { ok: false, reason: "고를 수 없는 아이입니다(알은 대표가 될 수 없습니다)" };
  save.guildRep = m ? m.id : null;
  writeSave();
  refresh(true);
  const r = await guildPush(true).catch(() => null);
  const name = (() => { const x = guildRepMon(); return x ? poke.describe(box.effOf(x, growthSpeed()), x.line, poke.look(x)).name : ""; })();
  const later = r && r.status === 429 ? " — 조금 뒤에 길드에 올라갑니다" : "";
  return { ok: true, message: m ? `길드 대표 포켓몬을 ${name}(으)로 정했습니다${later}` : `길드 대표 포켓몬은 방의 첫 아이(${name})입니다${later}` };
}

async function guildShare(on) {
  save.guildShare = Boolean(on);
  writeSave();
  refresh(true);
  await guildPush(true).catch(() => {});
  return { ok: true, message: on ? "길드 순위에 내 토큰 합계를 공개합니다" : "길드 순위에서 내 토큰 합계를 감췄습니다" };
}

async function guildKick(target) {
  const g = save.guild;
  if (!g || !g.leader) return { ok: false, reason: "길드장만 내보낼 수 있습니다" };
  const r = await guildCall(`/${g.code}/kick`, { memberId: g.memberId, key: g.key, target });
  return r.ok ? { ok: true, message: "내보냈습니다" } : r;
}

/**
 * 길드 보기 — 길드원마다 방을 그릴 수 있는 꼴로 바꾼다. 스프라이트는 내 PC 캐시에서
 * (처음 보는 종이면 받아서). 남의 팀 코드는 화면에 넘기지 않고 여기 둔다(결투에만 쓴다).
 */
let guildCache = null; // { members: Map(id → team) }
async function guildView() {
  const g = save.guild;
  if (!g) return { ok: false, reason: "길드에 들어가 있지 않습니다" };
  if (g.gone) return { ok: false, gone: g.gone, reason: g.gone };
  // 길드 코인 보상을 받을 지갑 — 없으면 만든다(상점 탭을 한 번도 안 연 길드원도 받게)
  if (!save.wallet) await walletEnsure().catch(() => {});
  await guildPush(!g.walletOk && Boolean(save.wallet)).catch(() => {}); // 내 칸이 최신이어야 다른 사람이 보는 내 방도 맞다. 지갑이 아직 확인 전이면 바로 올린다
  const r = await guildCall(`/${g.code}`);
  if (!r.ok) {
    guildGone(r);
    return r;
  }
  if (!r.members.some((m) => m.id === g.memberId)) {
    guildGone({ status: 403 });
    return { ok: false, gone: "길드에서 내보내졌습니다", reason: "길드에서 내보내졌습니다" };
  }
  const leader = r.leader === g.memberId;
  if (leader !== Boolean(g.leader) || r.name !== g.name) { g.leader = leader; g.name = r.name; writeSave(); }

  // 끝난 주(이번 주보다 앞)에서 내가 1위였으면 메달을 받는다. 한 주에 한 번만
  const thisWeek = guildUsage ? guildUsage.weekKey : "";
  save.weekTop = save.weekTop || [];
  let medal = false;
  for (const wk of r.weeks || []) {
    if (!thisWeek || wk.key >= thisWeek) continue;
    const top = (wk.rows || []).reduce((a, x) => (x.week > (a ? a.week : 0) ? x : a), null);
    if (top && top.id === g.memberId && !save.weekTop.some((x) => x.guild === g.code && x.week === wk.key)) {
      save.weekTop.push({ guild: g.code, week: wk.key });
      medal = true;
    }
  }
  if (medal) { writeSave(); refresh(true); }

  const url = async (dexId, shiny, kind) => {
    const p = await poke.spriteWithFallback({ dexId, isShiny: shiny }, CACHE, kind).catch(() => null);
    return p ? pathToFileURL(p).href : null;
  };
  guildCache = { members: new Map() };
  const members = await Promise.all(r.members.map(async (m) => {
    const s = m.snap || {};
    guildCache.members.set(m.id, s.team || "");
    const mons = await Promise.all((s.mons || []).map(async (x, i) => ({
      id: m.id + ":" + i,
      dexId: x.dexId, // 홀 마스코트 석상이 쓴다
      name: x.name,
      shiny: x.shiny,
      stageKey: x.stage,
      profile: { level: x.level },
      url: await url(x.dexId, x.shiny, "still"),
      animUrl: await url(x.dexId, x.shiny, "anim"),
    })));
    return {
      id: m.id,
      me: m.id === g.memberId,
      leader: m.id === r.leader,
      trainer: s.trainer,
      title: s.title || "", // 🎖️
      updated: m.updated,
      canBattle: Boolean(s.team) && m.id !== g.memberId,
      usage: s.usage || null, // 공개를 끈 사람은 null
      room: { theme: s.theme, furni: s.furni || [], statue: s.statue || null, pos: s.pos || {}, mons, dex: s.dex || { seen: 0, total: 0 }, wins: s.wins || 0, graduated: s.graduated || 0, lastGrad: s.lastGrad || "", weekTop: s.weekTop || 0, badges: s.badges || 0, champ: s.champ || 0, mate: s.mate || null, who: s.trainer || "", av: avatar.clean(s.av) }, // 💞 커플 가구의 상대 대표 · 커플티 이름 · 🧑 아바타
    };
  }));
  // 공동 목표 — 이번 주(내 PC 의 월요일)와, 끝난 주 중 가장 최근 것. 이룬 주는 한 번 알린다
  const week = thisWeek || localMonday();
  const goalCoins = r.goalCoins || [10, 20, 35];
  const lastWk = (r.weeks || []).find((wk) => wk.key < week && wk.goal);
  const lastGoal = lastWk ? { key: lastWk.key, ...lastWk.goal, coins: lastWk.goal.reached ? goalCoins[lastWk.goal.reached - 1] : 0 } : null;
  save.goalSeen = save.goalSeen || [];
  let goalNew = null;
  if (lastGoal && lastGoal.reached && !save.goalSeen.includes(g.code + ":" + lastGoal.key)) {
    save.goalSeen = [...save.goalSeen, g.code + ":" + lastGoal.key].slice(-30);
    goalNew = lastGoal;
    writeSave();
  }
  const me = r.members.find((m) => m.id === g.memberId);
  // 주간 기록 — 끝난 주마다 그 주의 대표 포켓몬(서버가 주마다 적어 둔 mon) 그림. 없는 주(옛 기록)는 화면이 지금 대표로 대신한다
  const weeks = await Promise.all((r.weeks || []).map(async (wk) => (wk.key >= week ? wk : {
    ...wk,
    rows: await Promise.all((wk.rows || []).map(async (x) => (x.mon && x.mon.dexId ? { ...x, monUrl: await url(x.mon.dexId, Boolean(x.mon.shiny), "still") } : x))),
  })));
  return {
    ok: true, code: r.code, name: r.name, max: r.max, leader, members, weeks, thisWeek: week, medal, now: r.now,
    listed: Boolean(r.listed), intro: r.intro || "",
    goal: (r.goals || {})[week] || null, goalCoins, lastGoal, goalNew,
    hall: r.hall || { funds: {}, owned: [], theme: null, donors: {} }, hallItems: HALL.items, hallMarks: HALL.marks,
    walletOk: Boolean(me && me.walletOk), hasWallet: Boolean(save.wallet), coins: coinCache ? coinCache.balance : null,
    raid: r.raid ? await raidOut(r.raid) : null,
    rep: (guildRepMon() || {}).id || null, repPicked: Boolean(guildRepPicked()), // 길드 대표 포켓몬
  };
}

/** 내 PC 시간대의 이번 주 월요일 — weekUsage 와 같은 꼴 */
function localMonday() {
  const monday = new Date();
  monday.setHours(0, 0, 0, 0);
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
  return dayKey(monday);
}

/** 홀 꾸미기 모금함에 코인을 넣는다. 남은 만큼만 빠진다(서버가 정한다) */
async function hallDonate({ item, amount } = {}) {
  const g = save.guild;
  if (!g || g.gone) return { ok: false, reason: "길드에 들어가 있지 않습니다" };
  const it = HALL.items.find((x) => x.id === item);
  if (!it) return { ok: false, reason: "없는 장식입니다" };
  amount = Math.floor(Number(amount) || 0);
  if (amount < 1) return { ok: false, reason: "🪙1 이상 넣어 주세요" };
  if (coinCache && amount > coinCache.balance) {
    if (coinCache.balance < 1) return { ok: false, reason: "넣을 코인이 없습니다" };
    amount = coinCache.balance; // "직접"에 크게 적었으면 가진 만큼만
  }
  const e = await walletEnsure();
  if (!e.ok) return e;
  const r = await guildCall(`/${g.code}/hall/donate`, { memberId: g.memberId, key: g.key, walletId: save.wallet.id, walletKey: save.wallet.key, item, amount });
  if (!r.ok) { guildGone(r); return r; }
  coinCache = { balance: r.balance, at: Date.now() };
  refresh(true);
  const back = r.refunded ? ` (먼저 다 모여서 🪙${r.refunded}은 돌려받았습니다)` : "";
  if (r.done) return { ok: true, done: true, hall: r.hall, message: `🎉 ${it.name} 모금이 다 모였습니다! 홀에 놓였습니다${back}` };
  return { ok: true, hall: r.hall, message: r.used ? `${it.name}에 🪙${r.used}을 보탰습니다 (🪙${r.balance} 남음)${back}` : `이미 다 모였습니다${back}` };
}

/** 홀 배경 고르기 — 길드장만. "stone" 은 기본 돌 홀 */
async function hallTheme(theme) {
  const g = save.guild;
  if (!g || g.gone) return { ok: false, reason: "길드에 들어가 있지 않습니다" };
  const r = await guildCall(`/${g.code}/hall/theme`, { memberId: g.memberId, key: g.key, theme });
  if (!r.ok) return r;
  return { ok: true, hall: r.hall, message: "홀 배경을 바꿨습니다" };
}

/** 길드 마크 고르기 — 길드장만. 홀 깃발에 찍힌다 */
async function hallMark(mark) {
  const g = save.guild;
  if (!g || g.gone) return { ok: false, reason: "길드에 들어가 있지 않습니다" };
  if (!HALL.marks.some((m) => m.id === mark)) return { ok: false, reason: "없는 마크입니다" };
  const r = await guildCall(`/${g.code}/hall/mark`, { memberId: g.memberId, key: g.key, mark });
  if (!r.ok) return r;
  return { ok: true, hall: r.hall, message: "길드 마크를 바꿨습니다" };
}

/** 길드원과 결투 — 내 대표 팀 코드 vs 그 사람이 올려 둔 코드. Lv.50, 보상 없음 */
async function guildBattle(memberId) {
  const theirs = guildCache && guildCache.members.get(memberId);
  if (!theirs) return { ok: false, reason: "이 길드원은 아직 대표 포켓몬을 올리지 않았습니다" };
  const mine = guildTeamCode();
  if (!mine) return { ok: false, reason: "방에 둘 포켓몬이 없습니다(알은 싸울 수 없습니다)" };
  return friendBattle(theirs, { team: mine });
}

/* ---------------- 💞 커플 (server/src/couple.js) ----------------
   두 사람이 짝을 맺고 서로의 방을 구경하고 친선 결투를 한다. 길드와 따로라 다른 길드에 있어도 된다.
   한 사람은 커플 하나만. 서버에는 길드와 같은 방 사진(guildSnap)만 올리고 토큰 합계는 보내지 않는다.
   헤어진 사람은 COUPLE_COOL_MS 동안 새 커플을 맺지 못한다(풀린 쪽은 바로 맺을 수 있다).
   헤어지면 💞 칭호는 지운다 — 다른 칭호와 달리 커플일 때만의 것.
   💞 커플 가구(deco.json couple)도 같다 — 기념일(22 · 100 · 200 · 365일째)에 방에 생기고, 헤어지면 없어진다.
   가졌는지는 커플 날짜로 정한다(coupleGot). 처음 받은 것을 알렸는지만 save.couple.gifts 에 적는다. */

const coupleCall = (path, body) => serverCall("/couple" + path, body);
const COUPLE_COOL_MS = 24 * 3_600_000;
const COUPLE_CODE = /^[A-HJ-NP-Z2-9]{8}$/;
const COUPLE_TITLES = ["couple", "couple100", "couple365"];
let coupleCache = null; // { team } — 상대 대표 팀 코드
let couplePushed = { body: "", at: 0 };

/** 맺은 날을 1일째로 센다(내 PC 날짜 기준) */
function coupleDays(since) {
  if (!since) return 0;
  const d0 = (t) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
  return Math.round((d0(Date.now()) - d0(since)) / 86_400_000) + 1;
}
const coupleLive = () => Boolean(save.couple && !save.couple.gone);
/** 💞 커플 액자 · 커플티에 그릴 내 대표 포켓몬 — { dexId, shiny }. 길드 · 커플에 올리는 방 사진의 첫 아이와 같다 */
function repArt() {
  const m = guildRepMon();
  if (!m || isEggMon(m)) return null;
  const d = poke.describe(box.effOf(m, growthSpeed()), m.line, poke.look(m));
  return d && d.dexId ? { dexId: d.dexId, shiny: Boolean(d.isShiny) } : null;
}
/** 💞 상대 대표 포켓몬 — 커플 화면을 볼 때 받아 둔다(save.couple.mate). 그림이 있는 커플 가구를 가졌을 때만.
 *  nick — 커플티 하트 위에 찍는 상대 이름: 내가 정한 애칭(save.couple.nick), 없으면 상대 트레이너 이름 */
const ART_FURNI = ["ctee", "cframe"];
const mateNick = () => (save.couple && (save.couple.nick || save.couple.partner)) || "";
const mateArt = () => (coupleGot().some((id) => ART_FURNI.includes(id)) && save.couple.mate ? { dexId: save.couple.mate.dexId, shiny: Boolean(save.couple.mate.shiny), nick: mateNick() } : null);
const COUPLE_NICK_MAX = 8;
const cleanCoupleNick = (v) => [...String(v ?? "").replace(/[\u0000-\u001f]/g, "").replace(/\s+/g, " ").trim()].slice(0, COUPLE_NICK_MAX).join("");
/** 💞 애칭 — 비우면 상대 트레이너 이름 */
function coupleNick(nick) {
  if (!coupleLive()) return { ok: false, reason: "커플일 때만 정할 수 있습니다" };
  const n = cleanCoupleNick(nick);
  save.couple.nick = n;
  writeSave();
  refresh(true);
  couplePush(true).catch(() => {});
  return { ok: true, nick: n, message: n ? `👕 커플티에 "${n}" 을(를) 찍었습니다` : "👕 커플티에 상대 이름을 찍습니다" };
}
/** 🧑 아바타 보상 부품을 가졌나 볼 때 쓰는 것 — 커플티(커플 22일째) · 챔피언 · 배지 · 졸업 · 칭호 */
const avatarCtx = () => ({ couple: coupleGot().includes("ctee"), champ: (save.champion || {}).clears || 0, badges: (save.badges || []).length, grad: (save.graduated || []).length, titles: save.titles || {} });
/** 🧑 아바타 바꾸기 — patch: { 부품: 번호 … } · { on } · { tag } */
function avatarSet(patch) {
  const r = avatar.set(save, patch, avatarCtx());
  if (!r.ok) return r;
  writeSave();
  refresh(true);
  return { ok: true };
}
/** 💞 받은 커플 가구 id — 맺은 지 며칠째로 정한다. 커플이 아니면 없다 */
const coupleGot = () => (!world.isDigimon && coupleLive() && save.couple.since ? room.COUPLE_FURNI.filter((f) => coupleDays(save.couple.since) >= f.days).map((f) => f.id) : []);
const coupleCoolLeft = () => Math.max(0, (save.coupleCool || 0) - Date.now());

/** 화면에 넘길 커플 상태 — 갱신 값(s.couple)에 실린다 */
function coupleState() {
  const c = save.couple;
  if (!c) return { none: true, cool: coupleCoolLeft() };
  return {
    code: c.code, waiting: !c.since, since: c.since || null, days: coupleDays(c.since), partner: c.partner || "", nick: c.nick || "", gone: c.gone || null, created: c.created || null,
    gifts: room.COUPLE_FURNI.map((f) => ({ id: f.id, name: f.name, icon: f.icon, days: f.days })), // 💞 기념일 가구 — 다음 기념일 안내
  };
}

/** 커플에 올릴 방 사진 — 길드와 같은 것에서 토큰 합계 · 레이드 후보만 뺀다(서버도 지운다) */
const coupleSnap = () => ({ ...guildSnap(), usage: null, bench: [] });
/** 코인 꾸미기가 방에 있으면 지갑 열쇠를 같이 — 서버가 산 것인지 본다(열쇠는 저장하지 않는다) */
const coupleWalletKey = (snap) => (save.wallet && save.wallet.key && (room.isCoin(snap.theme) || snap.furni.some(room.isCoin)) ? { walletKey: save.wallet.key } : {});

function coupleCheck(trainer) {
  if (world.isDigimon) return "커플은 포켓몬 세계에서만 맺을 수 있습니다";
  if (!onlineCfg().enabled) return "설정 › 온라인 기능을 켜야 쓸 수 있습니다";
  if (coupleLive()) return "이미 커플이 있습니다. 헤어진 뒤에 새로 맺을 수 있습니다";
  const cool = coupleCoolLeft();
  if (cool) return `헤어진 지 하루가 지나야 새 커플을 맺을 수 있습니다 (${Math.ceil(cool / 3_600_000)}시간 남음)`;
  if (trainer) setTrainer(trainer);
  if (!save.trainerName) return "상대에게 보일 이름을 넣어 주세요";
  return null;
}

/** 💞 칭호를 지운다 — 달고 있었으면 뗀다 */
function coupleTitlesDrop() {
  for (const id of COUPLE_TITLES) if (save.titles) delete save.titles[id];
  if (COUPLE_TITLES.includes(save.title)) save.title = null;
}

/** 열쇠가 더는 안 맞는다 — 상대가 헤어졌거나 초대가 지났다. 화면이 알려 주고 지운다 */
function coupleGone(r) {
  const c = save.couple;
  if (!c || c.gone || ![403, 404, 410].includes(r.status)) return false;
  c.gone = c.since ? "상대가 커플을 풀었습니다" : "초대 코드가 지나 사라졌습니다";
  coupleTitlesDrop();
  writeSave();
  refresh(true);
  return true;
}

async function coupleCreate({ trainer } = {}) {
  if (save.couple && save.couple.gone) save.couple = null; // 풀린 채 남은 지난 커플(확인 전)은 치운다
  const why = coupleCheck(trainer);
  if (why) return { ok: false, reason: why };
  const snap = coupleSnap();
  const r = await coupleCall("", { member: snap, ...coupleWalletKey(snap) });
  if (!r.ok) return r;
  save.couple = { code: r.code, memberId: r.memberId, key: r.key, created: r.created || Date.now(), since: null, partner: "" };
  couplePushed = { body: JSON.stringify(snap), at: Date.now() };
  writeSave();
  refresh(true);
  return { ok: true, code: r.code, message: "💞 코드를 만들었습니다. 상대에게 보내 주세요" };
}

async function coupleAccept({ code, trainer } = {}) {
  const c = String(code || "").toUpperCase().replace(/[^A-Z0-9]/g, "").replace(/^CPL/, "");
  if (!COUPLE_CODE.test(c)) return { ok: false, reason: "코드가 맞지 않습니다 (CPL-ABCD2345)" };
  if (save.couple && save.couple.gone) save.couple = null;
  const why = coupleCheck(trainer);
  if (why) return { ok: false, reason: why };
  const snap = coupleSnap();
  const r = await coupleCall(`/${c}/accept`, { member: snap, ...coupleWalletKey(snap) });
  if (!r.ok) return r;
  save.couple = { code: c, memberId: r.memberId, key: r.key, created: Date.now(), since: r.since, partner: String(r.partner || "").slice(0, 16) };
  couplePushed = { body: JSON.stringify(snap), at: Date.now() };
  titleView(); // 💞 칭호
  writeSave();
  refresh(true);
  return { ok: true, message: `💞 ${save.couple.partner || "상대"}님과 커플이 되었습니다!` };
}

/** 바뀐 게 있으면 올린다 — 1분에 한 번까지 */
async function couplePush(force = false) {
  if (world.isDigimon || !coupleLive() || !onlineCfg().enabled || !save.trainerName) return;
  const c = save.couple;
  const snap = coupleSnap();
  const body = JSON.stringify(snap);
  if (!force && (body === couplePushed.body || Date.now() - couplePushed.at < 60_000)) return;
  couplePushed = { body, at: Date.now() };
  const r = await coupleCall(`/${c.code}/update`, { memberId: c.memberId, key: c.key, member: snap, ...coupleWalletKey(snap) });
  if (!r.ok) {
    if (r.status === 429) couplePushed.body = "";
    coupleGone(r);
  }
  return r;
}

async function coupleView() {
  const c = save.couple;
  if (!c) return { ok: false, none: true, ...coupleState() };
  if (c.gone) return { ok: false, gone: c.gone, reason: c.gone };
  await couplePush().catch(() => {});
  const r = await coupleCall(`/${c.code}/view`, { memberId: c.memberId, key: c.key });
  if (!r.ok) {
    if (coupleGone(r)) return { ok: false, gone: save.couple.gone, reason: save.couple.gone };
    return r;
  }
  const other = r.members.find((m) => !m.me);
  const mine = r.members.find((m) => m.me);
  // 기다리던 초대를 상대가 받아 주었다
  let fresh = false;
  if (r.since && !c.since) { c.since = r.since; fresh = true; }
  if (other && other.snap.trainer && other.snap.trainer !== c.partner) { c.partner = other.snap.trainer; fresh = true; }
  // 💞 상대 대표 포켓몬 — 커플 액자 · 커플티에 그린다
  const repOf = (m) => { const x = m && m.snap && (m.snap.mons || [])[0]; return x && x.dexId ? { dexId: x.dexId, shiny: Boolean(x.shiny) } : null; };
  const oRep = repOf(other);
  let mateNew = false;
  if (oRep && JSON.stringify(oRep) !== JSON.stringify(c.mate || null)) { c.mate = oRep; mateNew = true; }
  const tv = titleView();
  // 💞 새로 받은 커플 가구 — 한 번만 알린다
  const giftNew = coupleGot().filter((id) => !(c.gifts || []).includes(id));
  if (giftNew.length) c.gifts = [...(c.gifts || []), ...giftNew];
  if (fresh || tv.fresh.length || giftNew.length || mateNew) { writeSave(); refresh(true); }

  const url = async (dexId, shiny, kind) => {
    const p = await poke.spriteWithFallback({ dexId, isShiny: shiny }, CACHE, kind).catch(() => null);
    return p ? pathToFileURL(p).href : null;
  };
  // 커플티 이름 — 내 방: 내가 정한 애칭, 상대 방: 상대가 나에게 정한 애칭(옛 서버면 안 실려서 내 이름)
  const withNick = (rep, nick) => (rep ? { ...rep, nick: nick || "" } : null);
  const side = async (m, mate) => {
    if (!m) return null;
    const s = m.snap || {};
    const mons = await Promise.all((s.mons || []).map(async (x, i) => ({
      id: m.id + ":" + i, dexId: x.dexId, name: x.name, shiny: x.shiny, stageKey: x.stage, profile: { level: x.level },
      url: await url(x.dexId, x.shiny, "still"), animUrl: await url(x.dexId, x.shiny, "anim"),
    })));
    return {
      id: m.id, me: m.me, trainer: s.trainer, title: s.title || "", updated: m.updated, canBattle: Boolean(s.team) && !m.me,
      room: { theme: s.theme, furni: s.furni || [], statue: s.statue || null, pos: s.pos || {}, mons, dex: s.dex || { seen: 0, total: 0 }, wins: s.wins || 0, graduated: s.graduated || 0, lastGrad: s.lastGrad || "", weekTop: s.weekTop || 0, badges: s.badges || 0, champ: s.champ || 0, mate, who: s.trainer || "", av: avatar.clean(s.av) },
    };
  };
  coupleCache = { team: (other && other.snap.team) || "" };
  return { ok: true, ...coupleState(), fresh: fresh && Boolean(other), titleFresh: tv.fresh.filter((id) => COUPLE_TITLES.includes(id)), giftFresh: room.COUPLE_FURNI.filter((f) => giftNew.includes(f.id)).map((f) => ({ id: f.id, name: f.name, icon: f.icon, days: f.days })), me: await side(mine, withNick(oRep, mateNick())), other: await side(other, withNick(repOf(mine), (other && other.snap.mate && other.snap.mate.nick) || (mine && mine.snap.trainer))) };
}

async function coupleLeave() {
  const c = save.couple;
  if (!c) return { ok: true };
  const was = Boolean(c.since) && !c.gone;
  if (!c.gone) {
    const r = await coupleCall(`/${c.code}/leave`, { memberId: c.memberId, key: c.key });
    if (!r.ok && ![403, 404, 410].includes(r.status)) return r;
    if (was) save.coupleCool = Date.now() + COUPLE_COOL_MS; // 헤어진 쪽만 하루 기다린다
  }
  coupleTitlesDrop();
  save.couple = null;
  coupleCache = null;
  writeSave();
  refresh(true);
  return { ok: true, message: c.gone ? "확인했습니다" : was ? "커플을 풀었습니다" : "초대를 취소했습니다" };
}

async function coupleBattle() {
  const theirs = coupleCache && coupleCache.team;
  if (!theirs) return { ok: false, reason: "상대가 아직 대표 포켓몬을 올리지 않았습니다" };
  const mine = guildTeamCode();
  if (!mine) return { ok: false, reason: "방에 둘 포켓몬이 없습니다(알은 싸울 수 없습니다)" };
  return friendBattle(theirs, { team: mine });
}

/* ---------------- 길드 레이드 (server/src/raid.js) ----------------
   매주 전설 보스를 길드원이 함께 깎는다. 서버가 씨앗과 "지금 칸의 남은 체력"을 주면 여기서 결투를
   끝까지 돌리고 깎은 만큼(천분율)을 알린다. 보스를 쓰러뜨리면 그 전설의 조각이 지갑에 들어가고,
   같은 전설의 조각 5개로 그 전설을 받는다(wallet.js redeem). */

/** 보스는 Lv.70 만큼 자란 모습 — 기술은 Lv.70 까지 배운 것. 싸울 때는 Lv.50 으로 맞춘다 */
const RAID_BOSS_GROWN = 69 * profile.PER_LEVEL;

/** 보스 — 개체값은 모두 31, 성격 · 특성 · 패시브스킬은 고정. 같은 씨앗이면 같은 결투가 나와야 한다 */
const raidBoss = (line) => ({ id: "raid-boss", line, nature: 0, shiny: false, ivs: [31, 31, 31, 31, 31, 31], gender: "무성", ability: 0, eggMoves: [], tmMoves: [] });

const raidName = (line) => poke.describe(poke.STAGES[1].at, line).name;
async function raidUrl(line, kind = "anim") {
  const p = await poke.spriteWithFallback(poke.describe(poke.STAGES[1].at, line), CACHE, kind).catch(() => null);
  return p ? pathToFileURL(p).href : null;
}

/** 화면에 보일 레이드 — 보스 이름 · 그림, 내 줄 */
async function raidOut(rd) {
  const g = save.guild;
  const mine = rd.rows.find((x) => x.id === (g && g.memberId));
  return { ...rd, name: raidName(rd.line), url: await raidUrl(rd.line), mine: mine || null, triesLeft: rd.tries - ((mine && mine.n) || 0) };
}

const RAID_LINEUP = 6; // 한 도전에 내보낼 수 있는 내 아이 — 한 번에 한 마리씩. 서버 raid.js LINEUP 과 같다
const RAID_IDLE_MS = 5 * 60_000; // 다음 아이를 고르지 않고 이만큼 지나면 그대로 끝낸다(서버는 10분 기다린다)

/**
 * 지금 싸우는 레이드 — 내 아이가 쓰러지면 판이 멈추고 다음 아이를 기다린다(raidNext).
 * { b: raidbattle 판, g, s: start 응답, used: 내보낸 아이 번호들, urls: 아이 번호 → 그림, timer }
 */
let raidLive = null;

const raidSprite = async (dexId, shiny) => {
  const p = await poke.spriteWithFallback({ dexId, isShiny: shiny }, CACHE, "anim").catch(() => null);
  return p ? pathToFileURL(p).href : null;
};
const raidAlly = (m) => ({ mon: box.withLv(m, growthSpeed()), grown: box.effOf(m, growthSpeed()), owner: save.trainerName || "나", member: save.guild.memberId, me: true, mega: megaFormOf(m) });
const raidFighter = (id) => {
  const m = box.find(save.box, id);
  return m && !isEggMon(m) && poke.stageFor(box.effOf(m, growthSpeed())) ? m : null;
};

/** 끝낸다 — 주인마다 깎은 양을 서버에 알린다 */
async function raidFinish(L) {
  clearTimeout(L.timer);
  if (raidLive === L) raidLive = null;
  const r = L.b.result();
  spendMega(r.megaUsed); // 💎 이번 도전에 메가진화한 만큼
  // 주인마다 합친다. 보스를 쓰러뜨렸으면 남은 체력을 다 깎은 것이다 — 반올림이나 보스의 반동으로
  // 모자란 몫은 도전한 나에게(한 점이 남아 보스가 안 쓰러지지 않게)
  const credit = {};
  for (const f of r.allies) credit[f.member] = (credit[f.member] || 0) + f.dealt;
  const sum = Object.values(credit).reduce((x, y) => x + y, 0);
  if (r.defeated && sum < L.s.start) credit[L.g.memberId] = (credit[L.g.memberId] || 0) + (L.s.start - sum);
  const h = await guildCall(`/${L.g.code}/raid/hit`, { memberId: L.g.memberId, key: L.g.key, credit });
  if (h.ok && h.cleared) { save.lastHits = (save.lastHits || 0) + 1; writeSave(); } // 🎖️ 이 도전이 단계를 끝냈다 — 막타
  refresh(true);
  if (!h.ok) return h;
  return { ok: true, dealt: h.dealt, mine: credit[L.g.memberId] || 0, cleared: h.cleared, again: Boolean(L.s.again), triesLeft: L.s.triesLeft, stage: L.s.stage, raid: await raidOut(h.raid) };
}

/** 한 토막을 화면에 넘길 꼴로. 더 내보낼 아이가 없으면 그대로 끝까지 */
async function raidPack(L, seg) {
  const log = [...seg.log];
  let { need, over } = seg;
  if (need && (L.used.length >= RAID_LINEUP || !save.box.some((m) => !L.used.includes(m.id) && raidFighter(m.id)))) {
    L.b.stop();
    const end = L.b.step();
    log.push(...end.log);
    need = false;
    over = true;
  }
  const r = L.b.result();
  const allies = await Promise.all(r.allies.map(async (f, i) => {
    if (!L.urls.has(i)) L.urls.set(i, await raidSprite(f.dexId, f.shiny));
    const mu = f.mega ? await megaUrl(f.mega.id, f.shiny) : null;
    return { ...f, url: f.mega && f.mega.pre && mu ? mu : L.urls.get(i), megaUrl: mu }; // 💎 마스터는 메가인 채로 나온다
  }));
  const out = { ok: true, log, allies, need, over, used: [...L.used], limit: RAID_LINEUP, boss: { ...r.boss, url: L.bossUrl, label: `레이드 보스 ${r.boss.name}` } };
  if (over) {
    const fin = await raidFinish(L);
    if (!fin.ok) return fin;
    out.raid = fin;
  } else {
    clearTimeout(L.timer);
    L.timer = setTimeout(() => { if (raidLive === L) { L.b.stop(); L.b.step(); raidFinish(L).catch(() => {}); } }, RAID_IDLE_MS);
  }
  return out;
}

/**
 * 길드원 한 사람이 레이드에 내보낼 아이들 — 대표 코드와 후보 코드를 합쳐 레벨 높은 순(같으면 많이 자란 순, 그래도
 * 같으면 올린 순)으로 RAID_LINEUP 마리. 길드 방 배치(대표)와 상관없이 센 아이부터 나간다. 옛 버전 길드원의 후보(많이
 * 자란 순)도 여기서 다시 세운다. 같은 코드는 한 번만.
 * 💎 돌을 지녔으면 메가진화한다 — 에너지는 쓰지 않는다(그 사람이 메가진화를 꺼 두었으면 코드에 돌이 없다)
 */
function raidLineup(x) {
  const codes = [...new Set([x.team, ...(Array.isArray(x.bench) ? x.bench.slice(0, RAID_LINEUP - 1) : [])])];
  return codes
    .map((c, k) => {
      const t = raidbattle.parseTeam(c); // 말이 안 되는 코드(고친 세이브 등)는 그 아이만 빠진다
      if (!t) return null;
      const p = profile.build(t.mon, t.grown);
      return { mon: { id: k ? `raid-${x.id}-${k}` : "raid-" + x.id, ...t.mon }, grown: t.grown, mega: mega.stoneForm(t.mon.hold), lv: p ? p.level : 0, k };
    })
    .filter(Boolean)
    .sort((a, b) => b.lv - a.lv || b.grown - a.grown || a.k - b.k)
    .slice(0, RAID_LINEUP)
    .map(({ mon, grown, mega: form }) => ({ mon, grown, mega: form }));
}

/**
 * 보스에게 도전한다 — 내 아이 한 마리와 다른 길드원 모두의 가장 레벨 높은 아이가 한꺼번에 싸운다(raidbattle.js).
 * 길드원의 아이가 쓰러지면 그 사람의 다음 아이(레벨 순)가 저절로 이어 나온다.
 * 내 아이가 쓰러지면 멈추고(need) 화면이 다음 아이를 고른다(raidNext). 깎은 칸은 포켓몬 주인마다 따로
 * 알린다. 화면은 보스 탭이 재생한다(boss.js).
 */
async function raidAttack(monId) {
  const g = save.guild;
  if (!g || g.gone) return { ok: false, reason: "길드에 들어가 있지 않습니다" };
  if (raidLive) { raidLive.b.stop(); raidLive.b.step(); await raidFinish(raidLive).catch(() => {}); } // 고르다 만 도전은 그대로 끝낸다
  const m = raidFighter(String(monId || ""));
  if (!m) return { ok: false, reason: "싸울 포켓몬을 골라 주세요(알은 싸울 수 없습니다)" };
  const s = await guildCall(`/${g.code}/raid/start`, { memberId: g.memberId, key: g.key });
  if (!s.ok) { guildGone(s); return s; }
  const allies = [raidAlly(m)];
  // 길드원의 코드가 말이 안 되면(고친 세이브 등) 그 아이만 빠진다
  for (const x of s.party || []) {
    const lineup = raidLineup(x);
    if (!lineup.length) continue;
    const [lead, ...bench] = lineup; // 가장 높은 아이가 먼저, 쓰러지면 다음 레벨 순으로 그 자리에
    allies.push({ ...lead, owner: x.trainer || "", member: x.id, bench });
  }
  const b = raidbattle.start(allies, { mon: raidBoss(s.line), grown: RAID_BOSS_GROWN }, friend.rng(s.seed), { level: 50, bars: s.start / 1000, megaBudget: megaEnergy() });
  if (!b) return { ok: false, reason: "결투를 시작하지 못했습니다" };
  raidLive = { b, g, s, used: [m.id], urls: new Map(), bossUrl: await raidUrl(s.line), timer: null };
  return raidPack(raidLive, b.step());
}

/** 내 아이가 쓰러진 뒤 — 다음 아이를 내보낸다. monId 가 없으면 그만한다 */
async function raidNext(monId) {
  const L = raidLive;
  // 고르지 않은 채 RAID_IDLE_MS 가 지나면 메인이 그대로 끝내 둔다(깎은 만큼은 이미 서버에 알렸다)
  if (!L) return { ok: false, over: true, reason: "다음 포켓몬을 고르지 않은 채 5분이 지나 이 도전은 끝났습니다. 깎은 만큼은 기록됐습니다" };
  if (!monId) {
    L.b.stop();
    return raidPack(L, L.b.step());
  }
  const m = raidFighter(String(monId));
  if (!m) return { ok: false, reason: "싸울 포켓몬을 골라 주세요(알은 싸울 수 없습니다)" };
  if (L.used.includes(m.id)) return { ok: false, reason: "이번 도전에 이미 나갔던 아이입니다" };
  if (L.used.length >= RAID_LINEUP) return { ok: false, reason: `한 번 도전에 ${RAID_LINEUP}마리까지 내보낼 수 있습니다` };
  L.b.swap(raidAlly(m));
  L.used.push(m.id);
  return raidPack(L, L.b.step());
}

/** 보스 탭 — 레이드만 받아 온다(길드 보기와 같은 요청). 다른 길드원의 대표 포켓몬 그림도 같이 */
async function raidView() {
  const v = await guildView();
  if (!v.ok) return v;
  const others = v.members.filter((m) => !m.me && m.canBattle).map((m) => {
    // 레이드는 레벨 높은 아이부터 나간다 — 미리 보기도 방에 보이는 아이 중 가장 높은 아이로(후보 코드는 길드 보기에 없다)
    const x = [...m.room.mons].sort((a, b) => ((b.profile && b.profile.level) || 0) - ((a.profile && a.profile.level) || 0))[0];
    return { id: m.id, trainer: m.trainer, title: m.title, name: x ? x.name : "", url: x ? x.animUrl || x.url : null };
  });
  return { ok: true, raid: v.raid, members: others, walletOk: v.walletOk, lineup: RAID_LINEUP, name: v.name };
}

/** 내 전설의 조각 — 지갑에 있다. 바꿀 곳(모든 전설) 목록도 같이 */
async function raidShards() {
  const e = await walletEnsure();
  if (!e.ok) return e;
  const r = await walletCall("/" + save.wallet.id, { key: save.wallet.key });
  if (!r.ok) return r;
  const legends = poke.LINES.map((L, i) => (L.single && L.legendary ? i : -1)).filter((i) => i >= 0);
  const shards = await Promise.all(Object.entries(r.shards || {}).filter(([, n]) => n > 0).map(async ([line, n]) => ({
    line: Number(line), n, name: raidName(Number(line)), url: await raidUrl(Number(line), "still"),
  })));
  return { ok: true, shards: shards.sort((a, b) => b.n - a.n), need: r.shardNeed || 5, swapRate: r.swapRate || 2, legends: legends.map((line) => ({ line, name: raidName(line) })) };
}

/** 조각 5개로 그 전설을 받는다 — 지갑이 조각을 뺀 뒤 박스에 넣는다. 야생에서 잡은 것처럼 첫 모습(1차 진화)이다 */
async function raidRedeem(line) {
  line = Number(line);
  const L = poke.LINES[line];
  if (!L || !L.single || !L.legendary) return { ok: false, reason: "전설의 조각이 아닙니다" };
  const e = await walletEnsure();
  if (!e.ok) return e;
  const r = await walletCall(`/${save.wallet.id}/redeem`, { key: save.wallet.key, line });
  if (!r.ok) return r;
  const shiny = poke.rollShiny(Boolean(save.charm));
  const m = box.make(line, poke.rollNature(), shiny);
  m.fed = poke.STAGES[1].at;
  m.maxStage = 1;
  m.raid = true; // 레이드 조각으로 받은 아이
  save.box.push(m);
  if (!save.seen.includes(line)) save.seen.push(line);
  save.maxStage[line] = Math.max(save.maxStage[line] ?? -1, 1);
  writeSave();
  refresh(true);
  pushDex();
  const name = raidName(line);
  return { ok: true, name, shiny, message: `${shiny ? "★ " : ""}${battle.josa(name, "을를")} 받았습니다! 박스에 들어갔습니다` };
}

/** 다른 전설의 조각 2개 → 원하는 전설의 조각 1개 */
async function raidSwap({ from, to } = {}) {
  const e = await walletEnsure();
  if (!e.ok) return e;
  const r = await walletCall(`/${save.wallet.id}/swap`, { key: save.wallet.key, from: Number(from), to: Number(to) });
  if (!r.ok) return r;
  return { ok: true, message: `${raidName(Number(from))} 조각 ${r.swapRate || 2}개를 ${raidName(Number(to))} 조각 1개로 바꿨습니다` };
}

/* ---------------- 코인 지갑 · 상점에 팔기 · 길드 몰 (server/src/wallet.js · market.js) ----------------
   코인(🪙)은 서버가 잔액을 들고 있다 — 여기서는 지갑 번호와 열쇠만 세이브에 둔다(save.wallet).
   길드 몰은 포켓몬을 서버에 맡겨서 판다. 맡기면 박스에서 빠지고, 팔리면 산 사람에게 간다.
   취소·만료·내보내짐이면 돌려받는다. 상점에 팔기는 사람 대신 상점이 바로 사 준다(박스 정리). */

const walletCall = (path, body) => serverCall("/wallet" + path, body);

/** 지갑이 없으면 만든다. 처음 지원금은 없다 — 지갑만 만들어 코인을 모으지 못하게(wallet.js) */
async function walletEnsure() {
  if (save.wallet && save.wallet.id) return { ok: true, wallet: save.wallet };
  const r = await walletCall("", {});
  if (!r.ok) return r;
  save.wallet = { id: r.walletId, key: r.key };
  writeSave();
  return { ok: true, wallet: save.wallet, created: true };
}

const DIGI_NO = { ok: false, reason: "디지털 월드에서는 아직 지갑 · 출석을 쓰지 않습니다 — 포켓몬 세계에서" };

async function walletInfo() {
  if (world.isDigimon) return DIGI_NO;
  const e = await walletEnsure();
  if (!e.ok) return e;
  const r = await walletCall("/" + save.wallet.id, { key: save.wallet.key });
  if (!r.ok) return r;
  decoFrom(r);
  quizShieldsFrom(r); // 🛡 퀴즈 방어권 수
  const today = dayKey(new Date());
  markCheckin(r.checkin === today);
  return {
    ok: true,
    id: save.wallet.id,
    created: Boolean(e.created),
    balance: r.balance,
    canBuyAt: r.canBuyAt || 0, // 새 지갑은 하루 뒤부터 몰에서 산다
    checkedIn: r.checkin === today,
    exLeft: r.exDay === today ? r.exLeft : 5,
    sellLeft: r.sellDay === today ? r.sellLeft : 10,
    sellCoinsLeft: r.sellDay === today ? r.sellCoinsLeft : 100,
    cbLeft: r.cbDay === today ? r.cbLeft : 5, // 코인 → 사탕 오늘 남은 개수
    candyCoins: r.candyCoins || 20, // 사탕 하나 값(🪙)
    log: r.log || [],
    candy: candy().left,
  };
}

async function walletCheckin() {
  if (world.isDigimon) return DIGI_NO;
  const e = await walletEnsure();
  if (!e.ok) return e;
  const r = await walletCall(`/${save.wallet.id}/checkin`, { key: save.wallet.key, day: dayKey(new Date()) });
  // 이미 받았다는 답도 "오늘은 했다"로 적는다 — 다른 PC 에서 같은 지갑으로 출석했을 수 있다
  markCheckin(r.ok || /이미 받았/.test(r.reason || ""));
  return r.ok ? { ok: true, message: `출석 코인 🪙${r.got}을 받았습니다 (🪙${r.balance})` } : r;
}

/**
 * 오늘 출석했나를 세이브에 적어 둔다 — 홈의 출석 버튼이 갱신마다 서버에 묻지 않게.
 * 날이 바뀌면 저절로 다시 눌 수 있는 상태가 된다(날짜를 견준다).
 */
function markCheckin(done) {
  const today = dayKey(new Date());
  if (!done || save.checkinDay === today) return;
  save.checkinDay = today;
  writeSave();
  refresh(true);
}

/** 사탕 → 코인. 사탕은 내 세이브에서 빠진다(서버는 확인할 수 없어 하루 한도로 묶는다) */
async function walletExchange(n) {
  n = Math.floor(Number(n) || 0);
  if (n < 1 || n > 5) return { ok: false, reason: "환전은 한 번에 사탕 1~5개입니다" };
  if (candy().left < n) return { ok: false, reason: "사탕이 모자랍니다" };
  const e = await walletEnsure();
  if (!e.ok) return e;
  const r = await walletCall(`/${save.wallet.id}/exchange`, { key: save.wallet.key, day: dayKey(new Date()), n });
  if (!r.ok) return r;
  save.candySpent = (save.candySpent ?? 0) + n;
  writeSave();
  refresh(true);
  pushShop();
  return { ok: true, message: `🍬${n} → 🪙${r.got} 환전했습니다 (🪙${r.balance})` };
}

/**
 * 코인 → 사탕. 코인은 서버 지갑에서 빠지고(서버가 값 · 하루 한도를 정한다), 사탕은 내 세이브에
 * 보너스로 더한다(candyBonus — 졸업 보상과 같은 칸)
 */
async function walletBuyCandy(n) {
  n = Math.floor(Number(n) || 0);
  if (n < 1 || n > 5) return { ok: false, reason: "사탕은 한 번에 1~5개까지 삽니다" };
  const e = await walletEnsure();
  if (!e.ok) return e;
  const r = await walletCall(`/${save.wallet.id}/candy`, { key: save.wallet.key, day: dayKey(new Date()), n });
  if (!r.ok) return r;
  save.candyBonus = (save.candyBonus ?? 0) + r.got;
  coinCache = { balance: r.balance, at: Date.now() };
  writeSave();
  refresh(true);
  pushShop();
  return { ok: true, message: `🪙${r.paid} → 🍬${r.got} 샀습니다 (🍬${candy().left} · 🪙${r.balance})` };
}

/** 박스에서 뺀다 — 팔거나 몰에 맡길 때. 키우던 아이·펫·방에서도 정리한다 */
function removeMon(id) {
  save.box = save.box.filter((x) => x.id !== id);
  save.petIds = (save.petIds || []).filter((x) => x !== id);
  if (save.activeId === id) save.activeId = save.box[0].id; // 키우던 아이가 빠지면 다른 아이가 자란다
  destroyPet(id);
  writeSave();
  syncPets();
  refresh(true);
  pushDex();
}

/** 팔거나 맡길 수 있나 — 알과 마지막 한 마리는 안 된다 */
function sellable(id) {
  const m = box.find(save.box, id);
  if (!m) return { ok: false, reason: "없는 아이입니다" };
  if (save.box.length <= 1) return { ok: false, reason: "마지막 한 마리는 팔 수 없습니다" };
  if (isEggMon(m)) return { ok: false, reason: "알은 팔 수 없습니다" };
  if (m.fav) return { ok: false, reason: "즐겨찾기한 아이는 팔 수 없습니다. 박스에서 ♥ 를 먼저 풀어 주세요" };
  if (m.fused) return { ok: false, reason: FUSED_NO };
  return { ok: true, m };
}

/** 상점에 판다. 값은 서버가 다시 센다(pokemon.shopPrice 는 화면에 보일 값) */
async function shopSell(id) {
  const c = sellable(id);
  if (!c.ok) return c;
  const m = c.m;
  const grown = box.effOf(m, growthSpeed());
  const name = poke.describe(grown, m.line, poke.look(m)).name;
  const e = await walletEnsure();
  if (!e.ok) return e;
  const r = await walletCall(`/${save.wallet.id}/sell`, { key: save.wallet.key, day: dayKey(new Date()), mon: { line: m.line, grown: Math.round(grown), shiny: Boolean(m.shiny) } });
  if (!r.ok) return r;
  holdBack(m); // 지닌 도구는 가방으로
  removeMon(id);
  return { ok: true, message: `${battle.josa(name, "을를")} 상점에 팔았습니다 +🪙${r.got}${r.got < r.price ? " (오늘 한도까지)" : ""}` };
}

/** 몰에 올릴 내용 — 교환 코드와 같다. 변하지않는돌을 지녔으면 레벨용 성장량도. ✨ 강화 +N 도 실린다(몰 서버가 지킨다 — 0.20.0 부터) */
/**
 * ✏️ 별명 — 앞뒤 공백 · 줄바꿈 · 제어 문자 · 꺾쇠를 뺀 12자까지. 빈 값이면 지운다(nick "")
 */
const NICK_MAX = 12;
function cleanNick(v) {
  const s = String(v ?? "")
    .normalize("NFC")
    .replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff<>]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if ([...s].length > NICK_MAX) return { ok: false, reason: `별명은 ${NICK_MAX}자까지입니다` };
  return { ok: true, nick: s };
}

function monPayload(m) {
  const grown = box.effOf(m, growthSpeed());
  const lv = box.withLv(m, growthSpeed()).lvGrown;
  return {
    line: m.line, nature: m.nature ?? 0, shiny: Boolean(m.shiny), ivs: m.ivs, gender: m.gender, ability: m.ability ?? 0,
    eggMoves: m.eggMoves || [], tmMoves: m.tmMoves || [], grown: Math.round(grown), lvGrown: lv > grown ? Math.round(lv) : null,
    hold: m.hold === "everstone", ot: m.ot || save.trainerName || "", caughtAt: m.caughtAt || null,
    plus: m.plus || 0,
    form: soloForm(m.line, m.form), // 🔄 폼(로토무 · 영물폼) — 옛 서버는 버린다(원래 모습으로 팔린다)
  };
}

/** 🔄 몰에 싣거나 받을 수 있는 폼 — 그 라인의 것, 짝이 필요 없는 것(블랙/화이트 큐레무는 합체라 팔 수 없다). 아니면 null */
function soloForm(line, key) {
  if (typeof key !== "string" || !key) return null;
  const L = poke.LINES[line];
  const f = L && (L.ids || []).map((d) => d && forms.find(d, key)).find(Boolean);
  return f && !f.partner ? f.key : null;
}

/**
 * 몰에서 산(또는 돌려받은) 아이를 박스에 넣는다. 산 아이는 교환 진화 — 원작에서 교환으로 진화하는
 * 아이는 사는 순간 진화한다(교환 대신 몰이 그 자리를 맡는다). 돌려받을 때는 진화하지 않는다.
 */
function addMon(p, { evolve = false } = {}) {
  let grown = p.grown;
  const evo = evolve && !p.hold ? tradeEvolves(p.line, grown) : -1;
  const before = poke.describe(grown, p.line, poke.look(p)).name;
  if (evo >= 0) grown = Math.max(grown, poke.stagesOf(p.line)[evo + 1].at);
  const st = poke.stageFor(grown, p.line);
  const m = {
    id: box.newId(),
    line: p.line, nature: p.nature, shiny: Boolean(p.shiny), ivs: p.ivs, gender: p.gender, ability: p.ability,
    eggMoves: p.eggMoves || [], tmMoves: p.tmMoves || [],
    raw: 0, bonus: 0, boost: 0, fed: grown, maxStage: st,
    caughtAt: p.caughtAt || new Date().toISOString().slice(0, 10), graduatedAt: null,
    ot: p.ot || "", traded: evolve ? new Date().toISOString().slice(0, 10) : undefined,
  };
  if (Number.isInteger(p.plus) && p.plus >= 1 && p.plus <= 5) m.plus = p.plus; // ✨ 강화 +N — 옛 서버 · 옛 앱이 올린 매물엔 없다(+0)
  if (soloForm(p.line, p.form)) m.form = p.form; // 🔄 폼 그대로
  if (p.hold) {
    const cap = poke.stoneCap(m.line, grown);
    if (cap != null) Object.assign(m, { hold: "everstone", holdCap: cap, fed: Math.max(grown, p.lvGrown || 0) });
    else save.items = { ...(save.items || {}), everstone: stoneCount() + 1 };
  }
  save.box.push(m);
  if (!save.seen.includes(m.line)) save.seen.push(m.line);
  save.maxStage[m.line] = Math.max(save.maxStage[m.line] ?? -1, st);
  writeSave();
  refresh(true);
  pushDex();
  const after = poke.describe(grown, m.line, poke.look(m)).name;
  if (evo >= 0 && save.notifyEnabled && Notification.isSupported()) {
    new Notification({ title: `${battle.josa(before, "이가")} 진화했다!`, body: `몰에서 데려오자 ${after}(으)로 진화했습니다`, silent: false }).show();
  }
  return { name: after, before, evolved: evo >= 0 };
}

const mallReady = () => {
  if (!onlineCfg().enabled) return { ok: false, reason: "설정 › 온라인 기능을 켜야 몰을 쓸 수 있습니다", offline: true };
  if (!save.guild || save.guild.gone) return { ok: false, reason: "길드에 들어가야 길드 몰을 쓸 수 있습니다", noGuild: true };
  return { ok: true };
};
const auth = () => ({ memberId: save.guild.memberId, key: save.guild.key, walletId: save.wallet.id, walletKey: save.wallet.key });

/** 몰 보기 — 매물마다 그림·레벨·개체값·성격·특성을 붙이고, 사기 전에 말이 되는 값인지 본다 */
async function marketView() {
  const ready = mallReady();
  if (!ready.ok) return ready;
  const e = await walletEnsure();
  if (!e.ok) return e;
  const r = await guildCall(`/${save.guild.code}/market`);
  if (!r.ok) return r;
  const url = async (d, kind) => {
    const p = await poke.spriteWithFallback(d, CACHE, kind).catch(() => null);
    return p ? pathToFileURL(p).href : null;
  };
  // 내 매물 중 만료됐거나 내보내져서 돌려받을 것은 저절로 돌려받는다
  for (const l of r.listings) {
    if (l.wallet === save.wallet.id && (l.expired || l.state === "returned")) await marketCancel(l.id, true);
  }
  const live = r.listings.filter((l) => !(l.wallet === save.wallet.id && (l.expired || l.state === "returned")));
  const listings = await Promise.all(live.map(async (l) => {
    const mon = l.mon;
    const d = poke.describe(mon.grown, mon.line, poke.look(mon));
    const p = profile.build({ ...mon, lvGrown: mon.lvGrown || undefined }, mon.grown);
    const bad = friend.validate(mon, mon.grown);
    const rr = poke.rarityOf(mon.line);
    return {
      id: l.id, price: l.price, seller: l.trainer, mine: l.wallet === save.wallet.id, state: l.state, expired: l.expired, expires: l.expires,
      name: d.name, stage: d.stage.label, stageKey: d.stage.key, shiny: d.isShiny, stars: rr.stars, rarity: rr.label, legendary: Boolean((poke.LINES[mon.line] || {}).legendary),
      level: p ? p.level : null, ivTotal: p ? p.ivTotal : null, types: p ? p.types : [], typeKeys: p ? p.typeKeys : [],
      nature: (poke.NATURES[mon.nature] || {}).name || "", ability: p ? p.ability : "", passives: p ? p.eggMoves.map((x) => x.name) : [],
      plus: Number.isInteger(mon.plus) && mon.plus >= 1 && mon.plus <= 5 ? mon.plus : 0,
      hold: mon.hold, ot: mon.ot, evolvesTo: !mon.hold && tradeEvolves(mon.line, mon.grown) >= 0 ? poke.LINES[mon.line].names[tradeEvolves(mon.line, mon.grown) + 1] : null,
      valid: !bad, invalidWhy: bad || null,
      url: await url(d, "still"), animUrl: await url(d, "anim"),
    };
  }));
  const me = save.trainerName || "";
  const sales = await Promise.all((r.sales || []).slice(0, 15).map(async (s) => {
    const d = poke.describe(s.grown, s.line, poke.look(s));
    return { ...s, name: d.name, url: await url(d, "still"), sold: Boolean(me) && s.seller === me, bought: Boolean(me) && s.buyer === me }; // 🧾 최근 거래 — 그림 · 내가 판/산 것
  }));
  return { ok: true, listings, sales, fee: r.fee, max: r.max, guild: { code: save.guild.code, name: save.guild.name } }; // 🏰 어느 길드의 몰인가
}

async function marketList({ id, price } = {}) {
  const ready = mallReady();
  if (!ready.ok) return ready;
  const c = sellable(id);
  if (!c.ok) return c;
  price = Math.floor(Number(price) || 0);
  if (price < 1 || price > 9999) return { ok: false, reason: "가격은 🪙1~9999 입니다" };
  const e = await walletEnsure();
  if (!e.ok) return e;
  const m = c.m;
  const name = poke.describe(box.effOf(m, growthSpeed()), m.line, poke.look(m)).name;
  const r = await guildCall(`/${save.guild.code}/market/list`, { ...auth(), mon: monPayload(m), price });
  if (!r.ok) return r;
  holdBack(m, true); // 빛가림돌 · 메가스톤은 몰에 실리지 않는다 — 가방으로(변하지않는돌은 같이 간다)
  removeMon(id); // 서버가 맡았다
  return { ok: true, message: `${battle.josa(name, "을를")} 🪙${price}에 올렸습니다. 7일 안에 안 팔리면 돌아옵니다` };
}

async function marketBuy(listingId) {
  const ready = mallReady();
  if (!ready.ok) return ready;
  const e = await walletEnsure();
  if (!e.ok) return e;
  const r = await guildCall(`/${save.guild.code}/market/buy`, { ...auth(), listingId });
  if (!r.ok) return r;
  const got = addMon(r.mon, { evolve: true });
  return { ok: true, message: got.evolved ? `${got.before}을(를) 데려오자 ${got.name}(으)로 진화했다! (🪙${r.balance})` : `${battle.josa(got.name, "을를")} 🪙${r.price}에 샀습니다 (🪙${r.balance})` };
}

/** 내 매물을 돌려받는다 — 취소 · 만료 · 내보내짐 */
async function marketCancel(listingId, quiet = false) {
  if (!save.guild || !save.wallet) return { ok: false, reason: "길드와 지갑이 있어야 합니다" };
  const r = await guildCall(`/${save.guild.code}/market/cancel`, { walletId: save.wallet.id, walletKey: save.wallet.key, listingId });
  if (!r.ok) return r;
  const got = addMon(r.mon);
  return { ok: true, message: quiet ? "" : `${battle.josa(got.name, "을를")} 돌려받았습니다` };
}

/** 길드를 떠나기 전에 맡겨 둔 아이를 모두 돌려받는다 */
async function marketReclaimAll() {
  if (!save.guild || !save.wallet || !onlineCfg().enabled) return;
  const r = await guildCall(`/${save.guild.code}/market`);
  if (!r.ok) return;
  for (const l of r.listings || []) if (l.wallet === save.wallet.id) await marketCancel(l.id, true);
}

/* ---------------- 버닝타임 (burning.js) ---------------- */

const burnCfg = () => burning.normalize(save.burning);
let burnWasOn = null; // 켜지는 순간에만 알린다. 앱을 켠 첫 갱신은 알리지 않는다

function notifyBurning(st) {
  const was = burnWasOn;
  burnWasOn = st.on;
  if (was !== false || !st.on || !save.notifyEnabled || !Notification.isSupported()) return;
  const end = st.until ? new Date(st.until) : null;
  new Notification({
    title: `🔥 버닝타임 시작 — 성장 ×${st.mult}`,
    body: end ? `${end.getHours()}시${end.getMinutes() ? " " + end.getMinutes() + "분" : ""}까지 쓰는 토큰은 ${st.mult}배로 자랍니다` : `지금 쓰는 토큰은 ${st.mult}배로 자랍니다`,
    silent: false,
  }).show();
}

/* ---------------- 미니룸 (room.js) ---------------- */

const isEggMon = (m) => !poke.stageFor(box.effOf(m, growthSpeed()));
const roomPrice = (cost) => (cost ? priceOf(cost) : 0);

/** 화면에 넘길 방 — 가진 것·놓은 것·둘 아이와 기록 장식에 쓸 숫자 */
function roomState() {
  room.normalize(save);
  const r = save.room;
  const cg = coupleGot(); // 💞 받은 커플 가구
  const told = (save.couple && save.couple.gifts) || [];
  return {
    theme: r.theme,
    themes: [
      ...room.THEMES.map((t) => ({ ...t, cost: roomPrice(t.cost), owned: r.themes.includes(t.id) })),
      ...room.COIN_THEMES.map((t) => ({ ...t, coin: true, cost: t.coins, owned: r.coin.includes(t.id) })),
    ],
    furni: [
      ...room.FURNI.map((f) => ({ ...f, cost: roomPrice(f.cost), owned: r.owned.includes(f.id), on: r.owned.includes(f.id) && !r.off.includes(f.id) })),
      ...room.COIN_FURNI.map((f) => ({ ...f, coin: true, cost: f.coins, owned: r.coin.includes(f.id), on: r.coin.includes(f.id) && !r.off.includes(f.id) })),
      // 💞 커플 기념일 가구 — 사지 않는다. fresh: 받았는데 아직 커플 화면에서 못 본 것
      ...(world.isDigimon ? [] : room.COUPLE_FURNI.map((f) => ({ ...f, couple: true, cost: 0, owned: cg.includes(f.id), on: cg.includes(f.id) && !r.off.includes(f.id), fresh: cg.includes(f.id) && !told.includes(f.id) }))),
    ],
    coupleDays: coupleLive() && save.couple.since ? coupleDays(save.couple.since) : 0, // 💞 커플 가구 안내(0 = 커플 아님)
    rep: cg.some((id) => ART_FURNI.includes(id)) ? repArt() : null, // 💞 커플 액자 · 커플티 — 내 대표
    mate: mateArt(), // 💞 상대 대표
    // 코인 꾸미기 — 잔액은 서버가 들고 있어 마지막으로 받아 둔 값을 보인다(방 탭을 열 때 다시 받는다)
    coins: coinCache ? coinCache.balance : null,
    online: onlineCfg().enabled,
    hasLegend: hasLegend(),
    statue: statueDex(), // 전설 석상에 깎을 전설(도감 번호)
    pos: r.pos, // 끌어 옮긴 가구 자리
    tags: r.tags, // 이름표 늘 보이기
    mons: room.monsIn(save, isEggMon),
    max: room.MAX_MONS,
    // 기록 장식 — 졸업장(마지막 졸업생 이름 · 목록은 roomGrads), 결투 메달(친선 + 박스 결투 승수), 챔피언 트로피(champ)
    graduated: (save.graduated || []).length,
    lastGrad: ((save.graduated || []).slice(-1)[0] || {}).name || null,
    wins: ((save.friendRecord || {}).w || 0) + (save.box || []).reduce((a, m) => a + ((m.record || {}).w || 0), 0),
    weekTop: (save.weekTop || []).length, // 길드 주간 1위 메달
    badges: (save.badges || []).length, // 🏟️ 체육관 배지 진열장 — 배지는 차례로 따니 개수만 알면 어느 배지인지 안다
    champ: (save.champion || {}).clears || 0, // 🏆 챔피언이 된 횟수 — 진열장 위 트로피
    // 🧑 아바타 — 고른 번호(on 포함), 고르는 화면 목록, 방에 서는 모습(못 가진 보상 부품은 기본으로)
    avatar: (() => { const a = avatar.normalize(save), ctx = avatarCtx(); return { ...a, parts: avatar.parts(ctx), shown: avatar.shown(a, ctx) }; })(),
  };
}

/**
 * 🎓 졸업장 목록 — 방의 졸업장 더미를 누르면 연다. 최근 졸업이 먼저.
 * 졸업 기록(save.graduated)에 남은 이름 · 도감 번호 · 희귀도 · 성격 · 날짜에 그림만 붙인다
 */
async function roomGrads() {
  const list = (save.graduated || []).map((g, i) => ({ ...g, no: i + 1 })).reverse();
  return Promise.all(list.map(async (g) => ({
    no: g.no, name: g.name, dexId: g.dexId || null, stars: g.stars || 0, nature: g.nature || "", at: g.at || "",
    url: g.dexId ? await spriteUrl({ dexId: g.dexId, isShiny: false }, "anim").catch(() => null) : null,
  })));
}

/*
 * 🎖️ 방 꾸미기 횟수 — 배경 · 가구를 사거나, 배경을 바꾸거나, 가구를 놓고 치우고 옮길 때마다 하나.
 * 이 기능 전에 꾸민 것도 치려고 처음 셀 때 가진 배경 · 가구 수에서 시작한다
 */
function decoTick() {
  if (save.decoN == null) {
    const r = save.room || {};
    save.decoN = (r.owned || []).length + (r.coin || []).length + Math.max(0, (r.themes || []).length - 1);
  }
  save.decoN++;
}

/** 배경·가구를 산다. 사탕은 상점과 같은 지갑에서 나간다. 코인 꾸미기는 코인 지갑으로(coinBuy) */
function roomBuy(kind, id) {
  if (room.isCoin(id)) return coinBuy(kind, id);
  room.normalize(save);
  const r = save.room;
  const list = kind === "theme" ? room.THEMES : room.FURNI;
  const it = list.find((x) => x.id === id);
  if (!it) return { ok: false, reason: "없는 물건입니다" };
  const have = kind === "theme" ? r.themes : r.owned;
  if (have.includes(id)) return { ok: false, reason: "이미 가지고 있습니다" };
  const cost = roomPrice(it.cost);
  if (candy().left < cost) return { ok: false, reason: CUR.lack };
  save.candySpent = (save.candySpent ?? 0) + cost;
  have.push(id);
  if (kind === "theme") r.theme = id; // 산 배경은 바로 바른다
  decoTick();
  writeSave();
  refresh(true);
  pushShop();
  return { ok: true, message: kind === "theme" ? `${it.name} 배경으로 바꿨습니다` : `${battle.josa(it.name, "을를")} 방에 놓았습니다` };
}

/* ---- 코인 꾸미기 (server/src/wallet.js buy) ----
   코인으로만 사는 배경·가구. 산 것은 서버 지갑이 기억하고 세이브(room.coin)에는 받아 둔 목록만
   있다 — 꺼져 있을 때도 방을 그리려고. 지갑을 볼 때마다(상점 탭 · 방 탭) 서버 목록으로 맞춘다. */

let coinCache = null; // { balance, at } — 방 탭에 보일 코인

/** 전설 석상은 전설이 있어야 산다 — 내가 가진 전설의 모습으로 깎인다 */
const hasLegend = () => save.box.some((m) => !isEggMon(m) && (poke.LINES[m.line] || {}).legendary);

/** 전설 석상의 모델 — 방에 둔 전설이 있으면 그 아이, 없으면 가장 많이 자란 전설 */
function statueDex() {
  const legends = save.box.filter((m) => !isEggMon(m) && (poke.LINES[m.line] || {}).legendary);
  if (!legends.length) return null;
  const inRoom = room.monsIn(save, isEggMon);
  const m = legends.find((x) => inRoom.includes(x.id)) || legends.reduce((a, x) => (box.effOf(x, growthSpeed()) > box.effOf(a, growthSpeed()) ? x : a));
  return poke.describe(box.effOf(m, growthSpeed()), m.line).dexId;
}

/**
 * 석상 그림 — 화면이 캔버스로 읽어 돌 색으로 바꾼다. file: 그림은 캔버스로 못 읽어서 data: 로 준다.
 * 💞 커플 액자 · 커플티도 이걸로 받아 그림이 있는 곳만 잘라 쓴다(shiny — 이로치 그림)
 */
const statueImages = new Map();
async function statueImage(dexId, shiny = false) {
  dexId = Number(dexId);
  if (!Number.isInteger(dexId) || dexId < 1 || (dexId > 1100 && !forms.byId(dexId))) return null; // 🔄 폼 번호(10008 …)도
  const key = dexId + (shiny ? ":s" : "");
  if (!statueImages.has(key)) {
    statueImages.set(key, (async () => {
      const p = await poke.spriteWithFallback({ dexId, isShiny: Boolean(shiny) }, CACHE, "still").catch(() => null);
      return p ? "data:image/png;base64," + fs.readFileSync(p).toString("base64") : null;
    })());
  }
  const v = await statueImages.get(key);
  if (!v) statueImages.delete(key); // 못 받았으면 다음에 다시
  return v;
}

/** 지갑이 알려 준 잔액 · 산 목록을 받아 둔다. 서버 목록이 맞다 */
function decoFrom(r) {
  coinCache = { balance: r.balance, at: Date.now() };
  room.normalize(save);
  const next = (r.deco || []).filter(room.isCoin);
  if (JSON.stringify(next) !== JSON.stringify(save.room.coin)) {
    save.room.coin = next;
    room.normalize(save); // 없어진 배경을 바르고 있었으면 오두막으로
    writeSave();
  }
}

/** 방 탭을 열 때 — 지갑이 있으면 잔액 · 산 목록을 다시 받는다. 지갑을 새로 만들지는 않는다 */
async function roomCoins() {
  if (!onlineCfg().enabled || !save.wallet || !save.wallet.id) return { ok: true };
  const r = await walletCall("/" + save.wallet.id, { key: save.wallet.key });
  if (!r.ok) return r;
  decoFrom(r);
  refresh(true);
  return { ok: true };
}

async function coinBuy(kind, id) {
  const it = (kind === "theme" ? room.COIN_THEMES : room.COIN_FURNI).find((x) => x.id === id);
  if (!it) return { ok: false, reason: "없는 물건입니다" };
  room.normalize(save);
  if (save.room.coin.includes(id)) return { ok: false, reason: "이미 가지고 있습니다" };
  if (it.needs === "legend" && !hasLegend()) return { ok: false, reason: "전설의 포켓몬이 있어야 살 수 있습니다 — 석상은 내가 가진 전설의 모습으로 깎입니다" };
  const e = await walletEnsure();
  if (!e.ok) return e;
  const r = await walletCall(`/${save.wallet.id}/buy`, { key: save.wallet.key, item: id });
  if (!r.ok) {
    if (r.status === 409) await roomCoins(); // 다른 PC 에서 이미 샀다 — 목록을 맞춘다
    return r;
  }
  decoFrom(r);
  if (kind === "theme") save.room.theme = id; // 산 배경은 바로 바른다
  decoTick();
  writeSave();
  refresh(true);
  return { ok: true, message: `${kind === "theme" ? `${it.name} 배경으로 바꿨습니다` : `${battle.josa(it.name, "을를")} 방에 놓았습니다`} (🪙${r.balance} 남음)` };
}

/** 배경 바꾸기 · 가구 놓기/치우기 · 둘 아이 고르기 */
function roomSet(patch = {}) {
  room.normalize(save);
  const r = save.room;
  if (patch.theme != null) {
    if (!r.themes.includes(patch.theme) && !r.coin.includes(patch.theme)) return { ok: false, reason: "아직 없는 배경입니다" };
    r.theme = patch.theme;
  }
  if (patch.toggle != null) {
    if (!r.owned.includes(patch.toggle) && !r.coin.includes(patch.toggle) && !coupleGot().includes(patch.toggle)) return { ok: false, reason: "아직 없는 가구입니다" };
    r.off = r.off.includes(patch.toggle) ? r.off.filter((x) => x !== patch.toggle) : [...r.off, patch.toggle];
  }
  // 가구 옮기기 — { id, x, y } 그림 좌표. 가진 가구만. reset 이면 모두 처음 자리로
  if (patch.pos) {
    const { id, x, y } = patch.pos;
    if (!room.MOVABLE.includes(id) || !(r.owned.includes(id) || r.coin.includes(id) || coupleGot().includes(id))) return { ok: false, reason: "옮길 수 없는 가구입니다" };
    if (!room.okPos([x, y])) return { ok: false, reason: "자리가 올바르지 않습니다" };
    r.pos = { ...r.pos, [id]: [x, y] };
  }
  if (patch.posReset) r.pos = {};
  if (patch.tags != null) r.tags = Boolean(patch.tags);
  if (Array.isArray(patch.mons)) {
    const ok = (id) => { const m = box.find(save.box, id); return m && !isEggMon(m); };
    r.mons = [...new Set(patch.mons.map(String))].filter(ok).slice(0, room.MAX_MONS);
  }
  if (patch.theme != null || patch.toggle != null || patch.pos) decoTick(); // 🎖️ 방 꾸미기 한 번
  writeSave();
  refresh(true);
  return { ok: true };
}

/*
 * ---------------- 지니는 도구 — 변하지않는돌 · 💎 메가스톤 · 🌑 빛가림돌 ----------------
 * 물건 칸(m.hold)은 하나 — 변하지않는돌이나 메가스톤. 빛가림돌은 색만 지키는 돌이라 따로(m.shade) 같이 지닌다.
 * (0.24.0 까지는 빛가림돌도 물건 칸이었다 — loadSave 가 옮긴다)
 */

const stoneCount = () => (save.items && save.items.everstone) || 0;
const shadeCount = () => (save.items && save.items.shade) || 0;
const HOLD_NAMES = { everstone: "변하지않는돌", shade: "빛가림돌" };
/** 지닌 도구 이름 — 💎 메가스톤은 mega.json 에서 */
const holdName = (item) => HOLD_NAMES[item] || (mega.stoneForm(item) || {}).stoneName || null;

/**
 * 지닌 도구를 가방으로 돌려 놓는다(팔기 · 놓아주기 · 몰 · 강화 재료). 아이에게서 떼지는 않는다 — 곧 박스에서 빠진다.
 * loose — 몰: 변하지않는돌은 아이와 같이 가니 빛가림돌 · 메가스톤만
 */
function holdBack(m, loose = false) {
  if (!m) return;
  const add = (k) => { save.items = { ...(save.items || {}), [k]: ((save.items || {})[k] || 0) + 1 }; };
  if (m.shade) add("shade");
  if (holdName(m.hold) && !(loose && m.hold === "everstone")) add(m.hold);
}
/** 지닌 것 이름들 — "변하지않는돌 · 빛가림돌" */
const heldNames = (m) => [holdName(m.hold), m.shade ? "빛가림돌" : null].filter(Boolean).join(" · ") || null;

/* ---------------- ✨ 강화 · 💊 특성캡슐 (enhance.js) ---------------- */

const capCount = () => (save.items && save.items.abcap) || 0;

/** 지금 모습의 특성 칸 — 결투(battle.fighter)와 같은 종에서. 알이면 첫 모습 */
function slotsOf(m) {
  const L = poke.LINES[m.line];
  if (!L || !L.ids) return [];
  const dex = L.ids[poke.stageFor(box.effOf(m, growthSpeed()))] || L.ids[1];
  return profile.abilitySlots(m.line, forms.evoDex(m, dex)); // 진화해도 같은 종류의 칸 — 결투 · 상세와 같은 칸(🌅 엘레이드 · 눈여아는 제 특성)
}

/**
 * 강화 재료가 될 수 있나 — 같은 라인의 다른 아이. ♥ 즐겨찾기 · 결투 중은 안 된다.
 * 자란 아이 · 키우는 중인 아이도 된다 — 넣으면 그 성장의 절반을 중심 아이가 물려받는다(ENH_INHERIT)
 */
const inDuel = (id) => Boolean(duel && (duel.ids || []).includes(id));
const matOk = (t, x) => x.id !== t.id && x.line === t.line && !x.fav && !inDuel(x.id);

/** 재료가 남기는 성장 — 멈추지 않은 성장량(변하지않는돌을 지녔어도 쌓인 만큼)의 절반 */
const ENH_INHERIT = 0.5;
const inheritOf = (x) => Math.floor(box.effOf(x, growthSpeed(), true) * ENH_INHERIT);

/**
 * ✨ 강화 — target 에 같은 라인의 mat 을 넣는다. mat 은 박스에서 떠나고, 지닌 도구는 가방으로.
 * mat 성장의 절반은 target 이 물려받는다(사탕처럼 fed 로 — 난이도를 다시 타지 않는다). 그래서 진화 · 졸업할 수도 있다.
 * 키우던 아이를 넣으면 중심 아이를 이어서 키운다.
 */
function enhanceMon(targetId, matId) {
  if (world.isDigimon) return { ok: false, reason: "강화는 포켓몬 세계에만 있습니다" };
  const t = box.find(save.box, targetId);
  const x = box.find(save.box, matId);
  if (!t || !x) return { ok: false, reason: "없는 아이입니다" };
  if (x.id === t.id || x.line !== t.line) return { ok: false, reason: "같은 라인의 다른 아이만 넣을 수 있습니다" };
  if (x.fav) return { ok: false, reason: "즐겨찾기한 아이는 재료로 쓸 수 없습니다. ♥ 를 먼저 풀어 주세요" };
  if (x.fused) return { ok: false, reason: FUSED_NO };
  if (inDuel(x.id)) return { ok: false, reason: "결투 중인 아이는 재료로 쓸 수 없습니다" };
  if ((t.plus || 0) >= enhance.PLUS_MAX) return { ok: false, reason: `이미 +${enhance.PLUS_MAX} 입니다` };
  const r = enhance.step(t, slotsOf(t));
  if (!r) return { ok: false, reason: "강화하지 못했습니다" };
  const tName = poke.describe(box.effOf(t, growthSpeed()), t.line, poke.look(t)).name;
  const xName = poke.describe(box.effOf(x, growthSpeed()), x.line, poke.look(x)).name;
  // 🍼 성장 절반 물려받기 — 넣기 전 모습과 견주어 진화했으면 알린다
  const gift = inheritOf(x);
  const before = poke.describe(box.effOf(t, growthSpeed()), t.line, poke.look(t));
  if (gift > 0) t.fed = (t.fed || 0) + gift;
  const tEff = box.effOf(t, growthSpeed());
  const after = poke.describe(tEff, t.line, poke.look(t));
  recordStage(t, tEff);
  checkGraduation(t, tEff);
  const wasActive = save.activeId === x.id;
  holdBack(x);
  save.box = save.box.filter((m) => m.id !== x.id);
  save.petIds = save.petIds.filter((id) => id !== x.id);
  if (wasActive) save.activeId = t.id; // 키우던 아이가 들어갔으면 중심 아이를 이어서 키운다
  destroyPet(x.id);
  writeSave();
  syncPets();
  refresh(true);
  pushDex();
  const extra = [
    gift > 0 ? `${xName}의 성장 절반 ${fmt(gift)}을 물려받았습니다` : `${xName}은(는) 떠났습니다`,
    after.name !== before.name ? `${before.name} → ${after.name}(으)로 진화!` : "",
    wasActive ? `이제 ${battle.josa(after.name, "을를")} 키웁니다` : "",
  ].filter(Boolean);
  return { ok: true, plus: r.plus, notes: r.notes, gift, message: `✨ ${tName} 강화 +${r.plus} — ${r.notes.join(" · ")} · ${extra.join(" · ")}` };
}

/** 💊 특성캡슐 — 좋은 특성 중 하나로 랜덤. 바꿀 게 없으면 캡슐을 쓰지 않는다 */
function useCapsule(id) {
  if (world.isDigimon) return { ok: false, reason: "특성캡슐은 포켓몬 세계에만 있습니다" };
  const m = box.find(save.box, id);
  if (!m) return { ok: false, reason: "없는 아이입니다" };
  if (capCount() < 1) return { ok: false, reason: "특성캡슐이 없습니다 — 상점에서 삽니다" };
  const r = enhance.capsule(m, slotsOf(m));
  if (!r) return { ok: false, reason: (m.plus || 0) >= 3 ? "바꿀 좋은 특성이 없습니다" : "바꿀 좋은 특성이 없습니다 — 강화 +3 이면 숨겨진 특성도 후보가 됩니다" };
  save.items.abcap = capCount() - 1;
  writeSave();
  refresh(true);
  pushShop();
  const name = poke.describe(box.effOf(m, growthSpeed()), m.line, poke.look(m)).name;
  return { ok: true, message: `💊 ${name}의 특성이 ${r.from} → ${r.to}${r.hidden ? "(숨겨진 특성)" : ""}(으)로 바뀌었습니다` };
}

/** 박스 상세에 실을 강화 · 캡슐 정보 */
function enhanceView(m) {
  if (world.isDigimon) return null;
  const plus = m.plus || 0;
  const mats = save.box.filter((x) => matOk(m, x)).length;
  const slots = slotsOf(m);
  const pool = enhance.capsulePool(m, slots);
  // 캡슐 후보 이름 — "무엇 중에서 바뀌나"가 보여야 누를 마음이 든다
  const capPool = pool.map((i) => ({ name: AB.name(slots[i].id), hidden: Boolean(slots[i].hidden) }));
  // +3 전이라 후보에서 빠진 좋은 숨겨진 특성 — "+3 이면 이것도"라고 알려 준다
  const lockedHidden = plus < 3 ? slots.filter((a, i) => a.hidden && i !== (m.ability ?? 0) && AB.good(a.id)).map((a) => AB.name(a.id)) : [];
  const capItem = SHOP_ALL.find((x) => x.id === "ab-capsule");
  return { plus, max: enhance.PLUS_MAX, next: plus < enhance.PLUS_MAX ? enhance.NEXT[plus + 1] : null, mats, gift: inheritOf(m), // 🍼 재료로 넣으면 물려줄 성장
    caps: capCount(), capPrice: capItem ? priceOf(capItem.cost) : null, capOk: pool.length > 0, capPool, lockedHidden };
}

/** ✨ 재료로 넣을 수 있는 아이들(상세에서 고르는 목록) */
function enhanceMats(id) {
  const t = box.find(save.box, id);
  if (!t) return [];
  return save.box.filter((x) => matOk(t, x)).map((x) => {
    const e = box.effOf(x, growthSpeed());
    const d = poke.describe(e, x.line, poke.look(x));
    const p = profile.build(box.withLv(x, growthSpeed()), e);
    return { id: x.id, name: d.name, stage: d.stage.label, level: p ? p.level : null, ability: p ? p.ability : null, hidden: Boolean(p && p.abilityHidden), ivTotal: p ? p.ivTotal : null, shiny: Boolean(x.shiny), graduated: Boolean(x.graduatedAt), plus: x.plus || 0, hold: heldNames(x), gift: inheritOf(x), active: x.id === save.activeId };
  });
}

/**
 * 도구를 지니게 하거나 뺀다. 한 마리에 하나.
 *
 * 변하지않는돌 — 지니는 순간 "다음 진화 바로 앞"(pokemon.stoneCap)을 holdCap 으로 적어 두고
 * 성장을 거기서 멈춘다(box.effOf). 빼면 돌이 가방으로 돌아오고, 그동안 쌓인 토큰만큼 바로
 * 자란다 — 진화 알림은 평소처럼 refresh 가 띄운다.
 *
 * 빛가림돌(shade) — 성장은 그대로. 마스터(졸업)가 돼도 이로치로 바뀌지 않을 뿐이다(pokemon.look).
 * 졸업 기록 · 사탕 보상도 그대로다. 태어난 이로치는 가릴 수 없다. 물건 칸과 따로(m.shade) — 메가스톤 · 변하지않는돌과 같이 지닌다.
 */
/**
 * 💿 기술 관리 — 결투 · 펫이 쓸 기술을 넷까지 고른다(profile.movePool 가운데서). ids 가 비었거나 null 이면 자동으로
 * (최근에 배운 레벨업 넷 + 기술머신 전부). 패시브스킬(알기술)은 늘 쓴다
 */
function setMoves(id, ids) {
  const m = box.find(save.box, id);
  if (!m || isEggMon(m)) return { ok: false, reason: "알은 기술이 없습니다" };
  if (world.isDigimon) return { ok: false, reason: "디지털 월드에는 기술 관리가 없습니다" };
  const grown = box.effOf(m, growthSpeed());
  const mon = box.withLv(m, growthSpeed());
  const name = poke.describe(grown, m.line, poke.look(m)).name;
  if (!Array.isArray(ids) || !ids.length) {
    delete m.moveSet;
    delete m.moveSeen;
    writeSave();
    refresh(true);
    return { ok: true, message: `${name}의 기술을 자동으로 — 최근에 배운 레벨업 기술 넷과 기술머신을 모두 씁니다` };
  }
  const pool = new Map(profile.movePool(mon, grown).map((x) => [x.id, x]));
  const pick = [...new Set(ids.map(Number))].filter((x) => pool.has(x));
  if (!pick.length || pick.length !== new Set(ids).size) return { ok: false, reason: "떠올릴 수 없는 기술이 있습니다" };
  if (pick.length > profile.MOVE_SET_MAX) return { ok: false, reason: `기술은 ${profile.MOVE_SET_MAX}개까지 고릅니다` };
  m.moveSet = pick;
  m.moveSeen = [...pool.keys()]; // 지금 떠올릴 수 있는 것 — 이 뒤에 배우는 기술이 NEW(넷이 덜 찼으면 바로 쓴다)
  writeSave();
  refresh(true);
  return { ok: true, message: `${name}의 기술을 ${pick.length}개로 정했습니다` };
}

/**
 * 🗑 기술 잊기 — 기술머신으로 배운 것은 지운다(다시 사면 또 배울 수 있다). 레벨업 기술은 잊은 목록(moveForgot)에 넣는다
 * (되살리기로 돌아온다). 패시브스킬은 타고난 것이라 못 잊는다. 마지막 하나는 남긴다 — 기술이 없으면 싸우지 못한다
 */
function forgetMove(id, moveId) {
  const m = box.find(save.box, id);
  if (!m || isEggMon(m)) return { ok: false, reason: "알은 기술이 없습니다" };
  if (world.isDigimon) return { ok: false, reason: "디지털 월드에는 기술 관리가 없습니다" };
  const mv = Number(moveId);
  if ((m.eggMoves || []).includes(mv)) return { ok: false, reason: "패시브스킬은 타고난 기술이라 잊을 수 없습니다" };
  const grown = box.effOf(m, growthSpeed());
  const mon = box.withLv(m, growthSpeed());
  const p = profile.build(mon, grown);
  const x = p && p.pool.find((y) => y.id === mv);
  if (!x) return { ok: false, reason: "이 아이가 아는 기술이 아닙니다" };
  if (p.pool.length <= 1) return { ok: false, reason: "기술이 하나뿐이라 잊을 수 없습니다" };
  if (x.src === "tm") m.tmMoves = (m.tmMoves || []).filter((y) => y !== mv);
  else m.moveForgot = [...new Set([...(m.moveForgot || []), mv])];
  if (Array.isArray(m.moveSet)) {
    m.moveSet = m.moveSet.filter((y) => y !== mv);
    if (!m.moveSet.length) { delete m.moveSet; delete m.moveSeen; } // 고른 기술을 다 잊었으면 자동으로
  }
  writeSave();
  refresh(true);
  const name = poke.describe(grown, m.line, poke.look(m)).name;
  return { ok: true, message: `${name}이(가) ${x.name}을(를) 잊었습니다 — ${x.src === "tm" ? "기술머신으로 다시 배울 수 있습니다" : "기술 관리에서 되살릴 수 있습니다"}` };
}

/** 🗑 잊은 레벨업 기술을 모두 되살린다. 고른 기술이 있으면 NEW 로 세지 않는다(원래 알던 기술) */
function restoreMoves(id) {
  const m = box.find(save.box, id);
  if (!m || !Array.isArray(m.moveForgot) || !m.moveForgot.length) return { ok: false, reason: "잊은 기술이 없습니다" };
  const back = m.moveForgot;
  delete m.moveForgot;
  if (Array.isArray(m.moveSeen)) m.moveSeen = [...new Set([...m.moveSeen, ...back])];
  writeSave();
  refresh(true);
  return { ok: true, message: `잊은 기술 ${back.length}개를 되살렸습니다` };
}

function toggleStone(id, item = "everstone") {
  const m = box.find(save.box, id);
  if (!m) return { ok: false, reason: "없는 아이입니다" };
  if (!holdName(item)) return { ok: false, reason: "모르는 도구입니다" };
  save.items = save.items || {};
  const now = () => poke.describe(box.effOf(m, growthSpeed()), m.line, poke.look(m));
  const before = now();
  const name = before.name;
  const itemName = holdName(item);
  const form = mega.stoneForm(item);
  const base = form ? form.name.replace(/^메가|[XY]$/g, "") : ""; // 메가리자몽X → 리자몽

  // 🌑 빛가림돌 — 물건 칸과 따로. 지녔으면 빼고, 아니면 지니게 한다
  if (item === "shade") {
    if (m.shade) {
      delete m.shade;
      save.items.shade = shadeCount() + 1;
      const after = now();
      writeSave();
      refresh(true);
      pushShop();
      return { ok: true, message: after.isShiny && !before.isShiny ? `빛가림돌을 뺐다 — ${battle.josa(name, "이가")} 이로치로 빛난다!` : `${name}에게서 빛가림돌을 뺐습니다` };
    }
    if (m.shiny) return { ok: false, reason: `${battle.josa(name, "은는")} 태어날 때부터 이로치라 빛가림돌로 가릴 수 없습니다` };
    if (!shadeCount()) return { ok: false, reason: "빛가림돌이 없습니다. 상점에서 살 수 있습니다" };
    if (!poke.stageFor(box.effOf(m, growthSpeed()))) return { ok: false, reason: "알에게는 지니게 할 수 없습니다" };
    m.shade = true;
    save.items.shade = shadeCount() - 1;
    writeSave();
    refresh(true);
    pushShop();
    return { ok: true, message: before.isShiny ? `${battle.josa(name, "이가")} 빛가림돌을 지녔다 — 원래 색으로 돌아왔다` : `${battle.josa(name, "이가")} 빛가림돌을 지녔다. 졸업해도 이로치로 바뀌지 않습니다` };
  }

  if (m.hold === item) {
    m.hold = null;
    m.holdCap = null;
    save.items[item] = (save.items[item] || 0) + 1;
    const after = now();
    writeSave();
    refresh(true);
    pushShop();
    if (form) return { ok: true, message: `${name}에게서 ${battle.josa(itemName, "을를")} 뺐습니다` };
    return { ok: true, message: after.name !== name ? `변하지않는돌을 뺐다 — ${battle.josa(name, "이가")} ${after.name}(으)로 진화했다!` : `${name}에게서 변하지않는돌을 뺐습니다` };
  }

  if (holdName(m.hold)) return { ok: false, reason: `${battle.josa(name, "은는")} 이미 ${battle.josa(holdName(m.hold), "을를")} 지니고 있습니다. 먼저 빼 주세요` };
  if (!(save.items[item] || 0)) return { ok: false, reason: `${itemName}이 없습니다. 상점에서 살 수 있습니다` };
  const eff = box.effOf(m, growthSpeed());
  if (!poke.stageFor(eff)) return { ok: false, reason: "알에게는 지니게 할 수 없습니다" };

  if (form) {
    // 💎 그 라인의 아이만 — 진화 전에도 미리 지닐 수 있다. 메가진화는 그 종이 되었을 때
    if (!mega.lineFits(poke.LINES[m.line].ids, item)) return { ok: false, reason: `${battle.josa(itemName, "은는")} ${base}의 메가스톤입니다` };
    if (!mega.lineDex(poke.LINES[m.line].ids, m.gender).has(form.dex)) return { ok: false, reason: `${m.gender} ${battle.josa(name, "은는")} ${battle.josa(base, "이가")} 될 수 없어 ${battle.josa(itemName, "을를")} 지닐 수 없습니다` };
    m.hold = item;
    save.items[item] = (save.items[item] || 0) - 1;
    writeSave();
    refresh(true);
    pushShop();
    const ready = before.dexId === form.dex;
    return { ok: true, message: ready ? `${battle.josa(name, "이가")} ${battle.josa(itemName, "을를")} 지녔다 — 결투에 나가면 ${form.name}(으)로 ${form.primal ? "원시회귀" : "메가진화"}합니다` : `${battle.josa(name, "이가")} ${battle.josa(itemName, "을를")} 지녔다. ${base}(으)로 진화하면 메가진화할 수 있습니다` };
  }

  const cap = poke.stoneCap(m.line, eff);
  if (cap == null) return { ok: false, reason: `${battle.josa(name, "은는")} 더 진화하지 않는 모습이라 돌이 필요 없습니다` };
  m.hold = "everstone";
  m.holdCap = cap;
  save.items.everstone = stoneCount() - 1;
  writeSave();
  refresh(true);
  pushShop();
  return { ok: true, message: `${battle.josa(name, "이가")} 변하지않는돌을 지녔다. 이제 진화하지 않습니다` };
}

const SHOP_ALL = [
  { id: "egg", name: "포켓몬 알", cost: 2, desc: "평범한 알. 박스에 한 마리 늘어난다", icon: "🥚", egg: "plain" },
  { id: "egg-super", name: "슈퍼 알", cost: 7, desc: "★3 이상 확정", icon: "🥚", egg: "super" },
  { id: "egg-legend", name: "희귀 알", cost: 18, desc: "★4 이상 확정", icon: "🥚", egg: "legend" },
  /*
   * 전설은 야생(출현의 0.5% 남짓)과 레이드 조각으로만 얻었다 — 사탕을 아무리 모아도 운이었다.
   * 무작위 전설 하나(환상 제외). 레이드 조각은 "고른" 전설이라 쓸모가 겹치지 않는다.
   * 값은 마스터볼(🍬40)보다 비싸게, 한 주에 하나 — 사탕이 쌓인 사람이 전설을 한 번에 다 모으지 않게
   */
  { id: "egg-mythic", name: "전설의 알", cost: 60, desc: "전설의 포켓몬 하나가 깨어난다 — 아직 없는 전설부터(환상의 포켓몬은 야생에서만). 한 주에 1개만 살 수 있다", icon: "🥚", egg: "mythic", weekly: "mythicWeek" },
  { id: "rare-candy", name: "이상한사탕", cost: 1, desc: "키우는 아이를 1000만 만큼 자라게 한다", icon: "🍬" },
  { id: "mint", name: "민트", cost: 2, desc: "성격만 다시 뽑는다. 키우던 건 그대로", icon: "🌿" },
  { id: "everstone", name: "변하지않는돌", cost: 3, desc: "지닌 아이는 진화하지 않는다. 박스 › 상세에서 지니게 하거나 뺀다. 빼면 돌아온다", icon: "🪨" },
  { id: "shade", name: "빛가림돌", cost: 3, desc: "지닌 아이는 졸업(마스터)해도 이로치로 바뀌지 않는다. 태어난 이로치는 그대로. 메가스톤 · 변하지않는돌과 같이 지닐 수 있다. 박스 › 상세에서 지니게 하거나 뺀다", icon: "🌑" },
  { id: "ab-capsule", name: "특성캡슐", cost: 20, desc: "쓰면 그 아이의 특성이 그 종의 좋은 특성(결투에서 효과가 있는 것) 중 하나로 랜덤으로 바뀐다. 숨겨진 특성은 강화 +3 이상만. 박스 › 상세의 ✨ 강화 카드에서 쓴다", icon: "💊" },
  { id: "tm", name: "기술머신", cost: 3, desc: "키우는 아이에게 어울리는 기술머신 기술 하나를 가르친다 — 자기 타입 · 강한 쪽 공격 · 아직 없는 타입부터. 쓸 기술은 박스 › 상세 › 기술 관리에서 고른다", icon: "💿" },
  { id: "great-ball", name: "슈퍼볼 3개", cost: 1, desc: "야생 포켓몬이 1.5배 잘 잡힌다", icon: "🔵", ball: "great" },
  { id: "ultra-ball", name: "하이퍼볼 3개", cost: 2, desc: "야생 포켓몬이 2배 잘 잡힌다", icon: "🟡", ball: "ultra" },
  { id: "master-ball", name: "마스터볼", cost: 40, desc: "던지면 반드시 잡힌다. 전설도. 한 주에 1개만 살 수 있다", icon: "🟣", ball: "master", weekly: "masterWeek" },
  { id: "charm", name: "반짝이는 부적", cost: 60, desc: "이로치 확률 2배. 한 번만 살 수 있다", icon: "✨", once: true },
];
/**
 * 🦖 디지털 월드의 상점 — 디지타마 · 진화 캡슐만. 변하지않는돌은 없다(디지몬은 쓰는 대로 갈리며 자라는 게 재미다).
 * 진화 캡슐은 이상한사탕 자리(같은 값 · 같은 성장량) — 사탕을 먹이는 게 아니라 데이터를 주입한다
 */
const DIGI_SHOP = {
  egg: { name: "디지타마", desc: "디지코드로 감싼 알. 박스에 들어오면 무늬가 드러난다 — 무엇이 깨어날지는 아무도 모른다", icon: "🥚", egg: "digicode" },
  "rare-candy": { name: "진화 캡슐", desc: "키우는 디지몬에게 데이터 1000만을 주입한다. 다음 진화가 가까워진다 — 어느 쪽으로 갈릴지는 그동안 쓴 버릇대로", icon: "💊", capsule: true },
};
const SHOP = world.isDigimon ? SHOP_ALL.filter((x) => DIGI_SHOP[x.id]).map((x) => ({ ...x, ...DIGI_SHOP[x.id] })) : SHOP_ALL;

let save = {
  /**
   * 박스 — 보유한 아이들. box.js 참고.
   *
   * activeId 가 "키우는 중"이고, 늘어난 토큰은 그 아이에게만 적립된다.
   * petIds 는 바탕화면에 띄운 아이들 (여러 마리 가능).
   */
  box: [],
  activeId: null,
  petIds: [],
  lastTotal: undefined, // 성장 적립의 기준점. undefined면 이번엔 적립하지 않는다

  /* ---- 아래는 0.1.x 세이브를 읽기 위한 것. 옮긴 뒤에는 쓰지 않는다 ---- */
  lineIndex: null, // null이면 아직 안 뽑은 것. 첫 실행에 뽑는다
  natureIndex: null,
  /**
   * 이 개체를 받은 시점의 누적 토큰.
   *
   * 성장은 (누적 - bornAt)으로 잰다. 누적 전체로 재면 뭘 뽑든
   * 곧바로 최종 진화라서, 키우는 게임인데 키우는 과정이 없어진다.
   */
  bornAt: 0,
  candySpent: 0, // 지금까지 쓴 사탕
  phioneSplit: true, // 피오네 · 마나피를 나눈 뒤의 세이브인가(0.13.4) — 새 세이브는 처음부터 나뉘어 있다
  wildMidFix: true, // 0.13.1 에 2차 진화로 잡은 아이를 되돌려 받았나(0.13.6) — 새 세이브는 해당 없음
  twoStageMaster: true, // 2단 진화 라인의 마스터가 9억으로 내려온 뒤의 세이브인가(0.14.4) — 새 세이브는 해당 없음
  candyBonus: 0, // 졸업·한도 달성으로 받은 보너스 사탕
  candyExtra: 0, // 사탕 타임으로 더 쳐 준 토큰 — 사탕을 셀 때만 얹는다
  candyDebtFix: true, // 로그가 지워져 생긴 사탕 빚을 메웠나(0.15.2) — 새 세이브는 해당 없음
  megaOn: true, // 💎 메가진화 쓰기 — 끄면 돌을 지녀도 메가진화하지 않는다(에너지도 안 쓴다)
  megaEnergy: 0, // ⚡ 메가 에너지(0~mega.MAX)
  megaAcc: 0, // 다음 에너지까지 쌓인 토큰
  megaLast: undefined, // 마지막으로 본 장부 누적 — 늘어난 만큼 megaAcc 에. 없으면 지금부터
  candyTokens: undefined, // 사탕을 세는 토큰(늘어난 만큼 쌓음 — 로그가 지워져도 안 준다). 없으면 box.accrue 가 지금 셈으로 채운다
  badges: [], // 딴 체육관 배지(gyms.json 의 id) — 딴 순서대로
  gymWeek: null, // 체육관에서 진 횟수를 센 주(그 주 월요일)
  gymLoss: 0, // 이번 주에 진 횟수 — GYM_TRIES 까지
  gymLegend: false, // 배지 8개 보상(전설의 알)을 받았나
  weekly: null, // 🎫 주간 도전 이번 주 진행 — { week, got(증표를 받은 상대 id), loss(진 횟수) }
  weeklyAll: 0, // 🎫 지금까지 받은 증표 수(주가 바뀌어도 남는다)
  road: null, // 🏆 챔피언 로드 이번 주 진행 — { week, cleared(깬 관문 수), loss(진 횟수) }
  champion: null, // 🏆 챔피언 기록 — { clears, streak, best, last(주), hall: [{ week, team }] }
  guilds: [], // 🏰 지금 보고 있지 않은 다른 길드들(save.guild 와 같은 꼴) — 여러 길드에 들 수 있다(MAX_GUILDS)
  updateSkip: null, // "이 버전은 그만 알리기"를 누른 새 버전 — 팝오버 띠만 접는다
  updateNotified: null, // Windows 알림을 이미 보낸 새 버전 — 버전마다 한 번
  updateTry: null, // ⬇ 업데이트를 누른 때 { from, to, at } — 다시 켜졌을 때 다 깔렸나 본다(updateAftermath)
  newsSeen: null, // 📢 새 소식을 열어 본 버전 — 지금 버전과 다르면 📢 에 빨간 점
  week: null, // 📊 이번 주 — { key, start: { id: 성장량 }, last: { id: 성장량 } } (report.track)
  weekLog: [], // 📊 지난 리포트 — 주가 바뀔 때 한 장씩(report.archive), 12주까지
  reportSeen: null, // 마지막으로 열어 본 지난 리포트의 주 — 새 리포트가 나오면 홈 버튼에 점
  checkinDay: null, // 출석 코인을 받은 날(내 PC 날짜) — 홈의 출석 버튼이 "출석 ✓" 가 된다
  charm: false, // 반짝이는 부적 보유
  shiny: false, // 지금 키우는 개체가 이로치인가
  seen: [], // 한 번이라도 받아본 라인 (도감 진행도)
  /**
   * 라인별로 실제 도달한 최고 단계. { lineIndex: stageIndex }
   *
   * 이게 없으면 도감이 최종 진화 모습만 보여준다 —
   * 아직 파비코인데 도감엔 파비코리로 뜨는 문제가 생긴다.
   * 안 키운 모습을 가진 것처럼 보여주면 도감이 거짓말을 한다.
   */
  maxStage: {},
  graduated: [], // 마스터까지 키운 개체들
  graduatedAt: null, // 마지막으로 졸업 처리한 개체의 bornAt (중복 기록 방지)
  /**
   * 바탕화면 펫으로 띄울 라인. null이면 지금 키우는 개체를 따라간다.
   *
   * 키우는 건 한 마리뿐이지만, 도감에 있는 아이를 대표로 세워두고
   * 싶을 수 있다. 키우는 개체와 보이는 개체를 분리한다.
   */
  petLine: null,
  petVisible: false,
  petPos: null,
  wanderLevel: "rare",
  /**
   * 펫이 기술을 쓰는 빈도. "off" | "rare" | "often"
   * 언제 쓰는지는 펫 창이 정한다 (renderer/pet.js). 여기선 얼마나 자주인지만.
   */
  moveLevel: "rare",

  /* ---- 설정 ---- */
  /**
   * 난이도. 둘 다 100%가 기본이다.
   *   growthPct  성장 속도. 200%면 같은 토큰으로 두 배 빨리 자란다
   *   pricePct   상점 가격에 곱한다
   */
  /**
   * 직접 적어 넣은 한도(토큰). { claude: {block, week}, codex: {...} }
   *
   * Claude의 공식 한도는 로컬 어디에도 없다 — 로그에도, 캐시에도.
   * 그래서 지어내는 대신 사용자가 아는 값을 받는다. 비워 두면 %를 내지 않고
   * 쓴 양만 보여준다.
   */
  limits: {},
  /**
   * 결투 보상으로 받은 나무열매. { "figy-berry": 2, ... }
   * battleDay/battleRewards 는 하루 보상 횟수를 센다 (BATTLE_REWARDS_PER_DAY).
   */
  berries: {},
  /** 가방의 도구. { everstone: 1, shade: 1 } — 지니게 하면 줄고, 빼면 돌아온다 */
  items: {},
  battleDay: null,
  battleRewards: 0,
  /**
   * 야생 포켓몬이 나오는 빈도. "off" | "rare" | "often" (wild.js PACE)
   * wildDay/wildCount 는 오늘 몇 번 나왔나 — 하루 상한을 센다.
   */
  wildLevel: "rare",
  wildDay: null,
  wildCount: 0,
  /**
   * 친선 배틀. friendTeam 은 등록해 둔 내 팀 코드 — 친구에게 보낸 바로 그 코드로 싸워야
   * 두 PC에서 같은 결투가 나온다. 등록한 뒤에 아이가 자라도 코드는 그대로다.
   */
  trainerName: "",
  friendTeam: null, // { code, monId, at }
  friendRecord: { w: 0, l: 0, d: 0 },
  /**
   * 교환. tradeSent 는 보낸 코드(잃어버리면 다시 복사할 수 있게 최근 몇 개),
   * tradeReceived 는 받은 코드의 nonce — 같은 코드를 두 번 받지 못하게 한다.
   */
  tradeSent: [],
  tradeReceived: [],
  /**
   * 온라인 기능(실시간 배틀). 이 앱이 처음으로 밖으로 무언가를 보내는 기능이라 기본은 꺼짐.
   * 켜면 배틀 탭의 실시간 배틀이 중계 서버(server/)에 붙는다. 보내는 건 팀 코드와 이름뿐 —
   * 토큰 기록은 보내지 않는다. relay 가 비어 있으면 DEFAULT_RELAY 를 쓴다.
   */
  online: { enabled: false, relay: "" },
  /** 방해 금지 시간. 이 사이에는 저절로 나오지 않는다 (wild.js inQuiet) */
  wildQuiet: { enabled: false, from: 22, to: 8 },
  /**
   * 들어가 있는 길드. { code, name, memberId, key, leader } — key 는 서버가 준 내 칸 열쇠.
   * 내보내졌거나 길드가 없어졌으면 gone 에 이유가 남는다(화면이 알려 주고 지운다).
   */
  guild: null,
  /**
   * 💞 커플. { code, memberId, key, created, since, partner } — since 는 상대가 받아 준 때(그 전에는 기다리는 중).
   * 상대가 헤어졌거나 초대가 지났으면 gone 에 이유가 남는다(화면이 알려 주고 지운다)
   */
  couple: null,
  /** 이때까지 새 커플을 맺지 못한다 — 내가 헤어진 뒤 하루 */
  coupleCool: 0,
  /** 길드 순위에 내 토큰 합계(이번 주·오늘)를 공개하나. 끄면 순위에 "비공개"로 나온다 */
  guildShare: true,
  /** 코인 지갑 { id, key } — 잔액은 서버에 있다(server/src/wallet.js). 열쇠를 잃으면 지갑도 잃는다 */
  wallet: null,
  /** 길드 주간 1위를 한 주들. [{ guild, week }] — 방에 메달 액자로 걸린다 */
  weekTop: [],
  /** 버닝타임 — 정해 둔 시간에 쓴 토큰은 성장 몇 배 (burning.js). 없으면 기본(코어 10~16 · 야근 18~0, 4배) */
  burning: null,
  /** 상점에서 산 볼. 몬스터볼은 출현마다 공짜로 주니 여기 없다 */
  balls: { great: 0, ultra: 0 },
  /**
   * 사용자가 더해 준 경로.
   *
   * 기본 경로를 대체하지 않고 앞에 끼워 넣는다 — "여기도 봐 줘"이지
   * "여기만 봐"가 아니다. 잘못 지정했을 때 멀쩡히 읽히던 게 통째로
   * 사라지는 쪽이 더 나쁘다.
   *
   *   logs   { claude: [폴더...], codex: [폴더...] }
   *   quota  { claude: 파일, codex: 파일 }
   */
  logRoots: { claude: [], codex: [] },
  quotaFiles: {},
  growthPct: 100,
  pricePct: 100,
  notifyEnabled: true,
  warnPercent: 80, // Codex 주간 한도 경고 기준
  /**
   * 트레이 아이콘. "logo" | "mon"
   *
   * 기본은 로고다. 알림 영역에는 앱이 스무 개쯤 모여 있고, 16px로 줄인
   * 포켓몬 스프라이트는 뭉개져서 어느 앱인지 알아볼 수가 없다.
   * 현재 포켓몬을 보고 싶으면 "mon"으로 바꾼다.
   */
  trayIcon: "logo",
  petSize: 128,
  /** 팝오버 창 크기. 테두리를 끌어 바꾸면 기억한다. null 이면 기본(400 × 화면에 맞는 높이) */
  popSize: null,
  pollMinutes: 0.5, // 갱신 주기(분). 0.5 = 30초
  autoLaunch: false,
  hotkey: "Control+Alt+P", // ⌨️ 어디서든 팝오버 여닫기(Electron 가속키 표기). "" 이면 끔
};

let hadSave = false; // 세이브 파일이 원래 있었는가 (첫 실행 vs 이전 버전 이어받기)
/*
 * 읽어들인 순간의 원문.
 *
 * 기동 중에 세이브는 여러 번 다시 쓰인다(이전 버전 이어받기·프로필 채우기·
 * 토큰 적립). 그래서 나중에 "원본을 남겨 두자"며 파일을 복사하면 이미 우리가
 * 손댄 뒤의 것이 남는다. 사용자가 켜기 전에 뭐가 있었는지는 여기에만 있다.
 */
let rawAtLoad = null;

/**
 * 세이브를 못 읽었는가. "파일이 없다"와는 다른 뜻이다.
 *
 * 이게 참이면 아무것도 새로 만들지 않고 아무것도 쓰지 않는다 —
 * 읽지 못한 것을 첫 실행으로 오해하면 멀쩡한 진행 위에 새 알을 깐다.
 */
let loadFailed = false;

/** 0.14.4 로 올리며 졸업한 2단 진화 아이들 — 켠 뒤 알림 한 번 */
const twoStageGrads = [];

function loadSave() {
  let raw = null;
  try {
    // BOM이 붙은 파일(PowerShell 등 다른 도구가 쓴 경우)에서 JSON.parse가 터진다.
    // 그러면 설정이 통째로 기본값으로 떨어지는데, 오류도 안 나서 원인을 찾기 어렵다.
    raw = fs.readFileSync(SAVE, "utf8");
  } catch (e) {
    /*
     * 파일이 없으면 진짜 첫 실행이다. 그 외(잠김·권한·설치 중 교체)는 다르다.
     *
     * 예전에는 둘을 같이 삼켰다. 설치 관리자가 파일을 바꾸는 중에 앱이 떠서
     * 못 읽자 첫 실행으로 보고 알을 하나 깠고, 화면에는 없던 포켓몬 한 마리가,
     * 디스크에는 원래 박스가 남아 서로 다른 말을 했다.
     */
    if (e.code !== "ENOENT") {
      loadFailed = true;
      console.error("[save] 읽지 못했습니다 (" + e.code + "). 이번 실행에서는 아무것도 저장하지 않습니다.");
    }
  }

  if (raw !== null) {
    try {
      const clean = raw.charCodeAt(0) === 0xfeff ? raw.slice(1) : raw;
      const loaded = JSON.parse(clean);
      hadSave = true;
      rawAtLoad = raw;
      save = { ...save, ...loaded };
      // bornAt이 없던 시절의 세이브는 0으로 둔다 —
      // 지금 키우던 개체가 갑자기 알로 돌아가면 진행을 빼앗는 셈이다.
      if (typeof loaded.bornAt !== "number") save.bornAt = 0;
      if (!loaded.phioneSplit) save.phioneSplit = false; // 옛 세이브 — 아래에서 한 번 옮긴다
      if (!loaded.wildMidFix) save.wildMidFix = false; // 옛 세이브 — 아래에서 한 번 살핀다
      if (!loaded.twoStageMaster) save.twoStageMaster = false; // 옛 세이브 — 9억을 넘긴 2단 진화 아이를 아래에서 졸업시킨다
      if (!loaded.candyDebtFix) save.candyDebtFix = false; // 옛 세이브 — 로그가 지워져 생긴 사탕 빚을 아래에서 한 번 메운다(0.15.2)
    } catch (e) {
      // 파일은 있는데 깨졌다. 덮어쓰지 않고 따로 치워 둔 뒤 멈춘다.
      loadFailed = true;
      try {
        fs.copyFileSync(SAVE, SAVE + ".corrupt-" + Date.now());
        console.error("[save] 깨진 파일을 .corrupt-* 로 복사해 뒀습니다: " + e.message);
      } catch {}
      console.error("[save] 해석하지 못했습니다. 이번 실행에서는 아무것도 저장하지 않습니다.");
    }
  }
  if (!Array.isArray(save.seen)) save.seen = [];
  if (!Array.isArray(save.graduated)) save.graduated = [];
  if (!Array.isArray(save.guilds)) save.guilds = []; // 🏰 옛 세이브 — 길드 하나뿐
  if (!save.maxStage || typeof save.maxStage !== "object") save.maxStage = {};
  if (!Array.isArray(save.box)) save.box = [];
  if (!Array.isArray(save.petIds)) save.petIds = [];
  // 🌑 빛가림돌이 물건 칸에서 나왔다(메가스톤 · 변하지않는돌과 같이 지닌다) — 옛 세이브의 hold: "shade" 를 m.shade 로
  for (const m of save.box) if (m && m.hold === "shade") { m.hold = null; m.shade = true; }
  // 0.13.1 은 야생 아이를 한 칸 더 키워 넣었다(baby → mid) — 옛 아이는 그 차이만큼 더해 주고(wildMid),
  // 새로 잡은 아이는 mid 성장량으로 넣었다. 잘못 알아들은 것이었다: 니드런은 니드런으로 나오고 잡혀야 한다.
  // "알에서 부화를 기다리는 것처럼" 보이던 건 단계 이름("부화") 탓이었다 — 이제 첫 모습은 "1차 진화"다.
  // 한 번만, 더한 만큼을 도로 뺀다(그 사이 키운 만큼은 그대로 남는다)
  //
  // 다만 0.13.1 을 쓰는 동안 새로 잡은 아이는 바탕화면에 2차 진화(니드리노)로 나왔고 그 모습으로 잡혔다 —
  // 그 아이까지 첫 모습으로 내리면 "니드리노를 잡았는데 니드런이 들어왔다"가 된다(0.13.2 ~ 0.13.5 가 그랬다).
  // 둘은 세이브만으로는 구별되지 않는다(같은 성장량 · 같은 표시). 날마다 남기는 백업으로 가린다(caughtIn0131)
  const STEP = poke.STAGES[2].at - poke.STAGES[1].at;
  const mid0131 = save.wildMidFix === false || save.box.some((m) => m && m.wildMid) ? caughtIn0131() : null;
  const wildLines = new Set();
  const touched = new Set(); // 여기서 다룬 아이 — 아래 "돌려주기"가 한 번 더 더하지 않게
  for (const m of save.box) {
    if (!m || !m.wildMid) continue;
    delete m.wildMid;
    touched.add(m);
    if (mid0131 && mid0131(m, true)) continue; // 2차 진화로 잡은 아이 — 그 모습 그대로 둔다
    m.fed = Math.max(0, (m.fed || 0) - STEP);
    m.maxStage = poke.stageFor(box.effOf(m, growthSpeed()), m.line); // 다시 진화하면 알림이 뜨게
    wildLines.add(m.line);
  }
  // 이미 0.13.2 ~ 0.13.5 가 첫 모습으로 내려 버린 아이 — 내린 만큼 돌려준다. 한 번만
  if (save.wildMidFix === false) {
    for (const m of save.box) {
      if (!m || !m.wild || touched.has(m) || !mid0131 || !mid0131(m, false)) continue;
      m.fed = (m.fed || 0) + STEP;
      const st = poke.stageFor(box.effOf(m, growthSpeed()), m.line);
      m.maxStage = Math.max(m.maxStage ?? 0, st); // 켤 때 "진화했다" 알림이 뜨지 않게
      save.maxStage[m.line] = Math.max(save.maxStage[m.line] ?? -1, st);
    }
    save.wildMidFix = true;
  }
  // 0.14.4 — 2단 진화 라인(가디 → 윈디 등)의 마스터가 15억에서 9억으로 내려왔다. 이미 9억을 넘긴 아이는
  // 켜자마자 졸업시킨다(기록 · 사탕 5개). 키우는 아이만 졸업을 세던 것과 달리 박스의 아이도 한 번에. 한 번만
  if (save.twoStageMaster !== true) {
    for (const m of save.box) {
      if (!m || m.graduatedAt || !poke.isTwoStage(poke.LINES[m.line])) continue;
      const before = save.graduated.length;
      checkGraduation(m, box.effOf(m, growthSpeed()));
      if (save.graduated.length > before) twoStageGrads.push(save.graduated[save.graduated.length - 1].name);
    }
    save.twoStageMaster = true;
  }
  /*
   * 0.13.1 은 잡을 때 도감에도 2차 진화(니드리노)를 "만남"으로 적었다. 되돌린 라인마다 박스에서
   * 실제로 닿은 가장 높은 단계로 내린다 — 0.13.1 이 적는 값(2)일 때만, 그보다 높은 기록은 건드리지 않는다.
   * 박스를 떠난 아이(판 · 몰에 올린)가 닿았던 2차 진화는 여기서 알 수 없어 같이 내려간다 — 다시 키우면 돌아온다
   */
  for (const line of wildLines) {
    if (save.maxStage[line] !== 2) continue;
    const best = Math.max(1, ...save.box.filter((m) => m && m.line === line).map((m) => m.maxStage ?? 0));
    if (best < 2) save.maxStage[line] = best;
  }

  /*
   * 피오네 · 마나피 나누기(lines.json · scripts/build-lines.mjs). 예전엔 피오네 라인이 80M 에 마나피로 진화했다.
   * 마나피 모습까지 자란 아이는 새 마나피 라인으로 옮겨 보이던 모습 그대로 둔다. 한 번만 —
   * 이제 피오네는 진화하지 않으니, 다음에 또 하면 다 자란 피오네가 마나피가 된다
   */
  if (save.phioneSplit === false) {
    const phione = poke.LINES.findIndex((l) => l.single && l.ids[1] === 489);
    const manaphy = poke.LINES.findIndex((l) => l.single && l.ids[1] === 490);
    if (phione >= 0 && manaphy >= 0) {
      for (const m of save.box) {
        if (!m || m.line !== phione || poke.stageFor(box.effOf(m, growthSpeed())) < 2) continue;
        m.line = manaphy;
        if (!save.seen.includes(manaphy)) save.seen.push(manaphy);
        save.maxStage[manaphy] = Math.max(save.maxStage[manaphy] ?? -1, m.maxStage ?? 1);
      }
    }
    save.phioneSplit = true;
  }
}

/**
 * 0.13.1 을 쓰는 동안 2차 진화 모습으로 잡은 야생 아이인가 — 백업(하루 하나, 7일)으로 가린다.
 *
 *   - 0.13.1 이 나온 날(UTC 2026-10-29) 이후에 잡혔고
 *   - 0.13.1 이전 백업(어느 아이에게도 wildMid 가 없던 때)에는 없었고
 *   - (이미 첫 모습으로 내려간 아이는) 0.13.1 때 백업에 wildMid 로 남아 있다
 *
 * 0.13.1 이 나오기 전에 잡은 아이는 0.13.0 이 첫 모습으로 넣었고, 0.13.1 이 한 칸 올렸던 것뿐이다 — 그 아이는 첫 모습이 맞다.
 * 백업이 7일 치라 0.13.1 때 백업이 이미 지워졌으면 이미 내려간 아이는 찾지 못한다(그대로 둔다).
 * 돌려주는 함수(m, nowMid) — nowMid 는 아직 wildMid 가 붙어 있는(0.13.1 에서 바로 올라온) 아이
 */
const RELEASED_0131 = "2026-10-29";
function caughtIn0131() {
  const old = new Set(); // 0.13.1 전 백업에 있던 야생 아이
  const mid = new Set(); // 0.13.1 때 백업에 wildMid 로 있던 아이
  let names = [];
  try {
    names = fs.readdirSync(BACKUPS).filter((n) => /^save-\d{4}-\d{2}-\d{2}\.json$/.test(n)).sort(); // 이름 순 = 날짜 순
  } catch {}
  let after = false;
  for (const n of names) {
    let s;
    try {
      const raw = fs.readFileSync(path.join(BACKUPS, n), "utf8");
      s = JSON.parse(raw.charCodeAt(0) === 0xfeff ? raw.slice(1) : raw);
    } catch {
      continue;
    }
    const wild = (Array.isArray(s.box) ? s.box : []).filter((m) => m && m.wild && m.id);
    if (wild.some((m) => m.wildMid)) after = true;
    for (const m of wild) {
      if (!after) old.add(m.id);
      else if (m.wildMid) mid.add(m.id);
    }
  }
  return (m, nowMid) =>
    String(m.caughtAt || "") >= RELEASED_0131 && !old.has(m.id) && (nowMid || mid.has(m.id));
}

function writeSave() {
  // 못 읽고 시작한 판은 저장하지 않는다. 덮어쓰면 진짜 진행이 날아간다.
  if (loadFailed) return;
  /*
   * 임시 파일에 다 쓴 뒤 이름을 바꾼다.
   *
   * writeFileSync 는 먼저 파일을 비우고 쓴다. 그 사이에 앱이 죽거나 다른
   * 인스턴스가 읽으면 반쪽짜리를 보게 되고, 그걸 "빈 세이브"로 읽은 쪽이
   * 알을 까서 덮어쓴다. rename 은 원자적이라 중간 상태가 없다.
   */
  const tmp = SAVE + ".tmp";
  // 그날 처음 쓰는 거라면 덮기 전의 파일을 남긴다. backup.js 참고.
  backup.daily(SAVE, BACKUPS);
  try {
    fs.writeFileSync(tmp, JSON.stringify(save), "utf8");
    fs.renameSync(tmp, SAVE);
  } catch (e) {
    try { fs.rmSync(tmp, { force: true }); } catch {}
    // 조용히 넘어가면 "왜 진행이 안 남지"를 영영 못 찾는다.
    console.error("[save] 쓰지 못했습니다 (" + (e.code || e.message) + ")");
  }
}

const fmt = (n) =>
  n >= 1e9 ? (n / 1e9).toFixed(2) + "B"
  : n >= 1e6 ? (n / 1e6).toFixed(1) + "M"
  : n >= 1e3 ? (n / 1e3).toFixed(1) + "K"
  : String(n);

/** 남은 시간을 "3일 4시간" / "4시간 10분" 형태로 */
const hm = (ms) => {
  if (ms <= 0) return "곧";
  const h = Math.floor(ms / 3600000);
  const m = Math.floor((ms % 3600000) / 60000);
  if (h >= 24) return Math.floor(h / 24) + "일 " + (h % 24) + "시간";
  return h ? h + "시간 " + m + "분" : m + "분";
};

let lastTotal = 0; // 마지막으로 읽은 누적 토큰. 사탕 계산에 쓴다.

/**
 * 성장 속도 배수. 200%면 2 — 같은 토큰으로 두 배 빨리 자란다.
 *
 * 처음엔 이 값을 임계값에 곱했는데 그러면 200%가 "두 배 더 써야 한다"가 되어
 * 이름과 반대로 움직였다. 속도는 성장량에 곱하는 쪽이 맞다.
 */
const growthSpeed = () => Math.max(0.1, (save.growthPct ?? 100) / 100);
/** 난이도를 반영한 상점 가격. 공짜가 되지는 않게 최소 1개. */
const priceOf = (cost) => Math.max(1, Math.round((cost * (save.pricePct ?? 100)) / 100));

/**
 * 🍬 사탕 빚 메우기(0.15.2, 한 번만) — 0.15.0 까지는 사탕을 남은 로그 합계로 셌다. Claude Code 가 30일 지난 로그를
 * 지우면 "번 사탕"이 "쓴 사탕"보다 적어져(빚) 아무리 써도 0개로 보였다. 0.15.1 의 장부는 그 상태에서 이어 가서
 * 빚이 남았다. 모자란 만큼 보너스로 채워 0에 맞추고, 사과로 DEBT_GIFT 를 더 얹는다. 빚이 없던 세이브는 표시만 한다.
 * box.accrue 가 candyTokens 를 세운 뒤에 부른다.
 */
const DEBT_GIFT = 10;
function makeGoodCandy() {
  if (typeof save.candyTokens !== "number") return; // 아직 첫 셈 전 — 다음 갱신에
  const c = candy();
  const debt = Math.max(0, c.spent - c.earned);
  save.candyDebtFix = true;
  if (debt > 0) {
    save.candyBonus = (save.candyBonus ?? 0) + debt + DEBT_GIFT;
    save.candyMakeGood = { debt, gift: DEBT_GIFT, at: Date.now() };
    console.log(`[candy] 로그가 지워져 생긴 빚 ${debt} 을 메우고 ${DEBT_GIFT} 을 더했습니다`);
    try {
      if (save.notifyEnabled && Notification.isSupported()) {
        new Notification({
          title: `${CUR.icon} ${CUR.name} ${DEBT_GIFT}개를 드렸습니다`,
          body: `오래된 로그가 지워질 때 ${battle.josa(CUR.name, "이가")} 깎여 쌓이지 않던 것을 고쳤습니다. 모자랐던 ${debt}개를 채우고 사과로 ${DEBT_GIFT}개를 더했습니다`,
          silent: false,
        }).show();
      }
    } catch {}
  }
  writeSave();
}

/** 이상한사탕 현황 */
function candy() {
  // 세이브에 쌓은 토큰(box.accrue — 로그가 지워져도 줄지 않는다). 아직 없는 세이브만 로그 합계로
  const base = typeof save.candyTokens === "number" ? save.candyTokens : lastTotal;
  // 사탕 타임에 쓴 몫은 더 쳐 준 만큼(candyExtra) 토큰에 얹어 센다
  const counted = base + (save.candyExtra ?? 0);
  const fromTokens = Math.floor(counted / CANDY_PER);
  const earned = fromTokens + (save.candyBonus ?? 0);
  return {
    earned,
    spent: save.candySpent ?? 0,
    left: Math.max(0, earned - (save.candySpent ?? 0)),
    per: CANDY_PER,
    // 다음 사탕까지 얼마나 남았나
    toNext: CANDY_PER - (counted % CANDY_PER),
    time: burning.status(new Date(), burning.CANDY_TIME),
  };
}

/**
 * 새 개체를 받는다. minStars가 있으면 그 등급 이상으로 뽑는다.
 *
 * 0.1.x에서는 여기서 키우던 아이를 덮어썼다. 이제는 박스에 더하고
 * 새 아이를 "키우는 중"으로 옮긴다 — 이전 아이는 그 자리에 남는다.
 */
/**
 * 가진 종 — 라인 → 몇 마리. 전설의 알이 이미 있는 전설을 피하는 데 쓴다.
 * 박스를 센다. 졸업한 아이는 박스에도 남아 있으니(graduatedAt) 졸업 기록은 박스에서 놓아준 몫만 더한다 —
 * 졸업시키고 놓아준 전설도 "키워 본" 전설이다
 */
function ownedCount() {
  const n = new Map();
  const add = (line, k = 1) => { if (line != null && k > 0) n.set(String(line), (n.get(String(line)) || 0) + k); };
  const boxGrads = new Map();
  for (const m of save.box || []) {
    add(m.line);
    if (m.graduatedAt) boxGrads.set(String(m.line), (boxGrads.get(String(m.line)) || 0) + 1);
  }
  const grads = new Map();
  for (const g of save.graduated || []) if (g.line != null) grads.set(String(g.line), (grads.get(String(g.line)) || 0) + 1);
  for (const [line, k] of grads) add(line, k - (boxGrads.get(line) || 0));
  return n;
}

function hatch(minStars = 0, legend = false) {
  const cur = box.active(save);
  const exclude = cur ? cur.line : null;
  const line = legend ? poke.rollLegend(exclude, ownedCount()) : minStars > 0 ? poke.rollAtLeast(minStars, exclude) : poke.roll(exclude);
  const m = box.make(line, poke.rollNature(), poke.rollShiny(Boolean(save.charm)));
  save.box.push(m);
  save.activeId = m.id;
  if (!save.seen.includes(line)) save.seen.push(line);
  return m;
}

/**
 * 상점 구매. 사탕이 모자라면 아무 일도 일어나지 않는다.
 * 살 수 있는지 판단은 여기서만 한다 — 렌더러가 보낸 값을 믿지 않는다.
 */
function buy(itemId) {
  if (mega.isStone(itemId)) return buyStone(itemId);
  if (String(itemId).startsWith("tool-")) return buyTool(itemId); // 🔄 폼 도구
  const item = SHOP.find((x) => x.id === itemId);
  if (!item) return { ok: false, reason: "없는 물건" };
  if (item.once && save.charm) return { ok: false, reason: "이미 가지고 있습니다" };
  // weekly 는 이번 주 월요일을 적어 둘 세이브 칸 이름이다
  if (item.weekly && save[item.weekly] === localMonday()) return { ok: false, reason: `${item.name}은 한 주에 1개만 살 수 있습니다. 다음 주 월요일에 다시 살 수 있습니다` };
  const c = candy();
  const cost = priceOf(item.cost);
  if (c.left < cost) return { ok: false, reason: CUR.lack };

  save.candySpent = (save.candySpent ?? 0) + cost;
  let msg = "";
  if (itemId === "egg") { hatch(0); msg = "새 알을 받았습니다"; }
  else if (itemId === "egg-super") { hatch(3); msg = "슈퍼 알 — ★3 이상"; }
  else if (itemId === "egg-legend") { hatch(4); msg = "희귀 알 — ★4 이상"; }
  else if (itemId === "egg-mythic") { hatch(0, true); msg = "전설의 알 — 5M 쓰면 깨어납니다"; }
  else if (itemId === "mint") {
    const a = box.active(save);
    if (!a) { save.candySpent -= cost; return { ok: false, reason: "키우는 아이가 없습니다" }; }
    a.nature = poke.rollNature();
    msg = "성격이 " + poke.NATURES[a.nature].name + "(으)로 바뀌었습니다";
  } else if (itemId === "rare-candy") {
    const a = box.active(save);
    if (!a) { save.candySpent -= cost; return { ok: false, reason: "키우는 아이가 없습니다" }; }
    a.fed = (a.fed || 0) + CANDY_FEED;
    msg = poke.describe(box.effOf(a, growthSpeed()), a.line, poke.look(a)).name + (world.isDigimon ? "에게 데이터를 주입했습니다" : "이(가) 자랐습니다");
    if (a.hold === "everstone" && box.effOf(a, growthSpeed(), true) > box.effOf(a, growthSpeed())) msg += " — 변하지않는돌 때문에 진화는 멈춰 있습니다";
  } else if (itemId === "tm") {
    const a = box.active(save);
    const eff = box.effOf(a, growthSpeed());
    // 알에게는 가르칠 수 없다. 기술을 쓰지도 않는다
    if (!a || poke.stageFor(eff) === 0) { save.candySpent -= cost; return { ok: false, reason: "알에게는 가르칠 수 없습니다" }; }
    // 💿 어울리는 기술부터(profile.tmPick) — 자속 · 강한 쪽 공격 · 아직 없는 타입
    const pick = profile.tmPick(box.withLv(a, growthSpeed()), eff);
    if (!pick) { save.candySpent -= cost; return { ok: false, reason: "더 배울 수 있는 기술머신이 없습니다" }; }
    const id = pick.id;
    a.tmMoves = [...(a.tmMoves || []), id];
    // 기술을 골라 쓰는 중이면 — 자리가 남았으면 바로 쓴다(새로 배운 기술은 cleanMoveSet 이 채운다).
    // 넷이 다 찼으면 NEW 로 남아 기술 관리에서 바꿔 넣는다
    const set = profile.cleanMoveSet(box.withLv(a, growthSpeed()), eff);
    let note = "";
    if (set && !set.includes(id)) note = " — 쓰는 기술이 넷이라 박스 › 기술 관리에서 바꿔 넣으세요(NEW)";
    const learned = profile.build(box.withLv(a, growthSpeed()), eff).pool.find((m) => m.id === id);
    const info = learned ? ` (${learned.type}${learned.power ? " · 위력 " + learned.power : " · 변화"}${pick.why.length ? " · " + pick.why.join(" · ") : ""})` : "";
    msg = (a.nick || poke.describe(eff, a.line, poke.look(a)).name) + "이(가) " + (learned ? learned.name : "새 기술") + "을(를) 배웠습니다" + info + note;
  } else if (itemId === "great-ball" || itemId === "ultra-ball") {
    const key = itemId === "great-ball" ? "great" : "ultra";
    save.balls = save.balls || { great: 0, ultra: 0 };
    save.balls[key] = (save.balls[key] || 0) + 3;
    msg = BALLS[key].name + " 3개를 샀습니다 (가진 수 " + save.balls[key] + ")";
    if (wildNow) ballInfo();
  } else if (itemId === "master-ball") {
    save.balls = save.balls || { great: 0, ultra: 0 };
    save.balls.master = (save.balls.master || 0) + 1;
    msg = "마스터볼을 샀습니다 (가진 수 " + save.balls.master + ") — 야생에서 볼을 눌러 마스터볼로 바꿔 던지세요";
    if (wildNow) ballInfo();
  } else if (itemId === "everstone") {
    save.items = save.items || {};
    save.items.everstone = (save.items.everstone || 0) + 1;
    msg = "변하지않는돌을 샀습니다 (가진 수 " + save.items.everstone + ") — 박스 › 상세에서 지니게 하세요";
  } else if (itemId === "shade") {
    save.items = save.items || {};
    save.items.shade = (save.items.shade || 0) + 1;
    msg = "빛가림돌을 샀습니다 (가진 수 " + save.items.shade + ") — 박스 › 상세에서 지니게 하세요";
  } else if (itemId === "ab-capsule") {
    save.items = save.items || {};
    save.items.abcap = (save.items.abcap || 0) + 1;
    msg = "특성캡슐을 샀습니다 (가진 수 " + save.items.abcap + ") — 박스 › 상세의 ✨ 강화 카드나 박스 위 ✨ 강화에서 쓰세요";
  } else if (itemId === "charm") { save.charm = true; msg = "이로치 확률이 2배가 됩니다"; }
  if (item.weekly) save[item.weekly] = localMonday(); // 한 주에 1개 — 이번 주 월요일을 적어 둔다

  writeSave();
  refresh(true);
  pushDex();
  pushShop();
  const a = box.active(save);
  return { ok: true, message: msg, shiny: itemId.startsWith("egg") && Boolean(a && a.shiny) };
}

/** 💎 메가스톤 사기 — 박스에 그 라인의 아이가 있을 때만 판다(56개를 다 늘어놓지 않는다) */
function buyStone(itemId) {
  if (world.isDigimon) return { ok: false, reason: "디지털 월드에는 메가스톤이 없습니다" };
  const f = mega.stoneForm(itemId);
  if (!stoneShop().some((x) => x.id === itemId)) return { ok: false, reason: "박스에 그 메가스톤을 쓸 아이가 없습니다" };
  const cost = priceOf(mega.STONE_PRICE);
  if (candy().left < cost) return { ok: false, reason: CUR.lack };
  save.candySpent = (save.candySpent ?? 0) + cost;
  save.items = save.items || {};
  save.items[itemId] = (save.items[itemId] || 0) + 1;
  writeSave();
  refresh(true);
  pushShop();
  return { ok: true, message: `${battle.josa(f.stoneName, "을를")} 샀습니다 (가진 수 ${save.items[itemId]}) — 박스 › 상세에서 지니게 하세요` };
}

/* ---------------- 🔄 폼 체인지 (forms.js) ---------------- */

const toolHave = (id) => Boolean((save.items || {})[id]);

/** 이 아이의 지금 도감 번호(폼이어도 원래 번호). 알이면 null */
function baseDexOf(m) {
  const d = poke.describe(box.effOf(m, growthSpeed()), m.line, poke.look(m));
  return d.stage.key === "egg" ? null : d.dex || d.dexId;
}

/** 🧬 큐레무와 합체할 수 있는 아이 — 레시라무 · 제크로무(알 X · 키우는 중 X · 결투 중 X) */
function fusePartners(kyurem) {
  return save.box.filter((x) => {
    if (x.id === kyurem.id || x.fused || inDuel(x.id) || x.id === save.activeId) return false;
    const dex = baseDexOf(x);
    return forms.byDex(646).some((f) => f.partner === dex);
  });
}

/** 박스 상세의 🔄 폼 칸 — 폼이 있는 종일 때만 */
function formBox(m, d) {
  if (world.isDigimon || d.stage.key === "egg") return null;
  const dex = d.dex || d.dexId;
  const evo = forms.evoFrom(dex);
  if (evo.length) return evoBox(m, d, evo);
  if (!forms.hasForms(dex)) return null;
  const tool = forms.toolFor(dex);
  const out = { tool: { id: tool.id, name: tool.name, icon: tool.icon }, have: toolHave(tool.id), cur: d.form || null, name: d.name };
  if (tool.id === "dna-splicers") {
    const f = m.fused ? forms.find(dex, m.form) : null;
    out.fused = m.fused ? { name: m.fused.nick || poke.describe(box.effOf(m.fused, growthSpeed()), m.fused.line, poke.look(m.fused)).name, form: f ? f.name : null } : null;
    out.partners = m.fused ? [] : fusePartners(m).map((x) => {
      const dx = baseDexOf(x);
      const f2 = forms.byDex(646).find((y) => y.partner === dx);
      return { id: x.id, name: x.nick || poke.describe(box.effOf(x, growthSpeed()), x.line, poke.look(x)).name, form: f2.name, fav: Boolean(x.fav) };
    });
  } else {
    out.opts = [
      { key: "", name: forms.BASE_NAME[dex] || d.name, on: !d.form },
      ...forms.byDex(dex).map((f) => ({ key: f.key, name: f.name, short: f.short, on: d.form === f.key, move: f.move && MOVES[f.move] ? MOVES[f.move].n : null })),
    ];
  }
  return out;
}

/**
 * 🌅 각성의돌 칸 — 진화 전 모습(랄토스 · 킬리아 · 눈꼬마)일 때. 갈래마다 성별이 맞나(ok) · 이미 골랐나(on).
 * 원래 진화형 이름(base)은 그 자리(f.dex)의 이름 — 성별이 안 맞으면 원래대로 그리 자란다고 알려 준다
 */
function evoBox(m, d, evo) {
  const tool = forms.TOOLS["dawn-stone"];
  const L = poke.LINES[m.line] || { ids: [], names: [] };
  return {
    tool: { id: tool.id, name: tool.name, icon: tool.icon }, have: toolHave(tool.id), cur: m.form || null, name: d.name,
    evo: evo.map((f) => {
      const base = L.names[L.ids.indexOf(f.dex)] || "";
      return { key: f.key, name: f.name, nameTo: ro(f.name), gender: f.gender, base, baseTo: ro(base), ok: m.gender === f.gender, on: m.form === f.key }; // nameTo · baseTo — "엘레이드로" · "가디안으로"
    }),
    gender: m.gender || "무성",
  };
}

/** "엘레이드로" · "곰두리로" — 받침이 없거나 ㄹ 받침이면 "로", 아니면 "으로" */
const ro = (w) => {
  const c = String(w).charCodeAt(String(w).length - 1) - 0xac00;
  if (c < 0 || c > 11171) return `${w}(으)로`;
  return w + (c % 28 && c % 28 !== 8 ? "으로" : "로");
};

/** 🌅 각성의돌 쓰기 — 맞는 성별의 진화 전 모습에만. 되돌릴 수 없다(원작도 진화는 한 번) */
function evoSet(m, f) {
  const tool = forms.TOOLS[f.tool];
  if (!toolHave(tool.id)) return { ok: false, reason: `${battle.josa(tool.name, "이가")} 없습니다. 상점에서 살 수 있습니다` };
  if (inDuel(m.id)) return { ok: false, reason: "결투 중에는 쓸 수 없습니다" };
  const now = poke.describe(box.effOf(m, growthSpeed()), m.line, poke.look(m)).name;
  if (m.form === f.key) return { ok: true, message: `이미 ${ro(f.name)} 진화할 아이입니다` };
  if (m.form) return { ok: false, reason: "이미 각성의돌을 쓴 아이입니다" };
  if (m.gender !== f.gender) return { ok: false, reason: `${f.gender}만 ${ro(f.name)} 진화합니다 — ${battle.josa(m.nick || now, "은는")} ${m.gender || "무성"}입니다` };
  m.form = f.key;
  writeSave();
  syncPets();
  refresh(true);
  const L = poke.LINES[m.line];
  const was = L ? L.names[L.ids.indexOf(f.dex)] : "";
  return { ok: true, message: `${tool.icon} ${m.nick || now}에게 ${battle.josa(tool.name, "을를")} 썼습니다 — ${was ? battle.josa(was, "이가") + " 될 자리에서 " : ""}${ro(f.name)} 진화합니다` };
}

/** 🔄 폼 바꾸기 — 📖 로토무 카탈로그 · 🪞 비추는거울. key 가 "" 이면 원래 모습 */
function formSet(id, key) {
  if (world.isDigimon) return { ok: false, reason: "디지털 월드에는 폼 체인지가 없습니다" };
  const m = box.find(save.box, id);
  if (!m) return { ok: false, reason: "없는 아이입니다" };
  const dex = baseDexOf(m);
  const ev = dex ? forms.evoFrom(dex) : [];
  if (ev.length) {
    // 🌅 각성의돌 — 고른 갈래로. 원래대로("")는 없다
    const f = ev.find((x) => x.key === key);
    return f ? evoSet(m, f) : { ok: false, reason: m.form ? "각성의돌로 정한 진화는 되돌릴 수 없습니다" : "없는 진화입니다" };
  }
  const tool = dex ? forms.toolFor(dex) : null;
  if (!tool || tool.id === "dna-splicers" || tool.evo) return { ok: false, reason: "이 아이는 폼을 바꿀 수 없습니다" };
  if (!toolHave(tool.id)) return { ok: false, reason: `${battle.josa(tool.name, "이가")} 없습니다. 상점에서 살 수 있습니다` };
  const f = key ? forms.find(dex, key) : null;
  if (key && !f) return { ok: false, reason: "없는 폼입니다" };
  if (inDuel(m.id)) return { ok: false, reason: "결투 중에는 폼을 바꿀 수 없습니다" };
  if ((m.form || "") === (key || "")) return { ok: true, message: "이미 그 모습입니다" };
  const before = poke.describe(box.effOf(m, growthSpeed()), m.line, poke.look(m)).name;
  if (f) m.form = f.key;
  else delete m.form;
  const after = poke.describe(box.effOf(m, growthSpeed()), m.line, poke.look(m)).name;
  writeSave();
  syncPets();
  refresh(true);
  const mv = f && f.move && MOVES[f.move] ? ` — 전용 기술 ${MOVES[f.move].n}을(를) 늘 씁니다` : "";
  return { ok: true, message: `${tool.icon} ${m.nick ? m.nick + "의 모습이 " : ""}${before} → ${after}${mv}` };
}

/** 🧬 유전자쐐기 — 큐레무 + 제크로무/레시라무. 짝은 박스에서 빠져 큐레무 안에(m.fused) 들어간다 */
function formFuse(id, partnerId) {
  if (world.isDigimon) return { ok: false, reason: "디지털 월드에는 폼 체인지가 없습니다" };
  const m = box.find(save.box, id);
  if (!m || baseDexOf(m) !== 646) return { ok: false, reason: "큐레무만 합체할 수 있습니다" };
  if (!toolHave("dna-splicers")) return { ok: false, reason: "유전자쐐기가 없습니다. 상점에서 살 수 있습니다" };
  if (m.fused) return { ok: false, reason: "이미 합체해 있습니다" };
  if (inDuel(m.id)) return { ok: false, reason: "결투 중에는 합체할 수 없습니다" };
  const x = box.find(save.box, partnerId);
  if (!x) return { ok: false, reason: "없는 아이입니다" };
  if (x.id === save.activeId) return { ok: false, reason: "키우는 중인 아이는 합체할 수 없습니다. 다른 아이를 키우게 한 뒤 해 주세요" };
  if (!fusePartners(m).some((y) => y.id === x.id)) return { ok: false, reason: "레시라무나 제크로무만 합체할 수 있습니다" };
  const f = forms.byDex(646).find((y) => y.partner === baseDexOf(x));
  const xName = x.nick || poke.describe(box.effOf(x, growthSpeed()), x.line, poke.look(x)).name;
  // 짝은 박스에서 빠진다 — 놓아주기처럼 펫 · 키우는 아이에서도 정리(지닌 도구 · 기록은 그대로 들고 들어간다)
  save.box = save.box.filter((y) => y.id !== x.id);
  save.petIds = (save.petIds || []).filter((y) => y !== x.id);
  destroyPet(x.id);
  m.fused = x;
  m.form = f.key;
  writeSave();
  syncPets();
  refresh(true);
  pushDex();
  return { ok: true, message: `🧬 큐레무가 ${battle.josa(xName, "과와")} 합체해 ${f.name}(이)가 됐습니다` };
}

/** 🧬 분리 — 짝이 박스로 그대로 돌아온다 */
function formSplit(id) {
  const m = box.find(save.box, id);
  if (!m || !m.fused) return { ok: false, reason: "합체해 있지 않습니다" };
  if (inDuel(m.id)) return { ok: false, reason: "결투 중에는 분리할 수 없습니다" };
  const x = m.fused;
  const before = poke.describe(box.effOf(m, growthSpeed()), m.line, poke.look(m)).name;
  delete m.fused;
  delete m.form;
  if (!box.find(save.box, x.id)) save.box.push(x);
  const xName = x.nick || poke.describe(box.effOf(x, growthSpeed()), x.line, poke.look(x)).name;
  writeSave();
  syncPets();
  refresh(true);
  pushDex();
  return { ok: true, message: `🧬 ${before}에서 ${battle.josa(xName, "이가")} 나와 박스로 돌아왔습니다` };
}

/** 합체해 있어 박스에서 뺄 수 없나 — 놓아주기 · 팔기 · 강화 재료 */
const FUSED_NO = "합체해 있는 큐레무입니다. 박스 › 상세의 🔄 폼에서 먼저 분리해 주세요";

/** 🔄 상점의 폼 도구 — 박스에 그 도구를 쓸 아이(알 X)가 있을 때만 */
function toolShop() {
  if (world.isDigimon) return [];
  const dexes = new Set(save.box.map(baseDexOf).filter(Boolean));
  const c = candy();
  const cost = priceOf(forms.TOOL_PRICE);
  return Object.values(forms.TOOLS).filter((t) => t.dex.some((d) => dexes.has(d)) || toolHave(t.id)).map((t) => ({
    id: "tool-" + t.id, name: t.name, icon: t.icon, desc: t.desc + ` — 한 번 사면 계속 씁니다. 박스 › 상세의 ${t.evo ? "🌅 진화" : "🔄 폼"}에서`,
    cost, owned: toolHave(t.id), afford: c.left >= cost,
  }));
}

function buyTool(itemId) {
  const t = forms.TOOLS[String(itemId).replace(/^tool-/, "")];
  if (!t || world.isDigimon) return { ok: false, reason: "없는 물건" };
  if (toolHave(t.id)) return { ok: false, reason: "이미 가지고 있습니다" };
  if (!toolShop().some((x) => x.id === itemId)) return { ok: false, reason: `박스에 ${t.name}을(를) 쓸 아이가 없습니다` };
  const cost = priceOf(forms.TOOL_PRICE);
  if (candy().left < cost) return { ok: false, reason: CUR.lack };
  save.candySpent = (save.candySpent ?? 0) + cost;
  save.items = { ...(save.items || {}), [t.id]: 1 };
  writeSave();
  refresh(true);
  pushShop();
  return { ok: true, message: `${t.icon} ${battle.josa(t.name, "을를")} 샀습니다 — 박스 › 상세의 ${t.evo ? "🌅 진화" : "🔄 폼"}에서 쓰세요` };
}

/** 💎 상점에 늘어놓을 메가스톤 — 박스에 있는 라인의 것만, 도감 번호 순 */
function stoneShop() {
  if (world.isDigimon) return [];
  const lines = new Set(save.box.filter((m) => !isEggMon(m)).map((m) => m.line));
  const ids = mega.lineDex([...lines].flatMap((l) => (poke.LINES[l] || {}).ids || [])); // 🌅 엘레이드 · 눈여아 갈래까지
  const c = candy();
  const cost = priceOf(mega.STONE_PRICE);
  return mega.FORMS.filter((f) => ids.has(f.dex)).sort((a, b) => a.dex - b.dex).map((f) => {
    const id = mega.itemOf(f);
    const base = f.name.replace(/^메가|^원시|[XY]$/g, "");
    const verb = f.primal ? "원시회귀" : "메가진화"; // 🌊🌋 쪽빛구슬 · 주홍구슬
    return {
      id, name: f.stoneName, mega: f.name, cost, icon: f.primal ? "🔮" : "💎",
      desc: `지닌 ${battle.josa(base, "이가")} 결투에 나가면 ⚡ 메가 에너지 하나로 ${f.name}(으)로 ${verb}한다. 마스터면 에너지 없이 늘 ${verb}해 있다` +
        (f.ascent && MOVES[f.ascent] ? `. 지니는 동안 ${MOVES[f.ascent].n}을(를) 늘 씁니다(원작처럼 이 기술을 알아야 메가진화)` : ""), // 🐉 레쿠쟈
      have: (save.items || {})[id] || 0,
      held: save.box.filter((m) => m.hold === id).length,
      afford: c.left >= cost,
    };
  });
}

/**
 * 마스터에 도달했으면 도감에 졸업 기록을 남기고 공짜 뽑기를 준다.
 *
 * graduatedAt으로 개체를 특정해 중복 기록을 막는다 —
 * 30초마다 도는 refresh가 같은 개체를 계속 졸업시키면 안 된다.
 */
/**
 * 도달한 최고 단계를 갱신한다. 내려가지는 않는다.
 *
 * 개체와 라인 양쪽에 남긴다. 개체 쪽은 박스에서 그 아이의 현재 모습을
 * 그리는 데 쓰고, 라인 쪽은 도감이 "이 종을 어디까지 키워봤나"를 쓰는 데 쓴다.
 */
function recordStage(m, grown) {
  if (!m) return;
  const st = poke.stageFor(grown, m.line);
  let dirty = false;
  if ((m.maxStage ?? -1) < st) { m.maxStage = st; dirty = true; }
  if ((save.maxStage[m.line] ?? -1) < st) { save.maxStage[m.line] = st; dirty = true; }
  if (dirty) writeSave();
}

function checkGraduation(m, grown) {
  if (!m) return;
  const idx = poke.stageFor(grown, m.line); // 2단 라인은 9억, 나머지는 15억
  if (poke.STAGES[idx].key !== "master") return;
  if (m.graduatedAt) return; // 이미 처리한 개체

  const mon = poke.describe(grown, m.line, poke.look(m));
  const r = poke.rarityOf(m.line);
  m.graduatedAt = new Date().toISOString().slice(0, 10);
  save.graduated.push({
    line: m.line,
    name: mon.name,
    dexId: mon.dexId,
    stars: r.stars,
    nature: (poke.NATURES[m.nature ?? 0] || {}).name ?? null,
    grown,
    at: m.graduatedAt,
  });
  save.candyBonus = (save.candyBonus ?? 0) + 5; // 졸업 보상
  writeSave();
}

/** 졸업 기록에 남은 성격 이름을 인덱스로 되돌린다. 못 찾으면 0. */
const natureIndexByName = (name) =>
  Math.max(0, poke.NATURES.findIndex((n) => n.name === name));

/*
 * 💱 환율 — 토큰을 원화로 보여 줄 때(price.js 가 달러로 센다). Frankfurter(유럽중앙은행 고시 환율 · 열쇠 없음)에서
 * 12시간에 한 번 받는다. 보내는 건 없다. 못 받으면 지난번 값, 그것도 없으면 FX_FALLBACK(화면에 "기본 환율"이라고 적는다)
 */
const FX_URL = "https://api.frankfurter.dev/v1/latest?base=USD&symbols=KRW";
const FX_FALLBACK = 1350;
const FX_EVERY = 12 * 3600_000;
const FX_RETRY = 30 * 60_000;
let fxTried = 0;
async function fxRefresh() {
  const f = save.fx;
  if (f && f.at && Date.now() - f.at < FX_EVERY) return;
  if (Date.now() - fxTried < FX_RETRY) return; // 실패했으면 30분 뒤에 다시
  fxTried = Date.now();
  try {
    const r = await fetch(FX_URL, { signal: AbortSignal.timeout(10_000) });
    const j = await r.json();
    const rate = Number(j && j.rates && j.rates.KRW);
    if (!(rate > 100 && rate < 10000)) return;
    save.fx = { rate, date: String((j && j.date) || "").slice(0, 10), at: Date.now() };
    writeSave();
  } catch {
    /* 인터넷이 없으면 지난 환율로 */
  }
}
const fxView = () =>
  save.fx && save.fx.rate > 0 ? { rate: save.fx.rate, date: save.fx.date || "", fallback: false } : { rate: FX_FALLBACK, date: "", fallback: true };

async function buildStats() {
  fxRefresh(); // 기다리지 않는다 — 받으면 다음 갱신부터
  const u = usage.collect(save.logRoots || {});
  // 📒 장부 누적 — 로그 합계(u.total)는 30일 지난 로그가 지워지면 준다. 성장 · 사탕 · 누적 표시는 장부로 센다
  const book = ledger.update(app.getPath("userData"), u);
  lastUsage = u;
  lastTotal = book.total;

  // 0.1.x 세이브라면 여기서 한 번 박스로 옮긴다. 옮긴 뒤로는 그냥 지나간다.
  if (box.migrate(save, u.total, natureIndexByName)) {
    console.log("[box] 세이브를 박스로 옮겼습니다 — " + save.box.length + "마리");
    writeSave();
  }
  // 처음 실행이라 박스가 비었으면 한 마리 준다.
  // 못 읽고 시작한 판에서는 주지 않는다 — 있는 박스를 못 본 것일 수 있다.
  if (!save.box.length && !loadFailed) {
    /*
     * 세이브를 읽었는데 박스가 비어 있다 — 우리가 모르는 상태다.
     * 여기서 알을 까면 그 파일을 그대로 덮어쓴다. 키우던 게 있었는지
     * 없었는지 확인할 방법이 영영 사라진다. 먼저 남긴다.
     */
    if (hadSave) {
      try {
        const at = SAVE + ".pre-hatch-" + Date.now();
        fs.writeFileSync(at, rawAtLoad ?? "", "utf8");
        console.error("[save] 박스가 빈 세이브를 읽었습니다. 덮어쓰기 전에 " + path.basename(at) + " 로 남겨 둡니다.");
      } catch (e) {
        console.error("[save] 덮어쓰기 전 보존에 실패했습니다 (" + (e.code || e.message) + ")");
      }
    }
    hatch(0);
    if (world.isDigimon && !hadSave) save.candyTokens = 0; // 💠 비트는 들어온 날부터 — 지난 사용량은 세지 않는다
    writeSave();
  }

  // 프로필이 없던 시절의 개체를 채운다 (한 번만 걸린다)
  if (box.backfill(save.box)) writeSave();
  if (room.normalize(save)) writeSave(); // 미니룸이 없던 세이브
  avatar.normalize(save); // 🧑 아바타가 없던 세이브는 기본 모습

  // 늘어난 토큰은 키우는 아이에게만 적립된다.
  const burn = burnCfg();
  const sweet = burning.CANDY_TIME;
  const fed = (from, to) => ({
    share: burning.share(u.events, from, to, burn),
    mult: burn.mult,
    candy: burning.share(u.events, from, to, sweet) * (sweet.mult - 1),
  });
  if (box.accrue(save, book.total, fed)) writeSave();
  if (!save.candyDebtFix) makeGoodCandy();
  if (megaCharge(book.total)) writeSave(); // ⚡ 메가 에너지가 하나 찼다
  megaPetTick(u.events, burning.status(new Date(), burn).on);
  // 🦖 디지몬은 단계를 넘을 때 그 사이 쓴 버릇(Claude · Codex · 밤)으로 다음 모습이 갈린다
  if (poke.branch) {
    let moved = false;
    for (const m of save.box) if (poke.branch(m, box.effOf(m, growthSpeed()), u.events)) moved = true;
    if (moved) writeSave();
  }
  guildUsage = weekUsage(u);
  weekTick(u);

  const act = box.active(save);
  // 속도는 임계값을 고치는 대신 성장량에 곱해서 적용한다.
  // STAGES를 원본 그대로 둘 수 있어 난이도를 되돌리면 값이 정확히 복원된다.
  const eff = box.effOf(act, growthSpeed());
  const grown = act ? act.raw || 0 : 0;
  recordStage(act, eff);
  checkGraduation(act, eff);
  const mon = poke.describe(eff, act ? act.line : 0, poke.look(act));
  // 트레이는 정적 PNG(nativeImage는 GIF를 움직이지 못한다), 화면은 애니메이션 GIF.
  const still = await poke.spriteWithFallback(mon, CACHE, "still");
  const anim = await poke.spriteWithFallback(mon, CACHE, "anim");
  // events는 한도 계산에만 쓴다. 수천 건을 30초마다 IPC로 보낼 이유가 없다.
  const { events, ...rest } = u;
  const slim = { ...rest, total: book.total, sources: book.sources }; // 누적은 장부로 — 줄어 보이지 않게

  // 박스 목록. 화면에서 고르고 바꾸려면 각자의 모습이 필요하다.
  const onDesk = new Set(petsOnDesk()); // 지금 실제로 바탕화면에 떠 있는 아이들(isPet)
  const boxList = await Promise.all(
    save.box.map(async (m) => {
      const e = box.effOf(m, growthSpeed());
      const d = poke.describe(e, m.line, poke.look(m));
      const p = await poke.spriteWithFallback(d, CACHE, "still");
      // 바탕화면 펫은 움직이는 쪽을 쓴다. 한 번 받으면 디스크에 남는다.
      const ap = await poke.spriteWithFallback(d, CACHE, "anim");
      const r = poke.rarityOf(m.line);
      return {
        id: m.id,
        name: m.nick || d.name, // ✏️ 별명이 있으면 별명 — 방 · 체육관 · 몰 고르기 칸이 모두 이 이름을 쓴다
        species: d.name, // 종 이름(별명과 상관없이)
        nick: m.nick || null,
        stage: d.stage.label,
        stageKey: d.stage.key,
        single: Boolean(d.single), // 알이면 전설의 알 그림으로
        egg: d.egg || null, // 🦖 디지타마 무늬(디지털 월드의 알)
        skills: d.skills || null, // 🦖 필살기 — 펫이 디지털 연출로 쓴다(digifx.js)
        attr: d.attr || null, // 🦖 속성 — 연출 색
        fav: Boolean(m.fav),
        legend: d.stage.key !== "egg" && Boolean((poke.LINES[m.line] || {}).legendary), // ⭐ 전설만 보기. 알은 깨기 전까지 모른다
        dex: d.dex || d.dexId || 0, // 박스 정렬(도감 번호 순). 알은 0 · 🔄 폼이어도 원래 번호
        form: formBox(m, d), // 🔄 폼 체인지 — 고를 수 있는 폼 · 도구 · 큐레무 합체
        ratio: d.progress.ratio,
        next: d.progress.next,
        remaining: d.progress.remaining,
        grown: e,
        lv: world.isDigimon && d.stage.key !== "egg" ? profile.levelOf(e) : null, // 🦖 디지몬은 프로필이 없어 레벨만 따로
        stars: r.stars,
        rarity: r.label,
        shiny: Boolean(m.shiny),
        nature: (poke.NATURES[m.nature ?? 0] || {}).name ?? null,
        // 결투·나무열매. 맛은 화면에서 "좋아함/싫어함"으로 보여 준다
        likes: tasteOf(m).likes,
        dislikes: tasteOf(m).dislikes,
        boost: m.boost || 0,
        enh: enhanceView(m), // ✨ 강화 +N · 💊 특성캡슐
        line: m.line, // ✨ 강화 화면이 같은 라인끼리 묶는다
        inDuel: inDuel(m.id), // ✨ 결투 중이면 재료가 되지 않는다
        sellPrice: poke.shopPrice(m.line, e, m.shiny), // 상점에 팔면 받을 코인(서버가 다시 센다)
        // 변하지않는돌. evolveTo — 지금 빼면 무엇으로 진화하나(쌓인 토큰이 문턱을 넘었을 때만)
        stone: m.hold === "everstone",
        shade: Boolean(m.shade), // 🌑 빛가림돌 — 졸업해도 원래 색(물건 칸과 따로)
        mega: await megaBox(m, d), // 💎 지닌 메가스톤 · 지금 메가진화할 수 있나 · 펫 메가 그림
        evolveTo: (() => {
          if (m.hold !== "everstone") return null;
          const f = poke.describe(box.effOf(m, growthSpeed(), true), m.line, poke.look(m));
          return f.name !== d.name ? f.name : null;
        })(),
        record: m.record || { w: 0, l: 0 },
        caughtAt: m.caughtAt,
        graduated: Boolean(m.graduatedAt),
        active: m.id === (act && act.id),
        isPet: onDesk.has(m.id), // 고른 목록이 아니라 지금 떠 있나 — 숨겼으면 아무도, 아무도 안 골랐으면 키우는 아이
        url: p ? pathToFileURL(p).href : null,
        animUrl: ap ? pathToFileURL(ap).href : null,
        profile: profile.build(box.withLv(m, growthSpeed()), e),
      };
    }),
  );

  // 펫은 박스에서 고른 아이들. 아무도 안 골랐으면 키우는 아이 하나.
  const petMon = mon;
  const petStill = still;
  const petAnim = anim;

  return {
    usage: slim,
    fx: fxView(), // 💱 원화로 보여 줄 환율
    world: worldView(),
    mon,
    stillPath: still,
    // 렌더러에 Windows 경로를 넘기면 역슬래시를 직접 다뤄야 한다. 변환은 Node가 한다.
    stillUrl: still ? pathToFileURL(still).href : null,
    animUrl: anim ? pathToFileURL(anim).href : null,
    petName: (act && act.nick) || petMon.name,
    nick: (act && act.nick) || null, // ✏️ 키우는 아이의 별명 — 홈 · 트레이 · 알림
    petStillUrl: petStill ? pathToFileURL(petStill).href : null,
    petAnimUrl: petAnim ? pathToFileURL(petAnim).href : null,
    petLine: null, // 0.1.x 호환. 이제 petIds 를 쓴다
    petVisible: Boolean(save.petVisible),
    dex: {
      // 도감이 종 단위가 됐으므로 홈의 진행도도 종으로 센다.
      // 라인 수(221)와 종 수(519)가 섞이면 어느 쪽이 진짜인지 알 수 없다.
      seen: dexSpecies().filter(seenTest()).length,
      total: dexSpecies().length,
      graduated: save.graduated.length,
    },
    grown,
    refreshedAt: Date.now(),
    growthPct: save.growthPct ?? 100,
    trayIcon: save.trayIcon ?? "logo",
    petSize: save.petSize,
    moveLevel: save.moveLevel ?? "rare",
    candy: candy(),
    update: updateView(),
    news: { version: app.getVersion(), unread: save.newsSeen !== app.getVersion() },
    report: { unread: reportUnread() }, // 📊 아직 안 본 지난 주 리포트
    charm: Boolean(save.charm),
    shiny: Boolean(act && act.shiny),
    tree: await buildTree(act, eff),
    limits: limits.summarize(u, Date.now(), save.limits || {}, save.quotaFiles || {}),
    box: boxList,
    titles: titleView(), // 🎖️ 칭호 — 얻은 것 · 못 얻은 것 · 달고 있는 것 · 방금 얻은 것
    berries: berryBag(),
    stones: stoneCount(),
    shades: shadeCount(),
    megaStones: megaBag(), // 💎 가방의 메가스톤 — 박스 › 상세에서 지니게 한다
    mega: megaView(),
    room: roomState(),
    guild: save.guild ? { code: save.guild.code, name: save.guild.name, leader: Boolean(save.guild.leader), memberId: save.guild.memberId, gone: save.guild.gone || null, share: save.guildShare !== false } : null,
    guilds: (save.guilds || []).map((g) => ({ code: g.code, name: g.name, gone: g.gone || null })), // 🏰 다른 길드
    guildMax: MAX_GUILDS,
    couple: world.isDigimon ? null : coupleState(), // 💞 커플 — 방 탭 💞 칸
    burning: burning.status(new Date(), burn),
    online: onlineCfg(),
    checkin: { done: save.checkinDay === dayKey(new Date()) }, // 홈의 🗓 출석 버튼
    quiz: quizView(), // 🧠 오늘의 개발 퀴즈 — 홈
    friend: {
      team: save.friendTeam,
      trainer: save.trainerName || "",
      record: save.friendRecord || { w: 0, l: 0, d: 0 },
      sent: (save.tradeSent || []).slice(-3).reverse(),
    },
    battleRewardsLeft: battleRewardsLeft(),
    battleRewardsMax: BATTLE_REWARDS_PER_DAY,
    activeId: act ? act.id : null,
    petIds: save.petIds,
    rarity: act
      ? { ...poke.rarityOf(act.line), chance: poke.rollChance(act.line) }
      : null,
    nature: act ? poke.NATURES[act.nature ?? 0] ?? null : null,
  };
}

/** 진화 트리에 쓸 작은 정적 스프라이트를 붙인다. 못 받으면 그림 없이 이름만 나온다. */
async function buildTree(m, grown) {
  const nodes = poke.evolutionTree(m ? m.line : 0, grown, poke.look(m));
  return Promise.all(
    nodes.map(async (n) => {
      const p = await poke.spriteWithFallback(
        { dexId: n.dexId, isShiny: n.isShiny },
        CACHE,
        "still",
      );
      // at은 원본 임계값이다. 화면에는 속도를 반영한 실제 필요량을 보여준다.
      return { ...n, at: Math.round(n.at / growthSpeed()), url: p ? pathToFileURL(p).href : null };
    }),
  );
}

/** 앱 로고. 256px 원본에서 줄여야 16px에서 또렷하다. */
let logoIcon = null;
function getLogo() {
  if (logoIcon) return logoIcon;
  const p = path.join(__dirname, "..", "..", "assets", "icon.png");
  const img = nativeImage.createFromPath(p);
  logoIcon = img.isEmpty() ? null : img.resize({ width: 16, height: 16, quality: "best" });
  return logoIcon;
}

/** Windows 트레이는 macOS 메뉴바와 달리 글자를 못 띄운다. 숫자는 툴팁으로 간다. */
function applyTray(s) {
  if (!tray) return;
  if (save.trayIcon === "mon" && s.stillPath) {
    const img = nativeImage.createFromPath(s.stillPath).resize({ width: 16, height: 16 });
    if (!img.isEmpty()) tray.setImage(img);
  } else {
    const logo = getLogo();
    if (logo) tray.setImage(logo);
  }
  const p = s.mon.progress;
  const b = s.limits && s.limits.block;
  const q = s.limits && s.limits.codex;
  tray.setToolTip(
    (s.nick ? s.nick + "(" + s.mon.name + ")" : s.mon.name) + " · " + s.mon.stage.label +
      (s.rarity ? "  " + "★".repeat(s.rarity.stars) : "") +
      (s.nature ? "  (" + s.nature.name + ")" : "") + "\n" +
      "오늘 " + fmt(s.usage.today) + " · 누적 " + fmt(s.usage.total) +
      (p.next ? "\n다음(" + p.next + ")까지 " + fmt(p.remaining) : "\n최고 단계입니다") +
      (b ? "\n5시간 창 " + fmt(b.used) + " · " + hm(b.remainingMs) + " 남음" : "") +
      (q ? "\nCodex 주간 " + q.percent + "%" : "") +
      (s.burning && s.burning.on ? "\n🔥 버닝타임 ×" + s.burning.mult + " 중" : ""),
  );
}

function push(target, s) {
  if (target && !target.isDestroyed()) target.webContents.send("stats", s);
}

/**
 * 떠 있는 펫 전부에 밀어준다.
 *
 * 한 마리이던 시절의 전역 pet 하나에 밀고 있었는데, 여러 마리로 바꾸면서
 * 그 변수가 null 로 남았다. push(null) 은 조용히 아무것도 안 해서
 * 펫은 창을 만들 때 받은 값에 그대로 멈춰 있었다 — 알이 부화해도
 * 계속 알이었다. 조용히 실패하는 쪽이 제일 찾기 어렵다.
 */
function pushPets(s) {
  for (const rec of pets.values()) push(rec.win, s);
}

let prevSnap = null;

/* ---------------- 새 버전 알림 (update.js) ---------------- */

// 시험용 — 지금 버전을 낮춰 잡아 띠 · 알림을 볼 수 있게. 평소엔 package.json 의 버전
const CUR_VERSION = (process.env.POKETOKENBAR_VERSION_AS || "").trim() || app.getVersion();
const UPDATE_EVERY_MS = 6 * 3600_000;
const UPDATE_TICK_MS = 30 * 60_000; // 6시간이 지났나 이만큼마다 본다 — 절전으로 멈췄던 시간도 벽시계로 센다
const UPDATE_WAKE_GAP_MS = 3600_000; // 절전에서 깼을 때 — 마지막 확인에서 1시간이 지났으면 다시 본다
let updateInfo = null; // GitHub 의 가장 최근 릴리스 — 지금보다 새것일 때만
let updateAt = 0; // 마지막으로 GitHub 에 물어본 때
let updateBusy = null; // 묻는 중이면 그 약속 — 겹쳐 누르면 같은 답을 기다린다
let updateNote = null; // 알림을 잡아 둔다 — 놓치면 눌러도 아무 일이 없다

let updateDl = null; // ⬇ 받는 중 — { pct } · 깔러 가는 중 { pct: 100, installing: true }

const updateView = () =>
  updateInfo
    ? {
        version: updateInfo.version,
        current: CUR_VERSION,
        skipped: save.updateSkip === updateInfo.version && !updateDl,
        auto: canAutoUpdate(), // 띠 단추 — 받아서 깔기(⬇ 업데이트) · 아니면 페이지 열기(받기)
        dl: updateDl,
      }
    : null;

function openUpdate() {
  if (updateInfo && update.safeUrl(updateInfo.url)) shell.openExternal(updateInfo.url);
}

/** 설치본에서만 받아서 깐다 — 개발 중(npm start)에는 깔 곳이 없다 */
const canAutoUpdate = () => Boolean(app.isPackaged && process.platform === "win32" && updateInfo && updateInfo.setup);

/**
 * ⬇ 업데이트 — 새 설치 파일을 받아 조용히 깔고 앱을 다시 켠다(update.js 머리말).
 * 세이브를 먼저 쓰고 끈다. 받지 못하면 그 까닭을 돌려준다(띠는 페이지 열기로 돌아간다).
 */
async function installUpdate() {
  if (!updateInfo) return { ok: false, reason: "새 버전이 없습니다" };
  if (!canAutoUpdate()) {
    openUpdate();
    return { ok: true, opened: true };
  }
  if (updateDl) return { ok: true, busy: true };
  const want = updateInfo;
  updateDl = { pct: 0 };
  pushUpdate();
  let last = 0;
  try {
    const dir = path.join(app.getPath("temp"), "PokeTokenBar-update");
    const file = await update.download(want.setup, dir, (pct) => {
      // 띠만 새로 — 몇 % 마다, 너무 자주 그리지 않게
      if (pct - last < 3 && pct < 100) return;
      last = pct;
      updateDl = { pct };
      pushUpdate();
    });
    updateDl = { pct: 100, installing: true };
    pushUpdate();
    save.updateTry = { from: CUR_VERSION, to: want.version, at: Date.now() }; // 다시 켰을 때 다 깔렸나 본다(updateAftermath)
    writeSave();
    // 깔기 도우미(update.js HELPER) — 앱이 다 꺼질 때까지 기다렸다가 깔고, 새 앱이 안 뜨면 한 번 더 · 그래도 안 되면 지금 앱을 다시 켠다
    const cp = require("node:child_process");
    const start = (cmd, args, opts) => new Promise((res, rej) => {
      const c = cp.spawn(cmd, args, { detached: true, stdio: "ignore", ...opts });
      c.once("spawn", () => { c.unref(); res(); });
      c.once("error", rej);
    });
    const log = path.join(dir, "update.log");
    const h = update.helperSpawn({ appPid: process.pid, appExe: process.execPath, setupFile: file, log });
    let up = false;
    try {
      await start(h.cmd, h.args, { env: h.env, windowsHide: true, windowsVerbatimArguments: true });
      for (let i = 0; i < 25 && !(up = fs.existsSync(log)); i++) await new Promise((r) => setTimeout(r, 200)); // 도우미가 떴다 = 첫 줄을 적었다
    } catch (e) {
      console.error("[update] 도우미", e.message);
    }
    // 도우미가 5초 안에 안 뜨면 예전처럼 — 설치 파일을 바로(--updated: 바로가기를 다시 만들지 않는다 · --force-run: 깔고 나서 앱을 켠다)
    if (!up) await start(file, ["/S", "--updated", "--force-run"], { windowsHide: false });
    console.log(`[update] ${CUR_VERSION} → ${want.version} 설치 시작`);
    setTimeout(() => app.quit(), 300);
    setTimeout(() => app.exit(0), 4000); // 무엇이 끄기를 붙잡아도 — 도우미가 기다리는 건 이 프로세스가 끝나는 것
    return { ok: true, installing: true };
  } catch (e) {
    console.error("[update]", e.message);
    updateDl = null;
    pushUpdate();
    openUpdate(); // 예전처럼 — 페이지에서 받으면 된다
    return { ok: false, reason: `${e.message} — 릴리스 페이지를 열었어요` };
  }
}

/**
 * ⬇ 업데이트 뒤 다시 켜졌을 때 — 다 깔렸나(save.updateTry). 안 깔렸으면(도우미가 지금 앱을 다시 켰다) 알린다.
 * 깔렸으면 조용히 지운다. 도우미의 기록(update.log)은 콘솔에 — 왜 안 됐나 볼 때
 */
function updateAftermath() {
  const t = save.updateTry;
  if (!t) return;
  save.updateTry = null;
  writeSave();
  if (!update.newer(t.to, CUR_VERSION)) return; // 지금이 그 버전(이상)이다
  if (Date.now() - (t.at || 0) > 3600_000) return; // 한참 전 일 — 이미 다른 길로 깔았거나 그만둔 것
  try {
    const log = fs.readFileSync(path.join(app.getPath("temp"), "PokeTokenBar-update", "update.log"), "utf8");
    console.error("[update] 끝나지 않았다\n" + log.trim());
  } catch {}
  try {
    if (!Notification.isSupported()) return;
    updateNote = new Notification({ title: `⚠️ ${t.to} 업데이트가 끝나지 않았습니다`, body: `지금 ${CUR_VERSION} 그대로입니다. 눌러서 [⬇ 업데이트]를 한 번 더 눌러 주세요`, silent: false });
    updateNote.on("click", showUpdate);
    updateNote.show();
  } catch {}
}

/** Windows 알림을 누르면 — 팝오버를 열어 띠의 [⬇ 업데이트]를 보여 준다 */
function showUpdate() {
  if (save.updateSkip) {
    save.updateSkip = null;
    writeSave();
    pushUpdate();
  }
  if (win && !win.isDestroyed()) showNearTray();
}

function pushUpdate() {
  if (!lastStats) return;
  lastStats.update = updateView();
  push(win, lastStats);
}

/**
 * 새 버전이 있나 본다. 실패하면 조용히 넘어가고 다음 번에 다시 본다.
 * 돌려주는 것 — { ok: false } 묻지 못함 · { ok: true, version: null } 최신 · { ok: true, version } 새 버전
 */
function checkUpdate() {
  if (!updateBusy) updateBusy = askUpdate().finally(() => (updateBusy = null));
  return updateBusy;
}

async function askUpdate() {
  updateAt = Date.now();
  const r = await update.latest(CUR_VERSION);
  if (r === false) return { ok: false };
  const fresh = r && update.newer(r.version, CUR_VERSION) ? r : null;
  let notified = false; // 이번에 Windows 알림을 띄웠나 — "지금 확인"이 두 번 알리지 않게
  const changed = (fresh && fresh.version) !== (updateInfo && updateInfo.version);
  updateInfo = fresh;
  if (fresh && save.updateNotified !== fresh.version) {
    save.updateNotified = fresh.version;
    writeSave();
    if (save.notifyEnabled && Notification.isSupported()) {
      try {
        updateNote = new Notification({ title: `🆕 PokeTokenBar ${fresh.version}`, body: canAutoUpdate() ? `새 버전이 나왔습니다 (지금 ${CUR_VERSION}). 눌러서 [⬇ 업데이트] — 받아서 깔고 다시 켭니다` : `새 버전이 나왔습니다 (지금 ${CUR_VERSION}). 눌러서 받기`, silent: false });
        updateNote.on("click", canAutoUpdate() ? showUpdate : openUpdate);
        updateNote.show();
        notified = true;
      } catch (e) {
        console.error("[update]", e.message);
      }
    }
  }
  if (changed) pushUpdate();
  return { ok: true, version: fresh ? fresh.version : null, notified };
}

/** 마지막 확인에서 gap 이 지났을 때만 */
function maybeCheckUpdate(gap) {
  if (Date.now() - updateAt < gap) return;
  checkUpdate().catch((e) => console.error("[update]", e.message));
}

/**
 * 🔄 지금 확인 — 트레이 메뉴 · 📢 새 소식. 직접 누른 것이니 "이 버전은 그만"으로 접었던 띠도 다시 편다.
 * 결과는 돌려준다(📢 에서 글자로). 트레이에서 누르면 팝오버가 없으니 Windows 알림으로 답한다.
 */
async function checkUpdateNow({ tell = false } = {}) {
  const r = await checkUpdate();
  if (r.ok && r.version && save.updateSkip === r.version) {
    save.updateSkip = null;
    writeSave();
    pushUpdate();
  }
  if (tell && !r.notified) {
    const title = !r.ok ? "새 버전을 확인하지 못했습니다" : r.version ? `🆕 PokeTokenBar ${r.version}` : "✅ 최신 버전입니다";
    const body = !r.ok ? "인터넷 연결을 확인하고 잠시 뒤 다시 눌러 주세요" : r.version ? `새 버전이 나왔습니다 (지금 ${CUR_VERSION}). ${canAutoUpdate() ? "눌러서 [⬇ 업데이트]" : "눌러서 받기"}` : `지금 v${CUR_VERSION}이 가장 새 버전입니다`;
    try {
      if (!Notification.isSupported()) throw new Error("no notification");
      updateNote = new Notification({ title, body, silent: true });
      if (r.ok && r.version) updateNote.on("click", canAutoUpdate() ? showUpdate : openUpdate);
      updateNote.show();
    } catch {
      dialog.showMessageBox({ type: "info", title: "PokeTokenBar", message: title, detail: body });
    }
  }
  return { ok: r.ok, version: r.version || null, current: CUR_VERSION };
}

/** 상태가 바뀐 순간에만 알린다. 자세한 판단은 notify.js가 한다. */
function sendNotifications(s) {
  if (!save.notifyEnabled || !Notification.isSupported()) return;
  const cur = {
    ...notify.snapshot({ ...s, bornAtRaw: s.activeId }),
    name: s.nick ? s.nick + "(" + s.mon.name + ")" : s.mon.name, // ✏️ 별명(종)
    stageLabel: s.mon.stage.label,
    body: s.mon.progress.next
      ? s.mon.progress.next + "까지 " + fmt(s.mon.progress.remaining)
      : "최고 단계입니다",
    resetIn: s.limits && s.limits.codex ? hm(s.limits.codex.resetAt - Date.now()) : null,
  };
  for (const n of notify.pending(prevSnap, cur, { warnPercent: save.warnPercent })) {
    try {
      new Notification({ title: n.title, body: n.body, silent: false }).show();
    } catch (e) {
      console.error("[notify]", e.message);
    }
  }
  prevSnap = cur;
}

let refreshing = false;
let lastScanAt = 0;

/**
 * 로그 다시 읽기.
 *
 * 기동할 때 여러 경로가 동시에 부른다 — 최초 1회, 펫 띄우기, 렌더러의 요청,
 * did-finish-load, 창 열기. 그대로 두면 10초 안에 로그 103개를 네 번 훑는다.
 * 이미 도는 중이면 건너뛰고, 방금 읽었으면 그 결과를 다시 쓴다.
 * force=true 면(구매·뽑기처럼 값이 바뀐 직후) 무조건 다시 읽는다.
 */
async function refresh(force = false) {
  if (refreshing) return;
  if (!force && lastStats && Date.now() - lastScanAt < 3000) {
    // 최근 결과를 그대로 다시 밀어준다. 화면은 갱신되고 디스크는 안 건드린다.
    push(win, lastStats);
    pushPets(lastStats);
    return;
  }
  refreshing = true;
  try {
    const s = await buildStats();
    // 언제 읽은 값인지 화면이 말할 수 있어야 한다.
    // "왜 안 바뀌지"의 절반은 갱신이 안 된 건지 값이 그대로인 건지 모르는 데서 온다.
    s.scannedAt = Date.now();
    lastStats = s;
    guildPush().catch((e) => console.error("[guild]", e.message)); // 방이 바뀌었으면 길드에도 올린다
    couplePush().catch((e) => console.error("[couple]", e.message)); // 💞 커플에게도
    sendNotifications(s);
    if (s.burning) notifyBurning(s.burning);
    push(win, s);
    fitPetWidths(); // 💎 메가진화가 시작 · 끝났으면 그 펫 창을 넓히거나 좁힌다
    pushPets(s);
    try {
      applyTray(s);
    } catch (e) {
      console.error("[tray]", e.message);
    }
  } catch (e) {
    console.error("[refresh 실패]", e && e.stack ? e.stack : e);
  } finally {
    refreshing = false;
    lastScanAt = Date.now();
  }
}

/** 렌더러 오류는 메인 stdout에 안 나온다. 끌어오지 않으면 조용히 죽는다. */
function logConsole(tag) {
  return (_e, lvl, msg, line, src) =>
    console.log("[" + tag + ":" + lvl + "] " + msg + " (" + src + ":" + line + ")");
}

/* ---------------- 팝오버 ---------------- */

/** 팝오버가 이보다 작아지면 탭 줄과 카드가 깨진다. 화면 배치는 400px 을 기준으로 짰다 */
const POP_MIN = { w: 400, h: 460 };

/**
 * 팝오버를 띄울 크기 — 끌어서 바꾼 크기(popSize)를, 띄울 화면의 작업 영역 안으로 자른다.
 * 700px가 늘 들어간다는 보장이 없다. 잘린 만큼은 본문 스크롤이 받아준다.
 */
function popWant(area) {
  const ps = save.popSize || {};
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, Math.round(v)));
  return {
    w: clamp(ps.w || POP_MIN.w, POP_MIN.w, area.width),
    h: clamp(ps.h || Math.min(760, area.height - 60), POP_MIN.h, area.height),
  };
}

function createWindow() {
  const want = popWant(screen.getPrimaryDisplay().workArea);
  win = new BrowserWindow({
    width: want.w,
    height: want.h,
    minWidth: POP_MIN.w,
    minHeight: POP_MIN.h,
    show: false,
    frame: false,
    resizable: true,
    // 테두리 없는 창은 탭 줄(끌기 영역)을 두 번 누르면 최대화된다. 팝오버가 화면을 덮으면 안 된다
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    webPreferences: { preload: path.join(__dirname, "preload.js"), contextIsolation: true },
  });
  win.loadFile(path.join(__dirname, "..", "renderer", "index.html"));
  // 최초 refresh가 로드보다 빠르면 그 send는 허공에 사라진다. 로드 후 한 번 더 민다.
  win.webContents.on("did-finish-load", () => (lastStats ? push(win, lastStats) : refresh()));
  win.webContents.on("console-message", logConsole("renderer"));
  /*
   * 사람이 테두리를 끌어 바꾼 크기만 기억한다. 끄는 동안 수십 번 오니 멈춘 뒤에 한 번만 쓴다.
   *
   * resize 는 우리가 옮길 때도, Windows 가 배율이 다른 화면으로 옮기며 창을 키울 때도 온다.
   * 그걸 다 적었더니 노트북(125%)에서 열고 닫을 때마다 popSize 가 1.25배로 불어
   * 다음에 켜면 팝오버가 커져 있었다. will-resize 는 손으로 끌 때만 온다.
   */
  let sizeTimer = null;
  let userSizing = false;
  win.on("will-resize", () => (userSizing = true));
  win.on("resize", () => {
    if (!userSizing) return;
    clearTimeout(sizeTimer);
    sizeTimer = setTimeout(() => {
      userSizing = false;
      if (!win || win.isDestroyed()) return;
      const [w, h] = win.getSize();
      save.popSize = { w, h };
      writeSave();
    }, 600);
  });
  /**
   * 팝오버답게 포커스를 잃으면 닫는다.
   *
   * 다만 펫 창을 만들거나 없앨 때도 포커스가 흔들려 blur가 온다.
   * 그대로 두면 "펫 숨기기"를 눌렀는데 펫이 아니라 이 창이 닫힌다.
   * 우리 창 때문에 생긴 blur인지 확인하고 넘긴다.
   */
  win.on("blur", () => {
    if (petBusy) return;
    setTimeout(() => {
      if (!win || win.isDestroyed() || petBusy) return;
      // 우리 창(설정 등)이 포커스를 가져갔으면 닫지 않는다
      const focused = BrowserWindow.getFocusedWindow();
      if (focused && !focused.isDestroyed() && focused !== win) return;
      if (win.isFocused()) return;
      win.hide();
    }, 120);
  });
}

function showNearTray() {
  const b = tray.getBounds();
  const area = screen.getDisplayNearestPoint({ x: b.x, y: b.y }).workArea;
  // 지금 창 크기가 아니라 기억한 크기로 — 배율이 바뀌며 불어난 크기를 이어받지 않게
  const { w, h } = popWant(area);
  const x = Math.min(Math.max(area.x, Math.round(b.x + b.width / 2 - w / 2)), area.x + area.width - w);
  const y = b.y > area.y + area.height / 2 ? b.y - h - 8 : b.y + b.height + 8;
  const bounds = { x, y: Math.min(Math.max(area.y, y), area.y + area.height - h), width: w, height: h };
  /*
   * 배율이 다른 화면으로 옮기면(모니터 100% ↔ 노트북 125%) Windows 가 창 크기를 그 비율만큼 바꾼다.
   * 같은 자리 · 같은 크기를 한 번 더 주면 제 크기로 돌아온다(Electron 시험 — 한 번만 주면 739×904, 두 번이면 590×722).
   */
  win.setBounds(bounds);
  win.setBounds(bounds);
  win.show();
  win.focus();
  // 숨어 있는 동안 갱신이 밀렸을 수 있다. 열자마자 다시 읽는다.
  refresh();
}

/* ---------------- 도감 ---------------- */


/**
 * 도감 데이터.
 *
 * 안 만난 종은 이름도 그림도 넘기지 않는다 — 렌더러에 보내놓고 CSS로만
 * 가리면 개발자 도구로 다 보인다. 모으는 재미가 거기서 끝난다.
 * 스프라이트도 만난 것만 받는다. 221개를 미리 받을 이유가 없다.
 */
/**
 * 보유한 라인.
 *
 * 도감에 있다고 가진 게 아니다 — 도감은 "만난 적 있다"는 기록이다.
 * 실제로 가진 건 지금 키우는 아이와, 마스터까지 키워 졸업시킨 아이들이다.
 * 뽑기로 갈아치운 아이는 떠나보낸 것이므로 보유가 아니다.
 */
function ownedLines() {
  const set = new Set(save.graduated.map((g) => g.line));
  for (const m of save.box) set.add(m.line);
  return set;
}

/**
 * 도감에 들어갈 종 목록.
 *
 * 라인이 아니라 종 단위다. 전에는 라인 하나에 칸 하나였는데,
 * 고라파덕을 골덕으로 키우면 고라파덕이 도감에서 사라졌다.
 * 진화는 기록을 덮어쓰는 일이 아니다 — 거쳐 온 모습도 만난 것이다.
 *
 * 라인 안에서 같은 종이 여러 단계에 걸쳐 있으면(2단 진화 라인은
 * 1차와 최종이 같은 종이다) 가장 이른 단계 하나로 합친다.
 */
let dexSpeciesCache = null;
function dexSpecies() {
  if (dexSpeciesCache) return dexSpeciesCache;
  if (poke.species) return (dexSpeciesCache = poke.species());
  const out = [];
  poke.LINES.forEach((L, line) => {
    const firstStage = new Map(); // dexId -> 가장 이른 단계
    L.ids.forEach((id, st) => {
      if (!id) return; // 0단계(알)는 종이 아니다
      if (!firstStage.has(id)) firstStage.set(id, st);
    });
    for (const [dexId, st] of firstStage) {
      out.push({ dexId, line, stage: st, name: L.names[st] });
    }
    // 🌅 각성의돌 진화(엘레이드 · 눈여아) — 라인에는 없지만 제 도감 번호가 있다. 그 갈래로 그 자리까지 키웠을 때 만난 것으로
    for (const f of forms.FORMS) {
      if (f.evo && firstStage.has(f.dex)) out.push({ dexId: f.id, line, stage: firstStage.get(f.dex), name: f.name, evo: f.key });
    }
  });
  // 도감 번호 순. 라인 순으로 두면 같은 번호가 흩어져 훑을 수가 없다.
  out.sort((a, b) => a.dexId - b.dexId);
  dexSpeciesCache = out;
  return out;
}

async function buildDex() {
  const owned = ownedLines();
  const gradCount = new Map();
  for (const g of save.graduated) gradCount.set(g.line, (gradCount.get(g.line) ?? 0) + 1);

  // 지금 바탕화면에 떠 있는 아이들의 현재 모습
  const petDex = new Set();
  const onDesk = new Set(petsOnDesk()); // 박스와 같은 기준 — 지금 실제로 떠 있는 아이
  for (const m of save.box) {
    if (!onDesk.has(m.id)) continue;
    const L = poke.LINES[m.line];
    if (L) { const d0 = L.ids[poke.stageFor(box.effOf(m, growthSpeed()), m.line)]; petDex.add(d0 && forms.evoDex(m, d0)); } // 🌅 엘레이드 · 눈여아는 제 칸
  }

  const list = dexSpecies();
  const isSeen = seenTest();
  const evoOwned = new Set(world.isDigimon ? [] : save.box.filter((m) => m.form && !isEggMon(m)).map((m) => poke.describe(box.effOf(m, growthSpeed()), m.line, poke.look(m)).dexId));
  // 🦖 디지털 월드는 같은 디지몬이 여러 길에 있다 — "보유"는 길이 아니라 지금 박스의 모습 · 졸업한 모습으로
  const ownedIds = world.isDigimon
    ? new Set([...save.box.map((m) => poke.describe(box.effOf(m, growthSpeed()), m.line).dexId), ...save.graduated.map((g) => (forms.byId(g.dexId) || {}).dex || g.dexId)]) // 🔄 폼으로 졸업했어도 원래 번호
    : null;
  const entries = await Promise.all(
    list.map(async (sp) => {
      // 그 라인을 만났고, 이 모습까지 실제로 키웠을 때만 만난 것으로 친다.
      const reached = isSeen(sp);
      const seen = (world.isDigimon || save.seen.includes(sp.line)) && reached;
      if (!seen) return { dexId: sp.dexId, seen: false };
      const r = poke.rarityOf(sp.line);
      const p = await poke.spriteWithFallback({ dexId: sp.dexId, isShiny: false }, CACHE, "still");
      return {
        dexId: sp.dexId,
        line: sp.line,
        seen: true,
        name: sp.name,
        stage: poke.STAGES[sp.stage].label,
        stars: r.stars,
        label: r.label,
        graduated: gradCount.get(sp.line) ?? 0,
        owned: ownedIds ? ownedIds.has(sp.dexId) : sp.evo ? evoOwned.has(sp.dexId) : owned.has(sp.line), // 🌅 엘레이드 · 눈여아는 그 모습인 아이
        isPet: petDex.has(sp.dexId),
        mega: world.isDigimon ? null : mega.formsOf(sp.dexId).map((f) => f.name), // 💎 메가진화하는 종
        url: p ? pathToFileURL(p).href : null,
      };
    }),
  );

  return {
    entries,
    seen: entries.filter((e) => e.seen).length,
    total: list.length,
    graduated: save.graduated.length,
  };
}

/**
 * 도감·상점은 메인 창의 탭이다. 별도 창을 띄우지 않는다.
 *
 * 처음엔 창을 따로 뒀는데, 원본처럼 한 창에서 탭으로 오가는 편이
 * 훨씬 덜 번거롭다. 창이 셋이면 어디에 뭐가 있었는지 매번 찾게 된다.
 */
async function pushDex() {
  if (!win || win.isDestroyed()) return;
  try {
    win.webContents.send("dex", await buildDex());
  } catch (e) {
    console.error("[dex]", e && e.message);
  }
}

/**
 * 🏆 전설 모음 — 전설의 알에서 나올 수 있는 전설(환상 빼고) 중 가진 것(박스 + 졸업, ownedCount).
 * 전설의 알은 아직 없는 전설부터 나온다(poke.rollLegend) — 그게 보이게 상점에 몇 마리 모았나를 적는다.
 * 디지털 월드는 전설 구분이 없어 내지 않는다
 */
function legendDex() {
  if (world.isDigimon) return null;
  const pool = poke.LINES.map((_, i) => i).filter((i) => poke.LINES[i].single && poke.LINES[i].legendary && !poke.LINES[i].mythical);
  if (!pool.length) return null;
  const owned = ownedCount();
  return { have: pool.filter((i) => owned.get(String(i)) > 0).length, total: pool.length };
}

function pushShop() {
  if (!win || win.isDestroyed()) return;
  const c = candy();
  win.webContents.send("shop", {
    candy: c,
    charm: Boolean(save.charm),
    items: SHOP.map((x) => ({
      ...x,
      cost: priceOf(x.cost),
      owned: x.once ? Boolean(save.charm) : x.weekly ? save[x.weekly] === localMonday() : false,
      have: x.id === "everstone" ? stoneCount() : x.id === "shade" ? shadeCount() : x.id === "ab-capsule" ? capCount() : x.ball ? ((save.balls || {})[x.ball] || 0) : undefined,
      afford: c.left >= priceOf(x.cost),
      legend: x.egg === "mythic" ? legendDex() : undefined, // 🏆 모은 전설
    })),
    stones: stoneShop(), // 💎 메가스톤
    tools: toolShop(), // 🔄 폼 도구
    mega: megaView(),
  });
}

/** 트레이 메뉴에서 부르면 창을 열고 그 탭으로 보낸다. */
function openTab(name) {
  if (!win || win.isDestroyed()) return;
  if (!win.isVisible()) showNearTray();
  win.webContents.send("go-tab", name);
  win.focus();
}
const openDex = () => openTab("dex");
const openShop = () => openTab("shop");

/* ---------------- 📊 주간 리포트 ---------------- */

/** 버닝 · 사탕 타임을 시각마다 묻는 함수 — report.tokensOf 에 넘긴다 */
const weekClock = () => {
  const b = burnCfg();
  return { burnAt: (t) => burning.multAt(t, b), sweetAt: (t) => burning.multAt(t, burning.CANDY_TIME) };
};

/**
 * 그 주에 졸업한 아이 · 새로 들어온 아이. 날짜 문자열(YYYY-MM-DD)로 센다 — 졸업 · 잡은 날은
 * 날짜만 남아 있어서 시각까지는 모른다.
 */
function weekBox(key) {
  const end = report.dayKey(new Date(report.rangeOf(key).to));
  const inWeek = (d) => typeof d === "string" && d >= key && d < end;
  const grads = (save.graduated || []).filter((g) => inWeek(g.at)).map((g) => ({ name: g.name, dexId: g.dexId || null }));
  const fresh = (save.box || []).filter((m) => inWeek(m.traded || m.caughtAt));
  return { grads, newcomers: fresh.length };
}

/** 한 주를 카드 한 장 분량으로 — 토큰은 로그에서, 아이는 w(report.track 의 기록)에서 */
function weekSummary(key, w) {
  const t = report.tokensOf(lastUsage ? lastUsage.events : [], key, weekClock());
  const grow = report.growthOf(w);
  const top = grow.slice(0, 3).map(({ id, grown }) => {
    const m = box.find(save.box, id);
    if (!m) return { id, grown, name: "떠난 아이", dexId: null, shiny: false };
    const d = poke.describe(box.effOf(m, growthSpeed()), m.line, poke.look(m));
    return { id, grown, name: d.name, dexId: d.dexId || null, shiny: Boolean(d.isShiny) };
  });
  return { key, ...t, top, growTotal: grow.reduce((a, x) => a + x.grown, 0), tracked: Boolean(w), ...weekBox(key) };
}

/**
 * 갱신마다 — 이번 주 성장량을 적고, 주가 바뀌었으면 지난 주를 리포트로 남긴다.
 * 남길 때 알림을 한 번 띄운다(눌러서 열기). 처음 켠 주는 남길 지난 주가 없다.
 */
function weekTick(u) {
  const effs = {};
  for (const m of save.box || []) effs[m.id] = Math.round(box.effOf(m, growthSpeed()));
  const r = report.track(save, effs);
  if (r.ended) {
    const e = weekSummary(r.ended.key, r.ended);
    report.archive(save, e);
    notifyWeek(e);
  }
  if (r.dirty) writeSave();
}

function notifyWeek(e) {
  if (!save.notifyEnabled || !Notification.isSupported() || !e.total) return;
  const bits = [`토큰 ${shortNum(e.total)}`];
  if (e.top[0]) bits.push(`가장 많이 자란 아이 ${e.top[0].name}`);
  if (e.grads.length) bits.push(`졸업 ${e.grads.length}마리`);
  const n = new Notification({ title: "📊 지난 주 리포트가 나왔습니다", body: bits.join(" · "), silent: true });
  n.on("click", () => openTab("report"));
  n.show();
}

/** 알림용 짧은 수 — 1.2억 · 3,400만 */
function shortNum(n) {
  if (n >= 1e8) return (n / 1e8).toFixed(n >= 1e9 ? 0 : 1).replace(/\.0$/, "") + "억";
  if (n >= 1e4) return Math.round(n / 1e4).toLocaleString("ko-KR") + "만";
  return Math.round(n).toLocaleString("ko-KR");
}

/** 볼 수 있는 주 — 이번 주, 남긴 리포트들, 남기기 전이라도 로그가 있는 지난 주. 최근 것부터 */
function weekKeys() {
  const cur = report.weekKey();
  const keys = new Set([cur, ...(save.weekLog || []).map((x) => x.key)]);
  const prev = report.prevKey(cur);
  if (!keys.has(prev) && report.tokensOf(lastUsage ? lastUsage.events : [], prev).total > 0) keys.add(prev);
  return [...keys].filter((k) => k <= cur).sort().reverse();
}

/** 화면에 보낼 리포트 — key 가 없으면 이번 주. 지난 주와 견줄 토큰도 같이 */
async function weekReport(key) {
  const cur = report.weekKey();
  const keys = weekKeys();
  if (!key || !keys.includes(key)) key = cur;
  const saved = (save.weekLog || []).find((x) => x.key === key);
  const live = key === cur ? weekSummary(key, save.week && save.week.key === key ? save.week : null) : null;
  const r = live || saved || weekSummary(key, null);
  const pk = report.prevKey(key);
  const ps = (save.weekLog || []).find((x) => x.key === pk);
  const prevTotal = ps ? ps.total : report.tokensOf(lastUsage ? lastUsage.events : [], pk).total;
  const url = async (dexId, shiny) => {
    if (!dexId) return null;
    const p = await poke.spriteWithFallback({ dexId, isShiny: shiny }, CACHE, "still").catch(() => null);
    return p ? pathToFileURL(p).href : null;
  };
  const top = await Promise.all((r.top || []).map(async (x) => ({ ...x, url: await url(x.dexId, x.shiny) })));
  const labels = Object.fromEntries(usage.SOURCES.map((x) => [x.id, x.label]));
  const sources = Object.entries(r.sources || {}).map(([id, n]) => ({ id, label: labels[id] || id, n })).sort((a, b) => b.n - a.n);
  const latest = (save.weekLog || []).length ? save.weekLog[save.weekLog.length - 1].key : null;
  if (latest && save.reportSeen !== latest && key === latest) { save.reportSeen = latest; writeSave(); }
  return {
    ok: true, key, current: key === cur, keys, prevTotal,
    today: key === cur ? (new Date().getDay() + 6) % 7 : 7, // 이번 주면 오늘이 몇 번째 날인가(월 0). 지난 주는 7
    total: r.total, days: r.days, hours: r.hours, sources, burnShare: r.burnShare, sweetShare: r.sweetShare,
    burning: burnCfg().enabled,
    top, growTotal: r.growTotal, tracked: r.tracked, grads: r.grads || [], newcomers: r.newcomers || 0,
  };
}

/** 홈 버튼의 점 — 아직 안 열어 본 지난 리포트가 있나 */
const reportUnread = () => {
  const log = save.weekLog || [];
  return Boolean(log.length && save.reportSeen !== log[log.length - 1].key);
};

/* ---------------- 설정 ---------------- */

let setWin = null;
let pollTimer = null;

/** 설정 화면에 보여줄 경로 상태. 실제로 읽히는지까지 확인해서 준다. */
function pathReport() {
  const u = lastUsage || usage.collect(save.logRoots || {});
  return {
    logs: usage.diagnose(save.logRoots || {}),
    quota: limits.diagnoseQuota(u, save.quotaFiles || {}),
    roots: save.logRoots || { claude: [], codex: [] },
    files: save.quotaFiles || {},
  };
}

function settingsPayload() {
  return {
    version: app.getVersion(),
    limits: save.limits || {},
    growthPct: save.growthPct ?? 100,
    pricePct: save.pricePct ?? 100,
    notifyEnabled: save.notifyEnabled,
    warnPercent: save.warnPercent,
    petSize: save.petSize,
    wanderLevel: save.wanderLevel,
    moveLevel: save.moveLevel ?? "rare",
    wildLevel: save.wildLevel ?? "rare",
    wildLeft: wildLeftToday(),
    wildQuiet: save.wildQuiet || { enabled: false, from: 22, to: 8 },
    burning: burnCfg(),
    pollMinutes: save.pollMinutes,
    autoLaunch: save.autoLaunch,
    world: worldView(),
    hotkey: save.hotkey ?? HOTKEY_DEFAULT,
    hotkeyOk,
    hotkeyDefault: HOTKEY_DEFAULT,
    online: onlineCfg(),
    onlineDefault: DEFAULT_RELAY,
    autoSources: officialSources(),
    dataPath: app.getPath("userData"),
    dataDefault: DEFAULT_DATA,
    dataOverride: dataDirOverride(),
    dataByEnv: !!(process.env.POKETOKENBAR_DATA || "").trim(),
  };
}

/**
 * 지금 공식 사용률이 들어오는 도구들.
 *
 * 설정 화면의 "한도 맞추기"는 공식값이 없을 때를 위한 대비책인데,
 * 들어오고 있는데도 입력란만 보이면 "자동이라더니"가 된다. 어느 쪽인지 밝힌다.
 */
function officialSources() {
  const files = save.quotaFiles || {};
  const out = [];
  try {
    if (limits.claudeQuota(files.claude)) out.push("Claude");
  } catch {}
  try {
    if (limits.codexQuota(files.codex) || ((lastUsage && lastUsage.quota) || {}).codex) out.push("Codex");
  } catch {}
  return out;
}

function pushSettings() {
  if (setWin && !setWin.isDestroyed()) setWin.webContents.send("settings", settingsPayload());
}

/** 폴링 주기를 다시 건다. 설정이 바뀌면 즉시 반영되어야 한다. */
function restartPolling() {
  if (pollTimer) clearInterval(pollTimer);
  const ms = Math.max(10_000, (save.pollMinutes ?? 0.5) * 60_000);
  // setInterval은 콜백에 인자를 넘기므로 감싸지 않으면 force로 오해된다
  pollTimer = setInterval(() => refresh(true), ms);
}

/*
 * ⌨️ 전역 단축키 — 트레이 아이콘을 찾지 않고 어디서든 팝오버를 여닫는다.
 * 다른 프로그램이 먼저 잡은 조합이면 등록이 안 된다 — 그때는 설정 화면에 그렇게 적는다.
 * 글자만 누르는 조합(Shift+P 따위)은 받지 않는다 — 타자 칠 때마다 팝오버가 뜬다.
 */
const HOTKEY_DEFAULT = "Control+Alt+P";
const HOTKEY_MODS = ["Control", "Alt", "Shift", "Super"];
const HOTKEY_KEY = /^([A-Z0-9]|F([1-9]|1[0-9]|2[0-4])|Space|Up|Down|Left|Right|Home|End|PageUp|PageDown|Insert|Delete|num[0-9])$/;
let hotkeyOk = true; // 마지막 등록이 됐나
let hotkeyPaused = false; // 설정 창에서 새 조합을 받는 동안 — 지금 조합을 눌러도 팝오버가 뜨지 않게

function validHotkey(acc) {
  if (typeof acc !== "string" || acc.length > 40) return false;
  const parts = acc.split("+");
  const key = parts.pop();
  if (!HOTKEY_KEY.test(key)) return false;
  if (new Set(parts).size !== parts.length || parts.some((m) => !HOTKEY_MODS.includes(m))) return false;
  return parts.some((m) => m !== "Shift") || /^F\d+$/.test(key);
}

function togglePopover() {
  if (!win || win.isDestroyed()) return;
  if (win.isVisible() && win.isFocused()) win.hide();
  else showNearTray();
}

function registerHotkey() {
  globalShortcut.unregisterAll();
  hotkeyOk = true;
  const acc = save.hotkey;
  if (!acc || hotkeyPaused || !validHotkey(acc)) return;
  try {
    hotkeyOk = globalShortcut.register(acc, togglePopover);
  } catch (e) {
    hotkeyOk = false;
    console.error("[hotkey]", e.message);
  }
}

function applySettings(patch) {
  // 단축키는 받을 수 있는 조합만 — 설정 창 값을 믿지 않는다
  if ("hotkey" in patch && patch.hotkey !== "" && !validHotkey(patch.hotkey)) delete patch.hotkey;
  Object.assign(save, patch);
  if ("burning" in patch) save.burning = burning.normalize(patch.burning); // 설정 창 값을 믿지 않는다
  writeSave();

  if ("wanderLevel" in patch) for (const id of pets.keys()) startWander(id);
  if ("wildLevel" in patch || "wildQuiet" in patch) scheduleWild(); // 바꾼 간격으로 다시 잡는다. 끄면 여기서 멈춘다
  if ("petSize" in patch && pets.size) {
    // 투명 창은 setSize로 크기가 제대로 안 바뀐다 — 내용이 다시 그려지지
    // 않아 사라진 것처럼 보인다. 전부 없애고 새 크기로 다시 만든다.
    const first = [...pets.values()][0];
    if (first && !first.win.isDestroyed()) {
      const p = first.win.getPosition();
      save.petPos = { x: p[0], y: p[1] };
    }
    petBusy = true;
    for (const id of [...pets.keys()]) destroyPet(id);
    syncPets(); // 여기서 새 크기에 맞게 자리를 다시 잡는다
    setTimeout(() => (petBusy = false), 400);
  }
  if ("trayIcon" in patch && lastStats) applyTray(lastStats);
  if ("pollMinutes" in patch) restartPolling();
  if ("hotkey" in patch) registerHotkey();
  if ("growthPct" in patch || "pricePct" in patch) pushShop();
  if ("autoLaunch" in patch) {
    // 패키징 전(개발 중 electron.exe 실행)에는 등록해도 의미가 없다.
    try {
      app.setLoginItemSettings({ openAtLogin: Boolean(save.autoLaunch) });
    } catch (e) {
      console.error("[autoLaunch]", e.message);
    }
  }
  pushSettings();
  // 합치기 가드를 통과해야 한다. force가 없으면 옛 petSize가 그대로 다시 가서
  // 창만 커지고 스프라이트는 그대로인 상태가 된다.
  refresh(true);
}

function openSettings() {
  if (setWin && !setWin.isDestroyed()) {
    setWin.show();
    setWin.focus();
    return;
  }
  const area = screen.getPrimaryDisplay().workArea;
  setWin = new BrowserWindow({
    width: 420,
    height: Math.min(620, area.height - 80),
    frame: false,
    resizable: true,
    minWidth: 340,
    minHeight: 320,
    backgroundColor: "#14151a",
    webPreferences: { preload: path.join(__dirname, "preload.js"), contextIsolation: true },
  });
  setWin.loadFile(path.join(__dirname, "..", "renderer", "settings.html"));
  setWin.webContents.on("did-finish-load", pushSettings);
  setWin.webContents.on("console-message", logConsole("settings"));
  setWin.on("closed", () => {
    setWin = null;
    // 조합을 받다가 창을 닫았으면 원래 단축키를 되살린다
    if (hotkeyPaused) {
      hotkeyPaused = false;
      registerHotkey();
    }
  });
}

/**
 * 진행 초기화. 토큰 기록은 로그가 원본이라 지워지지 않는다 —
 * 지워지는 건 이 앱이 만든 것(도감·졸업·뽑기권·현재 개체)뿐이다.
 */
function resetProgress() {
  // 버튼 한 번에 전부 사라진다. 되돌릴 길을 먼저 만들어 둔다.
  backup.snapshot(SAVE, BACKUPS, "before-reset");
  save.box = [];
  save.activeId = null;
  save.petIds = [];
  save.lastTotal = lastTotal; // 지금부터 알로 다시 시작
  save.candyTokens = world.isDigimon ? 0 : lastTotal; // 포켓몬 세계는 예전처럼 남은 로그만큼, 디지털 월드는 0 부터
  save.candySpent = 0;
  save.candyBonus = 0;
  save.candyExtra = 0;
  save.badges = []; // 체육관도 처음부터
  save.gymLegend = false;
  save.weekly = null; // 주간 도전도
  save.weeklyAll = 0;
  save.road = null; // 챔피언 로드도
  save.champion = null;
  save.charm = false;
  save.items = {}; // 사탕으로 산 것은 같이 비운다 — 변하지않는돌·미니룸
  save.room = room.fresh();
  save.seen = [];
  save.maxStage = {};
  save.graduated = [];
  hatch(0); // 첫 알 한 마리
  prevSnap = null; // 초기화 직후 "진화했습니다"가 뜨지 않게
  writeSave();
  refresh(true);
  pushDex();
}


/* ---------------- 데스크톱 펫 ---------------- */

/**
 * 여러 마리를 동시에 띄운다.
 *
 * 0.1.x에서는 창 하나에 전역 변수 한 벌(wanderTarget, selfPos, 타이머 둘)로
 * 관리했다. 여러 마리가 되면 그 한 벌을 공유할 수가 없다 —
 * 한 마리가 목적지에 도착해 target을 비우면 나머지도 같이 멈춘다.
 * 그래서 상태를 창마다 들고 다니게 바꿨다.
 *
 * 키는 개체 id다. 같은 종을 두 마리 보유할 수 있으므로 라인으로는 안 된다.
 */
const pets = new Map(); // id -> { win, target, selfPos, wanderTimer, stepTimer }

/** 펫 창을 만들거나 없애는 중. 그동안의 blur는 무시한다. */
let petBusy = false;

const petW = () => save.petSize ?? 128;

/*
 * 💎 넓은 메가는 펫 창을 옆으로 넓힌다.
 *
 * 펫 창은 정사각형이라 3D 메가 그림(Showdown GIF)이 옆으로 넓으면 폭에 묶여 키가 줄었다 — 메가리자몽X(161x107)는
 * 보통 메가의 3분의 2, 메가보만다(217x71)는 3분의 1. 그런 메가가 떠 있는 동안만 창 폭을 그림 비율만큼 넓혀
 * 키가 창 높이를 다 쓰게 한다(높이는 그대로 petW). 아주 넓은 메가는 PET_WIDE_MAX 배에서 멈춘다.
 * 투명 창은 크기를 바꾸면 내용이 다시 그려지지 않으므로(applySettings 의 petSize 참고) 폭이 바뀌면 창을 새로 만든다
 */
const PET_WIDE_MAX = 2.5;
const gifDims = new Map(); // 파일 경로 → { w, h } — GIF 머리(논리 화면 크기)만 읽는다
function gifSize(file) {
  if (gifDims.has(file)) return gifDims.get(file);
  let d = null;
  try {
    const fd = fs.openSync(file, "r");
    const b = Buffer.alloc(10);
    fs.readSync(fd, b, 0, 10, 0);
    fs.closeSync(fd);
    if (b.toString("latin1", 0, 3) === "GIF") d = { w: b.readUInt16LE(6), h: b.readUInt16LE(8) };
  } catch {
    /* 못 읽으면 정사각형 그대로 */
  }
  if (d && d.w > 0 && d.h > 0) gifDims.set(file, d);
  return d && d.w > 0 && d.h > 0 ? d : null;
}
/** 이 아이의 펫 창 폭 — 넓은 메가 그림이 떠 있으면 넓게, 아니면 petW */
function petWantW(id) {
  const S = petW();
  const m = lastStats && (lastStats.box || []).find((x) => x.id === id);
  const u = m && m.mega && m.mega.petUrl;
  if (!u) return S;
  let d = null;
  try {
    d = gifSize(fileURLToPath(u));
  } catch {
    d = null;
  }
  if (!d) return S;
  // pet.html #pet.mega 는 창에서 가로 6 · 세로 7px 을 남긴다. 창 높이를 다 쓰는 폭
  const need = Math.round(((S - 7) * d.w) / d.h) + 6;
  return need <= S + 6 ? S : Math.min(need, Math.round(S * PET_WIDE_MAX));
}
const petWidth = (rec) => (rec && rec.width) || petW();
const recOfWin = (w) => [...pets.values()].find((r) => r.win === w);

/** 넓어진 창이 화면 밖으로 나가지 않게 가둔다 */
function clampPet(x, y, width) {
  const area = screen.getDisplayNearestPoint({ x: Math.round(x), y: Math.round(y) }).workArea;
  return {
    x: Math.min(Math.max(area.x, Math.round(x)), area.x + area.width - width),
    y: Math.min(Math.max(area.y, Math.round(y)), area.y + area.height - petW()),
  };
}

/**
 * 펫마다 창 폭을 맞춘다 — 메가진화가 시작 · 끝나면(버닝 타임 · 마스터) 그 펫 창을 새 폭으로 다시 만든다.
 * 가운데를 그대로 두어 제자리에서 넓어지고 좁아진다. 싸우는 중 · 끄는 중인 펫은 건드리지 않는다(다음 갱신에)
 */
function fitPetWidths() {
  for (const [id, rec] of [...pets]) {
    if (rec.win.isDestroyed() || rec.dragging || (duel && duel.ids.includes(id))) continue;
    const want = petWantW(id);
    const now = petWidth(rec);
    if (want === now) continue;
    const p = rec.win.getPosition();
    const shown = rec.win.isVisible();
    petBusy = true;
    destroyPet(id);
    const nrec = createPet(id, 0, { x: p[0] + now / 2 - want / 2, y: p[1], width: want });
    if (shown) nrec.win.showInactive();
    else stopWander(id);
    setTimeout(() => (petBusy = false), 250);
  }
}

/**
 * 펫 창을 옮긴다. 위치만이 아니라 **크기까지 함께** 지정한다.
 *
 * setPosition 만 쓰던 때, 끄는 동안 창이 1319x1416 까지 부풀어 화면 위쪽을
 * 통째로 덮고 클릭을 먹은 일이 있었다. 배율은 두 모니터 다 100% 였으니
 * DPI 탓이 아니고, 우리 코드에 크기를 바꾸는 곳도 없었다. 원인이 무엇이든
 * 위치만 주는 호출로는 크기가 보장되지 않는다 — 매번 같이 박아 둔다.
 *
 * 화면 밖으로도 못 나가게 가둔다. 저장된 자리가 y=-636 이 된 적이 있는데
 * 그러면 다음에 켤 때 보이지도 않는다.
 */
function movePet(win, x, y) {
  if (!win || win.isDestroyed()) return;
  const w = petWidth(recOfWin(win)); // 💎 넓은 메가면 옆으로 넓다. 높이는 늘 petW
  const { x: nx, y: ny } = clampPet(x, y, w);
  win.setBounds({ x: nx, y: ny, width: w, height: petW() });
  return { x: nx, y: ny };
}

/**
 * 배회 강도. 기본은 "가끔" — 데스크톱 펫이 쉬지 않고 돌아다니면
 * 귀여운 게 아니라 작업에 거슬린다. 대부분의 시간은 가만히 있어야 한다.
 *
 * pause  다음 목적지를 잡기까지 쉬는 시간(ms)
 * range  한 번에 움직이는 거리(px, 좌우/상하)
 * px/ms  이동 속도
 */
const WANDER = {
  off: null,
  rare: { pause: 35_000, range: [150, 90], px: 1, ms: 50 },
  often: { pause: 12_000, range: [380, 220], px: 2, ms: 40 },
};

/** 실제로 띄울 아이들. 아무도 안 골랐으면 키우는 아이 한 마리. */
function petTargets() {
  const ids = (save.petIds || []).filter((id) => box.find(save.box, id));
  if (ids.length) return ids;
  const a = box.active(save);
  return a ? [a.id] : [];
}

/**
 * 처음 놓을 자리.
 *
 * 여러 마리가 같은 좌표에 겹쳐 뜨면 한 마리처럼 보인다.
 * 저장된 자리를 기준으로 순서대로 비켜 놓는다.
 */
function startPos(nth, width = petW()) {
  // 저장된 자리가 속한 화면을 기준으로 한다. 주 모니터로 고정하면
  // 보조 모니터에 뒀던 펫이 매번 주 모니터로 끌려온다.
  const base0 = save.petPos || { x: 0, y: 0 };
  const area = screen.getDisplayNearestPoint({ x: base0.x, y: base0.y }).workArea;
  const base = save.petPos || {
    x: area.x + area.width - petW() - 40,
    y: area.y + area.height - petW() - 60,
  };
  const want = { x: base.x - nth * (petW() + 12), y: base.y };
  // 크기를 키우면 전에 있던 자리가 화면 밖으로 밀려날 수 있다. 다시 가둔다.
  return {
    x: Math.min(Math.max(area.x, want.x), area.x + area.width - width),
    y: Math.min(Math.max(area.y, want.y), area.y + area.height - petW()),
  };
}

/** at — { x, y, width }: 이 자리 · 폭으로(fitPetWidths). 없으면 startPos 와 petWantW */
function createPet(id, nth, at = null) {
  const width = at ? at.width : petWantW(id);
  const pos = at ? clampPet(at.x, at.y, width) : startPos(nth, width);
  const w = new BrowserWindow({
    width,
    height: petW(),
    x: pos.x,
    y: pos.y,
    // 만들자마자 보여주지 않는다. 숨김 상태에서 크기를 바꿀 때 튀어나오면 안 된다.
    show: false,
    frame: false,
    transparent: true,
    hasShadow: false,
    resizable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      // 어느 아이의 창인지 렌더러가 알아야 자기 그림을 고를 수 있다
      additionalArguments: ["--ptb-pet-id=" + id],
    },
  });
  const rec = { win: w, width, target: null, selfPos: null, wanderTimer: null, stepTimer: null };
  pets.set(id, rec);

  w.setAlwaysOnTop(true, "screen-saver"); // 전체화면 위에도 뜨게
  w.loadFile(path.join(__dirname, "..", "renderer", "pet.html"));
  w.webContents.on("did-finish-load", () => lastStats && push(w, lastStats));
  w.webContents.on("console-message", logConsole("pet:" + id));

  w.on("moved", () => {
    if (w.isDestroyed()) return;
    /*
     * 끄는 동안에는 아무것도 하지 않는다.
     *
     * 여기서 writeSave() 를 부르고 있었다. 드래그 한 번에 moved 가 수십 번
     * 오는데 그때마다 동기 디스크 쓰기를 하니 메인이 밀렸고, setPosition 이
     * 커서를 못 따라가 펫이 뒤처져 보였다. 위로 끌면 아래로 처지는 게
     * 그래서였다. 자리는 놓을 때 한 번만 저장한다.
     */
    if (rec.dragging) return;
    const p = w.getPosition();
    if (rec.selfPos && p[0] === rec.selfPos.x && p[1] === rec.selfPos.y) return; // 우리가 옮긴 것
    save.petPos = { x: p[0], y: p[1] };
    writeSave();
    rec.target = null; // 사용자가 놓은 자리에서 다시 시작한다
  });

  startWander(id);
  return rec;
}

/**
 * 한 마리를 배회시킨다.
 *
 * 상태를 rec에 담아 두므로 여러 마리가 서로 간섭하지 않는다.
 * 목적지도 따로, 타이머도 따로다.
 */
function startWander(id) {
  stopWander(id);
  const rec = pets.get(id);
  const cfg = WANDER[save.wanderLevel];
  if (!cfg || !rec || rec.win.isDestroyed()) return;

  const pickTarget = () => {
    if (rec.win.isDestroyed()) return;
    const p = rec.win.getPosition();
    const area = screen.getDisplayNearestPoint({ x: p[0], y: p[1] }).workArea;
    const dx = (Math.random() - 0.5) * cfg.range[0];
    const dy = (Math.random() - 0.5) * cfg.range[1];
    rec.target = {
      x: Math.min(Math.max(area.x, Math.round(p[0] + dx)), area.x + area.width - petWidth(rec)),
      y: Math.min(Math.max(area.y, Math.round(p[1] + dy)), area.y + area.height - petW()),
    };
  };

  rec.wanderTimer = setInterval(pickTarget, cfg.pause);
  // 여러 마리가 동시에 출발하면 줄지어 움직이는 것처럼 보인다. 조금씩 어긋나게.
  setTimeout(pickTarget, 4000 + Math.random() * 3000);

  rec.stepTimer = setInterval(() => {
    if (rec.win.isDestroyed() || !rec.target) return;
    const p = rec.win.getPosition();
    const dx = rec.target.x - p[0];
    const dy = rec.target.y - p[1];
    if (Math.abs(dx) <= cfg.px && Math.abs(dy) <= cfg.px) {
      rec.target = null; // 도착. 다음 pause 동안 가만히 있는다
      return;
    }
    const step = (d) => Math.sign(d) * Math.min(Math.abs(d), cfg.px);
    const nx = Math.round(p[0] + step(dx));
    const ny = Math.round(p[1] + step(dy));
    rec.selfPos = movePet(rec.win, nx, ny) || { x: nx, y: ny };
    push(rec.win, { facing: dx < 0 ? "left" : "right" }); // 진행 방향으로 뒤집게
  }, cfg.ms);
}

function stopWander(id) {
  const rec = pets.get(id);
  if (!rec) return;
  if (rec.wanderTimer) clearInterval(rec.wanderTimer);
  if (rec.stepTimer) clearInterval(rec.stepTimer);
  rec.wanderTimer = null;
  rec.stepTimer = null;
  rec.target = null;
}

function stopAllWander() {
  for (const id of pets.keys()) stopWander(id);
}

/** 창을 통째로 없앤다 (박스에서 뺐거나 크기가 바뀐 경우) */
function destroyPet(id) {
  const rec = pets.get(id);
  if (!rec) return;
  stopWander(id);
  if (!rec.win.isDestroyed()) rec.win.destroy();
  pets.delete(id);
}

/**
 * 띄울 목록과 실제 창을 맞춘다.
 *
 * 숨길 때 창을 없애지 않는다. 다시 만들려면 BrowserWindow 생성 + HTML 로드 +
 * 스프라이트 로드를 처음부터 다시 해야 해서 눈에 띄게 느리다.
 * 감췄다 보이는 것은 즉시 끝난다. 대신 배회는 멈춰 둔다.
 *
 * 목록에서 빠진 아이의 창은 없앤다 — 숨겨만 두면 박스에서 뺀 아이의 창이
 * 계속 메모리에 남는다.
 */
function syncPets() {
  const want = petTargets();
  petBusy = true;

  // 싸우는 중인 둘은 건드리지 않는다. 결투가 끝나면 이 함수가 다시 불려 정리한다
  const fighting = (id) => Boolean(duel && duel.ids.includes(id));
  for (const id of [...pets.keys()]) if (!want.includes(id) && !fighting(id)) destroyPet(id);

  want.forEach((id, nth) => {
    if (fighting(id)) return;
    let rec = pets.get(id);
    if (!rec || rec.win.isDestroyed()) {
      if (!save.petVisible) return; // 숨긴 상태면 만들지 않는다
      rec = createPet(id, nth);
    }
    if (save.petVisible) {
      if (!rec.wanderTimer) startWander(id); // 이미 걷는 중이면 그대로 — 띄우기 · 내리기를 누를 때마다 모두 멈칫하지 않게
      const was = rec.win.isVisible();
      rec.win.showInactive();
      if (!was) repaintPet(rec.win);
    } else {
      stopWander(id);
      rec.win.hide();
    }
  });

  fitPetWidths(); // 💎 결투가 끝난 뒤 등 — 메가가 바뀐 펫의 창 폭
  // 창 조작으로 생긴 blur가 도착할 시간을 준 뒤 푼다
  setTimeout(() => (petBusy = false), 250);
}

/**
 * 숨겨 두었던 투명 창을 다시 보이면 Windows 에서 내용이 안 그려진 빈 창으로 남을 때가 있다
 * (크기를 바꿀 때와 같은 문제 — fitPetWidths 참고). 보인 직후 한 번 더 그리게 하고 지금 모습을 다시 보낸다
 */
function repaintPet(w) {
  setTimeout(() => {
    if (w.isDestroyed()) return;
    w.webContents.invalidate();
    if (lastStats) push(w, lastStats);
  }, 80);
}

/** 지금 실제로 바탕화면에 떠 있는 아이들 — 숨겼으면 아무도 없다. 박스의 띄우기 · 내리기는 이것을 본다 */
const petsOnDesk = () => (save.petVisible ? petTargets() : []);

function togglePet(on) {
  save.petVisible = on === undefined ? !save.petVisible : on;
  writeSave();
  syncPets();

  /* 버튼 라벨 하나 바꾸자고 로그 103개를 다시 읽을 이유가 없다.
     마지막 결과에 표시 여부만 갈아 끼워 바로 밀어준다. */
  if (lastStats) {
    // 박스의 "바탕화면" 꼬리표 · 띄우기 단추(isPet)도 보이는지에 따라 바뀐다 — 그것만 다시 맞춘다
    const onDesk = new Set(petsOnDesk());
    lastStats = { ...lastStats, petVisible: save.petVisible, box: (lastStats.box || []).map((m) => ({ ...m, isPet: onDesk.has(m.id) })) };
    push(win, lastStats);
  } else {
    refresh(true);
  }
}

/**
 * 박스에서 이 아이를 띄우기 · 내리기 — 단추는 "지금 바탕화면에 보이는가"(petsOnDesk)를 보여 주고, 누르면 그 아이만 바뀐다.
 *  - 지금 보이는 그대로에서 시작한다. 아무도 안 골라 키우는 아이가 대신 떠 있을 때 다른 아이를 띄우면 키우는 아이도
 *    그대로 남는다(전에는 사라졌다). 숨겨 둔 상태에서 띄우면 그 아이만 뜬다(전에 골라 둔 아이들이 한꺼번에 튀어나왔다)
 *  - 마지막 한 마리를 내리면 펫을 숨긴다 — 비우기만 하면 petTargets 가 키우는 아이를 다시 띄워 "안 내려갔다"
 */
function togglePetMember(id) {
  if (!box.find(save.box, id)) return;
  const ids = new Set(petsOnDesk());
  if (ids.has(id)) ids.delete(id);
  else ids.add(id);
  save.petIds = [...ids];
  save.petVisible = save.petIds.length > 0; // 골랐으면 보이게(골랐는데 안 나타나면 고장으로 보인다), 다 내렸으면 숨긴다
  writeSave();
  syncPets();
  refresh(true);
}

/**
 * 박스 › 모두 띄우기 · 모두 내리기.
 *
 * 펫 한 마리가 창 하나(렌더러 프로세스 하나)라 박스가 크면 수십 개가 한꺼번에 뜬다.
 * 모두 띄우기는 PET_ALL_MAX 마리까지 — 키우는 아이 먼저, 나머지는 박스 순서대로.
 * 모두 내리기는 고른 걸 비우고 펫도 숨긴다. 비우기만 하면 petTargets 가 키우는 아이를 다시 띄운다
 */
const PET_ALL_MAX = 30;
function setAllPets(on) {
  if (on) {
    const a = box.active(save);
    const ids = [...new Set([...(a ? [a.id] : []), ...save.box.map((m) => m.id)])];
    save.petIds = ids.slice(0, PET_ALL_MAX);
    save.petVisible = true;
  } else {
    save.petIds = [];
    save.petVisible = false;
  }
  writeSave();
  syncPets();
  refresh(true);
  const n = save.petIds.length;
  return {
    ok: true,
    message: !on ? "바탕화면의 포켓몬을 모두 내렸습니다"
      : n < save.box.length ? `바탕화면에 ${n}마리를 띄웠습니다 — 한 번에 ${PET_ALL_MAX}마리까지(키우는 아이 먼저)`
      : `바탕화면에 ${n}마리를 모두 띄웠습니다`,
  };
}

function setWanderLevel(level) {
  save.wanderLevel = level;
  writeSave();
  for (const id of pets.keys()) startWander(id);
}

/* ---------------- 바탕화면 결투 ---------------- */

/**
 * 지금 바탕화면에서 싸우는 중인 판. null 이면 없다.
 *   ids   싸우는 두 아이
 *   temp  결투 때문에 잠깐 띄운 창 — 끝나면 다시 거둔다
 *
 * 싸우는 동안에는 syncPets 가 이 둘을 건드리면 안 된다. 띄울 목록(petTargets)에
 * 없는 아이를 데려왔으면 그대로 두면 결투 도중에 창이 사라진다.
 */
let duel = null;

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** 펫 창에 결투 장면 하나를 보낸다 */
function duelSend(id, msg) {
  const rec = pets.get(id);
  if (rec && !rec.win.isDestroyed()) rec.win.webContents.send("duel", msg);
}

/** 창이 다 뜰 때까지. 막 만든 창에 장면을 보내면 받을 사람이 없다 */
function whenLoaded(rec) {
  if (!rec.win.webContents.isLoading()) return Promise.resolve();
  return new Promise((r) => rec.win.webContents.once("did-finish-load", () => setTimeout(r, 300)));
}

/** 두 창을 나란히 세울 자리까지 걸어가게 한다. 순간이동하면 누가 누군지 놓친다 */
async function duelWalk(recs, to) {
  const from = recs.map((r) => {
    const p = r.win.getPosition();
    return { x: p[0], y: p[1] };
  });
  const N = 30;
  for (let k = 1; k <= N; k++) {
    const t = k / N;
    const e = 1 - Math.pow(1 - t, 2);
    recs.forEach((rec, i) => {
      if (rec.win.isDestroyed() || rec.dragging) return;
      const x = Math.round(from[i].x + (to[i].x - from[i].x) * e);
      const y = Math.round(from[i].y + (to[i].y - from[i].y) * e);
      rec.selfPos = movePet(rec.win, x, y) || { x, y };
    });
    await wait(16);
  }
}

const STAT_SHORT = { atk: "공격", def: "방어", spa: "특공", spd: "특방", spe: "스피드", acc: "명중", eva: "회피" };
const AIL_SHORT = { paralysis: "마비!", burn: "화상!", poison: "독!", sleep: "잠들었다", freeze: "얼었다!", confusion: "혼란!" };

/**
 * 로그 한 줄을 펫 머리 위에 띄울 짧은 말로. 창이 펫 크기만 해서 이름이 들어간
 * 문장은 다 안 들어간다. 못 줄이는 줄은 null — 띄우지 않는다.
 */
function duelSay(ev) {
  const t = ev.text || "";
  if (ev.ability) return { side: ev.side, text: "✨" + ev.ability, kind: "good" }; // 특성 — 이름만
  if (ev.eff > 1) return { side: ev.side, text: "효과가 굉장했다!", kind: "good" };
  if (ev.eff < 1) return { side: ev.side, text: "효과가 별로…", kind: "bad" };
  if (ev.stat) return { side: ev.side, text: STAT_SHORT[ev.stat] + " " + (ev.change > 0 ? "↑" : "↓").repeat(Math.min(3, Math.abs(ev.change))), kind: ev.change > 0 ? "up" : "down" };
  if (ev.status) return { side: ev.side, text: AIL_SHORT[ev.status] || "", kind: "bad" };
  if (/맞지 않았다/.test(t)) return { side: ev.side, text: "빗나갔다!", kind: "bad" };
  if (/효과가 없는/.test(t)) return { side: ev.side, text: "효과가 없다…", kind: "bad" };
  if (/급소/.test(t)) return { side: ev.side, text: "급소!", kind: "good" };
  if (/흡수/.test(t)) return { side: ev.side, text: "흡수", kind: "up" };
  if (/반동/.test(t)) return { side: ev.side, text: "반동!", kind: "bad" };
  if (/화상 데미지/.test(t)) return { side: ev.side, text: "화상", kind: "bad" };
  if (/독 데미지/.test(t)) return { side: ev.side, text: "독", kind: "bad" };
  if (/회복/.test(t)) return { side: ev.side, text: "회복!", kind: "up" };
  if (/잠들어/.test(t)) return { side: ev.side, text: "쿨쿨…", kind: "" };
  if (/풀이 죽어/.test(t)) return { side: ev.side, text: "풀이 죽었다", kind: "bad" };
  if (/몸이 저려/.test(t)) return { side: ev.side, text: "몸이 저리다!", kind: "bad" };
  if (/얼어붙어/.test(t)) return { side: ev.side, text: "꽁꽁", kind: "bad" };
  if (/자신을 공격/.test(t)) return { side: ev.side, text: "자기를 때렸다!", kind: "bad" };
  if (/아무 일도/.test(t)) return { side: ev.side, text: "…", kind: "" };
  if (/눈을 떴다|녹았다|풀렸다/.test(t)) return { side: ev.side, text: "회복!", kind: "up" };
  return null;
}

/**
 * 사건 목록을 두 창에 나눠 재생한다. send[i](msg) 가 i 쪽 창에 보낸다.
 * 펫끼리 결투와 야생 약하게 만들기가 같이 쓴다 — 받는 쪽이 펫 창이든 야생 창이든
 * 같은 duel.js 가 그린다.
 */
async function playDuel(send, r) {
  for (const ev of r.log) {
    if (ev.t === "move") {
      send[ev.side]({ t: "move", move: ev.move });
      await wait(ev.move.damageClass === "status" ? 1000 : 750);
    } else if (ev.t === "hp") {
      send[ev.side]({ t: "hp", hp: ev.hp, max: ev.max });
      const s = duelSay(ev);
      if (s) send[s.side]({ t: "say", text: s.text, kind: s.kind });
      await wait(500);
    } else if (ev.t === "faint") {
      send[ev.side]({ t: "faint" });
      await wait(900);
    } else if (ev.side >= 0) {
      if (ev.mega) {
        // 💎 메가진화 — 3D 그림으로 바꾸고 조금 크게
        const f = r.fighters[ev.side] || {};
        if (f.megaUrl) send[ev.side]({ t: "transform", url: f.megaUrl, mega: true });
        send[ev.side]({ t: "say", text: "메가진화!", kind: "up" });
        await wait(1200);
        continue;
      }
      if (ev.transform) {
        const p = ev.transform.mega
          ? await poke.spriteWithFallback({ dexId: ev.transform.dexId, isShiny: ev.transform.shiny }, CACHE, "3d").catch(() => null)
          : await poke.spriteWithFallback({ dexId: ev.transform.dexId, isShiny: ev.transform.shiny }, CACHE, "anim").catch(() => null);
        if (p) send[ev.side]({ t: "transform", url: pathToFileURL(p).href, mega: Boolean(ev.transform.mega) });
        send[ev.side]({ t: "say", text: "변신!", kind: "up" });
        await wait(900);
        continue;
      }
      if (ev.status !== undefined) send[ev.side]({ t: "status", status: ev.status && ev.status !== "unconfused" ? ev.status : null });
      const s = duelSay(ev);
      if (s && s.text) {
        send[s.side]({ t: "say", text: s.text, kind: s.kind });
        await wait(650);
      }
    }
  }
}

/**
 * 바탕화면에서 싸운다.
 *
 * 승패와 보상은 결투 탭과 똑같이 startBattle 이 정한다(하루 상한 포함).
 * 여기서는 그 사건 목록을 두 펫 창에 나눠 재생하기만 한다.
 */
async function desktopBattle(idA, idB, level) {
  if (duel) return { ok: false, reason: "이미 바탕화면에서 결투 중입니다" };
  const r = await startBattle(idA, idB, level);
  if (!r.ok) return r;
  const ids = [idA, idB];
  duel = { ids, temp: [] };
  if (win && !win.isDestroyed() && win.isVisible()) win.hide(); // 바탕화면이 보여야 한다

  try {
    petBusy = true;
    const recs = ids.map((id, n) => {
      let rec = pets.get(id);
      if (!rec || rec.win.isDestroyed()) {
        rec = createPet(id, n);
        duel.temp.push(id);
      }
      stopWander(id);
      rec.win.showInactive();
      return rec;
    });
    setTimeout(() => (petBusy = false), 250);
    await Promise.all(recs.map(whenLoaded));
    ids.forEach(stopWander); // 막 만든 창은 createPet 이 배회를 켜 둔다

    // 자리 — A 가 있던 화면에서, A 자리 근처에 나란히. 화면 밖으로 안 나가게 가둔다
    const w = petW();
    const gap = Math.round(w * 0.15);
    const [wa, wb] = recs.map(petWidth); // 💎 넓은 메가 창은 옆으로 넓다
    const pa = recs[0].win.getPosition();
    const area = screen.getDisplayNearestPoint({ x: pa[0], y: pa[1] }).workArea;
    const x0 = Math.min(Math.max(area.x, pa[0]), area.x + area.width - (wa + gap + wb));
    const y0 = Math.min(Math.max(area.y, pa[1]), area.y + area.height - w);
    const f = r.fighters;

    // 서로 마주 본다 — 왼쪽(A)이 뒤집혀 오른쪽을 본다
    ids.forEach((id, i) => duelSend(id, { t: "start", flip: i === 0, name: f[i].name, level: f[i].level, hp: f[i].hp, max: f[i].maxHp }));
    await duelWalk(recs, [{ x: x0, y: y0 }, { x: x0 + wa + gap, y: y0 }]);
    await wait(500);

    await playDuel(ids.map((id) => (m) => duelSend(id, m)), r);

    ids.forEach((id, i) => duelSend(id, { t: "end", result: r.winner == null ? "draw" : r.winner === i ? "win" : "lose" }));
    // 보상은 알림으로. 팝오버는 닫혀 있다
    if (save.notifyEnabled && Notification.isSupported()) {
      const who = r.winner == null ? "무승부" : f[r.winner].name + "의 승리!";
      const body = r.reward ? `${r.reward.name}(${r.reward.flavorName})을 얻었습니다` : r.winner != null && !r.rewardsLeft ? "오늘 받을 수 있는 보상은 다 받았습니다" : "";
      new Notification({ title: who, body, silent: true }).show();
    }
    await wait(3200);
    ids.forEach((id) => duelSend(id, { t: "clear" }));
  } catch (e) {
    console.error("[duel]", e.message);
    ids.forEach((id) => duelSend(id, { t: "clear" }));
  } finally {
    duel = null;
    // 잠깐 데려온 아이는 거두고, 원래 있던 아이는 다시 배회한다. 띄울 목록에 맞추는 게 그거다
    syncPets();
  }
  return r;
}

/* ---------------- 야생 포켓몬 ---------------- */

/**
 * 지금 나와 있는 야생 한 마리. null 이면 없다. 한 번에 한 마리만 나온다.
 *   win · ball  야생 창 · 몬스터볼 창
 *   pos         야생 창 자리 (매번 getPosition 을 부르지 않으려고 들고 있다)
 *   home        볼이 놓여 있는 자리. 빗나가면 여기로 돌아온다
 *   busy        볼이 날아가거나 흔들리는 중. 그동안은 걷지도, 볼을 잡지도 못한다
 */
let wildNow = null;
let wildTimer = null;

/** 이만큼 아무 입력이 없으면 자리를 비운 것으로 본다. 그때는 나오지 않고 미룬다 */
const WILD_AWAY_SEC = 300;
const BALL_W = 64;

/**
 * 볼. 보정은 원작 그대로다. 몬스터볼은 출현마다 공짜(wild.BALLS_PER_ENCOUNTER),
 * 슈퍼볼·하이퍼볼·마스터볼은 상점에서 사서 가방(save.balls)에 둔다.
 * 마스터볼은 무조건 잡힌다(wild.MASTER). 한 주에 1개만 산다.
 */
const BALLS = {
  poke: { name: "몬스터볼", mul: 1 },
  great: { name: "슈퍼볼", mul: 1.5 },
  ultra: { name: "하이퍼볼", mul: 2 },
  master: { name: "마스터볼", mul: wild.MASTER },
};
const BALL_ORDER = ["poke", "great", "ultra", "master"];

/** 지금 이 볼을 몇 개 던질 수 있나 */
function ballsLeft(W, key) {
  if (key === "poke") return W.balls;
  return ((save.balls || {})[key]) || 0;
}

/** 볼 창에 지금 고른 볼·남은 수·잡힐 확률을 알린다 */
function ballInfo() {
  const W = wildNow;
  if (!W) return;
  // alt — 지금 고른 것 말고 던질 수 있는 볼 종류 수. 있으면 볼 창이 ⇄ 를 단다(누르면 바뀐다는 걸 보이게)
  const alt = BALL_ORDER.filter((k) => k !== W.ballKey && ballsLeft(W, k) > 0).length;
  ballSend({ t: "set", key: W.ballKey, name: BALLS[W.ballKey].name, n: ballsLeft(W, W.ballKey), p: wildOdds(W), alt });
}

/**
 * 볼 창 우클릭 — 가진 볼을 모두 보이고 골라 쥔다. 누를 때마다 차례로 바뀌는 것만으로는
 * 마스터볼까지 몇 번 눌러야 하는지, 무엇을 가졌는지 알기 어렵다
 */
function ballMenu(sender) {
  const W = wildNow;
  if (!W || W.busy || W.fleeing || W.ball.isDestroyed() || sender !== W.ball.webContents) return;
  Menu.buildFromTemplate([
    { label: "던질 볼 고르기", enabled: false },
    { type: "separator" },
    ...BALL_ORDER.map((key) => {
      const n = ballsLeft(W, key);
      return {
        label: `${BALLS[key].name}  ×${n}${n > 0 ? `  — 잡힐 확률 ${Math.round(wildOdds(W, key) * 100)}%` : ""}`,
        type: "radio",
        checked: W.ballKey === key,
        enabled: n > 0,
        click: () => { if (wildNow === W && !W.busy && ballsLeft(W, key) > 0) { W.ballKey = key; ballInfo(); } },
      };
    }),
  ]).popup({ window: W.ball });
}

/**
 * 남은 볼이 있는 다음 종류로. 없으면 그대로.
 * auto(던진 볼이 떨어져 저절로 바꿀 때)면 마스터볼은 건너뛴다 — 다른 볼이 하나도 없을 때만.
 * 한 주에 하나뿐인 마스터볼을 아무 포켓몬에게나 모르고 던지지 않게, 마스터볼은 눌러서 고른다
 */
function nextBall(W, from = W.ballKey, auto = false) {
  const i = BALL_ORDER.indexOf(from);
  let master = null;
  for (let k = 1; k <= BALL_ORDER.length; k++) {
    const key = BALL_ORDER[(i + k) % BALL_ORDER.length];
    if (ballsLeft(W, key) <= 0) continue;
    if (auto && key === "master") { master = key; continue; }
    return key;
  }
  return master || from;
}

/** 오늘 더 나올 수 있는 횟수 */
function wildLeftToday() {
  const p = wild.PACE[save.wildLevel || "rare"];
  if (!p) return 0;
  if (save.wildDay !== todayKey()) return p.cap;
  return Math.max(0, p.cap - (save.wildCount || 0));
}

/** 다음 출현을 잡는다. ms 를 주면 그만큼 뒤에 다시 본다(미룰 때) */
function scheduleWild(ms) {
  clearTimeout(wildTimer);
  wildTimer = null;
  if (world.isDigimon) return; // 야생은 포켓몬 세계에만
  const d = ms ?? wild.nextDelay(save.wildLevel || "rare");
  if (d == null) return;
  wildTimer = setTimeout(tryWild, d);
}

function tryWild() {
  wildTimer = null;
  if (!wild.PACE[save.wildLevel || "rare"]) return;
  // 방해 금지 시간이면 끝난 뒤로 미룬다. 끝나자마자 튀어나오면 그것도 돌발이 아니라 알람이다
  const quiet = wild.quietEndsIn(new Date(), save.wildQuiet);
  if (quiet) return scheduleWild(quiet + Math.round((5 + Math.random() * 25) * 60_000));
  // 이미 나와 있거나 결투 중이거나 자리를 비웠으면 잠시 뒤에 다시 본다
  if (wildNow || duel || powerMonitor.getSystemIdleTime() > WILD_AWAY_SEC) return scheduleWild(10 * 60_000);
  // 오늘 몫을 다 썼으면 평소 간격 뒤에 다시 본다 — 날이 바뀌면 다시 찬다
  if (wildLeftToday()) spawnWild().catch((e) => console.error("[wild]", e.message));
  scheduleWild();
}

const wildSend = (msg) => wildNow && !wildNow.win.isDestroyed() && wildNow.win.webContents.send("wild", msg);
const ballSend = (msg) => wildNow && !wildNow.ball.isDestroyed() && wildNow.ball.webContents.send("ball", msg);

/** 펫 창과 같은 투명 창 */
function overlayWindow(file, width, height, x, y) {
  const w = new BrowserWindow({
    width, height, x, y,
    show: false, frame: false, transparent: true, hasShadow: false,
    resizable: false, skipTaskbar: true, alwaysOnTop: true,
    webPreferences: { preload: path.join(__dirname, "preload.js"), contextIsolation: true },
  });
  w.setAlwaysOnTop(true, "screen-saver");
  w.loadFile(path.join(__dirname, "..", "renderer", file));
  w.webContents.on("console-message", logConsole(file));
  return w;
}

const loaded = (w) => new Promise((r) => (w.webContents.isLoading() ? w.webContents.once("did-finish-load", r) : r()));

/** 야생 창을 걸어서 옮긴다. 걷는 중에 새로 걸으라고 하면 앞의 걸음은 멈춘다 */
async function walkWild(to, ms) {
  const W = wildNow;
  if (!W) return;
  const id = (W.walkId = (W.walkId || 0) + 1);
  const from = { ...W.pos };
  wildSend({ t: "face", dir: Math.sign(to.x - from.x) || 1 });
  const N = Math.max(1, Math.round(ms / 16));
  for (let k = 1; k <= N; k++) {
    if (wildNow !== W || W.walkId !== id || W.win.isDestroyed()) return;
    const t = k / N;
    W.pos = { x: Math.round(from.x + (to.x - from.x) * t), y: Math.round(from.y + (to.y - from.y) * t) };
    W.win.setBounds({ x: W.pos.x, y: W.pos.y, width: petW(), height: petW() });
    await wait(16);
  }
}

/** 볼 창을 옮긴다. 좌표는 볼의 왼쪽 위 */
function placeBall(x, y) {
  const W = wildNow;
  if (!W || W.ball.isDestroyed()) return;
  W.ballPos = { x: Math.round(x), y: Math.round(y) };
  W.ball.setBounds({ ...W.ballPos, width: BALL_W, height: BALL_W });
}

async function slideBall(to, ms) {
  const W = wildNow;
  if (!W) return;
  const from = { ...W.ballPos };
  const N = Math.max(1, Math.round(ms / 16));
  for (let k = 1; k <= N; k++) {
    if (wildNow !== W) return;
    const e = 1 - Math.pow(1 - k / N, 2);
    placeBall(from.x + (to.x - from.x) * e, from.y + (to.y - from.y) * e);
    await wait(16);
  }
}

/**
 * 한 마리 불러낸다. 자동 출현과 트레이 메뉴의 "부르기"가 같이 쓴다 —
 * 메뉴로 부른 것도 하루 몫에서 빠진다. 안 그러면 메뉴가 공짜 알 버튼이 된다.
 */
async function spawnWild() {
  if (wildNow) return { ok: false, reason: "이미 야생 포켓몬이 나와 있습니다" };
  if (!wildLeftToday()) return { ok: false, reason: "오늘은 더 나오지 않습니다" };
  if (save.wildDay !== todayKey()) { save.wildDay = todayKey(); save.wildCount = 0; }
  save.wildCount = (save.wildCount || 0) + 1;
  writeSave();

  const r = wild.roll(save.charm);
  // 첫 모습(니드런이면 니드런)으로 나온다. 잡으면 그 모습 그대로 박스에 들어간다
  const d = poke.describe(WILD_GROWN, r.line, poke.look(r));
  const sprite = await poke.spriteWithFallback(d, CACHE, "anim");
  const isNew = (save.maxStage[r.line] ?? -1) < 1; // 이 종을 만난 적이 없다 — 놓치기 아까운 아이

  // 커서가 있는 화면에 나온다. 보고 있는 화면이어야 알아챈다
  const area = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea;
  const w = petW();
  const fromLeft = Math.random() < 0.5;
  const y = Math.round(area.y + area.height * 0.3 + Math.random() * Math.max(0, area.height * 0.7 - w));
  const start = { x: fromLeft ? area.x - w : area.x + area.width, y };
  const spot = { x: Math.round(area.x + w + Math.random() * Math.max(0, area.width - 3 * w)), y };
  /*
   * 볼은 화면 아래 가운데에 둔다. 처음엔 오른쪽 아래였는데, 거기는 "나타났다!" 알림이
   * 몇 초 동안 덮는 자리다 — 알림을 보고 볼을 찾으면 볼이 알림 밑에 있었다.
   */
  const home = { x: Math.round(area.x + area.width / 2 - BALL_W / 2), y: area.y + area.height - BALL_W - 16 };

  wildNow = {
    ...r,
    rate: poke.rarityOf(r.line).captureRate,
    name: d.name,
    area,
    pos: { ...start },
    home,
    ballPos: { ...home },
    balls: wild.BALLS_PER_ENCOUNTER,
    ballKey: "poke",
    busy: false,
    win: overlayWindow("wild.html", w, w, start.x, start.y),
    ball: overlayWindow("ball.html", BALL_W, BALL_W, home.x, home.y),
  };
  const W = wildNow;
  await Promise.all([loaded(W.win), loaded(W.ball)]);
  if (wildNow !== W) return { ok: false };
  wildSend({ t: "init", url: sprite ? pathToFileURL(sprite).href : null, name: d.name, shiny: r.shiny, isNew });
  ballInfo();
  W.win.showInactive();
  W.ball.showInactive();

  if (save.notifyEnabled && Notification.isSupported()) {
    const L = poke.LINES[r.line] || {};
    new Notification({
      title: L.legendary && L.single
        ? `✨ ${L.mythical ? "환상" : "전설"}의 포켓몬 ${battle.josa(d.name, "이가")} 나타났다!`
        : `야생 ${r.shiny ? "★ " : ""}${battle.josa(d.name, "이가")} 나타났다!`,
      body: (L.legendary && L.single ? "아주 잡기 어렵습니다. 결투로 약하게 만들고 하이퍼볼을 쓰세요(마스터볼이면 반드시 잡힙니다). " : "") + (isNew ? "처음 보는 포켓몬입니다. " : "") + "화면 아래 몬스터볼을 잡고 던져 보세요" +
        (BALL_ORDER.some((k) => k !== "poke" && ballsLeft(W, k) > 0) ? ". 볼을 누르거나 우클릭하면 슈퍼볼 · 하이퍼볼 · 마스터볼로 바꿉니다" : ""),
      silent: false,
    }).show();
  }

  await walkWild(spot, 2600);
  // 가만히 있지 않는다. 가끔 자리를 옮겨서 던지는 맛이 있게
  W.wander = setInterval(() => {
    if (wildNow !== W || W.busy || Date.now() < (W.holdUntil || 0)) return;
    const nx = Math.min(Math.max(area.x, W.pos.x + Math.round((Math.random() - 0.5) * 260)), area.x + area.width - w);
    const ny = Math.min(Math.max(area.y, W.pos.y + Math.round((Math.random() - 0.5) * 120)), area.y + area.height - w);
    walkWild({ x: nx, y: ny }, 1400);
  }, 8000 + Math.random() * 4000);
  W.leave = setTimeout(() => wildFlee("떠나 버렸다…"), wild.STAY_MS);
  return { ok: true };
}

/** 끝. 창을 거두고 다음 출현을 기다린다 */
function endWild() {
  const W = wildNow;
  if (!W) return;
  clearInterval(W.wander);
  clearTimeout(W.leave);
  wildNow = null;
  for (const x of [W.win, W.ball]) if (!x.isDestroyed()) x.destroy();
}

/** 도망친다 — 가까운 화면 가장자리로 뛰어 나간다 */
async function wildFlee(text) {
  const W = wildNow;
  if (!W || W.fleeing) return;
  W.fleeing = W.busy = true;
  if (!W.ball.isDestroyed()) W.ball.hide();
  wildSend({ t: "gone", text });
  const w = petW();
  const left = W.pos.x + w / 2 < W.area.x + W.area.width / 2;
  await walkWild({ x: left ? W.area.x - w : W.area.x + W.area.width, y: W.pos.y }, 900);
  if (wildNow === W) endWild();
}

/**
 * 야생을 우클릭하면 — 쫓아내기. 볼에 들어가 흔들리는 중이나 결투 중(busy)에는 쫓아낼 수 없다.
 * 쫓아내도 오늘 나올 몫은 돌려주지 않는다 — 돌려주면 마음에 드는 아이가 나올 때까지 계속 쫓아낼 수 있다
 */
function wildMenu(sender) {
  const W = wildNow;
  if (!W || W.fleeing || W.win.isDestroyed() || sender !== W.win.webContents) return;
  const busy = W.busy;
  Menu.buildFromTemplate([
    { label: `${W.name}${W.shiny ? " ★" : ""}`, enabled: false },
    { type: "separator" },
    {
      label: busy ? "쫓아내기 (지금은 안 됩니다 — 결투 · 포획 중)" : "🏃 쫓아내기",
      enabled: !busy,
      click: () => { if (wildNow === W && !W.busy) wildFlee("훠이훠이! 달아났다…"); },
    },
  ]).popup({ window: W.win });
}

/**
 * 던졌다 — 겨눈 방향으로 날아가며 포물선을 그린다.
 *
 * 처음엔 놓는 순간의 속도에 중력만 얹었다. 손으로 휙 던지면 0.3초 만에 도착해서
 * 휘어질 틈이 없었고, 직선으로 쏘는 것처럼 보였다. 중력을 세게 하면 이번엔 공이
 * 겨눈 곳 아래로 떨어져 안 맞는다.
 *
 * 그래서 둘을 나눈다:
 *   바닥 길  겨눈 방향 그대로 곧게 간다. 맞았는지는 이 길로 판정한다 — 맞히기 난이도는 그대로
 *   높이     그 위에 포물선을 얹는다. 겨눈 선이 야생 근처를 지나면 야생 자리에서 내려앉도록,
 *            아니면 적당한 거리에서 내려앉도록 높이를 정한다
 * 속도는 조금 줄여서(0.75배, 최대 프레임당 30px) 날아가는 게 눈에 보이게 한다.
 */
async function flyBall(vx, vy) {
  const W = wildNow;
  if (!W) return;
  const MAX = 30;
  vx *= 0.75;
  vy *= 0.75;
  let sp = Math.hypot(vx, vy);
  if (sp > MAX) { vx = (vx / sp) * MAX; vy = (vy / sp) * MAX; sp = MAX; }
  if (ballsLeft(W, W.ballKey) <= 0) {
    // 고른 볼이 없다 — 던지지 않고 제자리로
    slideBall(W.home, 300).then(() => wildNow === W && ballSend({ t: "land" }));
    return;
  }
  W.busy = true;
  W.thrown = W.ballKey;
  ballSend({ t: "fly" });
  let x = W.ballPos.x;
  let y = W.ballPos.y;
  const w = petW();
  const a = W.area;

  // 야생 위에 바로 놓았으면 그대로 맞은 걸로 친다 — 포물선으로 머리 위를 넘겨 버리면 억울하다
  {
    const cx = x + BALL_W / 2;
    const cy = y + BALL_W / 2;
    const m = w * 0.18;
    if (!W.fleeing && cx > W.pos.x + m && cx < W.pos.x + w - m && cy > W.pos.y + m && cy < W.pos.y + w - m * 0.3) return hitWild();
  }

  // 겨눈 선 위에서 야생까지의 거리 — 선이 야생 근처를 지나면 거기서 내려앉는다
  const ux = vx / sp;
  const uy = vy / sp;
  const dx = W.pos.x + w / 2 - (x + BALL_W / 2);
  const dy = W.pos.y + w / 2 - (y + BALL_W / 2);
  const along = dx * ux + dy * uy;
  const off = Math.abs(dx * uy - dy * ux);
  const D = along > 0 && off < w ? along : Math.max(320, sp * 28);
  const H = Math.min(180, Math.max(50, D * 0.35)); // 멀리 던질수록 높이 뜬다
  let d = 0;

  // 맞았나 — 공 가운데가 야생 창 안쪽(가장자리 18%를 뺀)에 들어왔나
  const inWild = (cx, cy) => {
    const m = w * 0.18;
    return !W.fleeing && cx > W.pos.x + m && cx < W.pos.x + w - m && cy > W.pos.y + m && cy < W.pos.y + w - m * 0.3;
  };

  // 1) 포물선 — 겨눈 지점까지
  let h = 0;
  while (d < D) {
    if (wildNow !== W) return;
    x += vx;
    y += vy;
    d += sp;
    const t = Math.min(1, d / D);
    h = 4 * H * t * (1 - t);
    placeBall(x, y - h);
    // 아직 높이 떠 있을 때(올라가는 중)는 머리 위로 넘어간다
    if (h < H * 0.45 && t > 0.5 && inWild(x + BALL_W / 2, y + BALL_W / 2)) return hitWild();
    if (x + BALL_W / 2 < a.x - BALL_W || x + BALL_W / 2 > a.x + a.width + BALL_W || y - h < a.y - BALL_W * 3) break;
    await wait(16);
  }

  /*
   * 2) 빗나갔다 — 그대로 떨어진다. 처음엔 겨눈 지점에 "착지"시켜 굴렸는데, 허공에서
   * 보이지 않는 바닥에 걸려 튕기는 것처럼 보였다. 화면 바닥(작업표시줄 윗선)까지
   * 중력으로 떨어져 통통 튀다가 사라진다. 떨어지다 야생 몸에 닿으면 그것도 맞은 거다.
   */
  const floor = a.y + a.height - BALL_W;
  let py = y - h;
  let fvx = vx;
  let fvy = vy + (4 * H * sp) / D; // 포물선이 내려오던 빠르기를 그대로 잇는다
  const G = 0.9;
  let bounces = 0;
  for (let f = 0; f < 240; f++) {
    if (wildNow !== W) return;
    x += fvx;
    py += fvy;
    fvy += G;
    if (py >= floor) {
      py = floor;
      fvy = -fvy * 0.45; // 튈 때마다 낮아진다
      fvx *= 0.7;
      bounces++;
      if (bounces >= 3 || Math.abs(fvy) < 2.5) { placeBall(x, py); break; }
    }
    placeBall(x, py);
    if (bounces === 0 && inWild(x + BALL_W / 2, py + BALL_W / 2)) return hitWild();
    if (x + BALL_W / 2 < a.x - BALL_W || x + BALL_W / 2 > a.x + a.width + BALL_W) break; // 화면 밖으로 굴러 나갔다
    await wait(16);
  }

  // 3) 스르르 사라졌다가 제자리에 다시 나타난다. 볼은 잃지 않는다 —
  //    던지는 솜씨로 볼을 잃으면 마우스가 서툰 사람만 손해다
  ballSend({ t: "vanish" });
  await wait(450);
  if (wildNow !== W) return;
  placeBall(W.home.x, W.home.y);
  ballSend({ t: "land" });
  W.busy = false;
}

/** 맞았다 — 빨려 들어가고, 떨어지고, 세 번 흔들린다 */
async function hitWild() {
  const W = wildNow;
  const w = petW();
  ballSend({ t: "hit" });
  placeBall(W.pos.x + w / 2 - BALL_W / 2, W.pos.y + w * 0.3);
  wildSend({ t: "absorb" });
  await wait(600);
  await slideBall({ x: W.pos.x + w / 2 - BALL_W / 2, y: W.pos.y + w - BALL_W }, 260);
  await wait(400);

  const st = W.state || {};
  const res = wild.throwBall(W.rate, BALLS[W.thrown].mul, st.hp ?? 1, CATCH_STATUS[st.status] || 1);
  /*
   * 흔들림. 원작처럼 "흔들 — 멈칫 — 흔들 — 멈칫" 리듬을 준다. 흔들림 자체는 0.7초,
   * 그 뒤 잠깐 멈춰 있어야 몇 번째인지 셀 수 있다. 다 버티면 한 번 더 멈췄다가 딸깍.
   */
  for (let i = 0; i < res.shakes; i++) {
    if (wildNow !== W) return;
    ballSend({ t: "shake" });
    await wait(1250);
  }
  if (res.caught) await wait(300);
  if (wildNow !== W) return;
  if (W.thrown === "poke") W.balls -= 1;
  else { save.balls[W.thrown] = Math.max(0, (save.balls[W.thrown] || 0) - 1); writeSave(); }

  if (res.caught) {
    ballSend({ t: "caught" });
    catchWild(W);
    await wait(1800);
    if (wildNow === W) endWild();
    return;
  }

  // 튀어나왔다
  ballSend({ t: "open" });
  wildSend({ t: "out", text: res.shakes === 2 ? "아깝다! 조금만 더…" : "튀어나왔다!" });
  await wait(900);
  if (wildNow !== W) return;
  if (!BALL_ORDER.some((k) => ballsLeft(W, k) > 0)) return wildFlee("볼이 다 떨어졌다… 도망쳤다");
  if (Math.random() < wild.fleeChance(W.rate)) return wildFlee("도망쳐 버렸다!");
  if (ballsLeft(W, W.ballKey) <= 0) W.ballKey = nextBall(W, W.ballKey, true);
  ballInfo();
  await slideBall(W.home, 400);
  if (wildNow !== W) return;
  ballSend({ t: "land" });
  W.busy = false;
}

/**
 * 상태이상 포획 보정 (5세대). 잠듦·얼음 2.5배, 마비·화상·독 1.5배.
 * 혼란은 주요 상태이상이 아니라 보정이 없다.
 */
const CATCH_STATUS = { sleep: 2.5, freeze: 2.5, paralysis: 1.5, burn: 1.5, poison: 1.5 };

/** 지금 던지면 얼마나 잡히나 — 볼 창에 보여 준다 */
function wildOdds(W, ballKey = W.ballKey || "poke") {
  const st = W.state || {};
  return wild.odds(W.rate, BALLS[ballKey].mul, st.hp ?? 1, CATCH_STATUS[st.status] || 1).total;
}

/**
 * 내 펫으로 약하게 만든다 — 바탕화면에서 펫을 끌어 야생 위에 놓으면 시작한다.
 *
 * 원작의 핵심이다. 체력이 가득이면 a = 포획률 × 볼 / 3 이지만, 빨간 체력이면
 * 거의 세 배가 된다. 잠들게 하거나 마비시키면 더 잘 잡힌다.
 *
 * 펫은 야생 체력이 40% 아래로 떨어지면 공격을 멈춘다. 쓰러뜨릴 것 같은 기술은
 * 웬만하면 안 고르고 상태이상 기술을 즐겨 쓴다(battle.js gentle). 그래도 급소로
 * 넘칠 수 있다 — 쓰러지면 잡을 수 없다. 그 긴장이 재미다.
 *
 * 둘 다 Lv.50 이다. 야생은 레벨이 없다(첫 모습으로 나온다). 깎인 체력과
 * 상태이상은 야생이 들고 있다가 다음 결투와 포획에 그대로 쓴다.
 */
async function wildBattle(petId) {
  const W = wildNow;
  const pm = box.find(save.box, petId);
  const rec = pets.get(petId);
  if (!W || W.busy || W.fleeing || duel || !pm || !rec) return false;
  const grown = box.effOf(pm, growthSpeed());
  if (!poke.stageFor(grown)) return false; // 알은 못 싸운다

  W.busy = true;
  W.walkId = (W.walkId || 0) + 1; // 걷던 걸음을 멈춘다
  // 야생의 개체값·성격은 처음 싸울 때 정해 두고 계속 쓴다 — 잡으면 이 아이가 박스에 들어간다
  W.mon = W.mon || box.make(W.line, W.nature, W.shiny);
  const pf = megaFormOf(pm, grown); // 💎 마스터 펫은 늘 메가진화해 있다(펫 창 그림도 메가) — 에너지 없이
  const r = battle.run(box.withLv(pm, growthSpeed()), grown, W.mon, WILD_GROWN, Math.random, {
    level: 50,
    gentle: 0,
    mega: [pf && megaPerm(grown, pm.line) ? { form: pf, pre: true } : null, null],
    init: [null, W.state || null],
    stop: (F) => F[1].hp <= F[1].maxHp * 0.4,
  });
  if (!r) { W.busy = false; return false; }

  duel = { ids: [petId], temp: [] }; // 싸우는 동안 syncPets 가 이 펫을 건드리지 않게
  try {
    stopWander(petId);
    const w = petW();
    const wp = petWidth(rec); // 💎 내 펫 창은 넓은 메가면 옆으로 넓다(야생 창은 늘 정사각형)
    const gap = Math.round(w * 0.1);
    // 야생 옆에 선다. 왼쪽에 자리가 없으면 오른쪽에
    const left = W.pos.x - wp - gap >= W.area.x;
    const to = { x: left ? W.pos.x - wp - gap : W.pos.x + w + gap, y: W.pos.y };
    const f = r.fighters;
    const wildDuel = (m) => !W.win.isDestroyed() && W.win.webContents.send("duel", m);
    duelSend(petId, { t: "start", flip: left, name: f[0].name, level: f[0].level, hp: f[0].hp, max: f[0].maxHp });
    wildDuel({ t: "start", flip: !left, name: "야생 " + f[1].name, level: f[1].level, hp: f[1].hp, max: f[1].maxHp });
    await duelWalk([rec], [to]);
    await wait(400);

    await playDuel([(m) => duelSend(petId, m), wildDuel], r);

    const e = r.end[1];
    if (e.hp <= 0) {
      // 쓰러뜨렸다 — 잡을 수 없다
      duelSend(petId, { t: "end", result: "win" });
      await wait(1200);
      duelSend(petId, { t: "clear" });
      W.busy = false;
      wildFlee("쓰러져서 잡을 수 없다…");
      return true;
    }
    W.state = { hp: e.hp / e.max, status: e.status };
    duelSend(petId, { t: "end", result: r.end[0].hp <= 0 ? "lose" : "stay" });
    if (r.end[0].hp > 0) duelSend(petId, { t: "say", text: "지금 던져!", kind: "win" });
    wildDuel({ t: "end", result: "stay" });
    ballInfo(); // 깎인 만큼 잡힐 확률이 올랐다
    await wait(2200);
    duelSend(petId, { t: "clear" });
  } catch (err) {
    console.error("[wild-battle]", err.message);
    duelSend(petId, { t: "clear" });
  } finally {
    duel = null;
    syncPets();
    if (wildNow === W && !W.fleeing) W.busy = false;
  }
  return true;
}

/** 야생의 성장량 — 첫 모습(알 다음 칸). 레벨은 1이지만 결투는 Lv.50 으로 맞춰 싸운다 */
const WILD_GROWN = poke.STAGES[1].at;

/** 잡았다 — 박스에 넣는다. 나온 모습(첫 모습) 그대로다 */
function catchWild(W) {
  // 싸워 본 아이면 그때 정해진 개체값·성격 그대로 들어간다
  const m = W.mon || box.make(W.line, W.nature, W.shiny);
  const st = poke.stageFor(WILD_GROWN);
  m.fed = WILD_GROWN;
  m.maxStage = st;
  m.wild = true; // 알이 아니라 바탕화면에서 잡은 아이
  save.box.push(m);
  if (!save.seen.includes(W.line)) save.seen.push(W.line);
  save.maxStage[W.line] = Math.max(save.maxStage[W.line] ?? -1, st);
  writeSave();
  refresh(true);
  pushDex();
  if (save.notifyEnabled && Notification.isSupported()) {
    new Notification({ title: `${W.shiny ? "★ " : ""}${battle.josa(W.name, "을를")} 잡았다!`, body: "박스에 들어갔습니다", silent: true }).show();
  }
}

/* ---------------- 앱 ---------------- */

function buildMenu() {
  const lvl = (label, key) => ({
    label,
    type: "radio",
    checked: save.wanderLevel === key,
    click: () => setWanderLevel(key),
  });
  return Menu.buildFromTemplate([
    ...(updateInfo
      ? [canAutoUpdate()
          ? { label: updateDl ? `⬇ 새 버전 ${updateInfo.version} 받는 중…` : `⬇ 새 버전 ${updateInfo.version}로 업데이트`, enabled: !updateDl, click: () => installUpdate() }
          : { label: `🆕 새 버전 ${updateInfo.version} 받기`, click: openUpdate }]
      : [{ label: `🔄 새 버전 확인 (지금 v${CUR_VERSION})`, enabled: !updateBusy, click: () => checkUpdateNow({ tell: true }).catch((e) => console.error("[update]", e.message)) }]),
    { type: "separator" },
    { label: save.petVisible ? "펫 숨기기" : "바탕화면에 펫 띄우기", click: () => togglePet() },
    {
      label: "펫 움직임",
      submenu: [lvl("가만히 있기", "off"), lvl("가끔 (기본)", "rare"), lvl("자주", "often")],
    },
    { type: "separator" },
    {
      // 기다리지 않고 바로 불러낸다. 오늘 몫에서 빠진다
      label: wildNow
        ? "🌿 야생 포켓몬이 나와 있습니다"
        : "🌿 야생 포켓몬 부르기 (" + (wild.inQuiet(new Date(), save.wildQuiet) ? "방해 금지 중 · " : "") + "오늘 " + wildLeftToday() + "번 남음)",
      enabled: !wildNow && !duel && wildLeftToday() > 0,
      click: () => spawnWild().catch((e) => console.error("[wild]", e.message)),
    },
    { label: `${CUR.icon} 상점 (${CUR.name} ${candy().left})`, click: openShop },
    { label: "📖 도감 열기", click: openDex },
    { label: "⚙️ 설정", click: openSettings },
    ...worldMenu(),
    { label: "새로고침", click: () => refresh(true) },
    { type: "separator" },
    { label: "종료", click: () => app.quit() },
  ]);
}

/**
 * 한 벌만 뜨게 한다.
 *
 * 이게 없어서 실행할 때마다 완전히 독립된 앱이 하나씩 더 떴다. 각자
 * 트레이 아이콘과 각자의 메모리 상태를 갖고, 같은 save.json 에 서로
 * 덮어썼다. 설치 중에 세이브를 못 읽고 뜬 인스턴스가 계속 살아남아
 * 화면에는 없던 포켓몬이, 파일에는 원래 박스가 있는 상태가 됐다.
 *
 * 트레이 앱은 창을 닫아도 살아 있으니 "이미 떠 있나"를 사용자가 알기
 * 어렵다. 두 번째 실행은 조용히 죽고 원래 창을 띄워 준다.
 */
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", () => {
    // 또 눌렀다는 건 보고 싶다는 뜻이다
    if (win && !win.isDestroyed()) showNearTray();
  });

app.whenReady().then(async () => {
  loadSave();
  // 처음 깐 사람에게는 새 소식 점을 붙이지 않는다 — 바뀐 걸 알려 줄 이전 버전이 없다
  if (!hadSave) save.newsSeen = app.getVersion();
  if (twoStageGrads.length && Notification.isSupported()) {
    // 9억 마스터 — 이미 넘긴 2단 진화 아이들이 한꺼번에 졸업했다
    const names = twoStageGrads.slice(0, 3).join(" · ") + (twoStageGrads.length > 3 ? ` 외 ${twoStageGrads.length - 3}마리` : "");
    setTimeout(() => {
      try {
        new Notification({ title: `🎓 ${twoStageGrads.length}마리 졸업`, body: `${names} — 2단 진화는 이제 9억이면 마스터입니다. 사탕 +${twoStageGrads.length * 5}`, silent: false }).show();
      } catch {}
    }, 4000);
  }

  /*
   * 첫 알도, 0.1.x 세이브를 옮기는 것도 buildStats 에서 한다.
   * 둘 다 "지금 누적 토큰이 얼마인가"를 알아야 하는데 그건 로그를
   * 읽어봐야 나온다. 여기서 미리 하면 스캔을 두 번 하게 된다.
   */

  // Windows 트레이는 빈 아이콘을 받으면 아무것도 표시하지 않는다.
  tray = new Tray(getLogo() ?? nativeImage.createEmpty());
  tray.setToolTip("PokeTokenBar — 불러오는 중…");

  createWindow();
  /*
   * 새 버전 — 켜고 조금 뒤(로그 읽기와 겹치지 않게) 한 번, 그 뒤 6시간마다.
   * setInterval(6시간)은 절전 동안 멈춰서 몇 시간씩 밀렸다. 30분마다 벽시계로 "6시간 지났나"를 본다.
   * 절전에서 깨면(네트워크가 붙을 시간을 두고) 마지막 확인에서 1시간 넘었으면 바로 본다.
   */
  setTimeout(() => maybeCheckUpdate(0), 15_000);
  setTimeout(updateAftermath, 5000); // ⬇ 업데이트 뒤 — 다 깔렸나
  setInterval(() => maybeCheckUpdate(UPDATE_EVERY_MS), UPDATE_TICK_MS);
  const onWake = () => setTimeout(() => maybeCheckUpdate(UPDATE_WAKE_GAP_MS), 30_000);
  powerMonitor.on("resume", onWake);
  powerMonitor.on("unlock-screen", onWake);
  tray.on("click", () => (win.isVisible() ? win.hide() : showNearTray()));
  registerHotkey(); // ⌨️ 어디서든 팝오버 — 기본 Ctrl + Alt + P
  app.on("will-quit", () => globalShortcut.unregisterAll());
  tray.on("right-click", () => tray.popUpContextMenu(buildMenu()));

  // on 핸들러는 event 객체를 첫 인자로 넘긴다. 그대로 두면 force=truthy가 된다.
  ipcMain.on("request-stats", () => refresh());
  // 사용자가 직접 부르는 갱신은 3초 창을 건너뛰고 디스크를 다시 읽는다
  ipcMain.on("refresh-now", () => refresh(true));
  /**
   * 한도 보정 — 퍼센트를 받아 한도를 역산한다.
   *
   * 사용자가 넣을 수 있는 건 토큰 수가 아니라 퍼센트다. Claude는
   * 토큰 단위 한도를 공개하지 않고 /usage 도 %만 보여준다.
   * 그런데 쓴 양은 우리가 정확히 알고 있으니 분모를 되돌릴 수 있다:
   *
   *   한도 = 쓴 양 / (퍼센트 / 100)
   *
   * 한 번 맞춰 두면 그 뒤로는 계속 막대가 나온다.
   */
  ipcMain.handle("calibrate-limit", (_e, { src, win: w, percent }) => {
    const pct = Number(percent);
    if (!Number.isFinite(pct) || pct < 1 || pct > 100) {
      return { ok: false, error: "1에서 100 사이로 넣어 주세요." };
    }
    const p = lastStats && lastStats.limits && (lastStats.limits.perSource || {})[src];
    if (!p) return { ok: false, error: "아직 사용 기록을 읽지 못했습니다." };

    const used = w === "block" ? (p.block && p.block.used) || 0 : p.week || 0;
    if (!used) {
      // 쓴 게 0이면 분자가 0이라 역산이 안 된다. 조용히 이상한 값을 넣지 않는다.
      return { ok: false, error: "이 구간에 쓴 기록이 없어 역산할 수 없습니다." };
    }
    const limit = Math.round(used / (pct / 100));
    save.limits = save.limits || {};
    save.limits[src] = { ...(save.limits[src] || {}), [w]: limit };
    writeSave();
    refresh(true);
    pushSettings();
    return { ok: true, limit, used };
  });
  ipcMain.on("quit", () => app.quit());
  ipcMain.on("hide-popover", () => win && !win.isDestroyed() && win.hide());
  ipcMain.on("toggle-pet", () => togglePet());
  ipcMain.on("open-shop", openShop);
  ipcMain.on("request-shop", () => pushShop());
  ipcMain.handle("buy", (_e, id) => buy(id));
  // 🔄 폼 체인지 — 폼 바꾸기 · 🧬 큐레무 합체 · 분리
  ipcMain.handle("form-set", (_e, id, key) => formSet(String(id || ""), String(key || "")));
  ipcMain.handle("form-fuse", (_e, id, partnerId) => formFuse(String(id || ""), String(partnerId || "")));
  ipcMain.handle("form-split", (_e, id) => formSplit(String(id || "")));
  ipcMain.on("open-dex", openDex);
  ipcMain.on("request-dex", () => pushDex());
  /** 박스: 키우는 아이 바꾸기 */
  ipcMain.on("set-active", (_e, id) => {
    if (!box.find(save.box, id)) return; // 렌더러가 보낸 값을 그대로 믿지 않는다
    save.activeId = id;
    writeSave();
    refresh(true);
    pushDex();
  });

  /** 박스: 바탕화면에 띄울지 토글 */
  ipcMain.on("toggle-pet-member", (_e, id) => togglePetMember(id));
  ipcMain.handle("pet-all", (_e, on) => setAllPets(Boolean(on)));

  /** 박스: 놓아주기 */
  ipcMain.handle("battle", (_e, { a, b, level } = {}) => startBattle(a, b, level));
  // 바탕화면 결투는 재생이 끝난 뒤에 돌아온다. 그때 탭이 로그를 채운다
  ipcMain.handle("battle-desktop", (_e, { a, b, level } = {}) => desktopBattle(a, b, level));

  /*
   * 몬스터볼 끌기. 펫 드래그처럼 화면 좌표만 받고 창은 여기서 옮긴다.
   * 놓는 순간의 속도는 마지막 100ms 동안 움직인 거리로 잰다 — 마지막 한 칸만
   * 보면 손을 떼며 멈칫한 것까지 속도가 되어 볼이 툭 떨어진다.
   */
  ipcMain.handle("wild-spawn", () => spawnWild());
  ipcMain.on("wild-menu", (e) => wildMenu(e.sender));
  ipcMain.on("ball-menu", (e) => ballMenu(e.sender));
  const okPt = (p) => p && Number.isFinite(p.x) && Number.isFinite(p.y);
  ipcMain.on("ball-drag-start", (_e, p) => {
    const W = wildNow;
    if (!W || W.busy || !okPt(p)) return;
    W.drag = [{ ...p, t: Date.now() }];
    // 볼을 잡으면 야생이 멈칫 선다. 걷는 중에 던지면 날아가는 사이 자리를 옮겨서
    // 겨눈 곳에 떨어진 볼이 빗나갔다 — 원작에서도 던질 때 상대는 서 있다
    W.walkId = (W.walkId || 0) + 1;
    W.holdUntil = Date.now() + 4000;
  });
  ipcMain.on("ball-drag", (_e, p) => {
    const W = wildNow;
    if (!W || !W.drag || !okPt(p)) return;
    W.drag.push({ ...p, t: Date.now() });
    if (W.drag.length > 12) W.drag.shift();
    placeBall(p.x - BALL_W / 2, p.y - BALL_W / 2);
  });
  // 끌지 않고 누르기만 하면 볼 종류를 바꾼다
  ipcMain.on("ball-click", () => {
    const W = wildNow;
    if (!W || W.busy) return;
    W.drag = null;
    W.ballKey = nextBall(W);
    ballInfo();
    slideBall(W.home, 1);
  });
  ipcMain.on("ball-drag-end", (_e, p) => {
    const W = wildNow;
    if (!W || !W.drag) return;
    const hist = W.drag;
    W.drag = null;
    if (okPt(p)) hist.push({ ...p, t: Date.now() });
    const last = hist[hist.length - 1];
    const first = hist.find((h) => last.t - h.t <= 100) || hist[0];
    const dt = Math.max(1, last.t - first.t);
    const vx = ((last.x - first.x) / dt) * 16;
    const vy = ((last.y - first.y) / dt) * 16;
    // 거의 안 움직였으면 던진 게 아니라 내려놓은 것이다 — 제자리로
    if (Math.hypot(vx, vy) < 4) {
      slideBall(W.home, 300).then(() => wildNow === W && ballSend({ t: "land" }));
      return;
    }
    flyBall(vx, vy);
  });
  ipcMain.handle("guild-create", (_e, a) => guildCreate(a));
  ipcMain.handle("guild-join", (_e, a) => guildJoin(a));
  ipcMain.handle("guild-leave", () => guildLeave());
  ipcMain.handle("guild-switch", (_e, code) => guildSwitch(String(code || ""))); // 🏰 여러 길드
  ipcMain.handle("guild-kick", (_e, id) => guildKick(String(id || "")));
  ipcMain.handle("guild-view", () => guildView());
  ipcMain.handle("guild-share", (_e, on) => guildShare(on));
  ipcMain.handle("guild-rep", (_e, id) => guildRep(id));
  ipcMain.handle("guild-rename", (_e, trainer) => guildRename(trainer));
  ipcMain.handle("guild-list", () => guildList());
  ipcMain.handle("guild-rank", () => guildRank());
  ipcMain.handle("guild-listing", (_e, a) => guildListing(a));
  ipcMain.handle("hall-donate", (_e, a) => hallDonate(a));
  ipcMain.handle("hall-theme", (_e, theme) => hallTheme(theme));
  ipcMain.handle("hall-mark", (_e, mark) => hallMark(mark));
  // 코인 지갑 · 상점에 팔기 · 길드 몰
  ipcMain.handle("wallet-info", () => walletInfo());
  ipcMain.handle("wallet-checkin", () => walletCheckin());
  ipcMain.handle("quiz-open", () => quizOpen());
  ipcMain.handle("quiz-shield", (_e, use) => quizShieldUse(Boolean(use))); // 🛡 틀린 뒤 방어권 쓰기 · 그만하기
  ipcMain.handle("quiz-shield-buy", () => quizShieldBuy()); // 🛡 방어권 사기
  ipcMain.handle("quiz-answer", (_e, i) => quizAnswer(i));
  ipcMain.handle("quiz-stop", () => quizStop());
  ipcMain.handle("quiz-day", (_e, day) => { // 🌱 잔디에서 고른 지난 날
    const d = quiz.dayView(save, todayKey(), day);
    return d ? { ok: true, day: d } : { ok: false, reason: "볼 수 없는 날입니다" };
  });
  ipcMain.handle("wallet-exchange", (_e, n) => walletExchange(n));
  ipcMain.handle("wallet-buy-candy", (_e, n) => walletBuyCandy(n));
  ipcMain.handle("shop-sell", (_e, id) => shopSell(String(id || "")));
  ipcMain.handle("market-view", () => marketView());
  ipcMain.handle("market-list", (_e, a) => marketList(a || {}));
  ipcMain.handle("market-buy", (_e, id) => marketBuy(String(id || "")));
  ipcMain.handle("market-cancel", (_e, id) => marketCancel(String(id || "")));
  ipcMain.handle("guild-battle", (_e, id) => guildBattle(String(id || "")));
  ipcMain.handle("couple-create", (_e, a) => coupleCreate(a || {}));
  ipcMain.handle("couple-accept", (_e, a) => coupleAccept(a || {}));
  ipcMain.handle("couple-view", () => coupleView());
  ipcMain.handle("couple-leave", () => coupleLeave());
  ipcMain.handle("couple-nick", (_e, nick) => coupleNick(nick));
  ipcMain.handle("couple-battle", () => coupleBattle());
  ipcMain.handle("raid-attack", (_e, id) => raidAttack(id));
  ipcMain.handle("raid-next", (_e, id) => raidNext(id));
  ipcMain.handle("raid-view", () => raidView());
  ipcMain.handle("raid-shards", () => raidShards());
  ipcMain.handle("raid-redeem", (_e, line) => raidRedeem(line));
  ipcMain.handle("raid-swap", (_e, a) => raidSwap(a || {}));
  ipcMain.handle("room-buy", (_e, { kind, id } = {}) => roomBuy(kind, id));
  ipcMain.handle("room-coins", () => roomCoins());
  ipcMain.handle("room-grads", () => roomGrads());
  ipcMain.handle("statue-image", (_e, dexId, shiny) => statueImage(dexId, shiny));
  ipcMain.handle("room-set", (_e, patch) => roomSet(patch || {}));
  ipcMain.handle("avatar-set", (_e, patch) => avatarSet(patch || {}));
  ipcMain.handle("set-moves", (_e, id, ids) => setMoves(id, ids));
  ipcMain.handle("forget-move", (_e, id, moveId) => forgetMove(id, moveId));
  ipcMain.handle("restore-moves", (_e, id) => restoreMoves(id));
  ipcMain.handle("enhance", (_e, id, mat) => enhanceMon(id, mat)); // ✨ 강화
  ipcMain.handle("enhance-mats", (_e, id) => enhanceMats(id));
  ipcMain.handle("ab-capsule", (_e, id) => useCapsule(id)); // 💊 특성캡슐
  ipcMain.handle("toggle-stone", (_e, id, item) => toggleStone(id, item === "shade" || mega.isStone(item) ? item : "everstone"));
  ipcMain.handle("mega-toggle", (_e, on) => megaToggle(on));
  ipcMain.handle("feed-berry", (_e, { id, key } = {}) => feedBerry(id, key));
  ipcMain.handle("friend-register", (_e, { id, trainer } = {}) => friendRegister(id, trainer));
  ipcMain.handle("friend-inspect", (_e, code) => friendInspect(code));
  ipcMain.handle("friend-battle", (_e, code) => friendBattle(code));
  // 실시간 배틀 — 고른 아이로 코드를 만들고(방 안에서 바꿔도 된다), 그 코드로 싸운다
  ipcMain.handle("live-team", (_e, id) => liveRegister(id));
  ipcMain.handle("live-battle", (_e, code) => friendBattle(code, { live: true }));
  ipcMain.handle("gym-list", () => gymList());
  ipcMain.handle("gym-challenge", (_e, id, ids) => gymChallenge(id, ids));
  ipcMain.handle("trade-send", (_e, id) => tradeSend(id));
  ipcMain.handle("trade-inspect", (_e, code) => tradeInspect(code));
  ipcMain.handle("trade-receive", (_e, code) => tradeReceive(code));
  /*
   * 즐겨찾기 — 박스 위쪽에 모이고(정렬은 화면이 한다), 놓아주기 · 상점에 팔기 · 몰에 올리기를 막는다.
   * 아끼는 아이를 "정말?" 한 번 더 눌러 잃는 일이 없게
   */
  ipcMain.handle("title-set", (_e, id) => {
    const r = titles.wear(save, id == null ? null : String(id));
    if (r.ok) { writeSave(); refresh(true); }
    return r;
  });
  ipcMain.handle("box-fav", (_e, id) => {
    const m = box.find(save.box, id);
    if (!m) return { ok: false, reason: "없는 아이" };
    if (m.fav) delete m.fav;
    else m.fav = true;
    writeSave();
    refresh(true);
    return { ok: true, fav: Boolean(m.fav) };
  });
  // ✏️ 별명 — 비우면 지운다. 몰에 올리면 따라가지 않는다(monPayload 에 없다)
  ipcMain.handle("box-nick", (_e, a) => {
    const m = box.find(save.box, a && a.id);
    if (!m) return { ok: false, reason: "없는 아이" };
    const d = poke.describe(box.effOf(m, growthSpeed()), m.line, poke.look(m));
    if (d.stage.key === "egg") return { ok: false, reason: "알에는 별명을 지을 수 없습니다. 깨어나면 지어 주세요" };
    const r = cleanNick(a && a.nick);
    if (!r.ok) return r;
    const before = m.nick || "";
    if (r.nick === before) return { ok: true, nick: r.nick || null };
    if (r.nick) m.nick = r.nick;
    else delete m.nick;
    writeSave();
    refresh(true);
    return {
      ok: true,
      nick: r.nick || null,
      message: r.nick ? `✏️ ${d.name}의 별명을 "${r.nick}"(으)로 지었습니다` : `${before}의 별명을 지웠습니다 — 이제 ${d.name}`,
    };
  });
  ipcMain.handle("release", (_e, id) => {
    const m = box.find(save.box, id);
    if (!m) return { ok: false, reason: "없는 아이" };
    if (save.box.length <= 1) return { ok: false, reason: "마지막 한 마리는 놓아줄 수 없습니다" };
    if (m.fav) return { ok: false, reason: "즐겨찾기한 아이는 놓아줄 수 없습니다. ♥ 를 먼저 풀어 주세요" };
    if (m.fused) return { ok: false, reason: FUSED_NO }; // 🧬 안에 든 짝이 같이 사라진다
    holdBack(m); // 지닌 도구는 가방으로
    save.box = save.box.filter((x) => x.id !== id);
    save.petIds = save.petIds.filter((x) => x !== id);
    if (save.activeId === id) save.activeId = save.box[0].id;
    destroyPet(id);
    writeSave();
    syncPets();
    refresh(true);
    pushDex();
    return { ok: true };
  });
  ipcMain.on("open-settings", openSettings);
  // 🧬 조그레스 — 디지털 월드의 합체 진화
  ipcMain.handle("jogress-list", () => jogressList());
  ipcMain.handle("jogress", (_e, a) => jogressDo(a || {}));
  ipcMain.handle("field-setup", (_e, a) => fieldSetup(a || {}));
  ipcMain.handle("field-end", (_e, a) => fieldEnd(a || {}));
  // 🌏 세계 바꾸기 — 다시 켠다
  ipcMain.handle("world-switch", (_e, id) => switchWorld(id));
  ipcMain.on("request-settings", () => pushSettings());
  ipcMain.on("set-settings", (_e, patch) => applySettings(patch || {}));
  // ⌨️ 설정 창이 새 조합을 받는 동안 잠깐 내려 둔다
  ipcMain.on("hotkey-pause", (_e, on) => {
    hotkeyPaused = Boolean(on);
    registerHotkey();
    pushSettings();
  });
  ipcMain.on("close-settings", () => setWin && !setWin.isDestroyed() && setWin.close());
  ipcMain.on("open-data-folder", () => shell.openPath(app.getPath("userData")));
  // 새 버전 — 받기(릴리스 페이지) · 이 버전은 그만 알리기
  ipcMain.on("update-open", openUpdate);
  // ⬇ 업데이트 — 받아서 깔고 다시 켠다. 설치본이 아니면 페이지를 연다
  ipcMain.handle("update-install", () => installUpdate());
  // 🔄 지금 확인(📢 새 소식) — 결과는 글자로 돌려준다
  ipcMain.handle("update-check", () => checkUpdateNow());
  // 📊 주간 리포트 — key 가 없으면 이번 주
  ipcMain.handle("week-report", (_e, key) => weekReport(typeof key === "string" ? key : null));
  // ⚔️ 상성표의 상성 바퀴 그림 — 타입마다 대표 포켓몬(도감 번호). 디지털 월드엔 상성표가 없다
  ipcMain.handle("type-art", async (_e, ids) => {
    if (world.isDigimon || !Array.isArray(ids)) return {};
    const want = [...new Set(ids.map(Number).filter((n) => Number.isInteger(n) && n >= 1 && n <= 649))].slice(0, 30);
    const out = {};
    await Promise.all(want.map(async (id) => {
      out[id] = await spriteUrl({ dexId: id, isShiny: false }, "anim").catch(() => null);
    }));
    return out;
  });
  // 📢 새 소식을 열었다 — 이 버전은 읽은 것으로
  ipcMain.on("news-seen", () => {
    if (save.newsSeen === app.getVersion()) return;
    save.newsSeen = app.getVersion();
    writeSave();
  });
  ipcMain.on("update-skip", () => {
    if (!updateInfo) return;
    save.updateSkip = updateInfo.version;
    writeSave();
    pushUpdate();
  });

  /**
   * 데이터 폴더를 바꾼다. 실행 파일 옆의 data-dir.txt 에 적어 두고
   * 다음 실행부터 적용한다 — 돌고 있는 상태에서 밑을 바꾸면 창마다
   * 다른 세이브를 들고 있게 된다.
   */
  ipcMain.handle("set-data-dir", async (_e, { reset } = {}) => {
    if ((process.env.POKETOKENBAR_DATA || "").trim()) {
      return { ok: false, reason: "POKETOKENBAR_DATA 환경변수가 우선합니다. 그걸 지우고 다시 시도하세요." };
    }
    let dir = "";
    if (!reset) {
      const r = await dialog.showOpenDialog(setWin || win, {
        title: "데이터 폴더 고르기",
        properties: ["openDirectory", "createDirectory"],
      });
      if (r.canceled || !r.filePaths.length) return { ok: false };
      dir = r.filePaths[0];
    }
    try {
      if (dir) fs.writeFileSync(DATA_DIR_FILE, dir, "utf8");
      else fs.rmSync(DATA_DIR_FILE, { force: true });
    } catch (e) {
      return { ok: false, reason: "설정을 쓰지 못했습니다 (" + (e.code || e.message) + ")" };
    }
    return { ok: true, dir: dir || DEFAULT_DATA };
  });
  ipcMain.on("reset-progress", resetProgress);

  /* ---- 백업 ---- */
  ipcMain.handle("list-backups", () => backup.list(BACKUPS));

  /**
   * 백업으로 되돌린다.
   *
   * 세이브는 박스·펫 창·알림 스냅샷 곳곳에 메모리로 퍼져 있다. 그걸 하나하나
   * 갈아 끼우면 어딘가 옛 값이 남는다. 파일만 바꾸고 다시 켜는 게 확실하다.
   * 못 읽고 시작한 판(loadFailed)에서도 된다 — 오히려 그때 제일 필요하다.
   */
  ipcMain.handle("restore-backup", async (_e, file) => {
    const raw = backup.read(BACKUPS, file);
    if (!raw) return { ok: false, reason: "백업을 읽지 못했습니다." };
    const r = await dialog.showMessageBox(setWin || win, {
      type: "warning",
      buttons: ["되돌리고 다시 켜기", "취소"],
      defaultId: 1,
      cancelId: 1,
      title: "백업으로 되돌리기",
      message: file + " 로 되돌립니다.",
      detail: "지금 진행은 백업 폴더에 따로 남겨 두므로 다시 돌아올 수 있습니다. 앱이 다시 켜집니다.",
    });
    if (r.response !== 0) return { ok: false };
    backup.snapshot(SAVE, BACKUPS, "before-restore");
    const tmp = SAVE + ".tmp";
    try {
      fs.writeFileSync(tmp, raw, "utf8");
      fs.renameSync(tmp, SAVE);
    } catch (e) {
      try { fs.rmSync(tmp, { force: true }); } catch {}
      return { ok: false, reason: "세이브를 쓰지 못했습니다 (" + (e.code || e.message) + ")" };
    }
    // 이 뒤로 메모리의 옛 판이 파일을 덮지 않게 한다.
    loadFailed = true;
    app.relaunch();
    app.exit(0);
    return { ok: true };
  });

  /* ---- 읽을 경로 ---- */
  ipcMain.handle("path-report", () => pathReport());

  /** 폴더/파일 고르기. 취소하면 아무 일도 없다. */
  ipcMain.handle("pick-path", async (_e, { kind, title }) => {
    const r = await dialog.showOpenDialog(setWin || win, {
      title: title || "선택",
      properties: kind === "file" ? ["openFile"] : ["openDirectory"],
      filters: kind === "file" ? [{ name: "JSON", extensions: ["json"] }] : undefined,
    });
    return r.canceled || !r.filePaths.length ? null : r.filePaths[0];
  });

  /**
   * 경로 추가/제거. 저장하고 바로 다시 스캔한다 —
   * 넣자마자 몇 개가 잡혔는지 보여야 맞게 넣었는지 알 수 있다.
   */
  ipcMain.handle("set-log-root", async (_e, { src, path: p, remove }) => {
  ipcMain.handle("mon-tree", (_e, id) => {
    const m = box.find(save.box, id);
    return m && !isEggMon(m) ? buildTree(m, box.effOf(m, growthSpeed())) : [];
  });
    if (src !== "claude" && src !== "codex") return pathReport();
    const roots = save.logRoots || (save.logRoots = { claude: [], codex: [] });
    if (!Array.isArray(roots[src])) roots[src] = [];
    if (remove) roots[src] = roots[src].filter((x) => x !== p);
    else if (p && !roots[src].includes(p)) roots[src].push(p);
    writeSave();
    await refresh(true);
    return pathReport();
  });

  ipcMain.handle("set-quota-file", async (_e, { src, path: p }) => {
    if (src !== "claude" && src !== "codex") return pathReport();
    save.quotaFiles = save.quotaFiles || {};
    if (p) save.quotaFiles[src] = p;
    else delete save.quotaFiles[src];
    writeSave();
    await refresh(true);
    return pathReport();
  });

  // 펫을 클릭하면 팝오버를 연다. 펫 옆이 아니라 트레이 옆에 띄운다 —
  // 펫은 화면 아무 데나 있을 수 있어서, 늘 같은 자리에 뜨는 편이 덜 헷갈린다.
  ipcMain.on("pet-click", () => {
    if (win.isVisible()) win.hide();
    else showNearTray();
  });

  // 펫 드래그. 창 전체가 app-region:drag면 클릭 이벤트가 오지 않으므로
  // 드래그를 직접 구현하고, 움직임이 거의 없으면 클릭으로 친다.
  /**
   * 여러 마리가 떠 있으므로 "어느 창이 보냈나"를 이벤트에서 알아낸다.
   * 전역 pet 하나를 옮기면 엉뚱한 아이가 끌려간다.
   */
  const petIdOf = (e) => {
    const w = BrowserWindow.fromWebContents(e.sender);
    for (const [id, rec] of pets) if (rec.win === w) return id;
    return null;
  };

  /**
   * 끌기 시작. 그 창의 현재 자리를 기억해 둔다.
   *
   * 렌더러가 보내온 화면 좌표에서 잡은 지점을 빼는 방식이었는데, 창 좌표와
   * 화면 좌표 사이에 조금이라도 어긋남이 있으면 그대로 오차가 된다.
   * 시작 자리 + 움직인 거리로 계산하면 그 어긋남이 상쇄된다.
   */
  ipcMain.on("pet-drag-start", (e) => {
    const id = petIdOf(e);
    const rec = id && pets.get(id);
    if (!rec || rec.win.isDestroyed()) return;
    const p = rec.win.getPosition();
    rec.dragFrom = { x: p[0], y: p[1] };
    rec.dragging = true;
    stopWander(id); // 끄는 동안 우리가 끼어들면 안 된다
  });

  ipcMain.on("pet-drag", (e, { dx, dy }) => {
    const id = petIdOf(e);
    const rec = id && pets.get(id);
    if (!rec || rec.win.isDestroyed() || !rec.dragFrom) return;
    if (!Number.isFinite(dx) || !Number.isFinite(dy)) return; // NaN 이 오면 창이 엉뚱해진다
    /*
     * 마우스는 초당 수십~수백 번 움직인다. 그때마다 창을 옮기면 합성기가
     * 못 따라가고, 실제로 창 크기가 망가진 적이 있다. 다음 프레임에 한 번만
     * 적용한다 — 눈에는 차이가 없고 호출은 몇 배로 줄어든다.
     */
    rec.pending = { x: rec.dragFrom.x + dx, y: rec.dragFrom.y + dy };
    if (rec.raf) return;
    rec.raf = setTimeout(() => {
      rec.raf = null;
      const p = rec.pending;
      if (!p || rec.win.isDestroyed()) return;
      rec.selfPos = movePet(rec.win, p.x, p.y) || null;
    }, 16);
  });

  ipcMain.on("pet-drag-end", (e) => {
    const id = petIdOf(e);
    const rec = id && pets.get(id);
    if (!rec) return;
    rec.dragging = false;
    rec.dragFrom = null;
    if (rec.raf) { clearTimeout(rec.raf); rec.raf = null; }
    if (rec.win.isDestroyed()) return;
    // 마지막 위치를 확실히 반영하고 크기도 다시 박는다
    if (rec.pending) rec.selfPos = movePet(rec.win, rec.pending.x, rec.pending.y) || null;
    rec.pending = null;
    const p = rec.win.getPosition();
    save.petPos = { x: p[0], y: p[1] };
    writeSave(); // 놓을 때 한 번만
    if (duel) return; // 싸우는 중이면 결투가 끝난 뒤 다시 걷는다

    /*
     * 다른 펫 위에 떨어뜨리면 결투. 메뉴를 찾아 들어가지 않아도 되는 제일 쉬운 길이다.
     * 겹친 정도는 중심 사이 거리로 잰다 — 살짝 스친 걸로 싸움이 나면 펫을 옮기기가 겁난다.
     */
    const w = petW();
    const cx = p[0] + petWidth(rec) / 2; // 💎 넓은 메가 창도 있어서 왼쪽 위가 아니라 가운데끼리 잰다
    // 야생 위에 놓았나 — 그러면 잡으려고 약하게 만든다
    if (wildNow && !wildNow.busy && !wildNow.fleeing && Math.hypot(wildNow.pos.x + w / 2 - cx, wildNow.pos.y - p[1]) < w * 0.6) {
      wildBattle(id).then((ok) => {
        if (!ok) startWander(id);
      });
      return;
    }
    let other = null;
    for (const [oid, o] of pets) {
      if (oid === id || o.win.isDestroyed() || !o.win.isVisible()) continue;
      const q = o.win.getPosition();
      if (Math.hypot(q[0] + petWidth(o) / 2 - cx, q[1] - p[1]) < w * 0.55) { other = oid; break; }
    }
    if (other && world.isDigimon) {
      // 🦖 디지털 월드 — 바탕화면에서 겹치면 팝오버의 필드 배틀이 열리고 둘이 붙는다
      startWander(id);
      openTab("field");
      if (win && !win.isDestroyed()) win.webContents.send("field-start", { a: id, b: other });
      return;
    }
    if (other) {
      desktopBattle(id, other, 50).then((r) => {
        if (r && !r.ok) startWander(id); // 알이라 못 싸우는 등
      });
      return;
    }
    startWander(id); // 놓은 자리에서 다시 시작
  });

  await refresh();
  if (save.petVisible) syncPets();
  restartPolling();
  scheduleWild();
});

app.on("window-all-closed", (e) => e.preventDefault()); // 트레이 앱은 창이 없어도 산다
}
