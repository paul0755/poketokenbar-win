"use strict";
/**
 * 🧠 오늘의 개발 퀴즈 — 홈의 "🧠 오늘의 퀴즈" 버튼으로 펼친다(main/quiz.js). 하루 한 문제, 기회 한 번.
 * 아직 안 풀었으면 버튼에 점. 답하면 정답 · 해설과 보상, 지난 7일 문제는 "지난 문제"에서 다시 본다.
 */
(function () {
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const DAYS = ["일", "월", "화", "수", "목", "금", "토"];
  const ABCD = ["A", "B", "C", "D", "E"];
  let qz = null;
  let open = false;
  let past = false;
  let busy = false;

  const dayLabel = (k) => {
    const [y, m, d] = k.split("-").map(Number);
    return `${m}월 ${d}일(${DAYS[new Date(y, m - 1, d).getDay()]})`;
  };

  function render() {
    const btn = $("homeQuiz");
    const card = $("quizCard");
    if (!qz) { btn.hidden = true; card.hidden = true; return; }
    btn.hidden = false;
    btn.classList.toggle("on", open);
    $("quizDot").hidden = qz.done;
    btn.title = qz.done ? (qz.ok ? "오늘 퀴즈 정답! 내일 새 문제" : "오늘 퀴즈는 풀었습니다. 내일 새 문제") : "오늘의 개발 퀴즈 — 하루 한 문제";
    card.hidden = !open;
    if (!open) return;

    const cur = qz.cur || "🍬";
    const c = qz.candy || {};
    const stat = `<span class="qzst">${qz.streak ? `🔥 ${qz.streak}일 연속` : "🔥 0일"} · 정답 ${qz.right}번${qz.best ? ` · 최고 ${qz.best}일` : ""}</span>`;
    let h = `<div class="qzhead"><b>🧠 오늘의 개발 퀴즈</b><span class="qztag t-${qz.tier}">${esc(qz.tierName)}</span><span class="qztag">${esc(qz.cat)}</span>${stat}
      <span class="qznav"><button class="mini" id="qzPast">${past ? "오늘 문제" : "지난 문제"}</button><button class="mini" id="qzClose" title="접기">✕</button></span></div>`;

    if (past) {
      h += `<div class="qzpast">` + qz.past.map((p) => {
        const mark = p.ok == null ? `<i class="qzno">안 풂</i>` : p.ok ? `<i class="qzok">✅ 맞힘</i>` : `<i class="qzx">❌ ${esc(p.mine)}</i>`;
        return `<div class="qzp"><div class="qzpd">${dayLabel(p.day)} · ${esc(p.tierName)} · ${esc(p.cat)} ${mark}</div>
          <div class="qzpq">${esc(p.q)}</div><div class="qzpa">정답 <b>${esc(p.a)}</b></div><div class="qzpe">${esc(p.e)}</div></div>`;
      }).join("") + `</div>`;
    } else {
      h += `<div class="qzq">${esc(qz.q)}</div><div class="qzc">`;
      qz.choices.forEach((t, i) => {
        let cls = "";
        if (qz.done) cls = i === qz.answer ? "right" : i === qz.pick ? "wrong" : "dim";
        h += `<button class="qzb ${cls}" data-i="${i}" ${qz.done || busy ? "disabled" : ""}><span class="k">${ABCD[i]}</span>${esc(t)}</button>`;
      });
      h += `</div>`;
      if (qz.done) {
        h += `<div class="qzres ${qz.ok ? "ok" : "no"}">${qz.ok ? "✅ 정답!" : `❌ 아쉬워요 — 정답은 ${ABCD[qz.answer]}`}${qz.ok && qz.got && qz.got.length ? `<span class="qzgot">받은 보상 ${esc(qz.got.join(" · "))}</span>` : ""}</div>
          <div class="qze">💡 ${esc(qz.e)}</div><div class="qzfoot">내일 새 문제가 나옵니다</div>`;
      } else {
        h += `<div class="qzfoot">기회는 한 번 · 맞히면 ${cur}${c[qz.tier] || 2} · ${qz.every || 7}일 연속 정답마다 ⚡ 메가 에너지 + ${cur}5 · 정답 10 · 50 · 150번과 30일 연속엔 칭호(50번 🤓 뿔테 안경 · 30일 🎧 헤드셋)</div>`;
      }
    }
    card.innerHTML = h;
    $("qzClose").onclick = () => { open = false; render(); };
    $("qzPast").onclick = () => { past = !past; render(); };
    for (const b of card.querySelectorAll(".qzb")) b.onclick = () => answer(Number(b.dataset.i));
  }

  async function answer(i) {
    if (busy || !qz || qz.done) return;
    busy = true;
    render();
    try {
      const r = await window.ptb.quizAnswer(i);
      if (!r || !r.ok) { toast((r && r.reason) || "답하지 못했습니다", "bad"); return; }
      qz = r.quiz;
      toast(r.right ? `🧠 정답! ${r.got.join(" · ")}` : "🧠 아쉬워요 — 해설을 보고 내일 다시!", r.right ? "shiny" : "");
    } finally {
      busy = false;
      render();
    }
  }

  $("homeQuiz").onclick = () => { open = !open; if (open) past = false; render(); };

  window.ptbQuiz = {
    update(v) {
      if (busy) return;
      if (qz && v && qz.day !== v.day) past = false; // 자정이 지나 새 문제
      qz = v || null;
      render();
    },
  };
})();
