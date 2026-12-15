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
 * ── 깔기 도우미(HELPER) ──
 * 예전엔 설치 파일을 바로 띄우고 0.4초 뒤 앱을 껐다. 설치 파일이 아직 꺼지는 중인 앱을 보고 그만두면
 * 앱은 꺼진 채, 새 버전도 안 깔린 채 남았다(한 번 더 누르면 됐다). 이제는 숨은 PowerShell 도우미가
 * ① 앱(설치 폴더의 프로세스)이 다 꺼질 때까지 기다렸다가 ② 설치 파일을 돌리고 ③ 새 앱이 떴나 본다.
 * 안 떴으면 한 번 더 깔고, 그래도 안 되면 깔려 있는 앱을 다시 켠다 — 꺼진 채로 두지 않는다.
 * 경로는 환경 변수(PTB_*)로 넘긴다 — 한글 · 띄어쓰기가 있는 경로도 따옴표 걱정이 없다. 스크립트 파일(.ps1)이 아니라
 * -EncodedCommand 라 실행 정책과 상관없다. 한 일은 받은 폴더의 update.log 에 적는다.
 * PowerShell 을 detached 로 바로 띄우면 아무것도 안 하고 0 으로 끝나는 PC 가 있어 cmd 의 start 로 띄운다.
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

/**
 * 깔기 도우미 — PowerShell -Command 로 돈다(머리말). 환경 변수:
 *   PTB_PID 꺼질 앱 · PTB_DIR 설치 폴더 · PTB_SETUP 설치 파일 · PTB_EXE 다시 켤 앱 · PTB_LOG 기록
 */
const HELPER = [
  "$ErrorActionPreference = 'SilentlyContinue'",
  "function L($m) { Add-Content -LiteralPath $env:PTB_LOG -Value ((Get-Date -Format 'HH:mm:ss') + ' ' + $m) -Encoding UTF8 }",
  "$dir = $env:PTB_DIR.TrimEnd('\\') + '\\'",
  // 설치 폴더에서 도는 프로세스(앱 · 펫 · GPU …) — 설치 파일은 임시 폴더라 들지 않는다
  "function Mine { @(Get-CimInstance Win32_Process | Where-Object { $_.ExecutablePath -and $_.ExecutablePath.StartsWith($dir, [StringComparison]::OrdinalIgnoreCase) }) }",
  "L ('wait pid ' + $env:PTB_PID)",
  // ① 앱이 다 꺼질 때까지 — 10초가 지나도 남았으면 끈다, 20초까지
  "for ($i = 0; $i -lt 40 -and @(Mine).Count; $i++) { if ($i -eq 20) { L 'force stop'; Mine | ForEach-Object { Stop-Process -Id $_.ProcessId -Force } }; Start-Sleep -Milliseconds 500 }",
  "L ('left ' + @(Mine).Count)",
  // ② 깔고 ③ 새 앱이 떴나 — 안 떴으면 한 번 더
  "for ($t = 1; $t -le 2; $t++) {",
  "  L ('setup ' + $t)",
  "  $p = Start-Process -FilePath $env:PTB_SETUP -ArgumentList '/S', '--updated', '--force-run' -PassThru",
  "  if (-not $p) { L 'setup failed to start'; break }",
  "  $null = $p.Handle; $p.WaitForExit()",
  "  L ('exit ' + $p.ExitCode)",
  "  for ($i = 0; $p.ExitCode -eq 0 -and $i -lt 30 -and -not @(Mine).Count; $i++) { Start-Sleep -Milliseconds 500 }", // 실패로 끝났으면 기다릴 것 없다
  "  if (@(Mine).Count) { L 'running'; exit 0 }",
  "}",
  // 그래도 안 되면 깔려 있는 앱이라도 다시 켠다
  "L 'relaunch'",
  "Start-Process -FilePath $env:PTB_EXE",
].join("\n");

/**
 * 도우미를 띄울 것 — child_process.spawn(cmd, args, { env, windowsVerbatimArguments: true }) 에 그대로.
 * appPid · appExe 는 지금 앱, setupFile 은 받은 설치 파일, log 는 기록 파일(도우미가 뜨면 맨 먼저 적는다)
 */
function helperSpawn({ appPid, appExe, setupFile, log, env = process.env }) {
  const path = require("path");
  const root = env.SystemRoot || env.windir || "C:\\Windows";
  const ps = path.join(root, "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
  const enc = Buffer.from(HELPER, "utf16le").toString("base64"); // 따옴표 · 줄바꿈이 cmd 를 지나도 그대로
  return {
    cmd: path.join(root, "System32", "cmd.exe"),
    args: [`/d /c start "" /min "${ps}" -NoProfile -NonInteractive -WindowStyle Hidden -EncodedCommand ${enc}`],
    env: { ...env, PTB_PID: String(appPid), PTB_DIR: path.dirname(appExe), PTB_SETUP: setupFile, PTB_EXE: appExe, PTB_LOG: log },
  };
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

module.exports = { REPO, PAGE, DL, parse, newer, fromRelease, setupOf, safeUrl, latest, download, HELPER, helperSpawn };
