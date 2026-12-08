"use strict";
/**
 * 💎 메가진화 컷인 — 디지털 월드 필살기 컷인(digibattle.js drawCut)과 같은 꼴.
 *
 *   비스듬한 띠가 열린다 → 메가진화하는 쪽에서 원래 모습(도트)이 미끄러져 들어온다
 *   → 키스톤 빛이 깜빡이며 두 모습이 번갈아 보이다가 하얗게 터지고 3D 메가 모습이 된다
 *   → 반대쪽에서 "메가진화" · 메가 이름이 들어온다 → 띠가 닫힌다
 *
 * 그리는 곳(host)은 overflow: hidden 인 장면 — 결투 무대(#arena) · 레이드 방(#bsRoom).
 * 타이밍은 전부 CSS 애니메이션(megacut.css). 여기서는 판을 깔고, 끝나면 치운다.
 *
 *   await window.ptbMegaCut.play(host, { from, to, name, stone, side })
 *     from — 원래 모습 그림(도트 앞모습)   to — 메가 모습 그림(3D 앞모습)
 *     side — 0 이면 왼쪽(내 쪽)에서, 1 이면 오른쪽(상대)에서 들어온다
 *
 * ✨ Z기술도 같은 띠를 쓴다 — { to: 지금 모습, name: Z기술 이름, label: "Z파워 ✦ 크로스촙", z: 타입 키 }.
 *     모습은 바뀌지 않고, 띠 · 빛이 그 타입 색으로 물든다(megacut.css 의 .mc-cut.z)
 *
 * ✨ Z기술은 기술 연출(moves.js) 위에 두 장면을 더 얹는다 — 보통 기술과 한눈에 달라 보이게:
 *   await zCharge(host, body, type)   쓰는 아이에게 금빛 · 타입 색 기운이 모여든다(컷인 뒤, 기술 앞)
 *   zHit(host, body, type, delay)     맞는 순간 장면이 하얗게 번쩍이고, 맞는 아이 자리에서 큰 폭발 · 충격파 · 빛줄기,
 *                                     장면이 크게 흔들린다. delay — 기술 연출이 맞히는 시점(물리 250 · 특수 560ms)
 *   body 는 .fbody(그림 칸). 자리는 host 기준으로 잰다
 */
(function () {
  const DUR = 2300; // megacut.css 의 --d 와 같다
  /** ✨ Z기술 띠 색 — 타입 */
  const Z_COLOR = {
    normal: "#c8c8a8", fighting: "#e0563c", flying: "#a890f0", poison: "#b45ad0", ground: "#e0c068", rock: "#c8a838",
    bug: "#a8c020", ghost: "#8a6ad0", steel: "#b8c8d8", fire: "#ff7a30", water: "#4a9aff", grass: "#5ad060",
    electric: "#ffd030", psychic: "#ff5a90", ice: "#80e0e8", dragon: "#7a50ff", dark: "#8a6a58", fairy: "#ff9ad8",
  };
  const esc = (t) => String(t ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

  /** 그림을 미리 받아 둔다 — 띠가 열린 뒤에 그림이 늦게 뜨면 빈 띠만 지나간다 */
  const load = (src) =>
    new Promise((res) => {
      if (!src) return res();
      const im = new Image();
      im.onload = im.onerror = () => res();
      im.src = src;
      setTimeout(res, 1500);
    });

  async function play(host, o = {}) {
    if (!host || !o.to) return;
    await Promise.all([load(o.from), load(o.to)]);
    host.querySelectorAll(".mc-cut").forEach((x) => x.remove());
    const el = document.createElement("div");
    el.className = "mc-cut" + (o.side === 1 ? " right" : "") + (o.z ? " z" : "");
    el.style.setProperty("--d", DUR + "ms");
    if (o.z) el.style.setProperty("--zc", Z_COLOR[o.z] || "#ffd84a");
    el.innerHTML = `
      <div class="mc-band"><i class="mc-ln"></i>
        <div class="mc-pic">
          <i class="mc-orb"></i>
          ${o.from ? `<img class="a" src="${esc(o.from)}" alt="">` : ""}
          <img class="b${o.from ? "" : " only"}" src="${esc(o.to)}" alt="">
        </div>
        <div class="mc-nm"><small>${esc(o.label || (o.stone ? o.stone + " ✦ " : "") + (o.primal ? "원시회귀" : "메가진화"))}</small><b>${esc(o.name || "")}</b></div>
      </div>
      <i class="mc-flash"></i>`;
    host.appendChild(el);
    await new Promise((res) => setTimeout(res, DUR));
    el.remove();
  }

  /** body 의 가운데(host 기준)와 크기 */
  function spot(host, body) {
    const h = host.getBoundingClientRect();
    const b = body.getBoundingClientRect();
    return { x: b.left - h.left + b.width / 2, y: b.top - h.top + b.height * 0.62, s: Math.max(40, b.width * 0.9) };
  }
  function layer(host, body, cls, type, html) {
    const p = spot(host, body);
    const el = document.createElement("div");
    el.className = cls;
    el.style.setProperty("--zc", Z_COLOR[type] || "#ffd84a");
    el.style.left = p.x + "px";
    el.style.top = p.y + "px";
    el.style.setProperty("--s", p.s + "px");
    el.innerHTML = html;
    host.appendChild(el);
    return el;
  }
  const rays = (n, cls) => Array.from({ length: n }, (_, i) => `<i class="${cls}" style="--a:${Math.round((360 / n) * i + (i % 2) * 9)}deg;--k:${i % 3}"></i>`).join("");

  const Z_CHARGE = 820; // megacut.css 의 .zc-* 와 같다
  const Z_HIT = 1150; // megacut.css 의 .zh-* 와 같다

  /** ✨ 기운이 모여든다 — 고리가 좁혀 오고 빛 알갱이가 빨려 들어간다. 그 아이는 금빛으로 빛난다 */
  async function zCharge(host, body, type) {
    if (!host || !body) return;
    const el = layer(host, body, "zc-fx", type, `<i class="zc-ring"></i><i class="zc-ring b"></i>${rays(14, "zc-dot")}<i class="zc-core"></i>`);
    body.classList.remove("zglow");
    void body.offsetWidth;
    body.classList.add("zglow");
    body.style.setProperty("--zc", Z_COLOR[type] || "#ffd84a");
    await new Promise((res) => setTimeout(res, Z_CHARGE));
    el.remove();
  }

  /** ✨ 맞는 순간 — 번쩍 · 폭발 · 충격파 셋 · 빛줄기 · 크게 흔들림 */
  function zHit(host, body, type, delay = 0) {
    if (!host || !body) return;
    setTimeout(() => {
      const el = layer(host, body, "zh-fx", type, `<i class="zh-ball"></i><i class="zh-wave"></i><i class="zh-wave b"></i><i class="zh-wave c"></i>${rays(16, "zh-ray")}`);
      const flash = document.createElement("i");
      flash.className = "zh-flash";
      flash.style.setProperty("--zc", Z_COLOR[type] || "#ffd84a");
      host.appendChild(flash);
      host.classList.remove("zquake");
      void host.offsetWidth;
      host.classList.add("zquake");
      setTimeout(() => { el.remove(); flash.remove(); host.classList.remove("zquake"); }, Z_HIT);
    }, delay);
  }

  window.ptbMegaCut = { play, DUR, zCharge, zHit, Z_CHARGE, Z_HIT };
})();
