import { createHash } from "node:crypto";
import { mkdir, readdir, readFile, unlink, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import sharp from "sharp";
import { escapeXml } from "./xml.mjs";

const GENERATOR_VERSION = "cinematic-v1";

const layouts = {
  desktop: { width: 1180, height: 460, radius: 26, name: { x: 52, y: 172, size: 56, line: 62 }, photo: { x: 790, y: 0, width: 390, height: 460 } },
  mobile: { width: 720, height: 560, radius: 22, name: { x: 32, y: 132, size: 40, line: 50 }, photo: { x: 450, y: 0, width: 270, height: 320 } }
};

// Shortcut: repo/star badges are static, update if counts change.
const BADGES = [`SEASON ${String(new Date().getFullYear() - 2023 + 1).padStart(2, "0")}`, "4 PUBLIC REPOS", "KOTLIN · PYTHON", "★ 2 STARS"];

const FONT = "'Segoe UI', 'Helvetica Neue', Arial, sans-serif";
const DISPLAY = "'Arial Black', Impact, 'Helvetica Neue', sans-serif";

async function preparePhoto(sourceBuffer, sourcePath, width, height) {
  try {
    return `data:image/jpeg;base64,${(await sharp(sourceBuffer)
      .extract({ left: 250, top: 10, width: 540, height: 540 })
      .resize(width, height, { fit: "cover" })
      .jpeg({ quality: 84 })
      .toBuffer()).toString("base64")}`;
  } catch {
    throw new Error(`Could not read portrait image: ${sourcePath}`);
  }
}

function badgeRow(badges, x, y, firstAccent) {
  return badges.map((label, index) => {
    const width = Math.round(label.length * 8.4 + 28);
    const accent = index === 0 && firstAccent;
    const rect = accent
      ? `<rect x="${x}" y="${y}" width="${width}" height="30" rx="8" fill="none" stroke="#F5A524" stroke-opacity="0.75"/>`
      : `<rect x="${x}" y="${y}" width="${width}" height="30" rx="8" fill="#FFFFFF" fill-opacity="0.08"/>`;
    const text = `<text x="${x + width / 2}" y="${y + 20}" text-anchor="middle" font-family="${FONT}" font-size="13" font-weight="700" letter-spacing="1.1" fill="${accent ? "#F5A524" : "#E7E5E4"}">${escapeXml(label)}</text>`;
    const svg = `${rect}${text}`;
    x += width + 10;
    return svg;
  }).join("");
}

function buttons(x, y) {
  return `
  <g>
    <rect x="${x}" y="${y}" width="186" height="44" rx="10" fill="#F5F2EC"/>
    <path d="M${x + 24} ${y + 14} l12 8 -12 8 z" fill="#17110D"/>
    <text x="${x + 44}" y="${y + 28}" font-family="${FONT}" font-size="16" font-weight="700" fill="#17110D">View profile</text>
    <rect x="${x + 198}" y="${y}" width="152" height="44" rx="10" fill="#FFFFFF" fill-opacity="0.06" stroke="#FFFFFF" stroke-opacity="0.22"/>
    <circle cx="${x + 224}" cy="${y + 22}" r="8" fill="none" stroke="#F5F5F4" stroke-width="1.6"/>
    <text x="${x + 224}" y="${y + 26.5}" text-anchor="middle" font-family="${FONT}" font-size="12" font-weight="700" fill="#F5F5F4">i</text>
    <text x="${x + 240}" y="${y + 28}" font-family="${FONT}" font-size="16" font-weight="700" fill="#F5F5F4">More info</text>
  </g>`;
}

function createHeroSvg(config, layout, tagline, photo) {
  const { width, height, radius, name, photo: slot } = layout;
  const isMobile = width < 1000;
  const [firstName, ...restName] = config.profile.name.split(" ");
  const big = `${firstName.toUpperCase()} ${restName.map((part) => part.toUpperCase()).join(" ")}`.trim();
  // Desktop breaks the name onto two poster lines; mobile keeps one word per line for fit.
  const words = big.split(" ");
  const firstLine = isMobile ? words[0] : words.slice(0, -1).join(" ");
  const secondLine = isMobile ? words.slice(1).join(" ") : words[words.length - 1];

  const badgeLayout = isMobile
    ? badgeRow(BADGES.slice(0, 2), 32, 222, true) + badgeRow(BADGES.slice(2), 32, 258, false)
    : badgeRow(BADGES, 56, 280, true);

  const taglineLines = isMobile
    ? ["Learning in public and growing my software development", "skills one commit at a time."]
    : ["Learning in public and growing my software development skills", "one commit at a time."];
  const taglineY = isMobile ? 402 : 346;
  const buttonY = isMobile ? 466 : 392;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${escapeXml(config.profile.name)} - ${escapeXml(config.profile.headline)}">
  <defs>
    <clipPath id="card"><rect width="${width}" height="${height}" rx="${radius}"/></clipPath>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#140F0C"/>
      <stop offset="0.55" stop-color="#1A130D"/>
      <stop offset="1" stop-color="#2B1B0C"/>
    </linearGradient>
    <radialGradient id="glow" cx="0.86" cy="0.05" r="0.75">
      <stop offset="0" stop-color="#F6B24A" stop-opacity="0.6"/>
      <stop offset="0.55" stop-color="#C97B1E" stop-opacity="0.18"/>
      <stop offset="1" stop-color="#C97B1E" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="warm" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#F7C873"/>
      <stop offset="1" stop-color="#B8681B"/>
    </linearGradient>
    <linearGradient id="fade" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="#150F0B" stop-opacity="1"/>
      <stop offset="0.45" stop-color="#150F0B" stop-opacity="0.55"/>
      <stop offset="1" stop-color="#150F0B" stop-opacity="0"/>
    </linearGradient>
    <linearGradient id="fadeBottom" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0.55" stop-color="#140F0C" stop-opacity="0"/>
      <stop offset="1" stop-color="#140F0C" stop-opacity="0.92"/>
    </linearGradient>
  </defs>
  <g clip-path="url(#card)">
    <rect width="${width}" height="${height}" fill="url(#bg)"/>
    <rect width="${width}" height="${height}" fill="url(#glow)"/>
    <rect x="${slot.x}" y="${slot.y}" width="${slot.width}" height="${slot.height}" fill="url(#warm)"/>
    <image href="${photo}" x="${slot.x}" y="${slot.y}" width="${slot.width}" height="${slot.height}" preserveAspectRatio="xMidYMid slice"/>
    <rect x="${slot.x}" y="${slot.y}" width="${Math.round(slot.width * 0.62)}" height="${slot.height}" fill="url(#fade)"/>
    <rect x="${slot.x}" y="${slot.y}" width="${slot.width}" height="${slot.height}" fill="url(#fadeBottom)"/>
    <text x="${name.x}" y="${isMobile ? 54 : 64}" font-family="${FONT}" font-size="${isMobile ? 14 : 17}" font-weight="700" letter-spacing="${isMobile ? 2.6 : 4}" fill="#F5A524">▶ NOW BUILDING</text>
    <text x="${name.x - 4}" y="${name.y}" font-family="${DISPLAY}" font-size="${name.size}" font-weight="900" letter-spacing="-2" fill="#FFFFFF">${escapeXml(firstLine)}</text>
    <text x="${name.x - 4}" y="${name.y + name.line}" font-family="${DISPLAY}" font-size="${name.size}" font-weight="900" letter-spacing="-2" fill="#FFFFFF">${escapeXml(secondLine)}</text>
    ${badgeLayout}
    ${taglineLines.map((line, index) => `<text x="${isMobile ? 32 : 56}" y="${taglineY + index * (isMobile ? 26 : 24)}" font-family="${FONT}" font-size="${isMobile ? 18 : 18}" fill="#D6D3D1">${escapeXml(line)}</text>`).join("\n    ")}
    ${buttons(isMobile ? 32 : 56, buttonY)}
  </g>
  <rect x="0.75" y="0.75" width="${width - 1.5}" height="${height - 1.5}" rx="${radius - 0.75}" fill="none" stroke="#F5A524" stroke-opacity="0.28" stroke-width="1.5"/>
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
  const tagline = config.profile.about[config.profile.about.length - 1];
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
  const [desktopSvg, mobileSvg] = [
    createHeroSvg(config, layouts.desktop, tagline, desktopPhoto),
    createHeroSvg(config, layouts.mobile, tagline, mobilePhoto)
  ];

  await mkdir(outputDirectory, { recursive: true });
  await Promise.all([
    writeFile(resolve(outputDirectory, assets.desktopDark), desktopSvg),
    writeFile(resolve(outputDirectory, assets.desktopLight), desktopSvg),
    writeFile(resolve(outputDirectory, assets.mobileDark), mobileSvg),
    writeFile(resolve(outputDirectory, assets.mobileLight), mobileSvg)
  ]);
  await cleanOldAssets(outputDirectory, Object.values(assets));

  const manifest = { generator: GENERATOR_VERSION, version, assets };
  await writeFile(resolve(outputDirectory, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
  return manifest;
}
