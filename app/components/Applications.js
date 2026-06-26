"use client";
import { useState } from "react";

export const STAGES = [
  { id: "applied", label: "Applied" },
  { id: "replied", label: "Replied" },
  { id: "interview", label: "Interview" },
  { id: "offer", label: "Offer" },
  { id: "rejected", label: "Rejected" },
];
const STAGE_IDS = STAGES.map((s) => s.id);
const OPEN = ["applied", "replied", "interview"]; // stages that still need follow-up

const todayStr = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const fmtDate = (s) => {
  if (!s) return "";
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-US", { month: "short", day: "numeric" });
};
export const isDue = (app) => !!app.nextFollowUpAt && OPEN.includes(app.status) && app.nextFollowUpAt <= todayStr();
export const dueCount = (apps) => apps.filter(isDue).length;

// Add / edit / delete an application.
export function ApplicationModal({ initial, onSave, onDelete, onOpenThread, onClose }) {
  const [f, setF] = useState({
    company: initial.company || "",
    role: initial.role || "",
    source: initial.source || "",
    link: initial.link || "",
    status: initial.status || "applied",
    nextFollowUpAt: initial.nextFollowUpAt || "",
    notes: initial.notes || "",
  });
  const set = (k, v) => setF((p) => ({ ...p, [k]: v }));
  const ok = f.company.trim().length > 0;
  return (
    <div className="modal-scrim" onMouseDown={onClose}>
      <div className="modal" style={{ maxWidth: 460 }} onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <div className="sec-title">{initial.id ? "Edit application" : "Add application"}</div>
          <button className="icon-btn" onClick={onClose}>✕</button>
        </div>
        <div className="col" style={{ gap: 12 }}>
          <div className="field"><label className="field-label">Company *</label><input className="input" value={f.company} onChange={(e) => set("company", e.target.value)} placeholder="Brightloop" autoFocus /></div>
          <div className="row" style={{ gap: 12 }}>
            <div className="field" style={{ flex: 1 }}><label className="field-label">Role</label><input className="input" value={f.role} onChange={(e) => set("role", e.target.value)} placeholder="Support Specialist" /></div>
            <div className="field" style={{ flex: 1 }}><label className="field-label">Source</label><input className="input" value={f.source} onChange={(e) => set("source", e.target.value)} placeholder="LinkedIn" /></div>
          </div>
          <div className="field"><label className="field-label">Job link</label><input className="input" value={f.link} onChange={(e) => set("link", e.target.value)} placeholder="https://…" /></div>
          <div className="row" style={{ gap: 12 }}>
            <div className="field" style={{ flex: 1 }}>
              <label className="field-label">Stage</label>
              <select className="input" value={f.status} onChange={(e) => set("status", e.target.value)}>
                {STAGES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
              </select>
            </div>
            <div className="field" style={{ flex: 1 }}><label className="field-label">Next follow-up</label><input type="date" className="input" value={f.nextFollowUpAt} onChange={(e) => set("nextFollowUpAt", e.target.value)} /></div>
          </div>
          <div className="field"><label className="field-label">Notes</label><textarea className="textarea" rows={3} value={f.notes} onChange={(e) => set("notes", e.target.value)} placeholder="Recruiter name, referral, next step…" /></div>
          {initial.emailId && onOpenThread && (
            <button className="btn btn-sm" style={{ alignSelf: "flex-start" }} onClick={() => onOpenThread(initial)}>↩ View conversation</button>
          )}
          <div className="row" style={{ gap: 10, justifyContent: "space-between", marginTop: 4 }}>
            <span>{initial.id && <button className="btn btn-ghost btn-danger" onClick={() => onDelete(initial.id)}>Delete</button>}</span>
            <span className="row" style={{ gap: 10 }}>
              <button className="btn btn-ghost" onClick={onClose}>Cancel</button>
              <button className="btn btn-primary" disabled={!ok} onClick={() => onSave({ ...initial, ...f, company: f.company.trim() })}>Save</button>
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function Applications({ applications, onAdd, onEdit, onMove }) {
  const byStage = {};
  for (const s of STAGE_IDS) byStage[s] = [];
  for (const a of applications) (byStage[a.status] || byStage.applied).push(a);

  return (
    <div className="col" style={{ gap: 16 }}>
      <div className="spread">
        <span className="muted" style={{ fontSize: 13.5 }}>{applications.length} application{applications.length === 1 ? "" : "s"} · {dueCount(applications)} follow-up{dueCount(applications) === 1 ? "" : "s"} due</span>
        <button className="btn btn-primary btn-sm" onClick={onAdd}>+ Add application</button>
      </div>
      {applications.length === 0 ? (
        <div className="card card-pad"><div className="empty">No applications yet. Add one, or open a Sent email and choose <b>Track as application</b>.</div></div>
      ) : (
        <div className="board">
          {STAGES.map((s) => (
            <div className="board-col" key={s.id}>
              <div className={`board-head stage-${s.id}`}><span className="board-dot" />{s.label}<span className="board-count">{byStage[s.id].length}</span></div>
              <div className="board-list">
                {byStage[s.id].map((a) => {
                  const due = isDue(a);
                  const idx = STAGE_IDS.indexOf(a.status);
                  return (
                    <div key={a.id} className="appcard" onClick={() => onEdit(a)}>
                      <div className="appcard-top">
                        <span className="appcard-co">{a.company}</span>
                        {due && <span className="appcard-due">Due</span>}
                      </div>
                      {a.role && <div className="appcard-role">{a.role}</div>}
                      {(a.source || a.nextFollowUpAt) && (
                        <div className="appcard-meta">
                          {a.source && <span className="chip-mini">{a.source}</span>}
                          {a.nextFollowUpAt && OPEN.includes(a.status) && <span className={"appcard-fu" + (due ? " due" : "")}>↻ {fmtDate(a.nextFollowUpAt)}</span>}
                        </div>
                      )}
                      <div className="appcard-foot" onClick={(e) => e.stopPropagation()}>
                        <button className="appcard-move" title="Move back" disabled={idx <= 0} onClick={() => onMove(a, -1)}>‹</button>
                        {a.emailId && <span className="appcard-linked" title="Has a linked conversation">✉</span>}
                        <button className="appcard-move" title="Move forward" disabled={idx >= STAGE_IDS.length - 1} onClick={() => onMove(a, 1)}>›</button>
                      </div>
                    </div>
                  );
                })}
                {byStage[s.id].length === 0 && <div className="board-empty">—</div>}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
