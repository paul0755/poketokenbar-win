"use strict";
/**
 * 상점 탭의 "🛒 길드 몰"과 "포켓몬을 상점에 팔기" — 코인(🪙) 쪽 화면.
 *
 * 코인은 서버가 들고 있다. 여기서는 메인(index.js 코인·몰 칸)에 묻고 받은 걸 그린다.
 * 몰은 길드원끼리 포켓몬을 사고판다 — 올리면 내 박스에서 빠져 서버가 맡고, 팔리면 산 사람에게 간다.
 * 상점에 팔기는 사람 대신 상점이 바로 사 준다(박스 정리). 값은 서버가 다시 센다.
 */
(function () {
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

  let view = "shop";
  let last = null; // 마지막 갱신
  let wallet = null; // 마지막으로 받은 지갑
  let market = null; // 마지막으로 받은 몰
  let mallCode = null; // 🏰 몰을 불러온 길드 — 다른 데서(길드 화면 칩) 길드를 바꾸면 다시 불러온다
  let busy = false;

  const done = (r) => {
    if (!r || !r.ok) { if (r && r.reason) toast(r.reason, "bad"); return false; }
    if (r.message) toast(r.message);
    return true;
  };
  /** 한 번 더 눌러야 실행 — 되돌릴 수 없는 버튼 */
  function sure(btn, label) {
    if (btn.dataset.sure === "1") return true;
    btn.dataset.sure = "1";
    const was = btn.innerHTML;
    btn.textContent = label;
    setTimeout(() => { if (btn.isConnected) { btn.dataset.sure = ""; btn.innerHTML = was; } }, 3000);
    return false;
  }

  /* ---------------- 바꾸기 ---------------- */

  $("shSwitch").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-view]");
    if (!b) return;
    view = b.dataset.view;
    for (const x of $("shSwitch").querySelectorAll("button")) x.classList.toggle("on", x === b);
    $("shShop").hidden = view !== "shop";
    $("shMall").hidden = view !== "mall";
    $("shQuiz").hidden = view !== "quiz"; // 🧠 오늘의 개발 퀴즈(quiz.js)
    open();
  });

  /** 상점 탭을 열거나 바꿀 때 — 지갑(과 몰)을 새로 받는다 */
  async function open() {
    await loadWallet();
    if (view === "mall") await loadMarket();
  }

  /* ---------------- 지갑 ---------------- */

  async function loadWallet() {
    const r = await window.ptb.walletInfo();
    wallet = r && r.ok ? r : null;
    if (r && r.ok && r.created) toast("코인 지갑을 만들었습니다 — 출석 · 환전 · 상점에 팔기로 코인을 모으세요", "shiny");
    renderWallet(r);
    renderSell();
  }

  /** 새 지갑이면 몰에서 사기까지 남은 시간(시) — 부계정으로 코인을 몰아주지 못하게 서버가 막는다 */
  const waitH = () => (wallet && wallet.canBuyAt > Date.now() ? Math.ceil((wallet.canBuyAt - Date.now()) / 3_600_000) : 0);

  function renderWallet(r) {
    $("shCoin").textContent = wallet ? `🪙 ${wallet.balance}` : "";
    if (!r || !r.ok) {
      $("mlWallet").innerHTML = `<div class="ml-off">🪙 코인 — ${esc((r && r.reason) || "지갑을 불러오지 못했습니다")}${r && r.offline ? ' <button class="mini2" id="mlSettings">설정 열기</button>' : ""}</div>`;
      return;
    }
    const w = wallet;
    const opts = (left) => [1, 2, 3, 4, 5].filter((n) => n <= Math.max(1, left)).map((n) => `<option value="${n}">${n}</option>`).join("");
    const exWhy = w.exLeft <= 0 ? "오늘은 다 팔았어요" : w.candy < 1 ? "사탕이 없어요" : "";
    // 잔액 + 출석 한 줄, 그 밑에 사탕 ↔ 코인 두 칸(왼쪽 팔기 · 오른쪽 사기) — 칸마다 오늘 남은 수 · 못 하면 왜인지
    $("mlWallet").innerHTML = `
      <div class="bal"><div><span class="lab">내 코인</span><b>🪙 ${w.balance}</b></div>
        <button class="ml-ck${w.checkedIn ? " done" : ""}" id="mlCheckin" ${w.checkedIn ? "disabled" : ""}>${w.checkedIn ? "✓ 오늘 출석" : "📅 출석 +🪙10"}</button></div>
      <div class="ml-trade">
        <div class="tr sell"><div class="th"><b>사탕 팔기</b><span class="left${w.exLeft ? "" : " out"}">오늘 ${w.exLeft}/5</span></div>
          <div class="tm"><span class="it">🍬<select id="mlExN">${opts(w.exLeft)}</select></span><i>→</i><span class="it">🪙<b id="mlExGet">5</b></span></div>
          <button class="ml-tb" id="mlEx" ${exWhy ? "disabled" : ""}>${exWhy || "코인으로 바꾸기"}</button></div>
        <div class="tr buy"><div class="th"><b>사탕 사기</b><span class="left${w.cbLeft ? "" : " out"}">오늘 ${w.cbLeft}/5</span></div>
          <div class="tm"><span class="it">🪙<b id="mlCbCost">${w.candyCoins}</b></span><i>→</i><span class="it">🍬<select id="mlCbN">${opts(w.cbLeft)}</select></span></div>
          <button class="ml-tb" id="mlCb"></button></div>
      </div>
      <div class="sub"><span>🍬 가진 사탕 ${w.candy}개 · 1개 = 🪙5에 팔고 🪙${w.candyCoins}에 사요</span><span>☁️ 코인은 서버에 있어 PC 를 바꿔도 세이브만 있으면 그대로예요</span>${
        waitH() ? `<span class="warn">⏳ 새 지갑이라 <b>${waitH()}시간 뒤</b>부터 몰에서 살 수 있어요. 파는 건 바로 돼요</span>` : ""}</div>`;
    buyState();
  }

  /** 사탕 사기 단추 — 고른 수만큼 살 코인이 있나 · 오늘 남았나 */
  function buyState() {
    const b = $("mlCb");
    if (!b || !wallet) return;
    const n = Number(($("mlCbN") || {}).value || 1);
    const why = wallet.cbLeft <= 0 ? "오늘은 다 샀어요" : wallet.balance < wallet.candyCoins * n ? "🪙 코인이 모자라요" : "";
    b.disabled = Boolean(why);
    b.textContent = why || "사탕 사기";
  }

  $("mlWallet").addEventListener("change", (e) => {
    if (e.target.id === "mlExN") $("mlExGet").textContent = Number(e.target.value) * 5;
    if (e.target.id === "mlCbN" && wallet) { $("mlCbCost").textContent = Number(e.target.value) * wallet.candyCoins; buyState(); }
  });
  $("mlWallet").addEventListener("click", async (e) => {
    const b = e.target.closest("button");
    if (!b || b.disabled || busy) return;
    busy = true;
    try {
      if (b.id === "mlSettings") return void window.ptb.openSettings();
      if (b.id === "mlCheckin") done(await window.ptb.walletCheckin());
      if (b.id === "mlEx") done(await window.ptb.walletExchange(Number($("mlExN").value)));
      if (b.id === "mlCb") done(await window.ptb.walletBuyCandy(Number($("mlCbN").value)));
      await loadWallet();
    } finally {
      busy = false;
    }
  });

  /* ---------------- 상점에 팔기 ---------------- */

  function renderSell() {
    const s = last;
    if (!s) return;
    const online = Boolean(s.online && s.online.enabled);
    $("ssLeft").textContent = wallet ? `오늘 ${wallet.sellLeft}마리 · 🪙${wallet.sellCoinsLeft}까지` : "";
    if (!online) {
      $("ssList").innerHTML = '<div class="note">설정 › 온라인 기능을 켜야 팔 수 있습니다. 코인은 서버가 들고 있습니다.</div>';
      return;
    }
    const list = (s.box || []).filter((m) => m.stageKey !== "egg").sort((a, b) => (a.sellPrice || 0) - (b.sellPrice || 0));
    const last1 = (s.box || []).length <= 1;
    $("ssList").innerHTML = list.length
      ? list.map((m) => `<div class="ss-row">
          <div class="pic">${m.url ? `<img src="${esc(m.url)}" alt="">` : ""}</div>
          <div class="t"><b>${esc(m.name)}${m.shiny ? " ★" : ""}</b>${m.active ? '<span class="tag">키우는 중</span>' : ""}${m.isPet ? '<span class="tag pet">바탕화면</span>' : ""}
            <span>${m.profile ? "Lv." + m.profile.level + " · " : ""}${"★".repeat(m.stars)} ${esc(m.stage)}</span></div>
          <button class="mini2" data-sell="${esc(m.id)}" ${last1 || !wallet || wallet.sellLeft <= 0 ? "disabled" : ""}>🪙${m.sellPrice || 0} 팔기</button>
        </div>`).join("")
      : '<div class="note">팔 수 있는 아이가 없습니다(알은 팔 수 없습니다).</div>';
  }

  $("ssList").addEventListener("click", async (e) => {
    const b = e.target.closest("button[data-sell]");
    if (!b || b.disabled || busy) return;
    if (!sure(b, "정말 팔기?")) return;
    busy = true;
    try {
      done(await window.ptb.shopSell(b.dataset.sell));
      await loadWallet();
    } finally {
      busy = false;
    }
  });

  /* ---------------- 길드 몰 ---------------- */

  async function loadMarket() {
    $("mlRefresh").disabled = true;
    const r = await window.ptb.marketView();
    $("mlRefresh").disabled = false;
    if (!r || !r.ok) {
      market = null;
      $("mlBody").hidden = true;
      $("mlGate").hidden = false;
      $("mlGate").innerHTML = `<b>${esc((r && r.reason) || "몰을 불러오지 못했습니다")}</b>${
        r && r.noGuild ? '<p>길드 몰은 같은 길드원끼리 포켓몬을 코인으로 사고파는 곳입니다. 방 탭 › 🏰 길드에서 만들거나 들어가 주세요.</p>' : ""}`;
      return;
    }
    market = r;
    mallCode = r.guild ? r.guild.code : null;
    $("mlGate").hidden = true;
    $("mlBody").hidden = false;
    renderMarket();
  }

  function renderMarket() {
    const r = market;
    if (!r) return;
    const open = r.listings.filter((l) => l.state === "open" && !l.expired);
    $("mlCount").textContent = `${r.guild ? `🏰 ${r.guild.name} · ` : ""}${open.length}마리`;
    $("mlList").innerHTML = open.length
      ? open.map((l) => {
        const canBuy = !l.mine && l.valid && wallet && wallet.balance >= l.price && !waitH();
        // 못 살 때는 왜 못 사는지 단추 옆에 — 말없이 흐린 단추만 있으면 고장 난 줄 안다
        const why = l.mine || !l.valid || canBuy ? "" : !wallet ? "지갑 불러오는 중" : waitH() ? `새 지갑 — ${waitH()}시간 뒤부터` : `코인 부족 (🪙${wallet.balance})`;
        const left = Math.max(0, Math.ceil((l.expires - Date.now()) / 86_400_000));
        return `<div class="ml-card${l.mine ? " mine" : ""}${l.legendary ? " legend" : ""}">
          <div class="pic">${l.animUrl || l.url ? `<img src="${esc(l.animUrl || l.url)}" alt="">` : ""}</div>
          <div class="nm">${esc(l.name)}${l.shiny ? " ★" : ""}${l.plus ? ` <span class="pl" title="✨ 강화 +${l.plus}">+${l.plus}</span>` : ""} <span class="lv">Lv.${l.level ?? "?"}</span></div>
          <div class="ty">${(l.typeKeys || []).map((k, i) => `<span class="t t-${k}">${esc(l.types[i])}</span>`).join("")}<span class="st">${"★".repeat(l.stars)} ${esc(l.stage)}</span></div>
          <div class="meta">개체값 ${l.ivTotal}/186 · ${esc(l.nature)} · ${esc(l.ability || "")}</div>
          ${l.passives.length ? `<div class="meta">패시브 ${l.passives.map(esc).join(", ")}</div>` : ""}
          ${l.evolvesTo ? `<div class="evo">데려오면 ${esc(l.evolvesTo)}(으)로 진화!</div>` : ""}
          ${l.hold ? '<div class="meta">🪨 변하지않는돌을 지니고 온다</div>' : ""}
          ${!l.valid ? `<div class="bad">읽을 수 없는 매물 — ${esc(l.invalidWhy || "")}</div>` : ""}
          <div class="ft"><span>${esc(l.seller)} · ${left}일 남음</span>
            ${l.mine ? `<button class="mini2" data-cancel="${esc(l.id)}">돌려받기</button>`
              : `${why ? `<span class="why">${esc(why)}</span>` : ""}<button class="mini2 buy" data-buy="${esc(l.id)}" ${canBuy ? "" : "disabled"}>🪙${l.price} 사기</button>`}
          </div>
        </div>`;
      }).join("")
      : '<div class="note">아직 올라온 포켓몬이 없습니다. 아래에서 첫 매물을 올려 보세요.</div>';

    // 🧾 최근 거래 — 그림 · 이름 · 판 사람 → 산 사람 · 값 · 언제. 내가 판 · 산 것은 표시
    const avg = r.sales.length ? Math.round(r.sales.reduce((a, s) => a + s.price, 0) / r.sales.length) : 0;
    $("mlSalesN").textContent = r.sales.length ? `${r.sales.length}건 · 평균 🪙${avg}` : "";
    $("mlSales").innerHTML = r.sales.length
      ? r.sales.map((s) => `<div class="sale${s.sold || s.bought ? " me" : ""}">
          <div class="pic">${s.url ? `<img src="${esc(s.url)}" alt="">` : ""}</div>
          <div class="who"><div class="nm">${esc(s.name)}${s.shiny ? ' <i class="sh">★</i>' : ""}${s.sold ? '<span class="tag sold">내가 팜</span>' : s.bought ? '<span class="tag bought">내가 삼</span>' : ""}</div>
            <div class="by">${esc(s.seller)} <i>→</i> ${esc(s.buyer)}</div></div>
          <div class="pr"><b>🪙${s.price}</b>${s.at ? `<span>${ago(s.at)}</span>` : ""}</div>
        </div>`).join("")
      : '<div class="note">아직 거래가 없습니다. 첫 거래가 여기 남아요.</div>';
    renderPick();
  }

  /** 언제 — 방금 · n분 · n시간 · n일 전 */
  function ago(t) {
    const m = Math.floor((Date.now() - t) / 60_000);
    return m < 1 ? "방금" : m < 60 ? `${m}분 전` : m < 1440 ? `${Math.floor(m / 60)}시간 전` : `${Math.floor(m / 1440)}일 전`;
  }

  /* ---------------- 올릴 아이 찾기 — 이름 · 초성 · 도감 번호 · ★ 이로치 · 전설 ---------------- */
  const CHO = "ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ";
  /** 피카츄 → ㅍㅋㅊ. 한글 음절이 아닌 글자는 그대로 둔다 */
  const chosung = (s) => [...s].map((c) => { const k = c.charCodeAt(0) - 0xac00; return k >= 0 && k < 11172 ? CHO[Math.floor(k / 588)] : c; }).join("");
  const onlyCho = (s) => /^[ㄱ-ㅎ]+$/.test(s);
  /** 띄어 쓴 낱말이 모두 맞아야 고른다 — "★ 피카" 는 이로치 피카츄 */
  function matches(m, q) {
    const name = `${m.name || ""} ${m.species || ""}`.toLowerCase(); // ✏️ 별명 · 종 이름 둘 다
    const extra = [
      m.shiny ? "★ 이로치 shiny" : "",
      m.legend ? "전설 legend" : "",
      m.fav ? "♥ 즐겨찾기 fav" : "",
      m.rarity || "", m.stage || "", m.nature || "",
    ].join(" ").toLowerCase();
    return q.every((w) => {
      if (w === "★" || w === "*") return m.shiny;
      if (/^(#|no\.?)?\d+$/.test(w)) return m.dex === Number(w.replace(/\D/g, "")); // 숫자는 도감 번호 — 1 이 150 · 133 에 걸리지 않게
      if (/^lv\.?\d+$/.test(w)) return Boolean(m.profile) && m.profile.level === Number(w.replace(/\D/g, "")); // 레벨도 딱 맞게
      if (onlyCho(w)) return chosung(name).includes(w);
      return name.includes(w) || extra.includes(w);
    });
  }

  /** 올리기 — 고를 아이와 참고 가격(상점 판매가 · 같은 종의 최근 거래가) */
  function renderPick() {
    const s = last;
    if (!s) return;
    const keep = $("mlPick").value;
    const all = (s.box || []).filter((m) => m.stageKey !== "egg");
    const q = $("mlFind").value.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const list = q.length ? all.filter((m) => matches(m, q)) : all;
    $("mlPick").innerHTML = list.map((m) => `<option value="${esc(m.id)}">${esc(m.name)}${m.nick && m.species ? ` (${esc(m.species)})` : ""}${m.shiny ? " ★" : ""} · ${m.profile ? "Lv." + m.profile.level : ""} · ${"★".repeat(m.stars)}</option>`).join("");
    if (list.some((m) => m.id === keep)) $("mlPick").value = keep;
    const n = $("mlFindN");
    n.textContent = q.length ? `${list.length} / ${all.length}마리` : `${all.length}마리`; // 못 찾으면 0 · 주황(아래 💡 줄에서 말로)
    n.classList.toggle("none", Boolean(q.length && !list.length));
    $("mlPut").disabled = !list.length;
    if ($("mlPick").value !== keep) $("mlPrice").dataset.auto = "1"; // 고른 아이가 바뀌면 참고 가격도 다시
    hint();
  }

  function hint() {
    const m = last && (last.box || []).find((x) => x.id === $("mlPick").value);
    if (!m) {
      $("mlGet").textContent = "";
      return void ($("mlHint").textContent = $("mlFind").value.trim() ? "찾는 아이가 없습니다 — 검색어를 바꿔 보세요." : "올릴 수 있는 아이가 없습니다.");
    }
    const same = market ? market.sales.filter((x) => x.name === (m.species || m.name)) : []; // 거래 기록은 종 이름
    const avg = same.length ? Math.round(same.reduce((a, x) => a + x.price, 0) / same.length) : null;
    const suggest = avg || Math.max(5, (m.sellPrice || 1) * 4);
    if (!$("mlPrice").value || $("mlPrice").dataset.auto === "1") { $("mlPrice").value = suggest; $("mlPrice").dataset.auto = "1"; }
    const p = $("mlPrice").value | 0;
    $("mlGet").innerHTML = `팔리면 <b>🪙${Math.max(0, p - Math.floor(p * 0.05))}</b> 받아요`;
    $("mlHint").innerHTML = `💡 상점 판매가 🪙${m.sellPrice || 0}${avg ? ` · 최근 거래 평균 🪙${avg} (${same.length}건)` : " · 이 종은 아직 거래가 없어요"} · 올리면 박스에서 빠져요`;
  }

  $("mlPick").addEventListener("change", () => { $("mlPrice").dataset.auto = "1"; hint(); });
  $("mlFind").addEventListener("input", renderPick);
  $("mlFind").addEventListener("keydown", (e) => { if (e.key === "Escape" && $("mlFind").value) { $("mlFind").value = ""; renderPick(); } });
  $("mlPrice").addEventListener("input", () => { $("mlPrice").dataset.auto = "0"; hint(); });
  $("mlRefresh").onclick = () => loadMarket();

  /** 🏰 든 길드가 여럿이면 몰 위에 칩 — 지금 몰의 길드 · 다른 길드(누르면 그 길드로. 길드 화면 칩과 같아 홀 · 결투 · 레이드도 바뀐다) */
  function renderGuilds() {
    const g = last && last.guild;
    const others = ((last && last.guilds) || []).filter((x) => !x.gone);
    const el = $("mlGuilds");
    el.hidden = !(g && others.length);
    if (el.hidden) return;
    el.innerHTML = `<button class="on${g.gone ? " gone" : ""}" data-cur title="지금 보는 길드의 몰">🏰 ${esc(g.name)}</button>` +
      others.map((x) => `<button data-go="${esc(x.code)}" title="이 길드의 몰로 — 홀 · 길드원 결투 · 레이드도 이 길드로 바뀝니다">${esc(x.name)}</button>`).join("");
  }
  $("mlGuilds").addEventListener("click", async (e) => {
    const b = e.target.closest("button[data-go]");
    if (!b || b.disabled || busy) return;
    b.disabled = true;
    const was = mallCode;
    mallCode = b.dataset.go; // 바뀐 갱신(onStats)이 몰을 또 부르지 않게 — 여기서 부른다
    const r = await window.ptb.guildSwitch(b.dataset.go);
    b.disabled = false;
    if (done(r)) await loadMarket();
    else mallCode = was;
  });

  $("mlPut").onclick = async () => {
    if (busy) return;
    if (!sure($("mlPut"), "정말 올리기?")) return;
    busy = true;
    $("mlPut").disabled = true;
    try {
      if (done(await window.ptb.marketList({ id: $("mlPick").value, price: Number($("mlPrice").value) }))) $("mlPrice").dataset.auto = "1";
      await loadMarket();
    } finally {
      busy = false;
      $("mlPut").disabled = false;
    }
  };

  $("mlList").addEventListener("click", async (e) => {
    const b = e.target.closest("button[data-buy],button[data-cancel]");
    if (!b || b.disabled || busy) return;
    if (!sure(b, b.dataset.buy ? "정말 사기?" : "정말 돌려받기?")) return;
    busy = true;
    try {
      done(b.dataset.buy ? await window.ptb.marketBuy(b.dataset.buy) : await window.ptb.marketCancel(b.dataset.cancel));
      await loadWallet();
      await loadMarket();
    } finally {
      busy = false;
    }
  });

  window.ptb.onStats((s) => {
    last = s;
    renderSell();
    renderGuilds();
    if (market) renderPick();
    // 🏰 길드 화면에서 보는 길드를 바꿨으면 몰도 그 길드 것으로
    const code = s.guild && !s.guild.gone ? s.guild.code : null;
    if (view === "mall" && !$("shMall").hidden && mallCode && code !== mallCode) { mallCode = code; loadMarket(); }
  });

  window.ptbMall = { open };
})();
