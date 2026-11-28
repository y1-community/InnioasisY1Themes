/**
 * Gallery metadata-only PRs: modify existing ThemeName/config.json theme_info and/or
 * themes.json listing fields (name, author, authorUrl, description, externalDownloadUrl) without uploading binaries.
 */

export const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

const LISTING_KEYS = new Set([
  "name",
  "author",
  "authorUrl",
  "description",
  "externalDownloadUrl",
  "sortName",
  "searchText",
  "reuseAssets",
]);
const THEME_INFO_KEYS = new Set([
  "title",
  "author",
  "authorUrl",
  "description",
  "externalDownloadUrl",
  "reuseAssets",
]);

const RESERVED_TOP = new Set([
  "scripts",
  "functions",
  "assets",
  ".github",
  "workers",
  "themes",
  "node_modules",
  "creators",
]);

function jsonResponse(body, status = 200, extraHeaders = null) {
  return Response.json(body, {
    status,
    headers: extraHeaders ? { ...CORS_HEADERS, ...extraHeaders } : CORS_HEADERS,
  });
}

export function handleMetadataOptions() {
  return new Response(null, {
    status: 204,
    headers: CORS_HEADERS,
  });
}

function encodeRepoPath(path) {
  return String(path || "")
    .split("/")
    .filter(Boolean)
    .map((s) => encodeURIComponent(s))
    .join("/");
}

function decodeBase64Utf8(b64) {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

function toBase64Utf8(text) {
  const bytes = new TextEncoder().encode(text);
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

async function ghJson(url, token, init = {}, context = "") {
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "Content-Type": "application/json",
      "User-Agent": "y1-theme-metadata/1.0 (+https://github.com/y1-community/InnioasisY1Themes)",
      ...(init.headers || {}),
    },
  });

  const raw = await res.text();
  let json = {};
  try {
    json = raw ? JSON.parse(raw) : {};
  } catch {
    json = { message: raw ? raw.slice(0, 500) : "" };
  }

  if (!res.ok) {
    const parts = [];
    if (json.message) parts.push(String(json.message));
    if (json.error) parts.push(String(json.error));
    let detail = parts.filter(Boolean).join(" — ") || raw?.slice(0, 300) || `HTTP ${res.status}`;
    const isRateLimit =
      (res.status === 403 || res.status === 429) &&
      (res.headers.get("x-ratelimit-remaining") === "0" || /rate limit/i.test(detail));
    if (isRateLimit) {
      const resetEpoch = Number(res.headers.get("x-ratelimit-reset") || 0);
      const retryAfterSec =
        resetEpoch > 0 ? Math.max(1, Math.ceil(resetEpoch - Date.now() / 1000)) : 60;
      const waitMinutes = Math.max(1, Math.ceil(retryAfterSec / 60));
      const err = new Error(
        `GitHub's request quota is temporarily full. Wait about ${waitMinutes} minute${waitMinutes === 1 ? "" : "s"} and try again.`
      );
      err.status = 429;
      err.retryAfter = String(retryAfterSec);
      throw err;
    }
    const prefix = context ? `${context}: ` : "";
    throw new Error(`${prefix}GitHub API ${res.status}: ${detail}`);
  }
  return json;
}

function stableStringify(obj) {
  return JSON.stringify(obj, null, 2) + "\n";
}

function asTrimmedString(value) {
  return String(value ?? "").trim();
}

function sanitizeClientTimestamp(value) {
  const raw = String(value || "").trim().slice(0, 64);
  if (!raw) return "";
  if (!/^\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d{1,6})?)?(?:Z|[+-]\d{2}:?\d{2})?)?$/i.test(raw)) {
    return "";
  }
  if (Number.isNaN(Date.parse(raw))) return "";
  return raw;
}

function normalizeChangeSummary(value) {
  return String(value || "")
    .replace(/\r\n?/g, "\n")
    .trim()
    .slice(0, 2000);
}

const BLOCKED_AUTHOR_KEYS = new Set([
  "community",
  "user",
  "users",
  "anonymous",
  "anon",
  "unknown",
  "guest",
  "admin",
  "administrator",
  "moderator",
  "mod",
  "creator",
  "themecreator",
  "themeauthor",
  "nobody",
  "someone",
  "test",
  "tester",
  "default",
  "null",
  "none",
  "na",
  "n/a",
]);

function normalizeSpaces(value) {
  return asTrimmedString(value).replace(/\s+/g, " ");
}

function normalizeAuthorKey(value) {
  return normalizeSpaces(value).toLowerCase().replace(/[^a-z0-9]+/g, "");
}

function hasReservedAuthorName(value) {
  const key = normalizeAuthorKey(value);
  if (!key) return true;
  if (key.includes("innioasis")) return true;
  return BLOCKED_AUTHOR_KEYS.has(key);
}

function sanitizeThemeTitle(value) {
  const trimmed = normalizeSpaces(value);
  if (!trimmed) return "";
  if (/^theme\s+/i.test(trimmed)) return trimmed;
  if (/\s+theme$/i.test(trimmed)) return trimmed.replace(/\s+theme$/i, "").trim();
  return trimmed;
}

function isDarkModeFolder(folder) {
  return /_dark-mode$/i.test(String(folder || "").trim());
}

function baseFolderFromDark(folder) {
  return String(folder || "").trim().replace(/_dark-mode$/i, "");
}

function buildSearchText(row) {
  const name = asTrimmedString(row.name);
  const description = asTrimmedString(row.description);
  const author = asTrimmedString(row.author);
  const folder = asTrimmedString(row.folder);
  const externalDownloadUrl = asTrimmedString(row.externalDownloadUrl);
  return [name, description, author, folder, externalDownloadUrl]
    .join(" ")
    .toLowerCase()
    .trim();
}

function normalizeReuseAssets(value) {
  if (typeof value === "boolean") return value;
  const s = String(value ?? "").trim().toLowerCase();
  if (!s) return null;
  if (["1", "true", "yes", "on", "allow", "allowed"].includes(s)) return true;
  if (["0", "false", "no", "off", "deny", "denied"].includes(s)) return false;
  return null;
}

function normalizeListingFromThemeInfo(themeInfo, listing) {
  const safeListing = listing && typeof listing === "object" ? listing : {};
  const safeThemeInfo = themeInfo && typeof themeInfo === "object" ? themeInfo : {};
  const out = {};
  for (const key of LISTING_KEYS) {
    const themeInfoKey = key === "name" ? "title" : key;
    const hasListingVal =
      Object.prototype.hasOwnProperty.call(safeListing, key) && safeListing[key] !== undefined;
    const hasThemeInfoVal =
      Object.prototype.hasOwnProperty.call(safeThemeInfo, themeInfoKey) &&
      safeThemeInfo[themeInfoKey] !== undefined;
    if (!hasListingVal && !hasThemeInfoVal) continue;
    const raw = hasListingVal ? safeListing[key] : safeThemeInfo[themeInfoKey];
    if (key === "name") {
      out[key] = sanitizeThemeTitle(raw);
      continue;
    }
    if (key === "author") {
      out[key] = normalizeSpaces(raw);
      continue;
    }
    if (key === "reuseAssets") {
      const reuse = normalizeReuseAssets(raw);
      if (reuse !== null) out[key] = reuse;
      continue;
    }
    out[key] = asTrimmedString(raw);
  }
  return out;
}

/**
 * @param {Request} request
 * @param {Record<string, string | undefined>} env
 */
export async function handleMetadataPost(request, env) {
  try {
    const token = env.GITHUB_UPLOAD_TOKEN;
    const owner = env.GITHUB_OWNER || "y1-community";
    const repo = env.GITHUB_REPO || "InnioasisY1Themes";
    const baseBranch = env.GITHUB_BASE_BRANCH || "main";
    const maxItems = Math.max(
      1,
      Math.min(100, Number(env.METADATA_API_MAX_ITEMS || 20) || 20)
    );

    if (!token) {
      return jsonResponse({ error: "Server upload token is not configured." }, 500);
    }

    const ct = String(request.headers.get("content-type") || "").toLowerCase();
    if (!ct.includes("application/json")) {
      return jsonResponse({ error: "Content-Type must be application/json." }, 400);
    }

    let body;
    try {
      body = await request.json();
    } catch {
      return jsonResponse({ error: "Invalid JSON body." }, 400);
    }
    if (!body || typeof body !== "object") {
      return jsonResponse({ error: "Body must be a JSON object." }, 400);
    }

    const items = Array.isArray(body.items) ? body.items : [];
    const clientSubmittedAt = sanitizeClientTimestamp(body.clientSubmittedAt);
    const bodyOriginalSubmittedAt = sanitizeClientTimestamp(body.originalSubmittedAt);
    const requestedByRaw = normalizeSpaces(body.requestedBy || "");
    const bodyReuseAssets = normalizeReuseAssets(body.reuseAssets);
    const changeSummary = normalizeChangeSummary(body.changeSummary);
    if (!items.length) {
      return jsonResponse({ error: "Provide a non-empty items array." }, 400);
    }
    if (!changeSummary) {
      return jsonResponse(
        { error: "Describe what changed so the gallery maintainers can review this details update." },
        400
      );
    }
    if (items.length > maxItems) {
      return jsonResponse({ error: `At most ${maxItems} theme(s) per metadata request.` }, 400);
    }

    const apiBase = `https://api.github.com/repos/${owner}/${repo}`;

    const baseRef = await ghJson(
      `${apiBase}/git/ref/heads/${encodeURIComponent(baseBranch)}`,
      token,
      {},
      `read base branch ${baseBranch}`
    );
    const baseSha = baseRef?.object?.sha;
    if (!baseSha) {
      throw new Error(`Could not resolve base branch SHA for ${baseBranch}.`);
    }

    const puts = [];
    const discoveredAuthors = [];
    const discoveredSubmittedAts = [];

    for (const raw of items) {
      if (!raw || typeof raw !== "object") {
        return jsonResponse({ error: "Each item must be an object." }, 400);
      }
      const requestedFolder = String(raw.folder || "").trim();
      if (!requestedFolder || requestedFolder.includes("..") || requestedFolder.includes("/") || requestedFolder.startsWith(".")) {
        return jsonResponse({ error: `Invalid folder: ${requestedFolder || "(empty)"}` }, 400);
      }
      const top = requestedFolder.split("/")[0];
      if (RESERVED_TOP.has(top)) {
        return jsonResponse({ error: "That folder cannot be updated via this API." }, 400);
      }

      const themeInfo = raw.themeInfo && typeof raw.themeInfo === "object" ? raw.themeInfo : {};
      const listing = raw.listing && typeof raw.listing === "object" ? raw.listing : null;
      const explicitReuse = normalizeReuseAssets(
        raw.reuseAssets !== undefined
          ? raw.reuseAssets
          : themeInfo.reuseAssets !== undefined
            ? themeInfo.reuseAssets
            : listing && listing.reuseAssets !== undefined
              ? listing.reuseAssets
              : undefined
      );
      const effectiveReuse = explicitReuse !== null ? explicitReuse : bodyReuseAssets;

      let folder = requestedFolder;
      let path = `${folder}/config.json`;
      let fileMeta = null;
      if (isDarkModeFolder(requestedFolder)) {
        const baseFolder = baseFolderFromDark(requestedFolder);
        if (baseFolder) {
          const basePath = `${baseFolder}/config.json`;
          const baseEnc = encodeRepoPath(basePath);
          try {
            const baseMeta = await ghJson(
              `${apiBase}/contents/${baseEnc}?ref=${encodeURIComponent(baseBranch)}`,
              token,
              {},
              `read ${basePath}`
            );
            if (baseMeta && baseMeta.content) {
              folder = baseFolder;
              path = basePath;
              fileMeta = baseMeta;
            }
          } catch {
            // Fallback to requested folder if base config is missing.
          }
        }
      }
      if (!fileMeta) {
        const enc = encodeRepoPath(path);
        fileMeta = await ghJson(
          `${apiBase}/contents/${enc}?ref=${encodeURIComponent(baseBranch)}`,
          token,
          {},
          `read ${path}`
        );
      }
      if (!fileMeta || !fileMeta.content) {
        return jsonResponse({ error: `Missing ${path} on default branch.` }, 404);
      }

      let config;
      try {
        config = JSON.parse(decodeBase64Utf8(fileMeta.content));
      } catch {
        return jsonResponse({ error: `${path} is not valid JSON on the server.` }, 400);
      }
      if (!config || typeof config !== "object") {
        return jsonResponse({ error: `${path} must be a JSON object.` }, 400);
      }

      const block = config.theme_info && typeof config.theme_info === "object" ? config.theme_info : {};
      const nextTi = { ...block };
      for (const k of Object.keys(themeInfo)) {
        if (!THEME_INFO_KEYS.has(k)) continue;
        const v = themeInfo[k];
        if (v === undefined) continue;
        if (k === "title") {
          nextTi[k] = sanitizeThemeTitle(v);
          continue;
        }
        if (k === "author") {
          const author = normalizeSpaces(v);
          if (hasReservedAuthorName(author)) {
            return jsonResponse(
              {
                error: `Author name "${author || "(empty)"}" is reserved or too generic for folder ${folder}.`,
              },
              400
            );
          }
          nextTi[k] = author;
          continue;
        }
        if (k === "reuseAssets") {
          const reuse = normalizeReuseAssets(v);
          if (reuse !== null) nextTi[k] = reuse;
          continue;
        }
        nextTi[k] = typeof v === "string" ? v.trim() : String(v ?? "");
      }
      if (effectiveReuse !== null) nextTi.reuseAssets = effectiveReuse;
      const nextConfig = { ...config, theme_info: nextTi };
      const itemAuthor = normalizeSpaces(nextTi.author || block.author || "");
      if (itemAuthor && !discoveredAuthors.includes(itemAuthor)) {
        discoveredAuthors.push(itemAuthor);
      }
      const itemSubmittedAt = sanitizeClientTimestamp(block.submittedAt || "");
      if (itemSubmittedAt && !discoveredSubmittedAts.includes(itemSubmittedAt)) {
        discoveredSubmittedAts.push(itemSubmittedAt);
      }
      const nextText = stableStringify(nextConfig);
      const prevText = stableStringify(config);
      if (nextText !== prevText) {
        puts.push({ path, content: nextText, sha: fileMeta.sha });
      }

      if (listing && Object.keys(listing).length > 0) {
        for (const k of Object.keys(listing)) {
          if (!LISTING_KEYS.has(k)) {
            return jsonResponse({ error: `Listing key not allowed: ${k}` }, 400);
          }
        }
      }
      const normalizedListing = normalizeListingFromThemeInfo(themeInfo, listing);
      if (effectiveReuse !== null) normalizedListing.reuseAssets = effectiveReuse;
      if (normalizedListing.author !== undefined && hasReservedAuthorName(normalizedListing.author)) {
        return jsonResponse(
          {
            error: `Author name "${normalizedListing.author || "(empty)"}" is reserved or too generic for folder ${folder}.`,
          },
          400
        );
      }
      if (Object.keys(normalizedListing).length > 0) {
        puts.push({ _listingUpdate: true, folder, listing: normalizedListing });
      }
    }

    const themesFile = await ghJson(
      `${apiBase}/contents/themes.json?ref=${encodeURIComponent(baseBranch)}`,
      token,
      {},
      "read themes.json"
    );
    if (!themesFile || !themesFile.content) {
      throw new Error("Could not read themes.json from base branch.");
    }
    let themesData;
    try {
      themesData = JSON.parse(decodeBase64Utf8(themesFile.content));
    } catch {
      return jsonResponse({ error: "themes.json on server is invalid JSON." }, 500);
    }
    const prevThemesText = stableStringify(themesData);
    const list = JSON.parse(JSON.stringify(Array.isArray(themesData.themes) ? themesData.themes : []));
    let themesChanged = false;
    for (const put of puts) {
      if (!put._listingUpdate) continue;
      const idx = list.findIndex((t) => t && String(t.folder || "").trim() === put.folder);
      if (idx < 0) {
        return jsonResponse({ error: `Folder ${put.folder} not found in themes.json.` }, 400);
      }
      const row = { ...list[idx] };
      const rowAuthor = normalizeSpaces(row.author || "");
      if (rowAuthor && !discoveredAuthors.includes(rowAuthor)) {
        discoveredAuthors.push(rowAuthor);
      }
      const rowSubmittedAt = sanitizeClientTimestamp(row.submittedAt || "");
      if (rowSubmittedAt && !discoveredSubmittedAts.includes(rowSubmittedAt)) {
        discoveredSubmittedAts.push(rowSubmittedAt);
      }
      for (const k of Object.keys(put.listing)) {
        if (!LISTING_KEYS.has(k)) continue;
        row[k] = k === "reuseAssets" ? !!put.listing[k] : asTrimmedString(put.listing[k]);
      }
      if (row.name) {
        row.sortName = asTrimmedString(row.name).toLowerCase();
      }
      if (row.folder) {
        row.searchText = buildSearchText(row);
      }
      if (JSON.stringify(row) !== JSON.stringify(list[idx])) {
        themesChanged = true;
      }
      list[idx] = row;
    }
    const nextThemesText = stableStringify({ themes: list });
    let fileCommits = puts.filter((p) => !p._listingUpdate);
    if (!fileCommits.length && !themesChanged) {
      return jsonResponse(
        {
          error:
            "No changes detected. Edit the description or other fields, or upload a new theme package.",
        },
        400
      );
    }

    const now = Date.now();
    const branchName = `upload/metadata-${now}-${Math.random().toString(36).slice(2, 8)}`;

    await ghJson(
      `${apiBase}/git/refs`,
      token,
      {
        method: "POST",
        body: JSON.stringify({
          ref: `refs/heads/${branchName}`,
          sha: baseSha,
        }),
      },
      `create branch ${branchName}`
    );

    for (const p of fileCommits) {
      const enc = encodeRepoPath(p.path);
      await ghJson(
        `${apiBase}/contents/${enc}`,
        token,
        {
          method: "PUT",
          body: JSON.stringify({
            message: `Gallery metadata: update ${p.path}`,
            content: toBase64Utf8(p.content),
            sha: p.sha,
            branch: branchName,
          }),
        },
        `commit ${p.path}`
      );
    }

    if (themesChanged && nextThemesText !== prevThemesText) {
      const themesOnBranch = await ghJson(
        `${apiBase}/contents/themes.json?ref=${encodeURIComponent(branchName)}`,
        token,
        {},
        "read themes.json on branch"
      );
      await ghJson(
        `${apiBase}/contents/themes.json`,
        token,
        {
          method: "PUT",
          body: JSON.stringify({
            message: "Gallery metadata: update themes.json",
            content: toBase64Utf8(nextThemesText),
            sha: themesOnBranch.sha,
            branch: branchName,
          }),
        },
        "commit themes.json"
      );
      fileCommits = [...fileCommits, { path: "themes.json" }];
    }

    const effectiveAuthor = requestedByRaw || discoveredAuthors.join(", ");
    const effectiveOriginalSubmittedAt = bodyOriginalSubmittedAt || discoveredSubmittedAts[0] || "";
    const prTitle = `[Metadata] Gallery details update (${items.length} theme(s))`;
    const prBody = [
      "## Metadata-only update (gallery)",
      "",
      "This PR was opened from the theme gallery **metadata** flow (no new image binaries).",
      "",
      effectiveAuthor ? `- Author: ${effectiveAuthor}` : null,
      clientSubmittedAt ? `- Submitted (client): ${clientSubmittedAt}` : null,
      effectiveOriginalSubmittedAt ? `- Originally submitted: ${effectiveOriginalSubmittedAt}` : null,
      bodyReuseAssets === false || puts.some((p) => p._listingUpdate && p.listing.reuseAssets === false)
        ? "- **Asset reuse:** opted out — assets are hidden from other themes' Studio pickers."
        : null,
      "",
      "## What changed",
      "",
      changeSummary,
      "",
      "**Changed paths:**",
      ...fileCommits.map((p) => `- \`${p.path}\``),
      "",
      "This PR is intended for maintainer review and is not auto-merged.",
    ]
      .filter((line) => line !== null)
      .join("\n");

    const pr = await ghJson(
      `${apiBase}/pulls`,
      token,
      {
        method: "POST",
        body: JSON.stringify({
          title: prTitle,
          head: branchName,
          base: baseBranch,
          body: prBody,
        }),
      },
      "open pull request"
    );

    return jsonResponse(
      {
        ok: true,
        prUrl: pr.html_url || null,
        branch: branchName,
      },
      200
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "Metadata request failed.";
    const status =
      error && typeof error === "object" && typeof error.status === "number" && error.status >= 400 && error.status < 600
        ? error.status
        : 500;
    const extraHeaders =
      error && typeof error === "object" && error.retryAfter
        ? { "Retry-After": String(error.retryAfter) }
        : null;
    console.error("[theme-metadata]", status, message);
    return jsonResponse({ error: message }, status, extraHeaders);
  }
}
