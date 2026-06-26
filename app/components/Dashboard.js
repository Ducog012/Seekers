"use client";

import { isDue } from "./Applications";

const fmtRel = (iso) => {
  if (!iso) return "";
  const diff = new Date(iso) - new Date();
  const m = Math.round(diff / 60000), h = Math.round(diff / 3600000), d = Math.round(diff / 86400000);
  if (Math.abs(m) < 60) return m <= 0 ? `${-m}m ago` : `in ${m}m`;
  if (Math.abs(h) < 24) return h < 0 ? `${-h}h ago` : `in ${h}h`;
  return d < 0 ? `${-d}d ago` : `in ${d}d`;
};
const fmtFull = (iso) => iso ? new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "—";
const AV = ["#6366f1","#0ea5e9","#10b981","#f59e0b","#ec4899","#8b5cf6","#ef4444","#14b8a6","#f97316","#3b82f6"];
const colorFor = (s = "?") => { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0; return AV[h % AV.length]; };
const initials = (s = "?") => s.split(/[\s@.]+/).filter(Boolean).slice(0, 2).map((x) => x[0].toUpperCase()).join("");
const STAGE_LABEL = { applied: "Applied", replied: "Replied", interview: "Interview", offer: "Offer", rejected: "Rejected" };
const fmtDue = (s) => {
  if (!s) return "";
  const [y, m, d] = s.split("-").map(Number);
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const diff = Math.round((new Date(y, m - 1, d) - today) / 86400000);
  if (diff < 0) return `${-diff}d overdue`;
  if (diff === 0) return "today";
  return `in ${diff}d`;
};

export default function Dashboard({ emails, account, applications = [], onNew, onView, onOpenApp }) {
  const scheduled = emails.filter((e) => ["scheduled", "paused", "sending"].includes(e.status));
  const sent = emails.filter((e) => e.status === "sent");
  const failed = emails.filter((e) => e.status === "failed");
  const repliedCount = sent.filter((e) => e.replied).length;
  const next = [...scheduled].sort((a, b) => new Date(a.sendAt) - new Date(b.sendAt))[0];
  const recentSent = [...sent].sort((a, b) => new Date(b.sentAt || b.sendAt) - new Date(a.sentAt || a.sendAt)).slice(0, 6);
  const due = applications
    .filter(isDue)
    .sort((a, b) => (a.nextFollowUpAt || "").localeCompare(b.nextFollowUpAt || ""));

  const stats = [
    { label: "Scheduled", num: scheduled.length, foot: next ? `next ${fmtRel(next.sendAt)}` : "nothing queued" },
    { label: "Sent", num: sent.length, foot: sent.length ? `last ${fmtRel((recentSent[0] || {}).sentAt)}` : "none yet" },
    { label: "Replies", num: repliedCount, foot: repliedCount ? "in your inbox" : "none yet" },
    { label: "Follow-ups", num: due.length, foot: due.length ? `${due.length} need${due.length === 1 ? "s" : ""} a nudge` : "all caught up" },
  ];

  return (
    <div className="col" style={{ gap: 0 }}>
      <div className="stat-grid">
        {stats.map((s) => (
          <div className="stat" key={s.label}>
            <div className="stat-label">{s.label}</div>
            <div className="stat-num">{s.num}</div>
            <div className="stat-foot">{s.foot}</div>
          </div>
        ))}
      </div>

      <div className="dash-grid">
        <div className="card card-pad col" style={{ gap: 12 }}>
          <span className="sec-title">Next up</span>
          {!account ? (
            <div className="empty">Connect Gmail to start scheduling.</div>
          ) : next ? (
            <div className="erow" style={{ borderBottom: "none", padding: "4px 0" }}>
              <span className="avatar" style={{ background: colorFor(next.to) }}>{initials(next.to)}</span>
              <div className="erow-main">
                <div className="erow-subj">{next.subject}</div>
                <div className="erow-sub">{next.to} · <span className="mono">{fmtFull(next.sendAt)}</span> · {fmtRel(next.sendAt)}</div>
              </div>
            </div>
          ) : (
            <div className="empty">Nothing scheduled. <span style={{ color: "var(--accent-text)", cursor: "pointer", fontWeight: 600 }} onClick={onNew}>Schedule one →</span></div>
          )}
          {failed.length > 0 && <div className="stat-foot" style={{ color: "var(--red)" }}>{failed.length} failed — check the Queue.</div>}
          <button className="btn btn-primary" style={{ alignSelf: "flex-start" }} onClick={onNew}>+ New scheduled email</button>
        </div>

        <div className="card card-pad col" style={{ gap: 6 }}>
          <div className="spread"><span className="sec-title">Recent sent</span>{sent.length > 6 && <button className="btn btn-sm btn-ghost" onClick={() => onView("sent")}>View all</button>}</div>
          {recentSent.length === 0 ? (
            <div className="empty">Nothing sent yet.</div>
          ) : (
            <div className="elist">
              {recentSent.map((e) => (
                <div key={e.id} className="erow">
                  <span className="avatar" style={{ background: colorFor(e.to) }}>{initials(e.to)}</span>
                  <div className="erow-main"><div className="erow-subj">{e.subject}</div><div className="erow-sub">{e.to} · sent {fmtRel(e.sentAt || e.sendAt)}</div></div>
                  {e.replied ? <span className="badge badge-sent">↩ Replied</span> : <span className="badge badge-sent"><span className="bdot" />Sent</span>}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {due.length > 0 && (
        <div className="card card-pad col" style={{ gap: 6, marginTop: 18, borderColor: "var(--amber)" }}>
          <div className="spread">
            <span className="sec-title">Follow-ups due · {due.length}</span>
            <button className="btn btn-sm btn-ghost" onClick={() => onView("applications")}>Open tracker</button>
          </div>
          <div className="elist">
            {due.slice(0, 6).map((a) => (
              <div key={a.id} className="erow click" onClick={() => (onOpenApp ? onOpenApp(a) : onView("applications"))} title="Open application">
                <span className="avatar" style={{ background: colorFor(a.company) }}>{initials(a.company)}</span>
                <div className="erow-main">
                  <div className="erow-subj">{a.company}{a.role ? <span className="muted" style={{ fontWeight: 400 }}> · {a.role}</span> : null}</div>
                  <div className="erow-sub">{STAGE_LABEL[a.status] || a.status}{a.source ? ` · ${a.source}` : ""}</div>
                </div>
                <span className="badge" style={{ background: "var(--amber-soft)", color: "var(--amber)", flexShrink: 0 }}>↻ {fmtDue(a.nextFollowUpAt)}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
