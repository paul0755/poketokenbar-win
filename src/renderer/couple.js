"use strict";
/**
 * 💞 커플 — 방 탭의 "커플" 쪽. 둘이 짝을 맺고 서로의 방을 구경하고 친선 결투를 한다.
 *
 * 서버와 이야기하는 건 메인(index.js 💞 커플 칸)이 한다. 여기서는 받은 상태를 그린다.
 * 상태는 다섯 — 온라인 꺼짐 · 맺기 전 · 상대를 기다리는 중 · 커플 · 풀림(확인하면 지운다).
 * 방은 room.js(window.ptbRoom)가 그린다 — 길드원 방 구경과 같은 꼴로 넘긴다.
 */
(function () {
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const say = (m, k) => (typeof toast === "function" ? toast(m, k) : null);
  if (!$("cpView")) return;

  let last = null; // 마지막 갱신
  let data = null; // 마지막으로 받은 커플(coupleView)
  let side = "other"; // 구경하는 방 — 상대 · 나
  let room = null;
  let loading = false;
  let checkedAt = 0; // 기다리는 중 · 커플일 때 서버에 몰래 물어본 때

  const visible = () => !$("cpView").hidden && !$("tab-room").hidden;
  const fmtDate = (t) => { const d = new Date(t); return `${d.getFullYear()}.${d.getMonth() + 1}.${d.getDate()}`; };

  /** 지금 상태에 맞는 칸만 보인다. fetch 면 서버에서 다시 받는다 */
  function show(fetch = false) {
    const s = last;
    if (!s) return;
    const online = Boolean(s.online && s.online.enabled);
    const c = s.couple || { none: true };
    $("cpOff").hidden = online;
    $("cpGone").hidden = !(online && c.gone);
    $("cpNone").hidden = !(online && c.none);
    $("cpWait").hidden = !(online && !c.none && !c.gone && c.waiting);
    $("cpIn").hidden = !(online && !c.none && !c.gone && !c.waiting);
    if (!online) return;
    if (c.gone) $("cpGoneMsg").textContent = "💔 " + c.gone;
    if (c.none) {
      if (!$("cpTrainer").value) $("cpTrainer").value = (s.friend && s.friend.trainer) || "";
      $("cpCool").hidden = !c.cool;
      if (c.cool) $("cpCool").textContent = `헤어진 지 하루가 지나야 새 커플을 맺을 수 있습니다 — ${Math.ceil(c.cool / 3_600_000)}시간 남음`;
      $("cpCreate").disabled = $("cpAccept").disabled = Boolean(c.cool);
    }
    if (!c.none && !c.gone && c.waiting) {
      $("cpCopy").textContent = "CPL-" + c.code;
      const left = c.created ? Math.max(0, 7 - Math.floor((Date.now() - c.created) / 86_400_000)) : 7;
      $("cpLeft").textContent = `${left}일 남음`;
      if (fetch) load(true);
    }
    if (!c.none && !c.gone && !c.waiting) {
      if (data) render();
      if (fetch || !data) load(true);
    }
  }
  window.ptbCoupleShow = show;

  async function load(quiet = false) {
    if (loading) return;
    loading = true;
    $("cpRefresh").disabled = $("cpCheck").disabled = true;
    try {
      const r = await window.ptb.coupleView();
      checkedAt = Date.now();
      if (!r || !r.ok) {
        if (r && r.gone) { data = null; return; } // 갱신(onStats)이 풀림 칸을 띄운다
        if (!quiet && !(r && r.none)) say((r && r.reason) || "커플을 불러오지 못했습니다", "bad");
        return;
      }
      if (r.waiting) {
        if (!quiet) say("아직 상대가 받지 않았습니다");
        return;
      }
      data = r;
      // 알림은 한 칸이라 둘을 잇달아 띄우면 앞엣것이 바로 덮인다 — 한 줄로 합친다
      const titles = (r.titleFresh || []).map((id) => (window.ptbTitle ? window.ptbTitle(id) : id)).filter(Boolean);
      const got = titles.length ? ` · 🎖️ 새 칭호 ${titles.join(", ")}` : "";
      // 💞 기념일 가구 — 둘 다 같은 날 받는다
      const gifts = (r.giftFresh || []).map((f) => `${f.icon} ${f.name}`);
      const gift = gifts.length ? `💞 ${r.days}일째 선물 — ${gifts.join(", ")} · 내 방과 ${r.partner}님 방에 생겼습니다` : "";
      if (r.fresh) say(`💞 ${r.partner}님이 받아 주었습니다! 이제 커플입니다${gift ? " · " + gift : ""}${got}`, "shiny");
      else if (gift) say(gift + got, "shiny");
      else if (titles.length) say(`🎖️ 새 칭호 — ${titles.join(", ")}`, "shiny");
      if (visible()) render();
    } finally {
      loading = false;
      $("cpRefresh").disabled = $("cpCheck").disabled = false;
    }
  }

  function render() {
    const r = data;
    if (!r) return;
    const name = (x) => (x ? `${window.ptbTitleHtml ? window.ptbTitleHtml(x.title) : ""}${esc(x.trainer)}` : esc(r.partner || "상대"));
    const ng = (r.gifts || []).find((f) => r.days < f.days); // 💞 다음 기념일 가구
    const next = ng ? `${ng.icon} ${ng.name}까지 ${ng.days - r.days}일` : r.days < 365 ? `💒 1주년까지 ${365 - r.days}일` : `💒 ${Math.floor(r.days / 365)}주년을 넘었습니다`;
    $("cpHead").innerHTML = `
      <div class="pair"><span>${name(r.me)}</span><i>💞</i><span>${name(r.other)}</span></div>
      <div class="days"><b>${r.days}일째</b><span>${fmtDate(r.since)}부터 · ${next}</span></div>`;

    for (const b of $("cpSeg").querySelectorAll("button")) b.classList.toggle("on", b.dataset.side === side);
    const sel = side === "me" ? r.me : r.other;
    if (!room) room = window.ptbRoom.create($("cpRoom"));
    if (sel) {
      room.setEmpty(sel.me ? "내 방에 둔 포켓몬이 없습니다" : "상대가 방에 포켓몬을 두지 않았습니다");
      room.render({ ...sel.room, trainer: window.ptbTitled ? window.ptbTitled(sel.title, sel.trainer) : sel.trainer, mons: sel.room.mons.map((x) => ({ ...x, owner: sel.me ? null : sel.trainer })) });
    }
    // 👕 커플티 애칭 — 고치는 중이면 건드리지 않는다
    if (document.activeElement !== $("cpNick")) $("cpNick").value = r.nick || "";
    $("cpNick").placeholder = r.partner ? `${r.partner} (그대로)` : "상대 이름 그대로";
    const can = Boolean(r.other && r.other.canBattle);
    $("cpBattle").disabled = !can;
    $("cpBattle").title = can ? "서로의 대표 포켓몬(방의 첫 아이)끼리 Lv.50 친선 결투 — 보상 없음" : "상대가 아직 대표 포켓몬을 올리지 않았습니다";
    const ago = sel && sel.updated ? Math.round((Date.now() - sel.updated) / 60000) : null;
    $("cpNote").textContent =
      (side === "me" ? "내 방 — 상대에게 이렇게 보입니다." : `${r.partner}님의 방${ago != null ? ` · ${ago < 1 ? "방금" : ago < 60 ? ago + "분 전" : ago < 1440 ? Math.round(ago / 60) + "시간 전" : Math.round(ago / 1440) + "일 전"} 올림` : ""}.`) +
      " 💞 칭호는 방 › 🎖️ 칭호에서 이름 앞에 달 수 있습니다.";
  }

  /* ---------------- 누르기 ---------------- */

  const done = (r) => {
    if (!r || !r.ok) say((r && r.reason) || "하지 못했습니다", "bad");
    else if (r.message) say(r.message, "shiny");
    return r && r.ok;
  };

  /** 한 번 더 눌러야 실행 — 되돌릴 수 없는 버튼 */
  function sure(btn, label) {
    if (btn.dataset.sure === "1") return true;
    btn.dataset.sure = "1";
    const was = btn.textContent;
    btn.textContent = label;
    setTimeout(() => {
      if (!btn.isConnected) return;
      btn.dataset.sure = "";
      btn.textContent = was;
    }, 3000);
    return false;
  }

  async function busy(btn, fn) {
    btn.disabled = true;
    try { return await fn(); } finally { btn.disabled = false; }
  }

  $("cpOpenSettings").onclick = () => window.ptb.openSettings();
  $("cpCreate").onclick = () => busy($("cpCreate"), async () => {
    const r = await window.ptb.coupleCreate({ trainer: $("cpTrainer").value });
    if (done(r)) data = null;
  });
  $("cpAccept").onclick = () => busy($("cpAccept"), async () => {
    const r = await window.ptb.coupleAccept({ code: $("cpCode").value, trainer: $("cpTrainer").value });
    if (done(r)) { data = null; side = "other"; $("cpCode").value = ""; }
  });
  $("cpCode").addEventListener("keydown", (e) => { if (e.key === "Enter") $("cpAccept").click(); });
  $("cpCopy").onclick = async () => {
    try { await navigator.clipboard.writeText($("cpCopy").textContent); say("📋 코드를 복사했습니다"); } catch {}
  };
  $("cpCheck").onclick = () => load();
  $("cpRefresh").onclick = () => load();
  $("cpCancel").onclick = () => {
    if (!sure($("cpCancel"), "정말 취소?")) return;
    busy($("cpCancel"), async () => done(await window.ptb.coupleLeave()));
  };
  $("cpLeave").onclick = () => {
    if (!sure($("cpLeave"), "💔 정말 헤어지기?")) return;
    busy($("cpLeave"), async () => { if (done(await window.ptb.coupleLeave())) data = null; });
  };
  $("cpNickSave").onclick = () => busy($("cpNickSave"), async () => {
    const r = await window.ptb.coupleNick($("cpNick").value);
    if (done(r)) { $("cpNick").value = r.nick; if (data) data.nick = r.nick; $("cpNick").blur(); load(true); }
  });
  $("cpNick").addEventListener("keydown", (e) => { if (e.key === "Enter") $("cpNickSave").click(); });
  $("cpGoneOk").onclick = () => busy($("cpGoneOk"), async () => { await window.ptb.coupleLeave(); data = null; });
  $("cpSeg").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-side]");
    if (!b || b.dataset.side === side) return;
    side = b.dataset.side;
    render();
  });
  $("cpBattle").onclick = () => busy($("cpBattle"), async () => {
    const r = await window.ptbCoupleBattle();
    if (r && !r.ok) say(r.reason || "결투를 시작하지 못했습니다", "bad");
  });

  // 커플 화면을 보고 있으면 2분마다 다시 받는다. 안 보고 있어도 기다리는 중이면 10분, 커플이면 30분에 한 번
  // 몰래 물어본다 — 상대가 받아 주었거나 헤어졌으면 알린다
  setInterval(() => {
    const c = last && last.couple;
    if (!c || c.none || c.gone || !(last.online && last.online.enabled)) return;
    const gap = visible() ? 120_000 : c.waiting ? 600_000 : 1_800_000;
    if (Date.now() - checkedAt >= gap) load(true);
  }, 60_000);

  window.ptb.onStats((s) => {
    const before = last && last.couple;
    last = s;
    const c = s.couple;
    if (c && c.gone && before && !before.gone && !before.none) say("💔 " + c.gone, "bad");
    const moved = JSON.stringify(before && [before.code, before.waiting, before.gone, before.none]) !== JSON.stringify(c && [c.code, c.waiting, c.gone, c.none]);
    if (moved) data = data && c && data.code === c.code ? data : null;
    if (visible()) show(moved);
  });
})();
