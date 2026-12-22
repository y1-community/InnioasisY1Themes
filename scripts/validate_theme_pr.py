#!/usr/bin/env python3
"""Validate PR contents for automatic theme-folder merging.

Rules:
- **Additive PRs (gallery ZIP uploader):** only added files (no modifications, deletions, renames).
- **Metadata-only PRs:** only modified files; may change ``themes.json`` listing fields
  (``name``, ``author``, ``authorUrl``, ``description``, ``externalDownloadUrl``,
  ``sortName``, ``searchText``) and/or one or more existing ``ThemeName/config.json``
  files (see ``THEMES_METADATA_AUTO_MERGE_MAX_FOLDERS``). Mixed add+modify PRs are rejected.
  Metadata validates but **never auto-merges**: retitling or re-crediting a listing is
  exactly the change a vandal would make, so a maintainer reads it first.
- **File-manager-only updates** are the one exception for an existing theme: when a PR
  touches an existing theme folder and changes nothing but the file manager artwork
  (``homePageConfig.fileManager`` and/or ``fileConfig.folderIcon`` / ``fileConfig.musicIcon``,
  plus submission timestamps), validation prints ``THEME_PR_AUTO_MERGE_ALLOWED=1``. That is
  how an author adds Y2 support to their own theme, and it cannot alter another listing.
- All changes must be at the repository root (static site + zips live there).
- Zip uploads must be <name>.zip at repo root (no path segments), except optional
  gallery upload sidecar ``<same-path>.meta.json`` (i.e. ``*.zip.meta.json``) added
  alongside the same PR's ``*.zip`` (see theme-upload-handler).
- Other **new** single-segment root files (e.g. OS junk next to a zip) are ignored for
  this validator unless they use a blocked extension or are a stray ``config.json``.
  (Root ``.html`` / ``.htm`` files are ignored like other stray single-segment files.)
- Non-zip **theme** additions must be under ``<ThemeFolder>/...`` at repo root (brand-new
  folder for automatic merge; **additive files under a folder that already exists on base**
  still validate but require maintainer merge).
- Dangerous/disallowed files are blocked (executables, scripts, etc.). Theme zips may include
  only canonical ``index.html`` at the theme root or under ``Variants/<look>/...``
  (including ``Variants/<look>/index.html``). Extra ``.html`` / ``.htm`` members are stripped
  on ingest (``process_theme_zips.py``); they do not disable automatic merge. Ingest writes allowed
  ``index.html`` and skips other markup.
- New direct theme folders must include config.json + at least one image file.
- Added zip files are allowed and validated:
  - path-safe entries only (no path traversal/absolute paths)
  - dangerous file types blocked inside zips; stray ``.html`` / ``.htm`` entries are stripped on ingest (not merged)
  - zip must contain one or more theme folders, each with a unique folder name
  - each theme folder in zip must include config.json and image assets
  - root ``config.json`` theme may use images in subfolders that are not another
    theme's tree (non-theme zip noise is otherwise ignored)
  - config.json must reference at least one image asset
- Identity / duplicate policy:
  - Theme folders are compared by a logical slug: path name case-folded.
  - If a zip on the default branch is still waiting to be extracted and claims the
    same logical name, validation **fails** (avoid duplicate listings before extraction).
  - If the submission targets an existing catalog theme (same logical folder / identity)
    with the **same author**, it is an **update**: validation **passes**, but the PR is
    marked for maintainer review and never auto-merges.
  - If the credited config author does not match the existing theme's author, validation
    still **passes** and auto-merge stays allowed. Ingest must not overwrite or rename
    that existing theme. It publishes the upload in its own suffixed folder and credits
    the uploader from the PR / sidecar / upload form, or ``Unknown`` when no uploader
    name is available (including when the config still names the other creator).
  - Only **brand-new** theme identities print ``THEME_PR_AUTO_MERGE_ALLOWED=1``. A package
    that touches an existing folder prints ``THEME_PR_AUTO_MERGE_ALLOWED=0`` with a
    ``THEME_PR_MANUAL_REVIEW`` reason, so updates always wait for a human — except the
    file-manager-only Y2 enablement described at the top of this docstring.
- Catalog display title (theme_info.title) collisions still block validation (fail).
"""

from __future__ import annotations

import hashlib
import json
import os
import re
import io
import subprocess
import sys
from pathlib import Path
from pathlib import PurePosixPath
from typing import Any
import zipfile

import zip_theme_utils as ztu

SCRIPTS_DIR = Path(__file__).resolve().parent
if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))

from author_submission_policy import listing_hidden


# Site root = repository root. Diff paths are repo-relative.
THEMES_PREFIX = ""
# First path segment for folder additions — block infra / tooling dirs.
RESERVED_ROOT_SEGMENTS = {"scripts", "functions", "assets"}
ZIP_EXTENSION = ".zip"
BLOCKED_EXTENSIONS = {
    ".exe",
    ".msi",
    ".dll",
    ".com",
    ".scr",
    ".bat",
    ".cmd",
    ".ps1",
    ".sh",
    ".bash",
    ".zsh",
    ".ksh",
    ".jar",
    ".js",
    ".ts",
    ".mjs",
    ".cjs",
    ".vbs",
    ".wsf",
    ".reg",
    ".py",
    ".php",
    ".pl",
    ".rb",
}


def _run(*args: str, check: bool = True) -> subprocess.CompletedProcess[str]:
    return subprocess.run(
        list(args),
        check=check,
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
    )


def _looks_like_image(path_or_value: str) -> bool:
    return ztu.looks_like_image(path_or_value)


def _is_blocked_file(path_value: str) -> bool:
    suffix = Path(path_value).suffix.lower()
    return suffix in BLOCKED_EXTENSIONS


def _is_zip_file(path_value: str) -> bool:
    return Path(path_value).suffix.lower() == ZIP_EXTENSION


def _iter_values(value: Any) -> list[Any]:
    if isinstance(value, dict):
        out: list[Any] = []
        for nested in value.values():
            out.extend(_iter_values(nested))
        return out
    if isinstance(value, list):
        out: list[Any] = []
        for nested in value:
            out.extend(_iter_values(nested))
        return out
    return [value]


def _config_has_image_refs(config: dict[str, Any]) -> bool:
    """True if any JSON string value looks like an image path (incl. theme_info / source_info)."""
    for item in _iter_values(config):
        if isinstance(item, str) and _looks_like_image(item.strip()):
            return True
    return False


def _git_blob_text(rev_path: str) -> str:
    result = _run("git", "show", rev_path)
    return result.stdout


def _git_blob_bytes(rev_path: str) -> bytes:
    result = subprocess.run(
        ["git", "show", rev_path],
        check=True,
        capture_output=True,
    )
    return result.stdout


def _folder_exists_in_base(base_sha: str, folder: str) -> bool:
    result = _run("git", "cat-file", "-e", f"{base_sha}:{folder}", check=False)
    return result.returncode == 0


def _theme_folder_has_config_on_base(base_sha: str, folder: str) -> bool:
    f = folder.strip()
    if not f or f.startswith(".") or f in RESERVED_ROOT_SEGMENTS:
        return False
    return (
        _run("git", "cat-file", "-e", f"{base_sha}:{f}/config.json", check=False).returncode == 0
    )


_SLUGIFY_NOISE_RE = re.compile(r"[^a-zA-Z0-9._-]+")


def logical_theme_slug(folder: str) -> str:
    """Normalize folder name for identity (case-insensitive)."""
    return re.sub(r"_dark[_-]?mode$", "", folder.strip(), flags=re.I).lower()


def _norm_author(value: str | None) -> str:
    if not value or not str(value).strip():
        return ""
    s = " ".join(str(value).strip().lower().split())
    if s.startswith("u/"):
        s = s[2:].strip()
    return s


def _authors_equivalent(existing_norm: str, incoming_raw: str) -> bool:
    inc = _norm_author(incoming_raw)
    if not existing_norm and not inc:
        return True
    if not existing_norm or not inc:
        return False
    return existing_norm == inc


def _slug_token(value: str) -> str:
    """Match theme-upload-handler.js uploaderSlug normalization (hyphenated, <=40)."""
    s = (value or "").strip()
    s = re.sub(r"^u/", "", s, flags=re.I)
    s = _SLUGIFY_NOISE_RE.sub("_", s).strip("_")[:120]
    s = s.replace("_", "-").lower()
    s = re.sub(r"[^a-z0-9-]+", "-", s)
    s = re.sub(r"-+", "-", s).strip("-")
    return s[:40]


def _gallery_visibility_note(
    config: dict[str, Any] | None,
    meta: dict[str, Any] | None,
    context: str,
) -> str:
    """Non-blocking notice when a submission author is opt-out or blocked from the public site."""
    cfg = config if isinstance(config, dict) else {}
    md = meta if isinstance(meta, dict) else {}
    author = ""
    for key in ("theme_info", "source_info"):
        block = cfg.get(key)
        if isinstance(block, dict):
            auth = block.get("author")
            if isinstance(auth, str) and auth.strip():
                author = auth.strip()
                break
    if not author:
        uname = md.get("uploaderName")
        if isinstance(uname, str) and uname.strip():
            author = uname.strip()
    slug = md.get("uploaderSlug") if isinstance(md.get("uploaderSlug"), str) else None
    hidden, kind, detail = listing_hidden(author=author, uploader_slug=slug)
    if not hidden:
        return ""
    if kind == "block":
        ban = detail or "abuse or repeated low-quality submissions"
        return (
            f'{context}: author/uploader is banned from the public gallery — '
            f'themes from this author are not allowed because "{ban}".'
        )
    archival = (
        "opt-out list (archival: preserved on GitHub, not shown or offered for download on the site)"
    )
    if detail:
        return f"{context}: credited author is on the {archival}. Note: {detail}"
    return f"{context}: credited author is on the {archival}."


def _collect_slug_candidates(meta: dict[str, Any], config: dict[str, Any] | None) -> list[str]:
    candidates: list[str] = []
    uslug = meta.get("uploaderSlug")
    if isinstance(uslug, str) and uslug.strip():
        candidates.append(uslug.strip().lower())
    uname = meta.get("uploaderName")
    if isinstance(uname, str) and uname.strip():
        t = _slug_token(uname.strip())
        if t:
            candidates.append(t)
    if config:
        for key in ("theme_info", "source_info"):
            block = config.get(key)
            if isinstance(block, dict):
                auth = block.get("author")
                if isinstance(auth, str) and auth.strip():
                    t = _slug_token(auth.strip())
                    if t:
                        candidates.append(t)
                        break
    out: list[str] = []
    seen: set[str] = set()
    for c in candidates:
        if c and c not in seen:
            seen.add(c)
            out.append(c)
    return out


def _folder_has_disambiguator(inner_folder: str, slug_candidates: list[str]) -> bool:
    low = inner_folder.lower()
    for s in slug_candidates:
        s2 = (s or "").strip().lower()
        if s2 and re.search(rf"[_-]{re.escape(s2)}(_dark-mode)?$", low):
            return True
    return False


def _read_upload_meta_pr(pr_ref: str, zip_path: str) -> dict[str, Any]:
    meta_path = f"{zip_path}.meta.json"
    try:
        raw = _git_blob_text(f"{pr_ref}:{meta_path}")
        data = json.loads(raw)
        return data if isinstance(data, dict) else {}
    except (subprocess.CalledProcessError, json.JSONDecodeError):
        return {}


def _read_upload_meta_base(base_sha: str, zip_path: str) -> dict[str, Any]:
    """Sidecar next to a root zip on the default branch (same shape as PR meta)."""
    meta_path = f"{zip_path}.meta.json"
    try:
        raw = _git_blob_text(f"{base_sha}:{meta_path}")
        data = json.loads(raw)
        return data if isinstance(data, dict) else {}
    except (subprocess.CalledProcessError, json.JSONDecodeError):
        return {}


def _pending_root_zip_same_steward_for_logical(
    base_sha: str,
    logical: str,
    catalog_rows: list[dict[str, Any]],
) -> bool:
    """True if some root zip on base already claims ``logical`` and matches that listing's author."""
    catalog_norm = ""
    for r in catalog_rows:
        if r["logical"] == logical:
            catalog_norm = str(r.get("author_norm") or "")
            break
    if not catalog_norm:
        return False
    for name in _git_ls_root_filenames(base_sha):
        if "/" in name or not name.lower().endswith(ZIP_EXTENSION):
            continue
        try:
            blob = _git_blob_bytes(f"{base_sha}:{name}")
        except subprocess.CalledProcessError:
            continue
        stem = PurePosixPath(name).stem
        meta = _read_upload_meta_base(base_sha, name)
        for item in _inner_themes_from_zip_blob(blob, zip_stem=stem):
            if item["logical"] != logical:
                continue
            cfg = item.get("config")
            pa = ""
            if isinstance(cfg, dict):
                for key in ("theme_info", "source_info"):
                    block = cfg.get(key)
                    if isinstance(block, dict):
                        auth = block.get("author")
                        if isinstance(auth, str) and auth.strip():
                            pa = auth.strip()
                            break
            if not pa.strip():
                un = meta.get("uploaderName")
                if isinstance(un, str) and un.strip():
                    pa = un.strip()
            if _authors_equivalent(catalog_norm, pa):
                return True
    return False


def _read_config_author_base(base_sha: str, folder: str) -> str:
    fp = f"{folder.strip()}/config.json"
    try:
        raw = _git_blob_text(f"{base_sha}:{fp}")
        cfg = json.loads(raw)
        if not isinstance(cfg, dict):
            return ""
        for key in ("theme_info", "source_info"):
            block = cfg.get(key)
            if isinstance(block, dict):
                auth = block.get("author")
                if isinstance(auth, str) and auth.strip():
                    return auth.strip()
    except (subprocess.CalledProcessError, json.JSONDecodeError):
        return ""
    return ""


def _load_catalog_identity_rows(base_sha: str) -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = []
    try:
        raw = _git_blob_text(f"{base_sha}:themes.json")
        data = json.loads(raw)
    except (subprocess.CalledProcessError, json.JSONDecodeError):
        return rows
    for entry in data.get("themes") or []:
        if not isinstance(entry, dict):
            continue
        folder = entry.get("folder")
        if not isinstance(folder, str) or not folder.strip():
            continue
        folder = folder.strip()
        ath = entry.get("author")
        author_s = ath.strip() if isinstance(ath, str) else ""
        if not author_s:
            author_s = _read_config_author_base(base_sha, folder)
        rows.append(
            {
                "folder": folder,
                "logical": logical_theme_slug(folder),
                "author_norm": _norm_author(author_s),
            }
        )
    return rows


def _git_ls_root_filenames(base_sha: str) -> list[str]:
    result = _run("git", "ls-tree", "--name-only", base_sha, check=False)
    if result.returncode != 0:
        return []
    return [ln.strip() for ln in result.stdout.splitlines() if ln.strip()]


def _inner_themes_from_zip_blob(blob: bytes, *, zip_stem: str) -> list[dict[str, Any]]:
    out: list[dict[str, Any]] = []
    try:
        archive = zipfile.ZipFile(io.BytesIO(blob))
    except zipfile.BadZipFile:
        return out
    with archive:
        names = [n for n in archive.namelist() if n and not n.endswith("/")]
        names_t = ztu.filter_zip_names_for_theme_logic(names)
        bundle = ztu.root_theme_bundle_zip_entries(names_t)
        if bundle is not None:
            for inner in bundle:
                try:
                    ib = archive.read(inner)
                except KeyError:
                    continue
                inner_stem = PurePosixPath(inner).stem
                out.extend(_inner_themes_from_zip_blob(ib, zip_stem=inner_stem))
            return out
        theme_keys = ztu.zip_theme_keys(names_t)
        theme_keys = ztu.collapse_redundant_root_theme_key(names_t, theme_keys, zip_stem)
        theme_keys = ztu.drop_variant_keys_under_parent_theme(theme_keys)
        theme_keys = ztu.drop_asset_subfolder_theme_keys(
            theme_keys, ztu.load_configs_by_theme_key(theme_keys, archive.read)
        )
        if not theme_keys:
            return out
        dest_names = ztu.inner_folder_names_for_zip(theme_keys, zip_stem)
        seen_folder: set[str] = set()
        for idx, key in enumerate(theme_keys):
            inner = dest_names[idx]
            if inner in seen_folder:
                continue
            seen_folder.add(inner)
            config_entry = "config.json" if key == "." else f"{key}/config.json"
            config: dict[str, Any] | None = None
            try:
                raw_c = archive.read(config_entry).decode("utf-8")
                parsed = json.loads(raw_c)
                if isinstance(parsed, dict):
                    config = parsed
            except (KeyError, json.JSONDecodeError, UnicodeDecodeError):
                pass
            out.append({"folder": inner, "logical": logical_theme_slug(inner), "config": config})
    return out


def _pending_logical_slugs_from_root_zips(base_sha: str) -> set[str]:
    slugs: set[str] = set()
    for name in _git_ls_root_filenames(base_sha):
        if "/" in name:
            continue
        if not name.lower().endswith(ZIP_EXTENSION):
            continue
        try:
            blob = _git_blob_bytes(f"{base_sha}:{name}")
        except subprocess.CalledProcessError:
            continue
        stem = PurePosixPath(name).stem
        for item in _inner_themes_from_zip_blob(blob, zip_stem=stem):
            slugs.add(item["logical"])
    return slugs


def _update_review_note(context: str, folder: str) -> str:
    return (
        f"{context}: {folder!r} is already in the gallery, so this package is an update. "
        "Updates always wait for a maintainer to approve them; only brand-new themes merge automatically."
    )


def _identity_policy_assess(
    *,
    base_sha: str,
    inner_folder: str,
    config: dict[str, Any] | None,
    meta: dict[str, Any],
    catalog_rows: list[dict[str, Any]],
    pending_logical_slugs: set[str],
    context: str,
) -> tuple[list[str], list[str]]:
    """Return (hard_errors, manual_review_reasons).

    manual_review_reasons are non-fatal: validation passes but auto-merge must be skipped.
    """
    errors: list[str] = []
    manual: list[str] = []
    logical = logical_theme_slug(inner_folder)
    incoming_auth = ""
    if config:
        for key in ("theme_info", "source_info"):
            block = config.get(key)
            if isinstance(block, dict):
                auth = block.get("author")
                if isinstance(auth, str) and auth.strip():
                    incoming_auth = auth.strip()
                    break
    if not incoming_auth.strip():
        un = meta.get("uploaderName")
        if isinstance(un, str) and un.strip():
            incoming_auth = un.strip()

    if _theme_folder_has_config_on_base(base_sha, inner_folder):
        # Folders can differ only by case (BO2 / bo2): the exact one is what ingest replaces.
        matches_existing = sorted(
            (r for r in catalog_rows if r["logical"] == logical),
            key=lambda r: r["folder"] != inner_folder,
        )
        if matches_existing:
            exist_author_norm = str(matches_existing[0].get("author_norm") or "")
            if _authors_equivalent(exist_author_norm, incoming_auth):
                # Valid update of the author's own theme: it still needs a human.
                manual.append(_update_review_note(context, inner_folder))
                return errors, manual
            # A different creator already owns this folder. Do not block the upload.
            # Ingest keeps their theme and publishes this one in a suffixed folder,
            # credited to the uploader (or "Unknown" when the sidecar has no name).
            # If they already have that suffixed folder, this replaces it: an update.
            if any(
                r["logical"].startswith(logical) and _authors_equivalent(r["author_norm"], incoming_auth)
                for r in catalog_rows
            ):
                manual.append(_update_review_note(context, inner_folder))
                return errors, manual
            print(
                f"THEME_PR_AUTHOR_SEPARATED: {context}: folder {inner_folder!r} belongs to a "
                "different author. Auto-merge will continue; ingest keeps the existing theme and "
                "publishes this upload under its own folder, credited to the uploader or Unknown."
            )
            return errors, manual
        # Folder is already on the default branch: replacing it is an update.
        manual.append(_update_review_note(context, inner_folder))
        return errors, manual

    if logical in pending_logical_slugs:
        errors.append(
            f"{context}: Another ZIP on the default branch already claims theme folder identity matching {inner_folder!r} "
            "(after case-insensitive normalization). Wait for extraction or remove/rename that archive — "
            "validation failed to avoid duplicate listings."
        )
        return errors, manual

    matches = [r for r in catalog_rows if r["logical"] == logical]
    if not matches:
        return errors, manual

    exist_author_norm = matches[0].get("author_norm") or ""

    if _authors_equivalent(exist_author_norm, incoming_auth):
        # Valid update / replacement of a listed theme: reviewed, never auto-merged.
        manual.append(_update_review_note(context, inner_folder))
        return errors, manual

    slug_cands = _collect_slug_candidates(meta, config)
    if _folder_has_disambiguator(inner_folder, slug_cands):
        return errors, manual

    print(
        f"THEME_PR_AUTHOR_SEPARATED: {context}: folder {inner_folder!r} matches an existing theme "
        "credited to a different author. Auto-merge will continue; ingest will give this upload its "
        "own suffixed folder and credit the uploader, or Unknown when no uploader name is available."
    )
    return errors, manual


def _load_catalog_title_rows(base_sha: str) -> list[dict[str, Any]]:
    """Catalog rows for title-vs-author impersonation checks."""
    rows: list[dict[str, Any]] = []
    try:
        raw = _git_blob_text(f"{base_sha}:themes.json")
        data = json.loads(raw)
    except (subprocess.CalledProcessError, json.JSONDecodeError):
        return rows
    for entry in data.get("themes") or []:
        if not isinstance(entry, dict):
            continue
        folder = entry.get("folder")
        if not isinstance(folder, str) or not folder.strip():
            continue
        folder = folder.strip()
        name = entry.get("name")
        name_s = name.strip() if isinstance(name, str) else ""
        name_norm = _norm_catalog_name(name_s) if name_s else ""
        ath = entry.get("author")
        author_s = ath.strip() if isinstance(ath, str) else ""
        if not author_s:
            author_s = _read_config_author_base(base_sha, folder)
        rows.append(
            {
                "folder": folder,
                "logical": logical_theme_slug(folder),
                "name_norm": name_norm,
                "author_norm": _norm_author(author_s),
            }
        )
    return rows


def _title_impersonation_errors(
    *,
    inner_folder: str,
    config: dict[str, Any] | None,
    meta: dict[str, Any],
    catalog_title_rows: list[dict[str, Any]],
    context: str,
) -> list[str]:
    """Note a title clash with another author's theme. Auto-merge stays allowed; ingest separates the folder."""
    if not config:
        return []
    tnorm = _config_title_norm(config)
    if not tnorm:
        return []
    incoming_auth = ""
    for key in ("theme_info", "source_info"):
        block = config.get(key)
        if isinstance(block, dict):
            auth = block.get("author")
            if isinstance(auth, str) and auth.strip():
                incoming_auth = auth.strip()
                break
    if not incoming_auth.strip():
        un = meta.get("uploaderName")
        if isinstance(un, str) and un.strip():
            incoming_auth = un.strip()
    slug_cands = _collect_slug_candidates(meta, config)
    inner_log = logical_theme_slug(inner_folder)

    for row in catalog_title_rows:
        if not row.get("name_norm") or row["name_norm"] != tnorm:
            continue
        if row["logical"] == inner_log:
            continue
        if _authors_equivalent(row["author_norm"], incoming_auth):
            continue
        if _folder_has_disambiguator(inner_folder, slug_cands):
            continue
        print(
            f"THEME_PR_AUTHOR_SEPARATED: {context}: title matches catalog name '{tnorm}' for folder "
            f"{row['folder']!r} under a different author. Auto-merge will continue; ingest keeps that "
            "theme and credits this upload to the uploader, or Unknown when no uploader name is available."
        )
        return []
    return []


def _zip_title_impersonation_scan(
    blob: bytes,
    meta: dict[str, Any],
    catalog_title_rows: list[dict[str, Any]],
    zip_repo_path: str,
) -> list[str]:
    errors: list[str] = []
    try:
        archive = zipfile.ZipFile(io.BytesIO(blob))
    except zipfile.BadZipFile:
        return errors
    with archive:
        names = [n for n in archive.namelist() if n and not n.endswith("/")]
        names_t = ztu.filter_zip_names_for_theme_logic(names)
        bundle = ztu.root_theme_bundle_zip_entries(names_t)
        if bundle is not None:
            for inner in bundle:
                try:
                    ib = archive.read(inner)
                except KeyError:
                    continue
                errors.extend(
                    _zip_title_impersonation_scan(ib, meta, catalog_title_rows, PurePosixPath(inner).name)
                )
            return errors
        theme_keys = ztu.zip_theme_keys(names_t)
        theme_keys = ztu.collapse_redundant_root_theme_key(
            names_t, theme_keys, PurePosixPath(zip_repo_path).stem
        )
        theme_keys = ztu.drop_variant_keys_under_parent_theme(theme_keys)
        theme_keys = ztu.drop_asset_subfolder_theme_keys(
            theme_keys, ztu.load_configs_by_theme_key(theme_keys, archive.read)
        )
        dest_names = ztu.inner_folder_names_for_zip(theme_keys, PurePosixPath(zip_repo_path).stem)
        seen: set[str] = set()
        for idx, key in enumerate(theme_keys):
            folder = dest_names[idx]
            fn = folder.strip()
            if not fn or fn in seen:
                continue
            seen.add(fn)
            config_entry = "config.json" if key == "." else f"{key}/config.json"
            config: dict[str, Any] | None = None
            try:
                raw = archive.read(config_entry).decode("utf-8")
                parsed = json.loads(raw)
                if isinstance(parsed, dict):
                    config = parsed
            except (KeyError, json.JSONDecodeError, UnicodeDecodeError):
                pass
            errors.extend(
                _title_impersonation_errors(
                    inner_folder=fn,
                    config=config,
                    meta=meta,
                    catalog_title_rows=catalog_title_rows,
                    context=f"ZIP {zip_repo_path}",
                )
            )
    return errors


def _norm_catalog_name(value: str) -> str:
    """Lowercase and collapse whitespace for stable theme title comparison."""
    return " ".join(value.strip().lower().split())


def _load_themes_catalog(base_sha: str) -> tuple[set[str], set[str]]:
    """Load themes.json at base_sha: (folder names lowercased, normalized display names)."""
    folders: set[str] = set()
    names: set[str] = set()
    try:
        raw = _git_blob_text(f"{base_sha}:themes.json")
        data = json.loads(raw)
    except subprocess.CalledProcessError:
        return folders, names
    except json.JSONDecodeError:
        return folders, names

    for entry in data.get("themes") or []:
        if not isinstance(entry, dict):
            continue
        folder = entry.get("folder")
        if isinstance(folder, str) and folder.strip():
            folders.add(folder.strip().lower())
        disp = entry.get("name")
        if isinstance(disp, str) and disp.strip():
            names.add(_norm_catalog_name(disp))
    return folders, names


def _config_title_norm(config: dict[str, Any]) -> str | None:
    for key in ("theme_info", "source_info"):
        block = config.get(key)
        if isinstance(block, dict):
            title = block.get("title")
            if isinstance(title, str) and title.strip():
                return _norm_catalog_name(title)
    return None


def _catalog_collisions(
    base_folders: set[str],
    *,
    folder: str,
    config: dict[str, Any] | None,
) -> list[str]:
    """Return errors if folder string is already listed in themes.json (exact path collision)."""
    errors: list[str] = []
    fn = folder.strip()
    if fn and fn.lower() in base_folders:
        errors.append(
            f"Folder name '{fn}' is already listed in themes.json on the default branch. "
            "Auto-merge is disabled — use a new folder name or close as duplicate."
        )
    return errors


def _fail(errors: list[str]) -> int:
    for msg in errors:
        print(f"ERROR: {msg}")
    return 1


def _dedupe_strs(seq: list[str]) -> list[str]:
    seen: set[str] = set()
    out: list[str] = []
    for x in seq:
        if not x or x in seen:
            continue
        seen.add(x)
        out.append(x)
    return out


def _is_safe_zip_member(member_name: str) -> bool:
    path = PurePosixPath(member_name)
    if path.is_absolute():
        return False
    for part in path.parts:
        if part in {"", ".", ".."}:
            return False
    return True


def _validate_zip_blob(path: str, blob: bytes) -> tuple[list[str], list[str]]:
    """Return (hard errors, manual-review notes). Manual notes disable auto-merge but exit 0."""
    errors: list[str] = []
    manual: list[str] = []
    try:
        archive = zipfile.ZipFile(io.BytesIO(blob))
    except zipfile.BadZipFile:
        return [f"{path} is not a valid zip archive."], []

    with archive:
        names = [n for n in archive.namelist() if n and not n.endswith("/")]
        if not names:
            return [f"{path} contains no files."], []

        for name in names:
            if not _is_safe_zip_member(name):
                errors.append(f"{path} contains unsafe entry path: {name}")
                continue
            if _is_blocked_file(name):
                errors.append(f"{path} contains blocked file type: {name}")

        if errors:
            return errors, []

        names_t = ztu.filter_zip_names_for_theme_logic(names)
        bundle_inner = ztu.root_theme_bundle_zip_entries(names_t)
        if bundle_inner is not None:
            errs: list[str] = []
            mans: list[str] = []
            for inner in bundle_inner:
                try:
                    ib = archive.read(inner)
                except KeyError:
                    errs.append(f"{path} missing inner member {inner!r}.")
                    continue
                sub_e, sub_m = _validate_zip_blob(PurePosixPath(inner).name, ib)
                errs.extend(sub_e)
                mans.extend(sub_m)
            return errs, mans

        theme_keys = ztu.zip_theme_keys(names_t)
        zip_stem = PurePosixPath(path).stem
        theme_keys = ztu.collapse_redundant_root_theme_key(names_t, theme_keys, zip_stem)
        theme_keys = ztu.drop_variant_keys_under_parent_theme(theme_keys)
        theme_keys = ztu.drop_asset_subfolder_theme_keys(
            theme_keys, ztu.load_configs_by_theme_key(theme_keys, archive.read)
        )
        if not theme_keys:
            return [
                f"{path} must contain at least one config.json (at zip root or under a theme subfolder)."
            ], []

        errors.extend(ztu.zip_inner_folder_collision_errors(theme_keys, zip_stem, zip_label=path))
        if errors:
            return errors, []

        # Stray markup is stripped when zips extract on main; listing it here used to flip
        # THEME_PR_AUTO_MERGE_ALLOWED=0 despite harmless extra `.html`/`.htm` blobs in archives.

        for key in theme_keys:
            config_entry = "config.json" if key == "." else f"{key}/config.json"
            try:
                config_raw = archive.read(config_entry).decode("utf-8")
                config = json.loads(config_raw)
            except KeyError:
                errors.append(f"{path} missing {config_entry}.")
                continue
            except json.JSONDecodeError as exc:
                errors.append(f"{path} has invalid JSON in {config_entry}: {exc}")
                continue
            except UnicodeDecodeError:
                errors.append(f"{path} has non-utf8 config in {config_entry}.")
                continue

            if not isinstance(config, dict):
                errors.append(f"{path} {config_entry} must be a JSON object.")
                continue

            if not ztu.zip_has_image_file(names_t, key, theme_keys=theme_keys):
                scope = "zip root" if key == "." else f"{key}/"
                errors.append(f"{path} {scope} must include at least one image file.")
            if not _config_has_image_refs(config):
                errors.append(f"{path} {config_entry} must reference at least one image asset.")

    return errors, manual


METADATA_LISTING_KEYS = frozenset(
    {"name", "author", "authorUrl", "description", "externalDownloadUrl", "sortName", "searchText"}
)

# Y2 added a file manager icon to the home screen. An update to an existing theme
# that changes nothing except the file manager artwork (homePageConfig.fileManager,
# plus harmless Studio timestamps / preview screenshot / white status text
# normalization) is the ONLY existing-theme update allowed to auto-merge.
FILE_MANAGER_CONFIG_KEYS = frozenset({"homePageConfig.fileManager"})
FILE_MANAGER_HARMLESS_CONFIG_KEYS = frozenset(
    {"theme_info.submittedAt", "theme_info.updatedAt"}
)
FILE_MANAGER_IMAGE_EXTS = frozenset({".png", ".jpg", ".jpeg", ".webp", ".gif", ".bmp"})
_CLONE_IGNORED_FILENAMES = frozenset({"screenshot_preview.jpg", "transparent.png"})


def _git_blob_sha1(data: bytes) -> str:
    """Compute the exact Git blob SHA-1 hash for raw file bytes."""
    header = f"blob {len(data)}\0".encode("utf-8")
    return hashlib.sha1(header + data).hexdigest()


def _is_placeholder_filename(name: str) -> bool:
    leaf = PurePosixPath(str(name or "").replace("\\", "/")).name.lower()
    return leaf == "transparent.png"


def _is_ignored_clone_image(rel_path: str) -> bool:
    leaf = PurePosixPath(str(rel_path or "").replace("\\", "/")).name.lower()
    if not leaf or leaf in _CLONE_IGNORED_FILENAMES:
        return True
    if ".preview." in leaf:
        return True
    return False


def _flat_config_values(value: Any, prefix: str = "", out: dict[str, Any] | None = None) -> dict[str, Any]:
    """Flatten a config into dotted leaf paths so two revisions compare key by key."""
    if out is None:
        out = {}
    if isinstance(value, dict):
        for key, child in value.items():
            _flat_config_values(child, f"{prefix}.{key}" if prefix else str(key), out)
    elif isinstance(value, list):
        out[prefix] = json.dumps(value, sort_keys=True, ensure_ascii=False)
    else:
        out[prefix] = value
    return out


def _norm_rel_asset_path(value: Any) -> str:
    if not isinstance(value, str):
        return ""
    s = value.strip().replace("\\", "/")
    while s.startswith("./") or s.startswith("/"):
        s = s[2:] if s.startswith("./") else s[1:]
    return s


def _git_folder_blob_hashes(base_sha: str, folder: str) -> dict[str, str]:
    """Return {relpath_lower: git_blob_sha1} for all files inside base_sha:<folder>."""
    res = _run("git", "ls-tree", "-r", base_sha, "--", folder, check=False)
    if res.returncode != 0:
        return {}
    prefix = folder.rstrip("/") + "/"
    out: dict[str, str] = {}
    for line in res.stdout.splitlines():
        if "\t" not in line:
            continue
        meta, path = line.split("\t", 1)
        parts = meta.split()
        if len(parts) < 3 or parts[1] != "blob":
            continue
        if not path.startswith(prefix):
            continue
        rel = path[len(prefix) :].replace("\\", "/").lower()
        out[rel] = parts[2]
    return out


def _config_diff_is_file_manager_only(
    base_cfg: dict[str, Any], pr_cfg: dict[str, Any]
) -> tuple[bool, str]:
    """Return (True, new_file_manager_relpath) iff pr_cfg changes strictly homePageConfig.fileManager.

    Harmless Studio normalizations permitted alongside a fileManager change:
    - theme_info.submittedAt / theme_info.updatedAt
    - statusConfig.statusTextColor normalized to '#ffffff'
    - omitting/empty-string equivalence on optional metadata fields
    - backfilling an absent slot with 'transparent.png' (or removing a redundant 'transparent.png')
    Listing metadata (title, author, authorUrl, description, externalDownloadUrl) and
    all other asset/color slots MUST remain unchanged.
    """
    base_flat = _flat_config_values(base_cfg)
    pr_flat = _flat_config_values(pr_cfg)
    fm_new = _norm_rel_asset_path(pr_flat.get("homePageConfig.fileManager"))
    if not fm_new or _is_placeholder_filename(fm_new):
        return False, ""
    if PurePosixPath(fm_new).suffix.lower() not in FILE_MANAGER_IMAGE_EXTS:
        return False, ""
    for key in set(base_flat) | set(pr_flat):
        bv = base_flat.get(key)
        pv = pr_flat.get(key)
        if bv == pv:
            continue
        # Treat absent vs empty string as equivalent on optional string fields.
        if (bv is None or bv == "") and (pv is None or pv == ""):
            continue
        if key in FILE_MANAGER_CONFIG_KEYS:
            continue
        if key in FILE_MANAGER_HARMLESS_CONFIG_KEYS:
            continue
        if (
            key == "statusConfig.statusTextColor"
            and isinstance(pv, str)
            and pv.strip().lower() == "#ffffff"
        ):
            continue
        # Studio fills missing optional slots with transparent.png (or normalizes away blank slots).
        if (bv is None or bv == "" or _is_placeholder_filename(str(bv))) and (
            pv is None or pv == "" or _is_placeholder_filename(str(pv))
        ):
            continue
        return False, ""
    return True, fm_new


def _is_direct_file_manager_only_update(
    parsed: list[tuple[str, str]], base_sha: str, pr_ref: str
) -> bool:
    """Direct-file PR inside one existing theme folder touching only homePageConfig.fileManager."""
    if not parsed:
        return False
    folders: set[str] = set()
    config_path = ""
    non_config_rel_paths: list[str] = []
    for status, path in parsed:
        if status not in {"M", "A"}:
            return False
        parts = path.split("/")
        if len(parts) < 2:
            return False
        folder = parts[0]
        rel = "/".join(parts[1:])
        composite = f"{THEMES_PREFIX}{folder}" if THEMES_PREFIX else folder
        if not _theme_folder_has_config_on_base(base_sha, composite):
            return False
        folders.add(folder)
        if rel.lower() == "config.json":
            config_path = path
        else:
            non_config_rel_paths.append(rel)
    if len(folders) != 1 or not config_path:
        return False
    folder = next(iter(folders))
    try:
        base_cfg = json.loads(_git_blob_text(f"{base_sha}:{config_path}"))
        pr_cfg = json.loads(_git_blob_text(f"{pr_ref}:{config_path}"))
    except (subprocess.CalledProcessError, json.JSONDecodeError):
        return False
    if not isinstance(base_cfg, dict) or not isinstance(pr_cfg, dict):
        return False
    ok, fm_rel = _config_diff_is_file_manager_only(base_cfg, pr_cfg)
    if not ok or not fm_rel:
        return False
    fm_low = fm_rel.lower()
    allowed_non_cfg = {fm_low, "screenshot_preview.jpg", "transparent.png"}
    saw_fm_file = False
    for rel in non_config_rel_paths:
        rel_low = rel.replace("\\", "/").lower()
        if rel_low not in allowed_non_cfg:
            return False
        if rel_low == fm_low:
            saw_fm_file = True
    # Confirm the referenced fileManager image actually exists in PR head and changed vs base.
    try:
        fm_pr_bytes = _git_blob_bytes(f"{pr_ref}:{folder}/{fm_rel}")
    except subprocess.CalledProcessError:
        return False
    if not fm_pr_bytes:
        return False
    base_fm_rel = _norm_rel_asset_path(_flat_config_values(base_cfg).get("homePageConfig.fileManager"))
    if base_fm_rel.lower() == fm_low and not saw_fm_file:
        return False
    if saw_fm_file:
        base_hashes = _git_folder_blob_hashes(base_sha, folder)
        if base_hashes.get(fm_low) == _git_blob_sha1(fm_pr_bytes) and base_fm_rel.lower() == fm_low:
            return False
    return True


def _extract_single_zip_theme_files(blob: bytes, zip_stem: str) -> tuple[str, dict[str, Any], dict[str, bytes]] | None:
    """Return (dest_folder, config_dict, {relpath: bytes}) if ZIP contains exactly one theme."""
    try:
        archive = zipfile.ZipFile(io.BytesIO(blob))
    except zipfile.BadZipFile:
        return None
    with archive:
        names = [n for n in archive.namelist() if n and not n.endswith("/")]
        names_t = ztu.filter_zip_names_for_theme_logic(names)
        bundle = ztu.root_theme_bundle_zip_entries(names_t)
        if bundle is not None:
            if len(bundle) != 1:
                return None
            try:
                ib = archive.read(bundle[0])
            except KeyError:
                return None
            return _extract_single_zip_theme_files(ib, PurePosixPath(bundle[0]).stem)
        theme_keys = ztu.zip_theme_keys(names_t)
        theme_keys = ztu.collapse_redundant_root_theme_key(names_t, theme_keys, zip_stem)
        theme_keys = ztu.drop_variant_keys_under_parent_theme(theme_keys)
        theme_keys = ztu.drop_asset_subfolder_theme_keys(
            theme_keys, ztu.load_configs_by_theme_key(theme_keys, archive.read)
        )
        if len(theme_keys) != 1:
            return None
        key = theme_keys[0]
        dest = ztu.inner_folder_names_for_zip(theme_keys, zip_stem)[0]
        prefix = "" if key == "." else f"{key}/"
        files: dict[str, bytes] = {}
        for name in names_t:
            if prefix and not name.startswith(prefix):
                continue
            rel = name[len(prefix) :] if prefix else name
            if not rel or rel.endswith("/"):
                continue
            try:
                files[rel] = archive.read(name)
            except KeyError:
                continue
        cfg_bytes = files.get("config.json")
        if not cfg_bytes:
            return None
        try:
            cfg = json.loads(cfg_bytes.decode("utf-8"))
        except (UnicodeDecodeError, json.JSONDecodeError):
            return None
        if not isinstance(cfg, dict):
            return None
        return dest, cfg, files


def _is_zip_file_manager_only_update(
    parsed: list[tuple[str, str]], base_sha: str, pr_ref: str
) -> bool:
    """Root .zip (+ optional .zip.meta.json) PR targeting one existing folder changing ONLY fileManager."""
    if not parsed or any(status != "A" for status, _ in parsed):
        return False
    zips = [p for _, p in parsed if _is_zip_file(p) and "/" not in p]
    if len(zips) != 1:
        return False
    zip_path = zips[0]
    for _, p in parsed:
        if p == zip_path:
            continue
        if p == f"{zip_path}.meta.json":
            continue
        return False
    try:
        blob = _git_blob_bytes(f"{pr_ref}:{zip_path}")
    except subprocess.CalledProcessError:
        return False
    zip_errs, _ = _validate_zip_blob(zip_path, blob)
    if zip_errs:
        return False
    extracted = _extract_single_zip_theme_files(blob, PurePosixPath(zip_path).stem)
    if not extracted:
        return False
    dest_folder, pr_cfg, zip_files = extracted
    # Match exact existing folder on base (case-insensitive via catalog or direct tree).
    target_folder = ""
    if _theme_folder_has_config_on_base(base_sha, dest_folder):
        target_folder = dest_folder
    else:
        logical = logical_theme_slug(dest_folder)
        for root_name in _git_ls_root_filenames(base_sha):
            if logical_theme_slug(root_name) == logical and _theme_folder_has_config_on_base(
                base_sha, root_name
            ):
                target_folder = root_name
                break
    if not target_folder:
        return False
    try:
        base_cfg = json.loads(_git_blob_text(f"{base_sha}:{target_folder}/config.json"))
    except (subprocess.CalledProcessError, json.JSONDecodeError):
        return False
    if not isinstance(base_cfg, dict):
        return False
    ok, fm_rel = _config_diff_is_file_manager_only(base_cfg, pr_cfg)
    if not ok or not fm_rel:
        return False
    fm_low = fm_rel.lower()
    base_hashes = _git_folder_blob_hashes(base_sha, target_folder)
    if not base_hashes:
        return False
    fm_bytes: bytes | None = None
    ignored_zip_files = {"config.json", "screenshot_preview.jpg", "transparent.png", "index.html"}
    for rel, data in zip_files.items():
        rel_low = rel.replace("\\", "/").lower()
        if rel_low in ignored_zip_files:
            continue
        if rel_low == fm_low:
            fm_bytes = data
            continue
        # Every other file in the ZIP must match base_sha byte-for-byte.
        base_sha1 = base_hashes.get(rel_low)
        if not base_sha1 or base_sha1 != _git_blob_sha1(data):
            return False
    if not fm_bytes:
        return False
    base_fm_rel = _norm_rel_asset_path(_flat_config_values(base_cfg).get("homePageConfig.fileManager"))
    if base_fm_rel.lower() == fm_low and base_hashes.get(fm_low) == _git_blob_sha1(fm_bytes):
        return False
    return True


def _is_file_manager_only_update(
    parsed: list[tuple[str, str]], base_sha: str, pr_ref: str
) -> bool:
    """True when a PR (direct files OR root Studio ZIP) changes ONLY an existing theme's fileManager icon."""
    return _is_direct_file_manager_only_update(
        parsed, base_sha, pr_ref
    ) or _is_zip_file_manager_only_update(parsed, base_sha, pr_ref)


def _load_base_theme_image_blob_sets(base_sha: str) -> dict[str, frozenset[str]]:
    """Build {folder: frozenset(git_blob_sha1)} for non-placeholder images across all base themes."""
    res = _run("git", "ls-tree", "-r", base_sha, check=False)
    if res.returncode != 0:
        return {}
    by_folder: dict[str, set[str]] = {}
    has_config: set[str] = set()
    for line in res.stdout.splitlines():
        if "\t" not in line:
            continue
        meta, path = line.split("\t", 1)
        parts = meta.split()
        if len(parts) < 3 or parts[1] != "blob":
            continue
        if "/" not in path:
            continue
        folder, rel = path.split("/", 1)
        if folder.startswith(".") or folder in RESERVED_ROOT_SEGMENTS:
            continue
        if rel.lower() == "config.json":
            has_config.add(folder)
            continue
        if rel.lower().startswith("variants/"):
            continue
        if _looks_like_image(rel) and not _is_ignored_clone_image(rel):
            by_folder.setdefault(folder, set()).add(parts[2])
    return {
        f: frozenset(hashes)
        for f, hashes in by_folder.items()
        if f in has_config and hashes
    }


def _find_unchanged_clone_folder(
    incoming_image_hashes: set[str],
    base_theme_image_sets: dict[str, frozenset[str]],
    *,
    ignore_logical: str = "",
) -> str:
    """Return an existing theme folder name if every incoming image is byte-identical to that theme."""
    if not incoming_image_hashes or not base_theme_image_sets:
        return ""
    for folder, existing_hashes in base_theme_image_sets.items():
        if ignore_logical and logical_theme_slug(folder) == ignore_logical:
            continue
        if incoming_image_hashes <= existing_hashes:
            return folder
    return ""


def _load_themes_json_themes(rev: str) -> list[Any]:
    try:
        raw = _git_blob_text(f"{rev}:themes.json")
        data = json.loads(raw)
    except (subprocess.CalledProcessError, json.JSONDecodeError):
        return []
    themes = data.get("themes") if isinstance(data, dict) else None
    return themes if isinstance(themes, list) else []


def _theme_rows_by_folder(themes: list[Any]) -> dict[str, dict[str, Any]]:
    out: dict[str, dict[str, Any]] = {}
    for e in themes:
        if not isinstance(e, dict):
            continue
        f = e.get("folder")
        if isinstance(f, str) and f.strip():
            out[f.strip()] = dict(e)
    return out


def _themes_json_metadata_allowed(
    base_map: dict[str, dict[str, Any]],
    pr_map: dict[str, dict[str, Any]],
) -> tuple[bool, str]:
    if set(base_map) != set(pr_map):
        return False, "themes.json folder keys must not change for metadata-only PRs."
    for folder, be in base_map.items():
        pe = pr_map[folder]
        for k, pv in pe.items():
            if k not in be or be[k] != pv:
                if k not in METADATA_LISTING_KEYS:
                    return False, (
                        f"themes.json entry {folder!r} may only change keys "
                        f"{sorted(METADATA_LISTING_KEYS)} on metadata-only PRs."
                    )
    return True, ""


def _validate_metadata_only_pr(
    base_sha: str,
    pr_ref: str,
    parsed: list[tuple[str, str]],
    *,
    catalog_title_rows: list[dict[str, Any]],
) -> list[str]:
    errors: list[str] = []
    paths = [p for _, p in parsed]
    theme_config_paths: list[str] = []
    for p in paths:
        if p == "themes.json":
            continue
        parts = p.split("/")
        if len(parts) != 2 or parts[1].lower() != "config.json":
            errors.append(
                "Metadata-only auto-merge only supports themes.json and paths of the form "
                f"ThemeName/config.json (got {p!r})."
            )
            return errors
        folder = parts[0]
        composite = f"{THEMES_PREFIX}{folder}" if THEMES_PREFIX else folder
        if folder.startswith(".") or folder in RESERVED_ROOT_SEGMENTS:
            errors.append(f"Metadata path not allowed: {p!r}")
            return errors
        if not _folder_exists_in_base(base_sha, composite):
            errors.append(f"`{p}` is not an existing theme folder on the base branch.")
            return errors
        theme_config_paths.append(p)

    if not theme_config_paths and "themes.json" not in paths:
        errors.append("Metadata-only PR must include themes.json and/or one ThemeName/config.json.")
        return errors

    folders = {p.split("/")[0] for p in theme_config_paths}
    max_folders = int(os.environ.get("THEMES_METADATA_AUTO_MERGE_MAX_FOLDERS", "20"))
    if max_folders > 0 and len(folders) > max_folders:
        errors.append(
            f"Metadata-only auto-merge allows at most {max_folders} theme folder(s) per PR "
            f"(got {len(folders)}). Split the change or raise THEMES_METADATA_AUTO_MERGE_MAX_FOLDERS."
        )
        return errors

    if "themes.json" in paths:
        base_map = _theme_rows_by_folder(_load_themes_json_themes(base_sha))
        pr_map = _theme_rows_by_folder(_load_themes_json_themes(pr_ref))
        ok, msg = _themes_json_metadata_allowed(base_map, pr_map)
        if not ok:
            errors.append(msg)

    for p in theme_config_paths:
        folder = p.split("/")[0]
        try:
            raw = _git_blob_text(f"{pr_ref}:{p}")
            config = json.loads(raw)
        except json.JSONDecodeError as exc:
            errors.append(f"{p} is invalid JSON: {exc}")
            continue
        except subprocess.CalledProcessError:
            errors.append(f"Unable to read {p} from PR head.")
            continue
        if not isinstance(config, dict):
            errors.append(f"{p} must be a JSON object.")
            continue
        if not _config_has_image_refs(config):
            errors.append(f"{p} must reference at least one image asset after edits.")
            continue
        errors.extend(
            _title_impersonation_errors(
                inner_folder=folder,
                config=config,
                meta={},
                catalog_title_rows=catalog_title_rows,
                context=f"Metadata PR {p}",
            )
        )

    return errors


def main() -> int:
    if len(sys.argv) != 3:
        print("Usage: validate_theme_pr.py <base_sha> <pr_ref>")
        return 2

    base_sha = sys.argv[1]
    pr_ref = sys.argv[2]

    base_catalog_folders, _base_catalog_names = _load_themes_catalog(base_sha)
    catalog_identity_rows = _load_catalog_identity_rows(base_sha)
    catalog_title_rows = _load_catalog_title_rows(base_sha)
    pending_logical_slugs = _pending_logical_slugs_from_root_zips(base_sha)
    base_theme_image_sets = _load_base_theme_image_blob_sets(base_sha)

    # Compare PR head against the current base tree directly (2-dot),
    # which avoids stale-branch false positives for changes already on base.
    diff = _run("git", "diff", "--name-status", "--no-renames", f"{base_sha}...{pr_ref}")
    rows = [line for line in diff.stdout.splitlines() if line.strip()]
    if not rows:
        return _fail(["PR has no file changes."])

    errors: list[str] = []
    manual_review_notes: list[str] = []
    parsed: list[tuple[str, str]] = []
    for row in rows:
        parts = row.split("\t", 1)
        if len(parts) != 2:
            errors.append(f"Malformed diff row: {row}")
            continue
        parsed.append((parts[0].strip(), parts[1].strip()))

    if errors:
        return _fail(errors)

    # One narrow exception, checked before the metadata and mixed-diff rules: an
    # existing theme gaining the file manager icon (Y2 support) is the author's
    # own maintenance work and touches no listing details.
    try:
        fm_only = _is_file_manager_only_update(parsed, base_sha, pr_ref)
    except Exception as exc:  # never let a detector bug auto-merge anything
        print(f"THEME_FILE_MANAGER_CHECK_SKIPPED: {exc}")
        fm_only = False
    if fm_only:
        print(
            "File-manager-only update for an existing theme: the PR adds or refreshes "
            "the Y2 file manager artwork and changes no other theme asset or listing detail."
        )
        print("THEME_PR_AUTO_MERGE_ALLOWED=1")
        return 0

    # A second submit while the first zip still waits on the base branch shows up as a
    # modified zip. Merging could clobber someone else's pending upload, so ask a human.
    if all("/" not in p and p.lower().endswith((".zip", ".zip.meta.json")) for _, p in parsed) and any(
        s == "M" for s, _ in parsed
    ):
        print("THEME_PR_AUTO_MERGE_ALLOWED=0")
        print(f"THEME_PR_MANUAL_REVIEW: {_update_review_note('Resubmitted zip', parsed[0][1])}")
        return 0

    if parsed and all(s == "M" for s, _ in parsed):
        meta_errs = _validate_metadata_only_pr(
            base_sha, pr_ref, parsed, catalog_title_rows=catalog_title_rows
        )
        if meta_errs:
            return _fail(meta_errs)
        print(
            "Metadata-only validation passed for "
            f"{sum(1 for _, p in parsed if p.endswith('/config.json'))} config.json update(s) "
            f"and themes.json={'yes' if any(p == 'themes.json' for _, p in parsed) else 'no'}."
        )
        # Details changes are valid, but they are also the cheapest way to hijack
        # a listing: a new name or author with unchanged artwork needs a human.
        print("THEME_PR_AUTO_MERGE_ALLOWED=0")
        print(
            "THEME_PR_MANUAL_REVIEW: Gallery details and config metadata never merge "
            "automatically; a maintainer checks the new name, author and description first."
        )
        return 0

    if any(s != "A" for s, _ in parsed):
        return _fail(
            [
                "Auto-merge supports only (a) all-new files from the gallery ZIP uploader, "
                "or (b) metadata-only PRs where every change is `M` (modified) on themes.json "
                "and/or exactly one ThemeName/config.json — no mixed add/edit/delete."
            ]
        )

    root_added_zips: set[str] = set()
    for status, path in parsed:
        if status != "A":
            continue
        if THEMES_PREFIX and not path.startswith(THEMES_PREFIX):
            continue
        rel = path[len(THEMES_PREFIX) :] if THEMES_PREFIX else path
        if _is_zip_file(path) and "/" not in rel:
            root_added_zips.add(path)

    folder_state: dict[str, dict[str, Any]] = {}
    zip_paths: list[str] = []
    existing_folder_blocked: set[str] = set()
    for row in parsed:
        status, path = row

        if status != "A":
            errors.append(f"Only added files are allowed. Found {status} on {path}.")
            continue

        if THEMES_PREFIX:
            if not path.startswith(THEMES_PREFIX):
                errors.append(f"Changes must be under {THEMES_PREFIX}: {path}")
                continue

        if _is_zip_file(path):
            rel_zip = path[len(THEMES_PREFIX) :] if THEMES_PREFIX else path
            if "/" in rel_zip:
                errors.append(
                    f"Zip submissions must be at repository root (single path segment): {path}"
                )
                continue
            zip_paths.append(path)
            continue

        rest = path[len(THEMES_PREFIX) :] if THEMES_PREFIX else path
        if "/" not in rest:
            lower = rest.lower()
            if lower.endswith(".zip.meta.json"):
                zip_peer = path[: -len(".meta.json")]
                if zip_peer in root_added_zips:
                    continue
                errors.append(
                    f"Upload metadata sidecar {path!r} must accompany the same PR's zip "
                    f"(expected paired zip {zip_peer!r})."
                )
                continue
            if lower == "config.json":
                errors.append(
                    "Root-level config.json is not a valid theme submission. "
                    "Use ThemeName/config.json inside a new folder, or submit a .zip from the gallery uploader."
                )
                continue
            if _is_blocked_file(rest):
                errors.append(f"Blocked file type at repository root: {path!r}")
                continue
            # Ignore other stray single-segment additions (e.g. OS metadata next to a root zip).
            continue

        theme_name, rel_path = rest.split("/", 1)
        if theme_name.startswith(".") or theme_name in RESERVED_ROOT_SEGMENTS:
            errors.append(f"Changes under {theme_name}/ are not allowed for auto-merge.")
            continue

        composite = f"{THEMES_PREFIX}{theme_name}" if THEMES_PREFIX else theme_name
        if _folder_exists_in_base(base_sha, composite):
            # Additive files under existing folder allowed automatically on a trust basis
            pass

        state = folder_state.setdefault(composite, {"has_config": False, "image_files": [], "paths": []})
        state["paths"].append(rel_path)
        name = Path(rel_path).name
        if name == "config.json":
            state["has_config"] = True
        elif _is_blocked_file(name):
            errors.append(f"Blocked file type in {composite}/: {rel_path}")
        elif _looks_like_image(name):
            state["image_files"].append(rel_path)

    if errors:
        return _fail(errors)

    if not folder_state and not zip_paths:
        return _fail(["PR must include new theme folders and/or zip submissions."])

    seen_pr_logical: set[str] = set()
    for composite, state in folder_state.items():
        if not state["has_config"]:
            errors.append(f"{composite}/ is missing config.json.")
            continue
        if not state["image_files"]:
            errors.append(f"{composite}/ must include at least one image file.")
            continue

        try:
            config_raw = _git_blob_text(f"{pr_ref}:{composite}/config.json")
            config = json.loads(config_raw)
        except json.JSONDecodeError as exc:
            errors.append(f"{composite}/config.json is invalid JSON: {exc}")
            continue
        except subprocess.CalledProcessError:
            errors.append(f"Unable to read {composite}/config.json from PR ref.")
            continue

        if not isinstance(config, dict):
            errors.append(f"{composite}/config.json must be a JSON object.")
            continue

        if not _config_has_image_refs(config):
            errors.append(f"{composite}/config.json must reference at least one image asset.")
            continue

        errors.extend(
            _catalog_collisions(
                base_catalog_folders,
                folder=composite,
                config=config,
            )
        )
        errors.extend(
            _title_impersonation_errors(
                inner_folder=composite,
                config=config,
                meta={},
                catalog_title_rows=catalog_title_rows,
                context=f"Added folder {composite}",
            )
        )
        id_errs, id_manual = _identity_policy_assess(
            base_sha=base_sha,
            inner_folder=composite,
            config=config,
            meta={},
            catalog_rows=catalog_identity_rows,
            pending_logical_slugs=pending_logical_slugs,
            context=f"Added folder {composite}",
        )
        errors.extend(id_errs)
        manual_review_notes.extend(id_manual)
        if not id_errs and not id_manual:
            folder_img_hashes: set[str] = set()
            for rel_img in state["image_files"]:
                if _is_ignored_clone_image(rel_img):
                    continue
                try:
                    folder_img_hashes.add(_git_blob_sha1(_git_blob_bytes(f"{pr_ref}:{composite}/{rel_img}")))
                except subprocess.CalledProcessError:
                    pass
            clone_of = _find_unchanged_clone_folder(
                folder_img_hashes,
                base_theme_image_sets,
                ignore_logical=logical_theme_slug(composite),
            )
            if clone_of:
                manual_review_notes.append(
                    f"Added folder {composite}: all image assets are byte-identical to existing "
                    f"gallery theme {clone_of!r}. Brand-new submissions must include original image changes."
                )
        logical = logical_theme_slug(composite)
        if logical in seen_pr_logical:
            errors.append(
                f"PR defines multiple added theme folders with the same logical identity: {composite!r}. "
                "Use a unique folder name (or author suffix) per theme."
            )
        else:
            seen_pr_logical.add(logical)

    seen_pr_zip_logical: set[str] = set()
    seen_pr_zip_dest: set[str] = set()
    for path in zip_paths:
        try:
            blob = _git_blob_bytes(f"{pr_ref}:{path}")
        except subprocess.CalledProcessError:
            errors.append(f"Unable to read zip {path} from PR ref.")
            continue
        zip_errs, zip_manual = _validate_zip_blob(path, blob)
        errors.extend(zip_errs)
        manual_review_notes.extend(zip_manual)
        if not zip_errs:
            meta = _read_upload_meta_pr(pr_ref, path)
            stem = PurePosixPath(path).stem
            for inner in _inner_themes_from_zip_blob(blob, zip_stem=stem):
                logical = inner["logical"]
                folder_low = str(inner["folder"]).strip().lower()
                if logical in seen_pr_zip_logical:
                    errors.append(
                        f"ZIP {path}: duplicate logical theme identity in this PR ({inner['folder']!r}). "
                        "Only one ZIP theme per logical name can auto-merge at a time."
                    )
                else:
                    seen_pr_zip_logical.add(logical)
                if folder_low in seen_pr_zip_dest:
                    errors.append(
                        f"ZIP {path}: duplicate extracted folder destination in this PR ({inner['folder']!r}). "
                        "Ensure each ZIP theme extracts to a unique folder."
                    )
                else:
                    seen_pr_zip_dest.add(folder_low)
                if logical in seen_pr_logical:
                    errors.append(
                        f"ZIP {path}: theme {inner['folder']!r} conflicts with another added theme in this PR "
                        "(same logical identity after normalization)."
                    )
                else:
                    seen_pr_logical.add(logical)
                id_errs, id_manual = _identity_policy_assess(
                    base_sha=base_sha,
                    inner_folder=inner["folder"],
                    config=inner["config"],
                    meta=meta,
                    catalog_rows=catalog_identity_rows,
                    pending_logical_slugs=pending_logical_slugs,
                    context=f"ZIP {path}",
                )
                errors.extend(id_errs)
                manual_review_notes.extend(id_manual)
                if not id_errs and not id_manual:
                    single_zip = _extract_single_zip_theme_files(blob, stem)
                    if single_zip and logical_theme_slug(single_zip[0]) == logical:
                        zip_img_hashes = {
                            _git_blob_sha1(data)
                            for rel_f, data in single_zip[2].items()
                            if _looks_like_image(rel_f) and not _is_ignored_clone_image(rel_f)
                        }
                        clone_of = _find_unchanged_clone_folder(
                            zip_img_hashes,
                            base_theme_image_sets,
                            ignore_logical=logical,
                        )
                        if clone_of:
                            manual_review_notes.append(
                                f"ZIP {path}: all image assets in {inner['folder']!r} are byte-identical "
                                f"to existing gallery theme {clone_of!r}. Brand-new submissions must include "
                                "original image changes."
                            )
                        # Same name, different author: fine for original work, but a copy with
                        # the credit swapped must not publish itself.
                        for folder, live in base_theme_image_sets.items():
                            if (
                                logical_theme_slug(folder) == logical
                                and 2 * len(zip_img_hashes & live) > len(zip_img_hashes)
                            ):
                                manual_review_notes.append(
                                    f"ZIP {path}: most images match {folder!r}, which is credited to "
                                    "another author. Check that this is not a re-credited copy."
                                )
            errors.extend(
                _zip_title_impersonation_scan(
                    blob,
                    meta,
                    catalog_title_rows,
                    path,
                )
            )

    if errors:
        return _fail(errors)

    manual_review_notes = _dedupe_strs(manual_review_notes)
    auto_merge_ok = len(manual_review_notes) == 0
    gallery_visibility_notes: list[str] = []
    for composite, state in folder_state.items():
        if not state.get("has_config"):
            continue
        try:
            config_raw = _git_blob_text(f"{pr_ref}:{composite}/config.json")
            config = json.loads(config_raw)
        except Exception:
            continue
        if isinstance(config, dict):
            note = _gallery_visibility_note(config, {}, f"Added folder {composite}")
            if note:
                gallery_visibility_notes.append(note)
    for path in zip_paths:
        try:
            blob = _git_blob_bytes(f"{pr_ref}:{path}")
            meta = _read_upload_meta_pr(pr_ref, path)
            stem = PurePosixPath(path).stem
            for inner in _inner_themes_from_zip_blob(blob, zip_stem=stem):
                note = _gallery_visibility_note(inner.get("config"), meta, f"ZIP {path}")
                if note:
                    gallery_visibility_notes.append(note)
        except Exception:
            pass
    for note in _dedupe_strs(gallery_visibility_notes):
        print(f"THEME_GALLERY_VISIBILITY: {note}")
    print(f"THEME_PR_AUTO_MERGE_ALLOWED={'1' if auto_merge_ok else '0'}")
    for note in manual_review_notes:
        print(f"THEME_PR_MANUAL_REVIEW: {note}")

    print(
        f"Validation passed for {len(folder_state)} new theme folder(s)"
        f" and {len(zip_paths)} zip submission(s)."
        + (" Automatic merge is allowed." if auto_merge_ok else " Maintainer review is required before merge.")
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

