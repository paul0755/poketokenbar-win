/* 🪜 사다리 타기 — 설정 창(settings.html)의 한 칸. 커피 내기 · 당번 정하기 같은 걸 정하는 놀이.
 * 앱 세이브 · 서버와 상관없다. 적어 둔 이름 · 결과만 이 PC 에 기억한다(localStorage). */
(() => {
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  // 설정 창에는 알림(toast)이 없다 — 창 아래에 잠깐 띄운다
  const say = (m, k) => {
    if (typeof window.toast === "function") return window.toast(m, k);
    let el = document.getElementById("ldToast");
    if (!el) {
      el = document.createElement("div");
      el.id = "ldToast";
      el.className = "ld-toast";
      document.body.appendChild(el);
    }
    el.textContent = m;
    el.classList.toggle("hot", k === "shiny");
    el.classList.toggle("bad", k === "bad");
    el.classList.add("on");
    clearTimeout(say.t);
    say.t = setTimeout(() => el.classList.remove("on"), 2600);
  };
  const view = $("ldView");
  if (!view) return;

  const MIN = 2, MAX = 10, ROWS = 12;
  const COLORS = ["#ffcb05", "#4a9eff", "#4ade80", "#ff5a5a", "#c084fc", "#22d3ee", "#ffa245", "#f472b6", "#a3e635", "#e2e8f0"];
  const KEY = "ptb.ladder";

  const st = { n: 4, names: [], prizes: [], hide: false, made: false, open: false, rungs: new Map(), rides: [] };
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || "null");
    if (s) Object.assign(st, { n: s.n, names: s.names || [], prizes: s.prizes || [], hide: !!s.hide });
  } catch {}
  st.n = Math.max(MIN, Math.min(MAX, st.n | 0 || 4));
  const keep = () => {
    try { localStorage.setItem(KEY, JSON.stringify({ n: st.n, names: st.names, prizes: st.prizes, hide: st.hide })); } catch {}
  };
  const nameOf = (i) => (st.names[i] || "").trim() || `${i + 1}번`;
  const prizeOf = (i) => (st.prizes[i] || "").trim() || "통과";
  const BLANK = ["통과", "꽝", "-", "x", "X"];
  const hot = (p) => !BLANK.includes(p); // 걸리면 뭔가 하는 칸(☕ 커피 같은)

  /* ---------------- 사다리 만들기 ---------------- */

  /** 가로줄 — 칸(g: g번 줄과 g+1번 줄 사이)마다 2개 이상, 옆 칸과 같은 높이에는 놓지 않는다 */
  function makeRungs() {
    const m = new Map();
    const has = (r, g) => g >= 0 && g < st.n - 1 && m.has(r + ":" + g);
    const put = (r, g) => m.set(r + ":" + g, (Math.random() - 0.5) * 0.45); // 높이를 조금씩 흔든다(줄 순서는 그대로)
    for (let r = 0; r < ROWS; r++) for (let g = 0; g < st.n - 1; g++) if (!has(r, g - 1) && Math.random() < 0.36) put(r, g);
    for (let g = 0; g < st.n - 1; g++) {
      let k = 0;
      for (let r = 0; r < ROWS; r++) if (has(r, g)) k++;
      for (let tries = 0; k < 2 && tries < 50; tries++) {
        const r = (Math.random() * ROWS) | 0;
        if (!has(r, g) && !has(r, g - 1) && !has(r, g + 1)) { put(r, g); k++; }
      }
    }
    return m;
  }

  /** c 번 줄에서 출발해 내려간 길 — 끝 줄과 지나간 점들 */
  function trace(c, geo) {
    const pts = [[geo.x(c), geo.top]];
    for (let r = 0; r < ROWS; r++) {
      const g = st.rungs.has(r + ":" + (c - 1)) ? c - 1 : st.rungs.has(r + ":" + c) ? c : -1;
      if (g < 0) continue;
      const y = geo.y(r, g);
      const to = g === c ? c + 1 : c - 1;
      pts.push([geo.x(c), y], [geo.x(to), y]);
      c = to;
    }
    pts.push([geo.x(c), geo.bot]);
    return { end: c, pts };
  }

  /* ---------------- 그리기 ---------------- */

  function geom() {
    const w = $("ldSvg").clientWidth || 360;
    const h = 230;
    const cw = w / st.n;
    const top = 6, bot = h - 6;
    const step = (bot - top) / (ROWS + 1);
    return {
      w, h, top, bot,
      x: (i) => cw * (i + 0.5),
      y: (r, g) => top + step * (r + 1 + (st.rungs.get(r + ":" + g) || 0)),
    };
  }

  function drawSvg() {
    const svg = $("ldSvg");
    const geo = geom();
    svg.setAttribute("viewBox", `0 0 ${geo.w} ${geo.h}`);
    svg.setAttribute("height", geo.h);
    let s = "";
    for (let i = 0; i < st.n; i++) s += `<line class="ld-pole" x1="${geo.x(i)}" y1="${geo.top}" x2="${geo.x(i)}" y2="${geo.bot}"/>`;
    if (st.made) {
      for (const [k] of st.rungs) {
        const [r, g] = k.split(":").map(Number);
        const y = geo.y(r, g);
        s += `<line class="ld-rung" x1="${geo.x(g)}" y1="${y}" x2="${geo.x(g + 1)}" y2="${y}"/>`;
      }
    }
    svg.innerHTML = s;
    if (st.made) for (const c of st.rides) addPath(c, geo, false);
  }

  /** 탄 길 하나 — 새로 탄 길은 위에서부터 그려지며 내려간다 */
  function addPath(c, geo, animate) {
    const el = document.createElementNS("http://www.w3.org/2000/svg", "polyline");
    el.setAttribute("class", "ld-path");
    el.setAttribute("points", trace(c, geo).pts.map((q) => q.join(",")).join(" "));
    el.setAttribute("stroke", COLORS[c % COLORS.length]);
    $("ldSvg").appendChild(el);
    if (!animate) return;
    const len = el.getTotalLength();
    el.style.strokeDasharray = len;
    el.style.strokeDashoffset = len;
    el.getBoundingClientRect(); // 처음 자리를 잡아 둬야 줄이 그려지며 내려간다
    el.style.transition = `stroke-dashoffset ${Math.min(2.2, 0.9 + len / 900)}s linear`;
    el.style.strokeDashoffset = 0;
  }

  const ends = () => {
    const geo = geom();
    const m = new Map(); // 끝 줄 → 출발 줄
    for (const c of st.rides) m.set(trace(c, geo).end, c);
    return m;
  };

  function render(svg = true) {
    view.classList.toggle("made", st.made);
    $("ldN").textContent = st.n + "명";
    $("ldMinus").disabled = st.made || st.n <= MIN;
    $("ldPlus").disabled = st.made || st.n >= MAX;
    $("ldHide").checked = st.hide;
    const cols = `repeat(${st.n}, minmax(0, 1fr))`;
    $("ldTop").style.gridTemplateColumns = cols;
    $("ldBot").style.gridTemplateColumns = cols;
    const landed = ends();

    $("ldTop").innerHTML = Array.from({ length: st.n }, (_, i) => {
      if (!st.made) return `<input class="ld-in" data-i="${i}" maxlength="10" placeholder="이름 ${i + 1}" value="${esc(st.names[i] || "")}">`;
      const rode = st.rides.includes(i);
      return `<button class="ld-who${rode ? " rode" : ""}" data-i="${i}" style="--c:${COLORS[i % COLORS.length]}" title="${esc(nameOf(i))} — ${rode ? "탔습니다" : "눌러서 타기"}">${esc(nameOf(i))}</button>`;
    }).join("");

    $("ldBot").innerHTML = Array.from({ length: st.n }, (_, i) => {
      if (!st.made) return `<input class="ld-in" data-p="${i}" maxlength="12" placeholder="결과 ${i + 1}" value="${esc(st.prizes[i] || "")}">`;
      const from = landed.get(i);
      const shown = from != null || !st.hide;
      const c = from != null ? ` style="--c:${COLORS[from % COLORS.length]}"` : "";
      return `<span class="ld-prize${from != null ? " hit" : ""}"${c} title="${shown ? esc(prizeOf(i)) : "가려 둔 결과"}">${shown ? esc(prizeOf(i)) : "?"}</span>`;
    }).join("");

    const geo = geom();
    $("ldRes").innerHTML = st.rides
      .map((c) => `<div${hot(prizeOf(trace(c, geo).end)) ? ' class="hot"' : ""}><i style="background:${COLORS[c % COLORS.length]}"></i><b>${esc(nameOf(c))}</b><span>→</span><em>${esc(prizeOf(trace(c, geo).end))}</em></div>`)
      .join("");
    $("ldRes").hidden = !st.rides.length;

    $("ldMake").hidden = st.made;
    $("ldAll").hidden = !st.made || st.rides.length >= st.n;
    $("ldShow").hidden = !st.made || st.open;
    $("ldRe").hidden = !st.made;
    $("ldEdit").hidden = !st.made;
    $("ldQuick").hidden = st.made;
    $("ldCover").hidden = !st.made || st.open;
    if (svg) drawSvg();
  }

  /* ---------------- 타기 ---------------- */

  function ride(i, quiet) {
    if (!st.made || st.rides.includes(i)) return;
    st.open = true;
    st.rides.push(i);
    render(false);
    const geo = geom();
    addPath(i, geo, true);
    const end = trace(i, geo).end;
    if (!quiet) setTimeout(() => say(`🪜 ${nameOf(i)} → ${prizeOf(end)}`, hot(prizeOf(end)) ? "shiny" : ""), 900);
  }

  async function rideAll() {
    const b = $("ldAll");
    if (b.dataset.going) return;
    b.dataset.going = "1";
    try {
      for (let i = 0; i < st.n; i++) {
        if (!st.made) break; // 그 사이 고치기를 눌렀다
        if (st.rides.includes(i)) continue;
        ride(i, true);
        await new Promise((r) => setTimeout(r, 450));
      }
      // 다 탔으면 걸린 사람만 한 번 더 알려 준다
      const geo = geom();
      const won = st.rides.map((c) => [nameOf(c), prizeOf(trace(c, geo).end)]).filter(([, p]) => hot(p));
      if (st.made && won.length) setTimeout(() => say("🎉 " + won.map(([n, p]) => `${n} → ${p}`).join(" · "), "shiny"), 1200);
    } finally {
      delete b.dataset.going;
    }
  }

  /* ---------------- 단추 ---------------- */

  function make() {
    st.rungs = makeRungs();
    st.rides = [];
    st.open = false;
    st.made = true;
    keep();
    render();
  }

  function setN(n) {
    st.n = Math.max(MIN, Math.min(MAX, n));
    keep();
    render();
  }

  /** 결과 칸 미리 채우기 — 자리는 아무 데나(사다리가 섞으니 상관없지만 보기 좋게) */
  function preset(kind) {
    if (kind === "coffee") {
      const hit = (Math.random() * st.n) | 0;
      st.prizes = Array.from({ length: st.n }, (_, i) => (i === hit ? "☕ 커피" : "통과"));
    } else if (kind === "order") {
      st.prizes = Array.from({ length: st.n }, (_, i) => `${i + 1}번째`);
    } else if (kind === "clear") {
      st.names = [];
      st.prizes = [];
    }
    keep();
    render();
  }

  async function fromGuild() {
    const b = $("ldGuild");
    b.disabled = true;
    try {
      const r = window.ptb && window.ptb.guildView ? await window.ptb.guildView() : null;
      if (!r || !r.ok || !r.members || !r.members.length) return say((r && r.reason) || "길드에 들어가 있어야 길드원 이름을 불러옵니다", "bad");
      const ms = [...r.members].sort((a, b) => (b.me ? 1 : 0) - (a.me ? 1 : 0)).slice(0, MAX);
      st.names = ms.map((m) => String(m.trainer || "").slice(0, 10));
      st.n = Math.max(MIN, ms.length);
      keep();
      render();
      if (r.members.length > MAX) say(`길드원이 ${r.members.length}명이라 앞의 ${MAX}명만 넣었습니다`);
    } finally {
      b.disabled = false;
    }
  }

  view.addEventListener("input", (e) => {
    const t = e.target;
    if (t.dataset.i != null) st.names[+t.dataset.i] = t.value;
    else if (t.dataset.p != null) st.prizes[+t.dataset.p] = t.value;
    else return;
    keep();
  });
  view.addEventListener("change", (e) => {
    if (e.target.id !== "ldHide") return;
    st.hide = e.target.checked;
    keep();
    render();
  });
  view.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b || b.disabled) return;
    if (b.classList.contains("ld-who")) return ride(+b.dataset.i);
    switch (b.id) {
      case "ldMinus": return setN(st.n - 1);
      case "ldPlus": return setN(st.n + 1);
      case "ldMake": return make();
      case "ldAll": return rideAll();
      case "ldShow": st.open = true; return render();
      case "ldRe": return make();
      case "ldEdit": st.made = false; st.rides = []; return render();
      case "ldGuild": return fromGuild();
      default: if (b.dataset.preset) return preset(b.dataset.preset);
    }
  });
  $("ldCover").addEventListener("click", () => { st.open = true; render(); });

  // 숨어 있을 때는 폭을 모른다 — 보일 때 · 창 크기가 바뀔 때 다시 그린다
  new ResizeObserver(() => { if (!view.hidden && $("ldSvg").clientWidth) drawSvg(); }).observe($("ldSvg"));
  render();
})();
