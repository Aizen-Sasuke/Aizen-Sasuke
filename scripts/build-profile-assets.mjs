import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const repoDir = process.argv[2] ?? path.resolve(scriptDir, '..');
const outDir = path.join(repoDir, 'assets');
fs.mkdirSync(outDir, { recursive: true });

const LOGIN = process.env.PROFILE_LOGIN || 'aizen-sasuke';
const gqlFile = path.join(os.tmpdir(), 'aizen-profile-gql.json');

function gh(args) {
  return execFileSync('gh', args, { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 }).trim();
}

const esc = (value) =>
  String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');

const fmt = (n) => n.toLocaleString('en-US');
const C = {
  bg: '#0f0909',
  card: '#130b0b',
  tile: '#140c0c',
  track: '#1b1010',
  border: '#2b1414',
  borderHi: '#3a1c1c',
  red: '#ff2a2a',
  red2: '#ff6b6b',
  red3: '#ff4d4d',
  amber: '#ffb454',
  gold: '#ffd166',
  text: '#ffe9e9',
  soft: '#d9bfbf',
  muted: '#b79a9a',
  dim: '#7d6161',
  faint: '#4a3030',
};
const FONT =
  "'JetBrains Mono','Fira Code','Cascadia Code','SFMono-Regular',Consolas,'Liberation Mono',Menlo,monospace";
const LANG_COLORS = {
  HTML: '#FF2A2A',
  Kotlin: '#FF6B6B',
  TypeScript: '#FF9E64',
  JavaScript: '#FFD166',
  CSS: '#A61E2A',
  Python: '#F4D8C8',
  Java: '#8A6262',
  PowerShell: '#6E5252',
};
const FALLBACK_COLORS = ['#FFC2B8', '#D94A4A', '#B36B6B', '#E8A87C', '#8F5D5D', '#F2D7D5'];

// ---------- Live GitHub data ----------
const user = JSON.parse(gh(['api', `users/${LOGIN}`]));
const repos = JSON.parse(gh(['api', `users/${LOGIN}/repos?per_page=100&type=owner&sort=updated`]));
if (repos.length !== user.public_repos) {
  throw new Error(`Repo count mismatch: user.public_repos=${user.public_repos}, fetched=${repos.length}`);
}

const gqlPayload = {
  query: `query($login: String!) {
    user(login: $login) {
      contributionsCollection {
        contributionCalendar { totalContributions }
        totalCommitContributions
        totalPullRequestContributions
        totalIssueContributions
        totalRepositoriesWithContributedCommits
      }
    }
  }`,
  variables: { login: LOGIN },
};
fs.writeFileSync(gqlFile, JSON.stringify(gqlPayload), 'utf8');
const gql = JSON.parse(gh(['api', 'graphql', '--input', gqlFile]));
fs.rmSync(gqlFile, { force: true });
if (gql.errors) throw new Error(`GraphQL: ${JSON.stringify(gql.errors)}`);
const contrib = gql.data.user.contributionsCollection;

const sourceRepos = repos.filter(
  (r) => !r.fork && r.name.toLowerCase() !== LOGIN.toLowerCase(),
);
const langBytes = new Map();
for (const repo of sourceRepos) {
  const langs = JSON.parse(gh(['api', `repos/${LOGIN}/${repo.name}/languages`]));
  for (const [language, bytes] of Object.entries(langs)) {
    langBytes.set(language, (langBytes.get(language) ?? 0) + Number(bytes));
  }
}
const totalBytes = [...langBytes.values()].reduce((a, b) => a + b, 0);
const fallbackIndex = new Map();
const languages = [...langBytes.entries()]
  .map(([name, bytes]) => {
    let color = LANG_COLORS[name];
    if (!color) {
      const i = fallbackIndex.size % FALLBACK_COLORS.length;
      fallbackIndex.set(name, i);
      color = FALLBACK_COLORS[i];
    }
    return { name, bytes, pct: (bytes / totalBytes) * 100, color };
  })
  .sort((a, b) => b.bytes - a.bytes || a.name.localeCompare(b.name));

const data = {
  login: LOGIN,
  name: user.name,
  publicRepos: user.public_repos,
  followers: user.followers,
  stars: repos.reduce((sum, r) => sum + r.stargazers_count, 0),
  forkCount: repos.reduce((sum, r) => sum + r.forks_count, 0),
  sourceRepoCount: sourceRepos.length,
  contributions: contrib.contributionCalendar.totalContributions,
  commits: contrib.totalCommitContributions,
  pullRequests: contrib.totalPullRequestContributions,
  issues: contrib.totalIssueContributions,
  contributedRepos: contrib.totalRepositoriesWithContributedCommits,
  languages,
  totalBytes,
  githubSince: user.created_at.slice(0, 10),
  latestUpdate: repos.map((r) => r.updated_at).sort().at(-1).slice(0, 10),
};

const percentageLabel = (pct) => (pct < 0.1 ? '<0.1%' : `${pct.toFixed(1)}%`);

// ---------- Shared SVG bits ----------
const gridDef = (id = 'grid') =>
  `<pattern id="${id}" width="28" height="28" patternUnits="userSpaceOnUse"><path d="M 28 0 L 0 0 0 28" fill="none" stroke="${C.border}" stroke-width="0.7"/></pattern>`;

// ---------- 1. header.svg ----------
function buildHeader() {
  const cells = [];
  for (let iy = -3; iy <= 3; iy++) {
    for (let ix = -3; ix <= 3; ix++) {
      const dist = Math.abs(ix) + Math.abs(iy);
      if (dist > 4) continue;
      const x = 92 + (ix + 3) * 20;
      const y = 86 + (iy + 3) * 20;
      const color = ['#ffd6d6', '#ff2a2a', '#e02424', '#9b1c1c', '#571616'][dist];
      const delay = (dist * 0.17 + ((ix + iy + 20) % 2) * 0.06).toFixed(2);
      cells.push(
        `<g transform="translate(${x} ${y})"><rect class="px" width="16" height="16" rx="3" fill="${color}" style="animation-delay:${delay}s"/></g>`,
      );
    }
  }
  const dust = [
    [56, 86, 5, '#7a1f1f', -0.4],
    [250, 108, 4, '#ff2a2a', -1.2],
    [48, 200, 4, '#5c1616', -0.8],
    [264, 202, 5, '#a51b1b', -2.1],
    [224, 56, 3, '#ff6b6b', -1.6],
    [96, 236, 3, '#e02424', -2.6],
  ]
    .map(
      ([x, y, s, color, delay]) =>
        `<rect class="dust" x="${x}" y="${y}" width="${s}" height="${s}" rx="1" fill="${color}" style="animation-delay:${delay}s"/>`,
    )
    .join('\n    ');

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 260" width="1200" height="260" role="img" aria-labelledby="hdr-title hdr-desc" font-family="${FONT}">
  <title id="hdr-title">Aizen-Sasuke — animated pixel pulse banner</title>
  <desc id="hdr-desc">A pulsing crimson pixel cluster beside the flickering AIZEN-SASUKE terminal banner.</desc>
  <defs>
    ${gridDef()}
    <radialGradient id="clusterGlow" cx="50%" cy="50%" r="50%">
      <stop offset="0" stop-color="#ff2a2a" stop-opacity="0.4"/>
      <stop offset="0.55" stop-color="#ff2a2a" stop-opacity="0.14"/>
      <stop offset="1" stop-color="#ff2a2a" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="vignette" cx="24%" cy="58%" r="75%">
      <stop offset="0" stop-color="#ff2a2a" stop-opacity="0.1"/>
      <stop offset="0.45" stop-color="#0f0909" stop-opacity="0"/>
      <stop offset="1" stop-color="#050303" stop-opacity="0.65"/>
    </radialGradient>
    <filter id="titleGlow" x="-10%" y="-30%" width="120%" height="160%">
      <feGaussianBlur stdDeviation="5" result="blur"/>
      <feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge>
    </filter>
  </defs>
  <style>
    .px { transform-origin: 8px 8px; animation: pxPulse 2.6s ease-in-out infinite both; }
    .halo { transform-origin: 160px 154px; animation: haloPulse 2.8s ease-in-out infinite; }
    .title-accent { animation: flicker 5.2s linear infinite; }
    .dust { animation: floaty 3.8s ease-in-out infinite; }
    @keyframes pxPulse {
      0%, 100% { opacity: 0.22; transform: scale(0.78); }
      42%, 58% { opacity: 1; transform: scale(1); }
      72% { opacity: 0.78; transform: scale(0.94); }
    }
    @keyframes haloPulse {
      0%, 100% { opacity: 0.36; transform: scale(0.9); }
      50% { opacity: 0.85; transform: scale(1.08); }
    }
    @keyframes flicker {
      0%, 16%, 19%, 21%, 53%, 56%, 100% { opacity: 1; }
      17%, 20%, 54% { opacity: 0.35; }
      70% { opacity: 0.8; }
    }
    @keyframes floaty {
      0%, 100% { opacity: 0.25; transform: translateY(0); }
      50% { opacity: 0.9; transform: translateY(-5px); }
    }
    @media (prefers-reduced-motion: reduce) {
      .px, .halo, .title-accent, .dust { animation: none !important; }
      .px { opacity: 1 !important; transform: none !important; }
      .halo { opacity: 0.55 !important; transform: none !important; }
      .title-accent { opacity: 1 !important; }
      .dust { opacity: 0.6 !important; }
    }
  </style>

  <rect width="1200" height="260" rx="18" fill="${C.bg}"/>
  <rect x="1" y="1" width="1198" height="258" rx="17" fill="url(#grid)" opacity="0.42"/>
  <rect x="1" y="1" width="1198" height="258" rx="17" fill="url(#vignette)"/>
  <rect x="1" y="1" width="1198" height="258" rx="17" fill="none" stroke="${C.border}" stroke-width="2"/>

  <circle cx="34" cy="24" r="4.5" fill="${C.red}"/>
  <circle cx="52" cy="24" r="4.5" fill="#7a1f1f"/>
  <circle cx="70" cy="24" r="4.5" fill="#3d1d1d"/>
  <text x="92" y="28" font-size="11.5" fill="${C.dim}">aizen-sasuke@github: ~/profile</text>
  <text x="1164" y="28" font-size="10.5" letter-spacing="1.5" text-anchor="end" fill="${C.faint}">PUBLIC PROFILE // MAIN</text>
  <path d="M1 47 H1199" stroke="${C.border}" stroke-width="1.2"/>

  <circle class="halo" cx="160" cy="154" r="84" fill="url(#clusterGlow)"/>
  ${cells.join('\n  ')}
  ${dust}

  <path d="M878 94 V226" stroke="${C.border}" stroke-width="1.2" stroke-dasharray="2 6"/>
  <g font-size="11" fill="${C.dim}">
    <text x="898" y="104">$ whoami</text>
    <text x="898" y="124" font-size="13" font-weight="700" fill="${C.text}">shorif</text>
    <text x="898" y="150">$ pwd</text>
    <text x="898" y="170" font-size="13" font-weight="700" fill="${C.text}">dhaka, bangladesh</text>
    <text x="898" y="196">$ stack --top</text>
    <text x="898" y="216" font-size="13" font-weight="700" fill="${C.amber}">kotlin / web / experiments</text>
  </g>

  <text x="302" y="104" font-size="12" font-weight="700" letter-spacing="2.5" fill="${C.red2}">// SHARIFUL ISLAM</text>
  <text x="298" y="168" font-size="65" font-weight="700" letter-spacing="2" fill="${C.text}" filter="url(#titleGlow)">AIZEN<tspan class="title-accent" fill="${C.red}">-SASUKE</tspan></text>
  <path d="M302 190 H856" stroke="${C.border}" stroke-width="1.5"/>
  <path d="M302 190 H392" stroke="${C.red}" stroke-width="3"/>
  <text x="302" y="217" font-size="11.5" letter-spacing="1.6" fill="${C.muted}"><tspan fill="${C.red}">&gt;</tspan> CSE UNDERGRAD // DHAKA, BANGLADESH</text>
</svg>
`;
}

// ---------- 2. about.svg ----------
function buildAbout(d) {
  const rows = [
    { x: 84, kind: 'main', hash: 'c0de008', ref: '(HEAD -> main)', msg: 'merge: profile/readme', delay: 0.35 },
    { x: 122, kind: 'side', hash: 'c0de007', ref: '(youknowball)', msg: 'football quiz · js · python · css', delay: 0.95 },
    { x: 84, kind: 'main', hash: 'c0de006', ref: '(etcha)', msg: 'kotlin · compose + web companion', delay: 0.55 },
    { x: 122, kind: 'side', hash: 'c0de005', ref: '(cymatics-lab)', msg: 'sound made visible · web audio', delay: 1.45 },
    { x: 84, kind: 'main', hash: 'c0de004', ref: '(garden)', msg: 'java · jsp · library system', delay: 0.8 },
    { x: 122, kind: 'side', hash: 'c0de003', ref: '(S-H-E-E-R)', msg: 'kotlin · photography, imperfect', delay: 1.95 },
    { x: 84, kind: 'main', hash: 'c0de002', ref: '(web)', msg: 'html · css · interactive experiments', delay: 1.1 },
    { x: 84, kind: 'main', hash: 'c0de001', ref: '(root)', msg: 'hello, world', delay: 2.55 },
  ];
  const rowY = (i) => 136 + i * 33;

  const nodeHtml = rows
    .map((row, i) => {
      const y = rowY(i);
      const accent = row.kind === 'main' ? C.red : C.amber;
      const core = row.kind === 'main' ? C.text : '#fff3d6';
      return `<g class="node" transform="translate(${row.x} ${y})" style="animation-delay:${row.delay}s">
      <circle class="halo" r="11" fill="${accent}" filter="url(#glow)"/>
      <circle r="5.2" fill="${C.bg}" stroke="${accent}" stroke-width="2.2"/>
      <circle r="2.2" fill="${core}"/>
    </g>`;
    })
    .join('\n    ');

  const labelHtml = rows
    .map((row, i) => {
      const y = rowY(i);
      const refColor = row.kind === 'main' ? C.gold : C.amber;
      return `<g class="rowText" style="animation-delay:${(row.delay + 0.08).toFixed(2)}s"><text x="154" y="${y + 4}" font-size="12" xml:space="preserve"><tspan fill="${C.red2}">${row.hash}</tspan><tspan fill="${refColor}"> ${esc(row.ref)}</tspan><tspan fill="${C.text}"> ${esc(row.msg)}</tspan></text></g>`;
    })
    .join('\n    ');

  const details = [
    ['PUBLIC REPOS', d.publicRepos],
    ['SOURCE LANGUAGES', d.languages.length],
    ['CONTRIBUTIONS · 1Y', d.contributions],
    ['LATEST REPO UPDATE', d.latestUpdate],
    ['ON GITHUB SINCE', d.githubSince],
  ];
  const detailHtml = details
    .map(([label, value], i) => {
      const y = 284 + i * 18;
      return `<g class="reveal" style="animation-delay:${(0.95 + i * 0.08).toFixed(2)}s"><text x="754" y="${y}" font-size="10" letter-spacing="0.8" fill="${C.dim}">${esc(label)}</text><text x="1136" y="${y}" font-size="11.5" font-weight="700" text-anchor="end" fill="${C.text}">${esc(value)}</text></g>`;
    })
    .join('\n    ');

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 460" width="1200" height="460" role="img" aria-labelledby="about-title about-desc" font-family="${FONT}">
  <title id="about-title">About Aizen-Sasuke — animated git log graph</title>
  <desc id="about-desc">An animated git log graph draws two branches with glowing nodes beside a short profile of Shariful Islam.</desc>
  <defs>
    ${gridDef()}
    <filter id="glow" x="-200%" y="-200%" width="400%" height="400%">
      <feGaussianBlur stdDeviation="3.5"/>
    </filter>
  </defs>
  <style>
    .draw { fill: none; stroke-linecap: round; stroke-linejoin: round; stroke-dasharray: 1; stroke-dashoffset: 1; animation: drawLine 1.75s cubic-bezier(0.35, 0.05, 0.2, 1) forwards; }
    #sideLine { animation-duration: 1.9s; animation-delay: 0.8s; }
    .node { opacity: 0; animation: nodeIn 0.38s ease forwards; }
    .halo { transform-origin: 0 0; animation: haloPulse 2.8s ease-in-out infinite; }
    .rowText { opacity: 0; animation: rowIn 0.45s ease forwards; }
    .reveal { opacity: 0; animation: fadeIn 0.5s ease forwards; }
    .blink { animation: blink 1.1s steps(1, end) infinite; }
    @keyframes drawLine { to { stroke-dashoffset: 0; } }
    @keyframes nodeIn { to { opacity: 1; } }
    @keyframes haloPulse {
      0%, 100% { opacity: 0.22; transform: scale(0.8); }
      50% { opacity: 0.65; transform: scale(1.35); }
    }
    @keyframes rowIn {
      from { opacity: 0; transform: translateX(-6px); }
      to { opacity: 1; transform: translateX(0); }
    }
    @keyframes fadeIn {
      from { opacity: 0; transform: translateY(5px); }
      to { opacity: 1; transform: translateY(0); }
    }
    @keyframes blink { 0%, 49% { opacity: 1; } 50%, 100% { opacity: 0; } }
    @media (prefers-reduced-motion: reduce) {
      .draw, .node, .rowText, .reveal, .halo, .blink { animation: none !important; }
      .draw { stroke-dashoffset: 0 !important; }
      .node, .rowText, .reveal { opacity: 1 !important; transform: none !important; }
      .halo { opacity: 0.4 !important; transform: none !important; }
      .blink { opacity: 1 !important; }
    }
  </style>

  <rect width="1200" height="460" rx="18" fill="${C.bg}"/>
  <rect x="20" y="20" width="1160" height="420" rx="16" fill="${C.bg}" stroke="${C.border}" stroke-width="1.8"/>
  <rect x="21" y="21" width="1158" height="418" rx="15" fill="url(#grid)" opacity="0.3"/>

  <circle cx="44" cy="44" r="4.5" fill="${C.red}"/>
  <circle cx="62" cy="44" r="4.5" fill="#7a1f1f"/>
  <circle cx="80" cy="44" r="4.5" fill="#3d1d1d"/>
  <text x="102" y="48" font-size="11.5" fill="${C.dim}">shorif@github: ~/about — git log --graph --oneline --decorate</text>
  <text x="1156" y="48" font-size="11" text-anchor="end" fill="${C.gold}">HEAD -&gt; main</text>
  <path d="M20 66 H1180" stroke="${C.border}" stroke-width="1.2"/>

  <rect x="40" y="82" width="670" height="338" rx="12" fill="${C.card}" stroke="${C.border}"/>
  <rect x="730" y="82" width="430" height="338" rx="12" fill="${C.card}" stroke="${C.border}"/>

  <text x="62" y="106" font-size="10.5" letter-spacing="0.8" fill="${C.dim}"><tspan fill="${C.red}">&gt;</tspan> git log --graph --oneline --decorate</text>

  <path id="mainLine" class="draw" d="M84 136 L84 367" pathLength="1" stroke="${C.red}" stroke-width="2.4"/>
  <path id="sideLine" class="draw" d="M84 136 C84 149 122 151 122 169 L122 334 C122 350 84 351 84 367" pathLength="1" stroke="#b33a3a" stroke-width="2.2"/>
  ${nodeHtml}
  ${labelHtml}

  <g class="reveal" style="animation-delay:0.1s">
    <text x="754" y="112" font-size="12" font-weight="700" fill="${C.red2}">$ whoami</text>
    <rect x="1082" y="97" width="54" height="19" rx="9.5" fill="#1a0f0f" stroke="${C.border}"/>
    <text x="1109" y="110" font-size="8.5" letter-spacing="1" text-anchor="middle" fill="${C.muted}">PUBLIC</text>
  </g>
  <text class="reveal" style="animation-delay:0.22s" x="754" y="147" font-size="24" font-weight="700" fill="${C.text}">${esc(d.name)}</text>
  <text class="reveal" style="animation-delay:0.32s" x="754" y="168" font-size="12" fill="${C.muted}">@${esc(d.login)}</text>
  <path class="reveal" style="animation-delay:0.4s" d="M754 184 H1136" stroke="${C.border}"/>
  <g font-size="11.3" fill="${C.soft}">
    <text class="reveal" style="animation-delay:0.52s" x="754" y="208">CSE undergraduate at International University</text>
    <text class="reveal" style="animation-delay:0.62s" x="754" y="226">of Scholars, Dhaka. I build Android apps and</text>
    <text class="reveal" style="animation-delay:0.72s" x="754" y="244">interactive experiments for the web.</text>
  </g>
  <path class="reveal" style="animation-delay:0.8s" d="M754 260 H1136" stroke="${C.border}"/>
  ${detailHtml}
  <text class="reveal" style="animation-delay:1.5s" x="754" y="391" font-size="10.5" fill="${C.dim}"><tspan fill="${C.red}">&gt;</tspan> building in public</text>
  <rect class="blink" x="902" y="380" width="6" height="12" rx="1" fill="${C.red}"/>
</svg>
`;
}

// ---------- 3. stats.svg ----------
function allocateWaffle(langs, total, cells = 100) {
  const raw = langs.map((l) => (l.bytes / total) * cells);
  const alloc = raw.map(Math.floor);
  let remaining = cells - alloc.reduce((a, b) => a + b, 0);
  const order = raw
    .map((v, i) => ({ i, frac: v - Math.floor(v) }))
    .sort((a, b) => b.frac - a.frac || a.i - b.i);
  for (let k = 0; k < remaining; k++) alloc[order[k % order.length].i]++;
  return alloc;
}

function buildStats(d) {
  const tiles = [
    { label: 'PUBLIC REPOS', value: d.publicRepos, id: 'public-repos' },
    { label: 'CONTRIBUTIONS · 1Y', value: d.contributions },
    { label: 'COMMITS · 1Y', value: d.commits },
    { label: 'STARS', value: d.stars },
    { label: 'FOLLOWERS', value: d.followers, id: 'public-followers' },
  ];
  const tileHtml = tiles
    .map((tile, i) => {
      const x = 40 + i * 226;
      const value = tile.id
        ? `<tspan id="${tile.id}">${tile.value}</tspan>`
        : `${tile.value}`;
      return `<g class="tile" style="animation-delay:${(0.08 + i * 0.07).toFixed(2)}s">
    <rect x="${x}" y="82" width="216" height="88" rx="10" fill="${C.tile}" stroke="${C.border}"/>
    <text x="${x + 16}" y="103" font-size="9.5" letter-spacing="1.1" fill="${C.dim}">${esc(tile.label)}</text>
    <text x="${x + 200}" y="103" font-size="9" text-anchor="end" fill="${C.faint}">0${i + 1}</text>
    <path d="M${x + 16} 113 H${x + 46}" stroke="${C.red}" stroke-width="2" opacity="0.65"/>
    <text x="${x + 16}" y="147" font-size="33" font-weight="700" fill="${C.text}">${value}</text>
  </g>`;
    })
    .join('\n  ');

  const TRACK_X = 154;
  const TRACK_W = 330;
  const rowsHtml = d.languages
    .map((lang, i) => {
      const cy = 266 + i * 32;
      const width = Math.max(0.01, (lang.pct / 50) * TRACK_W);
      const delay = (0.28 + i * 0.08).toFixed(2);
      return `<g>
    <text x="62" y="${cy + 4}" font-size="12.5" fill="${C.text}">${esc(lang.name)}</text>
    <rect x="${TRACK_X}" y="${cy - 7}" width="${TRACK_W}" height="14" rx="4" fill="${C.track}" stroke="${C.border}"/>
    <g transform="translate(${TRACK_X} ${cy - 7})"><rect class="bar" width="${width.toFixed(2)}" height="14" rx="4" fill="${lang.color}" style="animation-delay:${delay}s"/></g>
    <text x="502" y="${cy + 4}" font-size="10.5" fill="${C.muted}">${fmt(lang.bytes)} B</text>
    <text x="722" y="${cy + 4}" font-size="12.5" font-weight="700" text-anchor="end" fill="${C.text}">${esc(percentageLabel(lang.pct))}</text>
  </g>`;
    })
    .join('\n  ');

  const alloc = allocateWaffle(d.languages, d.totalBytes, 100);
  if (alloc.reduce((a, b) => a + b, 0) !== 100) throw new Error('Waffle allocation is not 100 cells');
  const cellColors = [];
  d.languages.forEach((lang, i) => {
    for (let k = 0; k < alloc[i]; k++) cellColors.push(lang.color);
  });
  if (cellColors.length !== 100) throw new Error(`Expected 100 waffle cells, got ${cellColors.length}`);

  const WX = 782;
  const WY = 264;
  const waffleRows = [];
  for (let r = 0; r < 10; r++) {
    let cells = '';
    for (let c = 0; c < 10; c++) {
      cells += `<rect x="${c * 20}" width="15" height="15" rx="3" fill="${cellColors[r * 10 + c]}"/>`;
    }
    waffleRows.push(
      `<g transform="translate(${WX} ${WY + r * 20})"><g class="wrow" style="animation-delay:${(0.4 + r * 0.055).toFixed(3)}s">${cells}</g></g>`,
    );
  }

  const legendHtml = d.languages
    .map((lang, i) => {
      const cy = 276 + i * 22;
      return `<g><rect x="1000" y="${cy - 3}" width="8" height="8" rx="2" fill="${lang.color}"/><text x="1015" y="${cy + 4}" font-size="10.5" fill="${C.soft}">${esc(lang.name)}</text><text x="1136" y="${cy + 4}" font-size="10.5" font-weight="700" text-anchor="end" fill="${C.text}">${esc(percentageLabel(lang.pct))}</text></g>`;
    })
    .join('\n  ');

  const top3 = d.languages.slice(0, 3);
  const top3Pct = (top3.reduce((sum, l) => sum + l.bytes, 0) / d.totalBytes) * 100;
  const top3Names = top3.map((l) => l.name).join(' + ');
  const statsDesc = esc(
    `Public repositories ${d.publicRepos}, contributions in the last year ${d.contributions}, commits ${d.commits}, stars ${d.stars}, followers ${d.followers}. Language byte shares: ${d.languages.map((l) => `${l.name} ${percentageLabel(l.pct)}`).join(', ')}.`,
  );

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 620" width="1200" height="620" role="img" aria-labelledby="stats-title stats-desc" font-family="${FONT}">
  <title id="stats-title">Aizen-Sasuke — public GitHub stats and language breakdown</title>
  <desc id="stats-desc">${statsDesc}</desc>
  <defs>
    ${gridDef()}
  </defs>
  <style>
    .tile { opacity: 0; animation: tileIn 0.5s ease forwards; }
    .bar { transform-origin: 0 0; animation: grow 1.25s cubic-bezier(0.22, 0.85, 0.3, 1) both; }
    .wrow { opacity: 0; animation: waffleIn 0.45s ease forwards; }
    @keyframes tileIn {
      from { opacity: 0; transform: translateY(6px); }
      to { opacity: 1; transform: translateY(0); }
    }
    @keyframes grow {
      from { transform: scaleX(0); }
      to { transform: scaleX(1); }
    }
    @keyframes waffleIn {
      from { opacity: 0; transform: translateY(5px); }
      to { opacity: 1; transform: translateY(0); }
    }
    @media (prefers-reduced-motion: reduce) {
      .tile, .bar, .wrow { animation: none !important; opacity: 1 !important; transform: none !important; }
    }
  </style>

  <rect width="1200" height="620" fill="${C.bg}"/>
  <rect x="20" y="20" width="1160" height="580" rx="18" fill="${C.bg}"/>
  <rect x="21" y="21" width="1158" height="578" rx="17" fill="url(#grid)" opacity="0.26"/>
  <rect x="20" y="20" width="1160" height="580" rx="18" fill="none" stroke="${C.border}" stroke-width="1.8"/>

  <circle cx="44" cy="43" r="4.5" fill="${C.red}"/>
  <circle cx="62" cy="43" r="4.5" fill="#7a1f1f"/>
  <circle cx="80" cy="43" r="4.5" fill="#3d1d1d"/>
  <text x="102" y="47" font-size="11.5" fill="${C.dim}">aizen-sasuke@github: ~/telemetry — stats --public --languages</text>
  <text x="1160" y="47" font-size="10" letter-spacing="1.2" text-anchor="end" fill="${C.faint}">AUTO-REFRESH // GITHUB API</text>
  <path d="M20 66 H1180" stroke="${C.border}" stroke-width="1.2"/>

  ${tileHtml}

  <rect x="40" y="188" width="704" height="344" rx="12" fill="${C.card}" stroke="${C.border}"/>
  <rect x="760" y="188" width="400" height="344" rx="12" fill="${C.card}" stroke="${C.border}"/>

  <text x="62" y="220" font-size="14" font-weight="700" letter-spacing="1.2" fill="${C.text}"><tspan fill="${C.red}">&gt;</tspan> LANGUAGE BYTES</text>
  <text x="62" y="239" font-size="10.5" fill="${C.muted}">${d.sourceRepoCount} public source repos · ${fmt(d.totalBytes)} bytes</text>
  <text x="722" y="238" font-size="9.5" letter-spacing="0.8" text-anchor="end" fill="${C.dim}">BAR SCALE 0–50%</text>
  ${rowsHtml}

  <text x="782" y="220" font-size="14" font-weight="700" letter-spacing="1.2" fill="${C.text}"><tspan fill="${C.red}">&gt;</tspan> LANGUAGE SHARE</text>
  <text x="782" y="239" font-size="10.5" fill="${C.muted}">100-cell waffle · 1 cell ≈ 1%</text>
  ${waffleRows.join('\n  ')}
  ${legendHtml}
  <text x="782" y="487" font-size="10" fill="${C.dim}">Scope: ${d.sourceRepoCount} public source repos.</text>
  <text x="782" y="503" font-size="10" fill="${C.dim}">Fork excluded · bytes via GitHub /languages</text>

  <path d="M40 550 H1160" stroke="${C.border}" stroke-width="1.2"/>
  <text x="40" y="577" font-size="11.5" fill="${C.muted}"><tspan fill="${C.red}">&gt;</tspan> top 3: ${esc(top3Names)} = ${top3Pct.toFixed(1)}% of language bytes</text>
  <text x="1160" y="577" font-size="11.5" font-weight="700" text-anchor="end" fill="${C.red2}">TOTAL ${fmt(d.totalBytes)} B</text>
</svg>
`;
}

// ---------- 4. footer.svg ----------
function buildFooter() {
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 150" width="1200" height="150" role="img" aria-labelledby="foot-title foot-desc" font-family="${FONT}">
  <title id="foot-title">Animated git push footer</title>
  <desc id="foot-desc">A terminal runs git push origin main while a crimson progress bar fills from zero to one hundred percent.</desc>
  <defs>
    ${gridDef()}
    <clipPath id="barClip"><rect x="44" y="64" width="1112" height="18" rx="5"/></clipPath>
    <linearGradient id="barGrad" x1="0" y1="0" x2="1112" y2="0" gradientUnits="userSpaceOnUse">
      <stop offset="0" stop-color="#5c1616"/>
      <stop offset="0.55" stop-color="#b31f1f"/>
      <stop offset="1" stop-color="#ff2a2a"/>
    </linearGradient>
  </defs>
  <style>
    .pushFill { transform-origin: 0 0; animation: pushFill 3.8s cubic-bezier(0.25, 0.75, 0.3, 1) infinite; }
    .cursor { animation: blink 1.05s steps(1, end) infinite; }
    .statusRun { animation: statusRun 3.8s linear infinite; }
    .statusDone { opacity: 0; animation: statusDone 3.8s linear infinite; }
    @keyframes pushFill { 0% { transform: scaleX(0); } 86%, 100% { transform: scaleX(1); } }
    @keyframes blink { 0%, 49% { opacity: 1; } 50%, 100% { opacity: 0; } }
    @keyframes statusRun { 0%, 84% { opacity: 1; } 88%, 100% { opacity: 0; } }
    @keyframes statusDone { 0%, 84% { opacity: 0; } 88%, 97% { opacity: 1; } 100% { opacity: 0; } }
    @media (prefers-reduced-motion: reduce) {
      .pushFill, .cursor, .statusRun, .statusDone { animation: none !important; }
      .pushFill { transform: none !important; }
      .cursor { opacity: 1 !important; }
      .statusRun { opacity: 0 !important; }
      .statusDone { opacity: 1 !important; }
    }
  </style>

  <rect width="1200" height="150" fill="${C.bg}"/>
  <rect x="20" y="12" width="1160" height="126" rx="16" fill="${C.bg}"/>
  <rect x="21" y="13" width="1158" height="124" rx="15" fill="url(#grid)" opacity="0.3"/>
  <rect x="20" y="12" width="1160" height="126" rx="16" fill="none" stroke="${C.border}" stroke-width="1.8"/>

  <text x="44" y="46" font-size="17.5" font-weight="700" fill="${C.text}"><tspan fill="${C.red}">$</tspan> git push origin main</text>
  <rect class="cursor" x="284" y="30" width="9.5" height="20" rx="1" fill="${C.red}"/>
  <text x="1156" y="46" font-size="10.5" text-anchor="end" fill="${C.dim}">origin → github.com/aizen-sasuke/Aizen-Sasuke</text>

  <rect x="44" y="64" width="1112" height="18" rx="5" fill="${C.track}" stroke="${C.border}"/>
  <g clip-path="url(#barClip)">
    <g transform="translate(44 64)"><rect class="pushFill" width="1112" height="18" fill="url(#barGrad)"/></g>
  </g>
  <path d="M322 64 V82 M600 64 V82 M878 64 V82" stroke="${C.bg}" stroke-width="1.5" opacity="0.55"/>
  <rect x="44" y="64" width="1112" height="18" rx="5" fill="none" stroke="${C.borderHi}" stroke-width="1.2"/>

  <text x="44" y="108" font-size="10.5" fill="${C.dim}">To github.com:aizen-sasuke/Aizen-Sasuke.git &#160;&#160; main -&gt; main</text>
  <text class="statusRun" x="1156" y="108" font-size="10.5" text-anchor="end" fill="${C.muted}">pushing to origin/main...</text>
  <text class="statusDone" x="1156" y="108" font-size="10.5" font-weight="700" text-anchor="end" fill="${C.red2}">push complete.</text>
</svg>
`;
}

const outputs = {
  'header.svg': buildHeader(),
  'about.svg': buildAbout(data),
  'stats.svg': buildStats(data),
  'footer.svg': buildFooter(),
};
for (const [file, content] of Object.entries(outputs)) {
  fs.writeFileSync(path.join(outDir, file), content, 'utf8');
}

fs.writeFileSync(
  path.join(os.tmpdir(), 'aizen-profile-data.json'),
  JSON.stringify(data, null, 2),
  'utf8',
);
console.log(JSON.stringify(data, null, 2));
console.log('\nWrote:', Object.keys(outputs).map((f) => path.join(outDir, f)).join(', '));
