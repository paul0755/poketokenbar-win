/**
 * 💞 커플 — 두 사람이 서로의 방을 보고 친선 결투를 하는 짝. 커플 코드 하나에 Durable Object 하나.
 *
 * 길드처럼 저장한다(상대가 꺼져 있어도 방을 구경하고 결투할 수 있어야 해서). 저장하는 건 앱이 올린
 * "방 사진"(guild.js cleanSnap) 뿐이고, 토큰 합계(usage)는 받지 않는다.
 * 길드와 달리 **두 사람만** 볼 수 있다 — 보기(view)도 열쇠를 내야 한다.
 *
 * 💞 커플 가구(deco.json couple — 22 · 100 · 200 · 365일째에 생긴다)는 맺은 날(since)로 본다. 아직 날이 안 된 것은 방 사진에서 뺀다
 * (앱은 내 PC 날짜로 세니 하루 넉넉히). 길드 방에는 그대로 실린다 — 길드는 커플을 모른다
 *
 * ── 계정 없이 ── 길드와 같다. 들어올 때 서버가 번호(memberId)와 열쇠(key)를 주고, 서버는 열쇠의 해시만 갖는다.
 *
 * ── 흐름 ──
 *   만들기(초대)  → 코드가 WAIT_DAYS 동안 상대를 기다린다. 지나면 지운다(alarm)
 *   받아 주기     → 두 번째 자리가 차면 그때부터 날을 센다(since)
 *   헤어지기      → 어느 쪽이든. 두 사람 칸을 바로 지우고 "끝남"만 ENDED_DAYS 동안 남긴다 —
 *                   상대 앱이 다음에 볼 때 "커플이 풀렸습니다"를 알 수 있게. 그 뒤 모두 지운다
 *   기다리는 중에 만든 사람이 헤어지기 = 초대 취소 — 바로 모두 지운다
 *
 * ── 주소 (index.js 가 넘겨준다) ──
 *   POST /couple                    만들기     { member, walletKey? }            → { code, memberId, key }
 *   POST /couple/ABCD2345/accept    받아 주기  { member, walletKey? }            → { code, memberId, key, since }
 *   POST /couple/ABCD2345/view      보기       { memberId, key }                 → { since, created, members[] }
 *   POST /couple/ABCD2345/update    내 방 올리기 { memberId, key, member, walletKey? }
 *   POST /couple/ABCD2345/leave     헤어지기 · 초대 취소 { memberId, key }
 */
import { cleanSnap, walletOf, checkDeco } from "./guild.js";
import DECO from "../../src/main/deco.json" with { type: "json" };

const DAY_MS = 86_400_000;
const WAIT_DAYS = 7;
const ENDED_DAYS = 30;
const UPDATE_GAP_MS = 15_000;

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json; charset=utf-8" } });
const fail = (reason, status = 400, extra = {}) => json({ ok: false, reason, ...extra }, status);
const str = (v, n) => String(v ?? "").replace(/[\u0000-\u001f]/g, "").trim().slice(0, n);

async function sha256(s) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
const randomHex = (n) => [...crypto.getRandomValues(new Uint8Array(n))].map((b) => b.toString(16).padStart(2, "0")).join("");

const COUPLE_DAYS = new Map((DECO.couple || []).map((d) => [d.id, d.days]));

/** 방 사진 — 토큰 합계 · 레이드 후보는 커플에게 필요 없다. since: 맺은 때(아직이면 null) */
async function snapOf(env, member, walletKey, since = null) {
  const snap = cleanSnap(member);
  if (!snap) return null;
  checkDeco(snap, await walletOf(env, snap, walletKey)); // 코인 꾸미기는 산 사람 방에만
  // 💞 커플 가구 — 맺은 날을 1일째로, 하루 넉넉히
  const day = since ? Math.floor((Date.now() - since) / DAY_MS) + 2 : 0;
  snap.furni = snap.furni.filter((id) => !COUPLE_DAYS.has(id) || day >= COUPLE_DAYS.get(id));
  return { ...snap, usage: null, bench: [], walletId: "" };
}

export class Couple {
  constructor(state, env) {
    this.state = state;
    this.store = state.storage;
    this.env = env;
  }

  async members() {
    const all = await this.store.list({ prefix: "m:" });
    return [...all.values()].sort((a, b) => a.joined - b.joined);
  }

  async who(body) {
    const id = str(body.memberId, 40);
    if (!id || typeof body.key !== "string") return null;
    const m = await this.store.get("m:" + id);
    return m && m.keyHash === (await sha256(body.key)) ? m : null;
  }

  async add(snap) {
    const id = "c" + randomHex(6);
    const key = randomHex(16);
    const now = Date.now();
    await this.store.put("m:" + id, { id, keyHash: await sha256(key), snap, joined: now, updated: now });
    return { memberId: id, key };
  }

  /** 기다리다 지난 초대 · 끝나고 오래된 커플은 지운다 */
  async alarm() {
    const meta = await this.store.get("meta");
    if (!meta) return this.store.deleteAll();
    const now = Date.now();
    if ((meta.ended && now - meta.ended >= ENDED_DAYS * DAY_MS) || (!meta.since && !meta.ended && now - meta.created >= WAIT_DAYS * DAY_MS)) {
      await this.store.deleteAll();
    }
  }

  /** 지금 쓸 수 있는 커플인가 — 아니면 앱에 보낼 실패 응답 */
  gone(meta) {
    if (!meta) return fail("없는 커플 코드입니다. 코드를 확인해 주세요", 404);
    if (meta.ended) return fail("커플이 풀렸습니다", 410, { ended: meta.ended });
    if (!meta.since && Date.now() - meta.created >= WAIT_DAYS * DAY_MS) return fail("기다리는 시간이 지난 코드입니다. 새 코드를 받아 주세요", 404);
    return null;
  }

  async fetch(request) {
    const action = new URL(request.url).pathname.slice(1);
    let body;
    try {
      body = await request.json();
    } catch {
      return fail("잘못된 요청입니다");
    }
    let meta = await this.store.get("meta");

    if (action === "create") {
      if (meta) return fail("이미 있는 코드", 409); // index.js 가 다른 코드로 다시 시도한다
      const snap = await snapOf(this.env, body.member, body.walletKey);
      if (!snap) return fail("트레이너 이름이 없습니다");
      const me = await this.add(snap);
      meta = { code: str(body.code, 8), created: Date.now(), since: null, ended: null };
      await this.store.put("meta", meta);
      await this.store.setAlarm(meta.created + WAIT_DAYS * DAY_MS + 60_000);
      return json({ ok: true, code: meta.code, ...me, created: meta.created });
    }

    const bad = this.gone(meta);
    if (bad) return bad;

    if (action === "accept") {
      if (meta.since || (await this.members()).length >= 2) return fail("이미 커플이 맺어진 코드입니다", 409);
      const snap = await snapOf(this.env, body.member, body.walletKey);
      if (!snap) return fail("트레이너 이름이 없습니다");
      const me = await this.add(snap);
      meta.since = Date.now();
      await this.store.put("meta", meta);
      await this.store.deleteAlarm();
      const [first] = await this.members();
      return json({ ok: true, code: meta.code, ...me, since: meta.since, partner: first ? first.snap.trainer : "" });
    }

    const me = await this.who(body);
    if (!me) return fail("커플 열쇠가 맞지 않습니다. 이미 풀렸을 수 있습니다", 403);

    if (action === "view") {
      const list = await this.members();
      return json({
        ok: true,
        code: meta.code,
        created: meta.created,
        since: meta.since,
        members: list.map((m) => ({ id: m.id, me: m.id === me.id, snap: m.snap, joined: m.joined, updated: m.updated })),
        now: Date.now(),
      });
    }

    if (action === "update") {
      if (Date.now() - me.updated < UPDATE_GAP_MS) return fail("잠시 뒤에 다시 올려 주세요", 429);
      const snap = await snapOf(this.env, body.member, body.walletKey, meta.since);
      if (!snap) return fail("트레이너 이름이 없습니다");
      await this.store.put("m:" + me.id, { ...me, snap, updated: Date.now() });
      return json({ ok: true });
    }

    if (action === "leave") {
      if (!meta.since) {
        await this.store.deleteAll(); // 아직 아무도 받지 않았다 — 초대 취소
        return json({ ok: true, cancelled: true });
      }
      for (const m of await this.members()) await this.store.delete("m:" + m.id);
      meta.ended = Date.now();
      await this.store.put("meta", meta);
      await this.store.setAlarm(meta.ended + ENDED_DAYS * DAY_MS + 60_000);
      return json({ ok: true });
    }

    return fail("잘못된 요청입니다", 404);
  }
}

const ALPHA = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // 헷갈리는 0·O·1·I 는 뺐다(길드 코드와 같은 글자)
const newCode = () => [...crypto.getRandomValues(new Uint8Array(8))].map((b) => ALPHA[b % ALPHA.length]).join("");

export async function coupleRoute(request, env, code, action) {
  const len = Number(request.headers.get("content-length") || 0);
  if (len > 16_384) return fail("요청이 너무 큽니다", 413);
  if (request.method !== "POST") return fail("POST 로 보내 주세요", 405);
  const stub = (c) => env.COUPLES.get(env.COUPLES.idFromName(c));
  if (!code) {
    const body = await request.json().catch(() => null);
    if (!body) return fail("잘못된 요청입니다");
    for (let i = 0; i < 5; i++) {
      const c = newCode();
      const res = await stub(c).fetch("https://couple/create", { method: "POST", body: JSON.stringify({ ...body, code: c }) });
      if (res.status !== 409) return res;
    }
    return fail("코드를 만들지 못했습니다. 다시 시도해 주세요", 503);
  }
  if (!action) return fail("잘못된 요청입니다", 405);
  return stub(code).fetch("https://couple/" + action, { method: "POST", body: await request.text() });
}
