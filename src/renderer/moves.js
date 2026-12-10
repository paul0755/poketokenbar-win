"use strict";
/**
 * 기술 연출 — 바탕화면 펫이 기술을 쓰는 장면.
 *
 * ── 왜 합성하나 ──
 * 쓰는 스프라이트(5세대 애니메이션)에는 제자리 대기 동작 하나뿐이고,
 * 공격 모션을 쓸 만한 라이선스로 배포하는 곳이 없다. 그래서 가진 것으로 만든다:
 *
 *   몸   분류(물리·특수·변화)마다 하나. 돌진 / 기 모으기 / 번쩍이기
 *   효과 타입마다 색과 입자 모양
 *   전용 기술 이름으로 고른 모양을 그 위에 얹는다 — 물기는 이빨, 빔은 광선 (SIGS)
 *   크기 위력이 셀수록 크고 많이. 위력 100 이상은 창이 흔들린다
 *   이름 머리 위에 잠깐. 무슨 기술인지는 글자가 제일 정확하다
 *
 * ── 그림 ──
 * 입자는 Kenney Particle Pack, 날아가는 탄 · 터짐은 도트 마법 팩(DevWizard · StarsteelGaming · Gothicvania) —
 * 모두 CC0, fx/ 폴더에 쓰는 것만 담았다(출처는 fx/CREDITS.md). 흰 그림을 타입 색으로 물들여 쓴다.
 * 펫 창에서는 펫 뒤에 애니메이션 같은 바탕(타입 색 · 속도선 · 집중선 · 기운의 띠)을 깔고,
 * 이름이 잘 알려진 기술(리프스톰 · 화염방사 · 10만볼트 · 파도타기 · 문포스 …)은 그 기술다운 장면(ANIME)을 얹는다.
 *
 * 기술마다 따로 만들면 500개를 그려야 한다. 이름에는 규칙이 있다 — "펀치",
 * "빔", "엄니". 그 규칙 스무 개 남짓으로 대부분이 걸리고, 안 걸리면 타입 연출만 나간다.
 *
 * ── 비용 ──
 * 캔버스는 연출하는 1초 남짓만 그린다. 끝나면 requestAnimationFrame 을
 * 멈춘다 — 펫은 하루 종일 떠 있으므로 노는 동안 CPU 를 쓰면 안 된다.
 */
(function () {
  /*
   * 처음엔 1.1초였다. 직접 보니 "뭔가 번쩍였나?" 수준이라 기술을 쓴 것처럼 안 보였다.
   * 두 번 몰아치고(WAVE), 맞는 자리를 타입 색으로 한 번 밝히고(flash), 이름은 3초 둔다.
   */
  const DURATION = 2000;
  const WAVE = 320; // 두 번째 몰아치기까지
  /*
   * 입자 수명 배율 — 각 입자의 life 는 "보기 좋은 길이"로 적어 두고, 실제로는 이만큼만 산다.
   * 애니풍으로 바꾸고 나니 기술이 끝난 뒤에도 2초 넘게 잔상이 남아(특수 2.2~2.5초) 펫 둘레가 지저분했다
   */
  const LIFE_K = 0.5;

  /*
   * 타입 → 입자 모양·색. 색은 원작 타입 색에서 가져와 조금 밝혔다.
   * 투명 창이라 바탕이 무엇일지 모른다 — 너무 어두운 색은 안 보인다.
   */
  const FX = {
    normal: { k: "burst", c: ["#ffffff", "#e8e4d0"] },
    fighting: { k: "burst", c: ["#ff7043", "#ffc9a8"] },
    flying: { k: "wind", c: ["#e6ecff", "#b7a6f5"] },
    poison: { k: "bubble", c: ["#c060d0", "#e3a0f0"] },
    ground: { k: "dust", c: ["#e0c068", "#b8945a"] },
    rock: { k: "burst", c: ["#c8b048", "#9a8434"] },
    bug: { k: "leaf", c: ["#b8c830", "#d6e46a"] },
    ghost: { k: "ring", c: ["#9a7fd0", "#c9b5f0"] },
    steel: { k: "burst", c: ["#d0d0e8", "#ffffff"] },
    fire: { k: "ember", c: ["#ff6a00", "#ffb000", "#ff3d00"] },
    water: { k: "drop", c: ["#3fa9ff", "#8ad6ff", "#2a7de1"] },
    grass: { k: "leaf", c: ["#4caf50", "#8bd34a", "#2e9d32"] },
    electric: { k: "bolt", c: ["#ffe600", "#fff7b0"] },
    psychic: { k: "ring", c: ["#ff5c9a", "#ffa6c9"] },
    ice: { k: "shard", c: ["#c8f6ff", "#86e6ff", "#ffffff"] },
    dragon: { k: "ring", c: ["#8a5cff", "#b9a0ff"] },
    dark: { k: "ring", c: ["#8a7466", "#4a3c34"] },
    fairy: { k: "sparkle", c: ["#ff9ee5", "#ffd6f4"] },
  };
  const DEFAULT_FX = FX.normal;

  /* ✨ Kenney Particle Pack(CC0) — 타입마다 쓸 그림. 흰 그림을 타입 색으로 물들여 쓴다 */
  const KS = {
    normal: ["star_06", "star_07", "star_08", "circle_05"],
    fighting: ["star_09", "spark_01", "spark_02", "scorch_01"],
    flying: ["twirl_01", "twirl_02", "twirl_03", "trace_02"],
    poison: ["circle_01", "circle_02", "circle_04", "smoke_04"],
    ground: ["smoke_01", "smoke_02", "smoke_03", "dirt_01", "dirt_02"],
    rock: ["dirt_01", "dirt_02", "dirt_03", "scorch_02"],
    bug: ["slash_02", "slash_03", "star_04"],
    ghost: ["smoke_05", "smoke_08", "twirl_02", "magic_02"],
    steel: ["spark_01", "spark_02", "spark_04", "star_08", "flare_01"],
    fire: ["flame_02", "flame_03", "flame_04", "muzzle_02", "muzzle_04", "fire_02"],
    water: ["circle_05", "trace_04", "trace_05"], // circle_02 는 고리라 물줄기 앞에 파란 동그라미로 보였다
    grass: ["slash_02", "slash_03", "twirl_03"],
    electric: ["spark_05", "spark_06", "spark_03", "spark_04"],
    psychic: ["magic_01", "magic_02", "twirl_01", "light_02"],
    ice: ["star_01", "star_02", "star_06", "flare_01", "magic_04"],
    dragon: ["twirl_01", "twirl_02", "flame_01", "magic_05"],
    dark: ["smoke_07", "smoke_09", "scorch_03", "twirl_02"],
    fairy: ["star_03", "star_05", "star_09", "symbol_01", "light_01"],
  };
  for (const k in KS) FX[k].s = KS[k];
  const KBASE = "fx/kenney/"; // 펫 창 · 메인 창 · 야생 창 모두 src/renderer 의 html 이라 상대 경로로 닿는다
  const KIMG = {};
  const kimg = (n) => KIMG[n] || ((KIMG[n] = new Image()), (KIMG[n].src = KBASE + n + ".png"), KIMG[n]);
  for (const k in KS) KS[k].forEach(kimg);
  const TINT = new Map();
  /* 밝은 바탕(흰 창 · 밝은 바탕화면)에서 흰 · 노랑 · 하늘색 연출이 묻힌다. 밝은 색에만 어두운 테두리를 준다 —
     어두운 바탕에서는 테두리가 바탕에 묻혀 거의 안 보이고, 밝은 바탕에서는 윤곽이 된다 */
  const LUM = new Map();
  function lum(c) {
    if (LUM.has(c)) return LUM.get(c);
    const m = /^#([0-9a-f]{6})$/i.exec(c || "");
    let v = 0;
    if (m) { const n = parseInt(m[1], 16); v = (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255; }
    LUM.set(c, v);
    return v;
  }
  const BRIGHT = 0.72;
  function rimOf(c) {
    const m = /^#([0-9a-f]{6})$/i.exec(c || "");
    if (!m) return "#333344";
    const n = parseInt(m[1], 16), k = 0.36;
    const h = (v) => Math.round(v * k).toString(16).padStart(2, "0");
    return "#" + h(n >> 16) + h((n >> 8) & 255) + h(n & 255);
  }
  /** 흰 그림을 c 색으로 — 128px 캔버스로 한 번만 만든다 */
  function tinted(n, c) {
    const key = n + c;
    if (TINT.has(key)) return TINT.get(key);
    const im = kimg(n);
    if (!im.complete || !im.naturalWidth) return null;
    const cv = document.createElement("canvas");
    cv.width = cv.height = 128;
    const x = cv.getContext("2d");
    x.drawImage(im, 0, 0, 128, 128);
    x.globalCompositeOperation = "source-in";
    x.fillStyle = c;
    x.fillRect(0, 0, 128, 128);
    TINT.set(key, cv);
    return cv;
  }
  // 그림으로 그리는 입자 종류. 번개 · 고리 · 바람은 선을 그대로 두고 그림(kspr)을 얹는다
  const SPRK = { burst: 1, ember: 1, drop: 1, shard: 1, leaf: 1, bubble: 1, sparkle: 1, dust: 1, kspr: 1 };
  const DARK = { dark: 1 }; // 어두운 색은 더하기로 섞으면 사라진다

  /* 🎮 도트 마법(CC0) — DevWizard Pixelart Spells(D) · Gothicvania Magic Pack 9(G) · StarsteelGaming Spell Effects(S).
     특수 기술은 타입의 도트 탄이 날아가고, 맞는 자리에 도트 터짐이 난다. 펫과 같은 도트라 결이 맞는다 */
  const PXB = "fx/pixel/";
  const seq = (pre, n) => Array.from({ length: n }, (_, i) => pre + (i + 1) + ".png");
  const PXD = {
    fireball: { frames: seq("fireball-", 9) },
    icespear: { frames: seq("icespear-", 6) },
    plant: { sheet: "plant-missile.png", fw: 16 },
    rock: { sheet: "rock-sling.png", fw: 16, spin: true },
    wind: { sheet: "wind-bolt.png", fw: 16 },
    darkBolt: { sheet: "darkness-bolt.png", fw: 16 },
    arcane: { sheet: "arcane-bolt.png", fw: 16 },
    magicOrb: { sheet: "magic-orb.png", fw: 16 },
    magicRay: { sheet: "magic-ray.png", fw: 16 },
    magicSparks: { sheet: "magic-sparks.png", fw: 16 },
    dFireball: { sheet: "fireball-small.png", fw: 16 },
    waterBlast: { sheet: "water-blast.png", fw: 16 },
    bwRay: { sheet: "bw-ray.png", fw: 16 },
    lightBolt: { sheet: "light-bolt.png", fw: 16 },
    pure: { sheet: "pure-bolt.png", fw: 16 },
    purity: { sheet: "bolt-of-purity.png", fw: 16 },
    sparks: { sheet: "bw-sparks.png", fw: 16 },
    firebomb: { sheet: "firebomb.png", fw: 16 },
    lightning: { frames: seq("lightning-", 11) },
  };
  const pxImg = (u) => { const i = new Image(); i.src = PXB + u; return i; };
  for (const k in PXD) {
    const d = PXD[k];
    if (d.sheet) d.img = pxImg(d.sheet);
    else d.imgs = d.frames.map(pxImg);
  }
  /** 몇 번째 장면 — [그림, sx, sy, w, h] */
  function pxFrame(d, i) {
    if (d.sheet) {
      if (!d.img.complete || !d.img.naturalWidth) return null;
      const n = Math.max(1, Math.floor(d.img.naturalWidth / d.fw));
      return [d.img, (i % n) * d.fw, 0, d.fw, d.img.naturalHeight, n];
    }
    const im = d.imgs[i % d.imgs.length];
    return im.complete && im.naturalWidth ? [im, 0, 0, im.naturalWidth, im.naturalHeight, d.imgs.length] : null;
  }
  // 타입 → 특수 기술의 탄 · 맞는 자리의 터짐
  const PX_SHOT = {
    fire: "fireball", ice: "icespear", grass: "plant", bug: "plant",
    flying: "wind", dark: "darkBolt", ghost: "magicOrb", psychic: "arcane", poison: "magicSparks", fairy: "pure",
    normal: "lightBolt", fighting: "lightBolt", steel: "purity", dragon: "magicRay",
  };
  const PX_HIT = { fire: "firebomb", water: "splash", electric: "lightning" };
  // 빔 기술(화염방사 · 하이드로펌프 · 냉동빔 · 솔라빔 · 파괴광선)에 깔 도트 결 — 한 칸을 이어 붙인다
  const PX_RAY = { fire: "dFireball", water: "waterBlast", grass: "plant", bug: "plant", normal: "bwRay", steel: "bwRay", psychic: "magicRay", dragon: "magicRay", fairy: "bwRay" };
  const ROUND_SHOT = { magicOrb: 1, darkOrb: 1, fireball: 1, waterBolt: 1, arcane: 1, pure: 1, purity: 1 }; // 둥근 탄 — 구슬 기술의 선 구슬을 대신할 수 있다
  /*
   * 🎬 기술 이름에 맞춘 연출 — 위에서부터 처음 걸리는 것 하나. 타입 연출 위에 그 기술다운 장면을 얹는다.
   *   k        모양 (spawnAnime)
   *   replace  선 연출(SIGS) · 도트 탄을 빼고 이 장면이 주인공
   *   o        모양마다의 손잡이(색 · 그림 · 개수)
   */
  const ANIME = [
    { re: /리프스톰|꽃잎댄스|꽃보라|매지컬리프|잎날가르기|나뭇잎/, k: "vortex", replace: true, o: { spr: ["slash_02", "slash_03"], c: ["#5ad65a", "#b6f06a", "#2e9d32"], fling: true } },
    { re: /회오리|폭풍|모래지옥|소용돌이|모래바람|바람일으키기/, k: "vortex", replace: true, o: { spr: ["twirl_01", "twirl_02", "smoke_02"], fling: false } },
    { re: /불대문자/, k: "kanji", replace: true },
    { re: /화염방사|열풍|불꽃세례|오버히트|분화|용의숨결/, k: "flame", replace: true },
    { re: /하이드로펌프|물대포|하이드로캐논|해수스파우팅|열탕/, k: "jet", replace: true },
    { re: /냉동빔|오로라빔|얼음숨결/, k: "icebeam", replace: true },
    { re: /용의파동/, k: "dragon", replace: true },
    { re: /드래곤다이브/, k: "spray", replace: true, o: { spr: ["flame_01", "magic_05", "twirl_01"], c: ["#8a5cff", "#c9a8ff", "#5a2cff"], n: 30, spread: 0.26, sp: 3, z: 0.14, grow: 1.4 } },
    { re: /솔라빔/, k: "beam", replace: true, o: { pal: "solar" } },
    { re: /파괴광선|하이퍼빔/, k: "beam", replace: true, o: { pal: "hyper" } },
    { re: /러스터캐논/, k: "beam", replace: true, o: { pal: "luster" } },
    { re: /섀도볼/, k: "ball", replace: true, o: { pal: "shadow" } },
    { re: /에너지볼/, k: "ball", replace: true, o: { pal: "energy" } },
    { re: /파동탄/, k: "ball", replace: true, o: { pal: "aura" } },
    { re: /오물폭탄|헤도로폭탄|더스트슈트|오물웨이브|애시드봄/, k: "sludge", replace: true },
    { re: /에어슬래시|에어컷터|진공파|칼바람|리프블레이드|사이코커터|시저크로스|크로스촙|크로스포이즌|섀도클로|드래곤클로|깨트리다/, k: "xslash" },
    { re: /10만볼트|방전|일렉트릭볼|전격파|번개펀치|볼트체인지|전기쇼크/, k: "zap" },
    { re: /파도타기|탁류|하이드로스팀|웨이브태클|아쿠아테일/, k: "wave", replace: true },
    { re: /눈보라|얼다바람|눈싸라기/, k: "blizzard", replace: true },
    { re: /솔라블레이드|기가임팩트/, k: "charge" },
    { re: /문포스|드레인키스/, k: "moon", replace: true },
    { re: /매지컬샤인|플래시|원시의힘|파워젬/, k: "rays" },
    { re: /치근거리기|애교부리기|헤롱헤롱|천사의키스|유혹|하트스탬프|달콤한키스/, k: "hearts" },
    { re: /용성군|유성군|스톤샤워|락블라스트|별의?|코스믹/, k: "meteor", replace: true },
    { re: /스톤에지|락블레이드|스텔스록|땅가르기|대지의힘|원시의힘/, k: "spikes" },
    { re: /지진|매그니튜드|땅고르기|대지진/, k: "quake", replace: true },
    { re: /깨물어부수기|깨물기|^물기$|엄니|필살앞니|분노의앞니|사이코팽/, k: "bite", replace: true },
    { re: /인파이트|연속펀치|폭렬펀치|마하펀치|바늘미사일|연속뺨치기|난타|더블어택|트리플킥|코멧펀치|불릿펀치|드레인펀치|몸통박치기/, k: "barrage" },
    { re: /아이언헤드|메탈클로|강철날개|아이언테일|철벽|메탈버스트|헤비봄버/, k: "gleam" },
    { re: /전광석화|신속|돌진|기습|니트로차지|브레이브버드|플레어드라이브|와일드볼트|볼트태클|아쿠아제트|아이스펀치|번개엄니/, k: "dash" },
    { re: /사이코키네시스|신통력|사이코쇼크|미래예지|사이코브레이크/, k: "psy", replace: true, o: { c: ["#ff5ca8", "#ffa6d6", "#c77dff"] } },
    { re: /사념의박치기/, k: "ripple", o: { c: ["#ff5c9a", "#ffa6c9", "#ffffff"] } },
    { re: /악의파동/, k: "darkpulse", replace: true },
    { re: /나쁜음모|속임수|악의기운/, k: "ripple", o: { c: ["#4a2a3a", "#c0392b", "#8a7466"], dark: true } },
    { re: /섀도다이브|병상첨병|나이트헤드|원한/, k: "vortex", o: { spr: ["smoke_05", "smoke_08", "twirl_02"], c: ["#5a3c8a", "#9a7fd0", "#2c1c48"], fling: false, dark: true, n: 16 } },
    { re: /기가드레인|메가드레인|흡수|흡혈|꿈먹기|씨뿌리기|드레인펀치/, k: "drain" },
  ];

  /** 이름표 바탕색. 원작 타입 색 그대로 — 글자는 흰색이라 진한 쪽이 낫다. */
  const TAG = {
    normal: "#a8a878", fighting: "#c03028", flying: "#a890f0", poison: "#a040a0",
    ground: "#e0c068", rock: "#b8a038", bug: "#a8b820", ghost: "#705898",
    steel: "#b8b8d0", fire: "#f08030", water: "#6890f0", grass: "#78c850",
    electric: "#f8d030", psychic: "#f85888", ice: "#98d8d8", dragon: "#7038f8",
    dark: "#705848", fairy: "#ee99ac",
  };

  const GLOW = { ember: 1, bolt: 1, sparkle: 1, shard: 1, ring: 1, beam: 1, orb: 1, slash: 1, glare: 1, hex: 1, star: 1 };

  /*
   * 전용 연출. 위에서부터 처음 걸리는 것 하나만 쓴다 — 순서가 곧 우선순위다.
   * "분노의앞니"는 분노보다 엄니가, "크로스촙"은 크로스(베기)보다 촙(주먹)이 맞다.
   *
   *   k     모양 (spawnSig)
   *   body  몸 연출을 분류 대신 이걸로 (pulse | charge | lunge | clone | sleep)
   *   solo  타입 입자를 뿌리지 않는다. 눈빛·자장가에 불꽃이 튀면 이상하다
   */
  const SIGS = [
    { re: /물기|깨물|엄니|앞니|꿀꺽|야금야금|벌레먹기|흡혈/, k: "jaws", body: "lunge" },
    { re: /대폭발|자폭|목숨걸기/, k: "explode", body: "pulse", solo: true },
    { re: /노래|풀피리/, k: "song", body: "pulse", solo: true },
    { re: /잠자기|하품|잠꼬대|코골기|게으름피우기|수면가루|버섯포자|악몽/, k: "sleep", body: "sleep", solo: true },
    { re: /째려보기|겁나는얼굴|뱀눈초리|검은눈빛|이상한빛|꿰뚫어보기|미라클아이|마음의눈|록온|판별|최면술/, k: "glare", body: "pulse", solo: true },
    { re: /^분노$|역린|난동부리기|객기|분발|화풀이|소란피기|분연|원한|원념|저주|분노가루/, k: "rage", body: "pulse", solo: true },
    { re: /회복|광합성|아침햇살|달빛|날개쉬기|희망사항|알낳기|치유|치료|아로마|아쿠아링|뿌리박기|리프레시|드레인|흡수|꿈먹기/, k: "heal" },
    { re: /^방어$|지키기|리플렉터|빛의장막|철벽|웅크리기|단단해지기|버티기|배리어|블록|가드|매직코트|미러코트|껍질에숨기|방어지령|대타출동|흰안개/, k: "shield", body: "pulse", solo: true },
    { re: /그림자분신|순간이동|바꿔치기|트릭$|흉내|따라하기|텍스처|작아지기/, k: "clone", body: "clone", solo: true },
    { re: /울음|울부짖|소리|보이스|금속음|초음파|소닉붐|에코|싱크로노이즈|멀리짖기|바크아웃/, k: "sound", body: "charge" },
    { re: /칼춤|용의춤|나비춤|기합$|명상|비축하기|나쁜음모|벌크업|성장|코스믹파워|요가포즈|똬리틀기|손톱갈기|자기암시|기충전|^충전$|고속이동|기어체인지|껍질깨기|부추기기|뽐내기|정신차리기|바디퍼지|깃털댄스|꽃잎댄스|불꽃춤/, k: "buff", body: "pulse", solo: true },
    { re: /꼬리흔들기|간지르기|애교부리기|거짓울음|유혹|모래뿌리기|연막|달콤한향기|실뿜기|전기자석파|독가루|저리가루|도발|트집|앙코르|봉인|흑안개|헤롱헤롱|천사의키스|악마의키스|핥기|스모그|독가스/, k: "debuff", body: "pulse" },
    { re: /지진|땅고르기|땅가르기|매그니튜드|대지의힘|눈사태|하드롤러|짓밟기/, k: "quake", body: "lunge" },
    { re: /번개$|눈보라|폭풍|모래바람|싸라기눈|눈싸라기|비바라기|쾌청|회오리|리프스톰|탁류|파도타기|조수|연옥|불대문자|돌떨구기|스톤샤워|고드름떨구기|스텔스록|오물웨이브|열탕/, k: "rain", body: "charge" },
    { re: /빔|광선|레이저|방사|펌프|대포|캐논|전자포|오버히트|해수스파우팅|분화|열풍|숨결|불꽃세례|거품광선|오로라|시그널|미러샷/, k: "beam", body: "charge" },
    { re: /볼$|구슬|폭탄|봄$|봄버|탄$|머드샷|얼음뭉치|파워젬|스피드스타|프레젠트|부메랑|씨기관총|록블라스트|암석포/, k: "orb", body: "charge" },
    { re: /파동|웨이브|사이코키네시스|신통력|염동력|사이코쇼크|진공파|전격파|방전|나이트헤드|원시의힘|미래예지/, k: "pulse", body: "charge" },
    { re: /펀치|주먹|촙|당수|손바닥|뺨치기|발경|해머|바위깨기|힘껏치기|막치기/, k: "punch", body: "lunge" },
    { re: /킥|차기|스탬프|안다리걸기/, k: "kick", body: "lunge" },
    { re: /베기|할퀴기|클로|커터|크로스|자르기|가르기|블레이드|칼|슬래시|가위|손톱|잎날|채찍|날개치기|강철날개/, k: "slash", body: "lunge" },
    { re: /휘감기|조이기|김밥말이|사슬묶기|풀묶기|거미집|일렉트릭네트|모래지옥|쥐어짜기/, k: "bind", body: "pulse" },
    { re: /바람/, k: "gust", body: "charge" },
    { re: /찌르기|뿔|니들|바늘|침$|쪼기|쪼아대기|드릴|메가혼|우드혼|부리|가시대포|압정/, k: "stab", body: "lunge" },
    { re: /박치기|돌진|태클|임팩트|브레이브버드|플레어드라이브|와일드볼트|아이언헤드|우드해머|누르기|니트로차지|폭포오르기|제트|전광석화|신속|테일|괴력|엄청난힘|인파이트|기습|속여때리기|애크러뱃|따라가때리기|집단구타|야습|구르기|바퀴|고속스핀|다이빙|공중날기|다이브|뛰어오르기|프리폴|휩|던지기|메탈버스트|카운터|리벤지|보복/, k: "impact", body: "lunge" },
  ];

  /**
   * 위력 → 크기. 위력 40(박치기)이 0.95, 120(파괴광선급)이 1.45 쯤이다.
   * 변화 기술은 위력이 없다 — 1로 둔다.
   */
  const scaleOf = (power) => (power ? Math.min(1.5, Math.max(0.8, 0.7 + power / 160)) : 1);

  const rnd = (a, b) => a + Math.random() * (b - a);
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

  /**
   * 무대 하나. 캔버스·이름표·입자 상태를 따로 가진다.
   *
   * 처음엔 펫 창 하나만 생각해 전역 상태 한 벌로 짰다. 결투 화면에는 무대가 둘이라
   * (양쪽 포켓몬) 한 벌을 나눠 쓰면 한쪽 연출이 다른 쪽을 지운다.
   */
  function create(root) {
    let canvas, ctx, tag, size = 128;
    let bg = null, bctx = null, cut = null; // 🎬 펫 뒤 바탕
    let parts = [];
    let raf = 0;
    let endAt = 0;
    let playing = false;

    function ensure() {
      if (canvas) return;
      canvas = document.createElement("canvas");
      canvas.className = "fx";
      root.appendChild(canvas);
      ctx = canvas.getContext("2d");
      // 🎬 바탕 캔버스는 맨 앞(펫보다 먼저)에 둬서 펫 뒤에 그려진다. 펫 창 · 야생 창(무대가 body)에서만 —
      // 결투 탭 · 레이드 방은 연출 층이 그림 위에 겹친 칸이라 바탕을 깔면 포켓몬을 가린다
      if (root === document.body) {
        bg = document.createElement("canvas");
        bg.className = "fx fxbg";
        root.insertBefore(bg, root.firstChild);
        bctx = bg.getContext("2d");
      }
      tag = document.createElement("div");
      tag.className = "moveTag";
      root.appendChild(tag);
    }

    function resize() {
      // 펫 창은 창 전체, 결투 화면은 칸 하나가 무대다.
      // 💎 넓은 메가는 펫 창이 옆으로 넓다(높이는 그대로) — 무대는 높이만 한 정사각형을 가운데에 둔다
      const body = root === document.body;
      size = Math.max(body ? Math.min(window.innerWidth, window.innerHeight) : root.clientWidth, 64);
      const left = body ? Math.round((window.innerWidth - size) / 2) : 0;
      const top = body ? Math.max(0, window.innerHeight - size) : 0;
      const dpr = window.devicePixelRatio || 1;
      for (const [cv, cx] of [[canvas, ctx], [bg, bctx]]) {
        if (!cv) continue;
        cv.width = Math.round(size * dpr);
        cv.height = Math.round(size * dpr);
        cv.style.width = cv.style.height = size + "px";
        if (body) Object.assign(cv.style, { left: left + "px", top: top + "px", right: "auto", bottom: "auto" });
        cx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
    }

    /**
     * 창 가장자리에서 연출이 자연스럽게 사라지게 — 펫 창은 네모라 빔 · 입자 · 바탕이 가장자리에서 칼같이 잘리면
     * "네모 상자 안의 효과"로 보인다. 그린 뒤 가장자리 띠(창의 22%)를 안쪽으로 갈수록 덜 지운다. 모서리는 두 번 지워져 둥글게
     */
    function feather(c) {
      const s = size, f = s * 0.16;
      c.save();
      c.globalCompositeOperation = "destination-out";
      c.globalAlpha = 1;
      c.shadowBlur = 0;
      const edge = (x0, y0, x1, y1, rx, ry, rw, rh) => {
        const g = c.createLinearGradient(x0, y0, x1, y1);
        g.addColorStop(0, "rgba(0,0,0,1)");
        g.addColorStop(0.45, "rgba(0,0,0,0.55)");
        g.addColorStop(1, "rgba(0,0,0,0)");
        c.fillStyle = g;
        c.fillRect(rx, ry, rw, rh);
      };
      edge(0, 0, f, 0, 0, 0, f, s);
      edge(s, 0, s - f, 0, s - f, 0, f, s);
      edge(0, 0, 0, f, 0, 0, s, f);
      edge(0, s, 0, s - f, 0, s - f, s, f);
      c.restore();
    }

    /* ---------------- 입자 ---------------- */

    /**
     * 입자를 뿌린다. 원점은 분류마다 다르다 —
     * 물리는 앞쪽 부딪히는 자리, 특수는 몸에서 앞으로, 변화는 몸 둘레.
     */
    function spawn(fx, cls, dir, delay = 0, amount = 1, scale = 1) {
      const s = size;
      const body = { x: s / 2, y: s * 0.62 }; // 스프라이트는 아래에 붙어 있다
      const front = { x: s / 2 + dir * s * 0.3, y: s * 0.6 };
      const o = cls === "physical" ? front : body;
      const t0 = performance.now() + delay;
      // 맞는 자리가 잠깐 밝아진다. 입자보다 먼저 눈에 들어오는 신호다
      parts.push({ k: "flash", c: fx.c[0], x: o.x, y: o.y, born: t0, life: 480, sc: scale });
      if (amount <= 0) return;
      const n0 = { burst: 18, ember: 26, drop: 22, shard: 16, bolt: 3, leaf: 14, bubble: 14, ring: 3, sparkle: 16, wind: 8, dust: 18 }[fx.k] || 14;
      const n = Math.max(1, Math.round(n0 * amount * scale));

      for (let i = 0; i < n; i++) {
        const p = {
          k: fx.k,
          c: pick(fx.c),
          x: o.x, y: o.y, vx: 0, vy: 0,
          r: rnd(3, 5.5) * (s / 128) * scale,
          rot: rnd(0, Math.PI * 2), vr: rnd(-0.2, 0.2),
          born: t0 + (fx.k === "ring" ? i * 180 : rnd(0, 250)),
          life: rnd(900, 1400),
          ph: rnd(0, Math.PI * 2),
          dark: fx === FX.dark,
        };
        if (fx.s) p.spr = pick(fx.s);
        const sp = s / 128; // 창 크기에 맞춰 속도도 늘린다
        switch (fx.k) {
          case "burst": {
            const a = rnd(0, Math.PI * 2);
            const v = rnd(1.2, 3.2) * sp;
            p.vx = Math.cos(a) * v; p.vy = Math.sin(a) * v; p.life = rnd(500, 850);
            break;
          }
          case "ember":
            p.x += rnd(-0.25, 0.25) * s; p.y += rnd(-0.05, 0.2) * s;
            p.vx = dir * rnd(0.2, 1.2) * sp; p.vy = -rnd(0.8, 2.0) * sp; p.r *= 1.3;
            break;
          case "drop":
            p.vx = dir * rnd(1.2, 3.0) * sp; p.vy = -rnd(1.0, 2.6) * sp;
            break;
          case "shard":
            p.vx = dir * rnd(0.8, 2.6) * sp + rnd(-0.6, 0.6) * sp; p.vy = rnd(-1.6, 0.4) * sp; p.r *= 1.4;
            break;
          case "bolt":
            p.life = rnd(800, 1100);
            break;
          case "leaf":
            p.x += rnd(-0.2, 0.2) * s; p.y += rnd(-0.2, 0.15) * s;
            p.vx = dir * rnd(0.8, 2.0) * sp; p.vy = rnd(-0.8, 0.3) * sp; p.r *= 1.6;
            break;
          case "bubble":
            p.x += rnd(-0.28, 0.28) * s; p.y += rnd(0, 0.2) * s;
            p.vy = -rnd(0.5, 1.3) * sp; p.r *= rnd(1.2, 2.2);
            break;
          case "ring":
            p.life = 900;
            break;
          case "sparkle":
            p.x += rnd(-0.35, 0.35) * s; p.y += rnd(-0.4, 0.25) * s; p.r *= 1.6;
            p.vy = -rnd(0.1, 0.5) * sp;
            break;
          case "wind":
            p.x = dir > 0 ? rnd(0, 0.3) * s : rnd(0.7, 1) * s; p.y = rnd(0.25, 0.85) * s;
            p.vx = dir * rnd(2.5, 4.5) * sp; p.r = rnd(0.12, 0.25) * s;
            break;
          case "dust":
            p.y = s * rnd(0.86, 0.95); p.x += rnd(-0.1, 0.1) * s;
            p.vx = rnd(-2.2, 2.2) * sp; p.vy = -rnd(0.1, 0.7) * sp; p.r *= rnd(1.4, 2.6);
            break;
        }
        parts.push(p);
      }
      if (fx.s && (fx.k === "bolt" || fx.k === "ring" || fx.k === "wind")) {
        const m = Math.round(12 * amount * scale);
        for (let i = 0; i < m; i++) {
          const a = rnd(0, Math.PI * 2), v = rnd(0.4, 1.6) * (s / 128);
          parts.push({
            k: "kspr", spr: pick(fx.s), c: pick(fx.c), dark: fx === FX.dark,
            x: o.x + rnd(-0.12, 0.12) * s, y: o.y + rnd(-0.15, 0.1) * s,
            vx: Math.cos(a) * v + (fx.k === "wind" ? dir * 2.2 * (s / 128) : 0), vy: Math.sin(a) * v - 0.3,
            r: rnd(4, 7) * (s / 128) * scale, rot: rnd(0, 6.28), vr: rnd(-0.12, 0.12),
            born: t0 + rnd(0, 300), life: rnd(700, 1100),
          });
        }
      }
      // 변화 기술은 무슨 타입이든 몸에서 퍼지는 고리 하나를 더한다 — "뭔가 걸었다"는 신호
      if (cls === "status") {
        parts.push({ k: "ring", c: fx.c[0], x: body.x, y: body.y, born: t0, life: 1000, r: 0 });
      }
    }

    /** 🎮 도트 탄 · 터짐 */
    const PX_GLOW = { ghost: "#d9c2ff", dark: "#ff6a5a", dragon: "#c7b0ff" }; // 어두운 도트는 테두리가 빛나야 바탕에서 보인다
    /** 💧 물이 부딪힌 자리 — 물방울이 위로 튀고 물결 고리가 퍼진다 */
    function splashAt(x, y, born, ring = true) {
      const s = size, u = s / 128;
      for (let i = 0; i < 9; i++) {
        const a = -Math.PI / 2 + rnd(-1.3, 1.3);
        parts.push({ k: "an_drop", light: true, x, y, vx: Math.cos(a) * rnd(1, 2.6) * u, vy: Math.sin(a) * rnd(1.4, 3) * u, g: 0.12 * u,
          z: s * rnd(0.02, 0.04), born: born + rnd(0, 140), life: rnd(500, 800) });
      }
      if (ring) for (let i = 0; i < 2; i++) parts.push({ k: "an_rip", x, y: y + s * 0.03, c: i ? "#9fdcff" : "#2f8fe8", born: born + i * 120, life: 520 });
    }

    /**
     * 💧 물줄기 한 벌 — 게임의 하이드로펌프처럼: 입에서 좁게 나와 원뿔로 넓어지는 빛나는 물줄기(흰 심 · 하늘색 몸),
     * 가장자리에서 출렁이며 앞으로 밀려가는 물덩이, 입 둘레로 부채꼴로 튀는 물보라 줄, 반짝이는 물방울
     */
    const JET_PAL = {
      water: { glow: "#1f9bff", shadow: "#3fc0ff", b0: "rgba(140,230,255,.95)", b1: "rgba(30,140,250,.8)", c0: "rgba(255,255,255,1)", c1: "rgba(215,248,255,.9)", c2: "rgba(170,230,255,.4)", streak: "rgba(255,255,255,.8)", m1: "rgba(140,225,255,.8)", m2: "rgba(40,150,255,0)", rough: 1 },
      fire: { glow: "#ff4a00", shadow: "#ff7a1a", b0: "rgba(255,214,90,.95)", b1: "rgba(255,70,20,.82)", c0: "rgba(255,255,235,1)", c1: "rgba(255,240,160,.92)", c2: "rgba(255,170,60,.4)", streak: "rgba(255,245,200,.7)", m1: "rgba(255,200,90,.85)", m2: "rgba(255,80,20,0)", rough: 1.7 },
      ice: { glow: "#6fd6ff", shadow: "#bff0ff", b0: "rgba(225,250,255,.95)", b1: "rgba(110,205,255,.85)", c0: "rgba(255,255,255,1)", c1: "rgba(240,252,255,.95)", c2: "rgba(200,240,255,.5)", streak: "rgba(255,255,255,.9)", m1: "rgba(210,245,255,.9)", m2: "rgba(120,200,255,0)", rough: 0.15 },
      // 광선 셋 — 거의 곧은 굵은 띠(rough 가 작다). 솔라빔은 흰 심에 연두 빛, 파괴광선은 흰 심에 주황 빛, 러스터캐논은 은빛
      solar: { glow: "#8cff2a", shadow: "#d8ff6a", b0: "rgba(255,255,215,.95)", b1: "rgba(140,235,55,.85)", c0: "rgba(255,255,255,1)", c1: "rgba(255,255,230,.95)", c2: "rgba(225,255,165,.6)", streak: "rgba(255,255,240,.9)", m1: "rgba(240,255,170,.9)", m2: "rgba(130,230,50,0)", rough: 0.12 },
      hyper: { glow: "#ff7a10", shadow: "#ffc060", b0: "rgba(255,250,210,.95)", b1: "rgba(255,140,35,.85)", c0: "rgba(255,255,255,1)", c1: "rgba(255,250,225,.95)", c2: "rgba(255,205,135,.6)", streak: "rgba(255,255,235,.9)", m1: "rgba(255,230,150,.9)", m2: "rgba(255,115,25,0)", rough: 0.12 },
      luster: { glow: "#8aa8ff", shadow: "#dfe8ff", b0: "rgba(250,252,255,.95)", b1: "rgba(140,165,230,.85)", c0: "rgba(255,255,255,1)", c1: "rgba(245,248,255,.95)", c2: "rgba(200,212,245,.6)", streak: "rgba(255,255,255,.9)", m1: "rgba(230,238,255,.9)", m2: "rgba(130,155,230,0)", rough: 0.1 },
      // 용의파동 — 보라 · 남빛 기운, 가장자리가 크게 일렁인다
      dragon: { glow: "#6a3cff", shadow: "#9a7aff", b0: "rgba(215,195,255,.95)", b1: "rgba(85,50,230,.85)", c0: "rgba(255,255,255,1)", c1: "rgba(235,225,255,.92)", c2: "rgba(165,135,255,.45)", streak: "rgba(240,230,255,.85)", m1: "rgba(200,180,255,.9)", m2: "rgba(85,50,230,0)", rough: 0.9 },
    };
    /** 광선 바깥 빛 · 기 모으기 색 */
    const BEAM_C = { solar: "#a6ff4a", hyper: "#ffa030", luster: "#b8c8ff" };
    /** 🔮 날아가는 기운 구슬 — 속 · 몸 · 테두리 · 겉빛 */
    const BALL_PAL = {
      shadow: { core: "#12061f", mid: "#4a1f86", rim: "#c9a6ff", glow: "#7a3cff" },
      energy: { core: "#f2ffd8", mid: "#6fd030", rim: "#e0ffb8", glow: "#58e02a" },
      aura: { core: "#ffffff", mid: "#3a8cff", rim: "#cfe6ff", glow: "#2f7bff" },
    };
    /** 출렁이는 덩어리 · 방울 색 — 진한 몸 · 밝은 몸 · 광택 · 꼬리 */
    const BLOB_PAL = {
      water: ["#1460c4", "#3fb4ff", "rgba(235,250,255,.95)", "rgba(120,210,255,.7)"],
      sludge: ["#4a1260", "#a640c8", "rgba(245,215,255,.9)", "rgba(200,120,230,.6)"],
    };

    function jetFx(x, y, len, w0, w1, dir, born, life, n) {
      const s = size, u = s / 128;
      parts.push({ k: "an_jet", x, y, len, w0, w1, born, life, dir });
      const wAt = (q) => w0 + (w1 - w0) * q;
      for (let i = 0; i < n; i++) {
        const q = rnd(0.05, 0.7), side = Math.random() < 0.5 ? -1 : 1;
        parts.push({ k: "an_blob", x: x + dir * len * q, y: y + side * wAt(Math.min(1, q * 2)) * rnd(0.3, 0.55), vx: dir * rnd(1.4, 2.8) * u, vy: side * rnd(0.2, 0.8) * u,
          z: s * rnd(0.09, 0.15) * (0.7 + q * 0.6), rot: rnd(0, 6.28), vr: rnd(-0.1, 0.1), born: born + 60 + rnd(0, life * 0.45), life: rnd(700, 1000) });
      }
      for (let i = 0; i < Math.round(n * 0.5); i++) {
        const a = (Math.random() < 0.5 ? -1 : 1) * rnd(0.5, 1.9);
        parts.push({ k: "an_spray", x, y, a: dir > 0 ? a : Math.PI - a, L: s * rnd(0.1, 0.22), born: born + rnd(0, 160), life: rnd(420, 620) });
      }
      for (let i = 0; i < Math.round(n * 0.7); i++) {
        const q = rnd(0.1, 1);
        parts.push({ k: "an_drop", light: true, x: x + dir * len * q, y: y + rnd(-1, 1) * wAt(q) * 0.7, vx: dir * rnd(0.6, 2) * u, vy: rnd(-1.8, 0.6) * u, g: 0.09 * u,
          z: s * rnd(0.02, 0.04), born: born + 80 + rnd(0, life * 0.5), life: rnd(600, 900) });
      }
    }

    function spawnPx(type, cls, dir, sig, delay) {
      const s = size, t0 = performance.now() + delay, u = s / 128;
      const B = { x: s / 2, y: s * 0.6 };
      // 맞는 자리 — 물리는 창 가장자리에 붙으면 도트가 반쯤 잘린다. 조금 안쪽에서
      const F = { x: s / 2 + dir * s * (cls === "physical" ? 0.22 : 0.3), y: s * 0.62 };
      const glow = PX_GLOW[type];
      // 방벽(철벽 · 지키기)은 지금의 육각 방벽 그대로 — 도트 방패는 몸을 다 가리는 파란 원이라 뺐다
      if (cls === "status") return;
      let ht = 0;
      if (sig && sig.k === "beam" && PX_RAY[type]) {
        parts.push({ k: "px", d: PX_RAY[type], ray: true, x: B.x + dir * s * 0.1, y: s * 0.55, h: s * 0.15, len: s * 0.62, born: t0 + 40, life: 860, fms: 50, dir });
        ht = 250;
      }
      if (cls === "special" && type === "water" && !(sig && sig.k === "beam")) {
        // 💧 물 — 도트 물탄은 덩어리처럼 보였다. 짧은 물줄기로
        jetFx(B.x + dir * s * 0.1, s * 0.54, s * 0.55, s * 0.035, s * 0.2, dir, t0, 1100, 10);
        ht = 200;
      }
      if (cls === "special" && PX_SHOT[type] && !(sig && sig.k === "beam")) { // 빔은 선 광선이 이미 있다 — 도트 탄은 겹치면 지저분
        const d = PX_SHOT[type];
        if (d === "magicRay") {
          // 광선 — 몸 앞에서 창 끝까지 뻗는다
          parts.push({ k: "px", d, ray: true, x: B.x + dir * s * 0.06, y: s * 0.55, h: s * 0.2, len: s * 0.6, born: t0, life: 760, fms: 55, dir, glow });
          ht = 200;
        } else {
          const big = d === "fireball" || d === "icespear";
          const orb = d === "darkOrb" || d === "darkBolt";
          parts.push({ k: "px", d, x: B.x - dir * s * 0.05, y: s * 0.56, vx: dir * s * 0.016, h: big ? s * 0.32 : orb ? s * 0.24 : d === "rock" ? s * 0.17 : s * 0.3, born: t0, life: 620, fms: 70, dir, fly: true, glow, wob: type === "ghost" });
          ht = 330;
        }
      }
      if (type === "rock" || type === "ground") {
        // 돌 부스러기가 튀어 오른다
        for (let i = 0; i < 6; i++) {
          const a = -Math.PI / 2 + rnd(-1.0, 1.0);
          parts.push({ k: "an_rock", x: F.x, y: F.y, vx: (Math.cos(a) * rnd(0.8, 1.6) + dir * 0.3) * u, vy: Math.sin(a) * rnd(1.6, 2.4) * u, g: 0.075 * u, z: s * rnd(0.06, 0.09),
            rot: rnd(0, 6), vr: rnd(-0.12, 0.12), c: type === "ground" ? "ground" : "rock", born: t0 + 40 + i * 25, life: 1000 });
        }
      }
      // 맞는 자리 — 불 · 물 · 전기는 제 모양, 물리 노말 · 격투 · 강철은 하얀 별이 번쩍, 나머지는 반짝
      const starHit = !sig && cls === "physical" && (type === "normal" || type === "fighting" || type === "steel"); // 박치기 · 펀치 같은 전용 모양이 있으면 그 모양이 주인공
      const hit = PX_HIT[type] || (starHit ? "pure" : "sparks");
      const H = hit === "lightning" ? { x: F.x, y: s * 0.5, h: s } : hit === "firebomb" ? { x: F.x, y: F.y - s * 0.04, h: s * 0.42 } : hit === "splash" ? { x: F.x, y: F.y, h: s * 0.5 } : starHit ? { x: F.x, y: F.y - s * 0.06, h: s * 0.5 } : { x: F.x, y: F.y, h: s * 0.34 };
      if (hit === "splash") return splashAt(F.x, F.y, t0 + ht); // 💧 도트 물보라는 네모난 덩어리로 보였다 — 물방울 · 물결 고리로
      parts.push({ k: "px", d: hit, x: H.x, y: H.y, h: H.h, born: t0 + ht, life: hit === "firebomb" || hit === "lightning" ? 700 : 520, fms: 60, dir, once: true });
    }

    /* ---------------- 🎬 기술 이름에 맞춘 장면 (ANIME) ---------------- */
    /** 🌊 물결 물마루 자리 — t(0~1)에. 펫 뒤(-dir)에서 솟아 앞(dir)으로 밀려간다. an_wave 와 물보라가 같이 쓴다 */
    function waveAt(t, dir, off = 0, hs = 1) {
      // 펫 뒤에 그리니 펫보다 높이 솟아야(물마루가 머리 위) 보인다
      const s = size, q = Math.min(1, t * 1.2), rise = Math.pow(Math.sin(Math.PI * Math.min(1, t)), 0.6);
      return { x0: s / 2 - dir * s * (0.32 - off) + dir * q * s * 0.78, top: s * (1.0 - 0.86 * rise * hs) };
    }
    let moonSpr = null; // 초승달 그림 — 한 번만 만든다
    function crescent() {
      if (moonSpr) return moonSpr;
      const c = document.createElement("canvas");
      c.width = c.height = 64;
      const x = c.getContext("2d");
      x.fillStyle = "#fff2fb";
      x.beginPath(); x.arc(32, 32, 26, 0, Math.PI * 2); x.fill();
      x.globalCompositeOperation = "destination-out";
      x.beginPath(); x.arc(44, 24, 23, 0, Math.PI * 2); x.fill();
      return (moonSpr = c);
    }

    function spawnAnime(an, fx, cls, dir, scale, type) {
      const s = size, u = s / 128, t0 = performance.now();
      const o = an.o || {};
      const C = o.c || fx.c;
      // 맞는 자리는 창 가장자리의 페이드 띠(22%)보다 안쪽 — 안 그러면 나오자마자 흐려진다
      const B = { x: s / 2, y: s * 0.6 }, M = { x: s / 2 + dir * s * 0.12, y: s * 0.5 }, F = { x: s / 2 + dir * s * 0.2, y: s * 0.6 };
      const P = (p) => parts.push({ born: t0, life: 900, ...p });
      const sprOf = (list) => pick(list || fx.s || KS.normal);
      switch (an.k) {
        case "vortex": {
          // 몸 둘레를 휘감아 돌다가(fling) 앞으로 쏟아진다
          const n = o.n || 40;
          // 휘감는 큰 소용돌이 띠 셋 — 잎 · 모래가 이 위를 돈다
          for (let i = 0; i < 3; i++) {
            P({ k: "an_vx", spr: "twirl_0" + (i + 1), c: pick(C), a0: (i / 3) * 6.28, r0: s * 0.16, sp: 0.009 * dir, z: s * 0.42, cx: B.x, cy: B.y - s * 0.06, born: t0, life: 1300, fling: o.fling, dir, dark: o.dark, ring: true });
          }
          for (let i = 0; i < n; i++) {
            P({ k: "an_vx", spr: sprOf(o.spr), c: pick(C), a0: rnd(0, 6.28), r0: s * rnd(0.1, 0.26), sp: rnd(0.006, 0.011) * dir, z: s * rnd(0.09, 0.15) * Math.min(1.2, scale),
              cx: B.x, cy: B.y - s * 0.06, born: t0 + rnd(0, 260), life: rnd(1150, 1500), fling: o.fling, dir, dark: o.dark });
          }
          break;
        }
        case "spray": {
          // 입에서 앞으로 원뿔처럼 뿜는다
          const n = Math.round((o.n || 30) * Math.min(1.3, scale));
          for (let i = 0; i < n; i++) {
            const a = rnd(-o.spread || -0.2, o.spread || 0.2);
            const v = (o.sp || 3) * u * rnd(0.8, 1.2);
            P({ k: "an_sp", spr: sprOf(o.spr), c: pick(C), x: M.x, y: M.y, vx: Math.cos(a) * v * dir, vy: Math.sin(a) * v, rot: rnd(0, 6.28), vr: rnd(-0.15, 0.15),
              z: s * (o.z || 0.12) * rnd(0.7, 1.2), grow: o.grow || 1, born: t0 + i * (560 / n), life: rnd(480, 620), dark: o.dark });
          }
          if (o.hit) parts.push({ k: "px", d: o.hit, x: F.x + dir * s * 0.1, y: F.y, h: s * 0.5, born: t0 + 420, life: 520, fms: 60, dir, once: true });
          break;
        }
        case "sludge": {
          // 오물폭탄 — 끈적한 독 덩어리 셋이 포물선으로 날아가 철퍽 터진다. 보라 방울이 튀고, 독 거품이 오르고, 독 안개가 남는다
          const tx = F.x + dir * s * 0.04, ty = F.y + s * 0.02, FL = 24; // FL — 날아가는 프레임 수
          const g = 0.24 * u;
          for (let i = 0; i < 3; i++) {
            const ex = tx + dir * rnd(-0.05, 0.05) * s, ey = ty + rnd(-0.04, 0.03) * s;
            parts.push({ k: "an_blob", pal: "sludge", x: M.x, y: M.y, vx: (ex - M.x) / FL, vy: (ey - M.y) / FL - (g * FL) / 2, g, hold: true,
              z: s * (i ? rnd(0.13, 0.16) : 0.21), rot: 0, vr: 0, born: t0 + i * 80, life: (FL * 16.7) / LIFE_K });
          }
          const th = t0 + FL * 16.7;
          P({ k: "an_sp", spr: "star_09", c: "#e7a6ff", x: tx, y: ty, vx: 0, vy: 0, rot: 0, vr: 0.05, z: s * 0.36, grow: 0.3, born: th, life: 340 });
          for (let i = 0; i < 22; i++) {
            const a = -Math.PI / 2 + rnd(-1.5, 1.5);
            parts.push({ k: "an_drop", pal: "sludge", x: tx, y: ty, vx: Math.cos(a) * rnd(1.2, 3.2) * u, vy: Math.sin(a) * rnd(1.6, 3.6) * u, g: 0.13 * u,
              z: s * rnd(0.035, 0.065), born: th + rnd(0, 160), life: rnd(600, 900) });
          }
          for (let i = 0; i < 6; i++) {
            P({ k: "an_sp", spr: "smoke_04", c: pick(["#7a2a9a", "#a640c8", "#5a1a78"]), dark: true, al: 0.8, x: tx + rnd(-0.1, 0.1) * s, y: ty + rnd(-0.06, 0.04) * s,
              vx: rnd(-0.3, 0.3) * u, vy: -rnd(0.1, 0.4) * u, rot: rnd(0, 6), vr: rnd(-0.03, 0.03), z: s * rnd(0.28, 0.38), grow: 0.7, born: th + rnd(0, 150), life: rnd(1100, 1400) });
          }
          for (let i = 0; i < 8; i++) {
            P({ k: "an_sp", spr: "circle_02", c: pick(["#e7a6ff", "#c060d0"]), x: tx + rnd(-0.12, 0.12) * s, y: ty + rnd(-0.04, 0.06) * s, vx: 0, vy: -rnd(0.3, 0.7) * u,
              rot: 0, vr: 0, z: s * rnd(0.06, 0.11), grow: 0.4, born: th + 120 + rnd(0, 450), life: rnd(700, 1000), wob: true });
          }
          break;
        }
        case "beam": {
          // 광선(솔라빔 · 파괴광선) — 입 앞으로 빛이 빨려 들어 구슬이 되고, 곧게 뻗는 굵은 광선, 끝에서 충격파 고리 · 번쩍
          const pal = o.pal || "hyper", c = BEAM_C[pal] || "#ffffff";
          P({ k: "an_rays", x: M.x, y: M.y, c, born: t0 - 120, life: 640, inward: true });
          P({ k: "an_orb", x: M.x, y: M.y, r: s * 0.06, c, born: t0 - 60, life: 1900 });
          const tb = t0 + 240, ex = M.x + dir * s * 0.46;
          parts.push({ k: "an_jet", pal, x: M.x, y: M.y, len: s * 0.74, w0: s * 0.11, w1: s * 0.19, born: tb, life: 1400, dir });
          for (let i = 0; i < 3; i++) P({ k: "an_rip", x: ex, y: M.y, c: i === 1 ? "#ffffff" : c, born: tb + 60 + i * 130, life: 620 });
          P({ k: "an_sp", spr: "star_09", c: "#ffffff", x: ex, y: M.y, vx: 0, vy: 0, rot: 0, vr: 0.06, z: s * 0.42, grow: 0.3, born: tb + 40, life: 420 });
          for (let i = 0; i < 16; i++) {
            const q = rnd(0.05, 0.95);
            P({ k: "an_sp", spr: pick(["flare_01", "star_06", "spark_04"]), c: pick([c, "#ffffff"]), x: M.x + dir * s * 0.74 * q, y: M.y + rnd(-1, 1) * s * 0.11,
              vx: dir * rnd(1.5, 3) * u, vy: rnd(-0.5, 0.5) * u, rot: rnd(0, 6), vr: 0.1, z: s * rnd(0.04, 0.08), grow: 0, born: tb + rnd(0, 600), life: rnd(500, 750) });
          }
          break;
        }
        case "ball": {
          // 섀도볼 · 에너지볼 — 입 앞에 기운이 모여 구슬이 되고, 둘레에 기운 갈래를 휘감은 채 날아가 터진다
          const pal = BALL_PAL[o.pal] || BALL_PAL.shadow;
          const tx = F.x + dir * s * 0.08, ty = M.y + s * 0.06, life = 1300;
          P({ k: "an_orb", x: M.x, y: M.y, r: s * 0.05, c: pal.glow, born: t0 - 160, life: 420 });
          P({ k: "an_ball", pal, sx: M.x, sy: M.y, tx, ty, r: s * 0.1, born: t0, life });
          const th = t0 + life * LIFE_K * 0.55;
          for (let i = 0; i < 7; i++) {
            const q = (i + 1) / 8;
            P({ k: "an_sp", spr: pick(["twirl_02", "twirl_03"]), c: pal.glow, x: M.x + (tx - M.x) * q, y: M.y + (ty - M.y) * q, vx: -dir * 0.3 * u, vy: rnd(-0.3, 0.3) * u,
              rot: rnd(0, 6), vr: 0.12 * dir, z: s * 0.13, grow: 0.6, al: 0.7, born: t0 + q * (th - t0), life: 560 });
          }
          P({ k: "an_sp", spr: "star_09", c: pal.rim, x: tx, y: ty, vx: 0, vy: 0, rot: 0, vr: 0.05, z: s * 0.44, grow: 0.3, born: th, life: 380 });
          for (let i = 0; i < 2; i++) P({ k: "an_rip", x: tx, y: ty, c: i ? pal.rim : pal.glow, born: th + i * 110, life: 620 });
          for (let i = 0; i < 9; i++) {
            const a = rnd(0, 6.28);
            P({ k: "an_sp", spr: pick(["smoke_05", "smoke_08", "smoke_04"]), c: pick([pal.mid, pal.glow, pal.rim]), dark: o.pal === "shadow", al: 0.75, x: tx + Math.cos(a) * s * 0.04, y: ty + Math.sin(a) * s * 0.04,
              vx: Math.cos(a) * rnd(0.6, 1.4) * u, vy: Math.sin(a) * rnd(0.6, 1.2) * u - 0.2 * u, rot: rnd(0, 6), vr: rnd(-0.05, 0.05), z: s * rnd(0.16, 0.24), grow: 0.9, born: th + rnd(0, 120), life: rnd(800, 1000) });
          }
          break;
        }
        case "dragon": {
          // 용의파동 — 보라 · 남빛 기운이 일렁이며 넓어지는 파동, 그 속을 소용돌이가 휘돌며 밀려가고, 끝에서 고리가 퍼진다
          parts.push({ k: "an_jet", pal: "dragon", x: M.x, y: M.y, len: s * 0.7, w0: s * 0.08, w1: s * 0.34, born: t0, life: 1400, dir });
          for (let i = 0; i < 11; i++) {
            const q = 0.08 + i * 0.08;
            P({ k: "an_sp", spr: pick(["twirl_01", "twirl_02", "twirl_03"]), c: pick(["#8a5cff", "#5a7cff", "#c9a8ff"]), x: M.x + dir * s * 0.7 * q, y: M.y + rnd(-1, 1) * s * 0.03,
              vx: dir * rnd(1.2, 2) * u, vy: 0, rot: rnd(0, 6), vr: 0.25 * dir, z: s * (0.1 + 0.24 * q), grow: 0.5, born: t0 + 40 + i * 40, life: rnd(800, 1000) });
          }
          for (let i = 0; i < 12; i++) {
            const q = rnd(0.1, 1);
            P({ k: "an_sp", spr: pick(["magic_05", "star_06"]), c: pick(["#c9a8ff", "#ffffff", "#7aa0ff"]), x: M.x + dir * s * 0.7 * q, y: M.y + rnd(-1, 1) * s * 0.15 * q,
              vx: dir * rnd(1, 2) * u, vy: rnd(-0.6, 0.6) * u, rot: rnd(0, 6), vr: 0.1, z: s * rnd(0.05, 0.09), grow: 0, born: t0 + rnd(80, 700), life: rnd(500, 750) });
          }
          for (let i = 0; i < 2; i++) P({ k: "an_rip", x: M.x + dir * s * 0.44, y: M.y, c: i ? "#c9a8ff" : "#6a3cff", born: t0 + 200 + i * 140, life: 620 });
          break;
        }
        case "xslash":
          P({ k: "an_x", x: F.x, y: F.y - s * 0.05, c: C[0], born: t0 + 60, life: 650, dir });
          break;
        case "zap":
          // 몸에서 앞으로 가로지르는 번개 — 매 장면 새로 꺾인다
          P({ k: "an_zap", x: M.x, y: M.y, c: C[0], born: t0, life: 700, dir });
          P({ k: "an_zap", x: M.x, y: M.y + s * 0.04, c: C[1] || C[0], born: t0 + 140, life: 560, dir });
          break;
        case "wave": {
          // 파도타기 — 몸 뒤에서 큰 물결이 솟아(펫이 올라탄 것처럼 바탕에 그린다) 앞으로 덮친다. 물마루에서 물보라가 튄다
          const life = 1700;
          P({ k: "an_wave", c: C, born: t0, life, dir });
          for (let i = 0; i < 22; i++) {
            const at = 120 + i * 30, w = waveAt(at / (life * LIFE_K), dir);
            P({ k: "an_drop", light: i % 3 === 0, x: w.x0 + dir * s * 0.1, y: w.top + s * 0.04, vx: dir * rnd(0.8, 2.2) * u, vy: -rnd(1.2, 2.6) * u, g: 0.11 * u,
              z: s * rnd(0.03, 0.05), born: t0 + at, life: rnd(500, 750) });
          }
          splashAt(F.x + dir * s * 0.06, F.y, t0 + life * LIFE_K * 0.55);
          break;
        }
        case "jet": {
          // 물줄기 — 입에서 앞으로 굵어지며 뻗고, 결이 흐르고, 가장자리에서 물보라가 튄다
          jetFx(M.x, M.y + s * 0.02, s * 0.66, s * 0.06, s * 0.48, dir, t0, 1500, 20);
          splashAt(F.x + dir * s * 0.04, M.y + s * 0.04, t0 + 260, false); // 물줄기 안의 고리는 동그라미로만 보였다
          break;
        }
        case "blizzard": {
          // 눈보라 — 하얀 눈안개가 화면을 쓸고, 비스듬히 몰아치는 눈바람 줄 · 눈송이, 맞는 자리에 얼음 결정이 돋는다
          const from = (k) => (dir > 0 ? -rnd(0, k) * s : s * (1 + rnd(0, k)));
          for (let i = 0; i < 7; i++) {
            P({ k: "an_sp", spr: pick(["smoke_02", "smoke_04", "smoke_07"]), c: pick(["#f2fbff", "#d6f2ff"]), dark: true, al: 0.6, x: s / 2 - dir * s * rnd(0.1, 0.6), y: s * rnd(0.3, 0.85),
              vx: dir * rnd(2, 3) * u, vy: rnd(0, 0.4) * u, rot: rnd(0, 6), vr: rnd(-0.02, 0.02), z: s * rnd(0.4, 0.6), grow: 0.4, born: t0 + i * 70, life: rnd(1200, 1500) });
          }
          for (let i = 0; i < 36; i++) {
            P({ k: "an_line", x: from(0.6), y: rnd(-0.3, 0.9) * s, vx: dir * rnd(4.5, 6.5) * u, vy: rnd(1.2, 2) * u, w: Math.max(1, s * rnd(0.008, 0.018)), c: pick(["#ffffff", "#e0f8ff", "#a8e6ff"]),
              al: rnd(0.55, 0.95), born: t0 + rnd(0, 800), life: rnd(500, 800) });
          }
          for (let i = 0; i < 40; i++) {
            P({ k: "an_sp", spr: pick(["star_06", "circle_05", "star_01"]), c: pick(["#ffffff", "#c8f6ff", "#86e6ff"]), x: from(0.4), y: rnd(-0.1, 1) * s,
              vx: dir * rnd(3, 5) * u, vy: rnd(0.6, 1.4) * u, rot: rnd(0, 6), vr: 0.2, z: s * rnd(0.05, 0.11), grow: 0, born: t0 + rnd(0, 750), life: rnd(600, 900) });
          }
          for (let i = 0; i < 7; i++) {
            const ang = -Math.PI / 2 + (i - 3) * 0.45;
            P({ k: "an_crys", x: F.x, y: F.y + s * 0.08, ang, L: s * rnd(0.1, 0.18), born: t0 + 380 + i * 30, life: rnd(1000, 1200) });
          }
          break;
        }
        case "charge":
          // 기를 모은다 — 빛줄기가 몸 앞으로 빨려 든다
          P({ k: "an_rays", x: M.x, y: M.y, c: C[0], born: t0 - 150, life: 700, inward: true });
          break;
        case "rays":
          P({ k: "an_rays", x: B.x, y: B.y - s * 0.08, c: C[0], born: t0, life: 1000 });
          break;
        case "moon":
          P({ k: "an_moon", x: s / 2 - dir * s * 0.12, y: s * 0.22, tx: F.x + dir * s * 0.08, ty: F.y, c: "#ff9ee5", born: t0, life: 1400, dir });
          break;
        case "hearts": {
          // 치근거리기 — 분홍 먼지구름 속에서 별이 번쩍이고 하트가 튀어나온다(만화의 싸움 구름처럼)
          const cx = F.x - dir * s * 0.02, cy = F.y - s * 0.04;
          for (let i = 0; i < 9; i++) {
            const a = rnd(0, 6.28), r = s * rnd(0.04, 0.14);
            P({ k: "an_sp", spr: pick(["smoke_04", "smoke_05", "smoke_02"]), c: pick(["#ffb3dc", "#ff8ac8", "#ffd6ee"]), dark: true, x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r * 0.7,
              vx: Math.cos(a) * 0.25 * u, vy: Math.sin(a) * 0.2 * u, rot: rnd(0, 6), vr: rnd(-0.05, 0.05), z: s * rnd(0.2, 0.3), grow: 0.5, born: t0 + rnd(0, 200), life: rnd(1000, 1300) });
          }
          for (let i = 0; i < 6; i++) {
            P({ k: "an_sp", spr: "star_09", c: pick(["#ffffff", "#ffd6f0"]), x: cx + rnd(-0.15, 0.15) * s, y: cy + rnd(-0.12, 0.1) * s, vx: 0, vy: 0, rot: rnd(0, 1), vr: 0.1,
              z: s * rnd(0.18, 0.28), grow: 0.3, born: t0 + 80 + i * 110, life: 360 });
          }
          for (let i = 0; i < 9; i++) {
            const a = -Math.PI / 2 + rnd(-1.3, 1.3);
            P({ k: "an_sp", spr: "symbol_01", c: pick(["#ff5fb5", "#ff8ad0", "#ff3d9a"]), x: cx, y: cy, vx: Math.cos(a) * rnd(0.8, 1.8) * u, vy: Math.sin(a) * rnd(0.8, 1.8) * u, g: 0.03 * u,
              rot: rnd(-0.3, 0.3), vr: 0, z: s * rnd(0.1, 0.16), grow: 0.2, born: t0 + 150 + i * 60, life: rnd(1000, 1300), wob: true });
          }
          break;
        }
        case "flame": {
          // 화염방사 — 빛나는 불꽃 원뿔(노랑 심 · 주황 · 빨강), 가장자리에서 일렁이며 피어오르는 불꽃, 위로 튀는 불티
          parts.push({ k: "an_jet", pal: "fire", x: M.x, y: M.y, len: s * 0.68, w0: s * 0.06, w1: s * 0.46, born: t0, life: 1500, dir });
          for (let i = 0; i < 26; i++) {
            const q = rnd(0.1, 0.85), side = rnd(-1, 1);
            P({ k: "an_sp", spr: pick(["flame_02", "flame_03", "flame_04", "fire_02"]), c: pick(["#ff6a00", "#ffb000", "#ff3d00", "#ffd24a"]),
              x: M.x + dir * s * 0.68 * q, y: M.y + side * s * (0.03 + 0.2 * q), vx: dir * rnd(1.6, 2.8) * u, vy: -rnd(0.3, 1) * u, rot: (dir > 0 ? 1.57 : -1.57) + rnd(-0.4, 0.4), vr: 0,
              z: s * rnd(0.12, 0.2) * (0.6 + q), grow: 0.8, born: t0 + 60 + rnd(0, 650), life: rnd(700, 950) });
          }
          for (let i = 0; i < 16; i++) {
            const q = rnd(0.1, 0.9);
            P({ k: "an_sp", spr: "spark_04", c: pick(["#ffe08a", "#ffb000", "#ffffff"]), x: M.x + dir * s * 0.68 * q, y: M.y + rnd(-1, 1) * s * 0.15 * q, vx: dir * rnd(1, 2.4) * u, vy: -rnd(0.8, 2) * u,
              rot: rnd(0, 6), vr: 0.2, z: s * rnd(0.04, 0.07), grow: 0, born: t0 + rnd(0, 800), life: rnd(500, 800) });
          }
          break;
        }
        case "icebeam": {
          // 냉동빔 — 곧게 뻗는 얼음빛 광선, 광선을 따라 얼음 결정이 돋아나고 눈송이가 흩날린다
          parts.push({ k: "an_jet", pal: "ice", x: M.x, y: M.y, len: s * 0.7, w0: s * 0.07, w1: s * 0.13, born: t0, life: 1400, dir });
          for (let i = 0; i < 11; i++) {
            const q = 0.15 + (i / 10) * 0.8;
            P({ k: "an_crys", x: M.x + dir * s * 0.7 * q, y: M.y + rnd(-1, 1) * s * 0.05, ang: rnd(-1.2, 1.2) + (Math.random() < 0.5 ? 0 : Math.PI), L: s * rnd(0.07, 0.14),
              born: t0 + 80 + q * 260, life: rnd(1000, 1300) });
          }
          for (let i = 0; i < 18; i++) {
            const q = rnd(0.05, 1);
            P({ k: "an_sp", spr: pick(["star_06", "star_01", "flare_01"]), c: pick(["#ffffff", "#dff6ff", "#a8e6ff"]), x: M.x + dir * s * 0.7 * q, y: M.y + rnd(-1, 1) * s * 0.12,
              vx: dir * rnd(0.3, 1) * u, vy: rnd(-0.6, 0.6) * u, rot: rnd(0, 6), vr: 0.08, z: s * rnd(0.04, 0.08), grow: 0, born: t0 + rnd(100, 900), life: rnd(600, 900) });
          }
          break;
        }
        case "meteor":
          for (let i = 0; i < 6; i++) {
            const tx = F.x + dir * rnd(-0.1, 0.08) * s, ty = F.y + rnd(-0.08, 0.1) * s;
            P({ k: "an_met", sx: tx + dir * s * 0.16, sy: s * 0.05, tx, ty, c: pick(C), born: t0 + i * 120, life: 520 });
            parts.push({ k: "px", d: type === "fire" ? "firebomb" : "sparks", x: tx, y: ty, h: s * 0.3, born: t0 + i * 110 + 380, life: 520, fms: 60, dir, once: true });
          }
          break;
        case "spikes": {
          // 스톤에지 — 맞는 자리 둘레로 뾰족한 바위 기둥이 솟는다(가운데가 가장 높다). 밑동에서 흙먼지 · 돌 조각
          const n = o.small ? 7 : 5, mid = (n - 1) / 2;
          const col = type === "ground" ? ["#dcbb7c", "#8f6b3a"] : ["#d3cbbd", "#6f6657"];
          for (let i = 0; i < n; i++) {
            const x = o.small ? rnd(0.08, 0.92) * s : F.x + (i - mid) * s * 0.09;
            const tall = o.small ? rnd(0.1, 0.2) : 0.42 - Math.abs(i - mid) * 0.09 + rnd(-0.03, 0.03);
            P({ k: "an_spike", x, base: s * 0.88, h: s * tall, w: s * (o.small ? 0.05 : 0.085), lean: o.small ? rnd(-0.3, 0.3) : (i - mid) * 0.35, c: col,
              born: t0 + (o.small ? rnd(0, 300) : Math.abs(i - mid) * 60), life: 1100 });
          }
          if (!o.small) {
            for (let i = 0; i < 6; i++) {
              P({ k: "an_sp", spr: pick(["smoke_04", "smoke_05"]), c: type === "ground" ? "#c8a070" : "#b0a898", dark: true, al: 0.6, x: F.x + rnd(-0.22, 0.22) * s, y: s * 0.86,
                vx: rnd(-0.4, 0.4) * u, vy: -rnd(0.2, 0.5) * u, rot: rnd(0, 6), vr: 0.02, z: s * rnd(0.2, 0.3), grow: 0.7, born: t0 + rnd(0, 200), life: rnd(900, 1200) });
            }
          }
          break;
        }
        case "quake": {
          // 지진 — 땅이 쩍 갈라지며 금이 양옆으로 달리고, 흙먼지가 솟고, 바위 조각이 튄다. 창이 흔들린다
          shake("quake");
          const gy = s * 0.84; // 창 아래 페이드 띠(16%)보다 위
          for (const side of [-1, 1]) P({ k: "an_crack", x: s / 2 + side * s * 0.02, y: gy, side, L: s * 0.55, born: t0, life: 1500 });
          for (let i = 0; i < 2; i++) P({ k: "an_rip", x: s / 2, y: gy, flat: 0.22, c: i ? "#fff0c8" : "#d8a860", born: t0 + i * 160, life: 800 });
          for (let i = 0; i < 11; i++) {
            const x = rnd(0.06, 0.94) * s;
            P({ k: "an_sp", spr: pick(["smoke_04", "smoke_05", "smoke_07"]), c: pick(["#c8a070", "#a8844f", "#e2cc9c"]), dark: true, al: 0.75, x, y: gy + rnd(-0.02, 0.05) * s,
              vx: rnd(-0.3, 0.3) * u, vy: -rnd(0.4, 1) * u, rot: rnd(0, 6), vr: rnd(-0.02, 0.02), z: s * rnd(0.24, 0.36), grow: 0.8, born: t0 + (Math.abs(x - s / 2) / s) * 380, life: rnd(1100, 1400) });
          }
          for (let i = 0; i < 12; i++) {
            const x = rnd(0.1, 0.9) * s;
            P({ k: "an_rock", x, y: gy, vx: rnd(-0.8, 0.8) * u, vy: -rnd(1.8, 3.2) * u, g: 0.13 * u, z: s * rnd(0.04, 0.08), rot: rnd(0, 6), vr: rnd(-0.15, 0.15),
              c: type === "ground" ? "ground" : "rock", born: t0 + (Math.abs(x - s / 2) / s) * 380 + rnd(0, 120), life: rnd(1000, 1300) });
          }
          break;
        }
        case "bite": {
          // 깨물어부수기 · 엄니 — 커다란 위아래 이빨이 달려들어 콱 다문다. 다무는 순간 번쩍 · 고리 · 파편, 엄니는 타입 빛을 두른다
          const x = F.x, y = F.y - s * 0.07, life = 1200;
          const glow = type === "dark" || type === "normal" ? "#ff3a5a" : C[0];
          P({ k: "an_fang", x, y, w: s * 0.44, c: glow, born: t0, life });
          const tc = t0 + life * LIFE_K * 0.28;
          P({ k: "an_sp", spr: "star_09", c: "#ffffff", x, y, vx: 0, vy: 0, rot: 0, vr: 0.05, z: s * 0.5, grow: 0.3, born: tc, life: 360 });
          for (let i = 0; i < 2; i++) P({ k: "an_rip", x, y, c: i ? "#ffffff" : glow, born: tc + i * 100, life: 560 });
          for (let i = 0; i < 12; i++) {
            const a = rnd(0, 6.28), v = rnd(1.5, 3.2) * u;
            P({ k: "an_sp", spr: pick(["spark_04", "spark_01"]), c: pick([glow, "#ffffff"]), x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, rot: a, vr: 0, z: s * rnd(0.06, 0.1), grow: 0, born: tc, life: rnd(450, 650) });
          }
          break;
        }
        case "psy": {
          // 사이코키네시스 — 이마에서 분홍 염동 고리가 잇달아 날아가고, 맞는 자리가 분홍 기운에 휩싸여 일렁인다
          const hx = B.x + dir * s * 0.06, hy = s * 0.34, ex = F.x, ey = F.y - s * 0.06;
          for (let i = 0; i < 6; i++) P({ k: "an_psyr", sx: hx, sy: hy, tx: ex, ty: ey, c: C[i % C.length], born: t0 + i * 75, life: 760 });
          P({ k: "an_aura", x: ex, y: ey, r: s * 0.2, c: C[0], c2: C[2] || C[1], born: t0 + 220, life: 1500 });
          for (let i = 0; i < 12; i++) {
            const a = rnd(0, 6.28), r = s * rnd(0.08, 0.24);
            P({ k: "an_sp", spr: pick(["star_06", "flare_01"]), c: pick([C[0], C[1], "#ffffff"]), x: ex + Math.cos(a) * r, y: ey + Math.sin(a) * r * 0.8, vx: 0, vy: -0.3 * u,
              rot: rnd(0, 6), vr: 0.1, z: s * rnd(0.05, 0.09), grow: 0, born: t0 + rnd(250, 900), life: rnd(500, 700) });
          }
          break;
        }
        case "darkpulse": {
          // 악의파동 — 몸에서 검보라 고리가 사방으로 퍼진다. 고리 가장자리가 가시처럼 일렁이고 붉은 빛이 감돈다
          for (let i = 0; i < 4; i++) P({ k: "an_dring", x: B.x, y: B.y - s * 0.08, born: t0 + i * 140, life: 1000 });
          P({ k: "an_sp", spr: "star_09", c: "#ff4a6a", x: F.x, y: F.y - s * 0.04, vx: 0, vy: 0, rot: 0, vr: 0.05, z: s * 0.34, grow: 0.3, born: t0 + 220, life: 340 });
          for (let i = 0; i < 7; i++) {
            P({ k: "an_sp", spr: pick(["smoke_05", "smoke_08"]), c: pick(["#2a0c26", "#4a1a3e", "#6a1f3a"]), dark: true, al: 0.7, x: F.x + rnd(-0.08, 0.08) * s, y: F.y + rnd(-0.08, 0.04) * s,
              vx: dir * rnd(0.2, 0.8) * u, vy: -rnd(0.1, 0.5) * u, rot: rnd(0, 6), vr: rnd(-0.04, 0.04), z: s * rnd(0.18, 0.26), grow: 0.8, born: t0 + rnd(200, 420), life: rnd(800, 1000) });
          }
          break;
        }
        case "barrage":
          for (let i = 0; i < 6; i++) {
            const x = F.x + rnd(-0.12, 0.12) * s, y = F.y + rnd(-0.15, 0.08) * s;
            P({ k: "an_sp", spr: "star_09", c: pick(C), x, y, vx: 0, vy: 0, z: s * 0.32, grow: 0.4, born: t0 + i * 85, life: 260 });
            parts.push({ k: "px", d: "pure", x, y, h: s * 0.26, born: t0 + i * 85, life: 300, fms: 50, dir, once: true });
          }
          break;
        case "gleam":
          P({ k: "an_gleam", x: B.x, y: B.y, born: t0, life: 650, dir });
          P({ k: "an_sp", spr: "star_09", c: "#ffffff", x: B.x + dir * s * 0.12, y: B.y - s * 0.18, vx: 0, vy: 0, rot: 0, vr: 0.08, z: s * 0.26, grow: 0.4, born: t0 + 250, life: 450 });
          break;
        case "dash":
          // 몸 뒤로 잔상 줄 — 바탕의 속도선은 가로로 (cut.dash)
          for (let i = 0; i < 10; i++) {
            P({ k: "an_streak", x: B.x - dir * s * rnd(0.05, 0.3), y: s * rnd(0.35, 0.85), L: s * rnd(0.15, 0.35), c: pick(["#ffffff", C[0]]), born: t0 + rnd(0, 250), life: rnd(300, 450), dir });
          }
          break;
        case "ripple":
          for (let i = 0; i < 4; i++) P({ k: "an_rip", x: F.x, y: F.y - s * 0.05, c: C[i % C.length], born: t0 + i * 150, life: 700, dark: o.dark });
          break;
        case "drain":
          for (let i = 0; i < 9; i++) {
            P({ k: "an_drain", sx: F.x + rnd(-0.1, 0.1) * s, sy: F.y + rnd(-0.1, 0.1) * s, tx: B.x, ty: B.y - s * 0.05, ph: rnd(-0.3, 0.3), c: pick(["#7dff8a", "#c8ffb0", "#ffffff"]), born: t0 + i * 70, life: 700 });
          }
          break;
        case "kanji": {
          // 불대문자 — 맞는 자리에 다섯 갈래 불꽃 글자. 굵은 불꽃 획(an_kanji)이 가운데서 뻗고, 그 위로 불꽃이 피어오른다
          const cx = F.x + dir * s * 0.05, cy = F.y - s * 0.08, R = s * 0.24;
          P({ k: "an_kanji", x: cx, y: cy, R, born: t0, life: 1500 });
          const arms = [[0, -1], [-1, -0.15], [1, -0.15], [-0.75, 1], [0.75, 1]];
          arms.forEach(([ax, ay], j) => {
            for (let i = 0; i < 6; i++) {
              const q = (i + 1) / 6;
              P({ k: "an_sp", spr: pick(["flame_02", "flame_03", "fire_02"]), c: pick(["#ff6a00", "#ffb000", "#ff3d00"]), x: cx + ax * R * q, y: cy + ay * R * q, vx: 0, vy: -0.15 * u,
                rot: rnd(-0.3, 0.3), vr: 0, z: s * 0.13, grow: 0.5, born: t0 + j * 60 + i * 25, life: 800 });
            }
          });
          break;
        }
      }
    }

    // 그리기 — 위치를 시간으로 계산하는 것들
    function anSpr(p, x, y, z, rot, a) {
      const cv = tinted(p.spr, p.c);
      if (!cv) return;
      ctx.save();
      ctx.shadowBlur = 0;
      ctx.globalAlpha = a;
      ctx.globalCompositeOperation = p.dark ? "source-over" : "lighter";
      ctx.translate(x, y);
      ctx.rotate(rot || 0);
      if (!p.dark && lum(p.c) > BRIGHT) {
        const dk = tinted(p.spr, rimOf(p.c));
        if (dk) { ctx.globalCompositeOperation = "source-over"; ctx.globalAlpha = a * 0.4; ctx.drawImage(dk, -z * 0.58, -z * 0.58, z * 1.16, z * 1.16); ctx.globalCompositeOperation = "lighter"; ctx.globalAlpha = a; }
      }
      ctx.drawImage(cv, -z / 2, -z / 2, z, z);
      ctx.restore();
    }
    const AN = {
      an_vx(p, t, now) {
        const el = now - p.born, s = size;
        const ang = p.a0 + el * p.sp;
        const r = p.r0 + el * s * 0.00012;
        let x = p.cx + Math.cos(ang) * r * 1.25, y = p.cy + Math.sin(ang) * r * 0.6 - el * s * 0.00004;
        if (p.fling && t > 0.55) x += p.dir * Math.pow((t - 0.55) / 0.45, 1.6) * s * 0.9;
        const a = Math.min(1, t * 6) * Math.min(1, (1 - t) * 3) * (p.ring ? 0.55 : 1);
        if (p.ring) return anSpr(p, p.cx + (p.fling && t > 0.55 ? p.dir * Math.pow((t - 0.55) / 0.45, 1.6) * s * 0.9 : 0), p.cy, p.z * (1 + t * 0.4), ang * 1.5, a);
        anSpr(p, x, y, p.z, ang * 2, a);
      },
      an_sp(p, t, now) {
        if (p.g) p.vy += p.g;
        const a = Math.min(1, t * 8) * Math.min(1, (1 - t) * 2.5) * (p.al || 1);
        const z = p.z * (1 + (p.grow || 0) * t);
        const y = p.wob ? p.y + Math.sin((now - p.born) / 120) * size * 0.01 : p.y;
        anSpr(p, p.x, y, z, p.rot, a);
      },
      an_x(p, t) {
        const s = size, L = s * 0.36, a = Math.min(1, (1 - t) * 2.2);
        ctx.save();
        ctx.lineCap = "round";
        ctx.globalAlpha = a;
        ctx.shadowColor = lum(p.c) > BRIGHT ? rimOf(p.c) : p.c;
        ctx.shadowBlur = s / 16;
        for (let k = 0; k < 2; k++) {
          const q = Math.min(1, Math.max(0, (t - k * 0.12) / 0.22));
          if (q <= 0) continue;
          const sx = k ? -1 : 1;
          const x0 = p.x - sx * L / 2, y0 = p.y - L / 2;
          const x1 = x0 + sx * L * q, y1 = y0 + L * q;
          ctx.strokeStyle = p.c; ctx.lineWidth = s / 22;
          ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
          ctx.shadowBlur = 0; ctx.strokeStyle = "#ffffff"; ctx.lineWidth = s / 70;
          ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
          ctx.shadowBlur = s / 16;
        }
        ctx.restore();
      },
      an_zap(p, t) {
        if (Math.random() < 0.15) return; // 깜빡
        const s = size, len = s * 0.75 * Math.min(1, t * 5), a = Math.min(1, (1 - t) * 3);
        const pts = [[p.x, p.y]];
        for (let d = s * 0.08; d < len; d += s * 0.08) pts.push([p.x + p.dir * d, p.y + rnd(-0.07, 0.07) * s]);
        const path = () => { ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]); for (const q of pts) ctx.lineTo(q[0], q[1]); };
        ctx.save();
        ctx.globalAlpha = a; ctx.lineJoin = "round";
        ctx.shadowColor = rimOf(p.c); ctx.shadowBlur = s / 14;
        ctx.strokeStyle = p.c; ctx.lineWidth = s / 28; path(); ctx.stroke();
        ctx.shadowBlur = 0; ctx.strokeStyle = "#ffffff"; ctx.lineWidth = s / 90; path(); ctx.stroke();
        // 갈래
        const b = pts[Math.floor(pts.length / 2)];
        if (b) { ctx.strokeStyle = p.c; ctx.lineWidth = s / 70; ctx.beginPath(); ctx.moveTo(b[0], b[1]); ctx.lineTo(b[0] + p.dir * s * 0.1, b[1] + rnd(-0.18, 0.18) * s); ctx.stroke(); }
        ctx.restore();
      },
      an_wave(p, t, now) {
        // 몸 뒤에서 큰 물결이 솟아 앞으로 덮친다 — 뒤 물결(어둡게) · 앞 물결(밝게) 두 겹, 물마루엔 흰 거품
        const s = size, dir = p.dir, el = now - p.born;
        const a = Math.min(1, (1 - t) * 3) * Math.min(1, t * 6);
        // 큰 뒤 물결은 펫 뒤 바탕에(머리 위로 솟는다), 낮은 앞 물결은 펫 앞에(허리 아래를 덮는다) — 펫이 물결에 올라탄 모양
        const front = ctx;
        const layer = (off, hs, cTop, cBot, alpha, foam) => {
          const { x0, top } = waveAt(t, dir, off, hs);
          ctx.globalAlpha = alpha * a;
          const g = ctx.createLinearGradient(0, top, 0, s);
          g.addColorStop(0, cTop); g.addColorStop(1, cBot);
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.moveTo(x0 - dir * s * 0.9, s * 1.02);
          ctx.bezierCurveTo(x0 - dir * s * 0.55, s * 0.98, x0 - dir * s * 0.25, top + s * 0.18, x0, top);
          ctx.bezierCurveTo(x0 + dir * s * 0.1, top - s * 0.05, x0 + dir * s * 0.2, top + s * 0.04, x0 + dir * s * 0.17, top + s * 0.13);
          ctx.bezierCurveTo(x0 + dir * s * 0.1, top + s * 0.08, x0 + dir * s * 0.06, top + s * 0.2, x0 + dir * s * 0.12, s * 1.02);
          ctx.closePath();
          ctx.fill();
          // 물결 속 밝은 결
          ctx.strokeStyle = "rgba(255,255,255,.35)"; ctx.lineWidth = s / 90; ctx.lineCap = "round";
          ctx.beginPath(); ctx.moveTo(x0 - dir * s * 0.5, top + s * 0.3); ctx.quadraticCurveTo(x0 - dir * s * 0.2, top + s * 0.16, x0 - dir * s * 0.02, top + s * 0.06); ctx.stroke();
          if (foam) {
            const cv = tinted("circle_05", "#ffffff");
            for (let k = 0; k < 10 && cv; k++) {
              const v = k / 9;
              const fx = x0 - dir * s * 0.3 * (1 - v) + dir * s * 0.14 * v * v;
              const fy = top + s * 0.16 * (1 - v) * (1 - v) - s * 0.01 + Math.sin(el / 60 + k) * s * 0.006;
              const zz = s * (0.05 + 0.025 * Math.sin(k * 1.7));
              ctx.globalAlpha = 0.9 * a;
              ctx.drawImage(cv, fx - zz / 2, fy - zz / 2, zz, zz);
            }
          }
        };
        if (bctx) {
          ctx = bctx;
          ctx.save(); ctx.shadowBlur = 0;
          layer(-0.1, 1, "#2a86e6", "#0b3d8a", 0.92, true);
          ctx.restore();
          feather(ctx);
          ctx = front;
        }
        ctx.save();
        ctx.shadowBlur = 0;
        if (!bctx) layer(-0.14, 0.8, "#1f6fd1", "#0b3d8a", 0.85, false);
        layer(0.06, bctx ? 0.6 : 1, "#5cc0ff", "#1557b8", bctx ? 0.88 : 0.95, true);
        ctx.restore();
      },
      an_jet(p, t, now) {
        // 빛나는 원뿔 물줄기 — 겉빛(하늘색 번짐) · 몸(하늘색→파랑) · 흰 심. 더하기로 섞어 빛나 보이게
        const s = size, el = now - p.born;
        const fade = Math.min(1, (1 - t) * 3.5) * Math.min(1, el / 60), L = p.len * Math.min(1, el / 140);
        const wob = Math.sin(el / 40) * s * 0.01;
        ctx.save();
        ctx.translate(p.x, p.y);
        if (p.dir < 0) ctx.scale(-1, 1);
        // 원뿔 — 윗변 · 아랫변이 앞으로 흐르는 물결로 일렁인다(매끈한 곡선이면 빛줄기처럼 보인다)
        const cone = (k, rough = 1) => {
          const N = 26, top = [], bot = [];
          for (let i = 0; i <= N; i++) {
            const q = i / N, x = q * L;
            const w = (p.w0 + (p.w1 - p.w0) * (1 - Math.pow(1 - q, 1.8))) * k;
            const n1 = (Math.sin(q * 19 - el * 0.035) * 0.09 + Math.sin(q * 7.3 - el * 0.021 + 1.7) * 0.06) * w * rough * q;
            const n2 = (Math.sin(q * 17 - el * 0.031 + 2.4) * 0.09 + Math.sin(q * 6.1 - el * 0.024) * 0.06) * w * rough * q;
            top.push([x, -w / 2 - n1 + wob * q]);
            bot.push([x, w / 2 + n2 + wob * q]);
          }
          ctx.beginPath();
          ctx.moveTo(top[0][0], top[0][1]);
          for (const [x, y] of top) ctx.lineTo(x, y);
          for (let i = bot.length - 1; i >= 0; i--) ctx.lineTo(bot[i][0], bot[i][1]);
          ctx.closePath();
        };
        const pal = JET_PAL[p.pal] || JET_PAL.water, R = pal.rough;
        ctx.globalCompositeOperation = "lighter";
        ctx.shadowColor = pal.shadow; ctx.shadowBlur = s / 9;
        ctx.globalAlpha = 0.4 * fade; ctx.fillStyle = pal.glow; cone(1.3, R); ctx.fill();
        ctx.shadowBlur = 0;
        const g = ctx.createLinearGradient(0, 0, L, 0);
        g.addColorStop(0, pal.b0); g.addColorStop(1, pal.b1);
        ctx.globalAlpha = 0.9 * fade; ctx.fillStyle = g; cone(1, R); ctx.fill();
        const gc = ctx.createLinearGradient(0, 0, L, 0);
        gc.addColorStop(0, pal.c0); gc.addColorStop(0.7, pal.c1); gc.addColorStop(1, pal.c2);
        ctx.globalAlpha = fade; ctx.fillStyle = gc; cone(0.4, R * 0.5); ctx.fill();
        // 속도 결 — 흰 줄이 앞으로 빠르게 흐른다
        ctx.strokeStyle = pal.streak; ctx.lineCap = "round"; ctx.lineWidth = Math.max(1, s / 110);
        for (let k = 0; k < 6; k++) {
          const ph = (el * 0.004 + k / 6) % 1, x = ph * L, w = p.w0 + (p.w1 - p.w0) * ph;
          const y = (((k * 37) % 7) / 7 - 0.5) * w * 0.7;
          ctx.globalAlpha = 0.8 * fade * (1 - ph * 0.5);
          ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(Math.min(L, x + s * 0.1), y * 1.05); ctx.stroke();
        }
        // 입 앞 — 하얗게 터지는 분출구
        const mg = ctx.createRadialGradient(0, 0, 0, 0, 0, p.w0 * 1.6);
        mg.addColorStop(0, "rgba(255,255,255,1)"); mg.addColorStop(0.5, pal.m1); mg.addColorStop(1, pal.m2);
        ctx.globalAlpha = fade; ctx.fillStyle = mg;
        ctx.beginPath(); ctx.arc(0, 0, p.w0 * 1.6, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
      },
      an_blob(p, t) {
        // 출렁이는 물덩이 — 가장자리가 들쭉날쭉한 물보라 덩어리를 날아가는 쪽으로 늘린다. 진한 파랑 · 하늘색 · 흰 광택 세 겹(셀 칠하듯)
        if (p.g) p.vy += p.g;
        // hold — 날아가는 동안은 진하게, 끝(부딪히는 순간)에 바로 사라진다
        const a = Math.min(1, t * 6) * (p.hold ? Math.min(1, (1 - t) / 0.08) : Math.min(1, (1 - t) * 2.5)), z = p.z * (1 + t * (p.hold ? 0.15 : 0.5));
        const C = BLOB_PAL[p.pal] || BLOB_PAL.water;
        if (!p.pts) {
          const n = 10;
          p.pts = Array.from({ length: n }, (_, i) => {
            const ang = (i / n) * Math.PI * 2, r = rnd(0.55, 0.95) * (i % 3 === 0 ? 1.3 : 1);
            return [Math.cos(ang) * r, Math.sin(ang) * r];
          });
        }
        const path = (k, dx, dy) => {
          const P = p.pts.map(([x, y]) => [x * z * 0.5 * k + dx, y * z * 0.5 * k + dy]), n = P.length;
          ctx.beginPath();
          ctx.moveTo((P[0][0] + P[1][0]) / 2, (P[0][1] + P[1][1]) / 2);
          for (let i = 1; i <= n; i++) {
            const c = P[i % n], nx = P[(i + 1) % n];
            ctx.quadraticCurveTo(c[0], c[1], (c[0] + nx[0]) / 2, (c[1] + nx[1]) / 2);
          }
          ctx.closePath();
        };
        ctx.save();
        ctx.globalAlpha = a * 0.95;
        ctx.shadowBlur = 0;
        ctx.translate(p.x, p.y);
        ctx.rotate(Math.atan2(p.vy || 0, p.vx || 1));
        ctx.scale(1.45, 0.8);
        // 뒤로 끌리는 물 꼬리
        ctx.strokeStyle = C[3]; ctx.lineCap = "round"; ctx.lineWidth = Math.max(1, z * 0.12);
        ctx.beginPath(); ctx.moveTo(-z * 0.4, -z * 0.12); ctx.lineTo(-z * 0.95, -z * 0.18); ctx.moveTo(-z * 0.35, z * 0.15); ctx.lineTo(-z * 0.8, z * 0.24); ctx.stroke();
        ctx.fillStyle = C[0]; path(1, 0, 0); ctx.fill();
        ctx.fillStyle = C[1]; path(0.78, -z * 0.04, -z * 0.07); ctx.fill();
        ctx.fillStyle = C[2];
        ctx.beginPath(); ctx.ellipse(z * 0.02, -z * 0.2, z * 0.2, z * 0.06, -0.15, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
      },
      an_crys(p, t) {
        // 얼음 결정 — 광선에서 비스듬히 돋는 뾰족한 결정. 흰빛→하늘색, 가는 테두리
        const s = size, grow = 1 - Math.pow(1 - Math.min(1, t / 0.2), 3), a = Math.min(1, (1 - t) * 3);
        const L = p.L * grow, W = p.L * 0.28 * grow;
        ctx.save();
        ctx.globalAlpha = a;
        ctx.shadowColor = "#9fe6ff"; ctx.shadowBlur = s / 30;
        ctx.translate(p.x, p.y);
        ctx.rotate(p.ang);
        const g = ctx.createLinearGradient(0, 0, L, 0);
        g.addColorStop(0, "rgba(160,225,255,.95)"); g.addColorStop(1, "rgba(255,255,255,.95)");
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.moveTo(0, -W / 2); ctx.lineTo(L * 0.75, -W * 0.35); ctx.lineTo(L, 0); ctx.lineTo(L * 0.75, W * 0.35); ctx.lineTo(0, W / 2); ctx.closePath(); ctx.fill();
        ctx.shadowBlur = 0;
        ctx.strokeStyle = "rgba(60,150,210,.6)"; ctx.lineWidth = Math.max(1, s / 200); ctx.stroke();
        ctx.strokeStyle = "rgba(255,255,255,.9)"; ctx.beginPath(); ctx.moveTo(L * 0.1, 0); ctx.lineTo(L * 0.9, 0); ctx.stroke();
        ctx.restore();
      },
      an_kanji(p, t, now) {
        // 불대문자의 다섯 획 — 가운데서 뻗어 나가는 굵은 불꽃 띠(겉 빨강 번짐 · 주황 · 노란 심)
        const s = size, el = now - p.born;
        const grow = 1 - Math.pow(1 - Math.min(1, el / 220), 3), a = Math.min(1, (1 - t) * 2.5);
        const arms = [[0, -1], [-1, -0.15], [1, -0.15], [-0.75, 1], [0.75, 1]];
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.globalCompositeOperation = "lighter";
        ctx.lineCap = "round";
        const draw = (w, col, al) => {
          ctx.globalAlpha = al * a;
          ctx.strokeStyle = col;
          ctx.lineWidth = w * (0.9 + 0.1 * Math.sin(el / 35));
          ctx.beginPath();
          for (const [ax, ay] of arms) { ctx.moveTo(0, 0); ctx.lineTo(ax * p.R * grow, ay * p.R * grow); }
          ctx.stroke();
        };
        ctx.shadowColor = "#ff3d00"; ctx.shadowBlur = s / 10;
        draw(s * 0.1, "#ff3d00", 0.7);
        ctx.shadowBlur = 0;
        draw(s * 0.065, "#ff9a1a", 0.9);
        draw(s * 0.028, "#fff2b0", 1);
        ctx.restore();
      },
      an_spray(p, t) {
        // 입 둘레로 부채꼴로 튀는 물보라 줄
        const q = Math.min(1, t * 2.2), a = (1 - t) * 0.9;
        const x0 = p.x + Math.cos(p.a) * p.L * 0.2 * q, y0 = p.y + Math.sin(p.a) * p.L * 0.2 * q;
        const x1 = p.x + Math.cos(p.a) * p.L * q, y1 = p.y + Math.sin(p.a) * p.L * q;
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        ctx.globalAlpha = a;
        ctx.strokeStyle = "#8fe0ff"; ctx.lineCap = "round"; ctx.lineWidth = Math.max(1, size / 110);
        ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
        ctx.restore();
      },
      an_drop(p, t) {
        // 물방울 — 날아가는 쪽이 둥글고 뒤가 뾰족한 파란 방울, 위에 작은 반짝임
        if (p.g) p.vy += p.g;
        const z = p.z, a = Math.min(1, t * 8) * Math.min(1, (1 - t) * 2.5);
        const ang = Math.atan2(p.vy, p.vx);
        ctx.save();
        ctx.globalAlpha = a;
        ctx.shadowBlur = 0;
        ctx.translate(p.x, p.y);
        ctx.rotate(ang);
        const g = ctx.createRadialGradient(z * 0.15, -z * 0.2, 0, 0, 0, z);
        if (p.pal === "sludge") { g.addColorStop(0, "#f4d2ff"); g.addColorStop(0.45, "#b04cd4"); g.addColorStop(1, "#561472"); }
        else if (p.light) { g.addColorStop(0, "#ffffff"); g.addColorStop(0.5, "#9fe4ff"); g.addColorStop(1, "#2f9bf0"); }
        else { g.addColorStop(0, "#c8eeff"); g.addColorStop(0.45, "#3aa0f0"); g.addColorStop(1, "#0d4fa8"); }
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(0, 0, z * 0.55, -Math.PI / 2, Math.PI / 2);
        ctx.quadraticCurveTo(-z * 0.7, z * 0.2, -z * 1.3, 0);
        ctx.quadraticCurveTo(-z * 0.7, -z * 0.2, 0, -z * 0.55);
        ctx.fill();
        ctx.fillStyle = "rgba(255,255,255,.9)";
        ctx.beginPath(); ctx.arc(z * 0.18, -z * 0.2, z * 0.14, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
      },
      an_orb(p, t, now) {
        // 기를 모으는 빛 구슬 — 커지며 떨리고, 끝에 줄어든다
        const el = now - p.born, grow = Math.min(1, t / 0.3), end = t > 0.75 ? (1 - t) / 0.25 : 1;
        const r = p.r * (0.3 + 0.7 * grow) * end * (1 + 0.1 * Math.sin(el / 28));
        if (r <= 0) return;
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r * 2);
        g.addColorStop(0, "rgba(255,255,255,1)"); g.addColorStop(0.3, hexA(p.c, 0.95)); g.addColorStop(1, hexA(p.c, 0));
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(p.x, p.y, r * 2, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
      },
      an_ball(p, t, now) {
        // 날아가는 기운 구슬 — 진한 속 · 빛나는 테두리 · 둘레를 휘도는 기운 갈래. 앞 55% 동안 날아가고, 닿으면 부풀며 사라진다
        const s = size, el = now - p.born, F = 0.55, P = p.pal;
        const q = Math.min(1, t / F), e = 1 - Math.pow(1 - q, 2);
        const at = (e2) => [p.sx + (p.tx - p.sx) * e2, p.sy + (p.ty - p.sy) * e2 - Math.sin(Math.PI * e2) * s * 0.04];
        const [x, y] = at(e);
        const pop = t > F ? (t - F) / (1 - F) : 0;
        const r = p.r * (0.5 + 0.5 * Math.min(1, t / 0.12)) * (1 + pop * 1.3) * (1 + 0.07 * Math.sin(el / 22));
        ctx.save();
        ctx.globalAlpha = pop ? Math.pow(1 - pop, 1.5) : 1;
        ctx.globalCompositeOperation = "lighter";
        // 꼬리 — 지나온 자리에 옅은 구슬
        if (!pop) {
          for (let k = 1; k <= 4; k++) {
            const [tx, ty] = at(Math.max(0, e - k * 0.07));
            ctx.globalAlpha = 0.35 * (1 - k / 5);
            ctx.fillStyle = P.glow;
            ctx.beginPath(); ctx.arc(tx, ty, r * (1 - k * 0.15), 0, Math.PI * 2); ctx.fill();
          }
          ctx.globalAlpha = 1;
        }
        // 겉빛
        const gg = ctx.createRadialGradient(x, y, r * 0.6, x, y, r * 2);
        gg.addColorStop(0, hexA(P.glow, 0.8)); gg.addColorStop(1, hexA(P.glow, 0));
        ctx.fillStyle = gg;
        ctx.beginPath(); ctx.arc(x, y, r * 2, 0, Math.PI * 2); ctx.fill();
        // 몸 — 속이 진해야 하니 덧칠
        ctx.globalCompositeOperation = "source-over";
        const g = ctx.createRadialGradient(x - r * 0.2, y - r * 0.2, 0, x, y, r);
        g.addColorStop(0, P.core); g.addColorStop(0.65, P.mid); g.addColorStop(1, P.rim);
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
        // 둘레를 휘도는 기운 갈래 셋
        ctx.globalCompositeOperation = "lighter";
        ctx.strokeStyle = P.rim; ctx.lineCap = "round";
        for (let k = 0; k < 3; k++) {
          const a0 = el / 70 + k * 2.09;
          ctx.lineWidth = Math.max(1, s / 70) * (1 - k * 0.2);
          ctx.beginPath(); ctx.ellipse(x, y, r * 1.25, r * 0.9, a0 * 0.3, a0, a0 + 1.4); ctx.stroke();
        }
        ctx.fillStyle = "rgba(255,255,255,.55)";
        ctx.beginPath(); ctx.ellipse(x - r * 0.35, y - r * 0.4, r * 0.28, r * 0.14, -0.6, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
      },
      an_line(p, t) {
        // 바람에 날리는 줄(눈바람 · 햇살) — 움직이는 방향으로 꼬리가 끌린다
        const a = Math.sin(Math.PI * t) * (p.al || 0.8), k = 3.5;
        ctx.save();
        ctx.lineCap = "round";
        if (lum(p.c) > BRIGHT) { ctx.globalAlpha = a * 0.3; ctx.strokeStyle = rimOf(p.c); ctx.lineWidth = p.w * 2; ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x - p.vx * k, p.y - p.vy * k); ctx.stroke(); }
        ctx.globalAlpha = a; ctx.strokeStyle = p.c; ctx.lineWidth = p.w;
        ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x - p.vx * k, p.y - p.vy * k); ctx.stroke();
        ctx.restore();
      },
      an_rays(p, t) {
        const s = size, a = Math.sin(Math.PI * t);
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(t * 0.8);
        ctx.globalCompositeOperation = "lighter";
        for (let i = 0; i < 12; i++) {
          const ang = (i / 12) * Math.PI * 2;
          const r0 = p.inward ? s * 0.5 * (1 - t) : s * 0.05, r1 = p.inward ? r0 + s * 0.25 : s * (0.25 + 0.35 * t);
          const g = ctx.createLinearGradient(Math.cos(ang) * r0, Math.sin(ang) * r0, Math.cos(ang) * r1, Math.sin(ang) * r1);
          g.addColorStop(0, hexA(p.c, 0.85 * a)); g.addColorStop(1, hexA(p.c, 0));
          ctx.strokeStyle = g; ctx.lineWidth = s / (i % 2 ? 40 : 22);
          ctx.beginPath(); ctx.moveTo(Math.cos(ang) * r0, Math.sin(ang) * r0); ctx.lineTo(Math.cos(ang) * r1, Math.sin(ang) * r1); ctx.stroke();
        }
        ctx.restore();
      },
      an_moon(p, t, now) {
        const s = size, z = s * 0.3;
        const appear = Math.min(1, t / 0.3), a = Math.min(1, (1 - t) * 3);
        ctx.save();
        ctx.globalAlpha = appear * a;
        ctx.shadowColor = p.c; ctx.shadowBlur = s / 8;
        ctx.drawImage(crescent(), p.x - z / 2, p.y - z / 2 - (1 - appear) * s * 0.06, z, z);
        if (t > 0.38 && t < 0.85) {
          // 달빛이 상대에게 쏟아진다
          const q = Math.min(1, (t - 0.38) / 0.15);
          const g = ctx.createLinearGradient(p.x, p.y, p.tx, p.ty);
          g.addColorStop(0, "rgba(255,240,250,.95)"); g.addColorStop(1, hexA(p.c, 0.9));
          ctx.strokeStyle = g; ctx.lineWidth = s * 0.07 * (1 - Math.abs((t - 0.6) / 0.25) * 0.5); ctx.lineCap = "round";
          ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x + (p.tx - p.x) * q, p.y + (p.ty - p.y) * q); ctx.stroke();
        }
        ctx.restore();
      },
      an_met(p, t) {
        const q = Math.min(1, t / 0.8), a = Math.min(1, (1 - t) * 4);
        const x = p.sx + (p.tx - p.sx) * q, y = p.sy + (p.ty - p.sy) * q;
        const s = size;
        ctx.save();
        ctx.globalAlpha = a; ctx.lineCap = "round";
        const g = ctx.createLinearGradient(x, y, x + (p.sx - p.tx) * 0.35, y + (p.sy - p.ty) * 0.35);
        g.addColorStop(0, hexA(p.c, 0.95)); g.addColorStop(1, hexA(p.c, 0));
        ctx.strokeStyle = g; ctx.lineWidth = s / 11;
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + (p.sx - p.tx) * 0.45, y + (p.sy - p.ty) * 0.45); ctx.stroke();
        ctx.fillStyle = "#ffffff"; ctx.shadowColor = p.c; ctx.shadowBlur = s / 8;
        ctx.beginPath(); ctx.arc(x, y, s / 22, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
      },
      an_spike(p, t) {
        // 바위 기둥 — 밝은 면 · 어두운 면 두 쪽으로 깎인 뾰족한 돌. 튀어 오르며 살짝 넘쳤다가 자리 잡는다
        const s = size, up = Math.min(1, t / 0.16), a = Math.min(1, (1 - t) * 3);
        const k = 1.7, ease = 1 + (k + 1) * Math.pow(up - 1, 3) + k * Math.pow(up - 1, 2); // 넘치기
        const h = p.h * Math.max(0, ease), w = p.w, L = p.lean || -0.15;
        const tx = p.x + L * w, ty = p.base - h, mx = p.x + w * 0.12;
        ctx.save();
        ctx.globalAlpha = a; ctx.shadowBlur = 0; ctx.lineJoin = "round";
        ctx.fillStyle = p.c[0];
        ctx.beginPath(); ctx.moveTo(p.x - w, p.base); ctx.lineTo(tx, ty); ctx.lineTo(mx, p.base); ctx.closePath(); ctx.fill();
        ctx.fillStyle = p.c[1];
        ctx.beginPath(); ctx.moveTo(mx, p.base); ctx.lineTo(tx, ty); ctx.lineTo(p.x + w, p.base); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = "rgba(255,255,255,.45)"; ctx.lineWidth = Math.max(1, s / 160);
        ctx.beginPath(); ctx.moveTo(tx, ty + h * 0.06); ctx.lineTo(p.x - w * 0.45, p.base - h * 0.1); ctx.stroke();
        ctx.strokeStyle = "rgba(30,22,14,.85)"; ctx.lineWidth = Math.max(1, s / 110);
        ctx.beginPath(); ctx.moveTo(p.x - w, p.base); ctx.lineTo(tx, ty); ctx.lineTo(p.x + w, p.base); ctx.stroke();
        ctx.restore();
      },
      an_rock(p, t) {
        // 바위 조각 — 모난 돌. 밝은 윗면 · 어두운 몸 · 짙은 테두리
        if (p.g) p.vy += p.g;
        const z = p.z, a = Math.min(1, (1 - t) * 3.5);
        const C = p.c === "ground" ? ["#e0c48c", "#9a7444", "#4a3418"] : ["#d6cebf", "#7f7464", "#33291f"];
        if (!p.pts) p.pts = Array.from({ length: 6 }, (_, i) => { const an = (i / 6) * Math.PI * 2 + rnd(-0.3, 0.3), r = rnd(0.7, 1); return [Math.cos(an) * r, Math.sin(an) * r * 0.8]; });
        ctx.save();
        ctx.globalAlpha = a; ctx.shadowBlur = 0; ctx.lineJoin = "round";
        ctx.translate(p.x, p.y); ctx.rotate(p.rot || 0);
        const poly = (k, dy) => { ctx.beginPath(); p.pts.forEach(([x, y], i) => (i ? ctx.lineTo : ctx.moveTo).call(ctx, x * z * 0.5 * k, y * z * 0.5 * k + dy)); ctx.closePath(); };
        ctx.fillStyle = C[1]; poly(1, 0); ctx.fill();
        ctx.strokeStyle = C[2]; ctx.lineWidth = Math.max(1, size / 130); ctx.stroke();
        ctx.fillStyle = C[0]; poly(0.55, -z * 0.12); ctx.fill();
        ctx.restore();
      },
      an_crack(p, t) {
        // 땅의 금 — 가운데서 한쪽으로 달려 나가는 들쭉날쭉한 금. 짙은 틈 둘레로 밝은 흙빛
        const s = size, grow = 1 - Math.pow(1 - Math.min(1, t / 0.22), 3), a = Math.min(1, (1 - t) * 2.5);
        if (!p.pts) {
          p.pts = [[0, 0]];
          for (let x = 0; x < p.L; ) { x += s * rnd(0.035, 0.065); p.pts.push([x, rnd(-0.03, 0.03) * s]); }
          p.br = [2, 4, 6].map((i) => ({ i, ang: (Math.random() < 0.5 ? -1 : 1) * rnd(0.5, 1.1), L: s * rnd(0.04, 0.08) }));
        }
        const reach = p.L * grow, pts = p.pts.filter(([x]) => x <= reach);
        const X = (x) => p.x + p.side * x;
        const path = () => { ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(X(x), p.y + y) : ctx.moveTo(X(x), p.y + y))); for (const b of p.br) { const q = p.pts[b.i]; if (!q || q[0] > reach) continue; ctx.moveTo(X(q[0]), p.y + q[1]); ctx.lineTo(X(q[0]) + p.side * Math.cos(b.ang) * b.L, p.y + q[1] + Math.sin(b.ang) * b.L); } };
        ctx.save();
        ctx.globalAlpha = a; ctx.lineJoin = "round"; ctx.lineCap = "round"; ctx.shadowBlur = 0;
        ctx.strokeStyle = "rgba(245,215,150,.8)"; ctx.lineWidth = s / 18; path(); ctx.stroke();
        ctx.strokeStyle = "#2a1808"; ctx.lineWidth = s / 38; path(); ctx.stroke();
        ctx.restore();
      },
      an_fang(p, t, now) {
        // 위턱 · 아래턱 — 흰 이빨 줄. 앞 28% 동안 벌린 채 커지며 달려들어 콱 다물고, 다문 채 떨다가 사라진다
        const s = size, q = Math.min(1, t / 0.28), e = q * q * q;
        const open = (1 - e) * s * 0.2, sc = 0.7 + 0.3 * q;
        const jx = q >= 1 ? Math.sin(now / 16) * s * 0.008 : 0;
        const a = Math.min(1, t * 8) * Math.min(1, (1 - t) * 3);
        const w = p.w * sc, n = 4, tw = w / n;
        ctx.save();
        ctx.translate(p.x + jx, p.y);
        ctx.globalAlpha = a; ctx.lineJoin = "round";
        for (const side of [-1, 1]) {
          const curve = (x) => side * Math.pow(x / (w / 2), 2) * s * 0.05; // 턱이 둥글다 — 끝으로 갈수록 벌어진다
          const base = side * (open + s * 0.1);
          // 잇몸 — 타입 빛 띠
          ctx.shadowColor = p.c; ctx.shadowBlur = s / 9;
          ctx.strokeStyle = p.c; ctx.lineWidth = s / 18; ctx.lineCap = "round";
          ctx.beginPath();
          for (let i = 0; i <= 16; i++) { const x = -w / 2 + (w * i) / 16; (i ? ctx.lineTo : ctx.moveTo).call(ctx, x, base + curve(x) + side * s * 0.015); }
          ctx.stroke();
          ctx.shadowBlur = 0;
          const off = side > 0 ? tw / 2 : 0; // 아래 이는 반 칸 엇갈려 맞물린다
          for (let i = 0; i < n - (side > 0 ? 1 : 0); i++) {
            const cx = -w / 2 + (i + 0.5) * tw + off, edge = i === 0 || i === n - 1;
            const len = s * (edge && side < 0 ? 0.15 : 0.11);
            const by = base + curve(cx);
            const g = ctx.createLinearGradient(0, by, 0, by - side * len);
            g.addColorStop(0, "#d8d4e0"); g.addColorStop(1, "#ffffff");
            ctx.fillStyle = g; ctx.strokeStyle = "#2a2030"; ctx.lineWidth = Math.max(1, s / 120);
            ctx.beginPath(); ctx.moveTo(cx - tw * 0.45, by); ctx.lineTo(cx, by - side * len); ctx.lineTo(cx + tw * 0.45, by); ctx.closePath();
            ctx.fill(); ctx.stroke();
          }
        }
        ctx.restore();
      },
      an_psyr(p, t) {
        // 염동 고리 — 날아가는 쪽에 수직으로 선 고리가 커지며 날아간다
        const s = size, q = Math.min(1, t / 0.7), x = p.sx + (p.tx - p.sx) * q, y = p.sy + (p.ty - p.sy) * q;
        const r = s * (0.04 + 0.13 * q), a = Math.min(1, t * 6) * Math.min(1, (1 - t) * 2.5);
        ctx.save();
        ctx.globalCompositeOperation = "lighter"; ctx.globalAlpha = a;
        ctx.translate(x, y); ctx.rotate(Math.atan2(p.ty - p.sy, p.tx - p.sx));
        ctx.shadowColor = p.c; ctx.shadowBlur = s / 14;
        ctx.strokeStyle = p.c; ctx.lineWidth = s / 36;
        ctx.beginPath(); ctx.ellipse(0, 0, r * 0.32, r, 0, 0, Math.PI * 2); ctx.stroke();
        ctx.shadowBlur = 0; ctx.strokeStyle = "rgba(255,255,255,.85)"; ctx.lineWidth = Math.max(1, s / 130); ctx.stroke();
        ctx.restore();
      },
      an_aura(p, t, now) {
        // 염동 기운 — 맞는 자리를 감싸고 일렁이는 고리 셋과 속빛
        const s = size, el = now - p.born, a = Math.min(1, t * 4) * Math.min(1, (1 - t) * 2.5);
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.r * 1.2);
        g.addColorStop(0, hexA(p.c, 0.45 * a)); g.addColorStop(1, hexA(p.c, 0));
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(p.x, p.y, p.r * 1.2, 0, Math.PI * 2); ctx.fill();
        ctx.shadowColor = p.c; ctx.shadowBlur = s / 16;
        for (let k = 0; k < 3; k++) {
          const rk = p.r * (0.6 + 0.25 * k) * (1 + 0.08 * Math.sin(el / 70 + k));
          ctx.globalAlpha = a * (0.85 - k * 0.2);
          ctx.strokeStyle = k === 1 ? p.c2 : p.c; ctx.lineWidth = s / (40 + k * 15);
          ctx.beginPath();
          for (let i = 0; i <= 40; i++) {
            const th = (i / 40) * Math.PI * 2, rr = rk * (1 + 0.09 * Math.sin(th * 5 + el / 45 + k * 2));
            (i ? ctx.lineTo : ctx.moveTo).call(ctx, p.x + Math.cos(th) * rr, p.y + Math.sin(th) * rr * 0.85);
          }
          ctx.stroke();
        }
        ctx.restore();
      },
      an_dring(p, t, now) {
        // 악의 고리 — 검보라 띠가 가시처럼 일렁이며 퍼진다. 둘레에 붉은 빛
        const s = size, el = now - p.born, r = s * (0.08 + 0.55 * (1 - Math.pow(1 - t, 2))), a = Math.min(1, t * 6) * (1 - t);
        const path = (rr) => {
          ctx.beginPath();
          for (let i = 0; i <= 56; i++) {
            const th = (i / 56) * Math.PI * 2, k = rr * (1 + 0.07 * Math.sin(th * 9 + el / 40));
            (i ? ctx.lineTo : ctx.moveTo).call(ctx, p.x + Math.cos(th) * k, p.y + Math.sin(th) * k * 0.85);
          }
          ctx.closePath();
        };
        ctx.save();
        ctx.globalAlpha = a;
        ctx.shadowColor = "#ff2050"; ctx.shadowBlur = s / 12;
        ctx.strokeStyle = "#2a0c26"; ctx.lineWidth = (s / 20) * (1 - t * 0.5); path(r); ctx.stroke();
        ctx.shadowBlur = 0; ctx.strokeStyle = "rgba(200,70,150,.9)"; ctx.lineWidth = Math.max(1, s / 90); path(r - s / 50); ctx.stroke();
        ctx.restore();
      },
      an_gleam(p, t) {
        // 몸을 비스듬히 훑는 쇠 광택
        const s = size, x = p.x - p.dir * s * 0.4 + p.dir * t * s * 0.8;
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        ctx.globalAlpha = Math.sin(Math.PI * t) * 0.8;
        const g = ctx.createLinearGradient(x - s * 0.08, 0, x + s * 0.08, 0);
        g.addColorStop(0, "rgba(255,255,255,0)"); g.addColorStop(0.5, "rgba(255,255,255,1)"); g.addColorStop(1, "rgba(255,255,255,0)");
        ctx.fillStyle = g;
        ctx.translate(x, p.y); ctx.rotate(0.35 * p.dir); ctx.translate(-x, -p.y);
        ctx.fillRect(x - s * 0.08, p.y - s * 0.4, s * 0.16, s * 0.6);
        ctx.restore();
      },
      an_streak(p, t) {
        const s = size, a = Math.sin(Math.PI * t) * 0.9, x = p.x - p.dir * t * s * 0.3;
        ctx.save();
        ctx.globalAlpha = a; ctx.lineCap = "round";
        ctx.strokeStyle = p.c; ctx.lineWidth = s / 60;
        ctx.beginPath(); ctx.moveTo(x, p.y); ctx.lineTo(x - p.dir * p.L, p.y); ctx.stroke();
        ctx.restore();
      },
      an_rip(p, t) {
        const s = size, r = s * (0.05 + t * 0.38), a = (1 - t) * 0.9;
        ctx.save();
        ctx.globalAlpha = a;
        ctx.strokeStyle = p.c; ctx.lineWidth = s / 30 * (1 - t * 0.6);
        ctx.shadowColor = p.dark ? "#ff4040" : p.c; ctx.shadowBlur = s / 16;
        ctx.beginPath(); ctx.ellipse(p.x, p.y, r * (p.flat ? 1.6 : 1), r * (p.flat || 0.8), 0, 0, Math.PI * 2); ctx.stroke();
        ctx.restore();
      },
      an_drain(p, t) {
        // 상대에게서 빛 구슬이 휘어 돌아온다
        const q = t, s = size;
        const mx = (p.sx + p.tx) / 2, my = Math.min(p.sy, p.ty) - s * (0.25 + p.ph * 0.3);
        const x = (1 - q) * (1 - q) * p.sx + 2 * (1 - q) * q * mx + q * q * p.tx;
        const y = (1 - q) * (1 - q) * p.sy + 2 * (1 - q) * q * my + q * q * p.ty;
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        ctx.globalAlpha = Math.sin(Math.PI * t);
        ctx.fillStyle = p.c; ctx.shadowColor = p.c; ctx.shadowBlur = s / 12;
        ctx.beginPath(); ctx.arc(x, y, s / 28, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
      },
    };

    function drawPx(p, t, now) {
      const d = PXD[p.d];
      const el = now - p.born;
      const i = Math.floor(el / p.fms);
      const f = pxFrame(d, i);
      if (!f) return;
      if (p.once && i >= f[5]) return; // 한 번 돌고 끝
      if (p.g) p.vy += p.g; // 떨어지는 돌
      const [im, sx, sy, w, h] = f;
      const H = p.h, W = (H * w) / h;
      ctx.save();
      ctx.shadowBlur = 0;
      if (p.glow) { ctx.shadowColor = p.glow; ctx.shadowBlur = size / 11; }
      else { ctx.shadowColor = "rgba(0,0,0,.45)"; ctx.shadowBlur = size / 40; } // 밝은 바탕에서 흰 도트가 묻히지 않게
      ctx.imageSmoothingEnabled = false;
      ctx.globalAlpha = p.fly || p.ray ? Math.min(1, (1 - t) * 4) : 1;
      if (p.wob) ctx.globalAlpha *= 0.72 + 0.28 * Math.sin(el / 45); // 고스트 — 일렁인다
      ctx.translate(p.x, p.y + (p.wob ? Math.sin(el / 70) * size * 0.04 : 0));
      if (d.spin) ctx.rotate(el / 60);
      if (p.dir < 0) ctx.scale(-1, 1); // 도트 탄은 오른쪽을 본다
      if (p.ray) {
        // 한 칸(정사각형)을 이어 붙여 광선을 만든다. 칸마다 장면을 어긋나게 해 일렁이게
        const L = p.len * Math.min(1, el / 160);
        for (let x = 0, k = 0; x < L; x += W, k++) {
          const g = pxFrame(d, i + k);
          ctx.drawImage(g[0], g[1], g[2], g[3], g[4], x, -H / 2, Math.min(W, L - x + 1), H);
        }
      } else {
        ctx.drawImage(im, sx, sy, w, h, -W / 2, -H / 2, W, H);
      }
      ctx.restore();
    }

    function drawSpr(p, t, a) {
      const cv = tinted(p.spr, p.c);
      if (!cv) return false;
      const k = p.k;
      const sz = p.r * (k === "ember" ? 7 * (0.45 + 0.55 * a) : k === "dust" ? 8 * (0.7 + t * 0.6) : k === "bubble" ? 3.2 : k === "kspr" ? 6.5 : k === "leaf" ? 4.6 : k === "drop" ? 4.6 : 6);
      ctx.save();
      ctx.shadowBlur = 0;
      ctx.globalAlpha = a * (k === "dust" ? 0.75 : 1);
      ctx.globalCompositeOperation = p.dark || k === "dust" || k === "leaf" ? "source-over" : "lighter";
      ctx.translate(p.x, p.y);
      ctx.rotate(k === "drop" ? Math.atan2(p.vy, p.vx) + Math.PI / 2 : p.rot || 0);
      if (!p.dark && lum(p.c) > BRIGHT) {
        const dk = tinted(p.spr, rimOf(p.c));
        if (dk) {
          const op = ctx.globalCompositeOperation, ga = ctx.globalAlpha;
          ctx.globalCompositeOperation = "source-over";
          ctx.globalAlpha = ga * 0.45;
          ctx.drawImage(dk, -sz * 0.58, -sz * 0.58, sz * 1.16, sz * 1.16);
          ctx.globalCompositeOperation = op;
          ctx.globalAlpha = ga;
        }
      }
      ctx.drawImage(cv, -sz / 2, -sz / 2, sz, sz);
      if (k === "ember" || k === "sparkle" || k === "shard") {
        // 가운데 흰 심 — 빛나는 것처럼
        const w = tinted(p.spr, "#ffffff");
        if (w) { ctx.globalAlpha = a * 0.55; ctx.drawImage(w, -sz / 4, -sz / 4, sz / 2, sz / 2); }
      }
      ctx.restore();
      return true;
    }

    function draw(p, t, now) {
      const a = Math.max(0, 1 - t);
      if (AN[p.k]) return AN[p.k](p, t, now);
      if (p.k === "px") return drawPx(p, t, now);
      if (p.spr && SPRK[p.k] && drawSpr(p, t, a)) return;
      ctx.globalAlpha = a;
      ctx.fillStyle = ctx.strokeStyle = p.c;
      // 빛나는 것들만 번지게 한다. 바탕이 밝아도 윤곽이 보인다
      ctx.shadowBlur = GLOW[p.k] ? size / 20 : 0;
      ctx.shadowColor = lum(p.c) > BRIGHT ? rimOf(p.c) : p.c; // 밝은 바탕에서도 윤곽이 보이게
      switch (p.k) {
        case "flash": {
          const r = size * (0.2 + t * 0.3) * (p.sc || 1);
          const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r);
          g.addColorStop(0, p.c);
          g.addColorStop(1, "rgba(0,0,0,0)");
          ctx.globalAlpha = 0.7 * a;
          ctx.shadowBlur = 0;
          ctx.fillStyle = g;
          ctx.fillRect(p.x - r, p.y - r, r * 2, r * 2);
          break;
        }
        case "burst":
        case "dust":
        case "ember": {
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.r * (p.k === "ember" ? a : 1), 0, Math.PI * 2);
          ctx.fill();
          break;
        }
        case "drop": {
          ctx.beginPath();
          ctx.ellipse(p.x, p.y, p.r * 0.8, p.r * 1.3, Math.atan2(p.vy, p.vx) + Math.PI / 2, 0, Math.PI * 2);
          ctx.fill();
          break;
        }
        case "shard":
        case "sparkle": {
          // 네 갈래 별. 얼음은 각지게, 반짝임은 가늘게
          const r = p.r * (p.k === "sparkle" ? 0.6 + 0.6 * Math.abs(Math.sin(now / 90 + p.ph)) : 1);
          const w = p.k === "sparkle" ? r * 0.25 : r * 0.45;
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          ctx.beginPath();
          ctx.moveTo(0, -r); ctx.lineTo(w, 0); ctx.lineTo(0, r); ctx.lineTo(-w, 0); ctx.closePath();
          ctx.moveTo(-r, 0); ctx.lineTo(0, w); ctx.lineTo(r, 0); ctx.lineTo(0, -w); ctx.closePath();
          ctx.fill();
          ctx.restore();
          break;
        }
        case "leaf": {
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          ctx.beginPath();
          ctx.ellipse(0, 0, p.r * 1.4, p.r * 0.6, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
          break;
        }
        case "bubble": {
          ctx.lineWidth = Math.max(1, size / 110);
          ctx.beginPath();
          ctx.arc(p.x + Math.sin(now / 160 + p.ph) * 3, p.y, p.r, 0, Math.PI * 2);
          ctx.stroke();
          break;
        }
        case "ring": {
          ctx.lineWidth = Math.max(1.5, size / 60) * a * (p.lw || 1);
          ctx.beginPath();
          ctx.arc(p.x, p.y, size * 0.08 + t * size * 0.42, 0, Math.PI * 2);
          ctx.stroke();
          break;
        }
        case "wind": {
          ctx.lineWidth = Math.max(1.2, size / 90);
          ctx.lineCap = "round";
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.quadraticCurveTo(p.x - Math.sign(p.vx) * p.r / 2, p.y - 4, p.x - Math.sign(p.vx) * p.r, p.y);
          ctx.stroke();
          break;
        }
        case "bolt": {
          // 매 프레임 새로 꺾는다 — 번개는 가만히 있지 않는다
          if (Math.random() < 0.2) break; // 깜빡임
          ctx.lineWidth = Math.max(1.5, size / 55);
          ctx.lineJoin = "round";
          let x = p.x + rnd(-0.3, 0.3) * size;
          let y = 0;
          ctx.beginPath();
          ctx.moveTo(x, y);
          while (y < p.y) {
            y += size * rnd(0.08, 0.16);
            x += rnd(-0.1, 0.1) * size;
            ctx.lineTo(x, Math.min(y, p.y));
          }
          ctx.stroke();
          break;
        }
        default:
          drawSig(p, t, now, a);
      }
    }

    /* ---------------- 전용 연출 ---------------- */

    // 두 번 몰아칠 때 다시 뿌리는 모양. 방벽·눈빛·노래·잠은 한 번이면 된다
    const REPEAT = new Set(["jaws", "punch", "kick", "slash", "stab", "impact", "orb", "pulse"]);

    /** 기술 이름으로 고른 모양을 뿌린다. 타입 입자와 따로 논다. */
    function spawnSig(k, fx, cls, dir, scale, delay) {
      const s = size;
      const t0 = performance.now() + delay;
      const B = { x: s / 2, y: s * 0.62 };
      const H = { x: s / 2 + dir * s * 0.08, y: s * 0.46 }; // 대략 머리
      const F = { x: s / 2 + dir * s * 0.3, y: s * 0.6 };
      const c0 = fx.c[0];
      const add = (p) => parts.push({ c: c0, born: t0, life: 900, ...p });
      switch (k) {
        case "jaws":
          add({ k: "jaws", x: F.x, y: F.y, life: 750, sc: scale });
          break;
        case "glare":
          // 노말·악의 째려보기는 흰색·갈색이라 안 보인다. 붉게 빛나는 눈이 "노려본다"에 맞다
          add({ k: "glare", x: H.x, y: H.y, life: 1200, dir, c: fx === FX.normal || fx === FX.dark ? "#ff3b3b" : c0 });
          break;
        case "rage":
          add({ k: "anger", x: s / 2 - dir * s * 0.2, y: s * 0.3, life: 1300 });
          spawn({ k: "ember", c: ["#ff2b2b", "#ff6a3a", "#ffb000"] }, "status", dir, delay, 1.1, 1);
          break;
        case "song":
          for (let i = 0; i < 6; i++) {
            add({ k: "text", g: pick(["♪", "♫", "♬"]), x: H.x, y: H.y, vx: dir * rnd(0.6, 1.4), vy: -rnd(0.3, 0.9), born: t0 + i * 150, life: 1300, fs: rnd(0.12, 0.17), ph: rnd(0, 6), c: pick(["#ff8ad8", "#ffffff", c0]) });
          }
          break;
        case "sleep":
          for (let i = 0; i < 3; i++) {
            add({ k: "text", g: "Z", x: s / 2 - dir * s * 0.12, y: s * 0.4, vx: -dir * 0.35, vy: -0.55, born: t0 + i * 380, life: 1400, fs: 0.13 + i * 0.05, ph: i, c: "#cfe3ff" });
          }
          break;
        case "heal":
          for (let i = 0; i < 9; i++) {
            add({ k: "text", g: "+", x: B.x + rnd(-0.3, 0.3) * s, y: B.y + rnd(-0.1, 0.25) * s, vx: 0, vy: -rnd(0.4, 0.9), born: t0 + rnd(0, 500), life: 1100, fs: rnd(0.12, 0.18), ph: rnd(0, 6), c: pick(["#5be37a", "#a6f5b5", "#ffffff"]) });
          }
          break;
        case "shield":
          add({ k: "hex", x: B.x, y: s * 0.55, life: 1400 });
          break;
        case "clone":
          for (let i = 0; i < 8; i++) {
            add({ k: "sparkle", x: B.x + rnd(-0.4, 0.4) * s, y: B.y + rnd(-0.35, 0.2) * s, vx: 0, vy: -0.2, r: rnd(3, 6) * (s / 128), rot: 0, vr: 0.05, born: t0 + rnd(0, 700), life: 700, ph: rnd(0, 6), c: pick(["#ffffff", c0]) });
          }
          break;
        case "sound":
          for (let i = 0; i < 4; i++) add({ k: "arc", x: H.x, y: H.y, dir, born: t0 + i * 160, life: 750 });
          break;
        case "buff":
          for (let i = 0; i < 6; i++) {
            add({ k: "arrow", up: true, x: B.x + rnd(-0.3, 0.3) * s, y: B.y + rnd(0, 0.2) * s, vy: -rnd(0.6, 1.1), born: t0 + i * 110, life: 900, c: pick(["#ff6a3a", "#ffb000", c0]) });
          }
          break;
        case "debuff":
          for (let i = 0; i < 5; i++) {
            add({ k: "arrow", up: false, x: F.x + rnd(-0.12, 0.12) * s, y: s * 0.25 + rnd(0, 0.1) * s, vy: rnd(0.6, 1.0), born: t0 + 250 + i * 120, life: 850, c: pick(["#5aa0ff", "#9cc6ff"]) });
          }
          break;
        case "quake":
          setTimeout(() => shake("quake"), delay);
          add({ k: "crack", x: B.x, y: s * 0.93, life: 1300, seed: Math.random() * 1000, c: "#e0c080" });
          spawn(FX.ground, "physical", dir, delay, 0.8, scale);
          break;
        case "rain": {
          // 위에서 쏟아진다. 모양은 타입 그대로(물방울·얼음·불씨·잎·번개), 바위·땅은 돌덩이
          const own = ["bolt", "drop", "shard", "ember", "leaf"];
          const kind = own.includes(fx.k) ? fx.k : fx.k === "burst" || fx.k === "dust" ? "rock" : "drop";
          const n = Math.round((kind === "bolt" ? 5 : 26) * scale);
          for (let i = 0; i < n; i++) {
            const p = {
              k: kind, c: pick(fx.c), fall: true,
              x: rnd(0.05, 0.95) * s, y: -rnd(0, 0.3) * s,
              vx: dir * rnd(0, 0.6), vy: rnd(2, 3.4) * (s / 128),
              r: rnd(3, 5.5) * (s / 128), rot: rnd(0, 6), vr: rnd(-0.2, 0.2),
              born: t0 + rnd(0, 700), life: rnd(700, 1000), ph: rnd(0, 6),
            };
            // 번개는 위에서 p.y 까지 내리꽂힌다
            if (kind === "bolt") { p.y = rnd(0.5, 0.95) * s; p.vx = p.vy = 0; p.life = rnd(250, 450); }
            parts.push(p);
          }
          break;
        }
        case "beam":
          add({ k: "beam", x: B.x + dir * s * 0.05, y: s * 0.55, dir, life: 950, sc: scale });
          break;
        case "orb":
          add({ k: "orb", x: F.x, y: s * 0.55, dir, life: 950, sc: scale });
          break;
        case "pulse":
          for (let i = 0; i < 3; i++) add({ k: "ring", x: B.x, y: B.y, born: t0 + i * 150, life: 900, lw: 2.2 * scale });
          break;
        case "punch":
          add({ k: "star", x: F.x, y: F.y - s * 0.05, life: 500, sc: scale, pts: 8 });
          for (let i = 0; i < 5; i++) add({ k: "speed", x: B.x, y: s * rnd(0.45, 0.75), dir, born: t0 + rnd(0, 120), life: 300 });
          break;
        case "kick":
          add({ k: "swoosh", x: F.x - dir * s * 0.05, y: s * 0.62, dir, life: 450 });
          add({ k: "star", x: F.x, y: s * 0.72, born: t0 + 150, life: 450, sc: scale * 0.9, pts: 6 });
          break;
        case "slash":
          for (let i = 0; i < 3; i++) add({ k: "slash", x: F.x, y: s * (0.4 + i * 0.12), dir, born: t0 + i * 90, life: 550, sc: scale });
          break;
        case "stab":
          for (let i = 0; i < 5; i++) add({ k: "speed", x: B.x, y: s * rnd(0.45, 0.72), dir, born: t0 + i * 70, life: 260, thick: true });
          add({ k: "star", x: F.x + dir * s * 0.05, y: F.y - s * 0.05, born: t0 + 200, life: 380, sc: scale * 0.7, pts: 4 });
          break;
        case "bind":
          // 몸을 칭칭 감는 고리 셋. 바깥에서 조여 들어온다
          for (let i = 0; i < 3; i++) add({ k: "bind", x: B.x, y: s * (0.5 + i * 0.13), born: t0 + i * 120, life: 1100, ph: i });
          break;
        case "gust":
          spawn({ k: "wind", c: fx === FX.normal ? FX.flying.c : fx.c }, "special", dir, delay, 1.6, scale);
          break;
        case "impact":
          add({ k: "star", x: F.x, y: F.y - s * 0.04, life: 550, sc: scale * 1.15, pts: 10 });
          break;
        case "explode":
          setTimeout(() => shake("shake"), delay);
          add({ k: "flash", x: B.x, y: B.y, life: 700, sc: 2.4, c: "#fff2b0" });
          spawn({ k: "burst", c: ["#ffffff", "#ffd24a", "#ff7a1a"] }, "status", dir, delay, 2.2, 1.3);
          break;
      }
    }

    function drawSig(p, t, now, a) {
      const s = size;
      switch (p.k) {
        case "jaws": {
          // 위아래 턱이 다물린다. 앞쪽 35% 동안 닫히고 나머지는 물고 있다
          const q = Math.min(1, t / 0.35);
          const e = 1 - Math.pow(1 - q, 3);
          const w = s * 0.34 * (p.sc || 1);
          const gap = (1 - e) * s * 0.2 + s * 0.015;
          ctx.shadowBlur = 0;
          ctx.lineWidth = Math.max(1.2, s / 80);
          for (const side of [-1, 1]) {
            const y = p.y + side * gap;
            ctx.beginPath();
            ctx.moveTo(p.x - w / 2, y);
            ctx.quadraticCurveTo(p.x, y + side * s * 0.16, p.x + w / 2, y);
            // 이빨 — 턱 안쪽으로 뾰족하게
            const teeth = 5;
            for (let i = teeth; i >= 0; i--) {
              const tx = p.x - w / 2 + (w * i) / teeth;
              ctx.lineTo(tx, y);
              if (i) ctx.lineTo(tx - w / teeth / 2, y - side * s * 0.05);
            }
            ctx.closePath();
            ctx.fillStyle = "#ffffff";
            ctx.fill();
            ctx.strokeStyle = p.c;
            ctx.stroke();
          }
          break;
        }
        case "glare": {
          // 눈 둘이 번쩍 뜨이고 앞으로 눈빛이 뻗는다
          const open = Math.min(1, t / 0.15);
          ctx.lineWidth = Math.max(1, s / 110);
          for (const ox of [-1, 1]) {
            const x = p.x + ox * s * 0.07;
            ctx.beginPath();
            ctx.ellipse(x, p.y, s * 0.045, s * 0.022 * open + 0.5, ox * 0.25 * p.dir, 0, Math.PI * 2);
            ctx.fill();
            const len = s * 0.25 * Math.min(1, t / 0.4);
            for (let i = -1; i <= 1; i++) {
              ctx.beginPath();
              ctx.moveTo(x + p.dir * s * 0.04, p.y);
              ctx.lineTo(x + p.dir * (s * 0.04 + len), p.y + i * len * 0.3);
              ctx.stroke();
            }
          }
          break;
        }
        case "anger": {
          // 💢 — 네 귀퉁이 곡선. 두근거리듯 커졌다 작아진다
          const r = s * 0.09 * (1 + 0.2 * Math.sin(now / 70));
          ctx.lineWidth = Math.max(2, s / 40);
          ctx.lineCap = "round";
          ctx.shadowBlur = s / 25;
          ctx.shadowColor = "#ff2b2b";
          ctx.strokeStyle = "#ff2b2b";
          for (let i = 0; i < 4; i++) {
            const ang = (i * Math.PI) / 2 + Math.PI / 4;
            const cx = p.x + Math.cos(ang) * r;
            const cy = p.y + Math.sin(ang) * r;
            ctx.beginPath();
            ctx.arc(cx, cy, r * 0.6, ang + Math.PI * 0.75, ang + Math.PI * 1.25);
            ctx.stroke();
          }
          break;
        }
        case "text": {
          const fs = Math.round(s * p.fs * (0.8 + 0.4 * Math.min(1, t * 2)));
          ctx.font = `bold ${fs}px "Segoe UI Symbol", "Malgun Gothic", sans-serif`;
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.shadowBlur = s / 30;
          ctx.shadowColor = "rgba(0,0,0,.5)";
          ctx.fillText(p.g, p.x + Math.sin(now / 180 + (p.ph || 0)) * s * 0.02, p.y);
          break;
        }
        case "hex": {
          // 몸을 감싸는 육각형 방벽. 깜빡이며 버티다 사라진다
          const r = s * 0.4 * Math.min(1, 0.6 + t * 2);
          ctx.globalAlpha = a * (0.65 + 0.35 * Math.sin(now / 60));
          ctx.lineWidth = Math.max(2, s / 45);
          ctx.beginPath();
          for (let i = 0; i <= 6; i++) {
            const ang = (i * Math.PI) / 3 + Math.PI / 6;
            const x = p.x + Math.cos(ang) * r;
            const y = p.y + Math.sin(ang) * r;
            if (i) ctx.lineTo(x, y);
            else ctx.moveTo(x, y);
          }
          ctx.stroke();
          ctx.globalAlpha *= 0.18;
          ctx.fill();
          break;
        }
        case "arc": {
          // 음파 — 입에서 앞으로 퍼지는 반원
          const r = s * (0.06 + t * 0.5);
          const base = p.dir > 0 ? 0 : Math.PI;
          ctx.lineWidth = Math.max(1.5, s / 55);
          ctx.beginPath();
          ctx.arc(p.x, p.y, r, base - 0.6, base + 0.6);
          ctx.stroke();
          break;
        }
        case "arrow": {
          // 능력치가 오르면 위로, 상대를 깎으면 아래로 — 원작 화면의 화살표 그대로
          const w = s * 0.06;
          const d = p.up ? -1 : 1;
          ctx.lineWidth = Math.max(2, s / 40);
          ctx.lineCap = ctx.lineJoin = "round";
          for (const off of [0, w * 0.9]) {
            ctx.beginPath();
            ctx.moveTo(p.x - w, p.y - d * off - d * w * 0.1);
            ctx.lineTo(p.x, p.y - d * off + d * w * 0.6);
            ctx.lineTo(p.x + w, p.y - d * off - d * w * 0.1);
            ctx.stroke();
          }
          break;
        }
        case "crack": {
          // 땅이 갈라진다. 프레임마다 같은 모양이어야 해서 seed 로 꺾는다
          let x = p.x - s * 0.45;
          let y = p.y;
          let k = p.seed;
          const end = p.x - s * 0.45 + s * 0.9 * Math.min(1, t * 3);
          ctx.lineWidth = Math.max(1.5, s / 60);
          ctx.shadowBlur = 0;
          ctx.beginPath();
          ctx.moveTo(x, y);
          while (x < end) {
            k = (k * 9301 + 49297) % 233280;
            x += s * 0.06;
            y = p.y + (k / 233280 - 0.5) * s * 0.07;
            ctx.lineTo(x, y);
          }
          ctx.stroke();
          break;
        }
        case "rock": {
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          ctx.fillRect(-p.r, -p.r * 0.8, p.r * 2, p.r * 1.6);
          ctx.restore();
          break;
        }
        case "beam": {
          // 몸에서 창 끝까지 뻗는 광선. 바깥은 타입 색, 안쪽은 흰 심지
          const env = Math.sin(Math.PI * Math.min(1, t * 1.1));
          const th = s * 0.13 * (p.sc || 1) * env * (0.9 + 0.1 * Math.sin(now / 25));
          const x0 = p.x;
          const len = ((p.dir > 0 ? s : 0) - x0) * Math.min(1, t * 4);
          const left = Math.min(x0, x0 + len);
          ctx.fillRect(left, p.y - th / 2, Math.abs(len), th);
          ctx.beginPath();
          ctx.arc(x0, p.y, th * 0.7, 0, Math.PI * 2);
          ctx.fill();
          ctx.shadowBlur = 0;
          ctx.fillStyle = "#ffffff";
          ctx.fillRect(left, p.y - th * 0.18, Math.abs(len), th * 0.36);
          break;
        }
        case "orb": {
          // 앞에서 모였다가 날아간다
          const charge = Math.min(1, t / 0.35);
          const fly = Math.max(0, (t - 0.35) / 0.45);
          const r = s * 0.11 * (p.sc || 1) * (0.3 + 0.7 * charge) * (1 + 0.08 * Math.sin(now / 40));
          const x = p.x + p.dir * fly * s * 0.6;
          if (fly > 0) {
            ctx.globalAlpha = a * 0.35;
            ctx.beginPath();
            ctx.arc(x - p.dir * r * 1.2, p.y, r * 0.8, 0, Math.PI * 2);
            ctx.fill();
            ctx.globalAlpha = a;
          }
          ctx.beginPath();
          ctx.arc(x, p.y, r, 0, Math.PI * 2);
          ctx.fill();
          ctx.shadowBlur = 0;
          ctx.fillStyle = "rgba(255,255,255,.75)";
          ctx.beginPath();
          ctx.arc(x - r * 0.3, p.y - r * 0.3, r * 0.35, 0, Math.PI * 2);
          ctx.fill();
          break;
        }
        case "star": {
          // 맞은 자리의 별 모양 충격. 확 커졌다가 사라진다
          const n = p.pts || 8;
          const R = s * 0.17 * (p.sc || 1) * (0.5 + Math.min(1, t * 3) * 0.6);
          ctx.beginPath();
          for (let i = 0; i <= n * 2; i++) {
            const ang = (i * Math.PI) / n - Math.PI / 2;
            const rr = i % 2 ? R * 0.45 : R;
            const x = p.x + Math.cos(ang) * rr;
            const y = p.y + Math.sin(ang) * rr;
            if (i) ctx.lineTo(x, y);
            else ctx.moveTo(x, y);
          }
          ctx.closePath();
          ctx.fillStyle = "#ffffff";
          ctx.fill();
          ctx.lineWidth = Math.max(1.5, s / 60);
          ctx.strokeStyle = p.c;
          ctx.stroke();
          break;
        }
        case "speed": {
          // 앞으로 내지르는 속도선
          const len = s * (p.thick ? 0.45 : 0.3) * Math.min(1, t * 3);
          const x0 = p.x + p.dir * s * 0.05 + p.dir * t * s * 0.3;
          ctx.lineWidth = Math.max(1.2, s / (p.thick ? 45 : 80));
          ctx.lineCap = "round";
          ctx.beginPath();
          ctx.moveTo(x0, p.y);
          ctx.lineTo(x0 + p.dir * len, p.y);
          ctx.stroke();
          break;
        }
        case "swoosh": {
          // 발차기 궤적 — 아래에서 앞으로 휘두르는 호
          const sweep = Math.min(1, t / 0.5);
          const base = Math.PI / 2; // 발밑에서 시작
          const from = base;
          const to = base - p.dir * Math.PI * 0.9 * sweep;
          ctx.lineWidth = Math.max(3, s / 22) * (1 - t * 0.6);
          ctx.lineCap = "round";
          ctx.beginPath();
          ctx.arc(p.x, p.y - s * 0.1, s * 0.2, Math.min(from, to), Math.max(from, to));
          ctx.stroke();
          break;
        }
        case "bind": {
          const rx = s * (0.46 - 0.12 * Math.min(1, t * 2.5));
          ctx.lineWidth = Math.max(2, s / 38);
          ctx.setLineDash([s * 0.06, s * 0.03]);
          ctx.lineDashOffset = -now / 20 - p.ph * 10;
          ctx.beginPath();
          ctx.ellipse(p.x, p.y, rx, rx * 0.28, 0, 0, Math.PI * 2);
          ctx.stroke();
          ctx.setLineDash([]);
          break;
        }
        case "slash": {
          // 대각선으로 그어지는 베인 자국. 겉은 타입 색, 속은 흰 줄
          const q = Math.min(1, t / 0.3);
          const L = s * 0.34 * (p.sc || 1);
          const x0 = p.x - p.dir * L * 0.5;
          const y0 = p.y - L * 0.35;
          ctx.lineCap = "round";
          ctx.lineWidth = Math.max(2, s / 30);
          ctx.beginPath();
          ctx.moveTo(x0, y0);
          ctx.lineTo(x0 + p.dir * L * q, y0 + L * 0.7 * q);
          ctx.stroke();
          ctx.strokeStyle = "#ffffff";
          ctx.lineWidth = Math.max(1, s / 90);
          ctx.stroke();
          break;
        }
      }
    }

    /** 창 전체를 흔든다. 지진·대폭발, 그리고 위력 100 이상 */
    function shake(kind) {
      root.classList.remove("shake", "quake");
      void root.offsetWidth;
      root.classList.add(kind);
      setTimeout(() => root.classList.remove(kind), kind === "quake" ? 1100 : 500);
    }

    /* ---------------- 🎬 애니풍 컷 — 펫 뒤의 바탕 ----------------
       애니메이션의 기술 장면처럼: 타입 색 바탕, 물리는 맞는 자리로 모이는 집중선, 특수는 비스듬히 흐르는
       속도선과 몸에서 앞으로 휘어 나가는 기운의 띠. 창이 네모라 가장자리는 둥글게 흐려 바탕화면에 녹인다 */
    function hexA(c, a) {
      const m = /^#([0-9a-f]{6})$/i.exec(c || "");
      const n = m ? parseInt(m[1], 16) : 0xffffff;
      return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${Math.max(0, Math.min(1, a)).toFixed(3)})`;
    }
    const hash = (i, seed) => { const x = Math.sin(i * 12.9898 + seed * 78.233) * 43758.5453; return x - Math.floor(x); };

    function drawCut(now) {
      if (!bctx) return;
      bctx.clearRect(0, 0, size, size);
      if (!cut) return;
      const el = now - cut.born, t = el / cut.life;
      if (t >= 1) { cut = null; return; }
      if (t < 0) return;
      const s = size, u = s / 128, dir = cut.dir;
      const env = Math.pow(Math.sin(Math.PI * t), 0.6);
      const cx = s / 2, cy = s * 0.58;
      bctx.save();
      // 바탕 — 가운데는 밝은 타입 색, 바깥은 짙은 타입 색
      const g = bctx.createRadialGradient(cx, cy, 0, cx, cy, s * 0.75);
      g.addColorStop(0, hexA(cut.c[1] || cut.c[0], 0.6 * env));
      g.addColorStop(0.55, hexA(cut.tag, 0.5 * env));
      g.addColorStop(1, hexA(cut.tag, 0.15 * env));
      bctx.fillStyle = g;
      bctx.fillRect(0, 0, s, s);
      bctx.lineCap = "round";
      if (cut.cls === "physical" && !cut.dash) {
        // 집중선 — 60ms 마다 새로 그어 번쩍이게
        const sd = cut.seed + Math.floor(el / 60);
        const fx0 = cx + dir * s * 0.2, fy0 = s * 0.6;
        for (let i = 0; i < 30; i++) {
          const a = (i / 30) * Math.PI * 2 + hash(i, sd) * 0.2;
          const r0 = s * (0.2 + hash(i + 50, sd) * 0.16), r1 = s * 0.9;
          bctx.strokeStyle = hexA(i % 3 ? "#ffffff" : cut.c[1] || cut.c[0], 0.75 * env);
          bctx.lineWidth = (0.6 + hash(i + 90, sd) * 2.2) * u;
          bctx.beginPath();
          bctx.moveTo(fx0 + Math.cos(a) * r1, fy0 + Math.sin(a) * r1);
          bctx.lineTo(fx0 + Math.cos(a) * r0, fy0 + Math.sin(a) * r0);
          bctx.stroke();
        }
      } else if (cut.cls === "special" || cut.dash) {
        // 속도선 — 비스듬히(돌진 기술은 가로로), 공격 반대쪽으로 흐른다
        const th = cut.dash ? 0 : -dir * 0.42, cs = Math.cos(th), sn = Math.sin(th);
        for (let i = 0; i < 26; i++) {
          const L = s * (0.25 + hash(i, cut.seed) * 0.5);
          const sp = (0.8 + hash(i + 7, cut.seed) * 1.4) * u;
          const span = s * 2.2;
          let x = (hash(i + 3, cut.seed) * span - dir * el * sp) % span;
          if (x < 0) x += span;
          x -= s * 0.6;
          const y = hash(i + 11, cut.seed) * s * 1.4 - s * 0.2;
          bctx.strokeStyle = hexA(i % 4 ? "#ffffff" : cut.c[1] || cut.c[0], (0.35 + hash(i + 13, cut.seed) * 0.5) * env);
          bctx.lineWidth = (0.6 + hash(i + 17, cut.seed) * 2.6) * u;
          bctx.beginPath();
          bctx.moveTo(x, y);
          bctx.lineTo(x - dir * cs * L, y - sn * L * dir);
          bctx.stroke();
        }
        if (cut.stream) drawStream(el, t, env);
      }
      // 가장자리 — 둥글게 사라진다
      bctx.globalCompositeOperation = "destination-in";
      const m = bctx.createRadialGradient(s / 2, s / 2, s * 0.14, s / 2, s / 2, s * 0.5); // 창 가운데 기준 — 가장자리에 닿기 전에 사라진다
      m.addColorStop(0, "rgba(0,0,0,1)");
      m.addColorStop(1, "rgba(0,0,0,0)");
      bctx.fillStyle = m;
      bctx.fillRect(0, 0, s, s);
      bctx.restore();
      feather(bctx);
    }

    /** 기운의 띠 — 몸 뒤 아래에서 앞 위로 휘어 나간다. 띠를 따라 타입 입자가 흐른다 */
    function drawStream(el, t, env) {
      const s = size, dir = cut.dir;
      const P0 = { x: s / 2 - dir * s * 0.55, y: s * 0.98 };
      const P1 = { x: s / 2 - dir * s * 0.02, y: s * 0.18 };
      const P2 = { x: s / 2 + dir * s * 0.7, y: s * 0.34 };
      const at = (q) => ({ x: (1 - q) * (1 - q) * P0.x + 2 * (1 - q) * q * P1.x + q * q * P2.x, y: (1 - q) * (1 - q) * P0.y + 2 * (1 - q) * q * P1.y + q * q * P2.y });
      const head = Math.min(1, t * 2.4), tail = Math.max(0, head - 0.85);
      const pts = [];
      for (let q = tail; q <= head + 1e-6; q += 0.04) pts.push(at(q));
      if (pts.length < 2) return;
      const line = (w, col) => {
        bctx.strokeStyle = col;
        bctx.lineWidth = w;
        bctx.beginPath();
        bctx.moveTo(pts[0].x, pts[0].y);
        for (const p of pts) bctx.lineTo(p.x, p.y);
        bctx.stroke();
      };
      const W = s * 0.24 * env;
      line(W, hexA(cut.c[0], 0.5 * env));
      line(W * 0.5, hexA(cut.c[1] || cut.c[0], 0.75 * env));
      line(W * 0.14, hexA("#ffffff", 0.9 * env));
      // 띠를 타고 흐르는 입자(Kenney 그림)
      const list = KS[cut.type];
      if (!list) return;
      for (let k = 0; k < 12; k++) {
        const q = tail + ((k / 12 + el / 700) % 1) * (head - tail);
        const p = at(q);
        const off = (hash(k, cut.seed) - 0.5) * W * 1.3;
        const cv = tinted(list[k % list.length], cut.c[k % cut.c.length]);
        if (!cv) continue;
        const z = s * (0.07 + hash(k + 5, cut.seed) * 0.06);
        bctx.globalAlpha = env;
        bctx.save();
        bctx.translate(p.x + off * 0.5, p.y + off);
        bctx.rotate(el / 200 + k);
        bctx.drawImage(cv, -z / 2, -z / 2, z, z);
        bctx.restore();
      }
      bctx.globalAlpha = 1;
    }

    function step(now) {
      ctx.clearRect(0, 0, size, size);
      drawCut(now);
      const alive = [];
      for (const p of parts) {
        if (now < p.born) { alive.push(p); continue; }
        const t = (now - p.born) / (p.life * LIFE_K);
        if (t >= 1) continue;
        p.x += p.vx || 0;
        p.y += p.vy || 0;
        // 쏟아지는 것(rain)은 처음부터 떨어지는 속도로 시작한다. 중력을 더하면 너무 빨라진다
        if ((p.k === "drop" || p.k === "shard") && !p.fall) p.vy += 0.12 * (size / 128); // 떨어진다
        if (p.k === "dust") { p.vx *= 0.94; p.vy *= 0.96; }
        if (p.k === "leaf") { p.vy += Math.sin(now / 120 + p.ph) * 0.08; }
        if (p.rot != null) p.rot += p.vr || 0;
        draw(p, t, now);
        alive.push(p);
      }
      ctx.globalAlpha = 1;
      feather(ctx);
      parts = alive;
      if (parts.length || now < endAt) raf = requestAnimationFrame(step);
      else { raf = 0; ctx.clearRect(0, 0, size, size); if (bctx) bctx.clearRect(0, 0, size, size); cut = null; }
    }

    /* ---------------- 몸 ---------------- */

    const BODY = { physical: "mv-lunge", special: "mv-charge", status: "mv-pulse" };
    const BODY_OF = { lunge: "mv-lunge", charge: "mv-charge", pulse: "mv-pulse", clone: "mv-clone", sleep: "mv-sleep" };

    function moveBody(el, cls, dir, glow) {
      if (!el) return;
      el.style.setProperty("--dir", dir);
      el.style.setProperty("--glow", glow);
      const name = BODY_OF[cls] || BODY[cls] || BODY.status;
      for (const c of Object.values(BODY_OF)) el.classList.remove(c);
      void el.offsetWidth; // 같은 연출을 연달아 걸면 다시 시작하도록
      el.classList.add(name);
      setTimeout(() => el.classList.remove(name), DURATION);
    }

    /**
     * 기술 하나를 쓴다.
     *
     *   move  { name, typeKey, damageClass }  — profile.movesOf 가 주는 그대로
     *   opts  { body: 움직일 요소, dir: -1(왼쪽) | 1(오른쪽), isNew, force }
     *
     * 이미 쓰는 중이면 무시한다. 겹치면 입자가 두 배가 되어 지저분하다.
     * 결투는 예외(force) — 턴이 빨리 돌아오면 다음 기술이 씹힌다. 정해진 순서대로 다 보여야 한다.
     */
    function play(move, opts = {}) {
      if (!move || (playing && !opts.force)) return false;
      ensure();
      resize();
      playing = true;
      setTimeout(() => (playing = false), DURATION);

      const fx = FX[move.typeKey] || DEFAULT_FX;
      const cls = move.damageClass || "status";
      const dir = opts.dir || -1;
      const sig = SIGS.find((x) => x.re.test(move.name)) || null;
      const scale = scaleOf(move.power);

      tag.textContent = (opts.isNew ? "NEW · " : "") + move.name;
      tag.style.background = TAG[move.typeKey] || TAG.normal;
      tag.style.fontSize = Math.max(11, Math.round(size * 0.1)) + "px";
      tag.classList.remove("on");
      void tag.offsetWidth;
      tag.classList.add("on");

      // 움직임 줄이기를 켠 사람에게는 이름만 보여 준다
      if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return true;

      moveBody(opts.body, (sig && sig.body) || cls, dir, TAG[move.typeKey] || TAG.normal);
      if ((move.power || 0) >= 100 && !(sig && sig.k === "quake")) setTimeout(() => shake("shake"), 260);
      // 돌진은 부딪히는 순간에, 특수는 기를 다 모은 순간에 터져야 한다.
      // 처음부터 터지면 맞기 전에 터진다. 몸 연출(pet.html)의 정점과 맞춘 값이다
      setTimeout(() => {
        // 전용 모양이 있으면 타입 입자는 거들기만 한다. 둘 다 세게 뿌리면 무슨 모양인지 안 보인다
        const amount = sig ? (sig.solo ? 0 : 0.5) : 1;
        // 🎬 기술 이름에 맞춘 장면 — replace 면 선 연출 · 도트 탄을 빼고 이 장면이 주인공
        const an = ANIME.find((r) => r.re.test(move.name)) || null;
        const rep = an && an.replace;
        // 🎮 구슬 기술(섀도볼 · 오물폭탄)은 도트 탄이 선 구슬을 대신한다
        if (sig && !rep && !(sig.k === "orb" && cls === "special" && ROUND_SHOT[PX_SHOT[move.typeKey]])) {
          spawnSig(sig.k, fx, cls, dir, scale, 0);
          // 한 번으로 끝나는 모양(방벽·눈빛·노래·잠)은 다시 뿌리지 않는다
          if (REPEAT.has(sig.k)) spawnSig(sig.k, fx, cls, dir, scale, WAVE);
        }
        spawn(fx, cls, dir, 0, an ? Math.min(amount, 0.4) : amount, scale);
        spawn(fx, cls, dir, WAVE, an ? Math.min(amount, 0.4) : amount, scale);
        if (!rep) {
          spawnPx(move.typeKey, cls, dir, sig, 0);
          spawnPx(move.typeKey, cls, dir, sig, WAVE);
        }
        if (an) spawnAnime(an, fx, cls, dir, scale, move.typeKey);
        if (cls !== "status") {
          cut = {
            born: performance.now() - 80, life: cls === "physical" ? 600 : 800, cls, dir, c: fx.c, type: move.typeKey,
            tag: TAG[move.typeKey] || TAG.normal, seed: Math.random() * 1000,
            stream: cls === "special" && !an && !(sig && sig.k === "beam"), // 빔은 광선이 이미 띠다 · 이름 장면이 있으면 그게 주인공
            dash: Boolean(an && an.k === "dash"),
          };
        }
        endAt = performance.now() + DURATION;
        if (!raf) raf = requestAnimationFrame(step);
      }, cls === "physical" ? 250 : cls === "special" ? 560 : 250);
      return true;
    }

    return { play };
  }

  /** 이름으로 어떤 전용 연출이 걸리는지. 점검용 */
  const sigOf = (name) => (SIGS.find((x) => x.re.test(name)) || {}).k || null;

  // 펫 창은 창 전체가 무대다. 결투 화면은 create(칸) 으로 따로 만든다
  const main = create(document.body);
  // fxOf — 타입의 입자 색(레이드 방 연출 raidfx.js 가 같은 색을 쓴다)
  window.ptbMoves = { play: main.play, create, sigOf, SIGS, DURATION, fxOf: (k) => FX[k] || DEFAULT_FX };
})();
