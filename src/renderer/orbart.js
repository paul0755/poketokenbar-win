"use strict";
/**
 * 🔮 전설의 구슬 · 조각 그림 — 쪽빛구슬(원시가이오가) · 주홍구슬(원시그란돈) · 유성의 조각(메가레쿠쟈).
 * 메가스톤(💎)과 따로 보이게 상점 · 박스 › 상세의 지닌 물건에서 쓴다.
 *
 * 100×100 SVG 하나. 그린 것은 이 앱의 그림이다(원작 아이템 그림을 따라 그리지 않았다).
 *   쪽빛구슬    깊은 바다색 유리 구슬 — 안에 물결 두 줄이 빛난다
 *   주홍구슬    붉은 용암색 유리 구슬 — 안에 솟은 봉우리와 불씨
 *   유성의 조각 모난 검은 운석 조각 — 초록빛 금이 가 있고 뒤로 빛 꼬리가 흐른다
 */
(function () {
  /** 지닌 물건 id → 그림. 메가스톤이면 없음 */
  const KIND = { "mega-kyogre": "blue", "mega-groudon": "red", "mega-rayquaza": "meteor" };

  function orb(uid, c) {
    const g = `og-${uid}`, h = `oh-${uid}`, a = `oa-${uid}`;
    return `<defs>
        <radialGradient id="${a}" cx="50%" cy="50%" r="50%">
          <stop offset=".62" stop-color="${c.glow}" stop-opacity=".55"/>
          <stop offset="1" stop-color="${c.glow}" stop-opacity="0"/>
        </radialGradient>
        <radialGradient id="${g}" cx="38%" cy="32%" r="72%">
          <stop offset="0" stop-color="${c.hi}"/>
          <stop offset=".45" stop-color="${c.mid}"/>
          <stop offset="1" stop-color="${c.deep}"/>
        </radialGradient>
        <radialGradient id="${h}" cx="50%" cy="50%" r="50%">
          <stop offset="0" stop-color="#fff" stop-opacity=".9"/>
          <stop offset="1" stop-color="#fff" stop-opacity="0"/>
        </radialGradient>
      </defs>
      <circle cx="50" cy="50" r="49" fill="url(#${a})"/>
      <g transform="translate(0 -4)">
        <circle cx="50" cy="54" r="38" fill="url(#${g})" stroke="${c.rim}" stroke-width="2.5"/>
        ${c.mark}
        <ellipse cx="38" cy="36" rx="13" ry="8" fill="url(#${h})" transform="rotate(-28 38 36)"/>
        <circle cx="64" cy="73" r="3" fill="#fff" opacity=".35"/>
      </g>`;
  }

  const BLUE = {
    glow: "#3fa8ff", hi: "#9be4ff", mid: "#2a7be0", deep: "#0b1f5c", rim: "#0a1a45",
    // 물결 두 줄 — 가운데가 밝게 빛난다
    mark: `<g fill="none" stroke-linecap="round">
        <path d="M27 54 Q35 46 43 54 T59 54 T73 54" stroke="#cdf3ff" stroke-width="4" opacity=".9"/>
        <path d="M31 66 Q38 59 45 66 T59 66 T69 66" stroke="#7fd0ff" stroke-width="3" opacity=".75"/>
      </g>`,
  };
  const RED = {
    glow: "#ff7a3a", hi: "#ffd08a", mid: "#e0441f", deep: "#4f0b06", rim: "#3a0805",
    // 솟은 봉우리 둘과 위로 뜨는 불씨
    mark: `<path d="M27 72 L42 46 L50 58 L58 42 L74 72 Z" fill="#ffb347" opacity=".85"/>
      <path d="M36 72 L44 58 L50 66 L58 54 L66 72 Z" fill="#fff1c2" opacity=".55"/>
      <circle cx="58" cy="34" r="2.6" fill="#ffe29a"/><circle cx="66" cy="40" r="1.8" fill="#ffe29a" opacity=".8"/>`,
  };

  function meteor(uid) {
    const g = `mg-${uid}`, t = `mt-${uid}`;
    return `<defs>
        <linearGradient id="${t}" x1="1" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="#7dffc4" stop-opacity="0"/>
          <stop offset="1" stop-color="#7dffc4" stop-opacity=".75"/>
        </linearGradient>
        <linearGradient id="${g}" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stop-color="#6b6f7c"/>
          <stop offset=".5" stop-color="#3a3d47"/>
          <stop offset="1" stop-color="#191a20"/>
        </linearGradient>
      </defs>
      <path d="M99 1 L50 34 L70 52 Z" fill="url(#${t})"/>
      <path d="M86 1 L46 30 L52 36 Z" fill="url(#${t})" opacity=".55"/>
      <path d="M99 16 L64 44 L70 50 Z" fill="url(#${t})" opacity=".45"/>
      <path d="M30 30 L58 22 L76 40 L80 66 L60 88 L30 84 L14 62 L18 40 Z" fill="url(#${g})" stroke="#101116" stroke-width="2.5" stroke-linejoin="round"/>
      <path d="M30 30 L58 22 L48 40 L22 46 Z" fill="#fff" opacity=".12"/>
      <circle cx="36" cy="68" r="6" fill="#15161b" opacity=".55"/><circle cx="62" cy="72" r="4" fill="#15161b" opacity=".5"/>
      <path d="M40 34 L48 48 L42 58 L54 66 L50 80" fill="none" stroke="#5dffb0" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M48 48 L64 50 L70 60" fill="none" stroke="#5dffb0" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" opacity=".8"/>
      <path d="M40 34 L48 48 L42 58 L54 66 L50 80" fill="none" stroke="#d9ffee" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M84 20 l2 5 5 2 -5 2 -2 5 -2 -5 -5 -2 5 -2 Z" fill="#d9ffee"/>`;
  }

  function inner(kind, uid = kind) {
    if (kind === "meteor") return meteor(uid);
    return orb(uid, kind === "red" ? RED : BLUE);
  }

  let n = 0;
  const svg = (kind, size = 26) =>
    `<svg viewBox="0 0 100 100" width="${size}" height="${size}" aria-hidden="true">${inner(kind, kind + ++n)}</svg>`;

  /** 지닌 물건의 아이콘 — 구슬 · 조각이면 그림, 메가스톤이면 💎 */
  const icon = (item, size = 26) => (KIND[item] ? svg(KIND[item], size) : "💎");
  const isOrb = (item) => Boolean(KIND[item]);

  window.ptbOrb = { inner, svg, icon, isOrb, KIND };
})();
