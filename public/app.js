// SARPER Çalışma Paketi – istemci uygulaması (derleme adımı yok).
// supabase-js, index.html içinde yerel dosyadan yüklenir (window.supabase).
const { createClient } = window.supabase;
import { buildPackageMeta, pickQuestions, videoQuery, buildPlan, STUDY_TYPES, typesForGrade, GRADES } from "./logic.js";

const app = document.getElementById("app");
const nav = document.getElementById("nav");
let sb, cfg, session;
const wizard = { grade: null, type: null, subject: null, topicIds: new Set() };

const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const fmt = (n) => new Intl.NumberFormat("tr-TR", { notation: "compact", maximumFractionDigits: 1 }).format(n || 0);
const h = (html) => { app.innerHTML = html; window.scrollTo(0, 0); };

// ---------- başlangıç ----------
async function init() {
  try {
    cfg = await (await fetch("/api/config")).json();
  } catch {
    cfg = {};
  }
  if (!cfg.supabaseUrl || !cfg.supabaseAnonKey) {
    return h(`<div class="card narrow"><h2>Kurulum tamamlanmadı</h2>
      <p class="muted">Netlify ortam değişkenlerinde <code>SUPABASE_URL</code> ve <code>SUPABASE_ANON_KEY</code> tanımlı olmalı. README dosyasındaki adımlara bakın.</p></div>`);
  }
  sb = createClient(cfg.supabaseUrl, cfg.supabaseAnonKey);
  const { data } = await sb.auth.getSession();
  session = data.session;
  sb.auth.onAuthStateChange((_e, s) => { session = s; route(); });
  window.addEventListener("hashchange", route);
  nav.querySelector('a[href="#/"]').onclick = (e) => { e.preventDefault(); resetWizard(); };
  document.getElementById("logout").onclick = async () => { await sb.auth.signOut(); location.hash = "#/"; };
  route();
}

function resetWizard() {
  Object.assign(wizard, { grade: null, type: null, subject: null, topicIds: new Set() });
  topicCache = [];
  if (location.hash === "#/" || location.hash === "") route(); else location.hash = "#/";
}

function route() {
  nav.hidden = !session;
  if (!session) return renderAuth();
  const hash = location.hash || "#/";
  if (hash.startsWith("#/paket/")) return renderSavedPackage(hash.slice(8));
  if (hash === "#/paketlerim") return renderMyPackages();
  renderWizard();
}

// ---------- giriş / kayıt ----------
function renderAuth(mode = "giris") {
  h(`<div class="card narrow">
    <h1>Hoş geldin!</h1>
    <p class="muted">Sınıfını ve konularını seç, sana özel çalışma paketini hazırlayalım.</p>
    <div class="tabs">
      <button class="${mode === "giris" ? "" : "secondary"}" data-mode="giris">Giriş yap</button>
      <button class="${mode === "kayit" ? "" : "secondary"}" data-mode="kayit">Kayıt ol</button>
    </div>
    <form id="authForm">
      ${mode === "kayit" ? `<label for="ad">Ad Soyad</label><input id="ad" type="text" required autocomplete="name">` : ""}
      <label for="email">E-posta</label><input id="email" type="email" required autocomplete="email">
      <label for="pw">Şifre</label><input id="pw" type="password" required minlength="6" autocomplete="${mode === "kayit" ? "new-password" : "current-password"}">
      <p class="error" id="err"></p>
      <button type="submit" style="width:100%">${mode === "kayit" ? "Kayıt ol" : "Giriş yap"}</button>
    </form>
  </div>`);
  app.querySelectorAll("[data-mode]").forEach((b) => (b.onclick = () => renderAuth(b.dataset.mode)));
  app.querySelector("#authForm").onsubmit = async (e) => {
    e.preventDefault();
    const err = app.querySelector("#err");
    const email = app.querySelector("#email").value.trim();
    const password = app.querySelector("#pw").value;
    err.textContent = "";
    const btn = e.submitter; btn.disabled = true;
    let res;
    if (mode === "kayit") {
      res = await sb.auth.signUp({ email, password, options: { data: { full_name: app.querySelector("#ad").value.trim() } } });
      if (!res.error && !res.data.session) {
        btn.disabled = false;
        err.style.color = "var(--ok)";
        err.textContent = "Kayıt alındı. E-postana gelen bağlantıya tıklayıp hesabını onayla, sonra giriş yap.";
        return;
      }
    } else {
      res = await sb.auth.signInWithPassword({ email, password });
    }
    btn.disabled = false;
    if (res.error) err.textContent = trError(res.error.message);
  };
}

function trError(m) {
  if (/Invalid login/i.test(m)) return "E-posta ya da şifre hatalı.";
  if (/already registered/i.test(m)) return "Bu e-posta ile zaten kayıt olunmuş.";
  if (/Email not confirmed/i.test(m)) return "E-postanı henüz onaylamadın.";
  if (/at least 6/i.test(m)) return "Şifre en az 6 karakter olmalı.";
  return m;
}

// ---------- seçim sihirbazı ----------
function stepsBar(active) {
  const names = ["Sınıf", "Çalışma tipi", "Ders", "Konular"];
  return `<ol class="steps">${names.map((n, i) => `<li class="${i === active ? "on" : i < active ? "done" : ""}">${i + 1}. ${n}</li>`).join("")}</ol>`;
}

function renderWizard() {
  if (!wizard.grade) return stepGrade();
  if (!wizard.type) return stepType();
  if (!wizard.subject) return stepSubject();
  return stepTopics();
}

function stepGrade() {
  h(`<div class="card">${stepsBar(0)}<h2>Kaçıncı sınıftasın?</h2>
    <div class="choices">${GRADES.map((g) => `<button class="choice" data-g="${g.value}"><strong>${esc(g.label)}</strong></button>`).join("")}</div></div>`);
  app.querySelectorAll("[data-g]").forEach((b) => (b.onclick = () => { wizard.grade = b.dataset.g; renderWizard(); }));
}

function stepType() {
  const types = typesForGrade(wizard.grade);
  h(`<div class="card">${stepsBar(1)}<h2>Nasıl çalışmak istiyorsun?</h2>
    <div class="choices">${types.map((t) => `<button class="choice" data-t="${t}"><strong>${esc(STUDY_TYPES[t].label)}</strong><small>${esc(STUDY_TYPES[t].desc)}</small></button>`).join("")}</div>
    <p class="row" style="margin-top:16px"><button class="secondary" id="back">← Geri</button></p></div>`);
  app.querySelectorAll("[data-t]").forEach((b) => (b.onclick = () => { wizard.type = b.dataset.t; renderWizard(); }));
  app.querySelector("#back").onclick = () => { wizard.grade = null; renderWizard(); };
}

function topicsQuery() {
  let q = sb.from("topics").select("id, grade, exam, subject, name, sort");
  if (wizard.type === "lgs") q = q.eq("exam", "LGS");
  else if (wizard.type === "yks") q = q.in("exam", ["TYT", "AYT"]).is("grade", null);
  else q = q.eq("grade", Number(wizard.grade));
  return q.order("subject").order("sort");
}

const subjectLabel = (t) => (t.exam === "TYT" || t.exam === "AYT" ? `${t.exam} ${t.subject}` : t.subject);
let topicCache = [];

async function stepSubject() {
  h(`<div class="card">${stepsBar(2)}<p class="muted">Dersler yükleniyor…</p></div>`);
  const { data, error } = await topicsQuery();
  if (error) return h(`<div class="card"><p class="error">${esc(error.message)}</p></div>`);
  topicCache = data;
  const subjects = [...new Set(data.map(subjectLabel))];
  h(`<div class="card">${stepsBar(2)}<h2>Hangi ders?</h2>
    ${subjects.length ? `<div class="choices">${subjects.map((s) => `<button class="choice" data-s="${esc(s)}"><strong>${esc(s)}</strong><small>${data.filter((t) => subjectLabel(t) === s).length} konu</small></button>`).join("")}</div>`
      : `<p class="note">Bu sınıf için konu listesi henüz eklenmedi. Öğretmenin Supabase'deki <code>topics</code> tablosuna ekleyebilir.</p>`}
    <p class="row" style="margin-top:16px"><button class="secondary" id="back">← Geri</button></p></div>`);
  app.querySelectorAll("[data-s]").forEach((b) => (b.onclick = () => { wizard.subject = b.dataset.s; wizard.topicIds = new Set(); renderWizard(); }));
  app.querySelector("#back").onclick = () => { wizard.type = null; renderWizard(); };
}

async function stepTopics() {
  if (!topicCache.length) { const { data } = await topicsQuery(); topicCache = data || []; }
  const topics = topicCache.filter((t) => subjectLabel(t) === wizard.subject);
  h(`<div class="card">${stepsBar(3)}
    <div class="row spread"><h2>Hangi konuları çalışacaksın?</h2><button class="secondary" id="all">Tümünü seç</button></div>
    <p class="muted">${esc(wizard.subject)} · ${esc(STUDY_TYPES[wizard.type].label)}</p>
    <div class="topics">${topics.map((t) => `<label class="topic"><input type="checkbox" value="${t.id}" ${wizard.topicIds.has(t.id) ? "checked" : ""}> <span>${esc(t.name)}</span></label>`).join("")}</div>
    <p class="row spread" style="margin-top:16px">
      <button class="secondary" id="back">← Geri</button>
      <button id="go" disabled>Paketimi hazırla →</button>
    </p></div>`);
  const go = app.querySelector("#go");
  const sync = () => {
    wizard.topicIds = new Set([...app.querySelectorAll(".topic input:checked")].map((i) => Number(i.value)));
    go.disabled = wizard.topicIds.size === 0;
    go.textContent = wizard.topicIds.size ? `Paketimi hazırla (${wizard.topicIds.size} konu) →` : "Paketimi hazırla →";
  };
  app.querySelectorAll(".topic input").forEach((i) => (i.onchange = sync));
  app.querySelector("#all").onclick = () => { app.querySelectorAll(".topic input").forEach((i) => (i.checked = true)); sync(); };
  app.querySelector("#back").onclick = () => { wizard.subject = null; renderWizard(); };
  go.onclick = () => generate(topics.filter((t) => wizard.topicIds.has(t.id)));
  sync();
}

// ---------- paket üretimi ----------
async function authHeader() {
  const { data } = await sb.auth.getSession();
  return { authorization: `Bearer ${data.session?.access_token}` };
}

async function fetchVideos(query) {
  if (!cfg.youtube) return { videos: [], note: "YouTube anahtarı tanımlı değil" };
  try {
    const r = await fetch(`/api/videos?q=${encodeURIComponent(query)}`, { headers: await authHeader() });
    const j = await r.json();
    return r.ok ? { videos: j.videos } : { videos: [], note: j.error };
  } catch {
    return { videos: [], note: "Videolar alınamadı" };
  }
}

async function ensureContent(topic, existing) {
  if (existing) return { content: existing, generated: [] };
  try {
    const { data, error } = await sb.functions.invoke("konu", { body: { topic_id: topic.id } });
    if (error || !data?.content) return { content: null, generated: [] };
    return { content: data.content, generated: data.questions || [] };
  } catch {
    return { content: null, generated: [] };
  }
}

async function generate(topics) {
  const total = topics.length * 2 + 1;
  let done = 0;
  const bar = () => `<div class="progress"><div style="width:${Math.round((done / total) * 100)}%"></div></div>`;
  const paint = (msg) => h(`<div class="card narrow"><h2>Paketin hazırlanıyor</h2>${bar()}<p class="muted">${esc(msg)}</p></div>`);
  paint("Konu anlatımları ve sorular toplanıyor…");

  const ids = topics.map((t) => t.id);
  const [contentRes, qRes, rRes] = await Promise.all([
    sb.from("topic_content").select("*").in("topic_id", ids),
    sb.from("questions").select("*").in("topic_id", ids),
    sb.from("resources").select("*").or(`topic_id.in.(${ids.join(",")}),topic_id.is.null`),
  ]);
  done++; paint("Videolar ve kaynaklar bulunuyor…");

  const contents = Object.fromEntries((contentRes.data || []).map((c) => [c.topic_id, c]));
  const meta = buildPackageMeta(wizard, topics);

  const blocks = [];
  for (const t of topics) {
    const [{ content, generated }, vids] = await Promise.all([
      ensureContent(t, contents[t.id]),
      fetchVideos(videoQuery(wizard, t)),
    ]);
    done++; paint(`${t.name} hazır…`);
    const qs = [...(qRes.data || []).filter((q) => q.topic_id === t.id), ...generated];
    blocks.push({
      topic: { id: t.id, name: t.name, subject: t.subject, exam: t.exam, grade: t.grade },
      content,
      videos: vids.videos.slice(0, 4),
      videoNote: vids.note || null,
      questions: pickQuestions(qs, wizard.type),
      resources: (rRes.data || []).filter((r) => r.topic_id === t.id),
    });
    done++; paint(`${t.name} hazır…`);
  }

  const general = (rRes.data || []).filter((r) => r.topic_id == null && resourceMatches(r, wizard, topics[0]));
  const pkg = { meta, plan: buildPlan(wizard.type, topics), blocks, general, createdAt: new Date().toISOString() };

  const { data: saved, error } = await sb.from("packages").insert({
    grade: String(wizard.grade), study_type: wizard.type, subject: wizard.subject, topic_ids: ids, content: pkg,
  }).select("id").single();
  if (error) console.error(error);
  if (saved?.id) history.replaceState(null, "", `#/paket/${saved.id}`);
  renderPackage(pkg);
}

function resourceMatches(r, w, topic) {
  const examKey = w.type === "lgs" ? "LGS" : w.type === "yks" ? "YKS" : null;
  if (r.subject && r.subject !== topic.subject) return false;
  if (r.exam) return r.exam === examKey;
  if (r.grade) return String(r.grade) === String(w.grade);
  return true;
}

// ---------- paket görünümü ----------
function paragraphs(text) {
  return String(text || "").split(/\n\s*\n/).map((p) => `<p>${esc(p).replace(/\n/g, "<br>")}</p>`).join("");
}

function renderVideos(b) {
  if (!b.videos.length) {
    const q = encodeURIComponent(b.topic.name + " konu anlatımı");
    return `<p class="empty">${esc(b.videoNote || "Video bulunamadı")}. <a href="https://www.youtube.com/results?search_query=${q}" target="_blank" rel="noopener">YouTube'da ara</a></p>`;
  }
  return `<div class="player-slot"></div><div class="videos">${b.videos.map((v) => `
    <a class="video" href="https://www.youtube.com/watch?v=${esc(v.id)}" data-vid="${esc(v.id)}" target="_blank" rel="noopener">
      <img src="${esc(v.thumbnail)}" alt="" loading="lazy">
      <div class="meta"><div class="title">${esc(v.title)}</div>
      <div class="stats">${esc(v.channel)}<br>👁 ${fmt(v.views)} izlenme · 👍 ${fmt(v.likes)} beğeni</div></div>
    </a>`).join("")}</div>`;
}

function renderQuestions(qs) {
  if (!qs.length) return `<p class="empty">Bu konu için henüz soru eklenmedi.</p>`;
  return qs.map((q, i) => `
    <div class="question">
      <strong>${i + 1}.</strong> ${esc(q.stem)}
      ${q.choices?.length ? `<ol>${q.choices.map((c) => `<li>${esc(c)}</li>`).join("")}</ol>` : ""}
      <details><summary class="no-print">Cevabı göster</summary>
        <div class="answer"><strong>Cevap:</strong> ${esc(q.answer)}${q.explanation ? `<br><span class="muted">${esc(q.explanation)}</span>` : ""}</div>
      </details>
    </div>`).join("");
}

function renderResources(list) {
  if (!list.length) return "";
  return `<ul class="resources">${list.map((r) => `<li><a href="${esc(r.url)}" target="_blank" rel="noopener">${esc(r.title)}</a>
    ${r.publisher ? `<span class="badge">${esc(r.publisher)}</span>` : ""}${r.kind === "ekitap" ? `<span class="badge">e-kitap</span>` : ""}
    ${r.note ? `<br><small class="muted">${esc(r.note)}</small>` : ""}</li>`).join("")}</ul>`;
}

function renderPackage(pkg) {
  const m = pkg.meta;
  h(`
    <div class="card">
      <div class="pkg-head">
        <div><h1>${esc(m.title)}</h1>
          <p class="muted">${esc(m.subtitle)}</p>
          <span class="badge">${m.topicCount} konu</span><span class="badge">${pkg.blocks.reduce((a, b) => a + b.questions.length, 0)} soru</span><span class="badge">${pkg.blocks.reduce((a, b) => a + b.videos.length, 0)} video</span>
        </div>
        <div class="row no-print"><button class="secondary" id="print">Yazdır / PDF</button><a class="btn" href="#/" id="new">Yeni paket</a></div>
      </div>
    </div>
    <div class="card"><h2>Çalışma planın</h2><ul class="plan">${pkg.plan.map((p) => `<li><strong>${esc(p.day)}:</strong> ${esc(p.text)}</li>`).join("")}</ul></div>
    ${pkg.blocks.map((b, i) => `
      <details class="topic-block" ${i === 0 ? "open" : ""}>
        <summary>${i + 1}. ${esc(b.topic.name)}</summary>
        <div class="topic-body">
          <h3>📖 Konu anlatımı</h3>
          ${b.content ? `<div class="summary">${paragraphs(b.content.summary)}</div>
            ${b.content.key_points?.length ? `<ul class="keypoints">${b.content.key_points.map((k) => `<li>${esc(k)}</li>`).join("")}</ul>` : ""}
            ${b.content.source === "ai" ? `<p class="muted"><small>Bu anlatım yapay zekâ ile hazırlandı; öğretmen kontrolünden geçmemiş olabilir.</small></p>` : ""}`
            : `<p class="empty">Bu konunun yazılı anlatımı henüz eklenmedi. Aşağıdaki videolar ve MEB ders kitabı ile çalışabilirsin.</p>`}
          <h3>🎬 En çok izlenen ve beğenilen videolar</h3>
          ${renderVideos(b)}
          <h3>✍️ Örnek sorular</h3>
          ${renderQuestions(b.questions)}
          ${b.resources.length ? `<h3>📚 E-kitap bölümleri ve kaynaklar</h3>${renderResources(b.resources)}` : ""}
        </div>
      </details>`).join("")}
    <div class="card"><h2>📚 Ücretsiz resmî kaynaklar ve e-kitaplar</h2>${renderResources(pkg.general) || `<p class="empty">Kaynak eklenmedi.</p>`}
      <p class="muted"><small>Yayınevlerinin e-kitapları telif hakkıyla korunduğu için içerikleri siteye kopyalanmaz; yayınevinin kendi sitesindeki ücretsiz bölümlere bağlantı verilir.</small></p></div>
  `);
  app.querySelector("#print").onclick = () => window.print();
  app.querySelector("#new").onclick = (e) => { e.preventDefault(); resetWizard(); };
  app.querySelectorAll("[data-vid]").forEach((a) => (a.onclick = (e) => {
    e.preventDefault();
    const slot = a.closest(".topic-body").querySelector(".player-slot");
    slot.innerHTML = `<iframe class="player" src="https://www.youtube-nocookie.com/embed/${encodeURIComponent(a.dataset.vid)}?autoplay=1" allow="autoplay; encrypted-media; picture-in-picture" allowfullscreen title="Video"></iframe>`;
    slot.scrollIntoView({ behavior: "smooth", block: "center" });
  }));
}

window.addEventListener("beforeprint", () => document.querySelectorAll("details").forEach((d) => (d.open = true)));

async function renderSavedPackage(id) {
  h(`<p class="muted center">Paket yükleniyor…</p>`);
  const { data, error } = await sb.from("packages").select("content").eq("id", id).maybeSingle();
  if (error || !data) return h(`<div class="card"><p>Paket bulunamadı.</p><a href="#/">Yeni paket hazırla</a></div>`);
  renderPackage(data.content);
}

async function renderMyPackages() {
  h(`<p class="muted center">Yükleniyor…</p>`);
  const { data } = await sb.from("packages").select("id, created_at, content->meta").order("created_at", { ascending: false }).limit(50);
  h(`<div class="card"><h2>Paketlerim</h2>
    ${data?.length ? `<div class="pkg-list">${data.map((p) => `<a href="#/paket/${p.id}"><span><strong>${esc(p.meta?.title)}</strong><br><small class="muted">${esc(p.meta?.subtitle)}</small></span><small class="muted">${new Date(p.created_at).toLocaleDateString("tr-TR")}</small></a>`).join("")}</div>`
      : `<p class="muted">Henüz paket hazırlamadın. <a href="#/">İlk paketini hazırla</a></p>`}</div>`);
}

init();
