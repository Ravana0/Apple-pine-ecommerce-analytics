// ---------- Basic settings ----------
const channels = ["Organic search", "Paid search", "Social", "Email", "Direct"];
const categories = ["Apparel", "Home", "Beauty", "Electronics"];
const colors = ["#2A9D8F", "#E9A23B", "#7C6CE0", "#E76F7A", "#5B8DEF"];

// per channel: daily sessions, conversion rate, ad cost per session, share of new customers
const baseSessions = [900, 520, 610, 260, 480];
const convRate = [0.027, 0.034, 0.016, 0.058, 0.041];
const costPerSession = [0, 0.9, 0.55, 0.5, 0];
const newShare = [0.62, 0.74, 0.7, 0.18, 0.31];

// per category: share of sessions and average order value
const catShare = [0.34, 0.26, 0.22, 0.18];
const avgOrder = [58, 84, 46, 162];

const totalDays = 180; // days of fake history we create

// ---------- Fake data ----------
// Seeded random generator so the numbers are the same on every reload
function makeRandom(seed) {
  return function () {
    seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const random = makeRandom(11);
const days = []; // each day holds a [channel][category] table of sessions, orders, revenue
const weekdayBoost = [1.1, 0.96, 0.93, 0.94, 0.98, 1.05, 1.12]; // Sun..Sat

for (let i = 0; i < totalDays; i++) {
  const date = new Date(2026, 10, 29 - (totalDays - 1 - i));
  const growth = 1 + (i / totalDays) * 0.28;

  // Thanksgiving is quieter, Black Friday weekend is busy
  let event = 1;
  if (i >= totalDays - 3) event = 1.9;
  else if (i === totalDays - 4) event = 0.85;

  const cells = channels.map((ch, a) =>
    categories.map((cat, b) => {
      const sessions = baseSessions[a] * catShare[b] * weekdayBoost[date.getDay()] * growth * event * (0.9 + random() * 0.2);
      const emailBoost = a === 3 && event > 1 ? 1.2 : 1;
      const orders = sessions * convRate[a] * (0.92 + random() * 0.16) * emailBoost;
      const revenue = orders * avgOrder[b] * (0.93 + random() * 0.14);
      return { sessions, orders, revenue };
    })
  );
  days.push({ date, cells });
}

// ---------- State ----------
const state = {
  days: 30,
  channel: -1,   // -1 means "all"
  category: -1,
  metric: "revenue"
};

// ---------- Small helper functions ----------
const $ = (selector) => document.querySelector(selector);

function money(n) {
  if (n >= 1e6) return "$" + (n / 1e6).toFixed(2) + "M";
  if (n >= 1e3) return "$" + (n / 1e3).toFixed(1) + "k";
  return "$" + Math.round(n);
}
function whole(n) { return Math.round(n).toLocaleString("en-US"); }
function percentChange(now, before) { return before ? (now / before - 1) * 100 : 0; }
function shortDate(d) { return d.toLocaleDateString("en-US", { month: "short", day: "numeric" }); }

function changeHTML(value) {
  if (value === null) return "&nbsp;";
  const arrow = value >= 0 ? "▲ " : "▼ ";
  return arrow + Math.abs(value).toFixed(1) + "%";
}

// ---------- Calculating totals ----------
// Adds up days between start and end (inclusive).
// Channel totals ignore the channel filter and category totals ignore the category filter,
// so those two panels can still show every option.
function sumPeriod(start, end) {
  const total = { sessions: 0, orders: 0, revenue: 0, spend: 0 };
  const byChannel = channels.map(() => ({ sessions: 0, orders: 0, revenue: 0, spend: 0 }));
  const byCategory = categories.map(() => ({ orders: 0, revenue: 0 }));

  for (let i = start; i <= end; i++) {
    days[i].cells.forEach((row, a) => {
      row.forEach((cell, b) => {
        const channelOk = state.channel < 0 || state.channel === a;
        const categoryOk = state.category < 0 || state.category === b;
        const spend = cell.sessions * costPerSession[a];

        if (categoryOk) {
          const c = byChannel[a];
          c.sessions += cell.sessions; c.orders += cell.orders; c.revenue += cell.revenue; c.spend += spend;
        }
        if (channelOk) {
          byCategory[b].orders += cell.orders;
          byCategory[b].revenue += cell.revenue;
        }
        if (channelOk && categoryOk) {
          total.sessions += cell.sessions; total.orders += cell.orders;
          total.revenue += cell.revenue; total.spend += spend;
        }
      });
    });
  }
  return { total, byChannel, byCategory };
}

// one value per day for the line chart
function dailyValues(metric) {
  return days.map((day) => {
    let sum = 0;
    day.cells.forEach((row, a) => row.forEach((cell, b) => {
      if ((state.channel < 0 || state.channel === a) && (state.category < 0 || state.category === b)) {
        sum += cell[metric];
      }
    }));
    return sum;
  });
}

// ---------- Drawing the page ----------
function render() {
  const n = state.days;
  const current = sumPeriod(totalDays - n, totalDays - 1);
  const previous = sumPeriod(totalDays - 2 * n, totalDays - 1 - n);
  const t = current.total, p = previous.total;

  renderSummary(current, previous, n);
  renderKpis(t, p);
  renderBars("#channelBars", current.byChannel, channels, "channel", (x) =>
    x.spend ? "ROAS " + (x.revenue / x.spend).toFixed(1) + "x" : "Conv. " + (x.orders / x.sessions * 100).toFixed(1) + "%");
  renderBars("#categoryBars", current.byCategory, categories, "category", (x, i) => {
    const c = percentChange(x.revenue, previous.byCategory[i].revenue);
    return (c >= 0 ? "▲ " : "▼ ") + Math.abs(c).toFixed(1) + "%";
  });
  renderFunnel(t);
  renderCustomers(current, t);
  renderProducts(current, previous);
  renderCampaigns(current);
  drawChart(n);

  // keep the controls in sync with the state
  document.querySelectorAll("#rangeButtons button").forEach((b) => b.classList.toggle("active", +b.dataset.days === n));
  document.querySelectorAll("#metricButtons button").forEach((b) => b.classList.toggle("active", b.dataset.metric === state.metric));
  $("#channelSelect").value = state.channel;
  $("#categorySelect").value = state.category;
}

function renderSummary(current, previous, n) {
  // find the best channel and the fastest growing category
  let bestChannel = 0;
  current.byChannel.forEach((c, i) => { if (c.revenue > current.byChannel[bestChannel].revenue) bestChannel = i; });
  const channelTotal = current.byChannel.reduce((s, c) => s + c.revenue, 0);

  let bestCategory = 0, bestGrowth = -Infinity;
  categories.forEach((_, i) => {
    const g = percentChange(current.byCategory[i].revenue, previous.byCategory[i].revenue);
    if (g > bestGrowth) { bestGrowth = g; bestCategory = i; }
  });

  const change = percentChange(current.total.revenue, previous.total.revenue);
  const share = (current.byChannel[bestChannel].revenue / Math.max(1, channelTotal)) * 100;
  $("#summary").innerHTML =
    "Revenue was <b>" + money(current.total.revenue) + "</b>, " + (change >= 0 ? "up " : "down ") +
    "<b>" + Math.abs(change).toFixed(1) + "%</b> on the previous " + n + " days. " +
    channels[bestChannel] + " brought in the most (" + share.toFixed(0) + "% of revenue), and " +
    categories[bestCategory] + " grew fastest at " + (bestGrowth >= 0 ? "+" : "") + bestGrowth.toFixed(1) + "%.";
}

function renderKpis(t, p) {
  const roas = t.spend ? t.revenue / t.spend : null;
  const prevRoas = p.spend ? p.revenue / p.spend : null;
  const items = [
    ["Revenue", money(t.revenue), percentChange(t.revenue, p.revenue)],
    ["Orders", whole(t.orders), percentChange(t.orders, p.orders)],
    ["Average order value", "$" + (t.revenue / t.orders).toFixed(2), percentChange(t.revenue / t.orders, p.revenue / p.orders)],
    ["Conversion rate", (t.orders / t.sessions * 100).toFixed(2) + "%", percentChange(t.orders / t.sessions, p.orders / p.sessions)],
    ["Return on ad spend", roas ? roas.toFixed(2) + "x" : "No ad spend", roas && prevRoas ? percentChange(roas, prevRoas) : null]
  ];
  $("#kpis").innerHTML = items.map((k) => {
    const cls = k[2] === null ? "" : k[2] >= 0 ? "up" : "down";
    return '<div class="kpi"><div class="kpi-label">' + k[0] + '</div><div class="kpi-value">' + k[1] +
      '</div><div class="change ' + cls + '">' + changeHTML(k[2]) + "</div></div>";
  }).join("");
}

// horizontal bars used for both channels and categories
function renderBars(target, data, names, key, subText) {
  const max = Math.max(...data.map((d) => d.revenue), 1);
  const selected = state[key];
  $(target).innerHTML = data.map((d, i) =>
    '<div class="row' + (selected === i ? " selected" : "") + '" data-key="' + key + '" data-index="' + i + '">' +
    "<div>" + names[i] + "<small>" + subText(d, i) + "</small></div>" +
    '<div class="track"><div class="fill" style="width:' + (d.revenue / max * 100) + "%;background:" + colors[i] + '"></div></div>' +
    '<div class="value">' + money(d.revenue) + "</div></div>"
  ).join("");
}

function renderFunnel(t) {
  // product views and cart numbers are estimated from orders for this demo
  const steps = [
    ["Sessions", t.sessions],
    ["Viewed a product", t.sessions * 0.58],
    ["Added to cart", t.orders * 3.4],
    ["Started checkout", t.orders * 1.9],
    ["Placed an order", t.orders]
  ];
  $("#funnel").innerHTML = steps.map((s) => {
    const pct = (s[1] / t.sessions) * 100;
    return '<div class="funnel-row"><span>' + s[0] + '</span><div class="track"><div class="fill" style="width:' + pct +
      '%"></div></div><b>' + pct.toFixed(1) + "%</b></div>";
  }).join("");
}

function renderCustomers(current, t) {
  let newOrders = 0;
  current.byChannel.forEach((c, a) => {
    if (state.channel < 0 || state.channel === a) newOrders += c.orders * newShare[a];
  });
  const newPct = (newOrders / t.orders) * 100;
  $("#customers").innerHTML =
    '<div class="kpi-value">' + whole(newOrders) + " new buyers</div>" +
    '<div class="split"><div style="width:' + newPct + '%;background:#2A9D8F">New ' + newPct.toFixed(0) + "%</div>" +
    '<div style="width:' + (100 - newPct) + '%;background:#7C6CE0">Returning ' + (100 - newPct).toFixed(0) + "%</div></div>" +
    '<p class="hint">' + whole(t.orders - newOrders) + " orders came from returning customers.</p>";
}

function renderProducts(current, previous) {
  // [name, category index, share of the category's revenue, price]
  const products = [
    ["Merino crew sweater", 0, 0.34, 92], ["Trail rain shell", 0, 0.28, 148],
    ["Linen throw blanket", 1, 0.30, 76], ["Stoneware dinner set", 1, 0.32, 128],
    ["Vitamin C serum", 2, 0.40, 38], ["Daily SPF 40", 2, 0.30, 28],
    ["Wireless earbuds", 3, 0.45, 119], ["Smart desk lamp", 3, 0.25, 84]
  ];
  const rows = products
    .filter((p) => state.category < 0 || p[1] === state.category)
    .map((p) => {
      const revenue = current.byCategory[p[1]].revenue * p[2];
      return {
        name: p[0], category: categories[p[1]], revenue: revenue, units: revenue / p[3],
        change: percentChange(current.byCategory[p[1]].revenue, previous.byCategory[p[1]].revenue)
      };
    })
    .sort((a, b) => b.revenue - a.revenue);

  $("#productTable").innerHTML =
    '<tr><th>Product</th><th>Category</th><th class="right">Units</th><th class="right">Revenue</th><th class="right">Change</th></tr>' +
    rows.map((r) => "<tr><td>" + r.name + "</td><td>" + r.category + '</td><td class="right">' + whole(r.units) +
      '</td><td class="right">' + money(r.revenue) + '</td><td class="right ' + (r.change >= 0 ? "up" : "down") + '">' +
      changeHTML(r.change) + "</td></tr>").join("");
}

function renderCampaigns(current) {
  // [name, channel index, share of the channel's spend, performance vs channel average]
  const campaigns = [
    ["Black Friday sitewide", 1, 0.38, 1.15], ["Brand search", 1, 0.22, 2.1], ["Shopping feed", 1, 0.40, 1.0],
    ["Holiday gift guide reels", 2, 0.55, 0.9], ["Creator partnerships", 2, 0.45, 1.1],
    ["Cart recovery flow", 3, 0.50, 1.6], ["Winter launch newsletter", 3, 0.50, 0.9]
  ].filter((c) => state.channel < 0 || c[1] === state.channel);

  if (campaigns.length === 0) {
    $("#campaignTable").innerHTML = '<tr><td class="empty">' + channels[state.channel] +
      " has no paid campaigns. Pick Paid search, Social or Email to compare campaigns.</td></tr>";
    return;
  }
  const rows = campaigns.map((c) => {
    const ch = current.byChannel[c[1]];
    const spend = ch.spend * c[2];
    const revenue = spend * (ch.revenue / ch.spend) * c[3];
    return { name: c[0], channel: channels[c[1]], spend: spend, revenue: revenue, roas: revenue / spend };
  });
  $("#campaignTable").innerHTML =
    '<tr><th>Campaign</th><th>Channel</th><th class="right">Spend</th><th class="right">Revenue</th><th class="right">ROAS</th></tr>' +
    rows.map((r) => {
      const cls = r.roas >= 2 ? "up" : r.roas < 1.2 ? "down" : "";
      return "<tr><td>" + r.name + "</td><td>" + r.channel + '</td><td class="right">' + money(r.spend) +
        '</td><td class="right">' + money(r.revenue) + '</td><td class="right ' + cls + '">' + r.roas.toFixed(2) + "x</td></tr>";
    }).join("");
}

// ---------- Line chart (plain SVG) ----------
function drawChart(n) {
  const box = $("#chart");
  const width = Math.max(280, box.clientWidth), height = 230;
  const left = 46, right = 10, top = 12, bottom = 26;
  const plotW = width - left - right, plotH = height - top - bottom;

  const all = dailyValues(state.metric);
  const now = all.slice(totalDays - n);
  const before = all.slice(totalDays - 2 * n, totalDays - n);
  const format = state.metric === "revenue" ? money : whole;
  const maxValue = Math.max(...now, ...before) * 1.1;

  const x = (i) => left + (i / (n - 1)) * plotW;
  const y = (v) => top + plotH - (v / maxValue) * plotH;
  const line = (arr) => arr.map((v, i) => (i ? "L" : "M") + x(i).toFixed(1) + " " + y(v).toFixed(1)).join("");

  let svg = "";
  for (let t = 0; t <= 4; t++) { // grid lines and y labels
    const v = (maxValue * t) / 4;
    svg += '<line x1="' + left + '" x2="' + (width - right) + '" y1="' + y(v) + '" y2="' + y(v) + '" stroke="var(--border)"/>' +
      '<text x="' + (left - 6) + '" y="' + (y(v) + 4) + '" text-anchor="end" font-size="11" fill="var(--muted)">' + format(v) + "</text>";
  }
  for (let t = 0; t < 4; t++) { // four date labels along the bottom
    const i = Math.round((t * (n - 1)) / 3);
    const anchor = t === 0 ? "start" : t === 3 ? "end" : "middle";
    svg += '<text x="' + x(i) + '" y="' + (height - 6) + '" text-anchor="' + anchor + '" font-size="11" fill="var(--muted)">' +
      shortDate(days[totalDays - n + i].date) + "</text>";
  }
  // Black Friday marker (2 days before the last day)
  const bf = n - 3;
  svg += '<line x1="' + x(bf) + '" x2="' + x(bf) + '" y1="' + top + '" y2="' + (top + plotH) + '" stroke="#E9A23B" stroke-dasharray="3 3"/>' +
    '<text x="' + (x(bf) - 4) + '" y="' + (top + 10) + '" text-anchor="end" font-size="11" font-weight="600" fill="#E9A23B">Black Friday</text>';

  const old = box.querySelector("svg");
  if (old) old.remove();
  box.insertAdjacentHTML("afterbegin",
    '<svg width="' + width + '" height="' + height + '">' + svg +
    '<path d="' + line(before) + '" fill="none" stroke="var(--muted)" stroke-width="1.5" stroke-dasharray="4 4" opacity=".7"/>' +
    '<path d="' + line(now) + '" fill="none" stroke="var(--main)" stroke-width="2.5" stroke-linejoin="round"/>' +
    '<circle id="dot" r="4.5" fill="var(--main)" stroke="var(--card)" stroke-width="2" style="display:none"/>' +
    '<rect id="hit" x="' + left + '" y="0" width="' + plotW + '" height="' + height + '" fill="transparent"/></svg>');
  $("#chartNote").textContent = "Solid line: last " + n + " days. Dashed line: previous " + n + " days.";

  // hover / touch tooltip
  const tooltip = $("#tooltip"), dot = $("#dot"), hit = $("#hit");
  function showTip(e) {
    const rect = hit.getBoundingClientRect();
    const px = (e.touches ? e.touches[0].clientX : e.clientX) - rect.left;
    const i = Math.max(0, Math.min(n - 1, Math.round((px / plotW) * (n - 1))));
    dot.setAttribute("cx", x(i)); dot.setAttribute("cy", y(now[i])); dot.style.display = "";
    tooltip.style.display = "block";
    tooltip.innerHTML = "<b>" + shortDate(days[totalDays - n + i].date) + "</b>: " + format(now[i]) + "<br>Before: " + format(before[i]);
    tooltip.style.left = Math.min(width - 120, Math.max(0, x(i) - 50)) + "px";
    tooltip.style.top = "0px";
  }
  hit.addEventListener("mousemove", showTip);
  hit.addEventListener("touchstart", showTip, { passive: true });
  hit.addEventListener("touchmove", showTip, { passive: true });
  hit.addEventListener("mouseleave", () => { tooltip.style.display = "none"; dot.style.display = "none"; });
}

// ---------- Events ----------
channelSelect.innerHTML = '<option value="-1">All channels</option>' + channels.map((c, i) => '<option value="' + i + '">' + c + "</option>").join("");
categorySelect.innerHTML = '<option value="-1">All categories</option>' + categories.map((c, i) => '<option value="' + i + '">' + c + "</option>").join("");

rangeButtons.addEventListener("click", (e) => {
  if (e.target.dataset.days) { state.days = +e.target.dataset.days; render(); }
});
metricButtons.addEventListener("click", (e) => {
  if (e.target.dataset.metric) { state.metric = e.target.dataset.metric; render(); }
});
channelSelect.addEventListener("change", (e) => { state.channel = +e.target.value; render(); });
categorySelect.addEventListener("change", (e) => { state.category = +e.target.value; render(); });

// clicking a bar toggles that filter on or off
function onBarClick(e) {
  const row = e.target.closest(".row");
  if (!row) return;
  const key = row.dataset.key, index = +row.dataset.index;
  state[key] = state[key] === index ? -1 : index;
  render();
}
channelBars.addEventListener("click", onBarClick);
categoryBars.addEventListener("click", onBarClick);

window.addEventListener("resize", () => drawChart(state.days));
render();
