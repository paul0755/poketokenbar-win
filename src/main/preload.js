"use strict";
const { contextBridge, ipcRenderer } = require("electron");

/**
 * 렌더러는 파일시스템에 직접 닿지 않는다.
 * 메인이 읽어서 정제한 값만 건네받는다.
 */
/**
 * 이 창이 맡은 개체 id. 펫 창에만 붙는다.
 *
 * 여러 마리를 동시에 띄우므로 창마다 자기가 누구인지 알아야
 * 자기 그림을 고를 수 있다. 메인이 창을 만들 때 인자로 넣어 준다.
 */
const petId = (process.argv.find((a) => a.startsWith("--ptb-pet-id=")) || "").slice(13) || null;

contextBridge.exposeInMainWorld("ptb", {
  petId,
  onStats: (cb) => ipcRenderer.on("stats", (_e, data) => cb(data)),
  request: () => ipcRenderer.send("request-stats"),
  refreshNow: () => ipcRenderer.send("refresh-now"),
  nextLine: () => ipcRenderer.send("next-line"),
  togglePet: () => ipcRenderer.send("toggle-pet"),
  quit: () => ipcRenderer.send("quit"),
  hide: () => ipcRenderer.send("hide-popover"),
  // 새 버전 — 릴리스 페이지 열기 · 이 버전은 그만 알리기
  updateOpen: () => ipcRenderer.send("update-open"),
  updateInstall: () => ipcRenderer.invoke("update-install"),
  updateSkip: () => ipcRenderer.send("update-skip"),
  updateCheck: () => ipcRenderer.invoke("update-check"),
  newsSeen: () => ipcRenderer.send("news-seen"),
  weekReport: (key) => ipcRenderer.invoke("week-report", key),
  typeArt: (ids) => ipcRenderer.invoke("type-art", ids), // ⚔️ 상성표 그림 — { 도감번호: 그림 주소 }

  // 도감
  openDex: () => ipcRenderer.send("open-dex"),
  closeDex: () => ipcRenderer.send("close-dex"),
  requestDex: () => ipcRenderer.send("request-dex"),
  onDex: (cb) => ipcRenderer.on("dex", (_e, data) => cb(data)),
  onGoTab: (cb) => ipcRenderer.on("go-tab", (_e, name) => cb(name)),
  // 박스
  setActive: (id) => ipcRenderer.send("set-active", id),
  togglePetMember: (id) => ipcRenderer.send("toggle-pet-member", id),
  petAll: (on) => ipcRenderer.invoke("pet-all", on), // 박스 › 모두 띄우기(true) · 모두 내리기(false)
  release: (id) => ipcRenderer.invoke("release", id),
  boxFav: (id) => ipcRenderer.invoke("box-fav", id),
  boxNick: (id, nick) => ipcRenderer.invoke("box-nick", { id, nick }), // ✏️ 별명 — 빈 값이면 지운다
  titleSet: (id) => ipcRenderer.invoke("title-set", id), // 🎖️ 칭호 달기 · 떼기(null)
  // 결투 · 나무열매. 결과(사건 목록·보상)를 받아야 하므로 invoke
  battle: (a) => ipcRenderer.invoke("battle", a),
  feedBerry: (a) => ipcRenderer.invoke("feed-berry", a),
  toggleStone: (id, item) => ipcRenderer.invoke("toggle-stone", id, item),
  enhance: (id, mat) => ipcRenderer.invoke("enhance", id, mat), // ✨ 강화
  enhanceMats: (id) => ipcRenderer.invoke("enhance-mats", id),
  abCapsule: (id) => ipcRenderer.invoke("ab-capsule", id), // 💊 특성캡슐
  monTree: (id) => ipcRenderer.invoke("mon-tree", id), // 박스 상세의 진화 트리
  setMoves: (id, ids) => ipcRenderer.invoke("set-moves", id, ids), // 💿 기술 관리 — ids 가 비면 자동
  forgetMove: (id, moveId) => ipcRenderer.invoke("forget-move", id, moveId), // 🗑 기술 잊기
  restoreMoves: (id) => ipcRenderer.invoke("restore-moves", id), // 🗑 잊은 레벨업 기술 되살리기
  megaToggle: (on) => ipcRenderer.invoke("mega-toggle", on), // 💎 메가진화 쓰기
  // 미니룸
  roomBuy: (a) => ipcRenderer.invoke("room-buy", a),
  roomCoins: () => ipcRenderer.invoke("room-coins"),
  roomGrads: () => ipcRenderer.invoke("room-grads"), // 🎓 졸업장 목록

  statueImage: (dexId, shiny) => ipcRenderer.invoke("statue-image", dexId, shiny), // 💞 커플 가구는 이로치 그림도
  roomSet: (patch) => ipcRenderer.invoke("room-set", patch),
  avatarSet: (patch) => ipcRenderer.invoke("avatar-set", patch), // 🧑 아바타
  // 길드
  guildCreate: (a) => ipcRenderer.invoke("guild-create", a),
  guildJoin: (a) => ipcRenderer.invoke("guild-join", a),
  guildLeave: () => ipcRenderer.invoke("guild-leave"),
  guildSwitch: (code) => ipcRenderer.invoke("guild-switch", code), // 🏰 여러 길드
  guildKick: (id) => ipcRenderer.invoke("guild-kick", id),
  guildView: () => ipcRenderer.invoke("guild-view"),
  guildBattle: (id) => ipcRenderer.invoke("guild-battle", id),
  coupleCreate: (a) => ipcRenderer.invoke("couple-create", a),
  coupleAccept: (a) => ipcRenderer.invoke("couple-accept", a),
  coupleView: () => ipcRenderer.invoke("couple-view"),
  coupleLeave: () => ipcRenderer.invoke("couple-leave"),
  coupleNick: (nick) => ipcRenderer.invoke("couple-nick", nick),
  coupleBattle: () => ipcRenderer.invoke("couple-battle"),
  raidAttack: (id) => ipcRenderer.invoke("raid-attack", id),
  raidNext: (id) => ipcRenderer.invoke("raid-next", id),
  raidView: () => ipcRenderer.invoke("raid-view"),
  raidShards: () => ipcRenderer.invoke("raid-shards"),
  raidRedeem: (line) => ipcRenderer.invoke("raid-redeem", line),
  raidSwap: (a) => ipcRenderer.invoke("raid-swap", a),
  guildShare: (on) => ipcRenderer.invoke("guild-share", on),
  guildRep: (id) => ipcRenderer.invoke("guild-rep", id),
  guildRename: (trainer) => ipcRenderer.invoke("guild-rename", trainer),
  guildList: () => ipcRenderer.invoke("guild-list"),
  guildRank: () => ipcRenderer.invoke("guild-rank"),
  guildListing: (a) => ipcRenderer.invoke("guild-listing", a),
  hallDonate: (a) => ipcRenderer.invoke("hall-donate", a),
  hallTheme: (theme) => ipcRenderer.invoke("hall-theme", theme),
  hallMark: (mark) => ipcRenderer.invoke("hall-mark", mark),
  // 코인 지갑 · 상점에 팔기 · 길드 몰
  walletInfo: () => ipcRenderer.invoke("wallet-info"),
  walletCheckin: () => ipcRenderer.invoke("wallet-checkin"),
  quizOpen: () => ipcRenderer.invoke("quiz-open"), // ⏱ 문제 열기 — 연 때부터 제한 시간
  quizShield: (use) => ipcRenderer.invoke("quiz-shield", use), // 🛡 틀린 뒤 방어권 쓰기(true) · 그만하기(false)
  quizShieldBuy: () => ipcRenderer.invoke("quiz-shield-buy"), // 🛡 방어권 사기(코인)
  quizAnswer: (i) => ipcRenderer.invoke("quiz-answer", i), // 🧠 오늘의 개발 퀴즈(null 이면 시간 다 됨)
  quizStop: () => ipcRenderer.invoke("quiz-stop"), // 🛑 스톱 — 맞힌 데까지 받기
  quizDay: (day) => ipcRenderer.invoke("quiz-day", day), // 🌱 잔디 — 그날 문제
  walletBuyCandy: (n) => ipcRenderer.invoke("wallet-buy-candy", n),
  walletExchange: (n) => ipcRenderer.invoke("wallet-exchange", n),
  shopSell: (id) => ipcRenderer.invoke("shop-sell", id),
  marketView: () => ipcRenderer.invoke("market-view"),
  marketList: (a) => ipcRenderer.invoke("market-list", a),
  marketBuy: (id) => ipcRenderer.invoke("market-buy", id),
  marketCancel: (id) => ipcRenderer.invoke("market-cancel", id),
  battleDesktop: (a) => ipcRenderer.invoke("battle-desktop", a),
  // 친선 배틀 — 코드 만들기 · 받은 코드 보기 · 싸우기
  friendRegister: (a) => ipcRenderer.invoke("friend-register", a),
  friendInspect: (code) => ipcRenderer.invoke("friend-inspect", code),
  friendBattle: (code) => ipcRenderer.invoke("friend-battle", code),
  liveTeam: (id) => ipcRenderer.invoke("live-team", id),
  liveBattle: (code) => ipcRenderer.invoke("live-battle", code),
  gymList: () => ipcRenderer.invoke("gym-list"),
  gymChallenge: (id, ids) => ipcRenderer.invoke("gym-challenge", id, ids),
  // 교환 — 보내기(박스에서 빠짐) · 받기 전 보기 · 받기
  tradeSend: (id) => ipcRenderer.invoke("trade-send", id),
  tradeInspect: (code) => ipcRenderer.invoke("trade-inspect", code),
  tradeReceive: (code) => ipcRenderer.invoke("trade-receive", code),
  // 펫 창 전용 — 바탕화면 결투 장면
  onDuel: (cb) => ipcRenderer.on("duel", (_e, d) => cb(d)),
  wildSpawn: () => ipcRenderer.invoke("wild-spawn"),
  wildMenu: () => ipcRenderer.send("wild-menu"), // 야생 창 우클릭 — 쫓아내기
  // 야생 포켓몬 · 몬스터볼 창 전용
  onWild: (cb) => ipcRenderer.on("wild", (_e, d) => cb(d)),
  onBall: (cb) => ipcRenderer.on("ball", (_e, d) => cb(d)),
  ballDragStart: (p) => ipcRenderer.send("ball-drag-start", p),
  ballDrag: (p) => ipcRenderer.send("ball-drag", p),
  ballDragEnd: (p) => ipcRenderer.send("ball-drag-end", p),
  ballClick: () => ipcRenderer.send("ball-click"),
  ballMenu: () => ipcRenderer.send("ball-menu"), // 볼 창 우클릭 — 던질 볼 고르기

  // 상점
  openShop: () => ipcRenderer.send("open-shop"),
  closeShop: () => ipcRenderer.send("close-shop"),
  requestShop: () => ipcRenderer.send("request-shop"),
  onShop: (cb) => ipcRenderer.on("shop", (_e, data) => cb(data)),
  // 구매는 결과를 받아야 한다 (성공/실패·이로치 여부)
  buy: (id) => ipcRenderer.invoke("buy", id),
  // 🔄 폼 체인지
  formSet: (id, key) => ipcRenderer.invoke("form-set", id, key),
  formFuse: (id, partnerId) => ipcRenderer.invoke("form-fuse", id, partnerId),
  formSplit: (id) => ipcRenderer.invoke("form-split", id),

  // 설정
  openSettings: () => ipcRenderer.send("open-settings"),
  closeSettings: () => ipcRenderer.send("close-settings"),
  requestSettings: () => ipcRenderer.send("request-settings"),
  onSettings: (cb) => ipcRenderer.on("settings", (_e, data) => cb(data)),
  setSettings: (patch) => ipcRenderer.send("set-settings", patch),
  hotkeyPause: (on) => ipcRenderer.send("hotkey-pause", on),
  worldSwitch: (id) => ipcRenderer.invoke("world-switch", id),
  jogressList: () => ipcRenderer.invoke("jogress-list"),
  jogress: (a) => ipcRenderer.invoke("jogress", a),
  fieldSetup: (a) => ipcRenderer.invoke("field-setup", a),
  fieldEnd: (a) => ipcRenderer.invoke("field-end", a),
  onFieldStart: (cb) => ipcRenderer.on("field-start", (_e, a) => cb(a)),
  // 역산 결과를 보여줘야 하므로 invoke
  calibrateLimit: (a) => ipcRenderer.invoke("calibrate-limit", a),
  openDataFolder: () => ipcRenderer.send("open-data-folder"),
  setDataDir: (a) => ipcRenderer.invoke("set-data-dir", a),

  // 읽을 경로
  pathReport: () => ipcRenderer.invoke("path-report"),
  pickPath: (a) => ipcRenderer.invoke("pick-path", a),
  setLogRoot: (a) => ipcRenderer.invoke("set-log-root", a),
  setQuotaFile: (a) => ipcRenderer.invoke("set-quota-file", a),
  resetProgress: () => ipcRenderer.send("reset-progress"),
  listBackups: () => ipcRenderer.invoke("list-backups"),
  restoreBackup: (file) => ipcRenderer.invoke("restore-backup", file),

  // 데스크톱 펫 전용
  petClick: () => ipcRenderer.send("pet-click"),
  petDragStart: () => ipcRenderer.send("pet-drag-start"),
  petDrag: (d) => ipcRenderer.send("pet-drag", d),
  petDragEnd: () => ipcRenderer.send("pet-drag-end"),
});
