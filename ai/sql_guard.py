"""SQL guard and read-only timed DuckDB execution for Phase 8 NL-to-SQL."""
from __future__ import annotations

import re
import threading
from pathlib import Path

import duckdb
import pandas as pd

from src.config import DB_PATH

FORBIDDEN_KEYWORDS: tuple[str, ...] = (
    "INSERT",
    "UPDATE",
    "DELETE",
    "DROP",
    "ALTER",
    "CREATE",
    "REPLACE",
    "TRUNCATE",
    "COPY",
    "ATTACH",
    "DETACH",
    "PRAGMA",
    "EXPORT",
    "IMPORT",
    "CALL",
    "EXECUTE",
    "VACUUM",
    "INSTALL",
    "LOAD",
    "SET",
    "RESET",
    "MERGE",
    "GRANT",
    "REVOKE",
)

FORBIDDEN_FUNCTIONS: tuple[str, ...] = (
    "read_csv",
    "read_csv_auto",
    "read_parquet",
    "read_json",
    "read_json_auto",
    "read_text",
    "read_blob",
    "parquet_scan",
    "sqlite_scan",
    "postgres_scan",
    "httpfs",
    "glob",
    "duckdb_secrets",
)

MAX_LIMIT = 1000


class SQLGuardError(ValueError):
    """Raised when generated SQL violates safety or read-only rules."""


def _strip_string_literals_and_comments(sql: str) -> str:
    """Mask single-quoted string literals so keyword checks ignore literal text."""
    # Reject SQL block comments and double-dash comments to prevent obfuscation
    if "/*" in sql or "*/" in sql or "--" in sql:
        raise SQLGuardError("SQL comments (-- or /* */) are disallowed by sql_guard.")
    return re.sub(r"'(?:''|[^'])*'", "''", sql)


def validate_and_enforce_limit(raw_sql: str) -> str:
    """Validate SQL is a single read-only SELECT/WITH statement and enforce LIMIT <= 1000."""
    if not raw_sql or not raw_sql.strip():
        raise SQLGuardError("Empty SQL string.")

    cleaned = raw_sql.strip()
    # Strip markdown code fences if an LLM returned them
    cleaned = re.sub(r"^```(?:sql)?\s*", "", cleaned, flags=re.IGNORECASE)
    cleaned = re.sub(r"\s*```$", "", cleaned).strip()

    # Allow at most one trailing semicolon
    if cleaned.endswith(";"):
        cleaned = cleaned[:-1].strip()
    if ";" in cleaned:
        raise SQLGuardError("Multiple SQL statements detected (';' inside query).")

    masked = _strip_string_literals_and_comments(cleaned)

    if not re.match(r"^(SELECT|WITH)\b", masked, flags=re.IGNORECASE):
        raise SQLGuardError("Query must start with SELECT or WITH.")

    for kw in FORBIDDEN_KEYWORDS:
        if re.search(rf"\b{kw}\b", masked, flags=re.IGNORECASE):
            raise SQLGuardError(f"Forbidden SQL keyword detected: {kw}")

    for fn in FORBIDDEN_FUNCTIONS:
        if re.search(rf"\b{fn}\b", masked, flags=re.IGNORECASE):
            raise SQLGuardError(f"Forbidden file/network function detected: {fn}")

    # Enforce LIMIT <= 1000
    limit_match = re.search(r"\bLIMIT\s+(\d+)\s*$", masked, flags=re.IGNORECASE)
    if limit_match:
        limit_val = int(limit_match.group(1))
        if limit_val > MAX_LIMIT:
            raise SQLGuardError(f"LIMIT {limit_val} exceeds maximum allowed {MAX_LIMIT}.")
        return cleaned

    return f"SELECT * FROM (\n{cleaned}\n) AS _guarded_subq\nLIMIT {MAX_LIMIT}"


def execute_guarded_sql(
    raw_sql: str,
    db_path: Path = DB_PATH,
    timeout_seconds: float = 10.0,
) -> tuple[str, pd.DataFrame]:
    """Validate SQL, execute on read-only DuckDB with timeout, and return (guarded_sql, df)."""
    guarded_sql = validate_and_enforce_limit(raw_sql)
    con = duckdb.connect(str(db_path), read_only=True)
    timer = threading.Timer(timeout_seconds, con.interrupt)
    timer.start()
    try:
        df = con.execute(guarded_sql).fetchdf()
    except duckdb.InterruptException as exc:
        raise TimeoutError(f"Query exceeded {timeout_seconds}s timeout.") from exc
    finally:
        timer.cancel()
        con.close()
    return guarded_sql, df
