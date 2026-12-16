/* Starting estimates in USD. Edit them in the app under "Rates and assumptions". */
export const DEF = {
  g: { margin: 15, zar: 18.5, minH: 1, crew: 700, permit: 800 },
  cats: [
    { n: "Turboprop", e: "Pilatus PC-12, King Air 350", seats: 8, range: 1600, speed: 280, low: 2200, high: 3000, fee: 250 },
    { n: "Very light jet", e: "Phenom 100, Citation M2", seats: 4, range: 1100, speed: 350, low: 2800, high: 3600, fee: 300 },
    { n: "Light jet", e: "Citation CJ3+, Phenom 300", seats: 7, range: 1900, speed: 420, low: 3500, high: 4800, fee: 400 },
    { n: "Midsize jet", e: "Citation XLS+, Learjet 60", seats: 8, range: 2000, speed: 440, low: 4500, high: 6200, fee: 550 },
    { n: "Super-midsize jet", e: "Challenger 350, Praetor 600", seats: 9, range: 3200, speed: 460, low: 5800, high: 7800, fee: 700 },
    { n: "Large cabin jet", e: "Challenger 605, Gulfstream G450", seats: 13, range: 4000, speed: 470, low: 7500, high: 10000, fee: 1000 },
    { n: "Ultra-long-range jet", e: "Gulfstream G650, Global 6500", seats: 16, range: 6500, speed: 490, low: 10500, high: 14500, fee: 1400 },
    { n: "VIP airliner", e: "BBJ, ACJ319", seats: 19, range: 5500, speed: 460, low: 15000, high: 22000, fee: 2500 },
  ],
};
export const NEW_CAT = { n: "New aircraft", e: "", seats: 6, range: 2000, speed: 420, low: 4000, high: 5000, fee: 500 };

export const norm = (s) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const regions = new Intl.DisplayNames(["en"], { type: "region" });

export function buildIndex(rows) {
  const cache = {};
  const cname = (c) => cache[c] || (cache[c] = (() => { try { return regions.of(c) || c; } catch { return c; } })());
  return rows.map(([i, o, n, c, k, t, la, lo]) => ({
    i, o, n, c, k, t, la, lo, cn: cname(k), nc: norm(c), nn: norm(n),
    h: norm(`${c} ${n} ${i} ${o} ${cname(k)}`),
  }));
}

export function search(AP, raw) {
  const q = norm(raw.trim());
  if (q.length < 2) return [];
  const r = [];
  for (const a of AP) {
    let s = 9;
    if (a.i.toLowerCase() === q || a.o.toLowerCase() === q) s = 0;
    else if (a.nc.startsWith(q)) s = 1;
    else if (a.nn.startsWith(q)) s = 2;
    else if (a.nc.includes(q)) s = 3;
    else if (a.h.includes(q)) s = 4;
    if (s < 9) r.push([s, a]);
  }
  return r.sort((x, y) => x[0] - y[0] || x[1].t - y[1].t || x[1].n.localeCompare(y[1].n)).slice(0, 7).map((x) => x[1]);
}

export const lab = (a) => `${a.n.replace(/\s+(International\s+|Regional\s+)?Airport$/i, "")} (${a.i || a.o})`;

export function resolve(AP, txt) {
  const m = txt.match(/\(([A-Za-z0-9]{3,4})\)/);
  if (m) {
    const c = m[1].toLowerCase();
    const a = AP.find((x) => x.i.toLowerCase() === c || x.o.toLowerCase() === c);
    if (a) return a;
  }
  return search(AP, txt.replace(/^from\s+/i, "").trim())[0] || null;
}

export function dist(a, b) {
  const r = (x) => (x * Math.PI) / 180;
  const h = Math.sin(r(b.la - a.la) / 2) ** 2 + Math.cos(r(a.la)) * Math.cos(r(b.la)) * Math.sin(r(b.lo - a.lo) / 2) ** 2;
  return 6880.13 * Math.asin(Math.sqrt(h));
}

/* Reads the WhatsApp message from the website (booking bar or 3-question flow). */
export function parseMessage(AP, t) {
  const g = (r) => (t.match(r) || [])[1];
  const out = {
    name: (g(/^\s*Name:\s*(.+)$/im) || "").trim(),
    phone: (g(/^\s*Phone:\s*(.+)$/im) || "").trim(),
    email: (g(/^\s*Email:\s*(.+)$/im) || "").trim(),
  };
  let f = g(/^\s*From:\s*(.+)$/im), o = g(/^\s*To:\s*(.+)$/im);
  const rt = t.match(/Route:\s*(.+?)\s+(?:to|-|→)\s+(.+)$/im);
  if (rt) { f = f || rt[1]; o = o || rt[2]; }
  if (f) out.from = resolve(AP, f);
  if (o) out.to = resolve(AP, o);
  const p = g(/^\s*Passengers:\s*(\d+)/im) || g(/(\d+)\s*(?:passengers?|pax|people|persons|guests)/i);
  if (p) out.pax = Math.min(19, +p);
  const tr = g(/^\s*Trip:\s*(.+)$/im);
  if (tr) out.round = !/one/i.test(tr);
  const ret = g(/^\s*Return:\s*(.+)$/im), dep = g(/^\s*Depart:\s*(.+)$/im);
  if (dep && ret) {
    const d = (Date.parse(ret) - Date.parse(dep)) / 864e5;
    if (d >= 0) out.nights = Math.round(d);
  }
  return out;
}

export function quote(cats, g, t) {
  const { a, b, pax, round, nights, pos, extras } = t;
  const d = dist(a, b), intl = a.k !== b.k, legs = round ? 2 : 1, opts = [];
  for (const c of cats) {
    if (pax > c.seats || !c.speed || !c.range) continue;
    const stops = Math.ceil(d / (c.range * 0.85)) - 1;
    if (stops > 1) continue;
    const per = Math.max(g.minH, d / c.speed + 0.4 + stops * 0.5);
    const fly = per * legs, hrs = fly + pos, landings = legs * (1 + stops);
    const land = landings * c.fee, permit = intl ? g.permit : 0, crew = round ? nights * g.crew : 0;
    const fixed = land + permit + crew + extras;
    const mk = (r) => { const op = hrs * r + fixed; return { op, cl: op * (1 + g.margin / 100) }; };
    opts.push({ c, stops, per, fly, hrs, landings, land, permit, crew, rate: (c.low + c.high) / 2,
      lo: mk(c.low), hi: mk(c.high), mid: mk((c.low + c.high) / 2) });
  }
  opts.sort((x, y) => x.mid.op - y.mid.op);
  return { d, intl, opts };
}
