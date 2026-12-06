"""Phase 1: Acquire Olist and Hillstrom datasets into data/raw/ and write data/MANIFEST.md."""
from __future__ import annotations

import csv
import hashlib
import os
import shutil
from datetime import datetime, timezone
from pathlib import Path

import kagglehub
import requests

from src.config import (
    DATA_DIR,
    DATA_RAW_DIR,
    HILLSTROM_FILENAME,
    HILLSTROM_LICENSE,
    HILLSTROM_URL,
    OLIST_DATASET_SLUG,
    OLIST_LICENSE,
    OLIST_SOURCE_URL,
    OLIST_TABLES,
)


def sha256_file(path: Path) -> str:
    """Compute SHA-256 hex digest for a file."""
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def count_csv_rows_and_cols(path: Path) -> tuple[int, list[str]]:
    """Count data rows (excluding header) and return header column names."""
    with path.open("r", encoding="utf-8-sig", newline="") as f:
        reader = csv.reader(f)
        try:
            header = next(reader)
        except StopIteration as exc:
            raise ValueError(f"Empty CSV file: {path}") from exc
        row_count = sum(1 for _ in reader)
    return row_count, header


def ensure_olist_files() -> list[Path]:
    """Ensure all 9 Olist CSVs are present in data/raw/, downloading via kagglehub if needed."""
    DATA_RAW_DIR.mkdir(parents=True, exist_ok=True)
    expected_files = list(OLIST_TABLES.values())
    missing = [name for name in expected_files if not (DATA_RAW_DIR / name).exists()]

    if missing:
        cache_dir = DATA_RAW_DIR / "_kagglehub_cache"
        cache_dir.mkdir(parents=True, exist_ok=True)
        os.environ["KAGGLEHUB_CACHE"] = str(cache_dir.resolve())
        print(f"Downloading Olist dataset ({OLIST_DATASET_SLUG}) via kagglehub...")
        downloaded_path = Path(kagglehub.dataset_download(OLIST_DATASET_SLUG))
        for fname in expected_files:
            src_file = downloaded_path / fname
            if not src_file.exists():
                raise FileNotFoundError(
                    f"Expected Olist file missing from Kaggle download: {src_file}"
                )
            shutil.copy2(src_file, DATA_RAW_DIR / fname)
        shutil.rmtree(cache_dir, ignore_errors=True)

    still_missing = [name for name in expected_files if not (DATA_RAW_DIR / name).exists()]
    if still_missing:
        raise FileNotFoundError(f"Missing expected Olist files: {still_missing}")
    return [DATA_RAW_DIR / name for name in expected_files]


def ensure_hillstrom_file() -> Path:
    """Ensure Hillstrom CSV is present in data/raw/, downloading from MineThatData if needed."""
    DATA_RAW_DIR.mkdir(parents=True, exist_ok=True)
    target = DATA_RAW_DIR / HILLSTROM_FILENAME
    if not target.exists():
        print(f"Downloading Hillstrom CSV from {HILLSTROM_URL}...")
        resp = requests.get(HILLSTROM_URL, timeout=60)
        resp.raise_for_status()
        target.write_bytes(resp.content)
    return target


def write_manifest(entries: list[dict[str, object]]) -> Path:
    """Write data/MANIFEST.md with provenance, hashes, sizes, rows, and columns."""
    manifest_path = DATA_DIR / "MANIFEST.md"
    lines = [
        "# Data Manifest (`data/MANIFEST.md`)",
        "",
        "Raw data files live under `data/raw/` (gitignored) and the local DuckDB database "
        "lives at `data/olist.duckdb` (gitignored). Neither is committed to version control.",
        "",
        "## Datasets & Attribution",
        "1. **Olist Brazilian E-Commerce Public Dataset**",
        f"   - Source: Official Kaggle dataset `{OLIST_DATASET_SLUG}` ({OLIST_SOURCE_URL})",
        f"   - License: {OLIST_LICENSE} (Non-Commercial, Share-Alike)",
        "   - Credit: Olist & Andre Sionek (Kaggle)",
        "2. **Hillstrom MineThatData E-Mail Analytics Challenge**",
        f"   - Source: Kevin Hillstrom, MineThatData ({HILLSTROM_URL})",
        f"   - License: {HILLSTROM_LICENSE}",
        "   - Credit: Kevin Hillstrom (MineThatData)",
        "",
        "## File Inventory",
        "",
        "| Filename | Dataset | Bytes | SHA-256 | Rows | Columns | Retrieval Date (UTC) | License |",
        "| :--- | :--- | ---: | :--- | ---: | ---: | :--- | :--- |",
    ]
    for e in entries:
        lines.append(
            f"| `{e['filename']}` | {e['dataset']} | {e['bytes']:,} | "
            f"`{e['sha256']}` | {e['rows']:,} | {len(e['columns'])} | "
            f"{e['retrieved_utc']} | {e['license']} |"
        )

    lines.extend(["", "## Column Schemas", ""])
    for e in entries:
        cols_str = ", ".join(f"`{c}`" for c in e["columns"])
        lines.append(f"- **`{e['filename']}`** ({e['rows']:,} rows): {cols_str}")

    manifest_path.write_text("\n".join(lines) + "\n", encoding="utf-8")
    return manifest_path


def run() -> Path:
    """Acquire datasets if needed and generate data/MANIFEST.md."""
    olist_paths = ensure_olist_files()
    hillstrom_path = ensure_hillstrom_file()
    retrieved_utc = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S UTC")

    entries: list[dict[str, object]] = []
    for p in olist_paths:
        rows, cols = count_csv_rows_and_cols(p)
        entries.append(
            {
                "filename": p.name,
                "dataset": "Olist",
                "bytes": p.stat().st_size,
                "sha256": sha256_file(p),
                "rows": rows,
                "columns": cols,
                "source_url": OLIST_SOURCE_URL,
                "license": OLIST_LICENSE,
                "retrieved_utc": retrieved_utc,
            }
        )

    h_rows, h_cols = count_csv_rows_and_cols(hillstrom_path)
    entries.append(
        {
            "filename": hillstrom_path.name,
            "dataset": "Hillstrom",
            "bytes": hillstrom_path.stat().st_size,
            "sha256": sha256_file(hillstrom_path),
            "rows": h_rows,
            "columns": h_cols,
            "source_url": HILLSTROM_URL,
            "license": HILLSTROM_LICENSE,
            "retrieved_utc": retrieved_utc,
        }
    )

    manifest_path = write_manifest(entries)
    print(f"Wrote {manifest_path} with {len(entries)} files.")
    return manifest_path


if __name__ == "__main__":
    run()
