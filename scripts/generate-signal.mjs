#!/usr/bin/env node

import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { loadConfig, repositoryRoot } from "./lib/config.mjs";
import { computeStats, fetchSignalData, renderActivityCard, renderLanguageCard, renderProjectList, renderProjectStrip, renderSignalCard } from "./lib/signal.mjs";

const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN;
if (!token) {
  console.error("Usage: GITHUB_TOKEN=<token> npm run signal");
  process.exit(1);
}

try {
  const config = await loadConfig();
  const username = config.profile.username;
  const data = await fetchSignalData(username, token);
  const stats = computeStats(data);
  const outputDirectory = resolve(repositoryRoot, "assets/signal");
  await mkdir(outputDirectory, { recursive: true });
  await Promise.all([
    writeFile(resolve(outputDirectory, "contribution-activity.svg"), renderActivityCard(username, stats)),
    writeFile(resolve(outputDirectory, "profile-signal.svg"), renderSignalCard(username, data, stats)),
    writeFile(resolve(outputDirectory, "continue-building.svg"), renderProjectStrip(config)),
    writeFile(resolve(outputDirectory, "projects-list.svg"), renderProjectList(config, data.repos)),
    writeFile(resolve(outputDirectory, "language-mix.svg"), renderLanguageCard(username, data.languages))
  ]);
  console.log(`Generated contribution signal (${stats.total} contributions, ${stats.current}d streak, ${data.stars} stars).`);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
