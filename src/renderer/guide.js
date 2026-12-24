"use strict";
/**
 * ❓ 가이드 — 위 탭 줄 📢 왼쪽의 ❓ 를 누르면 뜨는 온보딩 창.
 *
 * 화면마다 실제 앱을 찍은 그림(guide/*.webp, 400px 창 기준 2배) 위에 번호 상자를 두고,
 * 아래에 같은 번호로 "이건 무슨 기능"을 적는다. 번호 줄에 손을 올리면 그림이 그 자리로 따라가 밝히고, 누르면 그대로 붙잡아 둔다.
 * 위 차례 · 이전/다음 · ← → 키로 넘기고, "이 화면 열기"를 누르면 그 탭으로 간다. 모양은 guide.css.
 * 처음 켠 사람에게는 한 번 저절로 뜬다(localStorage ptbGuideSeen).
 *
 * 상자 b: [왼쪽, 위, 너비, 높이] — 그림에 대한 % (그림을 다시 찍으면 같이 다시 잰다)
 * 번호표는 상자 왼쪽 위 — 왼쪽이 비어 있으면(왼쪽 끝 상자 · out: 1) 상자 밖에 둔다
 * 그림의 토큰 양 · 원화는 견본 값이다.
 */
(function () {
  const SV = (sw, v) => `#${sw} button[data-view="${v}"]`; // 탭 안의 칸 단추

  const PAGES = [
    {
      img: "nav", flat: 1, t: "👋 둘러보기", sub: "탭 줄 — 어디에 무엇이 있나",
      items: [
        { b: [1.5, 5.83, 61.5, 24], n: "화면 탭", d: "홈 · 상점 · 박스 · 방 · 보스 · 배틀 · 도감. Claude Code · Codex 로 쓴 토큰만큼 아이가 자라고 사탕(🍬)이 쌓입니다" },
        { b: [63.86, 6.17, 9.81, 23.33], n: "🌏 세계 바꾸기", d: "포켓몬 세계 ⇄ 디지털 월드. 세계마다 박스 · 도감 · 화폐 · 방이 따로입니다" },
        { b: [73.17, 5.33, 7.96, 25], n: "❓ 가이드", d: "지금 보는 이 창 — 언제든 다시 열 수 있습니다" },
        { b: [80.14, 5.33, 7.96, 25], n: "📢 새 소식", d: "버전마다 바뀐 점. 새 버전이 나오면 위 띠의 [⬇ 업데이트] 한 번으로 받아서 깝니다" },
        { b: [87.1, 5.33, 6.24, 25], n: "⚙ 설정", d: "온라인 기능 · 알림 · 펫 크기 · 단축키(어디서든 Ctrl + Alt + P 로 이 창 열고 닫기)" },
      ],
    },
    {
      img: "home", t: "🏠 홈", sub: "키우는 아이", go: ["home"],
      items: [
        { b: [3, 0.82, 92, 53.52], n: "키우는 아이", d: "쓴 토큰만큼 자랍니다. 마스터에 닿으면 도감에 졸업 기록이 남고 공짜 뽑기를 받습니다" },
        { b: [28.5, 22.24, 48.1, 11.85], n: "버닝 타임 · 사탕 타임", d: "10~16시 · 18~24시에 쓴 토큰은 사탕이 ×1.5. 띠에 끝나는 시각이 나옵니다" },
        { b: [28.5, 38.85, 66, 12.68], n: "레벨 · 타입 · 성격", d: "아래 줄은 도감에 오른 수와 졸업한 수" },
        { b: [3, 62.27, 92, 21.6], n: "진화 트리", d: "다음 진화까지 남은 토큰. ★ 가 마지막 모습입니다" },
        { b: [3, 84.7, 92, 13.7], n: "바탕화면 펫", d: "키우는 아이가 바탕화면을 돌아다닙니다. 숨기기로 감춥니다" },
      ],
    },
    {
      img: "tokens", t: "🏠 홈", sub: "토큰 기록", go: ["home"],
      items: [
        { b: [3, 8.33, 92, 14.17], n: "오늘 쓴 토큰", d: "오른쪽은 💸 원화 어림(Claude API 정가 기준)" },
        { b: [3, 22.78, 71, 6.11], n: "이번 주 · 이번 달", d: "주는 월요일부터 셉니다" },
        { b: [56.92, 33.82, 14.69, 8.06], n: "출석", d: "하루 한 번 🪙 코인. 온라인 기능을 켰을 때만" },
        { b: [71.36, 33.82, 23.64, 8.06], n: "주간 리포트", d: "요일 · 시간대별로 언제 많이 썼나. 지난 리포트 12주까지" },
        { b: [3, 51.25, 92, 19.24], n: "이번 달 일별", d: "막대를 누르면 그날 쓴 양과 순위가 나옵니다. 아래로 내리면 Claude Code · Codex 따로" },
      ],
    },
    {
      img: "shop", t: "🏪 상점", go: ["shop", SV("shSwitch", "shop")],
      items: [
        { b: [3, 1.76, 19.18, 8.92], n: "상점", d: "사탕으로 알 · 이상한사탕 · 메가스톤 · 폼 도구 · 기술머신 · 특성캡슐을 삽니다. 포켓몬 팔기도 여기" },
        { b: [21.93, 1.76, 23.23, 8.92], n: "길드 몰", d: "길드원끼리 포켓몬을 🪙 코인으로 사고팝니다. 산 아이는 교환 진화도 합니다" },
        { b: [44.91, 1.76, 29.23, 8.92], n: "오늘의 퀴즈", d: "평일마다 세 문제, 문제당 15초. 맞힐 때마다 🛑 스톱 또는 ▶ 고 — 틀리면 판돈을 잃지만 🛡 방어권이 있으면 한 번 넘깁니다" },
        { b: [86.08, 3.67, 8.92, 5.11], out: 1, n: "🪙 코인", d: "출석 · 퀴즈 · 길드 목표 · 팔기로 모으는 온라인 화폐" },
        { b: [3, 11.38, 92, 33.22], n: "쓸 수 있는 사탕", d: "토큰을 쓰면 쌓입니다. 다음 사탕까지 남은 양도 여기" },
        { b: [3, 45.07, 92, 19.78], n: "알", d: "사서 새 아이를 데려옵니다. 슈퍼 · 희귀 알은 별이 높고, 전설의 알은 아직 없는 전설부터" },
      ],
    },
    {
      img: "box", t: "📦 박스", go: ["box"],
      items: [
        { b: [32.57, 2.08, 21.83, 6.96], n: "✨ 강화", d: "강화할 수 있는 아이만 모아 봅니다. 숫자는 지금 강화할 수 있는 수" },
        { b: [54.15, 2.08, 40.85, 6.96], n: "모두 띄우기 · 내리기", d: "바탕화면 펫을 한 번에. 여러 마리를 같이 세울 수 있습니다" },
        { b: [3, 13.21, 92, 13.98], n: "정렬 · 찾기 · 골라 보기", d: "이름 · 초성 · 도감 번호로 찾고, ♥ 즐겨찾기만 · ⭐ 전설만 · 💎 메가만" },
        { b: [4.75, 32.57, 17, 5.7], n: "♥ 즐겨찾기 · 📌 고정", d: "즐겨찾기한 아이는 강화 재료가 되지 않고, 고정하면 늘 맨 위에" },
        { b: [76, 30.04, 16, 19.52], n: "키우기 · 띄우기 · 놓아주기", d: "키울 아이 바꾸기 · 바탕화면에 띄우기 · 놓아주기. 이름 쪽을 누르면 상세가 펼쳐집니다" },
      ],
    },
    {
      img: "detail", t: "📦 박스", sub: "아이 상세 ①", go: ["box"],
      items: [
        { b: [6.5, 5.18, 85, 10.19], n: "별명", d: "12자까지. 길드 홀 · 결투에서도 이 이름으로" },
        { b: [6.5, 22.47, 85, 11.49], n: "특성", d: "결투에서 무슨 일을 하는지까지 적혀 있습니다" },
        { b: [6.5, 34.4, 85, 58.89], n: "강화 +1 ~ +5", d: "같은 라인의 아이(알 · 야생)를 재료로 — +1 특성 다시 뽑기 · +2 · +4 개체값 31 · +3 숨긴 특성 · +5 전부 31 · Z기술. 💊 특성캡슐로 좋은 특성 다시 뽑기" },
      ],
    },
    {
      img: "detail2", t: "📦 박스", sub: "아이 상세 ②", go: ["box"],
      items: [
        { b: [70.57, 1.01, 20.93, 5.19], out: 1, n: "💿 기술 관리", d: "결투 · 펫이 쓸 기술 넷을 고르고, 잊고, 상점 기술머신으로 가르칩니다" },
        { b: [6.5, 6.2, 85, 20.08], n: "지금 쓰는 기술", d: "타입 · 배운 레벨 · 위력" },
        { b: [6.5, 42.51, 68.14, 5.7], n: "🍓 나무열매", d: "먹이면 한동안 토큰을 두 배로 쳐 줍니다. 좋아하는 맛이면 더 오래, 싫어하는 맛은 안 먹습니다" },
        { b: [6.5, 58.36, 85, 16.82], n: "🔄 폼 체인지", d: "폼 도구가 있으면 눌러서 바꿉니다 — 로토무 · 영물폼 · 쉐이미 · 오리진폼 · 🧬 큐레무 합체" },
        { b: [6.5, 79.82, 41.19, 5.7], n: "지닌 물건", d: "💎 메가스톤 · 🌑 빛가림돌(펫 이로치 감추기) 등을 지니게 합니다" },
      ],
    },
    {
      img: "room", t: "🛋️ 방", go: ["room", SV("rmSwitch", "mine")],
      items: [
        { b: [3, 1.64, 20.23, 8.33], n: "내 방", d: "가구를 사서 놓고 끌어 옮깁니다" },
        { b: [22.98, 1.64, 45.16, 8.33], n: "길드 · 길드 목록", d: "내 길드와, 코드 없이 골라 들어가는 길드 목록 · 길드 랭킹" },
        { b: [67.89, 1.64, 19.18, 8.33], n: "💞 커플", d: "둘이 서로의 방을 구경하고 친선 결투. 커플 액자 · 커플티 · 기념 가구" },
        { b: [3, 15.19, 92, 50.93], n: "방", d: "🧑 트레이너 아바타가 걸어 다니고, 메달 · 배지 · 졸업장이 걸립니다. 포켓몬을 누르면 깡충" },
        { b: [3, 67, 92, 9.48], n: "꾸미기 · 포켓몬 · 칭호 · 기록 · 아바타", d: "배경 · 가구, 방에 둘 아이, 이름 앞에 달 칭호, 아바타 옷" },
      ],
    },
    {
      img: "guild", t: "🏰 길드", go: ["room", SV("rmSwitch", "guild")],
      items: [
        { b: [3, 9.4, 92, 6.44], n: "내 길드들", d: "길드는 5곳까지 — 눌러서 바꾸고, ＋ 로 더 들어갑니다" },
        { b: [19.52, 16.38, 27.14, 5.23], n: "길드 코드", d: "눌러서 복사해 친구에게 주면 들어옵니다" },
        { b: [3, 22.14, 92, 21.95], n: "이번 주 길드 목표", d: "길드원이 함께 쓴 토큰으로 채웁니다. 이루면 그 주에 쓴 길드원 모두 🪙 코인" },
        { b: [3, 44.48, 92, 45.01], n: "길드 홀", d: "길드원마다 대표 포켓몬이 모입니다. 누르면 그 사람 방으로. 아래로 내리면 주간 순위 · 명예의 전당" },
      ],
    },
    {
      img: "boss", t: "🐉 보스", sub: "길드 레이드", go: ["boss"],
      items: [
        { b: [3, 8.4, 92, 44.04], n: "레이드 보스", d: "길드원이 함께 칩니다. 보스는 월요일 0시에 바뀌고, 쓰러뜨리면 전설의 조각 — 5개면 그 전설을 받습니다" },
        { b: [53.33, 56.96, 41.67, 6.51], n: "남은 도전 · 도전", d: "하루 3번. 길드원의 대표도 함께 싸웁니다" },
        { b: [3, 72.14, 92, 27.86], n: "내 박스", d: "눌러서 고르거나 보스 위로 끌어 놓으면 바로 도전합니다" },
      ],
    },
    {
      img: "battle", t: "⚔️ 배틀", go: ["battle", SV("olSwitch", "gym")],
      items: [
        { b: [3, 1.58, 22.18, 7.98], n: "🏟️ 체육관", d: "관장 8명에게 차례로 도전합니다" },
        { b: [24.93, 1.58, 26.23, 7.98], n: "🎫 주간 도전", d: "매주 바뀌는 상대에게 이겨 증표를 모읍니다(배지 8개부터)" },
        { b: [50.91, 1.58, 19.18, 7.98], n: "⚔️ 결투", d: "결투 코드를 주고받거나 친구와 실시간으로. 같은 버전끼리만 됩니다" },
        { b: [69.83, 1.58, 19.18, 7.98], n: "🔁 교환", d: "친구에게 받은 교환 코드(PTBT-…)를 붙여 넣으면 누가 오는지 먼저 보고 받습니다" },
        { b: [3, 14.55, 92, 14.39], n: "⚡ 메가 에너지", d: "토큰 5천만마다 하나 — 결투에서 메가진화에 씁니다. 버닝 타임엔 펫도 메가진화" },
        { b: [6, 36.55, 86, 13.55], n: "배지 케이스", d: "배지를 다 모으면 🏆 전설의 알 · 주간 도전 · 챔피언 로드가 열립니다" },
      ],
    },
    {
      img: "dex", t: "📖 도감", go: ["dex", SV("dxSwitch", "dex")],
      items: [
        { b: [21.93, 1.64, 22.18, 8.33], n: "⚔️ 상성표", d: "타입끼리 몇 배인지 한눈에" },
        { b: [3, 11.51, 48, 4.93], n: "모은 수", d: "만난 종 · 가진 종 · 졸업한 종" },
        { b: [3, 16.78, 92, 4.61], n: "희귀도", d: "등급별로 몇 종 모았나" },
        { b: [3, 22.26, 92, 7.4], n: "골라 보기", d: "전체 · 보유 · 만난 것" },
        { b: [3, 30.32, 92, 69.68], n: "도감 칸", d: "누르면 그 종의 정보. 💎 는 메가진화하는 종" },
      ],
    },
    {
      flat: 1, t: "✨ 더 알아두기",
      tips: [
        ["🌐", "온라인 기능", "길드 · 레이드 · 길드 몰 · 실시간 결투 · 출석 · 퀴즈는 ⚙ 설정 › 온라인 기능을 켜야 보입니다. 토큰 사용 기록(로그)은 보내지 않습니다"],
        ["🦖", "디지털 월드", "🌏⇄ 로 건너가면 디지타마 · 💠 비트 · 디지몬 153종 · 합체(조그레스) · 필드 배틀"],
        ["🔥", "토큰 많이 쓰는 시간", "버닝 타임(10~16시 · 18~24시)엔 사탕이 ×1.5. 펫도 메가진화한 모습으로"],
        ["⌨️", "단축키", "어디서든 Ctrl + Alt + P 로 이 창을 열고 닫습니다. ⚙ 설정 › 일반에서 바꾸거나 끕니다"],
        ["📢", "업데이트", "새 버전이 나오면 위에 띠가 뜹니다. [⬇ 업데이트] 한 번이면 받아서 깔고 다시 켭니다"],
      ],
    },
  ];

  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  // 글자 속 단축키는 자판 모양으로
  const rich = (s) => esc(s).replace(/Ctrl \+ Alt \+ P/g, "<kbd>Ctrl + Alt + P</kbd>").replace(/⚙ 설정/g, "⚙\u00a0설정");
  /** "🏠 홈" → ["🏠", "홈"] */
  const cut = (t) => { const i = t.indexOf(" "); return [t.slice(0, i), t.slice(i + 1)]; };
  // 차례 — 제목이 같은 쪽끼리 한 칸(홈 2쪽 · 박스 3쪽)
  const TOC = [];
  PAGES.forEach((p, i) => { const l = TOC[TOC.length - 1]; if (l && l.t === p.t) l.pages.push(i); else TOC.push({ t: p.t, pages: [i] }); });

  let at = 0;
  let world = "poke";
  let pin = null; // 눌러서 붙잡아 둔 번호

  /** @param dir 넘긴 쪽 — 1 다음(오른쪽에서) · -1 이전 */
  function render(dir = 1) {
    const p = PAGES[at];
    pin = null;
    $("gdT").innerHTML = `${esc(cut(p.t)[1])}${p.sub ? `<small>${esc(p.sub)}</small>` : ""}`;
    $("gdN").innerHTML = `<b>${at + 1}</b> / ${PAGES.length}`;
    $("gdToc").innerHTML = TOC.map((c) => {
      const [ic, nm] = cut(c.t);
      const on = c.pages.includes(at);
      const seg = on && c.pages.length > 1 ? `<div class="seg">${c.pages.map((k) => `<i class="${k === at ? "on" : ""}"></i>`).join("")}</div>` : "";
      return `<button class="${on ? "on" : c.pages[0] < at ? "seen" : ""}" data-p="${c.pages[0]}" title="${esc(nm)}" aria-label="${esc(nm)}"${on ? ' aria-current="page"' : ""}><span>${ic}</span>${seg}</button>`;
    }).join("");
    let body = "";
    if (p.img) {
      const boxes = p.items.map((it, i) => {
        const [x, y, w, h] = it.b;
        return `<i class="gb${it.out || x < 8 ? " out" : ""}" data-i="${i}" style="left:${x}%;top:${y}%;width:calc(${w}% - 2px);height:calc(${h}% - 2px)"><b>${i + 1}</b></i>`;
      }).join("");
      body += `<div class="gshot"><div class="pan"><div class="im"><img src="guide/${p.img}.webp" alt="" draggable="false">${boxes}</div></div></div><div class="gtext">`;
      body += `<ol class="glist">${p.items.map((it, i) => `<li data-i="${i}"><i class="gnum">${i + 1}</i><div><span class="nm">${esc(it.n)}</span><span class="ds">${rich(it.d)}</span></div></li>`).join("")}</ol>`;
      if (world === "digi") body += `<div class="gnote">그림은 포켓몬 세계 기준입니다 — 디지털 월드도 자리는 같습니다</div>`;
      body += "</div>";
    } else {
      body += `<div class="gtext"><ul class="gtips">${p.tips.map(([i, n, d]) => `<li><span class="ic">${i}</span><div><span class="nm">${esc(n)}</span><span class="ds">${rich(d)}</span></div></li>`).join("")}</ul></div>`;
    }
    $("gdBody").classList.remove("focusing");
    $("gdBody").innerHTML = `<div class="gpage${p.flat ? " flat" : ""}" style="--from:${dir * 10}px">${body}</div>`;
    const sc = $("gdBody").querySelector(".pan");
    if (sc) {
      sc.addEventListener("scroll", more, { passive: true });
      sc.querySelector("img").addEventListener("load", more);
      more();
    }
    $("gdPrev").disabled = at === 0;
    $("gdNext").textContent = at === PAGES.length - 1 ? "다 봤어요 ✓" : "다음";
    $("gdGo").hidden = !p.go || !canGo(p.go);
  }

  /** 이 세계에 그 탭이 있나 */
  function canGo(target) {
    const tb = document.querySelector(`nav button[data-tab="${target[0]}"]`);
    return !!tb && getComputedStyle(tb).display !== "none";
  }

  /** 그 탭으로 — 칸 단추가 있으면 눌러서 그 칸까지 */
  function go(target) {
    const [tab, sub] = target;
    const tb = document.querySelector(`nav button[data-tab="${tab}"]`);
    if (typeof window.setTab === "function") window.setTab(tab);
    else if (tb) tb.click();
    if (sub) {
      const b = document.querySelector(sub);
      if (b && !b.hidden && !b.disabled) b.click();
    }
  }

  function open(page) {
    if (typeof page === "number") at = Math.max(0, Math.min(PAGES.length - 1, page));
    $("guideOv").hidden = false;
    render();
    try { localStorage.setItem("ptbGuideSeen", "1"); } catch {}
  }
  function close() { $("guideOv").hidden = true; }
  const step = (d) => { const n = at + d; if (n < 0) return; if (n >= PAGES.length) return close(); at = n; render(d); };

  /** 그림 아래쪽이 더 있으면 끝을 흐리게 */
  function more() {
    const sc = $("gdBody").querySelector(".pan");
    if (sc) sc.parentElement.classList.toggle("more", sc.scrollHeight - sc.clientHeight - sc.scrollTop > 6);
  }
  /** 그림을 굴려 그 상자가 다 보이게 — 상자가 더 크면 위쪽부터 */
  function pan(i) {
    const sc = $("gdBody").querySelector(".pan"), box = sc && sc.querySelector(`.gb[data-i="${i}"]`);
    if (!box) return;
    const top = box.getBoundingClientRect().top - sc.getBoundingClientRect().top + sc.scrollTop;
    const h = box.offsetHeight, view = sc.clientHeight;
    if (top - 14 >= sc.scrollTop && top + h + 10 <= sc.scrollTop + view) return;
    sc.scrollTo({ top: h + 28 > view ? top - 14 : top - (view - h) / 2, behavior: "smooth" });
  }

  // 번호 줄에 손을 올리면 그 자리만 밝게, 누르면 붙잡아 둔다(다시 누르면 놓는다). 그림 상자도 같다
  function focus(i) {
    for (const el of $("gdBody").querySelectorAll(".gb, .glist li")) {
      el.classList.toggle("hot", i != null && el.dataset.i === String(i));
      el.classList.toggle("pin", pin != null && el.dataset.i === String(pin));
    }
    $("gdBody").classList.toggle("focusing", i != null);
  }
  $("gdBody").addEventListener("mouseover", (e) => {
    const el = e.target.closest("[data-i]");
    focus(el ? el.dataset.i : pin);
    if (el && el.matches("li")) pan(el.dataset.i); // 그림 위에서는 굴리지 않는다 — 손 밑이 움직이면 헷갈린다
  });
  $("gdBody").addEventListener("mouseleave", () => { focus(pin); if (pin != null) pan(pin); });
  $("gdBody").addEventListener("click", (e) => {
    const el = e.target.closest("[data-i]");
    if (!el) { pin = null; return focus(null); }
    const i = el.dataset.i;
    pin = pin === i ? null : i;
    focus(pin);
    if (pin == null) return;
    if (el.matches("li")) return pan(i);
    const li = $("gdBody").querySelector(`.glist li[data-i="${i}"]`);
    if (li) li.scrollIntoView({ block: "nearest", behavior: "smooth" });
  });
  window.addEventListener("resize", more);
  $("guideBtn").addEventListener("click", () => open());
  $("gdPrev").addEventListener("click", () => step(-1));
  $("gdNext").addEventListener("click", () => step(1));
  $("gdX").addEventListener("click", close);
  $("gdGo").addEventListener("click", () => { const p = PAGES[at]; if (p.go) { go(p.go); close(); } });
  $("gdToc").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-p]");
    if (!b) return;
    const n = Number(b.dataset.p), d = n < at ? -1 : 1;
    at = n; render(d);
  });
  $("guideOv").addEventListener("click", (e) => { if (e.target === $("guideOv")) close(); });
  document.addEventListener("keydown", (e) => {
    if ($("guideOv").hidden) return;
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(); }
    else if (e.key === "ArrowRight") step(1);
    else if (e.key === "ArrowLeft") step(-1);
  }, true);

  /** 갱신마다 — 지금 세계. 처음 켠 사람에게는 한 번 저절로 띄운다 */
  let first = true;
  function update(s) {
    world = s && s.world && s.world.id === "digimon" ? "digi" : "poke";
    if (first) {
      first = false;
      let seen = "1";
      try { seen = localStorage.getItem("ptbGuideSeen"); } catch {}
      if (!seen) open(0);
    }
  }

  window.ptbGuide = { open, close, update };
})();
