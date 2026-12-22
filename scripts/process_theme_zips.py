#!/usr/bin/env python3
"""Extract valid theme folders from submitted zip files.

Scans the repository for .zip files, validates archive safety, then extracts
each theme folder (identified by folder-local config.json) into the repository
root (this script's REPO_ROOT). Root-level ``config.json`` themes may keep
images in subfolders that are not another theme's directory (same rule as
``validate_theme_pr.py``).
Dangerous file types are blocked during zip scan. ``.htm`` and stray ``.html`` are
skipped on extract. Allowed ``index.html`` shells (theme root or under
``Variants/<look>/...`` including ``Variants/<look>/index.html``) are written; other markup is dropped.
If an incoming zip identity matches an existing catalog/config identity (author +
title), extraction overwrites that existing theme folder in place; otherwise new
destination folders must still be unique. Finder-style duplicate copies of the
same author and title inside one archive (a second folder named like
``Theme 2`` / ``Theme copy``) are skipped so the archive still ingests.
Successfully processed zip files are removed.

Rejected archives are deleted from the working tree. The process still exits 0
after that deletion so Theme ingest can commit the removal. Exiting non-zero
before the commit left the bad zip on ``main`` and blocked every later upload.
"""

from __future__ import annotations

import io
import json
import os
import re
import shutil
import tempfile
from datetime import datetime, timezone
from pathlib import Path, PurePosixPath
from typing import Any
import zipfile

import zip_theme_utils as ztu

from backfill_legacy_os_keys import fill_theme_folder


_GIT_ROOT = Path(__file__).resolve().parents[1]
REPO_ROOT = _GIT_ROOT
ZIP_EXTENSION = ".zip"
EXCLUDED_SCAN_DIRS = {".git", ".github", "scripts", "assets", "functions", ".vscode", "themes", "i18n", "dist", "_site", "node_modules"}


def retired_theme_folders() -> dict[str, str]:
    """Folders removed as re-upload duplicates. Values are the folder that replaced them."""
    path = Path(__file__).resolve().parent / "retired_theme_folders.json"
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return {}
    if not isinstance(data, dict):
        return {}
    return {str(key): str(value) for key, value in data.items() if str(key).strip()}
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


def _normalize_space(value: str) -> str:
    return " ".join(str(value or "").strip().split())


def _normalize_author(value: str) -> str:
    text = _normalize_space(value).lower()
    if text.startswith("u/"):
        text = text[2:].strip()
    return text


def _normalize_title(value: str) -> str:
    return _normalize_space(value).lower()


def _title_identity_candidates(value: str) -> set[str]:
    base = _normalize_title(value)
    if not base:
        return set()
    out = {base}
    if re.search(r"\s+theme$", base) and not base.startswith("theme "):
        out.add(re.sub(r"\s+theme$", "", base).strip())
    return {item for item in out if item}


def _slug_token(value: str) -> str:
    text = str(value or "").strip()
    text = re.sub(r"^u/", "", text, flags=re.I)
    text = re.sub(r"[^a-zA-Z0-9._-]+", "_", text).strip("_")[:120]
    text = text.replace("_", "-").lower()
    text = re.sub(r"[^a-z0-9-]+", "-", text)
    text = re.sub(r"-+", "-", text).strip("-")
    return text[:40]


def _is_dark_mode_folder_name(folder_name: str) -> bool:
    return bool(re.search(r"_dark[_-]?mode$", str(folder_name or "").strip(), flags=re.I))


def _base_folder_name(folder_name: str) -> str:
    return re.sub(r"_dark[_-]?mode$", "", str(folder_name or "").strip(), flags=re.I)


def _apply_author_slug_suffix(folder_name: str, slug: str) -> str:
    folder = str(folder_name or "").strip()
    token = _slug_token(slug)
    if not folder or not token:
        return folder
    base = _base_folder_name(folder)
    if re.search(rf"[_-]{re.escape(token)}$", base, flags=re.I):
        return folder
    with_slug = f"{base}_{token}"
    return f"{with_slug}_dark-mode" if _is_dark_mode_folder_name(folder) else with_slug


_FINDER_DUPLICATE_SUFFIX_RE = re.compile(
    r"^(?P<base>.*?)(?:\s+copy(?:\s+\d+)?|\s*\(\d+\)|\s+\d+)$",
    re.IGNORECASE,
)


def _theme_key_basename(key: str) -> str:
    if key in {"", "."}:
        return ""
    return PurePosixPath(key).name


def _finder_duplicate_base(name: str) -> str | None:
    """Return the original folder name when ``name`` is a Finder/Explorer copy."""
    match = _FINDER_DUPLICATE_SUFFIX_RE.match(str(name or "").strip())
    if not match:
        return None
    base = match.group("base").rstrip()
    return base or None


def _authors_equivalent(left: str, right: str) -> bool:
    """True when both names are present and normalize to the same author."""
    a = _normalize_author(left)
    b = _normalize_author(right)
    return bool(a) and a == b


def _raw_config_author(config: dict[str, Any] | None) -> str:
    if not isinstance(config, dict):
        return ""
    for key in ("theme_info", "source_info"):
        block = config.get(key)
        if isinstance(block, dict):
            author = str(block.get("author") or "").strip()
            if author:
                return author
    return ""


def _uploader_credit(meta: dict[str, Any] | None) -> tuple[str, str]:
    """Return (display name, folder slug) from an upload sidecar. Name may be empty."""
    data = meta if isinstance(meta, dict) else {}
    name = str(data.get("uploaderName") or "").strip()
    slug = str(data.get("uploaderSlug") or "").strip()
    if not slug and name:
        slug = _slug_token(name)
    return name, slug


def separate_foreign_owner_folder(
    dest: str,
    *,
    overwrite: bool,
    owner: str,
    uploader: str,
    uploader_slug: str,
    config_author: str,
    existing_owners: dict[str, str],
    impersonates_other_author: bool = False,
) -> tuple[str, bool, bool, str, str]:
    """Keep another creator's folder and publish this upload beside it.

    Returns ``(dest, overwrite, rewrite_author, credit, reason)``.
    ``overwrite`` is true only when ``dest`` already belongs to the uploader
    (or, when the sidecar has no name, to ``config_author``).
    When the config still names the other creator, ``rewrite_author`` is true
    and ``credit`` is the uploader name, or ``Unknown`` if that name is missing.
    """
    def _owner_of(folder: str) -> str:
        if folder in existing_owners:
            return existing_owners[folder]
        for key, value in existing_owners.items():
            if key.lower() == folder.lower():
                return value
        return ""

    def _matches_steward(author: str) -> bool:
        if uploader:
            return _authors_equivalent(author, uploader)
        return _authors_equivalent(author, config_author)

    owner_name = owner or _owner_of(dest)
    if owner_name and not _matches_steward(owner_name):
        slug = (uploader_slug or _slug_token(uploader) or "unknown").strip("-") or "unknown"
        credit = uploader or "Unknown"
        rewrite = not _authors_equivalent(config_author, credit)
        base = dest
        candidate = dest
        base_name = _base_folder_name(dest)
        if not re.search(rf"[_-]{re.escape(slug)}$", base_name, flags=re.I):
            candidate = _apply_author_slug_suffix(dest, slug)
        n = 2
        while _owner_of(candidate) and not _matches_steward(_owner_of(candidate)):
            candidate = _apply_author_slug_suffix(base, f"{slug}-{n}")
            n += 1
            if n > 30:
                break
        final_owner = _owner_of(candidate)
        final_overwrite = bool(final_owner) and _matches_steward(final_owner)
        reason = (
            f"Keeping existing {dest}/ ({owner_name}) and publishing this upload at {candidate}/."
        )
        if rewrite:
            reason += f" Crediting {credit}."
        return candidate, final_overwrite, rewrite, credit, reason

    credit = uploader or config_author or "Unknown"
    rewrite = False
    reason = ""
    if impersonates_other_author and not _authors_equivalent(config_author, uploader or ""):
        credit = uploader or "Unknown"
        rewrite = True
        reason = f"Config author matched a different creator; crediting {credit}."
    return dest, overwrite, rewrite, credit, reason


def _prefer_theme_key(current: str, candidate: str) -> str:
    """Choose which same-identity theme key to keep.

    When one folder name is the other plus a duplicate suffix (`` 2``, `` copy``,
    `` (1)``), keep the unsuffixed folder. Otherwise keep the key already planned.
    """
    current_base = _theme_key_basename(current)
    candidate_base = _theme_key_basename(candidate)
    current_dup = _finder_duplicate_base(current_base)
    candidate_dup = _finder_duplicate_base(candidate_base)
    if current_dup and current_dup.lower() == candidate_base.lower():
        return candidate
    if candidate_dup and candidate_dup.lower() == current_base.lower():
        return current
    return current


def ingest_exit_code(*, rejected_remaining: int) -> int:
    """Status code for ``main``.

    A rejected archive that is still on disk must fail the run so it is not
    silently retried as a success. A rejected archive that was removed must
    *not* fail the run: Theme ingest commits only after this process exits 0.
    Failing first left the poison zip on ``main`` and blocked every later theme.
    """
    if rejected_remaining:
        return 1
    return 0


def _normalize_dark_mode_folder_suffix(value: str) -> str:
    text = str(value or "").strip()
    if not text:
        return text
    return re.sub(r"_dark[_-]?mode$", "_dark-mode", text, flags=re.I)


def _read_json(path: Path) -> dict[str, Any] | None:
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except Exception:
        return None
    return data if isinstance(data, dict) else None


def _extract_theme_identity_from_config(config: dict[str, Any] | None) -> tuple[str, set[str]]:
    if not isinstance(config, dict):
        return "", set()
    author = ""
    title = ""
    for key in ("theme_info", "source_info"):
        block = config.get(key)
        if not isinstance(block, dict):
            continue
        if not title:
            t = str(block.get("title") or "").strip()
            if t:
                title = t
        if not author:
            a = str(block.get("author") or "").strip()
            if a:
                author = a
    return _normalize_author(author), _title_identity_candidates(title)


def _extract_theme_author_for_slug(config: dict[str, Any] | None) -> str:
    if not isinstance(config, dict):
        return ""
    for key in ("theme_info", "source_info"):
        block = config.get(key)
        if not isinstance(block, dict):
            continue
        author = str(block.get("author") or "").strip()
        if author:
            return author
    return ""


def _read_folder_config_identity(folder_name: str) -> tuple[str, set[str]]:
    cfg = _read_json(REPO_ROOT / folder_name / "config.json")
    return _extract_theme_identity_from_config(cfg)


def _catalog_identity_rows() -> list[dict[str, Any]]:
    themes = _read_json(REPO_ROOT / "themes.json")
    rows: list[dict[str, Any]] = []
    if not isinstance(themes, dict):
        return rows
    items = themes.get("themes")
    if not isinstance(items, list):
        return rows
    for item in items:
        if not isinstance(item, dict):
            continue
        folder = str(item.get("folder") or "").strip()
        if not folder:
            continue
        listed_author = _normalize_author(str(item.get("author") or ""))
        listed_title_candidates = _title_identity_candidates(str(item.get("name") or ""))
        cfg_author, cfg_title_candidates = _read_folder_config_identity(folder)
        author = listed_author or cfg_author
        title_candidates = listed_title_candidates | cfg_title_candidates
        rows.append(
            {
                "folder": folder,
                "author": author,
                "title_candidates": title_candidates,
            }
        )
    return rows


def _resolve_destination_folder(
    *,
    suggested_folder: str,
    incoming_config: dict[str, Any] | None,
    catalog_rows: list[dict[str, Any]],
) -> tuple[str, bool, str]:
    incoming_author, incoming_titles = _extract_theme_identity_from_config(incoming_config)
    suggested = _normalize_dark_mode_folder_suffix(suggested_folder)
    if not suggested:
        return suggested, False, "No suggested destination folder."

    if (REPO_ROOT / suggested).is_dir():
        existing_author, existing_titles = _read_folder_config_identity(suggested)
        if incoming_author and incoming_titles and existing_author and existing_titles:
            if incoming_author == existing_author and incoming_titles & existing_titles:
                return (
                    suggested,
                    True,
                    f"Overwriting existing folder {suggested}/ (identity matched by config author/title).",
                )

    if incoming_author and incoming_titles:
        matches = [
            row["folder"]
            for row in catalog_rows
            if row.get("author")
            and row.get("title_candidates")
            and incoming_author == row["author"]
            and bool(incoming_titles & set(row["title_candidates"]))
        ]
        if len(matches) == 1:
            target = str(matches[0]).strip()
            if target:
                normalized_target = _normalize_dark_mode_folder_suffix(target)
                return (
                    normalized_target,
                    (REPO_ROOT / normalized_target).is_dir(),
                    (
                        f"Resolved incoming theme identity to catalog folder {normalized_target}/ "
                        "(author + title match); applying as update."
                    ),
                )

    return suggested, (REPO_ROOT / suggested).is_dir(), ""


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


def _looks_like_image(path_or_value: str) -> bool:
    return ztu.looks_like_image(path_or_value)


def _is_blocked_file(path_value: str) -> bool:
    return Path(path_value).suffix.lower() in BLOCKED_EXTENSIONS


def _config_has_image_refs(config: dict[str, Any]) -> bool:
    """True if any JSON string value looks like an image path (incl. theme_info / source_info)."""
    for item in _iter_values(config):
        if isinstance(item, str) and _looks_like_image(item.strip()):
            return True
    return False


def _is_safe_member(name: str) -> bool:
    path = PurePosixPath(name)
    if path.is_absolute():
        return False
    for part in path.parts:
        if part in {"", ".", ".."}:
            return False
    return True


def _find_zip_paths() -> list[Path]:
    """Only repository-root zips (gallery upload artifacts), not nested archives."""
    out: list[Path] = []
    for path in sorted(REPO_ROOT.glob(f"*{ZIP_EXTENSION}"), key=lambda p: str(p).lower()):
        if not path.is_file():
            continue
        if path.parent != REPO_ROOT:
            continue
        out.append(path)
    return out


def _read_config(archive: zipfile.ZipFile, entry: str) -> dict[str, Any]:
    raw = archive.read(entry).decode("utf-8")
    parsed = json.loads(raw)
    if not isinstance(parsed, dict):
        raise ValueError(f"{entry} must be a JSON object")
    return parsed


def _extract_theme(
    archive: zipfile.ZipFile,
    member_names: list[str],
    theme_key: str,
    dest_name: str,
    *,
    keys: list[str],
) -> tuple[bool, str]:
    dest = REPO_ROOT / dest_name
    if dest_name in EXCLUDED_SCAN_DIRS or dest_name.startswith("."):
        return False, f"Skip {theme_key}: destination folder name {dest_name!r} is not allowed."

    if theme_key == ".":
        block = ztu.zip_other_theme_prefixes(keys, ".")
        selected = [
            name
            for name in member_names
            if not any(name.startswith(p) for p in block) and not ztu.is_noise_zip_entry(name)
        ]
    else:
        prefix = f"{theme_key}/"
        selected = [name for name in member_names if name.startswith(prefix)]
    if not selected:
        return False, f"Skip {theme_key}: no files found under theme folder."

    dest.mkdir(parents=True, exist_ok=False)
    for name in selected:
        if theme_key == ".":
            rel = PurePosixPath(name)
        else:
            rel = PurePosixPath(name[len(prefix) :])
        if not rel.parts:
            continue
        if ztu.theme_html_zip_member_should_skip_extract(str(rel)):
            continue
        out_path = dest.joinpath(*rel.parts)
        out_path.parent.mkdir(parents=True, exist_ok=True)
        with archive.open(name, "r") as src, out_path.open("wb") as dst:
            dst.write(src.read())
    return True, f"Extracted {theme_key} -> {dest_name}/"


def _validate_extracted_screenshots(dest_dir: Path) -> list[str]:
    """Keep valid browser-rendered screenshot_preview.jpg files; drop corrupt ones so CI regenerates them."""
    notes: list[str] = []
    for shot in sorted(dest_dir.rglob("screenshot_preview.jpg")):
        if not shot.is_file():
            continue
        try:
            raw = shot.read_bytes()
            if len(raw) < 256 or len(raw) > 512_000 or not raw.startswith(b"\xff\xd8\xff"):
                shot.unlink()
                notes.append(f"Removed invalid browser screenshot {shot.relative_to(REPO_ROOT)} (CI will regenerate).")
                continue
            try:
                from PIL import Image
                import io as _io

                with Image.open(_io.BytesIO(raw)) as im:
                    w, h = im.size
                if w < 160 or h < 120 or w > 960 or h > 720:
                    shot.unlink()
                    notes.append(
                        f"Removed unexpected-size screenshot {shot.relative_to(REPO_ROOT)} ({w}x{h}; CI will regenerate)."
                    )
            except ImportError:
                pass
        except Exception:
            try:
                shot.unlink()
            except OSError:
                pass
            notes.append(f"Removed unreadable screenshot {shot.relative_to(REPO_ROOT)} (CI will regenerate).")
    return notes


def _zip_processing_label(path: Path) -> str:
    try:
        return str(path.relative_to(REPO_ROOT))
    except ValueError:
        return path.name


def _load_sidecar_meta(path: Path) -> dict[str, Any]:
    meta_path = Path(str(path) + ".meta.json")
    if not meta_path.is_file():
        return {}
    data = _read_json(meta_path)
    return data or {}


def _disk_folder_author(folder: str) -> str:
    return _raw_config_author(_read_json(REPO_ROOT / folder / "config.json"))


def _config_impersonates_other_author(
    config: dict[str, Any],
    *,
    uploader: str,
    catalog_rows: list[dict[str, Any]],
) -> bool:
    """True when config author+title match a catalog theme the uploader does not own."""
    if not uploader:
        return False
    config_author = _raw_config_author(config)
    if not config_author or _authors_equivalent(config_author, uploader):
        return False
    _author, titles = _extract_theme_identity_from_config(config)
    if not titles:
        return False
    for row in catalog_rows:
        row_author = str(row.get("author") or "")
        row_titles = set(row.get("title_candidates") or [])
        if not row_titles or not (titles & row_titles):
            continue
        if _authors_equivalent(row_author, config_author) and not _authors_equivalent(row_author, uploader):
            return True
    return False


def _restore_referenced_art(dest: Path, previous: dict[str, bytes]) -> list[str]:
    """Put back images an update's config names but its zip left out.

    Studio exports skip art referenced from lists (the battery icons), and the
    backfill would then blank those slots for good.
    """
    restored: list[str] = []
    for value in _iter_values(_read_json(dest / "config.json") or {}):
        if isinstance(value, str) and value in previous and not (dest / value).exists():
            (dest / value).write_bytes(previous[value])
            restored.append(value)
    return restored


def _stamp_new_theme(dest: Path, meta: dict[str, Any], *, title: str = "") -> None:
    """Record when a new theme was submitted; the gallery's Newest sort depends on it.

    The uploader's clock is trusted unless it is unreadable or ahead of ours, which
    would pin the theme to the top. ``title`` replaces a title left over from the
    theme this one was remixed from.
    """
    cfg_path = dest / "config.json"
    data = _read_json(cfg_path)
    info = data.get("theme_info") if data else None
    if not isinstance(info, dict):
        return
    now = datetime.now(timezone.utc)
    stamp = str(meta.get("clientSubmittedAt") or info.get("submittedAt") or "").strip()
    try:
        when = datetime.fromisoformat(stamp.replace("Z", "+00:00"))
        when = when if when.tzinfo else when.replace(tzinfo=timezone.utc)
    except ValueError:
        when = None
    if when is None or when > now:
        stamp = now.isoformat(timespec="seconds")
    info["submittedAt"] = stamp
    if title:
        info["title"] = title
    cfg_path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def _rewrite_theme_author(dest: Path, credit: str) -> bool:
    """Set theme_info/source_info author to ``credit`` on the theme and its variants."""
    if not credit:
        return False
    paths = [dest / "config.json"]
    variants = dest / "Variants"
    if variants.is_dir():
        paths.extend(sorted(variants.glob("*/config.json")))
    changed = False
    for cfg_path in paths:
        if not cfg_path.is_file():
            continue
        try:
            data = json.loads(cfg_path.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError):
            continue
        if not isinstance(data, dict):
            continue
        touched = False
        for key in ("theme_info", "source_info"):
            block = data.get(key)
            if not isinstance(block, dict):
                continue
            if str(block.get("author") or "").strip() == credit:
                continue
            block["author"] = credit
            touched = True
        if not touched:
            continue
        cfg_path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        changed = True
    return changed


def _process_root_zip_bundle(
    path: Path,
    outer: zipfile.ZipFile,
    inner_names: list[str],
    logs: list[str],
    *,
    upload_meta: dict[str, Any] | None = None,
) -> tuple[bool, list[str]]:
    logs = logs + [
        f"Detected uploader batch archive ({len(inner_names)} inner theme zip(s)); extracting each."
    ]
    if any("/" in n for n in inner_names):
        logs.append("Bundle paths include subfolders; each .zip member is still processed by full path.")
    if len(inner_names) > 1:
        # One sidecar title cannot name several themes.
        upload_meta = {**(upload_meta or {}), "themeTitle": ""}
    for inner in inner_names:
        try:
            buf = outer.read(inner)
        except Exception as exc:
            return False, logs + [f"ERROR: Could not read inner archive {inner!r}: {exc}"]
        tmp = Path(
            tempfile.mkstemp(prefix="ingest-inner-", suffix=".zip", dir=tempfile.gettempdir())[1]
        )
        try:
            tmp.write_bytes(buf)
            inner_stem = PurePosixPath(inner).stem
            inner_ok, inner_logs = _process_zip(
                tmp,
                folder_stem_override=inner_stem,
                upload_meta=upload_meta,
            )
            logs.extend(inner_logs)
            if not inner_ok:
                return False, logs + [f"ERROR: Inner archive failed: {inner!r}"]
        finally:
            try:
                tmp.unlink(missing_ok=True)
            except OSError:
                pass

    try:
        path.unlink()
        logs.append("Removed processed bundle zip.")
    except Exception as exc:
        return False, logs + [f"ERROR: Could not remove outer bundle zip after ingest: {exc}"]
    meta = Path(str(path) + ".meta.json")
    if meta.is_file():
        try:
            meta.unlink()
            logs.append("Removed upload metadata sidecar.")
        except Exception as exc:
            logs.append(f"WARNING: Could not remove metadata sidecar: {exc}")
    return True, logs


def _process_zip(
    path: Path,
    *,
    folder_stem_override: str | None = None,
    upload_meta: dict[str, Any] | None = None,
) -> tuple[bool, list[str]]:
    if upload_meta is None:
        upload_meta = _load_sidecar_meta(path)
    logs: list[str] = [f"Processing {_zip_processing_label(path)}"]
    try:
        blob = path.read_bytes()
    except Exception as exc:
        return False, logs + [f"ERROR: Could not read zip: {exc}"]

    try:
        archive = zipfile.ZipFile(io.BytesIO(blob))
    except zipfile.BadZipFile:
        return False, logs + ["ERROR: Invalid zip archive."]

    stem_for_identity = (folder_stem_override or "").strip() or path.stem

    with archive:
        names = [n for n in archive.namelist() if n and not n.endswith("/")]
        if not names:
            return False, logs + ["ERROR: Zip contains no files."]

        for name in names:
            if not _is_safe_member(name):
                return False, logs + [f"ERROR: Unsafe zip entry path: {name}"]
            if _is_blocked_file(name):
                return False, logs + [f"ERROR: Blocked file type in zip: {name}"]

        names_t = ztu.filter_zip_names_for_theme_logic(names)
        bundle_inner = ztu.root_theme_bundle_zip_entries(names_t)
        if bundle_inner is not None:
            return _process_root_zip_bundle(
                path,
                archive,
                bundle_inner,
                logs,
                upload_meta=upload_meta,
            )

        keys = ztu.zip_theme_keys(names_t)
        keys = ztu.collapse_redundant_root_theme_key(names_t, keys, stem_for_identity)
        keys = ztu.drop_variant_keys_under_parent_theme(keys)
        keys = ztu.drop_asset_subfolder_theme_keys(
            keys, ztu.load_configs_by_theme_key(keys, archive.read)
        )
        if not keys:
            return False, logs + ["ERROR: Zip must contain at least one theme folder with config.json."]

        for err in ztu.zip_inner_folder_collision_errors(keys, stem_for_identity, zip_label=path.name):
            return False, logs + [f"ERROR: {err}"]

        catalog_rows = _catalog_identity_rows()
        suggested_names = ztu.inner_folder_names_for_zip(keys, stem_for_identity)
        extraction_plan: list[dict[str, Any]] = []
        resolved_names_seen: set[str] = set()
        forced_slug_by_base: dict[str, str] = {}

        for idx, key in enumerate(keys):
            config_entry = "config.json" if key == "." else f"{key}/config.json"
            try:
                cfg = _read_config(archive, config_entry)
            except Exception as exc:
                return False, logs + [f"ERROR: {config_entry} invalid: {exc}"]

            if not ztu.zip_has_image_file(names_t, key, theme_keys=keys):
                scope = "zip root" if key == "." else f"{key}/"
                return False, logs + [f"ERROR: {scope} must include at least one image file."]
            if not _config_has_image_refs(cfg):
                return False, logs + [f"ERROR: {config_entry} must reference at least one image asset."]

            suggested = suggested_names[idx]
            suggested_base = _base_folder_name(suggested).lower()
            if suggested_base in forced_slug_by_base:
                suggested = _apply_author_slug_suffix(suggested, forced_slug_by_base[suggested_base])
            resolved_dest, overwrite_existing, reason = _resolve_destination_folder(
                suggested_folder=suggested,
                incoming_config=cfg,
                catalog_rows=catalog_rows,
            )
            uploader_name, uploader_slug = _uploader_credit(upload_meta)
            owner = _disk_folder_author(resolved_dest) if (REPO_ROOT / resolved_dest).is_dir() else ""
            existing_owners = {resolved_dest: owner} if owner else {}
            # Include sibling folders that already use an uploader suffix so a repeat
            # upload updates that remix instead of nesting another suffix.
            if owner and not (
                _authors_equivalent(owner, uploader_name)
                or (not uploader_name and _authors_equivalent(owner, _raw_config_author(cfg)))
            ):
                slug_for_scan = (uploader_slug or _slug_token(uploader_name) or "unknown").strip("-") or "unknown"
                for sibling in REPO_ROOT.iterdir():
                    if not sibling.is_dir():
                        continue
                    if sibling.name == resolved_dest:
                        continue
                    if re.search(rf"[_-]{re.escape(slug_for_scan)}(?:-\d+)?$", sibling.name, flags=re.I):
                        existing_owners[sibling.name] = _disk_folder_author(sibling.name)
            resolved_dest, overwrite_existing, rewrite_author, credit, protect_reason = (
                separate_foreign_owner_folder(
                    resolved_dest,
                    overwrite=overwrite_existing,
                    owner=owner,
                    uploader=uploader_name,
                    uploader_slug=uploader_slug,
                    config_author=_raw_config_author(cfg),
                    existing_owners=existing_owners,
                    impersonates_other_author=_config_impersonates_other_author(
                        cfg,
                        uploader=uploader_name,
                        catalog_rows=catalog_rows,
                    ),
                )
            )
            if protect_reason:
                reason = protect_reason
            resolved_base = _base_folder_name(resolved_dest).lower()
            if not overwrite_existing and (REPO_ROOT / resolved_dest).exists():
                incoming_author_slug = uploader_slug or _slug_token(_extract_theme_author_for_slug(cfg))
                adjusted_dest = _apply_author_slug_suffix(resolved_dest, incoming_author_slug)
                if adjusted_dest and adjusted_dest != resolved_dest:
                    forced_slug_by_base[resolved_base] = _slug_token(incoming_author_slug)
                    resolved_dest = adjusted_dest
                    overwrite_existing = (REPO_ROOT / resolved_dest).is_dir()
                    reason = (
                        f"Adjusted destination to {resolved_dest}/ because the base theme name already exists "
                        "for a different author."
                    )
            if not resolved_dest or resolved_dest in EXCLUDED_SCAN_DIRS or resolved_dest.startswith("."):
                return False, logs + [f"ERROR: Destination folder name {resolved_dest!r} is not allowed."]
            incoming_author, incoming_titles = _extract_theme_identity_from_config(cfg)
            identity_titles = frozenset(incoming_titles)
            resolved_key = resolved_dest.lower()
            if resolved_key in resolved_names_seen:
                prev_idx = next(
                    i
                    for i, planned in enumerate(extraction_plan)
                    if planned["dest"].lower() == resolved_key
                )
                prev = extraction_plan[prev_idx]
                same_identity = bool(
                    incoming_author
                    and identity_titles
                    and prev.get("author") == incoming_author
                    and prev.get("titles") == identity_titles
                )
                if not same_identity:
                    return (
                        False,
                        logs
                        + [
                            f"ERROR: Multiple themes in {path.name} resolve to destination folder "
                            f"{resolved_dest!r}; skipping archive to avoid mixed overwrite."
                        ],
                    )
                keeper = _prefer_theme_key(str(prev["key"]), key)
                if keeper == prev["key"]:
                    logs.append(
                        f"WARNING: skipping duplicate copy {key!r}; keeping {prev['key']!r} "
                        f"for destination {resolved_dest}/ (same author and title)."
                    )
                    continue
                logs.append(
                    f"WARNING: replacing duplicate copy {prev['key']!r} with {key!r} "
                    f"for destination {resolved_dest}/ (same author and title)."
                )
                extraction_plan.pop(prev_idx)
            else:
                resolved_names_seen.add(resolved_key)
            extraction_plan.append(
                {
                    "key": key,
                    "dest": resolved_dest,
                    "overwrite": overwrite_existing,
                    "reason": reason,
                    "author": incoming_author,
                    "titles": identity_titles,
                    "rewrite_author": rewrite_author,
                    "credit": credit,
                }
            )

        extracted_any = False
        for planned in extraction_plan:
            key = planned["key"]
            dest_name = planned["dest"]
            dest_path = REPO_ROOT / dest_name
            kept = retired_theme_folders().get(dest_name)
            if kept:
                logs.append(
                    f"Skipping retired duplicate {dest_name}/ "
                    f"(already represented by {kept}/)."
                )
                extracted_any = True
                continue
            previous: dict[str, bytes] = {}
            if planned["overwrite"] and dest_path.exists():
                try:
                    if dest_path.is_dir():
                        previous = {
                            item.name: item.read_bytes()
                            for item in dest_path.iterdir()
                            if item.is_file() and _looks_like_image(item.name)
                        }
                        shutil.rmtree(dest_path)
                    else:
                        dest_path.unlink()
                except Exception as exc:
                    return False, logs + [f"ERROR: Failed to overwrite {dest_name}/: {exc}"]
                logs.append(planned["reason"])
            elif dest_path.exists():
                return (
                    False,
                    logs
                    + [
                        f"ERROR: Destination folder {dest_name}/ already exists and incoming theme "
                        "did not match a catalog/config identity for safe overwrite."
                    ],
                )
            elif planned["reason"]:
                logs.append(planned["reason"])

            ok, msg = _extract_theme(archive, names, key, dest_name, keys=keys)
            logs.append(msg)
            if ok:
                extracted_any = True
                restored = _restore_referenced_art(REPO_ROOT / dest_name, previous)
                if restored:
                    logs.append(f"Kept existing art missing from the update: {', '.join(restored)}")
                logs.extend(_validate_extracted_screenshots(REPO_ROOT / dest_name))
                if planned.get("rewrite_author") and planned.get("credit"):
                    try:
                        if _rewrite_theme_author(REPO_ROOT / dest_name, str(planned["credit"])):
                            logs.append(
                                f"Credited {dest_name}/ to {planned['credit']} "
                                "(uploader, replacing a different creator's name in config)."
                            )
                    except Exception as exc:
                        logs.append(f"WARNING: Could not rewrite author for {dest_name}/: {exc}")
                if not planned["overwrite"]:
                    remix_title = str(upload_meta.get("themeTitle") or "").strip()
                    _stamp_new_theme(
                        REPO_ROOT / dest_name,
                        upload_meta,
                        title=remix_title if planned.get("rewrite_author") and len(extraction_plan) == 1 else "",
                    )
                try:
                    if fill_theme_folder(REPO_ROOT / dest_name):
                        logs.append(f"Legacy OS config backfill applied in {dest_name}/.")
                except Exception as exc:
                    logs.append(f"WARNING: Legacy OS backfill failed for {dest_name}/: {exc}")
                try:
                    import optimize_theme_images as theme_images

                    image_result = theme_images.optimize_theme_folder(
                        REPO_ROOT / dest_name,
                        optimize_png=True,
                    )
                    logs.append(
                        f"Image optimize {dest_name}/: covers={image_result.get('covers')} "
                        f"pngs={image_result.get('pngs')}."
                    )
                    if image_result.get("error"):
                        logs.append(
                            f"WARNING: image optimize for {dest_name}/: {image_result.get('error')}"
                        )
                except Exception as exc:
                    logs.append(f"WARNING: image optimize failed for {dest_name}/: {exc}")

        if extracted_any:
            path.unlink()
            logs.append("Removed processed zip.")
            meta = Path(str(path) + ".meta.json")
            if meta.is_file():
                meta.unlink()
                logs.append("Removed upload metadata sidecar.")
            return True, logs

        logs.append("ERROR: No theme folders were extracted from this archive (nothing written).")
        return False, logs


def _discard_zip(path: Path, logs: list[str], *, reason: str) -> list[str]:
    logs.append(f"Discarding rejected archive: {reason}")
    try:
        if path.is_file():
            path.unlink()
            logs.append("Removed rejected zip.")
    except Exception as exc:
        logs.append(f"WARNING: Failed to remove rejected zip: {exc}")
    meta = Path(str(path) + ".meta.json")
    try:
        if meta.is_file():
            meta.unlink()
            logs.append("Removed rejected upload metadata sidecar.")
    except Exception as exc:
        logs.append(f"WARNING: Failed to remove rejected sidecar: {exc}")
    return logs


def main() -> int:
    zip_paths = _find_zip_paths()
    if not zip_paths:
        print("No zip files found.")
        return 0

    strict = str(os.environ.get("PROCESS_THEME_ZIPS_STRICT", "")).strip().lower() in {
        "1",
        "true",
        "yes",
        "on",
    }
    failed = 0
    rejected_remaining = 0
    for path in zip_paths:
        ok, logs = _process_zip(path)
        if not ok:
            logs = _discard_zip(path, logs, reason="failed ingest validation/extraction")
            if path.is_file():
                rejected_remaining += 1
        for line in logs:
            print(line)
        if not ok:
            failed += 1

    if failed:
        print(
            f"WARNING: {failed} zip archive(s) failed ingest validation/extraction. "
            "Valid archives (if any) were still processed."
        )
        print(
            "::warning::Theme ingest rejected "
            f"{failed} archive(s). Removed archives will be committed so they cannot "
            "block later uploads. See the log for filenames."
        )
        if strict:
            print(
                "PROCESS_THEME_ZIPS_STRICT: rejected archives were removed; "
                "continuing so successful extracts can be committed."
            )
    if rejected_remaining:
        print(
            f"ERROR: {rejected_remaining} rejected archive(s) could not be removed and would block later ingests."
        )
    return ingest_exit_code(rejected_remaining=rejected_remaining)


if __name__ == "__main__":
    raise SystemExit(main())

