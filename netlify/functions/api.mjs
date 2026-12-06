import { getStore } from "@netlify/blobs";
const S = () => getStore("ujian");
const rd = async (k, d = []) => (await S().get(k, { type: "json" })) ?? d;
const J = (d, s = 200) => new Response(JSON.stringify(d), { status: s, headers: { "content-type": "application/json" } });
export const config = { path: "/api" };

export default async (req) => {
  const b = await req.json().catch(() => ({})), A = b.a, s = S(), now = Date.now();
  const admin = b.pass === (Netlify.env.get("ADMIN_PASS") || "admin123");
  if (A === "login") return J({ ok: admin });
  if (["load", "save", "pdf"].includes(A)) {
    if (!admin) return J({ e: "Password admin salah" }, 401);
    if (A === "load") {
      const { blobs } = await s.list({ prefix: "att:" });
      const att = await Promise.all(blobs.map((x) => s.get(x.key, { type: "json" })));
      return J({ students: await rd("students"), bank: await rd("bank"), exams: await rd("exams"), att });
    }
    if (A === "save") {
      if (!["students", "bank", "exams"].includes(b.k)) return J({ e: "Koleksi tidak valid" }, 400);
      await s.setJSON(b.k, b.v); return J({ ok: 1 });
    }
    await s.set("pdf:" + b.id, b.data); return J({ ok: 1 });
  }
  // ---- siswa ----
  const st = (await rd("students")).find((x) => String(x.nis) === String(b.nis) && String(x.pass) === String(b.pw));
  if (!st) return J({ e: "NIS atau password salah" }, 401);
  const exams = await rd("exams");
  if (A === "start") {
    const ex = exams.find((e) => String(e.token).toUpperCase() === String(b.token).toUpperCase().trim());
    if (!ex) return J({ e: "Token ujian tidak ditemukan" }, 400);
    if (now < ex.start) return J({ e: "Ujian belum dimulai" }, 400);
    if (now > ex.end) return J({ e: "Ujian sudah berakhir" }, 400);
    const k = `att:${ex.id}:${st.nis}`;
    let at = await s.get(k, { type: "json" });
    if (at?.done) return J({ e: "Kamu sudah menyelesaikan ujian ini" }, 400);
    if (!at) at = { ex: ex.id, nis: st.nis, nama: st.nama, kelas: st.kelas, t0: now, ans: {}, log: [], done: false };
    at.last = now; await s.setJSON(k, at);
    const qs = ex.mode === "pdf" ? [] : (await rd("bank")).filter((q) => !ex.cat || q.cat === ex.cat).map(({ key, ...q }) => q);
    const pdf = ex.mode !== "teks" && ex.pdfKey ? await s.get("pdf:" + ex.id) : null;
    return J({ ex: { id: ex.id, judul: ex.judul, acak: ex.acak, pdfKey: ex.mode === "teks" ? 0 : ex.pdfKey.length }, qs, pdf, at, now, deadline: Math.min(at.t0 + ex.dur * 6e4, ex.end) });
  }
  if (A === "beat" || A === "fin") {
    const ex = exams.find((e) => e.id === b.ex), k = `att:${b.ex}:${st.nis}`;
    const at = await s.get(k, { type: "json" });
    if (!ex || !at || at.done) return J({ done: 1, score: at?.score });
    at.ans = b.ans; at.log = b.log; at.last = now;
    if (A === "fin" || now > Math.min(at.t0 + ex.dur * 6e4, ex.end) + 15000) {
      let ok = 0, n = 0;
      if (ex.mode !== "pdf") for (const q of (await rd("bank")).filter((q) => !ex.cat || q.cat === ex.cat)) { n++; if (at.ans[q.id] === q.key) ok++; }
      if (ex.mode !== "teks") [...(ex.pdfKey || "")].forEach((c, i) => { n++; if (at.ans["p" + i] === c) ok++; });
      at.done = true; at.score = n ? Math.round((ok / n) * 1000) / 10 : 0;
    }
    await s.setJSON(k, at);
    return J({ done: at.done, score: at.score });
  }
  return J({ e: "Aksi tidak dikenal" }, 400);
};
