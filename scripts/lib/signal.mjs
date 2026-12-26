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
      nodes { name description url stargazerCount pushedAt isPrivate languages(first: 10) { edges { size node { name } } } }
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
  const languageBytes = new Map();
  for (const repo of publicRepos) {
    for (const edge of repo.languages.edges) {
      const name = edge.node.name;
      languageBytes.set(name, (languageBytes.get(name) || 0) + edge.size);
    }
  }
  const languages = [...languageBytes.entries()].map(([name, bytes]) => ({ name, bytes })).sort((a, b) => b.bytes - a.bytes);
  const repos = publicRepos
    .map((repo) => {
      const repoLangs = repo.languages.edges.map((edge) => ({ name: edge.node.name, size: edge.size })).sort((a, b) => b.size - a.size);
      const repoTotal = Math.max(1, repoLangs.reduce((sum, item) => sum + item.size, 0));
      return {
        name: repo.name,
        description: repo.description || "",
        url: repo.url,
        stars: repo.stargazerCount,
        pushedAt: repo.pushedAt,
        language: repoLangs[0]?.name || "",
        languageShare: repoLangs[0] ? Math.round((repoLangs[0].size / repoTotal) * 100) : 0
      };
    })
    .sort((a, b) => new Date(b.pushedAt) - new Date(a.pushedAt));
  return {
    languages,
    repos,
    days,
    total: user.contributionsCollection.contributionCalendar.totalContributions,
    repoCount: publicRepos.length,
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

const LANGUAGE_CODES = { Kotlin: "KT", JavaScript: "JS", TypeScript: "TS", Python: "PY", HTML: "HT", CSS: "CS", "C++": "C+", "C#": "C#", C: "C", Java: "JV", PowerShell: "PS", Shell: "SH", Other: "OT" };

export function renderLanguageCard(username, languages) {
  const W = 1000;
  const top = languages.slice(0, 6);
  const restBytes = languages.slice(6).reduce((sum, item) => sum + item.bytes, 0);
  if (restBytes > 0) top.push({ name: "Other", bytes: restBytes });
  const total = Math.max(1, top.reduce((sum, item) => sum + item.bytes, 0));
  const palette = ["#F5A524", "#FFC65C", "#E0961C", "#D97706", "#A6660F", "#8A7A6A", "#6E655D"];
  const rowHeight = 36;
  const height = 122 + top.length * rowHeight + 14;
  const rows = top.map((item, index) => {
    const y = 118 + index * rowHeight;
    const percent = (item.bytes / total) * 100;
    const width = Math.max(4, ((W - 50 - 200 - 70) * item.bytes) / total);
    const code = LANGUAGE_CODES[item.name] || item.name.slice(0, 2).toUpperCase();
    const color = palette[index % palette.length];
    return `<rect x="50" y="${y - 4}" width="24" height="24" rx="6" fill="${color}" fill-opacity="0.22" stroke="${color}" stroke-opacity="0.5"/>
      <text x="62" y="${y + 12}" text-anchor="middle" font-family="${FONT}" font-size="10" font-weight="800" fill="${color}">${escapeXml(code)}</text>
      <text x="86" y="${y + 12}" font-family="${FONT}" font-size="14" font-weight="600" fill="${COLORS.text}">${escapeXml(item.name)}</text>
      <rect x="200" y="${y + 1}" width="${W - 50 - 200 - 70}" height="12" rx="6" fill="${COLORS.track}"/>
      <rect x="200" y="${y + 1}" width="${width.toFixed(1)}" height="12" rx="6" fill="${color}"/>
      <text x="${W - 50}" y="${y + 12}" text-anchor="end" font-family="${FONT}" font-size="13" font-weight="700" fill="${COLORS.muted}">${percent.toFixed(1)}%</text>`;
  }).join("\n    ");
  const body = `    <text x="50" y="50" font-family="${FONT}" font-size="14" font-weight="700" letter-spacing="3" fill="${COLORS.primary}">POWERS · LANGUAGE ACTIVITY</text>
    <text x="50" y="74" font-family="${FONT}" font-size="13" fill="${COLORS.muted}">Code bytes across public repositories · @${escapeXml(username)}</text>
    <line x1="50" y1="92" x2="${W - 50}" y2="92" stroke="${COLORS.grid}"/>
    ${rows}`;
  return card(W, height, 24, body);
}

function relativeTime(iso) {
  const days = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 86400000));
  if (days === 0) return "Updated today";
  if (days === 1) return "Updated 1 day ago";
  if (days < 30) return `Updated ${days} days ago`;
  const months = Math.round(days / 30);
  return months <= 1 ? "Updated 1 month ago" : `Updated ${months} months ago`;
}

function compactCount(value) {
  return value >= 1000 ? `${(value / 1000).toFixed(1)}K` : String(value);
}

const STRIP_THUMBS = [
  ["#7A3410", "#D98A3D", "#F7C982"],
  ["#8C3B1C", "#E07B39", "#F5B05C"],
  ["#5E2A12", "#B45309", "#F0A24E"],
  ["#6B2E0E", "#C2622A", "#F2B872"]
];

function wrapText(text, maxChars, maxLines) {
  const words = String(text).split(/\s+/);
  const lines = [];
  let line = "";
  for (const word of words) {
    if ((line + " " + word).trim().length > maxChars) {
      lines.push(line);
      line = word;
      if (lines.length === maxLines) break;
    } else line = (line + " " + word).trim();
  }
  if (lines.length < maxLines && line) lines.push(line);
  const consumed = lines.join(" ").length;
  if (consumed < String(text).length - 1 && lines.length) lines[lines.length - 1] = lines[lines.length - 1].replace(/.{2}$/, "$&…");
  return lines;
}

export function renderProjectStrip(config) {
  const W = 1000;
  const projects = config.projects.slice(0, 4);
  const pad = 50;
  const gap = 16;
  const cardW = (W - pad * 2 - gap * (projects.length - 1)) / projects.length;
  const cardY = 68;
  const thumbH = 96;
  const cardH = 190;
  let defs = "";
  const cards = projects.map((project, index) => {
    const x = pad + index * (cardW + gap);
    const [c1, c2, c3] = STRIP_THUMBS[index % STRIP_THUMBS.length];
    const title = project.name.toUpperCase();
    const summaryLines = wrapText(project.summary, Math.floor(cardW / 6.1), 2);
    defs += `<linearGradient id="thumb${index}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${c1}"/><stop offset="0.6" stop-color="${c2}"/><stop offset="1" stop-color="${c3}"/></linearGradient><clipPath id="cardclip${index}"><rect x="${x}" y="${cardY}" width="${cardW}" height="${cardH}" rx="14"/></clipPath>`;
    return `<g clip-path="url(#cardclip${index})">
      <rect x="${x}" y="${cardY}" width="${cardW}" height="${thumbH}" fill="url(#thumb${index})"/>
      <circle cx="${x + cardW - 34}" cy="${cardY + 34}" r="40" fill="none" stroke="#FFFFFF" stroke-opacity="0.22" stroke-width="10"/>
      <circle cx="${x + cardW - 12}" cy="${cardY + 60}" r="22" fill="#FFFFFF" fill-opacity="0.1"/>
      <rect x="${x}" y="${cardY}" width="${cardW}" height="${thumbH}" fill="#140F0C" fill-opacity="0.18"/>
      <text x="${x + 16}" y="${cardY + thumbH - 16}" font-family="${FONT}" font-size="21" font-weight="900" letter-spacing="0.2" fill="#FFFFFF">${escapeXml(title)}</text>
      <rect x="${x}" y="${cardY + thumbH}" width="${cardW}" height="${cardH - thumbH}" fill="#FFFFFF" fill-opacity="0.05"/>
      <text x="${x + 16}" y="${cardY + thumbH + 24}" font-family="${FONT}" font-size="12" font-weight="700" fill="${COLORS.primary}">S1·E${index + 1} <tspan fill="${COLORS.faint}" font-weight="400">· ${escapeXml(project.focus)}</tspan></text>
      ${summaryLines.map((line, lineIndex) => `<text x="${x + 16}" y="${cardY + thumbH + 46 + lineIndex * 16}" font-family="${FONT}" font-size="12" fill="${COLORS.muted}">${escapeXml(line)}</text>`).join("")}
    </g>`;
  }).join("\n    ");
  const body = `<defs>${defs}</defs>
    <text x="50" y="46" font-family="${FONT}" font-size="22" font-weight="800" fill="${COLORS.text}">Continue building</text>
    <text x="262" y="45" font-family="${FONT}" font-size="12" fill="${COLORS.muted}">currently shipping</text>
    <text x="${W - 50}" y="44" text-anchor="end" font-family="${FONT}" font-size="12" fill="${COLORS.muted}">@${escapeXml(config.profile.username)}</text>
    ${cards}`;
  return card(W, cardY + cardH + 22, 24, body);
}

export function renderProjectList(config, repos) {
  const W = 1000;
  const pad = 50;
  const gap = 14;
  const colW = (W - pad * 2 - gap) / 2;
  const rowH = 138;
  const username = config.profile.username;
  const entries = [];
  for (const project of config.projects) {
    const slug = project.url.split("/").pop().toLowerCase();
    if (slug === username.toLowerCase()) continue;
    const live = repos.find((repo) => repo.name.toLowerCase() === slug);
    entries.push({ ...(live || { description: project.summary, stars: 0, pushedAt: new Date().toISOString(), language: project.focus.split(" ")[0], languageShare: 100 }), title: project.name, url: project.url });
  }
  for (const repo of repos) {
    if (entries.length >= 3) break;
    if (repo.name.toLowerCase() === username.toLowerCase()) continue;
    if (!entries.some((entry) => entry.url && entry.url.toLowerCase() === repo.url.toLowerCase())) entries.push({ ...repo, title: repo.name });
  }
  const cells = entries.slice(0, 4);
  const body = [];
  let maxY = 0;
  cells.forEach((repo, index) => {
    const x = pad + (index % 2) * (colW + gap);
    const y = 84 + Math.floor(index / 2) * (rowH + gap);
    maxY = Math.max(maxY, y + rowH);
    const descLines = wrapText(repo.description || "Personal project", Math.floor((colW - 36) / 6.3), 2);
    const pct = Math.max(0, Math.min(100, repo.languageShare));
    const circumference = 2 * Math.PI * 22;
    const dash = (pct / 100) * circumference;
    const ringColor = ["#F5A524", "#FFC65C", "#E0961C", "#D97706"][index % 4];
    const pillWidth = Math.min(colW - 120, Math.max(48, (repo.language || "Code").length * 7.5 + 22));
    body.push(`<rect x="${x}" y="${y}" width="${colW}" height="${rowH}" rx="14" fill="#FFFFFF08" stroke="${COLORS.border}" stroke-opacity="0.16"/>
      <circle cx="${x + colW - 26}" cy="${y + 22}" r="3.5" fill="${ringColor}"/>
      <text x="${x + 18}" y="${y + 30}" font-family="${FONT}" font-size="19" font-weight="800" fill="${COLORS.text}">${escapeXml(repo.title)}</text>
      ${descLines.map((line, lineIndex) => `<text x="${x + 18}" y="${y + 52 + lineIndex * 16}" font-family="${FONT}" font-size="12" fill="${COLORS.muted}">${escapeXml(line)}</text>`).join("")}
      <rect x="${x + 18}" y="${y + 84}" width="${pillWidth}" height="22" rx="6" fill="${ringColor}" fill-opacity="0.16"/>
      <text x="${x + 29}" y="${y + 99}" font-family="${FONT}" font-size="11" font-weight="700" fill="${ringColor}">${escapeXml(repo.language || "Code")}</text>
      <text x="${x + 18}" y="${y + 124}" font-family="${FONT}" font-size="12" fill="${COLORS.muted}">★ ${compactCount(repo.stars)}   ·   ${relativeTime(repo.pushedAt)}</text>
      <circle cx="${x + colW - 52}" cy="${y + rowH - 42}" r="22" fill="none" stroke="${COLORS.track}" stroke-width="5"/>
      <circle cx="${x + colW - 52}" cy="${y + rowH - 42}" r="22" fill="none" stroke="${ringColor}" stroke-width="5" stroke-linecap="round" stroke-dasharray="${dash.toFixed(1)} ${(circumference - dash).toFixed(1)}" transform="rotate(-90 ${x + colW - 52} ${y + rowH - 42})"/>
      <text x="${x + colW - 52}" y="${y + rowH - 38}" text-anchor="middle" font-family="${FONT}" font-size="12" font-weight="800" fill="${COLORS.text}">${pct}%</text>`);
  });
  const index = cells.length;
  if (index < 4) {
    const x = pad + (index % 2) * (colW + gap);
    const y = 84 + Math.floor(index / 2) * (rowH + gap);
    maxY = Math.max(maxY, y + rowH);
    body.push(`<a href="https://github.com/${escapeXml(username)}?tab=repositories">
      <rect x="${x}" y="${y}" width="${colW}" height="${rowH}" rx="14" fill="none" stroke="${COLORS.border}" stroke-opacity="0.28" stroke-dasharray="6 6"/>
      <text x="${x + colW / 2}" y="${y + rowH / 2 + 2}" text-anchor="middle" font-family="${FONT}" font-size="16" font-weight="700" fill="${COLORS.primary}">More on GitHub →</text>
      <text x="${x + colW / 2}" y="${y + rowH / 2 + 26}" text-anchor="middle" font-family="${FONT}" font-size="12" fill="${COLORS.muted}">every project lives here</text>
    </a>`);
  }
  const height = maxY + 26;
  const content = `    <text x="50" y="48" font-family="${FONT}" font-size="14" font-weight="700" letter-spacing="3" fill="${COLORS.primary}">PROJECTS.LIST</text>
    <text x="220" y="48" font-family="'Consolas', 'Courier New', monospace" font-size="12" fill="${COLORS.faint}">//projects · all</text>
    <text x="${W - 50}" y="48" text-anchor="end" font-family="${FONT}" font-size="12" fill="${COLORS.muted}">${cells.length} projects</text>
    <line x1="50" y1="64" x2="${W - 50}" y2="64" stroke="${COLORS.grid}"/>
    ${body.join("\n    ")}`;
  return card(W, height, 24, content);
}

export function renderSignalCard(username, data, stats) {
  const W = 1000;
  const items = [
    { label: "STARS", value: data.stars, hint: "across public repos" },
    { label: "CONTRIBUTIONS", value: stats.total, hint: "in the last year" },
    { label: "REPOS", value: data.repoCount, hint: "public repositories" },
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
