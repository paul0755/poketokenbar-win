"use strict";
/**
 * 설정 창의 칸 — 접고 펼치기, 접힌 칸 제목 옆의 "지금 값", 한도 두 방식(퍼센트로 · 직접 입력) 고르기.
 * 값을 읽고 쓰는 건 settings.js 가 한다. 여기서는 보이는 것만 다룬다.
 * 펼친 칸 · 고른 한도 방식은 이 PC 에 기억한다(localStorage). 처음엔 🎮 게임 칸만 펼쳐 둔다.
 */
(() => {
  const $ = (id) => document.getElementById(id);
  const KEY = "ptb.settingsFold";
  const load = () => { try { return JSON.parse(localStorage.getItem(KEY) || "{}") || {}; } catch { return {}; } };
  const keep = (st) => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch {} };
  const st = load();

  for (const d of document.querySelectorAll("details[data-g]")) {
    if (typeof st[d.dataset.g] === "boolean") d.open = st[d.dataset.g];
    d.addEventListener("toggle", () => { st[d.dataset.g] = d.open; keep(st); });
  }

  /* ---------------- 한도 — 퍼센트로 맞추기 · 토큰 수 직접 입력 ---------------- */
  function pane(p, save) {
    for (const b of $("limSeg").querySelectorAll("button")) b.classList.toggle("on", b.dataset.pane === p);
    for (const el of document.querySelectorAll(".lim-pane")) el.hidden = el.dataset.pane !== p;
    if (save) { st.limPane = p; keep(st); }
  }
  $("limSeg").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-pane]");
    if (b) pane(b.dataset.pane, true);
  });
  pane(st.limPane || "pct");

  /* ---------------- 접힌 칸의 지금 값 ---------------- */
  const opt = (id) => { const el = $(id); return el && el.options[el.selectedIndex] ? el.options[el.selectedIndex].text : ""; };
  const on = (id) => Boolean($(id) && $(id).checked);
  const oks = (id) => [...$(id).querySelectorAll(".st")].filter((x) => x.textContent.includes("✅")).length;
  const direct = () => ["limClaudeBlock", "limClaudeWeek", "limCodexBlock"].some((id) => $(id).value.trim());

  function sum() {
    const set = (g, s) => { const el = $("gs-" + g); if (el && el.textContent !== s) el.textContent = s; };
    set("game", `성장 ${$("growthPct").value}% · 가격 ${$("pricePct").value}% · 버닝 ${on("burnOn") ? opt("burnMult").replace("성장 ", "") : "끔"}`);
    set("limit", `알림 ${on("notifyEnabled") ? "켬" : "끔"} · 경고 ${$("warnPercent").value}%${direct() ? " · 한도 직접 입력" : ""}`);
    set("pet", `${$("petSize").value}px · 움직임 ${opt("wanderLevel")} · 야생 ${opt("wildLevel")}${on("quietOn") ? " · 방해 금지" : ""}`);
    set("app", `${opt("pollMinutes")} 갱신 · 자동 시작 ${on("autoLaunch") ? "켬" : "끔"} · ${$("hotkeyRec").textContent.trim() || "단축키 없음"}`);
    set("online", `${on("onlineOn") ? "켬" : "끔"}${$("onlineRelay").value.trim() ? " · 다른 서버" : ""}`);
    set("paths", `로그 ${oks("pathLogs")}곳 · 사용률 ${oks("pathQuota")}곳`);
    set("tools", "🪜 사다리 타기");
    set("data", "저장 폴더 · 백업 · 초기화");
  }

  let first = true;
  document.addEventListener("input", sum);
  document.addEventListener("change", sum);
  window.ptb.onSettings(() => setTimeout(() => {
    // 한도 방식을 고른 적이 없으면 — 직접 넣어 둔 값이 있으면 그쪽을 먼저 보여 준다
    if (first && !st.limPane && direct()) pane("direct");
    first = false;
    sum();
  }, 0));
  const watch = new MutationObserver(sum);
  for (const id of ["pathLogs", "pathQuota", "hotkeyRec"]) watch.observe($(id), { childList: true, characterData: true, subtree: true });
  sum();
})();
