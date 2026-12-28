"use strict";
/**
 * 🧠 오늘의 개발 퀴즈 — 스톱 앤 고(main/quiz.js). 상점 탭의 "🧠 오늘의 퀴즈"(상점 · 길드 몰 옆, 바꾸기는 mall.js).
 * 오늘 판을 아직 안 끝냈으면 그 단추와 위 탭 줄의 "상점"에 점.
 * 쉬움 → 보통 → 어려움 세 문제. 맞힐 때마다 🛑 스톱(쌓은 판돈 받기) 또는 ▶ 고(다음 문제). 틀리면 판돈을 잃는다.
 * 판이 끝나면(틀림 · 스톱) 못 푼 뒤 문제도 정답 · 해설과 함께 아래에 펼친다.
 * 📅 주말은 쉰다(잔디의 토 · 일 칸은 흐리게). 🛡 방어권 — 틀리면 쓸지 고른다. 쓰면 다음 문제로, 판돈은 맞힌 수만큼. 코인으로 산다.
 * ⏱ 문제는 "열기"(첫 문제 · ▶ 고)를 눌러야 보이고, 연 때부터 문제마다 15초(main/quiz.js LIMIT). 다 되면 틀린 것(시계는 main 이 잰다).
 * 보상은 🪙 코인(서버 지갑) — 출석처럼 온라인을 켰을 때만 보인다. 아직 안 끝났으면 버튼에 점. 지난 7일 문제는 "지난 문제"에서 다시 본다.
 * 🌱 카드 밑 잔디 — GitHub 처럼 하루 한 칸, 맞힌 문제 수만큼 진한 초록. 칸을 누르면 그날 문제(오늘 칸은 오늘 문제).
 */
(function () {
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const DAYS = ["일", "월", "화", "수", "목", "금", "토"];
  const ABCD = ["A", "B", "C", "D", "E"];
  const NUM = ["①", "②", "③"];
  const RES = { stop: "🛑 스톱", clear: "🏆 올클리어", fail: "❌ 실패" };
  let qz = null;
  let past = false;
  let busy = false;
  let tick = null; // ⏱ 남은 시간 시계
  let sel = null; // 🌱 잔디에서 고른 지난 날 — 지난 문제에 그날만
  const days = new Map(); // 지난 7일 밖의 날 — main 에 물어 온 것
  const WEEKS = 20; // 🌱 잔디 — 몇 주(열)

  /** "YYYY-MM-DD" ± n 일 — 시간대 걱정 없게 UTC 로 */
  const shift = (k, n) => {
    const [y, m, d] = k.split("-").map(Number);
    return new Date(Date.UTC(y, m - 1, d) + n * 864e5).toISOString().slice(0, 10);
  };
  const wday = (k) => {
    const [y, m, d] = k.split("-").map(Number);
    return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  };

  const dayLabel = (k) => {
    const [y, m, d] = k.split("-").map(Number);
    return `${m}월 ${d}일(${DAYS[new Date(y, m - 1, d).getDay()]})`;
  };
  const cur = () => (qz && qz.cur) || "🪙";

  const nowStep = () => (qz && !qz.done ? qz.steps.find((x) => x.now) : null);
  /** 고르는 중인지(맞힌 뒤 스톱 · 고를 아직 안 정함 — 다음 문제를 안 열었다) */
  const deciding = () => qz && !qz.done && qz.stage > 0 && Boolean((nowStep() || {}).closed);
  /** 다음 날이 주말이면 월요일에 */
  const nextDay = () => (wday(qz.day) === 5 || wday(qz.day) === 6 || wday(qz.day) === 0 ? "월요일에" : "내일");

  /** 🛡 방어권 줄 — 몇 개 있나 · 코인으로 사기 */
  function shieldRow() {
    const n = qz.shields || 0;
    const full = n >= (qz.shieldMax || 5);
    return `<div class="qzsh"><span>🛡 방어권 <b>${n}</b>개 <i>틀려도 한 번 더(하루 한 번) · 판돈은 맞힌 수만큼</i></span>
      <button class="mini" id="qzShBuy" ${busy || full ? "disabled" : ""} title="${full ? `${qz.shieldMax || 5}개까지 모아 둘 수 있어요` : "방어권 하나 사기"}">${cur()}${qz.shieldCoins || 15} 사기</button></div>`;
  }

  function ladder() {
    return `<div class="qzlad">` + qz.steps.map((s, k) => {
      let st = "lock";
      if (s.pick != null) st = s.ok ? "ok" : s.shield ? "sh" : "no";
      else if (s.now) st = deciding() ? "next" : "now";
      const mark = st === "ok" ? "✓" : st === "sh" ? "🛡" : st === "no" ? (s.timeout ? "⏰" : "✗") : NUM[k];
      return `<div class="qzst ${st}"><span class="n">${mark}</span><span class="t">${esc(s.tierName)} · ${esc(s.cat)}</span><b>${cur()}${s.pot}</b></div>`;
    }).join(`<i class="qzar">›</i>`) + `</div>`;
  }

  /** 푼 문제 하나 — 정답 · 내 답 · 해설. rest 면 못 푼 문제(정답만 밝힘) */
  function solved(s) {
    const tag = s.rest ? `<div class="qzrt">${NUM[qz.steps.indexOf(s)] || ""} ${esc(s.tierName)} · ${esc(s.cat)}</div>`
      : s.timeout ? `<div class="qzrt late">⏰ ${s.limit}초 안에 답하지 못했어요</div>` : "";
    return `<div class="qzdone${s.rest ? " rest" : ""}">${tag}<div class="qzq">${esc(s.q)}</div><div class="qzc">` +
      s.choices.map((t, i) => `<div class="qzb ${i === s.answer ? "right" : i === s.pick && !s.timeout ? "wrong" : "dim"}"><span class="k">${ABCD[i]}</span>${esc(t)}</div>`).join("") +
      `</div><div class="qze">💡 ${esc(s.e)}</div></div>`;
  }

  function today() {
    const c = cur();
    const steps = qz.steps;
    let h = ladder();
    const got = qz.got && qz.got.length ? `<span class="qzgot">받은 보상 ${esc(qz.got.join(" · "))}</span>` : "";
    if (qz.off) {
      h += `<div class="qzopen off"><div class="qzoq">📅 주말에는 퀴즈가 쉬어요</div>
        <div class="qzot">월요일에 새 문제가 나와요. 🔥 연속 기록은 평일로 세서 금요일 → 월요일도 이어져요</div></div>`;
      return h + shieldRow();
    }
    if (qz.done) {
      const lost = qz.result === "fail" ? qz.pot : 0;
      const late = steps.some((s) => s.timeout);
      const msg = qz.result === "clear" ? "🏆 세 문제 모두 맞혔어요!"
        : qz.result === "stop" && qz.sh != null ? `🛡 방어권으로 이어 가 ${qz.stage}문제 맞혔어요 — ${c}${qz.pot}`
        : qz.result === "stop" ? `🛑 스톱 — ${qz.stage}문제까지 맞히고 멈췄어요`
        : late ? `⏰ 시간 초과 — ${lost ? `판돈 ${c}${lost} 날아갔어요` : "첫 문제를 놓쳤어요"}`
        : lost ? `❌ 아쉬워요 — 판돈 ${c}${lost} 날아갔어요` : "❌ 아쉬워요 — 첫 문제부터 틀렸어요";
      h += `<div class="qzres ${qz.result === "fail" ? "no" : "ok"}">${msg}${got}</div>`;
      if (!qz.paid && qz.result !== "fail") h += `<div class="qzwait">🪙 코인을 아직 받지 못했어요 — 서버에 연결되면 저절로 받아요</div>`;
      h += steps.filter((s) => s.pick != null).map(solved).join("");
      const rest = steps.filter((s) => s.rest);
      if (rest.length) h += `<div class="qzresth">🔓 ${qz.result === "fail" ? "틀려서 못 본" : "스톱해서 안 푼"} 문제 — 정답 · 해설</div>` + rest.map(solved).join("");
      h += `<div class="qzfoot">${nextDay()} 새 문제가 나옵니다</div>`;
      return h + shieldRow();
    }
    const answered = steps.filter((s) => s.pick != null);
    const last = answered[answered.length - 1];
    if (qz.pend) {
      // 🛡 틀렸다 — 방어권을 쓸지 고른다
      const n = qz.shields || 0;
      h += `<div class="qzres no">${last.timeout ? "⏰ 시간 초과" : "❌ 틀렸어요"}${qz.pot ? ` — 이대로면 판돈 ${c}${qz.pot} 날아가요` : ""}</div>` + solved(last);
      h += `<div class="qzdec shd"><div class="qzdq">${qz.last
          ? `🛡 방어권을 쓰면 판돈 <b>${c}${qz.pot}</b> 을 지키고 끝나요`
          : `🛡 방어권을 쓰면 다음 문제에 도전해요 — 판돈은 맞힌 문제 수만큼(지금 <b>${c}${qz.pot}</b>)`} · 남은 방어권 <b>${n}</b>개</div>
        <div class="qzdb"><button class="qzstop" id="qzShNo" ${busy ? "disabled" : ""}>그만하기</button><button class="qzgo" id="qzShYes" ${busy || !n ? "disabled" : ""}>🛡 방어권 쓰기</button></div></div>`;
      return h;
    }
    if (deciding()) {
      const next = nowStep();
      h += (last.ok ? `<div class="qzres ok">✅ 정답!${got}</div>` : `<div class="qzres sh">🛡 방어권으로 넘겼어요</div>`) + solved(last);
      h += `<div class="qzdec"><div class="qzdq">지금 멈추면 <b>${c}${qz.pot}</b> · 다음 문제(<b>${esc(next.tierName)} · ${esc(next.cat)}</b>)를 맞히면 <b>${c}${next.pot}</b>, 틀리면 <b class="bad">0</b></div>
        <div class="qzdb"><button class="qzstop" id="qzStop" ${busy ? "disabled" : ""}>🛑 스톱 — ${c}${qz.pot} 받기</button><button class="qzgo" id="qzGo" ${busy ? "disabled" : ""}>▶ 고! · ⏱ ${next.limit}초</button></div>
        <div class="qzdn">▶ 고를 누르면 문제가 열리고 바로 ⏱ ${next.limit}초가 흘러요 — 연 뒤에는 멈출 수 없어요</div></div>`;
      return h;
    }
    const s = nowStep();
    if (s.closed) {
      if (last) h += `<div class="qzres sh">🛡 방어권으로 넘겼어요 — 다음 문제로</div>` + solved(last); // 첫 문제에서 방어권을 썼다(아직 맞힌 게 없어 스톱은 없다)
      h += `<div class="qzopen"><div class="qzoq">${esc(s.tierName)} · ${esc(s.cat)} 문제가 기다려요</div>
        <div class="qzot">문제를 열면 <b>⏱ ${s.limit}초</b> 안에 답해야 해요. 시간이 지나면 틀린 것으로 쳐요</div>
        <button class="qzgo" id="qzOpen" ${busy ? "disabled" : ""}>▶ 문제 열기</button></div>`;
      h += `<div class="qzfoot">스톱 앤 고 — 쉬움 → 보통 → 어려움, 문제마다 ⏱ ${[...new Set(steps.map((x) => x.limit))].join(" · ")}초. 맞힐 때마다 🛑 스톱하면 쌓은 코인을 받고, ▶ 고하면 다음 문제로. 틀리거나 시간이 지나면 그날 판돈을 잃어요(🛡 방어권이 있으면 한 번 더) · 첫 문제를 평일 ${qz.every || 5}일 연속 맞히면 ⚡ 메가 에너지 + ${c}${qz.bonus || 30} · 📅 주말은 쉬어요</div>`;
      return h + shieldRow();
    }
    const left = Math.max(0, s.until - Date.now());
    h += `<div class="qztime${left <= 5000 ? " hurry" : ""}" id="qzTime"><span class="bar"><i id="qzBar" style="width:${(left / (s.limit * 10)).toFixed(1)}%"></i></span><b id="qzLeft">⏱ ${Math.ceil(left / 1000)}초</b></div>`;
    h += `<div class="qzq">${esc(s.q)}</div><div class="qzc">` +
      s.choices.map((t, i) => `<button class="qzb" data-i="${i}" ${busy ? "disabled" : ""}><span class="k">${ABCD[i]}</span>${esc(t)}</button>`).join("") + `</div>`;
    h += `<div class="qzfoot">맞히면 ${c}${s.pot} · 틀리거나 시간이 지나면 ${qz.stage ? "0" : "끝"}</div>`;
    return h;
  }

  /** 🌱 잔디 — 열은 주(일 → 토), 맨 오른쪽 열이 이번 주. 칸 = 하루, 맞힌 문제 수만큼 진하게 */
  function grass() {
    const got = new Map((qz.grass || []).map(([d, n, r]) => [d, { n, r }]));
    const start = shift(qz.day, -wday(qz.day) - (WEEKS - 1) * 7);
    let cells = "", months = "", lastM = -9; // 첫 열은 곧 다음 달이 오면 이름을 비운다 — 겹쳐서 다음 달이 빠지지 않게
    let played = 0, clear = 0;
    for (const [d, g] of got) if (d >= start) { played++; if (g.n >= 3) clear++; }
    for (let w = 0; w < WEEKS; w++) {
      let label = "";
      for (let r = 0; r < 7; r++) {
        const d = shift(start, w * 7 + r);
        if (d > qz.day) { cells += `<i class="qzg blank"></i>`; continue; }
        const [, mm, dd] = d.split("-").map(Number);
        if ((dd === 1 || (w === 0 && r === 0 && Number(shift(d, 20).split("-")[1]) === mm)) && w - lastM >= 3) { label = `${mm}월`; lastM = w; }
        const g = got.get(d);
        if (!g && (r === 0 || r === 6)) { cells += `<i class="qzg off" title="${dayLabel(d)} · 주말 — 쉬는 날"></i>`; continue; } // 📅 주말
        const lv = !g ? "g0" : g.n >= 3 ? "g3" : g.n === 2 ? "g2" : g.n === 1 ? "g1" : "gx"; // gx — 풀었지만 하나도 못 맞힘
        const what = !g ? (d === qz.day ? "아직 안 풂" : "안 풂") : g.r === "now" ? `푸는 중 · ${g.n}문제 맞힘` : `${g.n}문제 맞힘${RES[g.r] ? ` · ${RES[g.r]}` : ""}`;
        const cls = `qzg ${lv}${d === qz.day ? " today" : ""}${d === (past ? sel : qz.day) ? " sel" : ""}`;
        cells += `<button class="${cls}" data-d="${d}" title="${dayLabel(d)} · ${what}"></button>`;
      }
      months += `<span>${label}</span>`;
    }
    // 맨 앞 빈 칸은 위의 월 이름 줄 자리 — 빼면 요일이 한 줄씩 밀린다
    const wk = `<span></span>${DAYS.map((t, r) => `<span${r === 0 || r === 6 ? ' class="off"' : ""}>${t}</span>`).join("")}`;
    return `<div class="qzgrass" style="--w:${WEEKS}">
      <div class="qzgh"><b>🌱 퀴즈 잔디</b><span><b>${played}</b>일 풀었어요${clear ? ` · 🏆 <b>${clear}</b>일 올클리어` : ""}</span></div>
      <div class="qzgbody"><div class="qzgw">${wk}</div><div class="qzgmain"><div class="qzgm">${months}</div><div class="qzgg">${cells}</div></div></div>
      <div class="qzgl"><span>칸을 누르면 그날 문제를 봐요</span>
      <span class="qzglv">적게 <i class="qzg g0"></i><i class="qzg g1"></i><i class="qzg g2"></i><i class="qzg g3"></i> 많이</span></div></div>`;
  }

  /** 잔디 칸을 눌렀을 때 — 오늘이면 오늘 문제, 지난 날이면 그날만 */
  async function pick(d) {
    if (d === qz.day) { past = false; sel = null; render(); return; }
    past = true;
    sel = d;
    render();
    if (qz.past.some((x) => x.day === d) || days.has(d)) return;
    const r = await window.ptb.quizDay(d);
    if (!r || !r.ok) { toast((r && r.reason) || "볼 수 없는 날입니다", "bad"); sel = null; render(); return; }
    days.set(d, r.day);
    if (sel === d) render();
  }

  function pastList() {
    if (sel) {
      const d = qz.past.find((x) => x.day === sel) || days.get(sel);
      if (!d) return `<div class="qzpast"><div class="qzpday">${dayLabel(sel)} · 불러오는 중…</div></div>`;
      return `<div class="qzpast">` + dayBlock(d) + `<button class="mini qzall" id="qzAll">지난 7일 모두 보기</button></div>`;
    }
    return `<div class="qzpast">` + qz.past.map(dayBlock).join("") + `</div>`;
  }

  /** 지난 하루 — 날짜 · 결과, 세 문제의 정답 · 해설(내 답이 틀렸으면 같이) */
  function dayBlock(d) {
    const head = `<div class="qzpday">${dayLabel(d.day)}${d.result ? ` · ${RES[d.result] || ""}` : ` · <i class="qzno">안 풂</i>`}</div>`;
    return head + d.qs.map((p) => {
      const mark = p.ok == null ? "" : p.ok ? `<i class="qzok">✅</i>` : `<i class="qzx">❌ ${esc(p.mine)}${p.shield ? " · 🛡 방어권" : ""}</i>`;
      return `<div class="qzp"><div class="qzpd">${esc(p.tierName)} · ${esc(p.cat)} ${mark}</div>
        <div class="qzpq">${esc(p.q)}</div><div class="qzpa">정답 <b>${esc(p.a)}</b></div><div class="qzpe">${esc(p.e)}</div></div>`;
    }).join("");
  }

  function render() {
    const btn = $("shQuizBtn");
    const card = $("quizCard");
    const on = Boolean(qz && qz.on); // 코인 지갑 — 온라인을 켰을 때 · 포켓몬 세계에서만
    btn.hidden = !on;
    $("quizDot").hidden = !on || qz.done || qz.off; // 📅 주말은 점 없음
    $("quizNavDot").hidden = !on || qz.done || qz.off;
    if (!on) { card.innerHTML = ""; return; }
    btn.title = qz.off ? "주말에는 퀴즈가 쉽니다. 월요일에 새 문제" : qz.done ? `오늘 퀴즈는 끝났습니다. ${nextDay()} 새 문제` : qz.stage ? "스톱? 고? — 오늘의 개발 퀴즈" : "오늘의 개발 퀴즈 — 스톱 앤 고";

    const stat = `<span class="qzstat">${qz.streak ? `🔥 ${qz.streak}일 연속` : "🔥 0일"} · 정답 ${qz.right}번${qz.best ? ` · 최고 ${qz.best}일` : ""}</span>`;
    card.innerHTML = `<div class="qzhead"><b>🧠 오늘의 개발 퀴즈</b>${stat}
      <span class="qznav"><button class="mini" id="qzPast">${past ? "오늘 문제" : "지난 문제"}</button></span></div>` +
      (past ? pastList() : today()) + grass();
    $("qzPast").onclick = () => { past = !past; sel = null; render(); };
    if ($("qzAll")) $("qzAll").onclick = () => { sel = null; render(); };
    for (const b of card.querySelectorAll("button.qzg")) b.onclick = () => pick(b.dataset.d);
    for (const b of card.querySelectorAll("button.qzb")) b.onclick = () => answer(Number(b.dataset.i));
    if ($("qzStop")) $("qzStop").onclick = stop;
    for (const id of ["qzGo", "qzOpen"]) if ($(id)) $(id).onclick = openQ;
    if ($("qzShYes")) $("qzShYes").onclick = () => useShield(true);
    if ($("qzShNo")) $("qzShNo").onclick = () => useShield(false);
    if ($("qzShBuy")) $("qzShBuy").onclick = buyShield;
    clock();
  }

  /** ⏱ 남은 시간 — 지난 문제를 보고 있어도 시계는 간다. 다 되면 main 에 알린다(main 도 따로 잰다) */
  function clock() {
    clearInterval(tick);
    tick = null;
    const s = nowStep();
    if (!s || s.closed || !s.until) return;
    const step = () => {
      const left = Math.max(0, s.until - Date.now());
      if ($("qzLeft")) $("qzLeft").textContent = `⏱ ${Math.ceil(left / 1000)}초`;
      if ($("qzBar")) $("qzBar").style.width = `${(left / (s.limit * 10)).toFixed(1)}%`;
      if ($("qzTime")) $("qzTime").classList.toggle("hurry", left <= 5000);
      if (left > 0) return;
      clearInterval(tick);
      tick = null;
      timeUp();
    };
    tick = setInterval(step, 200);
    step();
  }

  async function timeUp() {
    if (busy) { setTimeout(timeUp, 400); return; }
    if (!nowStep() || nowStep().closed) return;
    await answer(null);
  }

  async function openQ() {
    await call(() => window.ptb.quizOpen());
  }

  /** 🛡 틀린 뒤 — 방어권 쓰기 · 그만하기 */
  async function useShield(use) {
    const r = await call(() => window.ptb.quizShield(use));
    if (!r) return;
    const extra = r.got && r.got.length ? ` · ${r.got.join(" · ")}` : "";
    if (!r.used) toast(r.lost ? `🧠 아쉬워요 — 판돈 ${cur()}${r.lost} 날아갔어요. 해설을 보고 ${nextDay()} 다시!` : `🧠 아쉬워요 — 해설을 보고 ${nextDay()} 다시!`);
    else if (r.result === "stop") toast(`🛡 방어권으로 판돈을 지켰어요${extra}`, "shiny");
    else toast("🛡 방어권을 썼어요 — 다음 문제로!", "shiny");
  }

  async function buyShield() {
    const r = await call(() => window.ptb.quizShieldBuy());
    if (!r) return;
    toast(`🛡 방어권을 샀어요 (${cur()}${r.paid} · 남은 ${cur()}${r.balance})`, "shiny");
    if (window.ptbMall) window.ptbMall.open(); // 위의 🪙 잔액을 새로
  }

  async function call(fn) {
    if (busy) return null;
    busy = true;
    render();
    try {
      const r = await fn();
      if (r && r.quiz) qz = r.quiz;
      if (!r || !r.ok) { toast((r && r.reason) || "하지 못했습니다", "bad"); return null; }
      qz = r.quiz;
      if (qz.done && window.ptbMall) window.ptbMall.open(); // 위의 🪙 잔액을 새로
      return r;
    } finally {
      busy = false;
      render();
    }
  }

  async function answer(i) {
    if (!qz || qz.done) return;
    const r = await call(() => window.ptb.quizAnswer(i));
    if (!r) return;
    const extra = r.got && r.got.length ? ` · ${r.got.join(" · ")}` : "";
    if (r.pend) toast(`${r.timeout ? "⏰ 시간 초과" : "❌ 틀렸어요"} — 🛡 방어권을 쓸지 골라 주세요`);
    else if (r.timeout) toast(r.lost ? `⏰ 시간 초과 — 판돈 ${cur()}${r.lost} 날아갔어요. 해설을 보고 ${nextDay()} 다시!` : `⏰ 시간 초과 — 해설을 보고 ${nextDay()} 다시!`);
    else if (!r.right) toast(r.lost ? `🧠 아쉬워요 — 판돈 ${cur()}${r.lost} 날아갔어요. 해설을 보고 ${nextDay()} 다시!` : `🧠 아쉬워요 — 해설을 보고 ${nextDay()} 다시!`);
    else if (r.result === "clear") toast(r.sent ? `🏆 세 문제 모두 정답!${extra}` : "🏆 세 문제 모두 정답! 코인은 서버에 연결되면 받아요", "shiny");
    else toast(`🧠 정답! 스톱? 고?${extra}`, "shiny");
  }

  async function stop() {
    const r = await call(() => window.ptb.quizStop());
    if (r) toast(r.sent ? `🛑 스톱 — ${r.got.join(" · ")} 받았어요` : `🛑 스톱 — 코인은 서버에 연결되면 받아요${r.reason ? ` (${r.reason})` : ""}`, r.sent ? "shiny" : "");
  }

  window.ptbQuiz = {
    update(v) {
      if (busy) return;
      if (qz && v && qz.day !== v.day) { past = false; sel = null; } // 자정이 지나 새 문제
      qz = v || null;
      render();
    },
  };
})();
