import { useEffect, useMemo, useRef, useState } from "react";
import {
  doc,
  onSnapshot,
  runTransaction,
  serverTimestamp
} from "firebase/firestore";

import raw from "./airports.json";
import { db, auth } from "./firebase.js";
import {
  buildIndex,
  search,
  lab,
  quote,
  parseMessage,
  DEF,
  NEW_CAT
} from "./data.js";

const AP = buildIndex(raw);
const KEY = "arbee-quote-desk";

function Picker({ id, label, value, onPick }) {
  const [text, setText] = useState("");
  const [res, setRes] = useState([]);
  const [hi, setHi] = useState(0);
  useEffect(() => { if (value) { setText(lab(value)); setRes([]); } }, [value]);
  const choose = (a) => { onPick(a); setRes([]); };
  const onKey = (e) => {
    if (!res.length) return;
    if (e.key === "ArrowDown") { e.preventDefault(); setHi((hi + 1) % res.length); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setHi((hi - 1 + res.length) % res.length); }
    else if (e.key === "Enter") { e.preventDefault(); choose(res[hi] || res[0]); }
    else if (e.key === "Escape") setRes([]);
  };
  return (
    <div className="fld pick">
      <label htmlFor={id}>{label}</label>
      <input id={id} autoComplete="off" placeholder="City, airport or code" value={text}
        onChange={(e) => { setText(e.target.value); setRes(search(AP, e.target.value)); setHi(0); onPick(null); }}
        onKeyDown={onKey} onBlur={() => setTimeout(() => setRes([]), 120)} />
      {res.length > 0 && (
        <ul role="listbox">
          {res.map((a, i) => (
            <li key={a.o + a.i} role="option" aria-selected={i === hi} className={i === hi ? "on" : ""}
              onMouseDown={(e) => { e.preventDefault(); choose(a); }} onMouseEnter={() => setHi(i)}>
              <b>{a.n}</b><i>{a.i || a.o}</i>
              <small>{[a.c, a.cn].filter(Boolean).join(", ")}</small>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

const Seg = ({ value, onChange, items, label }) => (
  <div className="seg" role="group" aria-label={label}>
    {items.map(([v, l]) => <button key={v} type="button" className={value === v ? "on" : ""} onClick={() => onChange(v)}>{l}</button>)}
  </div>
);

const NUM = [["seats", "Seats"], ["range", "Range nm"], ["speed", "Speed kts"], ["low", "Low $/h"], ["high", "High $/h"], ["fee", "Fee per landing"]];
const GLOB = [["margin", "Your margin (%)", 0.5], ["zar", "ZAR per USD", 0.01], ["minH", "Min billable hours per leg", 0.25], ["crew", "Crew per night (USD)", 1], ["permit", "International permits (USD)", 1]];

export default function App() {
  const [ST, setST] = useState(() => structuredClone(DEF));

  const [syncStatus, setSyncStatus] = useState("loading");
  const [lastUpdated, setLastUpdated] = useState(null);
  const [updatedBy, setUpdatedBy] = useState("");

  const pendingChanges = useRef([]);
  const saveTimer = useRef(null);
  const saving = useRef(false);

  const ratesRef = doc(db, "settings", "charterRates");

  useEffect(() => {
    let active = true;

    const unsubscribe = onSnapshot(
      ratesRef,
      async (snapshot) => {
        if (!active) return;

        // Create the shared document if it does not exist yet.
        if (!snapshot.exists()) {
          try {
            await runTransaction(db, async (transaction) => {
              const current = await transaction.get(ratesRef);

              if (!current.exists()) {
                transaction.set(ratesRef, {
                  ...structuredClone(DEF),
                  updatedAt: serverTimestamp(),
                  updatedBy: auth.currentUser?.email || "system"
                });
              }
            });
          } catch (error) {
            console.error("Could not initialise shared rates:", error);
            setSyncStatus("error");
          }

          return;
        }

        const data = snapshot.data();

        if (
          data &&
          data.g &&
          Array.isArray(data.cats)
        ) {
          // Don't overwrite changes currently being saved.
          if (
            pendingChanges.current.length === 0 &&
            !saving.current
          ) {
            setST({
              g: data.g,
              cats: data.cats
            });
          }

          setUpdatedBy(data.updatedBy || "");
          setLastUpdated(data.updatedAt?.toDate?.() || null);

          if (
            pendingChanges.current.length === 0 &&
            !saving.current
          ) {
            setSyncStatus("synced");
          }
        } else {
          console.error("Shared rates document has an invalid structure.");
          setSyncStatus("error");
        }
      },
      (error) => {
        console.error("Firestore synchronisation error:", error);
        setSyncStatus("error");
      }
    );

    return () => {
      active = false;
      unsubscribe();
      clearTimeout(saveTimer.current);
    };
  }, []);

  const [msg, setMsg] = useState("");
  const [lead, setLead] = useState({});
  const [from, setFrom] = useState(null);
  const [to, setTo] = useState(null);
  const [round, setRound] = useState(true);
  const [pax, setPax] = useState(2);
  const [nights, setNights] = useState(0);
  const [pos, setPos] = useState(0);
  const [extras, setExtras] = useState(0);
  const [cur, setCur] = useState("USD");
  const [cm, setCm] = useState("");
  const [drawer, setDrawer] = useState(false);
  const [rates, setRates] = useState(false);
  const [copied, setCopied] = useState("");
  const [logoOk, setLogoOk] = useState(true);

  useEffect(() => {
    const esc = (e) => { if (e.key === "Escape") { setDrawer(false); setRates(false); } };
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, []);

  const onMsg = (t) => {
    setMsg(t);
    const L = parseMessage(AP, t);
    setLead({ name: L.name, phone: L.phone, email: L.email });
    if (L.from) setFrom(L.from);
    if (L.to) setTo(L.to);
    if (L.pax) setPax(L.pax);
    if (L.round !== undefined) setRound(L.round);
    if (L.nights !== undefined) setNights(L.nights);
  };

  const g = ST.g;
  const M = (v) => (cur === "ZAR" ? "R " + Math.round(v * g.zar).toLocaleString("en-US") : "$" + Math.round(v).toLocaleString("en-US"));
  const price = (v) => (cur === "ZAR" ? "R " : "$") + (Math.round((cur === "ZAR" ? v * g.zar : v) / 100) * 100).toLocaleString("en-US");

  const ready = from && to && from !== to;
  const res = useMemo(
    () => (ready ? quote(ST.cats, g, { a: from, b: to, pax, round, nights, pos, extras }) : null),
    [ST, from, to, pax, round, nights, pos, extras, ready]
  );
  const opts = res?.opts || [];
  const fast = opts.reduce((x, y) => (y.hrs < x.hrs ? y : x), opts[0]);
  const big = opts.reduce((x, y) => (y.c.seats > x.c.seats ? y : x), opts[0]);

  const setG = (k, v) => {
  saveChanges((state) => ({
    ...state,
    g: {
      ...state.g,
      [k]: +v || 0
    }
  }));
};

const setCat = (i, k, v) => {
  saveChanges((state) => ({
    ...state,
    cats: state.cats.map((c, j) =>
      j === i
        ? {
            ...c,
            [k]: typeof c[k] === "number" ? +v || 0 : v
          }
        : c
    )
  }));
};
  
  const moveCat = (index, direction) => {
  saveChanges((state) => {
    const cats = [...state.cats];
    const target = index + direction;

    // Prevent moving beyond the first or last position
    if (target < 0 || target >= cats.length) {
      return state;
    }

    // Swap the two aircraft categories
    [cats[index], cats[target]] = [cats[target], cats[index]];

    return {
      ...state,
      cats
    };
  });
};

  const write = (o) => {
    const first = (lead.name || "").split(" ")[0];
    setCm(
      `Hi${first ? " " + first : ""}, thank you for your charter enquiry with Arbee Jets.\n\n` +
      `Trip: ${lab(from)} to ${lab(to)}, ${round ? "round trip" : "one way"}, ${pax} passenger${pax > 1 ? "s" : ""}.\n` +
      `Aircraft: ${o.c.n}${o.c.e ? ` (for example ${o.c.e})` : ""}, seats up to ${o.c.seats}.\n` +
      `Approximate flight time: ${o.per.toFixed(1)} hours per leg.\n` +
      `Estimated price: ${price(o.mid.cl)}.\n\n` +
      `This is an estimate only and is subject to aircraft availability and final confirmation by the operator. Taxes are not included.\n\n` +
      `Would you like me to check availability for your dates?`
    );
    setCopied(""); setDrawer(true);
  };
  const copy = async () => {
    try { await navigator.clipboard.writeText(cm); setCopied("Copied."); }
    catch { setCopied("Select the text and press Ctrl+C (or Cmd+C)."); }
  };
  const digits = (lead.phone || "").replace(/\D/g, "");
  const hasLead = lead.name || lead.phone || lead.email;

  return (
    <div className="app">
      <header className="top">
        {logoOk
          ? <img src={`${import.meta.env.BASE_URL}images/logo.png`} alt="Arbee Jets" onError={() => setLogoOk(false)} />
          : <span className="wm">Arbee Jets</span>}
        <span className="brand">Charter quote desk</span>
        <button className="btn light" onClick={() => setRates(true)}>Rates and assumptions</button>
      </header>

      <main className="desk">
        <section className="intake">
          <div className="card">
            <label htmlFor="msg">Paste the client’s WhatsApp message</label>
            <textarea id="msg" rows={4} value={msg} onChange={(e) => onMsg(e.target.value)}
              placeholder="Paste the enquiry from the website here and the trip details fill in automatically…" />
          </div>
          <div className="card lead">
            <label>Client</label>
            {hasLead ? (
              <>
                <strong>{lead.name || "New lead"}</strong>
                <span>{[lead.phone, lead.email].filter(Boolean).join(" · ")}</span>
                {digits && <div className="acts"><a className="btn gold" href={`tel:+${digits}`}>Call</a><a className="btn" href={`https://wa.me/${digits}`} target="_blank" rel="noopener noreferrer">WhatsApp</a></div>}
              </>
            ) : <span className="mute">Name, phone and email show here after you paste a message.</span>}
          </div>
        </section>

        <section className="trip" aria-label="Trip details">
          <Picker id="from" label="From" value={from} onPick={setFrom} />
          <button type="button" className="swap" aria-label="Swap origin and destination" disabled={!from || !to} onClick={() => { setFrom(to); setTo(from); }}>⇄</button>
          <Picker id="to" label="To" value={to} onPick={setTo} />
          <div className="fld"><label>Trip</label><Seg label="Trip type" value={round ? "r" : "o"} onChange={(v) => setRound(v === "r")} items={[["r", "Round trip"], ["o", "One way"]]} /></div>
          <div className="fld"><label>Passengers</label>
            <div className="step">
              <button type="button" aria-label="Fewer passengers" disabled={pax <= 1} onClick={() => setPax(pax - 1)}>−</button>
              <span>{pax}</span>
              <button type="button" aria-label="More passengers" disabled={pax >= 19} onClick={() => setPax(pax + 1)}>+</button>
            </div></div>
          <div className="fld sm"><label htmlFor="nights">Nights away</label><input id="nights" type="number" min="0" value={nights} onChange={(e) => setNights(+e.target.value || 0)} /></div>
          <div className="fld sm"><label htmlFor="pos">Positioning (h)</label><input id="pos" type="number" min="0" step="0.5" value={pos} onChange={(e) => setPos(+e.target.value || 0)} /></div>
          <div className="fld sm"><label htmlFor="ex">Extras (USD)</label><input id="ex" type="number" min="0" value={extras} onChange={(e) => setExtras(+e.target.value || 0)} /></div>
          <div className="fld"><label>Show prices in</label><Seg label="Currency" value={cur} onChange={setCur} items={[["USD", "USD"], ["ZAR", "ZAR"]]} /></div>
        </section>

        {!ready && (
          <section className="empty">
            <h2>Ready when you are</h2>
            <ol>
              <li><b>1</b>Paste the client’s message, or choose the two airports above.</li>
              <li><b>2</b>Check the trip details.</li>
              <li><b>3</b>Pick an option and send the quote while the lead is hot.</li>
            </ol>
          </section>
        )}

        {ready && (
          <section className="results">
            <div className="sum">
              <h2>{lab(from)} <span>→</span> {lab(to)}</h2>
              <div className="chips">
                <span>{Math.round(res.d).toLocaleString("en-US")} nm each way</span>
                <span>{round ? "Round trip" : "One way"}</span>
                <span>{pax} passenger{pax > 1 ? "s" : ""}</span>
                {res.intl && <span>International</span>}
                {round && nights > 0 && <span>{nights} night{nights > 1 ? "s" : ""} away</span>}
              </div>
            </div>
            {!opts.length && <div className="warn">No aircraft in the rate table can fly this trip with that many passengers and no more than one fuel stop. Check the airports, or add a larger aircraft under Rates and assumptions.</div>}
            <div className="opts">
              {opts.map((o, i) => {
                const tags = [i === 0 && "Lowest cost", o === fast && "Fastest", o === big && opts.length > 1 && "Largest cabin"].filter(Boolean);
                return (
                  <article className="opt" key={o.c.n + i}>
                    <div className="o-top">
                      <div><h3>{o.c.n}</h3>{o.c.e && <p className="eg">{o.c.e}</p>}</div>
                      <div className="tags">{tags.map((t) => <span key={t}>{t}</span>)}</div>
                    </div>
                    <div className="price">
                      <small>Total to client</small>
                      <strong>{M(o.mid.cl)}</strong>
                      <em>Range {M(o.lo.cl)} to {M(o.hi.cl)}</em>
                    </div>
                    <div className="facts"><span>{o.c.seats} seats</span><span>{o.per.toFixed(1)} h per leg</span><span>{o.stops ? o.stops + " fuel stop" : "Non-stop"}</span><span>{o.c.speed} kts</span></div>
                    <table><tbody>
                      <tr><td>Flight time: {o.fly.toFixed(1)} h × {M(o.rate)}/h</td><td>{M(o.fly * o.rate)}</td></tr>
                      {pos > 0 && <tr><td>Positioning: {pos} h × {M(o.rate)}/h</td><td>{M(pos * o.rate)}</td></tr>}
                      <tr><td>Landing and handling: {o.landings} × {M(o.c.fee)}</td><td>{M(o.land)}</td></tr>
                      {o.permit > 0 && <tr><td>International permits</td><td>{M(o.permit)}</td></tr>}
                      {o.crew > 0 && <tr><td>Crew overnight: {nights} × {M(g.crew)}</td><td>{M(o.crew)}</td></tr>}
                      {extras > 0 && <tr><td>Extras</td><td>{M(extras)}</td></tr>}
                      <tr className="b"><td>Operator cost</td><td>{M(o.mid.op)}</td></tr>
                      <tr className="keep"><td>Your margin ({g.margin}%)</td><td>{M(o.mid.cl - o.mid.op)}</td></tr>
                    </tbody></table>
                    <button className="btn gold" onClick={() => write(o)}>Write client message</button>
                  </article>
                );
              })}
            </div>
            {opts.length > 0 && <p className="mute">Estimates only. Fuel is assumed to be included in the hourly rate. Taxes, catering and ground transport are not included unless added under extras. Final pricing depends on operator availability.</p>}
          </section>
        )}
      </main>

      {drawer && (
        <aside className="drawer" aria-label="Message to the client">
          <button className="x" aria-label="Close" onClick={() => setDrawer(false)}>×</button>
          <h2>Message to the client</h2>
          <textarea value={cm} onChange={(e) => setCm(e.target.value)} />
          <div className="acts"><button className="btn gold" onClick={copy}>Copy message</button>
            {digits && <a className="btn" href={`https://wa.me/${digits}?text=${encodeURIComponent(cm)}`} target="_blank" rel="noopener noreferrer">Send on WhatsApp</a>}</div>
          <p className="mute">{copied}</p>
        </aside>
      )}

      {rates && (
        <div className="bg" onMouseDown={(e) => e.target === e.currentTarget && setRates(false)}>
          <div className="rates" role="dialog" aria-modal="true" aria-label="Rates and assumptions">
            <button className="x" aria-label="Close" onClick={() => setRates(false)}>×</button>
            <h2>Rates and assumptions</h2>
            <p className="mute">Starting estimates, not operator quotes. Replace them with your operators’ real numbers. Changes save automatically in this browser only.</p>
            <div className="glob">
              {GLOB.map(([k, l, s]) => (
                <div key={k}><label htmlFor={"g-" + k}>{l}</label>
                  <input id={"g-" + k} type="number" step={s} value={g[k]} onChange={(e) => setG(k, e.target.value)} /></div>
              ))}
            </div>
            <div className="scroll">
              <table className="cats">
                <thead><tr><th>Order</th><th>Aircraft</th><th>Examples</th>{NUM.map(([, l]) => <th key={l}>{l}</th>)}<th /></tr></thead>
                <tbody>
                  {ST.cats.map((c, i) => (
  <tr key={i}>
    <td className="order-controls">
      <button
        type="button"
        aria-label={`Move ${c.n} up`}
        disabled={i === 0}
        onClick={() => moveCat(i, -1)}
      >
        ↑
      </button>

      <button
        type="button"
        aria-label={`Move ${c.n} down`}
        disabled={i === ST.cats.length - 1}
        onClick={() => moveCat(i, 1)}
      >
        ↓
      </button>
    </td>

    <td>
      <input
        type="text"
        aria-label="Aircraft name"
        value={c.n}
        onChange={(e) => setCat(i, "n", e.target.value)}
      />
    </td>
                      <td><input type="text" aria-label="Examples" value={c.e} onChange={(e) => setCat(i, "e", e.target.value)} /></td>
                      {NUM.map(([k, l]) => <td key={k}><input type="number" aria-label={`${c.n} ${l}`} value={c[k]} onChange={(e) => setCat(i, k, e.target.value)} /></td>)}
                      <td><button aria-label={`Remove ${c.n}`} onClick={() => setST({ ...ST, cats: ST.cats.filter((_, j) => j !== i) })}>×</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="acts">
              <button className="btn gold" onClick={() => setST({ ...ST, cats: [...ST.cats, { ...NEW_CAT }] })}>Add aircraft</button>
              <button className="btn" onClick={() => window.confirm("Reset all rates to the starting estimates?") && setST(structuredClone(DEF))}>Reset to defaults</button>
              <button className="btn dark" onClick={() => setRates(false)}>Done</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
