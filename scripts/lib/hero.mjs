import { createHash } from "node:crypto";
import { mkdir, readdir, readFile, unlink, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import sharp from "sharp";
import { escapeXml } from "./xml.mjs";

const GENERATOR_VERSION = "cinematic-v2";

const layouts = {
  desktop: { width: 1180, height: 460, radius: 26, name: { x: 52, y: 172, size: 56, line: 62 }, photo: { x: 790, y: 0, width: 390, height: 460 } },
  mobile: { width: 720, height: 560, radius: 22, name: { x: 32, y: 132, size: 40, line: 50 }, photo: { x: 450, y: 0, width: 270, height: 320 } }
};

// Shortcut: heroStats live in profile.config.json, edit there instead of here.
const FALLBACK_BADGES = ["SEASON 04", "4 PUBLIC REPOS", "KOTLIN · PYTHON", "★ 2 STARS"];

const themes = {
  dark: {
    bgStart: "#140F0C", bgMid: "#1A130D", bgEnd: "#2B1B0C", glow: "#F6B24A", glowMid: "#C97B1E",
    warmStart: "#F7C873", warmEnd: "#B8681B", fade: "#150F0B", fadeBottom: "#140F0C",
    tag: "#F5A524", name: "#FFFFFF", badgeAccent: "#F5A524", badgeFill: "#FFFFFF", badgeFillOpacity: "0.08", badgeText: "#E7E5E4",
    tagline: "#D6D3D1", btnPrimaryFill: "#F5F2EC", btnPrimaryText: "#17110D", btnSecondaryFill: "#FFFFFF", btnSecondaryOpacity: "0.06", btnSecondaryStroke: "#FFFFFF", btnSecondaryStrokeOpacity: "0.22", btnSecondaryText: "#F5F5F4",
    border: "#F5A524", borderOpacity: "0.28"
  },
  light: {
    bgStart: "#FBF4E6", bgMid: "#F8EBD2", bgEnd: "#F1DDB6", glow: "#F6C56A", glowMid: "#E8A33D",
    warmStart: "#F9D48B", warmEnd: "#E2A24A", fade: "#F7EBD3", fadeBottom: "#F5E6C8",
    tag: "#B45309", name: "#1C130D", badgeAccent: "#D97706", badgeFill: "#1C130D", badgeFillOpacity: "0.07", badgeText: "#44403C",
    tagline: "#3F3A36", btnPrimaryFill: "#1C130D", btnPrimaryText: "#FBF4E6", btnSecondaryFill: "#1C130D", btnSecondaryOpacity: "0.04", btnSecondaryStroke: "#1C130D", btnSecondaryStrokeOpacity: "0.3", btnSecondaryText: "#1C130D",
    border: "#D97706", borderOpacity: "0.35"
  }
};

const FONT = "'Segoe UI', 'Helvetica Neue', Arial, sans-serif";
const DISPLAY = "'Arial Black', Impact, 'Helvetica Neue', sans-serif";

async function preparePhoto(sourceBuffer, sourcePath, width, height) {
  try {
    return `data:image/jpeg;base64,${(await sharp(sourceBuffer)
      .extract({ left: 10, top: 0, width: 920, height: 876 })
      .resize(width, height, { fit: "cover" })
      .jpeg({ quality: 84 })
      .toBuffer()).toString("base64")}`;
  } catch {
    throw new Error(`Could not read portrait image: ${sourcePath}`);
  }
}

function badgeRow(badges, x, y, firstAccent, t) {
  return badges.map((label, index) => {
    const width = Math.round(label.length * 8.4 + 28);
    const accent = index === 0 && firstAccent;
    const rect = accent
      ? `<rect x="${x}" y="${y}" width="${width}" height="30" rx="8" fill="none" stroke="${t.badgeAccent}" stroke-opacity="0.75"/>`
      : `<rect x="${x}" y="${y}" width="${width}" height="30" rx="8" fill="${t.badgeFill}" fill-opacity="${t.badgeFillOpacity}"/>`;
    const text = `<text x="${x + width / 2}" y="${y + 20}" text-anchor="middle" font-family="${FONT}" font-size="13" font-weight="700" letter-spacing="1.1" fill="${accent ? t.badgeAccent : t.badgeText}">${escapeXml(label)}</text>`;
    const svg = `${rect}${text}`;
    x += width + 10;
    return svg;
  }).join("");
}

function buttons(x, y, t) {
  return `
  <g>
    <rect x="${x}" y="${y}" width="186" height="44" rx="10" fill="${t.btnPrimaryFill}"/>
    <path d="M${x + 24} ${y + 14} l12 8 -12 8 z" fill="${t.btnPrimaryText}"/>
    <text x="${x + 44}" y="${y + 28}" font-family="${FONT}" font-size="16" font-weight="700" fill="${t.btnPrimaryText}">View profile</text>
    <rect x="${x + 198}" y="${y}" width="152" height="44" rx="10" fill="${t.btnSecondaryFill}" fill-opacity="${t.btnSecondaryOpacity}" stroke="${t.btnSecondaryStroke}" stroke-opacity="${t.btnSecondaryStrokeOpacity}"/>
    <circle cx="${x + 224}" cy="${y + 22}" r="8" fill="none" stroke="${t.btnSecondaryText}" stroke-width="1.6"/>
    <text x="${x + 224}" y="${y + 26.5}" text-anchor="middle" font-family="${FONT}" font-size="12" font-weight="700" fill="${t.btnSecondaryText}">i</text>
    <text x="${x + 240}" y="${y + 28}" font-family="${FONT}" font-size="16" font-weight="700" fill="${t.btnSecondaryText}">More info</text>
  </g>`;
}

function createHeroSvg(config, layout, photo, themeName) {
  const { width, height, radius, name, photo: slot } = layout;
  const t = themes[themeName];
  const badges = config.heroStats?.length ? config.heroStats : FALLBACK_BADGES;
  const isMobile = width < 1000;
  const words = config.profile.name.toUpperCase().split(" ");
  const firstLine = isMobile ? words[0] : words.slice(0, -1).join(" ");
  const secondLine = isMobile ? words.slice(1).join(" ") : words[words.length - 1];

  const badgeLayout = isMobile
    ? badgeRow(badges.slice(0, 2), 32, 222, true, t) + badgeRow(badges.slice(2), 32, 258, false, t)
    : badgeRow(badges, 56, 280, true, t);

  const taglineLines = isMobile
    ? ["Learning in public and growing my software development", "skills one commit at a time."]
    : ["Learning in public and growing my software development skills", "one commit at a time."];
  const taglineY = isMobile ? 402 : 346;
  const buttonY = isMobile ? 466 : 392;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${escapeXml(config.profile.name)} - ${escapeXml(config.profile.headline)}">
  <defs>
    <clipPath id="card"><rect width="${width}" height="${height}" rx="${radius}"/></clipPath>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${t.bgStart}"/>
      <stop offset="0.55" stop-color="${t.bgMid}"/>
      <stop offset="1" stop-color="${t.bgEnd}"/>
    </linearGradient>
    <radialGradient id="glow" cx="0.86" cy="0.05" r="0.75">
      <stop offset="0" stop-color="${t.glow}" stop-opacity="0.6"/>
      <stop offset="0.55" stop-color="${t.glowMid}" stop-opacity="0.18"/>
      <stop offset="1" stop-color="${t.glowMid}" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="warm" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${t.warmStart}"/>
      <stop offset="1" stop-color="${t.warmEnd}"/>
    </linearGradient>
    <linearGradient id="fade" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="${t.fade}" stop-opacity="1"/>
      <stop offset="0.45" stop-color="${t.fade}" stop-opacity="0.55"/>
      <stop offset="1" stop-color="${t.fade}" stop-opacity="0"/>
    </linearGradient>
    <linearGradient id="fadeBottom" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0.55" stop-color="${t.fadeBottom}" stop-opacity="0"/>
      <stop offset="1" stop-color="${t.fadeBottom}" stop-opacity="0.92"/>
    </linearGradient>
  </defs>
  <g clip-path="url(#card)">
    <rect width="${width}" height="${height}" fill="url(#bg)"/>
    <rect width="${width}" height="${height}" fill="url(#glow)"/>
    <rect x="${slot.x}" y="${slot.y}" width="${slot.width}" height="${slot.height}" fill="url(#warm)"/>
    <image href="${photo}" x="${slot.x}" y="${slot.y}" width="${slot.width}" height="${slot.height}" preserveAspectRatio="xMidYMid slice"/>
    <rect x="${slot.x}" y="${slot.y}" width="${Math.round(slot.width * 0.62)}" height="${slot.height}" fill="url(#fade)"/>
    <rect x="${slot.x}" y="${slot.y}" width="${slot.width}" height="${slot.height}" fill="url(#fadeBottom)"/>
    <text x="${name.x}" y="${isMobile ? 54 : 64}" font-family="${FONT}" font-size="${isMobile ? 14 : 17}" font-weight="700" letter-spacing="${isMobile ? 2.6 : 4}" fill="${t.tag}">▶ NOW BUILDING</text>
    <text x="${name.x - 4}" y="${name.y}" font-family="${DISPLAY}" font-size="${name.size}" font-weight="900" letter-spacing="-2" fill="${t.name}">${escapeXml(firstLine)}</text>
    <text x="${name.x - 4}" y="${name.y + name.line}" font-family="${DISPLAY}" font-size="${name.size}" font-weight="900" letter-spacing="-2" fill="${t.name}">${escapeXml(secondLine)}</text>
    ${badgeLayout}
    ${taglineLines.map((line, index) => `<text x="${isMobile ? 32 : 56}" y="${taglineY + index * (isMobile ? 26 : 24)}" font-family="${FONT}" font-size="18" fill="${t.tagline}">${escapeXml(line)}</text>`).join("\n    ")}
    ${buttons(isMobile ? 32 : 56, buttonY, t)}
  </g>
  <rect x="0.75" y="0.75" width="${width - 1.5}" height="${height - 1.5}" rx="${radius - 0.75}" fill="none" stroke="${t.border}" stroke-opacity="${t.borderOpacity}" stroke-width="1.5"/>
</svg>`.trim();
}

async function cleanOldAssets(outputDirectory, currentFiles) {
  const entries = await readdir(outputDirectory).catch(() => []);
  const generatedPattern = /^(?:agent-console|cinematic)-[a-f0-9]{8}-(?:mobile-)?(?:dark|light)\.svg$/;
  await Promise.all(entries
    .filter((entry) => generatedPattern.test(entry) && !currentFiles.includes(entry))
    .map((entry) => unlink(resolve(outputDirectory, entry))));
}

export async function generateHeroAssets({ config, sourcePath, outputDirectory }) {
  const sourceBuffer = await readFile(sourcePath);
  const version = createHash("sha256")
    .update(GENERATOR_VERSION)
    .update(JSON.stringify(config))
    .update(sourceBuffer)
    .digest("hex")
    .slice(0, 8);
  const [desktopPhoto, mobilePhoto] = await Promise.all([
    preparePhoto(sourceBuffer, sourcePath, layouts.desktop.photo.width, layouts.desktop.photo.height),
    preparePhoto(sourceBuffer, sourcePath, layouts.mobile.photo.width, layouts.mobile.photo.height)
  ]);
  const assets = {
    desktopDark: `cinematic-${version}-dark.svg`,
    desktopLight: `cinematic-${version}-light.svg`,
    mobileDark: `cinematic-${version}-mobile-dark.svg`,
    mobileLight: `cinematic-${version}-mobile-light.svg`
  };
  const variants = {
    [assets.desktopDark]: createHeroSvg(config, layouts.desktop, desktopPhoto, "dark"),
    [assets.desktopLight]: createHeroSvg(config, layouts.desktop, desktopPhoto, "light"),
    [assets.mobileDark]: createHeroSvg(config, layouts.mobile, mobilePhoto, "dark"),
    [assets.mobileLight]: createHeroSvg(config, layouts.mobile, mobilePhoto, "light")
  };

  await mkdir(outputDirectory, { recursive: true });
  await Promise.all(Object.entries(variants).map(([file, svg]) => writeFile(resolve(outputDirectory, file), svg)));
  await cleanOldAssets(outputDirectory, Object.values(assets));

  const manifest = { generator: GENERATOR_VERSION, version, assets };
  await writeFile(resolve(outputDirectory, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
  return manifest;
}
