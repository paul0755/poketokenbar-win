"use strict";
/**
 * 🧠 오늘의 개발 퀴즈 — 스톱 앤 고(main/quiz.js). 상점 탭의 "🧠 오늘의 퀴즈"(상점 · 길드 몰 옆, 바꾸기는 mall.js).
 * 오늘 판을 아직 안 끝냈으면 그 단추와 위 탭 줄의 "상점"에 점.
 * 쉬움 → 보통 → 어려움 세 문제. 맞힐 때마다 🛑 스톱(쌓은 판돈 받기) 또는 ▶ 고(다음 문제). 틀리면 판돈을 잃는다.
 * 판이 끝나면(틀림 · 스톱) 못 푼 뒤 문제도 정답 · 해설과 함께 아래에 펼친다.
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
  let go = ""; // ▶ 고를 누른 자리("날:단계") — 다음 문제를 펼친다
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

  /** 고르는 중인지(맞힌 뒤 스톱 · 고를 아직 안 정함) */
  const deciding = () => qz && !qz.done && qz.stage > 0 && go !== `${qz.day}:${qz.stage}`;

  function ladder() {
    return `<div class="qzlad">` + qz.steps.map((s, k) => {
      let st = "lock";
      if (s.pick != null) st = s.ok ? "ok" : "no";
      else if (s.now) st = deciding() ? "next" : "now";
      const mark = st === "ok" ? "✓" : st === "no" ? "✗" : NUM[k];
      return `<div class="qzst ${st}"><span class="n">${mark}</span><span class="t">${esc(s.tierName)} · ${esc(s.cat)}</span><b>${cur()}${s.pot}</b></div>`;
    }).join(`<i class="qzar">›</i>`) + `</div>`;
  }

  /** 푼 문제 하나 — 정답 · 내 답 · 해설. rest 면 못 푼 문제(정답만 밝힘) */
  function solved(s) {
    const tag = s.rest ? `<div class="qzrt">${NUM[qz.steps.indexOf(s)] || ""} ${esc(s.tierName)} · ${esc(s.cat)}</div>` : "";
    return `<div class="qzdone${s.rest ? " rest" : ""}">${tag}<div class="qzq">${esc(s.q)}</div><div class="qzc">` +
      s.choices.map((t, i) => `<div class="qzb ${i === s.answer ? "right" : i === s.pick ? "wrong" : "dim"}"><span class="k">${ABCD[i]}</span>${esc(t)}</div>`).join("") +
      `</div><div class="qze">💡 ${esc(s.e)}</div></div>`;
  }

  function today() {
    const c = cur();
    const steps = qz.steps;
    let h = ladder();
    const got = qz.got && qz.got.length ? `<span class="qzgot">받은 보상 ${esc(qz.got.join(" · "))}</span>` : "";
    if (qz.done) {
      const lost = qz.result === "fail" && qz.stage > 0 ? steps[qz.stage - 1].pot : 0;
      const msg = qz.result === "clear" ? "🏆 세 문제 모두 맞혔어요!" : qz.result === "stop" ? `🛑 스톱 — ${qz.stage}문제까지 맞히고 멈췄어요` : lost ? `❌ 아쉬워요 — 판돈 ${c}${lost} 날아갔어요` : "❌ 아쉬워요 — 첫 문제부터 틀렸어요";
      h += `<div class="qzres ${qz.result === "fail" ? "no" : "ok"}">${msg}${got}</div>`;
      if (!qz.paid && qz.result !== "fail") h += `<div class="qzwait">🪙 코인을 아직 받지 못했어요 — 서버에 연결되면 저절로 받아요</div>`;
      h += steps.filter((s) => s.pick != null).map(solved).join("");
      const rest = steps.filter((s) => s.rest);
      if (rest.length) h += `<div class="qzresth">🔓 ${qz.result === "fail" ? "틀려서 못 본" : "스톱해서 안 푼"} 문제 — 정답 · 해설</div>` + rest.map(solved).join("");
      h += `<div class="qzfoot">내일 새 문제가 나옵니다</div>`;
      return h;
    }
    if (deciding()) {
      const last = steps[qz.stage - 1];
      const next = steps[qz.stage];
      h += `<div class="qzres ok">✅ 정답!${got}</div>` + solved(last);
      h += `<div class="qzdec"><div class="qzdq">지금 멈추면 <b>${c}${last.pot}</b> · 다음 문제(<b>${esc(next.tierName)} · ${esc(next.cat)}</b>)를 맞히면 <b>${c}${next.pot}</b>, 틀리면 <b class="bad">0</b></div>
        <div class="qzdb"><button class="qzstop" id="qzStop" ${busy ? "disabled" : ""}>🛑 스톱 — ${c}${last.pot} 받기</button><button class="qzgo" id="qzGo" ${busy ? "disabled" : ""}>▶ 고!</button></div></div>`;
      return h;
    }
    const s = steps.find((x) => x.now);
    h += `<div class="qzq">${esc(s.q)}</div><div class="qzc">` +
      s.choices.map((t, i) => `<button class="qzb" data-i="${i}" ${busy ? "disabled" : ""}><span class="k">${ABCD[i]}</span>${esc(t)}</button>`).join("") + `</div>`;
    h += qz.stage === 0
      ? `<div class="qzfoot">스톱 앤 고 — 쉬움 → 보통 → 어려움. 맞힐 때마다 🛑 스톱하면 쌓은 코인을 받고, ▶ 고하면 다음 문제로. 틀리면 그날 판돈을 잃어요 · 첫 문제를 ${qz.every || 7}일 연속 맞히면 ⚡ 메가 에너지 + ${c}${qz.bonus || 30}</div>`
      : `<div class="qzfoot">맞히면 ${c}${s.pot} · 틀리면 0</div>`;
    return h;
  }

  /** 🌱 잔디 — 열은 주(일 → 토), 맨 오른쪽 열이 이번 주. 칸 = 하루, 맞힌 문제 수만큼 진하게 */
  function grass() {
    const got = new Map((qz.grass || []).map(([d, n, r]) => [d, { n, r }]));
    const start = shift(qz.day, -wday(qz.day) - (WEEKS - 1) * 7);
    let cells = "", months = "", lastM = -9;
    let played = 0, clear = 0;
    for (const [d, g] of got) if (d >= start) { played++; if (g.n >= 3) clear++; }
    for (let w = 0; w < WEEKS; w++) {
      let label = "";
      for (let r = 0; r < 7; r++) {
        const d = shift(start, w * 7 + r);
        if (d > qz.day) { cells += `<i class="qzg blank"></i>`; continue; }
        const [, mm, dd] = d.split("-").map(Number);
        if ((dd === 1 || (w === 0 && r === 0)) && w - lastM >= 3) { label = `${mm}월`; lastM = w; }
        const g = got.get(d);
        const lv = !g ? "g0" : g.n >= 3 ? "g3" : g.n === 2 ? "g2" : g.n === 1 ? "g1" : "gx"; // gx — 풀었지만 하나도 못 맞힘
        const what = !g ? (d === qz.day ? "아직 안 풂" : "안 풂") : g.r === "now" ? `푸는 중 · ${g.n}문제 맞힘` : `${g.n}문제 맞힘${RES[g.r] ? ` · ${RES[g.r]}` : ""}`;
        const cls = `qzg ${lv}${d === qz.day ? " today" : ""}${d === (past ? sel : qz.day) ? " sel" : ""}`;
        cells += `<button class="${cls}" data-d="${d}" title="${dayLabel(d)} · ${what}"></button>`;
      }
      months += `<span>${label}</span>`;
    }
    const wk = ["", "월", "", "수", "", "금", ""].map((t) => `<span>${t}</span>`).join("");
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
      const mark = p.ok == null ? "" : p.ok ? `<i class="qzok">✅</i>` : `<i class="qzx">❌ ${esc(p.mine)}</i>`;
      return `<div class="qzp"><div class="qzpd">${esc(p.tierName)} · ${esc(p.cat)} ${mark}</div>
        <div class="qzpq">${esc(p.q)}</div><div class="qzpa">정답 <b>${esc(p.a)}</b></div><div class="qzpe">${esc(p.e)}</div></div>`;
    }).join("");
  }

  function render() {
    const btn = $("shQuizBtn");
    const card = $("quizCard");
    const on = Boolean(qz && qz.on); // 코인 지갑 — 온라인을 켰을 때 · 포켓몬 세계에서만
    btn.hidden = !on;
    $("quizDot").hidden = !on || qz.done;
    $("quizNavDot").hidden = !on || qz.done;
    if (!on) { card.innerHTML = ""; return; }
    btn.title = qz.done ? "오늘 퀴즈는 끝났습니다. 내일 새 문제" : qz.stage ? "스톱? 고? — 오늘의 개발 퀴즈" : "오늘의 개발 퀴즈 — 스톱 앤 고";

    const stat = `<span class="qzstat">${qz.streak ? `🔥 ${qz.streak}일 연속` : "🔥 0일"} · 정답 ${qz.right}번${qz.best ? ` · 최고 ${qz.best}일` : ""}</span>`;
    card.innerHTML = `<div class="qzhead"><b>🧠 오늘의 개발 퀴즈</b>${stat}
      <span class="qznav"><button class="mini" id="qzPast">${past ? "오늘 문제" : "지난 문제"}</button></span></div>` +
      (past ? pastList() : today()) + grass();
    $("qzPast").onclick = () => { past = !past; sel = null; render(); };
    if ($("qzAll")) $("qzAll").onclick = () => { sel = null; render(); };
    for (const b of card.querySelectorAll("button.qzg")) b.onclick = () => pick(b.dataset.d);
    for (const b of card.querySelectorAll("button.qzb")) b.onclick = () => answer(Number(b.dataset.i));
    if ($("qzStop")) $("qzStop").onclick = stop;
    if ($("qzGo")) $("qzGo").onclick = () => { go = `${qz.day}:${qz.stage}`; render(); };
  }

  async function call(fn) {
    if (busy) return null;
    busy = true;
    render();
    try {
      const r = await fn();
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
    if (!r.right) toast(r.lost ? `🧠 아쉬워요 — 판돈 ${cur()}${r.lost} 날아갔어요. 해설을 보고 내일 다시!` : "🧠 아쉬워요 — 해설을 보고 내일 다시!");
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
      if (qz && v && qz.day !== v.day) { past = false; go = ""; sel = null; } // 자정이 지나 새 문제
      qz = v || null;
      render();
    },
  };
})();
