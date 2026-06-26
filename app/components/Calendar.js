"use client";
import { useState } from "react";

const pad = (n) => String(n).padStart(2, "0");
const localKey = (dt) => `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}`;
const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const fmtDay = (key) => {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
};

// Add / edit / delete a personal all-day note.
function EventModal({ initial, onSave, onDelete, onClose }) {
  const [title, setTitle] = useState(initial.title || "");
  const [date, setDate] = useState(initial.date || "");
  const ok = title.trim() && /^\d{4}-\d{2}-\d{2}$/.test(date);
  const submit = () => { if (ok) onSave({ ...initial, title: title.trim(), date }); };
  return (
    <div className="modal-scrim" onMouseDown={onClose}>
      <div className="modal" style={{ maxWidth: 420 }} onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <div>
            <div className="sec-title">{initial.id ? "Edit note" : "Add note"}</div>
            {date && <div className="muted" style={{ fontSize: 13, marginTop: 2 }}>{fmtDay(date)}</div>}
          </div>
          <button className="icon-btn" onClick={onClose}>✕</button>
        </div>
        <div className="col" style={{ gap: 12 }}>
          <div className="field">
            <label className="field-label">Title *</label>
            <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Interview with Brightloop" autoFocus onKeyDown={(e) => { if (e.key === "Enter") submit(); }} />
          </div>
          <div className="field">
            <label className="field-label">Date</label>
            <input type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} />
          </div>
          <div className="row" style={{ gap: 10, justifyContent: "space-between", marginTop: 4 }}>
            <span>{initial.id && <button className="btn btn-ghost btn-danger" onClick={() => onDelete(initial.id)}>Delete</button>}</span>
            <span className="row" style={{ gap: 10 }}>
              <button className="btn btn-ghost" onClick={onClose}>Cancel</button>
              <button className="btn btn-primary" disabled={!ok} onClick={submit}>Save</button>
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

// Peek at a scheduled / sent email straight from the calendar, with delete.
function MailPeek({ e, onDelete, onClose }) {
  const isSent = e.status === "sent";
  const iso = isSent ? (e.sentAt || e.sendAt) : e.sendAt;
  const when = iso ? new Date(iso).toLocaleString("en-US", { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "—";
  return (
    <div className="modal-scrim" onMouseDown={onClose}>
      <div className="modal" style={{ maxWidth: 420 }} onMouseDown={(ev) => ev.stopPropagation()}>
        <div className="modal-head">
          <div>
            <div className="sec-title">{isSent ? "Sent email" : "Scheduled email"}</div>
            <div className="muted" style={{ fontSize: 13, marginTop: 2 }}>{when}</div>
          </div>
          <button className="icon-btn" onClick={onClose}>✕</button>
        </div>
        <div className="col" style={{ gap: 5 }}>
          <div className="erow-subj">{e.subject || "(no subject)"}</div>
          <div className="erow-sub">To {e.to}</div>
        </div>
        <div className="row" style={{ gap: 10, justifyContent: "space-between", marginTop: 16 }}>
          <button className="btn btn-ghost btn-danger" onClick={() => onDelete(e)}>{isSent ? "Delete from Seekers" : "Cancel & delete"}</button>
          <button className="btn btn-primary" onClick={onClose}>Close</button>
        </div>
      </div>
    </div>
  );
}

export default function Calendar({ emails, events = [], onSaveEvent, onDeleteEvent, onDeleteEmail }) {
  const today = new Date();
  const [cursor, setCursor] = useState(new Date(today.getFullYear(), today.getMonth(), 1));
  const [editing, setEditing] = useState(null); // null | { date } (new) | event (edit)
  const [peek, setPeek] = useState(null); // an email being viewed/deleted

  // group emails by local date of their send/sent time
  const byDay = {};
  for (const e of emails) {
    const iso = e.status === "sent" ? (e.sentAt || e.sendAt) : e.sendAt;
    if (!iso) continue;
    const k = localKey(new Date(iso));
    (byDay[k] = byDay[k] || []).push(e);
  }
  // group manual notes by date
  const notesByDay = {};
  for (const ev of events) {
    if (!ev.date) continue;
    (notesByDay[ev.date] = notesByDay[ev.date] || []).push(ev);
  }

  const first = new Date(cursor.getFullYear(), cursor.getMonth(), 1);
  const start = new Date(first);
  start.setDate(1 - first.getDay()); // back to Sunday
  const cells = [];
  for (let i = 0; i < 42; i++) {
    const d = new Date(start);
    d.setDate(start.getDate() + i);
    cells.push(d);
  }
  const todayKey = localKey(today);
  const move = (delta) => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() + delta, 1));

  const save = (e) => { if (onSaveEvent) onSaveEvent(e); setEditing(null); };
  const del = (id) => { if (onDeleteEvent) onDeleteEvent(id); setEditing(null); };
  const delMail = (e) => {
    const isSent = e.status === "sent";
    const ok = window.confirm(isSent
      ? "Delete this sent email from Seekers? Your Gmail Sent copy stays put."
      : "Cancel and delete this scheduled email? It will not be sent.");
    if (!ok) return;
    if (onDeleteEmail) onDeleteEmail(e.id);
    setPeek(null);
  };

  return (
    <div>
      <div className="cal-head">
        <span className="cal-month">{MONTHS[cursor.getMonth()]} {cursor.getFullYear()}</span>
        <button className="btn btn-sm" onClick={() => move(-1)}>‹ Prev</button>
        <button className="btn btn-sm" onClick={() => setCursor(new Date(today.getFullYear(), today.getMonth(), 1))}>Today</button>
        <button className="btn btn-sm" onClick={() => move(1)}>Next ›</button>
      </div>
      <div className="cal-grid">
        {DOW.map((d) => <div key={d} className="cal-dow">{d}</div>)}
        {cells.map((d, i) => {
          const k = localKey(d);
          const inMonth = d.getMonth() === cursor.getMonth();
          const evs = (byDay[k] || []).sort((a, b) => new Date(a.sendAt) - new Date(b.sendAt));
          const notes = notesByDay[k] || [];
          // notes (all-day) first, then timed emails
          const items = [
            ...notes.map((n) => ({ type: "note", n })),
            ...evs.map((e) => ({ type: "mail", e })),
          ];
          return (
            <div key={i} className={`cal-cell${inMonth ? "" : " out"}${k === todayKey ? " today" : ""}`} onClick={() => setEditing({ date: k })} title="Click to add a note">
              <span className="cal-date">{d.getDate()}</span>
              <span className="cal-add" aria-hidden="true">+</span>
              {items.slice(0, 3).map((it) => {
                if (it.type === "note") {
                  return (
                    <div key={it.n.id} className="cal-ev note" title={it.n.title} onClick={(e) => { e.stopPropagation(); setEditing(it.n); }}>{it.n.title}</div>
                  );
                }
                const e = it.e;
                const t = new Date(e.status === "sent" ? (e.sentAt || e.sendAt) : e.sendAt);
                const hh = t.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
                const cls = e.status === "sent" ? "sent" : e.status === "paused" ? "paused" : "";
                return (
                  <div key={e.id} className={`cal-ev ${cls} click`} title={`${hh} · ${e.subject} → ${e.to} · click to delete`} onClick={(ev) => { ev.stopPropagation(); setPeek(e); }}>{hh} {e.subject}</div>
                );
              })}
              {items.length > 3 && <span className="cal-more">+{items.length - 3} more</span>}
            </div>
          );
        })}
      </div>
      <div className="muted" style={{ fontSize: 12.5, marginTop: 12 }}>Click any day to add a personal note. Click a note to edit it, or an email to delete it. Scheduled and sent emails appear automatically.</div>
      {editing && <EventModal initial={editing} onSave={save} onDelete={del} onClose={() => setEditing(null)} />}
      {peek && <MailPeek e={peek} onDelete={delMail} onClose={() => setPeek(null)} />}
    </div>
  );
}
