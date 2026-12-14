/* 🧑 트레이너 아바타 — 2등신 도트. 부품 번호(av)만 받아 그림을 그린다(서버 · 세이브에는 번호만 간다).
 *
 * 그림은 24×32 캔버스. 발끝이 29줄 — 아래 두 줄은 비워 포켓몬 GIF 처럼 발이 바닥에 닿게 한다(room.js place).
 * 채운 칸을 그린 뒤 둘레에 테두리를 한 번에 두른다(outline). 원작 트레이너 그림은 쓰지 않는다 — 모두 여기서 칸을 찍는다.
 *
 * 보기(view): front 앞 · side 옆(왼쪽을 본다 — 오른쪽은 방이 뒤집는다) · back 뒤. 걷기(walk) 1 · 2 는 다리를 번갈아 든다.
 * 표정(face): 고른 눈 · 입, happy(^^ 웃음 — 하트를 받을 때), sleep(감은 눈). 앉기(sit)는 다리를 접고, 자기(lying)는 눕혀 이불을 덮는다.
 *
 * av = { s 피부, h 머리, hc 머리색, t 윗옷, tc 윗옷 색, b 아래옷, bc 아래옷 색, hat 모자, ac 모자 색, sh 신발, acc 소품, e 눈, m 입, z 키 }
 * 부품 목록(이름 · 푸는 조건 · 순서)은 src/main/avatar.json — 아래 이름 목록과 순서가 같아야 한다.
 */
(() => {
  const W = 24, H = 32;
  const SKIN = [["#ffe3c8", "#f2c4a0"], ["#f5c9a0", "#dca47a"], ["#d39a62", "#b27a45"], ["#8d5a3b", "#6f4329"]];
  const HAIR_C = ["#2e2a33", "#6b4226", "#b07a3c", "#f2c94c", "#c8443a", "#ff8fc0", "#4f7bd9", "#dfe3ea", "#3aa76d", "#8e5bd6"];
  const CLOTH = ["#e5484d", "#f08a3c", "#f5c542", "#46a758", "#2bb3a3", "#3e7bd9", "#8e5bd6", "#ff8fc0", "#f4f4f6", "#3a3d46", "#9aa0aa", "#8a5a3b"];
  const SHOE = ["#3a3d46", "#f4f4f6", "#e5484d", "#8a5a3b"];
  const LINE = "#241c2a", WHITE = "#f4f4f6", GOLD = "#f5c542", LIP = "#b5523e";

  function tone(hex, k) {
    const n = parseInt(hex.slice(1), 16);
    const f = (v) => Math.max(0, Math.min(255, Math.round(k < 0 ? v * (1 + k) : v + (255 - v) * k)));
    return "#" + [f(n >> 16), f((n >> 8) & 255), f(n & 255)].map((v) => v.toString(16).padStart(2, "0")).join("");
  }

  function grid() {
    const px = new Array(W * H).fill(null);
    const set = (x, y, c) => { if (x >= 0 && y >= 0 && x < W && y < H) px[y * W + x] = c || null; };
    const rect = (x, y, w, h, c) => { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) set(x + i, y + j, c); };
    const row = (y, x0, x1, c) => rect(x0, y, x1 - x0 + 1, 1, c);
    const get = (x, y) => (x >= 0 && y >= 0 && x < W && y < H ? px[y * W + x] : null);
    return { px, set, rect, row, get };
  }

  /* ---------- 머리 — back: 몸 뒤로(뒷모습에선 앞으로) 내려오는 머리, front: 머리 위 · 옆 · 앞머리, len: 뒷모습에서 머리카락이 내려오는 줄 ---------- */
  const HAIR = {
    short: {
      len: 12,
      front(g, c, d) {
        g.rect(6, 3, 12, 4, c); g.row(2, 8, 15, c);
        g.rect(6, 7, 2, 4, c); g.rect(16, 7, 2, 4, c);
        g.row(7, 8, 15, c); for (const x of [9, 12, 14]) g.set(x, 8, c);
        g.row(3, 8, 11, tone(c, 0.25)); g.rect(16, 7, 1, 4, d);
      },
    },
    spiky: {
      len: 12,
      front(g, c, d) {
        HAIR.short.front(g, c, d);
        for (const [x, y] of [[7, 1], [10, 0], [13, 0], [16, 1]]) { g.set(x, y, c); g.set(x, y + 1, c); g.set(x + 1, y + 1, c); }
        g.set(5, 5, c); g.set(18, 5, c);
      },
    },
    bob: {
      len: 15,
      front(g, c, d) {
        g.rect(6, 3, 12, 5, c); g.row(2, 8, 15, c);
        g.rect(5, 6, 2, 9, c); g.rect(17, 6, 2, 9, c);
        g.row(8, 7, 16, c);
        g.row(3, 8, 11, tone(c, 0.25)); g.rect(18, 6, 1, 9, d);
      },
    },
    long: {
      len: 20,
      back(g, c, d, v) { if (v !== "back") { g.rect(5, 8, 14, 13, c); g.rect(18, 8, 1, 13, d); } }, // 뒷모습은 아래(등)에서 따로
      front(g, c, d) {
        g.rect(6, 3, 12, 4, c); g.row(2, 8, 15, c);
        g.rect(5, 6, 2, 10, c); g.rect(17, 6, 2, 10, c);
        g.row(7, 7, 16, c); for (const x of [8, 11, 15]) g.set(x, 8, c);
        g.row(3, 8, 11, tone(c, 0.25));
      },
    },
    pony: {
      len: 12,
      back(g, c, d) { g.rect(18, 5, 2, 3, c); g.rect(19, 8, 2, 7, c); g.rect(20, 8, 1, 7, d); g.set(19, 15, c); },
      front(g, c, d) { HAIR.short.front(g, c, d); g.rect(17, 4, 2, 2, "#ff5c8a"); },
    },
    buzz: {
      len: 9,
      front(g, c) {
        g.rect(6, 4, 12, 3, c); g.row(3, 8, 15, c);
        g.rect(6, 7, 1, 2, c); g.rect(17, 7, 1, 2, c);
        g.row(4, 8, 10, tone(c, 0.25));
      },
    },
    twin: {
      len: 13,
      back(g, c, d) { g.rect(3, 7, 3, 8, c); g.rect(18, 7, 3, 8, c); g.rect(20, 7, 1, 8, d); g.set(4, 15, c); g.set(19, 15, c); },
      front(g, c, d) { HAIR.bob.front(g, c, d); g.rect(5, 5, 1, 2, "#ff5c8a"); g.rect(18, 5, 1, 2, "#ff5c8a"); },
    },
    curly: {
      len: 13,
      front(g, c, d) {
        g.rect(5, 3, 14, 5, c); g.row(2, 7, 16, c);
        for (const x of [7, 10, 13, 16]) g.set(x, 1, c);
        g.rect(5, 8, 2, 4, c); g.rect(17, 8, 2, 4, c); g.set(4, 6, c); g.set(19, 6, c); g.set(4, 9, c); g.set(19, 9, c);
        g.row(8, 7, 16, c); for (const x of [8, 10, 13, 15]) g.set(x, 9, c);
        for (const [x, y] of [[8, 3], [12, 2], [15, 4], [6, 6]]) g.set(x, y, tone(c, 0.3));
        for (const [x, y] of [[10, 5], [14, 6], [17, 9]]) g.set(x, y, d);
      },
    },
    bun: {
      len: 12,
      front(g, c, d) {
        g.rect(6, 3, 12, 4, c); g.row(2, 8, 15, c);
        g.rect(6, 7, 1, 3, c); g.rect(17, 7, 1, 3, c); g.row(7, 7, 16, c);
        g.rect(10, 0, 4, 2, c); g.row(0, 11, 12, tone(c, 0.3)); g.row(2, 10, 13, d);
        g.row(3, 8, 10, tone(c, 0.25));
      },
    },
    side: {
      len: 12,
      front(g, c, d) {
        g.rect(6, 3, 12, 4, c); g.row(2, 8, 15, c);
        g.rect(16, 7, 2, 4, c); g.rect(6, 7, 1, 3, c);
        g.row(7, 7, 13, c); g.row(8, 7, 10, c); g.row(9, 7, 8, c); // 한쪽으로 넘긴 앞머리
        g.set(13, 3, d); g.set(13, 4, d); // 가르마
        g.row(3, 8, 11, tone(c, 0.25)); g.rect(17, 7, 1, 4, d);
      },
    },
  };

  /** 맨다리 — y0 부터 27 줄까지(신발 위) */
  function legs(g, sk, y0) { const n = 28 - y0; g.rect(8, y0, 3, n, sk[0]); g.rect(13, y0, 3, n, sk[0]); g.rect(10, y0, 1, n, sk[1]); g.rect(15, y0, 1, n, sk[1]); }

  /* ---------- 윗옷 — sleeve: 소매 길이(줄), full: 아래옷 대신 그린다, back: 등 뒤(망토), color: 정해진 색 ---------- */
  const TOP = {
    tee: { sleeve: 2, draw(g, c, d) { g.rect(8, 16, 8, 7, c); g.rect(8, 16, 8, 1, d); g.rect(15, 17, 1, 6, d); } },
    hoodie: {
      sleeve: 6,
      draw(g, c, d, v) {
        g.rect(8, 16, 8, 7, c); g.rect(15, 17, 1, 6, d);
        if (v === "back") { g.row(16, 8, 15, d); g.row(17, 9, 14, d); return; } // 후드
        g.row(16, 9, 14, d); g.set(10, 17, WHITE); g.set(13, 17, WHITE); g.row(20, 9, 14, d);
      },
    },
    jacket: {
      sleeve: 6,
      draw(g, c, d, v) {
        g.rect(8, 16, 8, 7, c); g.rect(15, 17, 1, 6, d);
        if (v === "back") return;
        g.rect(11, 16, 2, 7, WHITE); g.set(10, 16, d); g.set(13, 16, d); g.set(10, 19, GOLD); g.set(10, 21, GOLD);
      },
    },
    stripe: {
      sleeve: 2,
      draw(g, c, d) {
        g.rect(8, 16, 8, 7, WHITE); g.row(17, 8, 15, c); g.row(19, 8, 15, c); g.row(21, 8, 15, c);
        g.rect(15, 16, 1, 7, tone(WHITE, -0.12)); g.set(15, 17, d); g.set(15, 19, d); g.set(15, 21, d);
      },
    },
    dress: {
      sleeve: 2,
      full(g, c, d, sk) { legs(g, sk, 26); g.row(22, 7, 16, c); g.row(23, 7, 16, c); g.row(24, 6, 17, c); g.row(25, 6, 17, d); },
      draw(g, c, d) { g.rect(8, 16, 8, 6, c); g.rect(15, 17, 1, 5, d); g.row(18, 8, 15, WHITE); },
    },
    ctee: {
      sleeve: 2, color: "#f7f7fa", trim: "#ff8fb1",
      draw(g, c, d, v) {
        const w = "#f7f7fa", p = "#ff5c8a";
        g.rect(8, 16, 8, 7, w); g.rect(15, 17, 1, 6, "#dfe1e8"); g.row(16, 8, 15, "#ff8fb1");
        if (v === "back") return;
        g.set(10, 18, p); g.set(11, 18, p); g.set(13, 18, p); g.set(14, 18, p);
        g.row(19, 10, 14, p); g.row(20, 11, 13, p); g.set(12, 21, p);
      },
    },
    cape: {
      sleeve: 6, color: "#2b3a67",
      back(g) { g.rect(5, 16, 14, 11, "#c8243a"); g.rect(18, 16, 1, 11, "#8e1426"); g.row(27, 6, 17, "#8e1426"); },
      draw(g, c, d, v) {
        const n = "#2b3a67";
        g.rect(8, 16, 8, 7, n); g.rect(15, 17, 1, 6, tone(n, -0.3));
        g.row(16, 6, 8, GOLD); g.row(16, 15, 17, GOLD);
        if (v === "back") return;
        g.rect(11, 16, 2, 7, WHITE); g.set(10, 18, GOLD); g.set(13, 18, GOLD);
      },
    },
    sweater: {
      sleeve: 6, cuff: true,
      draw(g, c, d) {
        g.rect(8, 16, 8, 7, c); g.rect(15, 17, 1, 6, d);
        g.row(16, 9, 14, tone(c, 0.3)); g.row(22, 8, 15, d);
        g.set(11, 19, tone(c, 0.35)); g.set(12, 19, tone(c, 0.35)); g.set(11, 18, d); g.set(12, 20, d);
      },
    },
    overall: {
      sleeve: 2, color: WHITE,
      full(g, c, d) { g.rect(8, 23, 8, 2, c); g.rect(8, 25, 3, 3, c); g.rect(13, 25, 3, 3, c); g.rect(15, 23, 1, 5, d); g.rect(10, 25, 1, 3, d); },
      draw(g, c, d, v) {
        g.rect(8, 16, 8, 7, WHITE); g.rect(15, 17, 1, 6, tone(WHITE, -0.12));
        if (v === "back") { g.set(9, 16, c); g.set(14, 16, c); g.rect(9, 17, 1, 3, c); g.rect(14, 17, 1, 3, c); g.row(20, 9, 14, c); g.rect(8, 21, 8, 2, c); return; }
        g.rect(9, 16, 1, 2, c); g.rect(14, 16, 1, 2, c); g.rect(9, 18, 6, 5, c); g.rect(14, 18, 1, 5, d);
        g.set(9, 18, GOLD); g.set(14, 18, GOLD); g.row(20, 10, 13, d);
      },
    },
    labcoat: {
      sleeve: 6, color: WHITE,
      draw(g, c, d, v) {
        const s = tone(WHITE, -0.13);
        g.rect(7, 16, 10, 10, WHITE); g.rect(16, 17, 1, 9, s); g.row(25, 7, 16, s);
        if (v === "back") { g.rect(11, 22, 2, 4, s); return; }
        g.rect(11, 16, 2, 4, c); g.set(10, 16, s); g.set(13, 16, s); g.set(10, 17, s); g.set(13, 17, s); // 깃 · 안에 입은 옷
        g.rect(11, 20, 1, 6, s); g.set(9, 21, s); g.set(14, 21, s); g.set(15, 18, "#3e7bd9"); // 주머니 · 펜
      },
    },
    goldcape: {
      sleeve: 6, color: "#5b2a86",
      back(g) { g.rect(5, 16, 14, 11, GOLD); g.rect(18, 16, 1, 11, "#c49000"); g.row(26, 6, 17, "#c49000"); g.row(27, 6, 17, WHITE); },
      draw(g, c, d, v) {
        const n = "#5b2a86";
        g.rect(8, 16, 8, 7, n); g.rect(15, 17, 1, 6, tone(n, -0.3));
        g.row(16, 6, 8, WHITE); g.row(16, 15, 17, WHITE);
        if (v === "back") return;
        g.rect(11, 16, 2, 7, GOLD); g.set(11, 19, WHITE);
      },
    },
  };

  const BOTTOM = {
    pants(g, c, d) { g.rect(8, 23, 8, 2, c); g.rect(8, 25, 3, 3, c); g.rect(13, 25, 3, 3, c); g.rect(15, 23, 1, 5, d); g.rect(10, 25, 1, 3, d); },
    shorts(g, c, d, sk) { legs(g, sk, 26); g.rect(8, 23, 8, 2, c); g.rect(8, 25, 3, 1, c); g.rect(13, 25, 3, 1, c); g.rect(15, 23, 1, 3, d); },
    skirt(g, c, d, sk) { legs(g, sk, 26); g.row(23, 8, 15, c); g.row(24, 7, 16, c); g.row(25, 7, 16, d); },
  };

  /* ---------- 모자 — (g, 모자 색, 그늘, 보기) ---------- */
  const HAT = {
    none: null,
    cap(g, c, d, v) { g.rect(6, 2, 12, 4, c); g.row(1, 8, 15, c); g.row(2, 8, 10, tone(c, 0.3)); if (v === "back") { g.row(6, 7, 16, d); g.set(11, 5, WHITE); g.set(12, 5, WHITE); return; } g.row(6, 4, 17, d); g.row(5, 4, 5, d); g.set(11, 1, WHITE); g.set(12, 1, WHITE); },
    beanie(g, c, d) { g.rect(6, 2, 12, 4, c); g.row(1, 8, 15, c); g.row(6, 5, 18, d); g.row(5, 5, 18, d); for (const x of [7, 9, 11, 13, 15, 17]) g.set(x, 5, c); g.rect(11, 0, 2, 1, WHITE); g.row(2, 8, 10, tone(c, 0.3)); },
    ribbon(g, c, d) { g.rect(14, 1, 2, 3, c); g.rect(17, 1, 2, 3, c); g.rect(16, 2, 1, 1, d); g.set(15, 1, tone(c, 0.35)); g.set(18, 1, tone(c, 0.35)); },
    badgecap(g, c, d, v) { const r = "#e5484d"; g.rect(6, 2, 12, 4, r); g.row(1, 8, 15, r); if (v === "back") { g.row(6, 7, 16, "#a8283a"); return; } g.rect(9, 2, 6, 3, WHITE); g.set(11, 3, GOLD); g.set(12, 3, GOLD); g.set(11, 2, GOLD); g.set(12, 4, GOLD); g.row(6, 4, 17, "#a8283a"); g.row(5, 4, 5, "#a8283a"); },
    grad(g) { const c = "#2e2a33"; g.row(2, 3, 20, c); g.row(3, 5, 18, c); g.rect(7, 4, 10, 2, c); g.set(11, 1, GOLD); g.set(12, 1, GOLD); g.rect(19, 3, 1, 5, GOLD); g.set(19, 8, GOLD); },
    crown(g) { const d = "#c49000"; g.row(4, 7, 16, GOLD); g.row(5, 7, 16, d); for (const x of [7, 10, 13, 16]) { g.set(x, 3, GOLD); g.set(x, 2, GOLD); } g.set(11, 4, "#e5484d"); g.set(12, 4, "#3e7bd9"); },
    straw(g, c) { const s = "#e8c46a", sd = "#c99a3a"; g.rect(7, 1, 10, 4, s); g.row(1, 8, 15, tone(s, 0.25)); g.row(4, 7, 16, c); g.row(5, 3, 20, s); g.row(6, 4, 19, sd); },
    catband(g, c) { g.row(4, 6, 17, c); for (const x0 of [6, 15]) { g.rect(x0, 2, 3, 2, c); g.set(x0 + 1, 1, c); g.set(x0 + 1, 2, "#ffb3c8"); } },
    beret(g, c, d) { g.row(2, 6, 16, c); g.row(3, 5, 17, c); g.row(4, 5, 17, d); g.set(11, 1, c); g.row(2, 7, 9, tone(c, 0.3)); },
    raidcap(g, c, d, v) { const k = "#3a3d46", kd = "#1f2128", r = "#e5484d"; g.rect(6, 2, 12, 4, k); g.row(1, 8, 15, k); if (v === "back") { g.row(6, 7, 16, kd); return; } g.row(6, 4, 17, kd); g.row(5, 4, 5, kd); for (const x of [11, 13, 15]) { g.set(x, 2, r); g.set(x - 1, 3, r); g.set(x - 2, 4, r); } },
    // 🎧 헤드셋 — 🧠 개발 퀴즈 30일 연속(개근 퀴즈왕). 귀덮개가 모자 색
    headset(g, c, d, v) {
      const k = "#8a8f9e", kd = "#5d6170";
      g.row(1, 8, 15, k); g.row(2, 7, 7, k); g.row(2, 16, 16, k); g.set(10, 1, "#c4c8d2");
      if (v === "side") { g.rect(12, 2, 1, 6, kd); g.rect(11, 8, 3, 4, c); g.rect(11, 11, 3, 1, d); g.row(13, 7, 10, kd); g.set(6, 13, "#e5484d"); return; }
      g.rect(6, 3, 1, 5, kd); g.rect(17, 3, 1, 5, kd);
      g.rect(4, 8, 3, 4, c); g.rect(17, 8, 3, 4, c); g.row(11, 4, 6, d); g.row(11, 17, 19, d);
      if (v !== "back") { g.row(13, 5, 8, kd); g.set(9, 13, "#e5484d"); } // 마이크
    },
  };

  /* ---------- 소품 — front: 얼굴 · 몸 위, back: 몸 뒤(앞 · 옆 보기). 보기마다 다르다 ---------- */
  const lenses = (g, v, k, fill, shine, star) => {
    const L = v === "side" ? [6] : [7, 13];
    for (const x of L) {
      if (fill) { g.rect(x, 10, 4, 2, k); g.set(x + 1, 10, shine); if (star) g.set(x + 3, 9, GOLD); }
      else { g.row(9, x, x + 3, k); g.row(12, x, x + 3, k); g.set(x, 10, k); g.set(x, 11, k); g.set(x + 3, 10, k); g.set(x + 3, 11, k); }
    }
    if (v !== "side") { g.set(11, 10, k); g.set(12, 10, k); }
  };
  const ACC = {
    none: null,
    glasses: { front(g, v) { if (v !== "back") lenses(g, v, "#4a4f5c", false); else { g.set(6, 10, "#4a4f5c"); g.set(17, 10, "#4a4f5c"); } } },
    shades: { front(g, v) { if (v !== "back") lenses(g, v, "#1d2029", true, "#6b7385"); else { g.set(6, 10, "#1d2029"); g.set(17, 10, "#1d2029"); } } },
    backpack: {
      back(g, v) { if (v === "front") { g.rect(5, 17, 1, 6, "#8a5a3b"); g.rect(18, 17, 1, 6, "#8a5a3b"); } },
      front(g, v) {
        const b = "#8a5a3b", s = "#6a4126";
        if (v === "back") { g.rect(7, 16, 10, 9, b); g.row(16, 7, 16, s); g.row(19, 8, 15, s); g.set(12, 20, GOLD); g.rect(16, 17, 1, 8, s); return; }
        if (v === "side") { g.rect(16, 16, 3, 8, b); g.rect(18, 16, 1, 8, s); return; }
        g.rect(8, 16, 1, 6, s); g.rect(15, 16, 1, 6, s);
      },
    },
    scarf: {
      front(g, v) {
        const r = "#e5484d", d = "#a8283a";
        g.row(16, 7, 16, r); g.row(17, 8, 15, d);
        if (v === "back") { g.rect(12, 17, 2, 3, r); return; }
        const x = v === "side" ? 8 : 13;
        g.rect(x, 17, 2, 4, r); g.row(21, x, x + 1, WHITE);
      },
    },
    megaband: { front(g, v) { if (v === "back") { g.row(21, 16, 17, GOLD); return; } g.row(21, 6, 7, GOLD); g.set(6, 20, "#7fe3ff"); g.set(7, 20, "#ff8fc0"); } },
    starglass: { front(g, v) { if (v !== "back") lenses(g, v, "#ff5c8a", true, "#ffe3ec", true); else { g.set(6, 10, "#ff5c8a"); g.set(17, 10, "#ff5c8a"); } } },
    // 🤓 뿔테 안경 — 🧠 개발 퀴즈 50번 정답(시니어 개발자). 굵은 윗테
    nerdglass: { front(g, v) {
      const k = "#2a1f1a";
      if (v === "back") { g.set(6, 10, k); g.set(17, 10, k); return; }
      lenses(g, v, k, false);
      for (const x of v === "side" ? [6] : [7, 13]) { g.row(9, x - 1, x + 4, k); g.set(x + 1, 10, "#cfe3ff"); }
    } },
  };

  /* ---------- 눈 · 입 — 3칸짜리 눈 상자(x = 왼쪽 끝, y 10~12). r: 오른쪽 눈(반짝이 · 속눈썹을 뒤집는다) ---------- */
  const EYE = {
    dot(g, x, r) { g.rect(x + 1, 10, 1, 3, LINE); g.set(r ? x : x + 2, 10, "#ffffff"); },
    round(g, x, r) { const a = r ? x : x + 1; g.rect(a, 10, 2, 3, LINE); g.set(r ? a + 1 : a, 10, "#ffffff"); },
    smile(g, x) { g.set(x, 11, LINE); g.set(x + 1, 10, LINE); g.set(x + 2, 11, LINE); },
    sharp(g, x, r) { g.rect(x + 1, 10, 1, 3, LINE); g.set(r ? x : x + 2, 10, "#ffffff"); g.set(r ? x + 2 : x, 9, LINE); g.set(x + 1, 9, LINE); g.set(r ? x : x + 2, 8, LINE); },
    sleepy(g, x) { g.row(11, x, x + 2, LINE); g.set(x + 1, 12, LINE); },
    lash(g, x, r) { g.rect(x + 1, 10, 1, 3, LINE); g.set(r ? x : x + 2, 10, "#ffffff"); g.set(r ? x + 2 : x, 10, LINE); g.set(r ? x + 2 : x, 9, LINE); },
    shut(g, x) { g.set(x, 11, LINE); g.set(x + 1, 12, LINE); g.set(x + 2, 11, LINE); },
  };
  const MOUTH = {
    small(g, x) { g.set(x, 14, LIP); g.set(x + 1, 14, LIP); },
    grin(g, x) { g.set(x - 1, 14, LIP); g.set(x, 15, LIP); g.set(x + 1, 15, LIP); g.set(x + 2, 14, LIP); },
    open(g, x) { g.set(x, 14, "#6b1f2a"); g.set(x + 1, 14, "#6b1f2a"); g.set(x, 15, "#e5484d"); g.set(x + 1, 15, "#e5484d"); },
    flat(g, x) { g.row(14, x - 1, x + 2, LIP); },
    tongue(g, x) { g.set(x, 14, LIP); g.set(x + 1, 14, LIP); g.set(x + 1, 15, "#ff7a90"); },
  };

  const HAIR_IDS = Object.keys(HAIR), TOP_IDS = Object.keys(TOP), BOTTOM_IDS = Object.keys(BOTTOM), HAT_IDS = Object.keys(HAT);
  const ACC_IDS = Object.keys(ACC), EYE_IDS = ["dot", "round", "smile", "sharp", "sleepy", "lash"], MOUTH_IDS = Object.keys(MOUTH);

  /** 한 장 그리기. o = { view: front|side|back, walk: 0|1|2, face: null|happy|sleep, sit } */
  function paint(av, o = {}) {
    const v = o.view || "front";
    const g = grid();
    const at = (list, i) => list[Math.max(0, Math.min(list.length - 1, i | 0))];
    const sk = at(SKIN, av.s);
    const hc = at(HAIR_C, av.hc), hd = tone(hc, -0.3);
    const hair = HAIR[at(HAIR_IDS, av.h)];
    const top = TOP[at(TOP_IDS, av.t)];
    const tc = at(CLOTH, av.tc), td = tone(tc, -0.28);
    const bc = at(CLOTH, av.bc), bd = tone(bc, -0.28);
    const shoe = at(SHOE, av.sh);
    const hatFn = HAT[at(HAT_IDS, av.hat)];
    const ac = at(CLOTH, av.ac);
    const acc = ACC[at(ACC_IDS, av.acc)];

    // 등 뒤 — 앞 · 옆에서는 몸 뒤에 가린다
    if (v !== "back") {
      if (top.back) top.back(g);
      if (hair.back) hair.back(g, hc, hd, v);
      if (acc && acc.back) acc.back(g, v);
    }
    // 다리 · 아래옷 · 신발
    if (top.full) top.full(g, tc, td, sk); else BOTTOM[at(BOTTOM_IDS, av.b)](g, bc, bd, sk);
    g.rect(7, 28, 4, 2, shoe); g.rect(13, 28, 4, 2, shoe); g.row(29, 7, 10, tone(shoe, -0.3)); g.row(29, 13, 16, tone(shoe, -0.3));
    // 몸 · 팔(오른쪽 팔과 옆모습의 먼 팔은 그늘)
    top.draw(g, tc, td, v);
    const armC = top.color || tc, armD = tone(armC, -0.25), sl = top.sleeve || 0;
    for (const x of [6, 7, 16, 17]) {
      const dark = x === 17 || (v === "side" && x >= 16);
      for (let y = 16; y < 23; y++) g.set(x, y, y - 16 < sl ? (dark ? armD : armC) : dark ? sk[1] : sk[0]);
    }
    if (top.trim) { g.row(17, 6, 7, top.trim); g.row(17, 16, 17, top.trim); }
    if (top.cuff) { g.row(21, 6, 7, tone(armC, -0.3)); g.row(21, 16, 17, tone(armC, -0.3)); }
    // 얼굴(머리) 바탕 · 귀
    g.rect(7, 4, 10, 12, sk[0]); g.row(3, 8, 15, sk[0]); g.rect(6, 6, 1, 8, sk[0]); g.rect(17, 6, 1, 8, sk[0]);
    g.rect(16, 6, 1, 10, sk[1]); g.row(15, 8, 15, sk[1]);
    if (v === "side") g.rect(17, 10, 2, 2, sk[1]);
    else { g.rect(5, 10, 1, 2, sk[1]); g.rect(18, 10, 1, 2, sk[1]); }

    if (v !== "back") {
      // 눈 · 볼 · 입 — 옆모습은 왼쪽으로 당긴다
      const sx = v === "side" ? -1 : 0;
      const eye = o.face === "happy" ? EYE.smile : o.face === "sleep" ? EYE.shut : EYE[at(EYE_IDS, av.e)];
      eye(g, 8 + sx, false);
      eye(g, 13 + sx * 2, true);
      g.set(8 + sx, 13, "#ff9aa8"); if (v === "front") g.set(15, 13, "#ff9aa8");
      const mouth = o.face === "happy" ? MOUTH.grin : o.face === "sleep" ? MOUTH.small : MOUTH[at(MOUTH_IDS, av.m)];
      mouth(g, 11 + sx * 2);
      hair.front(g, hc, hd, v);
      if (v === "side" && at(HAIR_IDS, av.h) !== "buzz") g.rect(15, 6, 3, 6, hc); // 옆모습 — 뒤통수 쪽 머리
    } else {
      // 뒷모습 — 얼굴 자리를 머리카락으로. 긴 머리는 등까지
      // 망토를 먼저 — 머리카락이 망토 위로 내려온다. 등에 내려오는 머리는 팔(6~7 · 16~17칸)을 가리지 않게 8~15칸만
      const len = hair.len || 12;
      if (top.back) top.back(g);
      hair.front(g, hc, hd, v);
      g.rect(6, 3, 12, Math.min(len, 15) - 2, hc); g.row(2, 7, 16, hc);
      g.rect(16, 4, 2, Math.min(len, 15) - 4, hd);
      if (len > 15) { g.rect(8, 13, 8, len - 13, hc); g.rect(15, 13, 1, len - 13, hd); g.row(len - 1, 9, 14, hd); }
      if (hair.back) hair.back(g, hc, hd, v);
    }
    if (hatFn) hatFn(g, ac, tone(ac, -0.3), v);
    if (acc && acc.front) acc.front(g, v);

    // 걷기 — 한쪽 다리를 한 줄 든다
    if (o.walk) {
      const x0 = o.walk === 1 ? 7 : 13;
      for (let y = 26; y <= 29; y++) for (let x = x0; x < x0 + 4; x++) { const c = g.get(x, y); g.set(x, y, null); if (c && y > 26) g.set(x, y - 1, c); }
    }
    // 앉기 — 다리를 접는다: 26~27 줄(정강이)을 빼고 그 위를 두 줄 내린다
    if (o.sit) {
      for (let y = 25; y >= 0; y--) for (let x = 0; x < W; x++) g.set(x, y + 2, g.get(x, y));
      for (let x = 0; x < W; x++) { g.set(x, 0, null); g.set(x, 1, null); }
    }
    return g.px;
  }

  /** 테두리를 두르고 캔버스로 */
  function toCanvas(px, scale = 1) {
    const out = px.slice();
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      if (px[y * W + x]) continue;
      if ([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => { const X = x + dx, Y = y + dy; return X >= 0 && Y >= 0 && X < W && Y < H && px[Y * W + X]; })) out[y * W + x] = LINE;
    }
    const c = document.createElement("canvas");
    c.width = W * scale; c.height = H * scale;
    const g = c.getContext("2d");
    for (let i = 0; i < out.length; i++) if (out[i]) { g.fillStyle = out[i]; g.fillRect((i % W) * scale, Math.floor(i / W) * scale, scale, scale); }
    return c;
  }

  /** 미리보기 · 시험용 — frame: 걷기 0 · 1 · 2, o: { view, face, sit } */
  function draw(av, frame = 0, scale = 1, o = {}) { return toCanvas(paint(av || {}, { ...o, walk: frame }), scale); }

  /** 누워 자기 — 감은 눈 앞모습에 이불을 덮고 왼쪽으로 눕힌다(머리가 왼쪽 베개 쪽). 32×24 */
  function lying(av, scale = 1) {
    const px = paint(av || {}, { face: "sleep" });
    const q = "#5b8def", qd = "#3f6fcf";
    for (let y = 17; y <= 29; y++) for (let x = 4; x <= 19; x++) px[y * W + x] = y === 17 ? WHITE : (x + y) % 5 === 0 ? qd : q;
    const src = toCanvas(px, scale);
    const c = document.createElement("canvas");
    c.width = H * scale; c.height = W * scale;
    const k = c.getContext("2d");
    k.translate(0, W * scale); k.rotate(-Math.PI / 2); k.drawImage(src, 0, 0);
    return c;
  }

  const cache = new Map();
  /** 방에서 쓰는 그림 묶음 — data: 주소. 같은 부품이면 다시 그리지 않는다 */
  function frames(av) {
    const k = JSON.stringify(av || {});
    if (!cache.has(k)) {
      if (cache.size > 64) cache.clear();
      const u = (o) => toCanvas(paint(av || {}, o)).toDataURL();
      cache.set(k, {
        front: [0, 1, 2].map((w) => u({ walk: w })),
        side: [0, 1, 2].map((w) => u({ view: "side", walk: w })),
        back: [0, 1, 2].map((w) => u({ view: "back", walk: w })),
        happy: u({ face: "happy" }),
        sit: u({ sit: true }),
        sitHappy: u({ sit: true, face: "happy" }),
        sleep: lying(av).toDataURL(),
      });
    }
    return cache.get(k);
  }

  window.ptbAvatar = {
    draw, lying, frames, W, H,
    PALETTE: { s: SKIN.map((s) => s[0]), hc: HAIR_C, tc: CLOTH, bc: CLOTH, ac: CLOTH, sh: SHOE },
    IDS: { h: HAIR_IDS, t: TOP_IDS, b: BOTTOM_IDS, hat: HAT_IDS, acc: ACC_IDS, e: EYE_IDS, m: MOUTH_IDS },
    SIZE: [10.5, 12, 13.5], // 키(z) — 방 너비의 %
  };
})();
