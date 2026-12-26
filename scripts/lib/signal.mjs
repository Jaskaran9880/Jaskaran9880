import { escapeXml } from "./xml.mjs";

const FONT = "'Segoe UI', 'Helvetica Neue', Arial, sans-serif";
const COLORS = {
  bgStart: "#17110C", bgEnd: "#24170D", border: "#F5A524",
  primary: "#F5A524", text: "#F5F0E8", muted: "#A8A29E", faint: "#6E655D",
  track: "#FFFFFF14", grid: "#FFFFFF0F",
  levels: ["#2A211A", "#5C3A12", "#A6660F", "#E0961C", "#FFC65C"]
};

const QUERY = `query($login: String!, $from: DateTime!, $to: DateTime!) {
  user(login: $login) {
    followers { totalCount }
    repositories(first: 100, ownerAffiliations: OWNER, isFork: false, orderBy: { field: STARGAZERS, direction: DESC }) {
      totalCount
      nodes { stargazerCount isPrivate }
    }
    contributionsCollection(from: $from, to: $to) {
      contributionCalendar { totalContributions weeks { contributionDays { date contributionCount } } }
    }
  }
}`;

export async function fetchSignalData(username, token) {
  const to = new Date();
  const from = new Date(to.getTime() - 365 * 24 * 60 * 60 * 1000);
  const response = await fetch("https://api.github.com/graphql", {
    method: "POST",
    headers: { Authorization: `bearer ${token}`, "Content-Type": "application/json", "User-Agent": "profile-signal" },
    body: JSON.stringify({ query: QUERY, variables: { login: username, from: from.toISOString(), to: to.toISOString() } })
  });
  if (!response.ok) throw new Error(`GitHub GraphQL request failed (${response.status}).`);
  const payload = await response.json();
  if (payload.errors?.length) throw new Error(payload.errors[0].message);
  const user = payload.data.user;
  const days = user.contributionsCollection.contributionCalendar.weeks.flatMap((week) => week.contributionDays);
  const publicRepos = user.repositories.nodes.filter((repo) => !repo.isPrivate);
  return {
    days,
    total: user.contributionsCollection.contributionCalendar.totalContributions,
    repos: publicRepos.length,
    stars: publicRepos.reduce((sum, repo) => sum + repo.stargazerCount, 0),
    followers: user.followers.totalCount
  };
}

export function computeStats(data) {
  const days = data.days;
  const last90 = days.slice(-90);
  const active90 = last90.filter((day) => day.contributionCount > 0).length;
  const best = days.reduce((top, day) => (day.contributionCount > top.contributionCount ? day : top), days[0]);
  let longest = 0;
  let run = 0;
  for (const day of days) {
    run = day.contributionCount > 0 ? run + 1 : 0;
    longest = Math.max(longest, run);
  }
  let current = 0;
  for (let index = days.length - 1; index >= 0; index -= 1) {
    if (days[index].contributionCount > 0) current += 1;
    else if (index !== days.length - 1) break;
  }
  const total90 = last90.reduce((sum, day) => sum + day.contributionCount, 0);
  return { last90, active90, total90, best, longest, current, total: data.total, allDays: days };
}

function shortDate(iso) {
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`));
}

function card(width, height, radius, body) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${COLORS.bgStart}"/><stop offset="1" stop-color="${COLORS.bgEnd}"/></linearGradient>
    <linearGradient id="line" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#B45309"/><stop offset="0.55" stop-color="#F5A524"/><stop offset="1" stop-color="#FFD08A"/></linearGradient>
    <linearGradient id="area" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#F5A524" stop-opacity="0.32"/><stop offset="1" stop-color="#F5A524" stop-opacity="0"/></linearGradient>
    <linearGradient id="bar" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#D97706"/><stop offset="1" stop-color="#FFD08A"/></linearGradient>
    <radialGradient id="glow" cx="0.9" cy="0" r="0.8"><stop offset="0" stop-color="#F5A524" stop-opacity="0.22"/><stop offset="1" stop-color="#F5A524" stop-opacity="0"/></radialGradient>
    <clipPath id="clip"><rect width="${width}" height="${height}" rx="${radius}"/></clipPath>
  </defs>
  <g clip-path="url(#clip)">
    <rect width="${width}" height="${height}" fill="url(#bg)"/>
    <rect width="${width}" height="${height}" fill="url(#glow)"/>
${body}
  </g>
  <rect x="0.75" y="0.75" width="${width - 1.5}" height="${height - 1.5}" rx="${radius - 0.75}" fill="none" stroke="${COLORS.border}" stroke-opacity="0.28" stroke-width="1.5"/>
</svg>`.trim();
}

function tile(x, value, label, sub, accent = COLORS.text) {
  return `<text x="${x}" y="104" font-family="${FONT}" font-size="28" font-weight="800" fill="${accent}">${escapeXml(value)}</text>
    <text x="${x}" y="126" font-family="${FONT}" font-size="13" fill="${COLORS.muted}">${escapeXml(label)}</text>
    <text x="${x}" y="145" font-family="${FONT}" font-size="13" fill="${COLORS.faint}">${escapeXml(sub)}</text>`;
}

export function renderActivityCard(username, stats) {
  const W = 1000;
  const chart = { left: 62, right: 962, top: 186, bottom: 306 };
  const values = stats.last90.map((day) => day.contributionCount);
  const max = Math.max(4, ...values);
  const step = (chart.right - chart.left) / (values.length - 1);
  const px = (index) => chart.left + index * step;
  const py = (value) => chart.bottom - (value / max) * (chart.bottom - chart.top);
  const points = values.map((value, index) => `${px(index).toFixed(1)},${py(value).toFixed(1)}`).join(" ");
  const peakIndex = values.indexOf(Math.max(...values));
  const peakX = px(peakIndex);
  const peakY = py(values[peakIndex]);

  const yTicks = [0, Math.round(max / 2), max];
  const yLabels = yTicks.map((tick) => `<text x="${chart.left - 12}" y="${py(tick) + 4}" text-anchor="end" font-family="${FONT}" font-size="12" fill="${COLORS.faint}">${tick}</text><line x1="${chart.left}" y1="${py(tick)}" x2="${chart.right}" y2="${py(tick)}" stroke="${COLORS.grid}"/>`).join("");

  const monthLabels = [];
  let lastMonth = "";
  stats.last90.forEach((day, index) => {
    const month = day.date.slice(0, 7);
    if (month !== lastMonth && index > 0) {
      const label = new Intl.DateTimeFormat("en-US", { month: "short", timeZone: "UTC" }).format(new Date(`${day.date}T00:00:00Z`));
      monthLabels.push(`<text x="${px(index)}" y="${chart.bottom + 24}" text-anchor="middle" font-family="${FONT}" font-size="12" fill="${COLORS.muted}">${label}</text>`);
    }
    lastMonth = month;
  });

  const pillWidth = 176;
  const pillX = Math.min(chart.right - pillWidth, Math.max(chart.left, peakX - pillWidth / 2));
  const pillY = Math.max(154, peakY - 44);

  const heat = { cell: 12, gap: 3, x: 50, y: 392 };
  const levelFor = (count) => (count === 0 ? 0 : count <= 1 ? 1 : count <= 3 ? 2 : count <= 6 ? 3 : 4);
  let heatCells = "";
  dataWeeks(stats).forEach((week, column) => {
    week.forEach((day, row) => {
      if (!day) return;
      heatCells += `<rect x="${heat.x + column * (heat.cell + heat.gap)}" y="${heat.y + row * (heat.cell + heat.gap)}" width="${heat.cell}" height="${heat.cell}" rx="2.5" fill="${COLORS.levels[levelFor(day.contributionCount)]}"/>`;
    });
  });
  const legendX = W - 50 - (5 * 15 + 86);
  const legend = ["Less", ...COLORS.levels, "More"].map((item, index) => {
    if (index === 0) return `<text x="${legendX}" y="${heat.y + 8 * 15 - 2}" font-family="${FONT}" font-size="12" fill="${COLORS.muted}">Less</text>`;
    if (index === 6) return `<text x="${legendX + 5 * 15 + 6}" y="${heat.y + 8 * 15 - 2}" font-family="${FONT}" font-size="12" fill="${COLORS.muted}">More</text>`;
    return `<rect x="${legendX + 34 + (index - 1) * 15}" y="${heat.y + 7 * 15 - 10}" width="11" height="11" rx="2.5" fill="${COLORS.levels[index - 1]}"/>`;
  }).join("");

  const body = `    <text x="50" y="52" font-family="${FONT}" font-size="14" font-weight="700" letter-spacing="3" fill="${COLORS.primary}">CONTRIBUTION ACTIVITY · @${escapeXml(username.toUpperCase())}</text>
    ${tile(50, String(stats.total90), "contributions · last 90 days", "total in window", COLORS.primary)}
    ${tile(292, String(stats.active90), "active days", "last 90 days")}
    ${tile(524, String(stats.best.contributionCount), "best day", shortDate(stats.best.date))}
    ${tile(766, `${stats.current}d`, "current streak", "consecutive days", COLORS.primary)}
    <line x1="50" y1="160" x2="${W - 50}" y2="160" stroke="${COLORS.grid}"/>
    ${yLabels}
    <polygon points="${px(0).toFixed(1)},${chart.bottom} ${points} ${px(values.length - 1).toFixed(1)},${chart.bottom}" fill="url(#area)"/>
    <polyline points="${points}" fill="none" stroke="url(#line)" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round"/>
    ${monthLabels.join("")}
    <circle cx="${peakX.toFixed(1)}" cy="${peakY.toFixed(1)}" r="5" fill="${COLORS.primary}" stroke="${COLORS.bgStart}" stroke-width="2"/>
    <rect x="${pillX.toFixed(1)}" y="${pillY}" width="${pillWidth}" height="28" rx="14" fill="#2A1C0D" stroke="${COLORS.primary}" stroke-opacity="0.55"/>
    <text x="${(pillX + pillWidth / 2).toFixed(1)}" y="${pillY + 19}" text-anchor="middle" font-family="${FONT}" font-size="12" font-weight="700" fill="${COLORS.primary}">Peak · ${shortDate(stats.last90[peakIndex].date)} · ${values[peakIndex]}</text>
    <line x1="50" y1="352" x2="${W - 50}" y2="352" stroke="${COLORS.grid}"/>
    <text x="50" y="376" font-family="${FONT}" font-size="14" font-weight="700" fill="${COLORS.text}">${stats.total} contributions in the last year <tspan fill="${COLORS.faint}" font-weight="400">·</tspan> <tspan fill="${COLORS.muted}" font-weight="400">longest streak ${stats.longest} days</tspan></text>
    ${heatCells}
    ${legend}`;
  return card(W, 520, 24, body);
}

function dataWeeks(stats) {
  // Rebuild columns from the calendar days so the heatmap always has 7 rows per column.
  const weeks = [];
  let week = new Array(7).fill(null);
  for (const day of stats.allDays) {
    const weekday = new Date(`${day.date}T00:00:00Z`).getUTCDay();
    if (weekday === 0 && week.some(Boolean)) {
      weeks.push(week);
      week = new Array(7).fill(null);
    }
    week[weekday] = day;
  }
  if (week.some(Boolean)) weeks.push(week);
  return weeks.slice(-53);
}

export function renderSignalCard(username, data, stats) {
  const W = 1000;
  const items = [
    { label: "STARS", value: data.stars, hint: "across public repos" },
    { label: "CONTRIBUTIONS", value: stats.total, hint: "in the last year" },
    { label: "REPOS", value: data.repos, hint: "public repositories" },
    { label: "FOLLOWERS", value: data.followers, hint: "watching the build" }
  ];
  const max = Math.max(1, ...items.map((item) => item.value));
  const tileWidth = 210;
  const gap = 18;
  const startX = 50;
  const tileY = 96;
  const tiles = items.map((item, index) => {
    const x = startX + index * (tileWidth + gap);
    const ratio = Math.max(0.03, item.value / max);
    const valueText = item.value >= 1000 ? `${(item.value / 1000).toFixed(1)}K` : String(item.value);
    const accent = index === 0 ? COLORS.primary : index === 2 ? "#FFD08A" : COLORS.text;
    return `<rect x="${x}" y="${tileY}" width="${tileWidth}" height="98" rx="12" fill="#FFFFFF08" stroke="${COLORS.border}" stroke-opacity="0.16"/>
      <text x="${x + 16}" y="${tileY + 26}" font-family="${FONT}" font-size="12" font-weight="700" letter-spacing="1.4" fill="${COLORS.muted}">${item.label}</text>
      <text x="${x + 16}" y="${tileY + 60}" font-family="${FONT}" font-size="30" font-weight="800" fill="${accent}">${escapeXml(valueText)}</text>
      <rect x="${x + 16}" y="${tileY + 74}" width="${tileWidth - 32}" height="5" rx="2.5" fill="${COLORS.track}"/>
      <rect x="${x + 16}" y="${tileY + 74}" width="${((tileWidth - 32) * ratio).toFixed(1)}" height="5" rx="2.5" fill="url(#bar)"/>
      <text x="${x + 16}" y="${tileY + 92}" font-family="${FONT}" font-size="10" fill="${COLORS.faint}">${item.hint}</text>`;
  }).join("\n    ");
  const body = `    <text x="50" y="52" font-family="${FONT}" font-size="26" font-weight="800" fill="${COLORS.text}">Profile Signal</text>
    <text x="50" y="74" font-family="${FONT}" font-size="13" fill="${COLORS.muted}">Live GitHub stats · @${escapeXml(username)}</text>
    ${tiles}`;
  return card(W, 220, 24, body);
}
