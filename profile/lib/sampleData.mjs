import { createPrng } from './svg.mjs';

function formatIso(date) {
  return date.toISOString().slice(0, 10);
}

export function buildSampleGithubData(username) {
  const rng = createPrng(20261229);
  const today = new Date('2026-12-29T00:00:00Z');
  const start = new Date(today);
  start.setUTCDate(start.getUTCDate() - 364);

  // Move start back to Sunday so calendar weeks align like GitHub
  const offset = start.getUTCDay();
  const calStart = new Date(start);
  calStart.setUTCDate(calStart.getUTCDate() - offset);

  const weeks = [];
  let cursor = new Date(calStart);
  let totalContributions = 0;

  // Include a clean illustrative 14-day streak in autumn & a 6-day current streak
  const currentStreakStart = new Date(today);
  currentStreakStart.setUTCDate(currentStreakStart.getUTCDate() - 5);

  const longestStart = new Date('2026-09-12T00:00:00Z');
  const longestEnd = new Date('2026-09-25T00:00:00Z');

  for (let w = 0; w < 53; w++) {
    const contributionDays = [];
    for (let d = 0; d < 7; d++) {
      if (cursor > today) break;
      let count = 0;
      if (cursor >= start) {
        if (cursor >= longestStart && cursor <= longestEnd) {
          count = 2 + Math.floor(rng() * 5);
        } else if (cursor >= currentStreakStart && cursor <= today) {
          count = 1 + Math.floor(rng() * 4);
        } else {
          const r = rng();
          if (r > 0.62) count = 1 + Math.floor(rng() * 2);
          if (r > 0.84) count = 3 + Math.floor(rng() * 4);
          if (r > 0.95) count = 7 + Math.floor(rng() * 3);
        }
        totalContributions += count;
      }
      contributionDays.push({
        date: formatIso(cursor),
        contributionCount: count,
      });
      cursor.setUTCDate(cursor.getUTCDate() + 1);
    }
    if (contributionDays.length) weeks.push({ contributionDays });
  }

  return {
    source: 'sample',
    fetchedAt: null,
    username,
    stats: {
      commits: 184,
      pullRequests: 12,
      issues: 7,
      stars: 9,
      repos: 13,
      followers: 14,
    },
    languages: [
      { name: 'HTML', size: 34000 },
      { name: 'Python', size: 28000 },
      { name: 'TypeScript', size: 20000 },
      { name: 'Shell', size: 11000 },
      { name: 'Dockerfile', size: 7000 },
    ],
    calendar: {
      totalContributions,
      weeks,
    },
  };
}
