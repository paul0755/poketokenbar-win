"use strict";
/**
 * 새 버전 알림 — GitHub 의 "가장 최근 릴리스"를 보고 지금 버전보다 새것인지 본다.
 *
 * ── 원칙 ──
 * 설치 파일(.exe)이 붙은 릴리스만 친다. 태그만 올리고 아직 파일을 안 올렸을 때 알리면
 * 눌러도 받을 게 없다. 초안 · 사전 릴리스는 releases/latest 가 애초에 주지 않는다.
 *
 * ⬇ 업데이트 — 사람이 띠의 단추를 눌렀을 때만 받는다(저절로 받지 않는다).
 * 이 저장소 릴리스의 설치 파일만, 크기와 GitHub 가 적어 둔 SHA-256(digest)이 맞을 때만 연다.
 * 앱이 직접 받은 파일에는 "인터넷에서 받음" 표시(Zone.Identifier)가 없어 서명 없는 설치 파일도
 * "추가 정보 → 실행" 없이 돈다. 설치 파일을 조용히(/S) 돌리고 앱을 끄면, 다 깔고 앱을 다시 켠다(--force-run).
 * 받지 못하면 예전처럼 릴리스 페이지를 연다.
 *
 * 네트워크는 하루 몇 번뿐이다(켤 때 · 6시간마다 · 절전에서 깰 때 · 직접 누를 때). 토큰 기록 같은 건 아무것도 보내지 않는다.
 */
const REPO = "paul0755/poketokenbar-win";
const API = `https://api.github.com/repos/${REPO}/releases/latest`;
const PAGE = `https://github.com/${REPO}/releases/`; // 이 주소 아래만 연다
const DL = `https://github.com/${REPO}/releases/download/`; // 설치 파일은 이 주소 아래만 받는다
const MAX_BYTES = 400 * 1024 * 1024; // 설치 파일이 이보다 크면 뭔가 잘못됐다

/** "v0.14.3" · "0.14.3" → [0, 14, 3]. 못 읽으면 null */
function parse(v) {
  const m = /^v?(\d+)\.(\d+)\.(\d+)/.exec(String(v || "").trim());
  return m ? m.slice(1).map(Number) : null;
}

/** a 가 b 보다 새 버전인가 */
function newer(a, b) {
  const x = parse(a), y = parse(b);
  if (!x || !y) return false;
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i];
  return false;
}

/** GitHub 응답 → { version, url, name } · 받을 게 없으면 null */
function fromRelease(r) {
  if (!r || r.draft || r.prerelease) return null;
  const v = parse(r.tag_name);
  if (!v) return null;
  const exes = (r.assets || []).filter((a) => a && /\.exe$/i.test(a.name) && a.state !== "uploading");
  if (!exes.length) return null;
  const url = typeof r.html_url === "string" && r.html_url.startsWith(PAGE) ? r.html_url : PAGE + "latest";
  return { version: v.join("."), url, name: String(r.name || "").slice(0, 80), setup: setupOf(exes) };
}

/** 받아서 깔 설치 파일 — 이 저장소 주소 · 이름이 Setup · 크기를 아는 것만. 없으면 null(띠는 페이지를 연다) */
function setupOf(exes) {
  const a = exes.find((x) => /setup/i.test(x.name)) || exes[0];
  const dl = a && a.browser_download_url;
  if (typeof dl !== "string" || !dl.startsWith(DL)) return null;
  const size = Number(a.size);
  if (!Number.isInteger(size) || size <= 0 || size > MAX_BYTES) return null;
  const name = String(a.name);
  if (!/^[\w.\-]+\.exe$/i.test(name)) return null; // 파일 이름으로 쓴다 — 경로 문자가 끼면 안 된다
  const m = /^sha256:([0-9a-f]{64})$/i.exec(String(a.digest || ""));
  return { url: dl, name, size, sha256: m ? m[1].toLowerCase() : null };
}

/**
 * 설치 파일을 dir 에 받는다. 크기 · SHA-256 이 맞아야 끝난다(틀리면 지우고 던진다).
 * onPct(0~100) — 받는 만큼. 60초 동안 한 바이트도 안 오면 멈춘다.
 */
async function download(setup, dir, onPct = () => {}) {
  const fs = require("fs"), path = require("path"), crypto = require("crypto");
  if (!setup || typeof setup.url !== "string" || !setup.url.startsWith(DL)) throw new Error("받을 수 없는 주소입니다");
  fs.rmSync(dir, { recursive: true, force: true }); // 예전에 받다 만 것 · 깔고 남은 것
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, setup.name);
  const part = file + ".part";
  const ac = new AbortController();
  let idle = setTimeout(() => ac.abort(), 60_000);
  const poke = () => { clearTimeout(idle); idle = setTimeout(() => ac.abort(), 60_000); };
  const hash = crypto.createHash("sha256");
  let got = 0;
  let out = null;
  try {
    const res = await fetch(setup.url, { headers: { "User-Agent": "PokeTokenBar-updater" }, redirect: "follow", signal: ac.signal });
    if (!res.ok || !res.body) throw new Error(`받지 못했습니다 (HTTP ${res.status})`);
    out = fs.createWriteStream(part);
    let last = -1;
    for await (const chunk of res.body) {
      poke();
      got += chunk.length;
      if (got > setup.size) throw new Error("파일 크기가 맞지 않습니다");
      hash.update(chunk);
      if (!out.write(chunk)) await new Promise((r) => out.once("drain", r));
      const pct = Math.floor((got / setup.size) * 100);
      if (pct !== last) onPct((last = pct));
    }
    await new Promise((r, j) => out.end((e) => (e ? j(e) : r())));
    out = null;
    if (got !== setup.size) throw new Error("파일 크기가 맞지 않습니다");
    if (setup.sha256 && hash.digest("hex") !== setup.sha256) throw new Error("파일 검사(SHA-256)가 맞지 않습니다");
    fs.renameSync(part, file);
    return file;
  } catch (e) {
    if (out) out.destroy();
    try { fs.rmSync(part, { force: true }); } catch {}
    if (ac.signal.aborted || /terminated|ECONNRESET|socket|other side closed/i.test(e.message)) throw new Error("받는 중 연결이 끊겼습니다");
    if (/fetch failed|ENOTFOUND|EAI_AGAIN|ECONNREFUSED/i.test(e.message)) throw new Error("인터넷에 연결하지 못했습니다");
    throw e;
  } finally {
    clearTimeout(idle);
  }
}

/** 열어도 되는 주소인가 — 이 저장소의 릴리스 페이지만 */
const safeUrl = (u) => typeof u === "string" && u.startsWith(PAGE);

/**
 * 가장 최근 릴리스. 받을 게 없으면 null, 묻지 못했으면 false(조용히 — 다음에 다시 본다).
 * 둘을 나누는 건 "지금 확인"을 눌렀을 때 "최신입니다"와 "확인하지 못했습니다"를 가리려고.
 */
async function latest(current, timeoutMs = 10_000) {
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), timeoutMs);
  try {
    const res = await fetch(API, {
      headers: { Accept: "application/vnd.github+json", "User-Agent": `PokeTokenBar/${current}` },
      signal: ac.signal,
    });
    if (!res.ok) return res.status === 404 ? null : false; // 404 — 릴리스가 하나도 없다
    return fromRelease(await res.json());
  } catch {
    return false;
  } finally {
    clearTimeout(t);
  }
}

module.exports = { REPO, PAGE, DL, parse, newer, fromRelease, setupOf, safeUrl, latest, download };
