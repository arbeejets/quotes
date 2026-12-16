import { useEffect, useMemo, useState } from "react";
import raw from "./airports.json";
import { buildIndex, search, lab, quote, parseMessage, DEF, NEW_CAT } from "./data.js";

const AP = buildIndex(raw);
const KEY = "arbee-quote-desk";

function Picker({ id, label, value, onPick }) {
  const [text, setText] = useState("");
  const [res, setRes] = useState([]);
  useEffect(() => { if (value) { setText(lab(value)); setRes([]); } }, [value]);
  return (
    <div className="pick">
      <label htmlFor={id}>{label}</label>
      <input id={id} autoComplete="off" placeholder="City, airport or code" value={text}
        onChange={(e) => { setText(e.target.value); setRes(search(AP, e.target.value)); onPick(null); }}
        onBlur={() => setTimeout(() => setRes([]), 120)} />
      {res.length > 0 && (
        <ul>
          {res.map((a) => (
            <li key={a.o + a.i} onMouseDown={(e) => { e.preventDefault(); onPick(a); setRes([]); }}>
              <b>{a.n}</b><i>{a.i || a.o}</i>
              <small>{[a.c, a.cn].filter(Boolean).join(", ")}</small>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

const NUM = [["seats", "Seats"], ["range", "Range nm"], ["speed", "Speed kts"], ["low", "Low $/h"], ["high", "High $/h"], ["fee", "Fee/landing"]];
const GLOB = [["margin", "Your margin (%)", 0.5], ["zar", "ZAR per USD", 0.01], ["minH", "Min billable hours per leg", 0.25], ["crew", "Crew per night (USD)", 1], ["permit", "International permits (USD)", 1]];

export default function App() {
  const [ST, setST] = useState(() => {
    try {
      const s = JSON.parse(localStorage.getItem(KEY) || "null");
      if (s && Array.isArray(s.cats) && s.g) return s;
    } catch { /* ignore */ }
    return structuredClone(DEF);
  });
  useEffect(() => { try { localStorage.setItem(KEY, JSON.stringify(ST)); } catch { /* ignore */ } }, [ST]);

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
  const [copied, setCopied] = useState("");

  const onMsg = (t) => {
    setMsg(t);
    const L = parseMessage(AP, t);
    setLead({ name: L.name, phone: L.phone, email: L.email });
    if (L.from) setFrom(L.from);
    if (L.to) setTo(L.to);
    if (L.pax) setPax(L.pax);
    if (L.round !== undefined) setRound(L.round);
    if (L.nights !== undefined) setNights(L.nights);
    setCm("");
  };

  const g = ST.g;
  const M = (v) => (cur === "ZAR" ? "R " + Math.round(v * g.zar).toLocaleString("en-US") : "$" + Math.round(v).toLocaleString("en-US"));
  const price = (v) => (cur === "ZAR" ? "R " : "$") + (Math.round((cur === "ZAR" ? v * g.zar : v) / 100) * 100).toLocaleString("en-US");

  const ready = from && to && from !== to;
  const res = useMemo(
    () => (ready ? quote(ST.cats, g, { a: from, b: to, pax, round, nights, pos, extras }) : null),
    [ST, from, to, pax, round, nights, pos, extras, ready]
  );

  const setG = (k, v) => setST({ ...ST, g: { ...g, [k]: +v || 0 } });
  const setCat = (i, k, v) => setST({ ...ST, cats: ST.cats.map((c, j) => (j === i ? { ...c, [k]: typeof c[k] === "number" ? +v || 0 : v } : c)) });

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
    setCopied("");
  };
  const copy = async () => {
    try { await navigator.clipboard.writeText(cm); setCopied("Copied."); }
    catch { setCopied("Select the text and press Ctrl+C (or Cmd+C)."); }
  };

  const digits = (lead.phone || "").replace(/\D/g, "");
  const opts = res?.opts || [];
  const fast = opts.reduce((x, y) => (y.hrs < x.hrs ? y : x), opts[0]);
  const big = opts.reduce((x, y) => (y.c.seats > x.c.seats ? y : x), opts[0]);

  return (
    <>
      <header>
        <h1>Charter quote desk</h1>
        <p>Private tool for Arbee Jets. Paste a client’s enquiry, get options and a cost breakdown while the lead is hot.</p>
      </header>
      <div className="wrap">
        <aside>
          <div className="card">
            <h2>Client enquiry</h2>
            <label htmlFor="msg">Paste the WhatsApp message</label>
            <textarea id="msg" value={msg} onChange={(e) => onMsg(e.target.value)} placeholder="Paste the message from the website here…" />
            <p className="note">Works with both the booking bar message and the three-question charter message. You can correct anything below.</p>
          </div>

          <div className="card">
            <h2>Trip details</h2>
            <Picker id="from" label="From" value={from} onPick={setFrom} />
            <Picker id="to" label="To" value={to} onPick={setTo} />
            <div className="row">
              <div><label htmlFor="type">Trip</label>
                <select id="type" value={round ? "round" : "one"} onChange={(e) => setRound(e.target.value === "round")}>
                  <option value="round">Round trip</option><option value="one">One way</option>
                </select></div>
              <div><label htmlFor="pax">Passengers</label>
                <input id="pax" type="number" min="1" max="19" value={pax} onChange={(e) => setPax(Math.max(1, Math.min(19, +e.target.value || 1)))} /></div>
              <div><label htmlFor="nights">Nights away</label>
                <input id="nights" type="number" min="0" value={nights} onChange={(e) => setNights(+e.target.value || 0)} /></div>
              <div><label htmlFor="pos">Positioning hours</label>
                <input id="pos" type="number" min="0" step="0.5" value={pos} onChange={(e) => setPos(+e.target.value || 0)} /></div>
              <div><label htmlFor="extras">Extras (USD)</label>
                <input id="extras" type="number" min="0" value={extras} onChange={(e) => setExtras(+e.target.value || 0)} /></div>
              <div><label htmlFor="cur">Show prices in</label>
                <select id="cur" value={cur} onChange={(e) => setCur(e.target.value)}><option>USD</option><option>ZAR</option></select></div>
            </div>
          </div>

          <div className="card">
            <details>
              <summary>Rates and assumptions</summary>
              <div className="row">
                {GLOB.map(([k, l, s]) => (
                  <div key={k}><label htmlFor={"g-" + k}>{l}</label>
                    <input id={"g-" + k} type="number" step={s} value={g[k]} onChange={(e) => setG(k, e.target.value)} /></div>
                ))}
              </div>
              <div className="cats">
                <table>
                  <thead><tr><td>Aircraft</td><td>Examples</td>{NUM.map(([, l]) => <td key={l}>{l}</td>)}<td /></tr></thead>
                  <tbody>
                    {ST.cats.map((c, i) => (
                      <tr key={i}>
                        <td><input type="text" aria-label="Aircraft name" value={c.n} onChange={(e) => setCat(i, "n", e.target.value)} /></td>
                        <td><input type="text" aria-label="Examples" value={c.e} onChange={(e) => setCat(i, "e", e.target.value)} /></td>
                        {NUM.map(([k, l]) => (
                          <td key={k}><input type="number" aria-label={`${c.n} ${l}`} value={c[k]} onChange={(e) => setCat(i, k, e.target.value)} /></td>
                        ))}
                        <td><button aria-label={`Remove ${c.n}`} onClick={() => setST({ ...ST, cats: ST.cats.filter((_, j) => j !== i) })}>×</button></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="acts">
                <button className="btn" onClick={() => setST({ ...ST, cats: [...ST.cats, { ...NEW_CAT }] })}>Add aircraft</button>
                <button className="btn" onClick={() => window.confirm("Reset all rates to the starting estimates?") && setST(structuredClone(DEF))}>Reset to defaults</button>
              </div>
              <p className="note">These are starting estimates, not operator quotes. Overwrite them with the real numbers from your operators. Changes are saved automatically in this browser only.</p>
            </details>
          </div>
        </aside>

        <main>
          {(lead.name || lead.phone) && (
            <div className="card lead">
              <div><strong>{lead.name || "New lead"}</strong><br /><span>{lead.phone} {lead.email}</span></div>
              {digits && <div><a className="btn" href={`tel:+${digits}`}>Call</a> <a className="btn" href={`https://wa.me/${digits}`} target="_blank" rel="noopener noreferrer">WhatsApp</a></div>}
            </div>
          )}

          {!ready && <p className="hint">Paste a message or choose two different airports to see aircraft options.</p>}

          {ready && (
            <>
              <p className="sum">
                <b>{lab(from)}</b> to <b>{lab(to)}</b> · {Math.round(res.d)} nm each way · {round ? "round trip" : "one way"} · {pax} passenger{pax > 1 ? "s" : ""}{res.intl ? " · international" : ""}
              </p>
              {!opts.length && <div className="warn">No aircraft in the rate table can fly this trip with that many passengers and no more than one fuel stop. Check the airports, or add a larger aircraft under “Rates and assumptions”.</div>}
              {opts.map((o, i) => {
                const tags = [i === 0 && "Lowest cost", o === fast && "Fastest", o === big && opts.length > 1 && "Largest cabin"].filter(Boolean);
                return (
                  <div className="card opt" key={o.c.n + i}>
                    <h3>{o.c.n}</h3>
                    {o.c.e && <div className="eg">{o.c.e}</div>}
                    <div className="tags">{tags.map((t) => <span className="tag" key={t}>{t}</span>)}</div>
                    <div className="facts"><span>{o.c.seats} seats</span><span>{o.per.toFixed(1)} h per leg</span><span>{o.stops ? o.stops + " fuel stop" : "Non-stop"}</span><span>{o.c.speed} kts</span></div>
                    <table><tbody>
                      <tr><td>Flight time: {o.fly.toFixed(1)} h × {M(o.rate)}/h</td><td>{M(o.fly * o.rate)}</td></tr>
                      {pos > 0 && <tr><td>Positioning: {pos} h × {M(o.rate)}/h</td><td>{M(pos * o.rate)}</td></tr>}
                      <tr><td>Landing and handling: {o.landings} × {M(o.c.fee)}</td><td>{M(o.land)}</td></tr>
                      {o.permit > 0 && <tr><td>International permits</td><td>{M(o.permit)}</td></tr>}
                      {o.crew > 0 && <tr><td>Crew overnight: {nights} × {M(g.crew)}</td><td>{M(o.crew)}</td></tr>}
                      {extras > 0 && <tr><td>Extras</td><td>{M(extras)}</td></tr>}
                      <tr className="b"><td>Operator cost</td><td>{M(o.mid.op)}</td></tr>
                      <tr><td>Your margin ({g.margin}%)</td><td>{M(o.mid.cl - o.mid.op)}</td></tr>
                      <tr className="t"><td>Total to client</td><td>{M(o.mid.cl)}</td></tr>
                    </tbody></table>
                    <div className="rng">Range {M(o.lo.cl)} to {M(o.hi.cl)}</div>
                    <p style={{ marginTop: 12 }}><button className="btn" onClick={() => write(o)}>Write client message</button></p>
                  </div>
                );
              })}
              {opts.length > 0 && <p className="note">Estimates only. Fuel is assumed to be included in the hourly rate. Taxes, catering and ground transport are not included unless added under extras. Final pricing depends on operator availability.</p>}
            </>
          )}

          {cm && (
            <div className="card">
              <h2>Message to the client</h2>
              <textarea style={{ minHeight: 170 }} value={cm} onChange={(e) => setCm(e.target.value)} />
              <p style={{ marginTop: 10 }}><button className="btn" onClick={copy}>Copy message</button> <span className="note">{copied}</span></p>
            </div>
          )}
        </main>
      </div>
    </>
  );
}
