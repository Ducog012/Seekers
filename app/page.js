"use client";
import { useState, useEffect, useCallback, useRef } from "react";
import { upload } from "@vercel/blob/client";
import Dashboard from "./components/Dashboard";
import Calendar from "./components/Calendar";
import Applications, { ApplicationModal, isDue, dueCount } from "./components/Applications";
import Jobs from "./components/Jobs";
import { ACCEPT, MAX_BYTES, isAllowedName, contentTypeFor, fileInfo, fmtBytes } from "../lib/files";

/* ---------- helpers ---------- */
const AV = ["#6366f1","#0ea5e9","#10b981","#f59e0b","#ec4899","#8b5cf6","#ef4444","#14b8a6","#f97316","#3b82f6"];
const colorFor = (s = "?") => { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0; return AV[h % AV.length]; };
const initials = (s = "?") => s.split(/[\s@.]+/).filter(Boolean).slice(0, 2).map((x) => x[0].toUpperCase()).join("");
const fmtFull = (iso) => iso ? new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "—";
const fmtRel = (iso) => {
  if (!iso) return "";
  const diff = new Date(iso) - new Date();
  const m = Math.round(diff / 60000), h = Math.round(diff / 3600000), d = Math.round(diff / 86400000);
  if (Math.abs(m) < 60) return m <= 0 ? `${-m}m ago` : `in ${m}m`;
  if (Math.abs(h) < 24) return h < 0 ? `${-h}h ago` : `in ${h}h`;
  return d < 0 ? `${-d}d ago` : `in ${d}d`;
};
const pad = (n) => String(n).padStart(2, "0");
const localDate = (dt) => `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}`;
const Badge = ({ s }) => {
  const map = { scheduled: "Scheduled", sent: "Sent", paused: "Paused", failed: "Failed", sending: "Sending…" };
  return <span className={`badge badge-${s}`}><span className="bdot" />{map[s] || s}</span>;
};
const Ico = ({ d, fill }) => <svg width="17" height="17" viewBox="0 0 24 24" fill={fill || "none"} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">{d}</svg>;
const ICONS = {
  dashboard: <><rect x="3" y="3" width="7" height="9"/><rect x="14" y="3" width="7" height="5"/><rect x="14" y="12" width="7" height="9"/><rect x="3" y="16" width="7" height="5"/></>,
  queue: <><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></>,
  calendar: <><rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/></>,
  sent: <><path d="m22 2-7 20-4-9-9-4Z"/><path d="M22 2 11 13"/></>,
  templates: <><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/></>,
  contacts: <><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></>,
  applications: <><path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></>,
  jobs: <><circle cx="11" cy="11" r="7"/><path d="M16.5 16.5 21 21"/></>,
};

const FileBadge = ({ name, large }) => {
  const info = fileInfo(name);
  const sz = large ? 42 : 32;
  return <span className="fbadge mono" style={{ width: sz, height: large ? 50 : sz, background: info.color, fontSize: large ? 12 : 9.5 }}>{info.label}</span>;
};

function ContactModal({ initial, onSave, onClose }) {
  const [email, setEmail] = useState(initial.email || "");
  const [name, setName] = useState(initial.name || "");
  const [company, setCompany] = useState(initial.company || "");
  const ok = /\S+@\S+\.\S+/.test(email.trim());
  return (
    <div className="modal-scrim" onMouseDown={onClose}>
      <div className="modal" style={{ maxWidth: 460 }} onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <div className="sec-title">{initial.id ? "Edit contact" : "Add contact"}</div>
          <button className="icon-btn" onClick={onClose}>✕</button>
        </div>
        <div className="col" style={{ gap: 12 }}>
          <div className="field"><label className="field-label">Email *</label><input className="input" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@email.com" autoFocus /></div>
          <div className="field"><label className="field-label">Name</label><input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Jordan Rivera" /></div>
          <div className="field"><label className="field-label">Company</label><input className="input" value={company} onChange={(e) => setCompany(e.target.value)} placeholder="Brightloop" /></div>
          <div className="row" style={{ gap: 10, justifyContent: "flex-end", marginTop: 4 }}>
            <button className="btn btn-ghost" onClick={onClose}>Cancel</button>
            <button className="btn btn-primary" disabled={!ok} onClick={() => onSave({ ...initial, email: email.trim(), name: name.trim(), company: company.trim() })}>Save</button>
          </div>
        </div>
      </div>
    </div>
  );
}

// Profile / Settings — full name, phone, and the CV that auto-attaches on apply.
function ProfileModal({ initial, onUpload, uploading, onSave, onClose }) {
  const [name, setName] = useState(initial.name || "");
  const [phone, setPhone] = useState(initial.phone || "");
  const [cv, setCv] = useState(initial.cv || null);
  const pick = async (e) => {
    const file = e.target.files && e.target.files[0];
    e.target.value = "";
    if (!file) return;
    const c = await onUpload(file);
    if (c) setCv(c);
  };
  return (
    <div className="modal-scrim" onMouseDown={onClose}>
      <div className="modal" style={{ maxWidth: 480 }} onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <div>
            <div className="sec-title">Profile</div>
            <div className="muted" style={{ fontSize: 13, marginTop: 2 }}>Your details fill in your applications.</div>
          </div>
          <button className="icon-btn" onClick={onClose}>✕</button>
        </div>
        <div className="col" style={{ gap: 14 }}>
          <div className="field"><label className="field-label">Full name</label><input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Jhory Ducog" autoFocus /></div>
          <div className="field"><label className="field-label">Phone number</label><input className="input" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+971 5X XXX XXXX" /></div>
          <div className="field">
            <label className="field-label">CV / Resume <span className="muted" style={{ fontWeight: 400 }}>· auto-attached when you apply by email</span></label>
            {cv ? (
              <div className="att-row">
                <FileBadge name={cv.name} />
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div className="att-name">{cv.name}</div>
                  <div className="att-sub mono">{fmtBytes(cv.size)}</div>
                </div>
                <label className="chip" style={{ cursor: "pointer" }} title="Replace CV">
                  <input type="file" accept={ACCEPT} style={{ display: "none" }} onChange={pick} />
                  {uploading ? <span className="spin" /> : "Replace"}
                </label>
                <button type="button" className="icon-btn" title="Remove CV" onClick={() => setCv(null)}>✕</button>
              </div>
            ) : (
              <label className="dropzone" style={{ cursor: "pointer" }}>
                <input type="file" accept={ACCEPT} style={{ display: "none" }} onChange={pick} />
                <span className="dz-ico">{uploading ? <span className="spin" /> : <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m5 12 7-7 7 7M12 19V5"/></svg>}</span>
                <span className="dz-main"><b>Upload your CV</b> · PDF, Word &amp; Excel</span>
              </label>
            )}
          </div>
          <div className="row" style={{ gap: 10, justifyContent: "flex-end", marginTop: 2 }}>
            <button className="btn btn-ghost" onClick={onClose}>Cancel</button>
            <button className="btn btn-primary" disabled={uploading} onClick={() => onSave({ name: name.trim(), phone: phone.trim(), cv })}>Save</button>
          </div>
        </div>
      </div>
    </div>
  );
}

// Value-selling locked preview shown on data screens when Gmail isn't
// connected — keeps personal data hidden until you sign in.
const GATE_COPY = {
  dashboard: ["Your job search at a glance", "Your stats, follow-ups due, and recent sends — all in one place once you connect Gmail."],
  queue: ["Schedule your follow-ups", "Queue emails to send at the perfect moment — straight from your own Gmail."],
  calendar: ["Your schedule, by day", "See every scheduled and sent email laid out on a calendar."],
  sent: ["Track what you've sent", "Delivered mail and replies, together in one clean view."],
  applications: ["Track every application", "Move each role from Applied to Offer — and never miss a follow-up."],
  contacts: ["Your recruiter contacts", "Save the people you email often for one-click sending."],
};
function GateScreen({ view, onConnect, onBrowse }) {
  const [title, sub] = GATE_COPY[view] || GATE_COPY.dashboard;
  return (
    <div className="gscreen">
      <div className="gcard">
        <div className="gico"><Ico d={ICONS[view] || ICONS.dashboard} /></div>
        <div className="gtitle">{title}</div>
        <div className="gsub">{sub}</div>
        <button className="btn btn-primary btn-lg" onClick={onConnect} style={{ width: "100%", marginTop: 6, gap: 9 }}>
          <svg width="17" height="17" viewBox="0 0 24 24"><path fill="#fff" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.27-4.74 3.27-8.1z" opacity="0.95"/><path fill="#fff" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84A11 11 0 0 0 12 23z" opacity="0.8"/><path fill="#fff" d="M5.84 14.1a6.6 6.6 0 0 1 0-4.2V7.06H2.18a11 11 0 0 0 0 9.88l3.66-2.84z" opacity="0.65"/><path fill="#fff" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84C6.71 7.31 9.14 5.38 12 5.38z" opacity="0.9"/></svg>
          Sign in to start
        </button>
        <button className="gbrowse" onClick={onBrowse}>Browsing jobs stays free — no account needed</button>
      </div>
    </div>
  );
}

let RID = 1;
// Gmail-style conversation: the full back-and-forth for a sent email, with an
// inline reply box that sends through your Gmail in the same thread.
function ThreadModal({ email, api, onClose, onSent, onTrack, flash }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [reply, setReply] = useState("");
  const [sending, setSending] = useState(false);
  const scrollRef = useRef(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api(`/api/thread?emailId=${encodeURIComponent(email.id)}`);
      if (res.error) { flash(res.error); setData({ messages: [] }); }
      else setData(res);
    } catch { flash("Couldn't load conversation"); setData({ messages: [] }); }
    setLoading(false);
  }, [api, email.id, flash]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => { const el = scrollRef.current; if (el) el.scrollTop = el.scrollHeight; }, [data]);

  const send = async () => {
    const text = reply.trim();
    if (!text || sending) return;
    setSending(true);
    try {
      const res = await api("/api/thread", { method: "POST", body: JSON.stringify({ emailId: email.id, body: text }) });
      if (res.error) { flash(res.error); }
      else { setReply(""); flash("Reply sent ✓"); await load(); if (onSent) onSent(); }
    } catch { flash("Couldn't send reply"); }
    setSending(false);
  };

  const msgs = data?.messages || [];
  return (
    <div className="modal-scrim" onMouseDown={onClose}>
      <div className="modal thread-modal" onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <div style={{ minWidth: 0 }}>
            <div className="sec-title" style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{email.subject}</div>
            <div className="muted" style={{ fontSize: 13, marginTop: 2 }}>with {email.to}</div>
          </div>
          <div className="row" style={{ gap: 8, flexShrink: 0 }}>
            {onTrack && <button className="btn btn-sm" onClick={() => onTrack(email)} title="Track this as a job application">+ Track</button>}
            <button className="icon-btn" onClick={onClose}>✕</button>
          </div>
        </div>
        <div className="thread-scroll" ref={scrollRef}>
          {loading ? <div className="empty"><span className="spin" /></div>
            : msgs.length === 0 ? <div className="empty">No messages in this conversation yet.</div>
            : msgs.map((m) => (
              <div key={m.id} className={"msg" + (m.mine ? " mine" : "")}>
                <div className="msg-head">
                  <span className="avatar" style={{ width: 24, height: 24, fontSize: 10, background: colorFor(m.fromEmail || "?") }}>{initials(m.from || m.fromEmail)}</span>
                  <span className="msg-from">{m.mine ? "You" : (m.from || m.fromEmail)}</span>
                  <span className="msg-date">{m.date ? fmtFull(m.date) : ""}</span>
                </div>
                <div className="msg-body">{m.body ? m.body : <span className="muted">(no text)</span>}</div>
              </div>
            ))}
        </div>
        <div className="thread-reply">
          <textarea className="textarea" rows={3} placeholder="Write a reply…" value={reply} onChange={(e) => setReply(e.target.value)} onKeyDown={(e) => { if ((e.metaKey || e.ctrlKey) && e.key === "Enter") send(); }} />
          <div className="spread" style={{ marginTop: 8 }}>
            <span className="muted" style={{ fontSize: 12 }}>Sends from your Gmail, in this thread · ⌘/Ctrl+Enter</span>
            <button className="btn btn-primary btn-sm" disabled={!reply.trim() || sending} onClick={send}>{sending ? <span className="spin" /> : "Send reply"}</button>
          </div>
        </div>
      </div>
    </div>
  );
}

// Which item ids a sidebar section "contains" — used to compute how many are
// NEW since you last opened that section (opening it clears the badge).
const SCHED = ["scheduled", "paused", "sending"];
function navIdsFor(sec, emails, templates, contacts) {
  if (sec === "queue" || sec === "calendar") return emails.filter((e) => SCHED.includes(e.status)).map((e) => e.id);
  if (sec === "sent") return emails.filter((e) => e.status === "sent").map((e) => e.id);
  if (sec === "templates") return templates.map((t) => t.id);
  if (sec === "contacts") return contacts.map((c) => c.id);
  return [];
}

export default function Page() {
  const [authed, setAuthed] = useState(true);
  const [checking, setChecking] = useState(true);

  const [account, setAccount] = useState(null);
  const [emails, setEmails] = useState([]);
  const [replies, setReplies] = useState([]);
  const [templates, setTemplates] = useState([]);
  const [refreshingInbox, setRefreshingInbox] = useState(false);
  const [toast, setToast] = useState(null);
  const [banner, setBanner] = useState(null);

  const [view, setView] = useState("dashboard");
  const [theme, setTheme] = useState("light");

  // compose
  const tomorrow9 = (() => { const d = new Date(); d.setDate(d.getDate() + 1); d.setHours(9, 0, 0, 0); return d; })();
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [date, setDate] = useState(localDate(tomorrow9));
  const [time, setTime] = useState("09:00");
  const [stagger, setStagger] = useState(false);
  const [staggerMins, setStaggerMins] = useState(30);
  const [recipients, setRecipients] = useState([{ id: 0, email: "", override: "" }]);
  const [newEmail, setNewEmail] = useState("");
  const [scheduling, setScheduling] = useState(false);
  // attachments
  const [attachments, setAttachments] = useState([]); // [{id,name,size,url?,contentType?,uploading?,fileId?,fromLibrary?}]
  const [myFiles, setMyFiles] = useState([]);
  const [filesOpen, setFilesOpen] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [draftLoading, setDraftLoading] = useState(false);
  const [draftMenuOpen, setDraftMenuOpen] = useState(false);
  const [profile, setProfile] = useState(null);
  const [profileOpen, setProfileOpen] = useState(false);
  const [cvUploading, setCvUploading] = useState(false);
  // contacts
  const [contacts, setContacts] = useState([]);
  const [editingContact, setEditingContact] = useState(null); // null | {} (new) | contact (edit)
  const [acIndex, setAcIndex] = useState(-1); // highlighted autocomplete suggestion
  const [threadEmail, setThreadEmail] = useState(null); // open conversation modal
  const [applications, setApplications] = useState([]);
  const [editingApp, setEditingApp] = useState(null); // null | {prefill} (new) | application (edit)
  const [savedJobs, setSavedJobs] = useState([]); // saved job ids (browse list)
  const [appliedJob, setAppliedJob] = useState(null); // job context shown beside the composer
  const [jobPanelOpen, setJobPanelOpen] = useState(true);
  // calendar notes + sidebar "new since opened" badge tracking
  const [events, setEvents] = useState([]);
  const [seen, setSeen] = useState(null); // { queue:[ids], sent:[ids], ... } or null until loaded

  // theme: load + apply
  useEffect(() => {
    const t = localStorage.getItem("tempo_theme") || "light";
    setTheme(t);
  }, []);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem("tempo_theme", theme);
  }, [theme]);

  const api = useCallback(async (path, opts = {}) => {
    const res = await fetch(path, { ...opts, headers: { "Content-Type": "application/json", "x-app-password": localStorage.getItem("tempo_pw") || "", ...(opts.headers || {}) } });
    if (res.status === 401) { throw new Error("unauthorized"); }
    return res.json();
  }, []);

  const flash = (m) => { setToast(m); setTimeout(() => setToast(null), 2600); };

  const load = useCallback(async () => {
    try {
      const s = await api("/api/auth/status");
      setAccount(s.connected ? s : null);
      const e = await api("/api/emails");
      setEmails(e.emails || []);
      const ib = await api("/api/inbox");
      setReplies(ib.replies || []);
      const t = await api("/api/templates");
      setTemplates(t.templates || []);
      const f = await api("/api/files");
      setMyFiles(f.files || []);
      const cts = await api("/api/contacts");
      setContacts(cts.contacts || []);
      const ev = await api("/api/events");
      setEvents(ev.events || []);
      const ap = await api("/api/applications");
      setApplications(ap.applications || []);
      const prof = await api("/api/profile");
      setProfile(prof.profile || {});
      setAuthed(true);
    } catch { /* gate shows */ }
    setChecking(false);
  }, [api]);

  useEffect(() => {
    const p = new URLSearchParams(window.location.search).get("connect");
    if (p) {
      const msg = {
        ok: ["banner-ok", "Gmail connected ✓"],
        denied: ["banner-err", "Connection cancelled."],
        error: ["banner-err", "Something went wrong connecting Gmail."],
        norefresh: ["banner-err", "Google didn't return a refresh token. Remove Seekers at myaccount.google.com/permissions, then connect again."],
        badstate: ["banner-err", "Security check failed — please try connecting again."],
      }[p];
      if (msg) setBanner({ cls: msg[0], text: msg[1] });
      window.history.replaceState({}, "", "/");
    }
    // Land straight in Seekers — browse jobs free; signing in with Gmail unlocks
    // the personal data screens. (No app-password gate.)
    load();
  }, [load]);

  // Auto-dismiss the success banner ("Gmail connected ✓") with a fade.
  // Error banners stay so the user can read the instructions.
  useEffect(() => {
    if (!banner || banner.cls !== "banner-ok" || banner.leaving) return;
    const t1 = setTimeout(() => setBanner((b) => (b ? { ...b, leaving: true } : b)), 3400);
    const t2 = setTimeout(() => setBanner(null), 3850);
    return () => { clearTimeout(t1); clearTimeout(t2); };
  }, [banner]);

  // Auto-refresh: cron sends mail + detects replies server-side; poll to stay live.
  useEffect(() => {
    if (!authed) return;
    const tick = () => { if (!document.hidden) load(); };
    const iv = setInterval(tick, 20000);
    document.addEventListener("visibilitychange", tick);
    return () => { clearInterval(iv); document.removeEventListener("visibilitychange", tick); };
  }, [authed, load]);

  // Sidebar badges = items NEW since you last opened that section. Load the
  // saved "seen" marks once, then re-mark the active section as fully seen
  // whenever you're on it (or its data refreshes) so its badge stays cleared.
  useEffect(() => {
    try { setSeen(JSON.parse(localStorage.getItem("tempo_seen") || "{}")); } catch { setSeen({}); }
  }, []);
  useEffect(() => {
    if (!authed || !seen) return;
    const ids = navIdsFor(view, emails, templates, contacts);
    const prev = seen[view] || [];
    if (!ids.length && !prev.length) return;
    const same = ids.length === prev.length && ids.every((id) => prev.includes(id));
    if (same) return;
    setSeen((s) => {
      const next = { ...s, [view]: ids };
      try { localStorage.setItem("tempo_seen", JSON.stringify(next)); } catch {}
      return next;
    });
  }, [authed, seen, view, emails, templates, contacts]);

  /* ---------- initial load ---------- */
  if (checking) return <div className="gate"><span className="spin" /></div>;


  const connectGmail = () => { window.location.href = "/api/auth/google?k=" + encodeURIComponent(localStorage.getItem("tempo_pw") || ""); };
  const disconnect = async () => { await api("/api/auth/disconnect", { method: "POST" }); setAccount(null); flash("Disconnected"); };

  // recipients
  const addRecipient = () => {
    const parts = newEmail.split(/[,\s]+/).filter(Boolean);
    if (!parts.length) return;
    setRecipients((r) => [...r.filter((x) => x.email.trim()), ...parts.map((p) => ({ id: RID++, email: p, override: "" }))]);
    setNewEmail("");
  };
  const updR = (id, patch) => setRecipients((r) => r.map((x) => x.id === id ? { ...x, ...patch } : x));
  const rmR = (id) => setRecipients((r) => r.length === 1 ? r : r.filter((x) => x.id !== id));

  // ---- attachments ----
  const wireAtt = (a) => ({ url: a.url, name: a.name, size: a.size, contentType: a.contentType || contentTypeFor(a.name), fileId: a.fileId || null });

  const handleFiles = async (fileList, opts = {}) => {
    for (const file of Array.from(fileList || [])) {
      if (!isAllowedName(file.name)) { flash(`“${file.name}” isn't a PDF, Word, or Excel file`); continue; }
      if (file.size > MAX_BYTES) { flash(`“${file.name}” is over the 25 MB limit`); continue; }
      if (attachments.some((a) => a.name === file.name && a.size === file.size)) continue;
      const tmpId = "up_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6);
      setAttachments((a) => [...a, { id: tmpId, name: file.name, size: file.size, uploading: true }]);
      try {
        // Small files (< 4 MB — covers résumés/CVs) go through a plain server
        // upload authenticated by x-app-password: rock-solid and avoids the
        // client-token Blob flow. Big files use the client-token flow, which
        // bypasses the ~4.5 MB serverless body limit.
        let blob;
        if (file.size <= 4 * 1024 * 1024) {
          const fd = new FormData();
          fd.append("file", file, file.name);
          const res = await fetch("/api/upload-direct", {
            method: "POST",
            headers: { "x-app-password": localStorage.getItem("tempo_pw") || "" },
            body: fd,
          });
          const data = await res.json().catch(() => ({}));
          if (!res.ok || data.error) throw new Error(data.error || `Upload failed (${res.status})`);
          blob = data;
        } else {
          blob = await upload(file.name, file, {
            access: "public",
            handleUploadUrl: "/api/upload",
            contentType: file.type || contentTypeFor(file.name),
            clientPayload: JSON.stringify({ pw: localStorage.getItem("tempo_pw") || "" }),
          });
        }
        const att = { id: tmpId, name: file.name, size: file.size, contentType: blob.contentType || contentTypeFor(file.name), url: blob.url, pathname: blob.pathname };
        setAttachments((a) => a.map((x) => (x.id === tmpId ? att : x)));
        if (opts.save) {
          try {
            const res = await api("/api/files", { method: "POST", body: JSON.stringify({ url: att.url, name: att.name, size: att.size, contentType: att.contentType, pathname: att.pathname }) });
            if (res.file) {
              setMyFiles((m) => [res.file, ...m]);
              setAttachments((a) => a.map((x) => (x.id === tmpId ? { ...x, fileId: res.file.id, fromLibrary: true } : x)));
            }
          } catch { /* attached but not saved */ }
        }
      } catch (e) {
        setAttachments((a) => a.filter((x) => x.id !== tmpId));
        const msg = String((e && e.message) || "");
        console.error("Upload failed:", file.name, e);
        flash(
          msg.includes("unauthorized")
            ? "Upload not authorized — re-enter password"
            : `Couldn't upload “${file.name}”${msg ? ": " + msg : ""}`
        );
      }
    }
  };

  const attachFromLibrary = (f) => setAttachments((a) => {
    const on = a.some((x) => x.fileId === f.id || (x.name === f.name && x.size === f.size));
    if (on) return a.filter((x) => !(x.fileId === f.id || (x.name === f.name && x.size === f.size)));
    return [...a, { id: "lib_" + f.id, fileId: f.id, name: f.name, size: f.size, contentType: f.contentType, url: f.url, pathname: f.pathname, fromLibrary: true }];
  });
  const removeAttachment = (id) => setAttachments((a) => a.filter((x) => x.id !== id));
  const deleteMyFile = async (id) => {
    if (!confirm("Delete this file from My files? Scheduled emails already using it keep their copy.")) return;
    try { await api(`/api/files/${id}`, { method: "DELETE" }); } catch {}
    setMyFiles((m) => m.filter((f) => f.id !== id));
    setAttachments((a) => a.filter((x) => x.fileId !== id));
    flash("Removed from My files");
  };

  // union of shared attachments + library, deduped — the per-recipient picker pool
  const recipientPool = () => {
    const seen = new Set(); const pool = [];
    [...attachments.filter((a) => !a.uploading), ...myFiles].forEach((f) => {
      const k = f.name + "|" + f.size;
      if (!seen.has(k)) { seen.add(k); pool.push(wireAtt(f)); }
    });
    return pool;
  };
  const toggleRcptFile = (r, f) => {
    const cur = Array.isArray(r.att) ? r.att : [];
    const on = cur.some((x) => x.name === f.name && x.size === f.size);
    updR(r.id, { att: on ? cur.filter((x) => !(x.name === f.name && x.size === f.size)) : [...cur, f] });
  };

  // ---- contacts ----
  const pickContact = (c) => {
    setRecipients((r) => r.some((x) => (x.email || "").toLowerCase() === (c.email || "").toLowerCase())
      ? r
      : [...r.filter((x) => x.email.trim()), { id: RID++, email: c.email, name: c.name || "", override: "" }]);
    setNewEmail(""); setAcIndex(-1);
  };
  const saveContact = async (c) => {
    try {
      if (c.id) {
        const res = await api(`/api/contacts/${c.id}`, { method: "PATCH", body: JSON.stringify(c) });
        if (res.error) return flash(res.error);
        setContacts((cs) => cs.map((x) => (x.id === c.id ? res.contact : x)));
        flash("Contact updated");
      } else {
        const res = await api("/api/contacts", { method: "POST", body: JSON.stringify(c) });
        if (res.error) return flash(res.error);
        setContacts((cs) => [res.contact, ...cs].sort((a, b) => (a.name || a.email || "").localeCompare(b.name || b.email || "")));
        flash("Contact added");
      }
      setEditingContact(null);
    } catch { flash("Couldn't save contact"); }
  };
  const removeContact = async (id) => {
    if (!confirm("Delete this contact?")) return;
    try { await api(`/api/contacts/${id}`, { method: "DELETE" }); } catch {}
    setContacts((cs) => cs.filter((c) => c.id !== id));
    flash("Contact deleted");
  };

  // ---- calendar notes ----
  const saveEvent = async (e) => {
    try {
      if (e.id) {
        const res = await api(`/api/events/${e.id}`, { method: "PATCH", body: JSON.stringify({ title: e.title, date: e.date }) });
        if (res.error) return flash(res.error);
        setEvents((xs) => xs.map((x) => (x.id === e.id ? res.event : x)));
        flash("Note updated");
      } else {
        const res = await api("/api/events", { method: "POST", body: JSON.stringify({ title: e.title, date: e.date }) });
        if (res.error) return flash(res.error);
        setEvents((xs) => [...xs, res.event]);
        flash("Note added");
      }
    } catch { flash("Couldn't save note"); }
  };
  const removeEvent = async (id) => {
    try { await api(`/api/events/${id}`, { method: "DELETE" }); } catch {}
    setEvents((xs) => xs.filter((x) => x.id !== id));
    flash("Note deleted");
  };

  // ---- profile / CV ----
  const saveProfile = async (p) => {
    try {
      const res = await api("/api/profile", { method: "PUT", body: JSON.stringify(p) });
      if (res.error) return flash(res.error);
      setProfile(res.profile);
      setProfileOpen(false);
      flash("Profile saved");
    } catch { flash("Couldn't save profile — try again"); }
  };
  // Upload a CV to Blob and return its metadata (small files go through the
  // server route; big ones use the client-token flow — same as attachments).
  const uploadCV = async (file) => {
    if (!file) return null;
    if (!isAllowedName(file.name)) { flash(`“${file.name}” isn't a PDF, Word, or Excel file`); return null; }
    if (file.size > MAX_BYTES) { flash(`“${file.name}” is over the 25 MB limit`); return null; }
    setCvUploading(true);
    try {
      let blob;
      if (file.size <= 4 * 1024 * 1024) {
        const fd = new FormData();
        fd.append("file", file, file.name);
        const res = await fetch("/api/upload-direct", { method: "POST", headers: { "x-app-password": localStorage.getItem("tempo_pw") || "" }, body: fd });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || data.error) throw new Error(data.error || `Upload failed (${res.status})`);
        blob = data;
      } else {
        blob = await upload(file.name, file, { access: "public", handleUploadUrl: "/api/upload", contentType: file.type || contentTypeFor(file.name), clientPayload: JSON.stringify({ pw: localStorage.getItem("tempo_pw") || "" }) });
      }
      return { url: blob.url, name: file.name, size: file.size, contentType: blob.contentType || contentTypeFor(file.name), pathname: blob.pathname };
    } catch (e) {
      console.error("CV upload failed:", e);
      flash("Couldn't upload CV — try again");
      return null;
    } finally { setCvUploading(false); }
  };

  // ---- job browse: save + apply-by-email ----
  const toggleSaveJob = (id) => {
    setSavedJobs((xs) => (xs.includes(id) ? xs.filter((x) => x !== id) : [...xs, id]));
  };
  // Apply by email: prefill the real composer with a cover note to the job's
  // contact, and auto-create a tracked application card.
  const applyToJob = (job) => {
    const first = (job.contactName || "there").split(" ")[0];
    const myName = (profile && profile.name) || "";
    const hasCV = !!(profile && profile.cv && profile.cv.url);
    const cvLine = hasCV ? " My CV is attached — I'd welcome the chance to discuss further." : " I'd welcome the chance to discuss further.";
    setSubject(`Application — ${job.title} at ${job.company}`);
    setBody(`Hi ${first},\n\nI'm writing to apply for the ${job.title} position at ${job.company}. With my background and experience, I believe I'd be a strong fit.${cvLine}\n\nBest regards,\n${myName}`);
    setRecipients([{ id: RID++, email: job.contactEmail || "", name: job.contactName || "", override: "" }]);
    // Auto-attach the saved CV (or nudge if there isn't one yet).
    if (hasCV) {
      const cv = profile.cv;
      setAttachments([{ id: "cv_" + Date.now(), name: cv.name, size: cv.size, contentType: cv.contentType, url: cv.url, pathname: cv.pathname, isCV: true }]);
    } else {
      setAttachments([]);
    }
    setView("compose");
    setAppliedJob(job);
    setJobPanelOpen(true);
    const emailNote = job.contactEmail
      ? (job.contactSource === "listing" ? " · recipient found in listing — confirm it" : "")
      : " · add the recruiter's email";
    flash((hasCV ? `Drafting to ${job.company} — CV attached` : `Drafting to ${job.company} · add your CV in Profile to auto-attach`) + emailNote);
    // track it (best effort — won't block the compose flow)
    if (!applications.some((a) => a.company === job.company && a.role === job.title)) {
      api("/api/applications", {
        method: "POST",
        body: JSON.stringify({ company: job.company, role: job.title, source: job.sourceName || job.source, link: job.applyLink || "", status: "applied" }),
      }).then((res) => { if (res && res.application) setApplications((xs) => [res.application, ...xs]); }).catch(() => {});
    }
  };

  // ---- applications tracker ----
  const saveApp = async (a) => {
    try {
      if (a.id) {
        const res = await api(`/api/applications/${a.id}`, { method: "PATCH", body: JSON.stringify(a) });
        if (res.error) return flash(res.error);
        setApplications((xs) => xs.map((x) => (x.id === a.id ? res.application : x)));
        flash("Application updated");
      } else {
        const res = await api("/api/applications", { method: "POST", body: JSON.stringify(a) });
        if (res.error) return flash(res.error);
        setApplications((xs) => [res.application, ...xs]);
        flash("Application added");
      }
      setEditingApp(null);
    } catch { flash("Couldn't save application"); }
  };
  const removeApp = async (id) => {
    try { await api(`/api/applications/${id}`, { method: "DELETE" }); } catch {}
    setApplications((xs) => xs.filter((x) => x.id !== id));
    setEditingApp(null);
    flash("Application deleted");
  };
  const STAGE_ORDER = ["applied", "replied", "interview", "offer", "rejected"];
  const moveApp = async (a, dir) => {
    const i = STAGE_ORDER.indexOf(a.status);
    const next = STAGE_ORDER[i + dir];
    if (!next) return;
    setApplications((xs) => xs.map((x) => (x.id === a.id ? { ...x, status: next } : x)));
    try { await api(`/api/applications/${a.id}`, { method: "PATCH", body: JSON.stringify({ status: next }) }); }
    catch { flash("Couldn't move card"); load(); }
  };
  // Open a prefilled "Add application" form from a sent email / conversation.
  const trackFromEmail = (e) => {
    const guessCompany = (() => {
      const dom = (e.to || "").split("@")[1] || "";
      const base = dom.split(".")[0] || "";
      return base ? base.charAt(0).toUpperCase() + base.slice(1) : "";
    })();
    const existing = applications.find((a) => a.emailId === e.id || (e.threadId && a.threadId === e.threadId));
    if (existing) { setThreadEmail(null); setEditingApp(existing); return; }
    setThreadEmail(null);
    setEditingApp({ company: guessCompany, role: e.subject || "", emailId: e.id, threadId: e.threadId || null, status: e.replied ? "replied" : "applied" });
  };
  const openThreadFromApp = (a) => {
    setEditingApp(null);
    if (a.emailId) setThreadEmail({ id: a.emailId, subject: a.role || a.company, to: a.company, threadId: a.threadId });
  };

  const valid = recipients.filter((r) => /\S+@\S+\.\S+/.test(r.email));
  const baseIso = date && time ? new Date(`${date}T${time}`) : null;
  const uploading = attachments.some((a) => a.uploading);
  const totalBytes = attachments.reduce((s, a) => s + (a.size || 0), 0);
  const canSchedule = subject.trim() && body.trim() && valid.length > 0 && baseIso && account && !uploading;
  const acMatches = newEmail.trim()
    ? contacts.filter((c) => {
        const q = newEmail.trim().toLowerCase();
        if (recipients.some((r) => (r.email || "").toLowerCase() === (c.email || "").toLowerCase())) return false;
        return (c.email || "").toLowerCase().includes(q) || (c.name || "").toLowerCase().includes(q) || (c.company || "").toLowerCase().includes(q);
      }).slice(0, 6)
    : [];

  const schedule = async () => {
    if (!canSchedule) return;
    setScheduling(true);
    try {
      const payload = {
        subject, body,
        baseSendAt: baseIso.toISOString(),
        staggerMinutes: stagger ? staggerMins : 0,
        attachments: attachments.filter((a) => !a.uploading).map(wireAtt),
        recipients: valid.map((r) => ({
          email: r.email.trim(),
          name: r.name || undefined,
          sendAt: r.override ? new Date(r.override).toISOString() : null,
          attachments: Array.isArray(r.att) ? r.att.map(wireAtt) : undefined,
        })),
      };
      const res = await api("/api/emails", { method: "POST", body: JSON.stringify(payload) });
      if (res.error) { flash(res.error); }
      else {
        flash(`${res.count} email${res.count > 1 ? "s" : ""} scheduled`);
        setSubject(""); setBody(""); setRecipients([{ id: RID++, email: "", override: "" }]); setAttachments([]);
        await load();
        setView("queue");
      }
    } catch { flash("Something went wrong — try again"); }
    finally { setScheduling(false); }
  };

  const act = async (id, action, sendAt) => {
    const res = await api(`/api/emails/${id}`, { method: "PATCH", body: JSON.stringify({ action, sendAt }) });
    if (res.error) flash(res.error);
    else { flash({ pause: "Paused", resume: "Resumed", reschedule: "Rescheduled", send: "Sent ✓" }[action] || "Updated"); await load(); }
  };
  const del = async (id) => { await api(`/api/emails/${id}`, { method: "DELETE" }); flash("Deleted"); await load(); };
  const delConfirm = async (id, label = "this email") => { if (!confirm(`Delete ${label}? It's removed from Seekers — your Gmail copy is untouched.`)) return; await del(id); };
  const refreshInbox = async () => {
    setRefreshingInbox(true);
    try {
      const ib = await api("/api/inbox?refresh=1");
      setReplies(ib.replies || []);
      const n = ib.summary?.replies || 0;
      flash(n > 0 ? `${n} new repl${n > 1 ? "ies" : "y"} found` : "No new replies");
    } catch { flash("Couldn't check replies"); }
    finally { setRefreshingInbox(false); }
  };
  const reschedule = (e) => { const v = prompt("New date & time (YYYY-MM-DD HH:MM):"); if (!v) return; const iso = new Date(v.replace(" ", "T")); if (isNaN(iso)) return flash("Couldn't read that date"); act(e.id, "reschedule", iso.toISOString()); };

  // templates
  // ---- AI draft assistant (Gemini free tier, template fallback) ----
  const draftWithAI = async (kind) => {
    setDraftMenuOpen(false);
    if (draftLoading) return;
    setDraftLoading(true);
    try {
      const r0 = recipients.find((r) => r.email) || {};
      const daysSince = appliedJob && appliedJob.id
        ? (() => { const a = applications.find((x) => x.company === appliedJob.company && x.role === appliedJob.title); return a ? Math.max(0, Math.round((Date.now() - Date.parse(a.createdAt)) / 86400000)) : 0; })()
        : 0;
      const res = await api("/api/draft", {
        method: "POST",
        body: JSON.stringify({
          kind,
          company: (appliedJob && appliedJob.company) || "",
          role: (appliedJob && appliedJob.title) || "",
          jobDescription: (appliedJob && appliedJob.desc) || "",
          recipientName: r0.name || (appliedJob && appliedJob.contactName) || "",
          myName: (profile && profile.name) || "",
          hasCV: !!(profile && profile.cv && profile.cv.url),
          tone: "professional",
          priorSubject: subject,
          priorBody: body,
          daysSince,
        }),
      });
      if (res && res.error) { flash(res.error); }
      else if (res) {
        if (res.subject) setSubject(res.subject);
        if (res.body) setBody(res.body);
        flash(res.source === "ai" ? "✨ Drafted with AI" : "Drafted from a template (AI unavailable)");
      }
    } catch { flash("Couldn't draft right now — try again"); }
    setDraftLoading(false);
  };

  const applyTemplate = (t) => {
    setSubject(t.subject || ""); setBody(t.body || "");
    setAppliedJob(null);
    setView("compose");
    flash(`Loaded \u201c${t.name}\u201d`);
    setTemplates((ts) => ts.map((x) => x.id === t.id ? { ...x, used: (x.used || 0) + 1 } : x));
    api(`/api/templates/${t.id}`, { method: "PATCH" }).catch(() => {});
  };
  const saveTemplate = async () => {
    if (!subject.trim() && !body.trim()) return flash("Add a subject or message first");
    const name = prompt("Name this template:", subject.trim().slice(0, 40));
    if (!name || !name.trim()) return;
    const res = await api("/api/templates", { method: "POST", body: JSON.stringify({ name: name.trim(), subject, body }) });
    if (res.error) flash(res.error);
    else { setTemplates((ts) => [res.template, ...ts]); flash("Template saved"); }
  };
  const removeTemplate = async (id, e) => {
    e.stopPropagation();
    if (!confirm("Delete this template?")) return;
    await api(`/api/templates/${id}`, { method: "DELETE" });
    setTemplates((ts) => ts.filter((t) => t.id !== id));
    flash("Template deleted");
  };

  /* ---------- derived ---------- */
  const byStatus = (s) => emails.filter((e) => s.includes(e.status));
  const scheduled = byStatus(["scheduled", "paused", "sending"]).sort((a, b) => new Date(a.sendAt) - new Date(b.sendAt));
  const sent = byStatus(["sent"]).sort((a, b) => new Date(b.sentAt || b.sendAt) - new Date(a.sentAt || a.sendAt));
  const failed = byStatus(["failed"]);

  // Badge counts = how many items are new since this section was last opened.
  const newCount = (sec) => {
    if (!seen) return 0;
    const s = new Set(seen[sec] || []);
    return navIdsFor(sec, emails, templates, contacts).filter((id) => !s.has(id)).length;
  };

  const NAV = [
    { id: "dashboard", label: "Dashboard" },
    { id: "jobs", label: "Find jobs" },
    { id: "queue", label: "Queue", count: newCount("queue") },
    { id: "calendar", label: "Calendar", count: newCount("calendar") },
    { id: "sent", label: "Sent", count: newCount("sent") },
    { id: "templates", label: "Templates", count: newCount("templates") },
    { id: "applications", label: "Applications", count: dueCount(applications), alert: true },
    { id: "contacts", label: "Contacts", count: newCount("contacts") },
  ];
  const HEAD = {
    dashboard: ["Dashboard", "Your job search at a glance"],
    jobs: ["Find jobs", "Aggregated roles from every major UAE board"],
    compose: ["New scheduled email", "Compose once, send on your schedule"],
    queue: ["Queue", "Emails waiting to send"],
    calendar: ["Calendar", "Everything scheduled, by day"],
    sent: ["Sent", "Delivered mail and replies"],
    templates: ["Templates", "Reusable messages for faster scheduling"],
    applications: ["Applications", "Your job search, stage by stage"],
    contacts: ["Contacts", "People you email often"],
  };

  const scheduledList = (
    <div className="card card-pad col" style={{ gap: 4 }}>
      <span className="sec-title" style={{ marginBottom: 6 }}>Scheduled · {scheduled.length}</span>
      {scheduled.length === 0 ? <div className="empty">Nothing scheduled yet.</div> : (
        <div className="elist">
          {scheduled.map((e) => (
            <div key={e.id} className="erow">
              <span className="avatar" style={{ background: colorFor(e.to) }}>{initials(e.to)}</span>
              <div className="erow-main">
                <div className="erow-subj">{e.subject}</div>
                <div className="erow-sub">{e.to} · <span className="mono">{fmtFull(e.sendAt)}</span> · {fmtRel(e.sendAt)}</div>
              </div>
              <Badge s={e.status} />
              <div className="erow-actions">
                {e.status === "scheduled" && <button className="icon-btn" title="Send now" onClick={() => act(e.id, "send")}>➤</button>}
                {e.status === "scheduled" && <button className="icon-btn" title="Pause" onClick={() => act(e.id, "pause")}>❙❙</button>}
                {e.status === "paused" && <button className="icon-btn" title="Resume" onClick={() => act(e.id, "resume")}>▶</button>}
                <button className="icon-btn" title="Reschedule" onClick={() => reschedule(e)}>🕑</button>
                <button className="icon-btn" title="Delete" onClick={() => del(e.id)}>🗑</button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );

  const failedList = failed.length > 0 && (
    <div className="card card-pad col" style={{ gap: 4 }}>
      <span className="sec-title" style={{ marginBottom: 6 }}>Failed · {failed.length}</span>
      <div className="elist">
        {failed.map((e) => (
          <div key={e.id} className="erow">
            <span className="avatar" style={{ background: "var(--red)" }}>!</span>
            <div className="erow-main"><div className="erow-subj">{e.subject}</div><div className="erow-sub" style={{ color: "var(--red)" }}>{e.error?.slice(0, 80) || "Failed"}</div></div>
            <button className="icon-btn" title="Retry" onClick={() => act(e.id, "resume")}>↻</button>
            <button className="icon-btn" title="Delete" onClick={() => del(e.id)}>🗑</button>
          </div>
        ))}
      </div>
    </div>
  );

  const repliesCard = (
    <div className="card card-pad col" style={{ gap: 4 }}>
      <div className="spread" style={{ marginBottom: 6 }}>
        <span className="sec-title">Replies · {replies.length}</span>
        <button className="btn btn-sm" onClick={refreshInbox} disabled={refreshingInbox || !account}>{refreshingInbox ? <span className="spin" /> : "Check now"}</button>
      </div>
      {replies.length === 0 ? <div className="empty">No replies yet. Answers to your sent mail show up here.</div> : (
        <div className="elist">
          {replies.map((e) => (
            <div key={e.id} className="erow click" style={{ alignItems: "flex-start" }} onClick={() => setThreadEmail(e)} title="Open conversation">
              <span className="avatar" style={{ background: colorFor(e.reply.fromEmail || e.to) }}>{initials(e.reply.from || e.reply.fromEmail || e.to)}</span>
              <div className="erow-main">
                <div className="erow-subj">{e.reply.from || e.toName} <span className="muted" style={{ fontWeight: 400, fontSize: 12.5 }}>replied · {fmtRel(e.reply.date)}</span></div>
                <div className="erow-sub">Re: {e.subject}</div>
                <div style={{ fontSize: 12.5, color: "var(--text-2)", marginTop: 4, lineHeight: 1.5, display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }}>{e.reply.snippet}</div>
              </div>
              <div className="row" style={{ gap: 8, alignItems: "center", flexShrink: 0 }} onClick={(ev) => ev.stopPropagation()}>
                <span className="badge badge-sent">↩ Reply</span>
                <button className="icon-btn" title="Delete from Seekers" onClick={() => delConfirm(e.id, "this email")}>🗑</button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );

  const sentList = (
    <div className="card card-pad col" style={{ gap: 4 }}>
      <span className="sec-title" style={{ marginBottom: 6 }}>Sent · {sent.length}</span>
      {sent.length === 0 ? <div className="empty">Nothing sent yet.</div> : (
        <div className="elist">
          {sent.slice(0, 30).map((e) => (
            <div key={e.id} className="erow click" onClick={() => setThreadEmail(e)} title="Open conversation">
              <span className="avatar" style={{ background: colorFor(e.to) }}>{initials(e.to)}</span>
              <div className="erow-main"><div className="erow-subj">{e.subject}</div><div className="erow-sub">{e.to} · sent {fmtRel(e.sentAt || e.sendAt)}</div></div>
              <div className="row" style={{ gap: 8, alignItems: "center", flexShrink: 0 }} onClick={(ev) => ev.stopPropagation()}>
                {e.replied ? <span className="badge badge-sent">↩ Replied</span> : <Badge s="sent" />}
                <button className="icon-btn" title="Delete from Seekers" onClick={() => delConfirm(e.id, "this sent email")}>🗑</button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );

  const composeView = (
    <div className="card card-pad col" style={{ gap: 16, maxWidth: 680 }}>
      <div className="spread">
        <span className="sec-title">Compose</span>
        <div className="row" style={{ gap: 8 }}>
          <button className="btn btn-sm" onClick={() => setView("templates")} title="Browse templates"><Ico d={ICONS.templates} /> Templates</button>
          <button className="btn btn-sm btn-ghost" onClick={saveTemplate} title="Save current as a template">+ Save</button>
        </div>
      </div>
      <div className="field">
        <label className="field-label">Subject</label>
        <input className="input" value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="Application — Senior Designer @ Northwind" />
      </div>
      <div className="field">
        <div className="spread">
          <label className="field-label">Message <span className="muted" style={{ fontWeight: 400 }}>· use {"{{name}}"} to personalize</span></label>
          <div className="ai-draft">
            <button type="button" className="chip ai-chip" onClick={() => setDraftMenuOpen((o) => !o)} disabled={draftLoading} style={{ gap: 6 }}>
              {draftLoading ? <span className="spin" /> : <span aria-hidden="true">✨</span>}
              {draftLoading ? "Drafting…" : "Draft with AI"}
            </button>
            {draftMenuOpen && !draftLoading && (
              <>
                <div className="ai-backdrop" onClick={() => setDraftMenuOpen(false)} />
                <div className="ai-menu">
                  <button type="button" onClick={() => draftWithAI("application")}>Application cover note</button>
                  <button type="button" onClick={() => draftWithAI("followup")}>Polite follow-up</button>
                </div>
              </>
            )}
          </div>
        </div>
        <textarea className="textarea" rows={9} value={body} onChange={(e) => setBody(e.target.value)} placeholder={"Hi {{name}},\n\nI'm reaching out about…"} />
      </div>
      <div className="field">
        <div className="spread">
          <label className="field-label">Attachments <span className="muted" style={{ fontWeight: 400 }}>· PDF, Word &amp; Excel · up to 25 MB</span></label>
          <button type="button" className="chip" onClick={() => setFilesOpen(true)} style={{ gap: 6 }}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11Z"/></svg>
            My files
          </button>
        </div>
        <label className={"dropzone" + (dragOver ? " over" : "")}
          onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
          onDragLeave={(e) => { e.preventDefault(); setDragOver(false); }}
          onDrop={(e) => { e.preventDefault(); setDragOver(false); handleFiles(e.dataTransfer.files); }}>
          <input type="file" accept={ACCEPT} multiple style={{ display: "none" }} onChange={(e) => { handleFiles(e.target.files); e.target.value = ""; }} />
          <span className="dz-ico"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m5 12 7-7 7 7M12 19V5"/></svg></span>
          <span className="dz-main"><b>Drop files here</b> or <span className="dz-link">browse</span></span>
        </label>
        {attachments.length > 0 && (
          <div className="att-list">
            {attachments.map((a) => (
              <div key={a.id} className="att-row">
                <FileBadge name={a.name} />
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div className="att-name">{a.name}</div>
                  <div className="att-sub mono">{a.uploading ? "Uploading…" : fmtBytes(a.size)}{a.fromLibrary && !a.uploading ? " · from My files" : ""}</div>
                </div>
                {a.uploading ? <span className="spin" /> : <button type="button" className="icon-btn" title="Remove" onClick={() => removeAttachment(a.id)}>✕</button>}
              </div>
            ))}
          </div>
        )}
        {attachments.length > 0 && (
          <div className="spread" style={{ fontSize: 12 }}>
            <span className="muted">{attachments.length} file{attachments.length > 1 ? "s" : ""} · attached to everyone</span>
            <span className="mono" style={{ color: totalBytes > MAX_BYTES ? "var(--red)" : "var(--text-3)", fontWeight: totalBytes > MAX_BYTES ? 600 : 400 }}>{fmtBytes(totalBytes)} / 25 MB</span>
          </div>
        )}
      </div>
      <div className="field">
        <label className="field-label">Recipients · {valid.length}</label>
        <div className="row" style={{ gap: 8 }}>
          <div className="ac-wrap" style={{ position: "relative", flex: 1 }}>
            <input className="input" style={{ width: "100%" }} value={newEmail}
              onChange={(e) => { setNewEmail(e.target.value); setAcIndex(-1); }}
              onKeyDown={(e) => {
                if (acMatches.length) {
                  if (e.key === "ArrowDown") { e.preventDefault(); setAcIndex((i) => Math.min(i + 1, acMatches.length - 1)); return; }
                  if (e.key === "ArrowUp") { e.preventDefault(); setAcIndex((i) => Math.max(i - 1, 0)); return; }
                  if (e.key === "Enter" && acIndex >= 0) { e.preventDefault(); pickContact(acMatches[acIndex]); return; }
                  if (e.key === "Escape") { setAcIndex(-1); return; }
                }
                if (e.key === "Enter") { e.preventDefault(); addRecipient(); }
              }}
              placeholder="name@email.com  ·  or search contacts" />
            {acMatches.length > 0 && (
              <div className="ac-menu">
                {acMatches.map((c, i) => (
                  <button type="button" key={c.id} className={"ac-item" + (i === acIndex ? " active" : "")}
                    onMouseDown={(e) => { e.preventDefault(); pickContact(c); }}
                    onMouseEnter={() => setAcIndex(i)}>
                    <span className="avatar" style={{ width: 26, height: 26, fontSize: 10, background: colorFor(c.email) }}>{initials(c.name || c.email)}</span>
                    <span style={{ minWidth: 0, flex: 1 }}>
                      <span className="ac-name">{c.name || c.email}</span>
                      <span className="ac-sub">{c.email}{c.company ? " · " + c.company : ""}</span>
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
          <button className="btn" onClick={addRecipient} style={{ flexShrink: 0 }}>Add</button>
        </div>
        <div className="col" style={{ gap: 8, marginTop: 4, maxHeight: 230, overflowY: "auto" }}>
          {recipients.filter((r) => r.email || recipients.length === 1).map((r) => {
            const ok = /\S+@\S+\.\S+/.test(r.email);
            return (
              <div key={r.id} className="rcpt">
                <div className="row" style={{ gap: 9 }}>
                  {ok ? <span className="avatar" style={{ background: colorFor(r.email) }}>{initials(r.name || r.email)}</span>
                      : <span className="avatar" style={{ background: "var(--surface-3)", color: "var(--text-3)" }}>?</span>}
                  <div style={{ flex: 1, minWidth: 0 }}>
                    {r.name && <div style={{ fontSize: 12.5, fontWeight: 640, lineHeight: 1.2 }}>{r.name}</div>}
                    <input className="input" value={r.email} onChange={(e) => updR(r.id, { email: e.target.value })} placeholder="email address" style={{ border: "none", background: "transparent", padding: 0, height: r.name ? 20 : 30, fontWeight: 540, fontSize: r.name ? 12.5 : 14.5, color: r.name ? "var(--text-3)" : "var(--text)" }} />
                  </div>
                  <button className="icon-btn" onClick={() => rmR(r.id)}>✕</button>
                </div>
                {ok && (
                  <div className="row" style={{ gap: 8, borderTop: "1px dashed var(--line)", paddingTop: 8 }}>
                    <span className="muted" style={{ fontSize: 12.5 }}>Send time:</span>
                    {r.override
                      ? <><input type="datetime-local" className="input mono" value={r.override} onChange={(e) => updR(r.id, { override: e.target.value })} style={{ height: 32, fontSize: 12.5, padding: "0 8px" }} /><button className="icon-btn" onClick={() => updR(r.id, { override: "" })}>✕</button></>
                      : <button className="chip" onClick={() => updR(r.id, { override: `${date}T${time}` })}>use default · set custom</button>}
                  </div>
                )}
                {ok && (attachments.filter((a) => !a.uploading).length > 0 || Array.isArray(r.att)) && (
                  <div className="rcpt-att">
                    <button type="button" className="rcpt-att-head" onClick={() => updR(r.id, { att: Array.isArray(r.att) ? undefined : attachments.filter((a) => !a.uploading).map(wireAtt) })}>
                      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke={Array.isArray(r.att) ? "var(--accent-text)" : "var(--text-3)"} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48"/></svg>
                      <span style={{ color: Array.isArray(r.att) ? "var(--accent-text)" : "var(--text-3)", fontWeight: Array.isArray(r.att) ? 600 : 520, fontSize: 12 }}>
                        {Array.isArray(r.att) ? `Custom · ${r.att.length} file${r.att.length === 1 ? "" : "s"}` : `Shared · ${attachments.filter((a) => !a.uploading).length} file${attachments.filter((a) => !a.uploading).length === 1 ? "" : "s"}`}
                      </span>
                      <span className="muted" style={{ fontSize: 11.5 }}>· {Array.isArray(r.att) ? "reset to shared" : "customize"}</span>
                    </button>
                    {Array.isArray(r.att) && (
                      <div className="rcpt-att-pick">
                        {recipientPool().length === 0 && <span className="muted" style={{ fontSize: 12 }}>Attach files above or from My files first.</span>}
                        {recipientPool().map((f) => {
                          const on = r.att.some((x) => x.name === f.name && x.size === f.size);
                          return (
                            <button key={f.name + f.size} type="button" className={"att-tog" + (on ? " on" : "")} onClick={() => toggleRcptFile(r, f)} title={f.name}>
                              <span className="att-tog-dot" style={{ background: fileInfo(f.name).color }} />
                              <span className="att-tog-name">{f.name}</span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
      <div className="divider" />
      <div className="row" style={{ gap: 12, flexWrap: "wrap" }}>
        <div className="field"><label className="field-label">Date</label><input type="date" className="input mono" value={date} onChange={(e) => setDate(e.target.value)} /></div>
        <div className="field"><label className="field-label">Time</label><input type="time" className="input mono" value={time} onChange={(e) => setTime(e.target.value)} /></div>
        <label className="row" style={{ gap: 8, marginTop: 20, cursor: "pointer" }}>
          <input type="checkbox" checked={stagger} onChange={(e) => setStagger(e.target.checked)} style={{ width: 17, height: 17, accentColor: "var(--accent)" }} />
          <span style={{ fontSize: 13.5, fontWeight: 540 }}>Stagger</span>
        </label>
        {stagger && <div className="row" style={{ gap: 6, marginTop: 20 }}><input type="number" className="input mono" value={staggerMins} min={1} onChange={(e) => setStaggerMins(+e.target.value || 1)} style={{ width: 70, height: 36 }} /><span className="muted" style={{ fontSize: 13 }}>min apart</span></div>}
      </div>
      <button className="btn btn-primary btn-lg" disabled={!canSchedule || scheduling} onClick={schedule}>
        {scheduling ? <span className="spin" /> : `Schedule ${valid.length > 1 ? `all ${valid.length}` : "email"}`}
      </button>
      {!account && <p className="muted" style={{ fontSize: 12.5, textAlign: "center" }}>Connect Gmail first.</p>}
    </div>
  );

  // Read-only job context shown beside the composer when applying by email.
  const jobPanelSalary = appliedJob && (appliedJob.salaryLabel || (appliedJob.salaryMin != null ? `AED ${appliedJob.salaryMin}–${appliedJob.salaryMax}k/mo` : null));
  const jobPanelSource = appliedJob && (appliedJob.sourceName || appliedJob.source || "Job board");
  const jobPanel = appliedJob && (
    <aside className="compose-jobpanel">
      <div className="cjp-head">
        <div className="cjp-title-row">
          {appliedJob.logoUrl
            ? <span className="job-logo" style={{ width: 36, height: 36, background: "#fff", padding: 4, overflow: "hidden" }}><img src={appliedJob.logoUrl} alt="" style={{ width: "100%", height: "100%", objectFit: "contain", borderRadius: 6 }} /></span>
            : <span className="job-logo" style={{ width: 36, height: 36, fontSize: 14, background: appliedJob.logoBg }}>{appliedJob.coInitial}</span>}
          <div style={{ minWidth: 0 }}>
            <div className="cjp-title">{appliedJob.title}</div>
            <div className="muted" style={{ fontSize: 12.5 }}>{appliedJob.company}{appliedJob.city ? " · " + appliedJob.city : ""}</div>
          </div>
        </div>
        <button className="icon-btn" title="Hide description" onClick={() => setJobPanelOpen(false)}>✕</button>
      </div>

      <div className="job-tags" style={{ marginBottom: 4 }}>
        <span className={"chip-mini" + (jobPanelSalary ? "" : " chip-muted")}>{jobPanelSalary || "Salary undisclosed"}</span>
        <span className="chip-mini">{appliedJob.mode}</span>
        <span className="chip-mini">{appliedJob.type}</span>
      </div>

      <div className="cjp-src">
        <span className="src-chip"><span className="src-dot" style={{ background: appliedJob.sourceColor || "#475569" }} />{jobPanelSource}</span>
        {appliedJob.applyLink && <a className="job-link" href={appliedJob.applyLink} target="_blank" rel="noopener noreferrer">Original posting ↗</a>}
      </div>

      {appliedJob.contactEmail && (
        <div className="cjp-note">
          Sending to <b>{appliedJob.contactEmail}</b>{appliedJob.contactSource === "listing" ? " — found in this listing, confirm it's right." : "."}
        </div>
      )}

      {appliedJob.desc && <><div className="cjp-sec-t">About the role</div><p className="cjp-desc">{appliedJob.desc}</p></>}
      {appliedJob.reqs && appliedJob.reqs.length > 0 && (
        <><div className="cjp-sec-t">What you'll bring</div><ul className="job-reqs" style={{ paddingLeft: 16 }}>{appliedJob.reqs.map((r, i) => <li key={i} style={{ fontSize: 13 }}>{r}</li>)}</ul></>
      )}
      {appliedJob.tags && appliedJob.tags.length > 0 && (
        <><div className="cjp-sec-t">Skills</div><div className="job-tags">{appliedJob.tags.map((t, i) => <span key={i} className="chip-mini">{t}</span>)}</div></>
      )}
    </aside>
  );

  const composeWithContext = (
    appliedJob ? (
      <div className="compose-split">
        {composeView}
        {jobPanelOpen
          ? jobPanel
          : <button className="cjp-reopen" onClick={() => setJobPanelOpen(true)} title="Show job description">Job ›</button>}
      </div>
    ) : composeView
  );

  const templatesView = (
    templates.length === 0 ? <div className="card card-pad"><div className="empty">No templates yet. Write an email in Compose, then “+ Save”.</div></div> : (
      <div className="tpl-grid">
        {templates.map((t) => (
          <div key={t.id} className="tpl-card">
            <div className="row" style={{ gap: 11, alignItems: "flex-start" }}>
              <span className="tpl-icon" style={{ background: (t.accent || "#6366f1") + "22", color: t.accent || "#6366f1" }}><Ico d={ICONS.templates} /></span>
              <div className="col" style={{ gap: 1, flex: 1, minWidth: 0 }}>
                <span style={{ fontWeight: 650, fontSize: 15 }}>{t.name}</span>
                <span className="muted" style={{ fontSize: 12.5 }}>Used {t.used || 0}×</span>
              </div>
              <button className="tpl-x" onClick={(e) => removeTemplate(t.id, e)} title="Delete template" style={{ width: 22, height: 22, fontSize: 11 }}>✕</button>
            </div>
            <div className="tpl-subj">{t.subject || "(no subject)"}</div>
            <div className="tpl-preview">{t.body || ""}</div>
            <button className="btn" style={{ width: "100%" }} onClick={() => applyTemplate(t)}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ marginRight: 6 }}><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>
              Use template
            </button>
          </div>
        ))}
      </div>
    )
  );

  const contactsView = (
    <div className="card card-pad col" style={{ gap: 4, maxWidth: 680 }}>
      <div className="spread" style={{ marginBottom: 6 }}>
        <span className="sec-title">Contacts · {contacts.length}</span>
        <button className="btn btn-sm btn-primary" onClick={() => setEditingContact({})}>+ Add contact</button>
      </div>
      {contacts.length === 0 ? <div className="empty">No contacts yet. Add people you email often — they'll show up as you type a recipient.</div> : (
        <div className="elist">
          {contacts.map((c) => (
            <div key={c.id} className="erow">
              <span className="avatar" style={{ background: colorFor(c.email) }}>{initials(c.name || c.email)}</span>
              <div className="erow-main">
                <div className="erow-subj">{c.name || c.email}</div>
                <div className="erow-sub">{c.email}{c.company ? " · " + c.company : ""}</div>
              </div>
              <div className="erow-actions">
                <button className="icon-btn" title="Use in a new email" onClick={() => { setAppliedJob(null); pickContact(c); setView("compose"); }}>➤</button>
                <button className="icon-btn" title="Edit" onClick={() => setEditingContact(c)}>✎</button>
                <button className="icon-btn" title="Delete" onClick={() => removeContact(c.id)}>🗑</button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );

  /* ---------- app shell ---------- */
  const GATED = ["dashboard", "queue", "calendar", "sent", "applications", "contacts"];
  const gated = !account && GATED.includes(view);
  return (
    <div className="app">
      <aside className="sidebar">
        <div className="side-brand">
          <div className="brand-mark"><svg width="30" height="30" viewBox="0 0 30 30" fill="none"><circle cx="15" cy="15" r="13.5" stroke="currentColor" strokeWidth="1.6"/><path d="M15 4 L17.4 15 L15 13 L12.6 15 Z" fill="currentColor"/><path d="M15 26 L12.6 15 L15 17 L17.4 15 Z" fill="currentColor" opacity="0.4"/><circle cx="15" cy="15" r="2" fill="currentColor"/></svg></div>
          <span className="brand-name">Seekers</span>
        </div>
        {NAV.map((n) => (
          <button key={n.id} className={`nav-item${view === n.id || (n.id === "compose" && view === "compose") ? " active" : ""}`} onClick={() => setView(n.id)}>
            <Ico d={ICONS[n.id]} />
            {n.label}
            {n.count > 0 && <span className={"nav-count" + (n.alert ? " nav-count-alert" : "")}>{n.count}</span>}
          </button>
        ))}
        <div className="side-spacer" />
        <div className="side-foot">
          <button className="theme-toggle" onClick={() => setTheme(theme === "dark" ? "light" : "dark")}>
            {theme === "dark"
              ? <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>
              : <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79Z"/></svg>}
            {theme === "dark" ? "Dark" : "Light"} mode
            <span className="tt-track"><span className="tt-knob" /></span>
          </button>
          {account ? (
            <div className="spread" style={{ gap: 6 }}>
              <button className="side-acct side-acct-btn" title="Profile & settings" onClick={() => setProfileOpen(true)}>
                <span className="avatar" style={{ background: colorFor(account.email) }}>{initials(account.email)}</span>
                <div className="who"><div className="who-name">{account.email.split("@")[0]}</div><div className="who-mail">{account.email}</div></div>
              </button>
              <button className="icon-btn" title="Disconnect" onClick={disconnect} style={{ flexShrink: 0 }}>⏻</button>
            </div>
          ) : (
            <button className="btn btn-sm btn-primary" onClick={connectGmail} style={{ width: "100%", gap: 8 }}>
              <svg width="15" height="15" viewBox="0 0 24 24"><path fill="#fff" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.27-4.74 3.27-8.1z" opacity="0.95"/><path fill="#fff" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84A11 11 0 0 0 12 23z" opacity="0.8"/><path fill="#fff" d="M5.84 14.1a6.6 6.6 0 0 1 0-4.2V7.06H2.18a11 11 0 0 0 0 9.88l3.66-2.84z" opacity="0.65"/><path fill="#fff" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84C6.71 7.31 9.14 5.38 12 5.38z" opacity="0.9"/></svg>
              Sign in with Gmail
            </button>
          )}
        </div>
      </aside>

      <main className="main">
        <div className="page-head">
          <div>
            <div className="page-title">{HEAD[view][0]}</div>
            <div className="page-sub">{HEAD[view][1]}</div>
          </div>
          {(view === "compose" || view === "templates" || (view === "queue" && !gated)) && (
            <button className="btn btn-primary" onClick={() => { setAppliedJob(null); setView("compose"); }} style={{ visibility: view === "compose" ? "hidden" : "visible" }}>+ New email</button>
          )}
        </div>

        {banner && <div className={`banner ${banner.cls}${banner.leaving ? " leaving" : ""}`}>{banner.text}</div>}
        {!account && !gated && view !== "compose" && <div className="banner banner-err">Connect your Gmail in the sidebar to start scheduling. Nothing sends until you do.</div>}

        {gated && <GateScreen view={view} onConnect={connectGmail} onBrowse={() => setView("jobs")} />}
        {!gated && view === "dashboard" && <Dashboard emails={emails} account={account} applications={applications} onNew={() => { setAppliedJob(null); setView("compose"); }} onView={setView} onOpenApp={(a) => setEditingApp(a)} />}
        {view === "jobs" && <Jobs saved={savedJobs} onToggleSave={toggleSaveJob} onApply={applyToJob} />}
        {!gated && view === "applications" && <Applications applications={applications} onAdd={() => setEditingApp({})} onEdit={(a) => setEditingApp(a)} onMove={moveApp} />}
        {view === "compose" && composeWithContext}
        {!gated && view === "queue" && <div className="col" style={{ gap: 20 }}>{scheduledList}{failedList}</div>}
        {!gated && view === "calendar" && <Calendar emails={emails} events={events} onSaveEvent={saveEvent} onDeleteEvent={removeEvent} onDeleteEmail={del} />}
        {!gated && view === "sent" && <div className="col" style={{ gap: 20 }}>{repliesCard}{sentList}</div>}
        {view === "templates" && templatesView}
        {!gated && view === "contacts" && contactsView}
      </main>

      {toast && <div className="toast">{toast}</div>}

      {editingContact && (
        <ContactModal initial={editingContact} onSave={saveContact} onClose={() => setEditingContact(null)} />
      )}

      {threadEmail && (
        <ThreadModal email={threadEmail} api={api} flash={flash} onSent={load} onTrack={trackFromEmail} onClose={() => setThreadEmail(null)} />
      )}

      {editingApp && (
        <ApplicationModal initial={editingApp} onSave={saveApp} onDelete={removeApp} onOpenThread={openThreadFromApp} onClose={() => setEditingApp(null)} />
      )}

      {profileOpen && (
        <ProfileModal
          initial={profile || {}}
          onUpload={uploadCV}
          uploading={cvUploading}
          onSave={saveProfile}
          onClose={() => setProfileOpen(false)}
        />
      )}

      {filesOpen && (
        <div className="modal-scrim" onMouseDown={() => setFilesOpen(false)}>
          <div className="modal" style={{ maxWidth: 540 }} onMouseDown={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <div>
                <div className="sec-title">My files</div>
                <div className="muted" style={{ fontSize: 13, marginTop: 2 }}>Saved documents — attach with one click.</div>
              </div>
              <button className="icon-btn" onClick={() => setFilesOpen(false)}>✕</button>
            </div>
            <div className="col" style={{ gap: 8 }}>
              {myFiles.length === 0 && <div className="empty" style={{ padding: "22px 10px" }}>No saved files yet. Upload one below — it'll attach and stay here for next time.</div>}
              {myFiles.map((f) => {
                const on = attachments.some((a) => a.fileId === f.id || (a.name === f.name && a.size === f.size));
                return (
                  <div key={f.id} className={"myfile" + (on ? " on" : "")}>
                    <button type="button" className="myfile-main" onClick={() => attachFromLibrary(f)}>
                      <FileBadge name={f.name} />
                      <span style={{ minWidth: 0, flex: 1, textAlign: "left" }}>
                        <span className="att-name" style={{ display: "block" }}>{f.name}</span>
                        <span className="att-sub mono" style={{ display: "block" }}>{fmtBytes(f.size)} · used {f.used || 0}×</span>
                      </span>
                      <span className={"myfile-check" + (on ? " on" : "")}>{on ? "✓" : "+"}</span>
                    </button>
                    <button type="button" className="icon-btn" title="Delete from My files" onClick={() => deleteMyFile(f.id)}>🗑</button>
                  </div>
                );
              })}
              <label className="myfile-upload">
                <input type="file" accept={ACCEPT} multiple style={{ display: "none" }} onChange={(e) => { handleFiles(e.target.files, { save: true }); e.target.value = ""; }} />
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m5 12 7-7 7 7M12 19V5"/></svg>
                Upload a new file to My files
              </label>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
