"""Zero-cost public Streamlit NL-to-SQL demo against strictly aggregated app/data/demo.duckdb."""
from __future__ import annotations

import pathlib
import sys
from typing import Any

import altair as alt
import pandas as pd
import streamlit as st

ROOT = pathlib.Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from app.demo_engine import (  # noqa: E402
    DEFAULT_GLOBAL_DAILY_CAP,
    DEFAULT_IP_DAILY_CAP,
    DEFAULT_SESSION_CAP,
    DEMO_DB_PATH,
    DEMO_TABLES,
    EXAMPLE_QUESTIONS,
    QUOTA_EXCEEDED_MESSAGE,
    QuotaManager,
    answer_demo_question,
    build_demo_schema_context,
    resolve_llm_config,
)

# Paper editorial palette (zero shadows, zero gradients, 2px sharp corners)
PAPER_BG = "#FBF8F3"
PAPER_ALT = "#F3EEE4"
INK_PRIMARY = "#1C1B19"
INK_MUTED = "#524E48"
BORDER_RULE = "#D6CEC0"
VERMILION = "#A83B24"  # >= 4.5:1 contrast against #FBF8F3 (5.98:1) and #FFFFFF (6.21:1)


def _read_streamlit_secrets() -> dict[str, Any]:
    """Read Streamlit secrets safely without failing when secrets.toml is absent."""
    try:
        return {k: st.secrets[k] for k in st.secrets.keys()}
    except Exception:
        return {}


def _extract_client_ip() -> str:
    """Best-effort client IP lookup from request headers for per-IP rate limiting."""
    try:
        ctx = getattr(st, "context", None)
        headers = getattr(ctx, "headers", None) if ctx is not None else None
        if not headers:
            return "local"
        lowered = {str(k).lower(): str(v) for k, v in dict(headers).items()}
        xff = lowered.get("x-forwarded-for", "").strip()
        if xff:
            return xff.split(",")[0].strip() or "local"
        xri = lowered.get("x-real-ip", "").strip()
        if xri:
            return xri
    except Exception:
        pass
    return "local"


def _inject_editorial_css() -> None:
    """Apply paper theme, IBM Plex fonts, 2px corners, no shadows, no gradients, #A83B24 small text."""
    st.markdown(
        f"""
        <style>
        @import url('https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500;600&family=IBM+Plex+Sans:wght@400;500;600;700&display=swap');

        html, body, [class*="css"], .stApp {{
            background-color: {PAPER_BG} !important;
            background-image: none !important;
            color: {INK_PRIMARY} !important;
            font-family: 'IBM Plex Sans', -apple-system, BlinkMacSystemFont, sans-serif !important;
        }}

        [data-testid="stAppViewContainer"],
        [data-testid="stHeader"],
        section[data-testid="stSidebar"] {{
            background-color: {PAPER_BG} !important;
            background-image: none !important;
            box-shadow: none !important;
        }}

        section[data-testid="stSidebar"] {{
            background-color: {PAPER_ALT} !important;
            border-right: 1px solid {BORDER_RULE} !important;
        }}

        code, pre, [data-testid="stCodeBlock"], .stCodeBlock {{
            font-family: 'IBM Plex Mono', monospace !important;
            border-radius: 2px !important;
            box-shadow: none !important;
            background-image: none !important;
            border: 1px solid {BORDER_RULE} !important;
        }}

        .stButton > button,
        [data-testid="stFormSubmitButton"] > button {{
            border-radius: 2px !important;
            box-shadow: none !important;
            background-image: none !important;
            border: 1px solid {BORDER_RULE} !important;
            background-color: {PAPER_ALT} !important;
            color: {INK_PRIMARY} !important;
            font-family: 'IBM Plex Sans', sans-serif !important;
            font-size: 0.86rem !important;
            font-weight: 500 !important;
            text-align: left !important;
            transition: border-color 120ms ease;
        }}

        .stButton > button:hover,
        [data-testid="stFormSubmitButton"] > button:hover {{
            border-color: {VERMILION} !important;
            color: {VERMILION} !important;
        }}

        [data-testid="stFormSubmitButton"] > button[kind="primaryFormSubmit"],
        [data-testid="stFormSubmitButton"] > button[kind="primary"] {{
            background-color: {VERMILION} !important;
            border-color: {VERMILION} !important;
            color: #FFFFFF !important;
        }}

        [data-testid="stTextInput"] input,
        [data-testid="stDataFrame"],
        [data-testid="stAlert"],
        [data-testid="stExpander"],
        div[data-baseweb="input"],
        div[data-baseweb="select"] > div {{
            border-radius: 2px !important;
            box-shadow: none !important;
            background-image: none !important;
        }}

        [data-testid="stTextInput"] input {{
            background-color: #FFFFFF !important;
            border: 1px solid {BORDER_RULE} !important;
            color: {INK_PRIMARY} !important;
        }}

        .demo-kicker {{
            color: {VERMILION};
            font-family: 'IBM Plex Mono', monospace;
            font-size: 0.78rem;
            font-weight: 600;
            letter-spacing: 0.06em;
            text-transform: uppercase;
            margin-bottom: 0.2rem;
        }}

        .demo-title {{
            color: {INK_PRIMARY};
            font-size: 1.85rem;
            font-weight: 700;
            line-height: 1.18;
            margin: 0 0 0.35rem 0;
        }}

        .demo-sub {{
            color: {INK_MUTED};
            font-size: 0.96rem;
            margin-bottom: 1rem;
        }}

        .demo-meta-row {{
            display: flex;
            flex-wrap: wrap;
            gap: 0.5rem;
            margin-bottom: 0.9rem;
        }}

        .demo-badge {{
            display: inline-block;
            border: 1px solid {BORDER_RULE};
            background-color: {PAPER_ALT};
            border-radius: 2px;
            padding: 0.2rem 0.55rem;
            font-family: 'IBM Plex Mono', monospace;
            font-size: 0.76rem;
            color: {INK_PRIMARY};
        }}

        .demo-badge-vermilion {{
            border-color: {VERMILION};
            color: {VERMILION};
            font-weight: 600;
        }}

        .demo-small-vermilion {{
            color: {VERMILION};
            font-size: 0.82rem;
            font-weight: 600;
        }}

        .demo-footer {{
            border-top: 1px solid {BORDER_RULE};
            margin-top: 2rem;
            padding-top: 0.9rem;
            font-size: 0.82rem;
            color: {INK_MUTED};
            line-height: 1.5;
        }}

        .demo-footer strong {{
            color: {VERMILION};
        }}
        </style>
        """,
        unsafe_allow_html=True,
    )


def _render_chart(df: pd.DataFrame, chart_spec: dict[str, Any]) -> None:
    """Render deterministic Altair chart strictly from DataFrame shape; never run LLM code."""
    chart_type = chart_spec.get("chart_type", "table")
    x_col = chart_spec.get("x_col")
    y_cols = chart_spec.get("y_cols") or []

    if chart_type == "table" or not x_col or not y_cols:
        st.caption("Result shape rendered as table only (1 row or non-chartable columns).")
        return

    y_col = y_cols[0]
    plot_df = df[[x_col, y_col]].copy()

    if chart_type == "line":
        chart = (
            alt.Chart(plot_df)
            .mark_line(
                color=VERMILION,
                strokeWidth=2.2,
                point=alt.OverlayMarkDef(color=VERMILION, size=42),
            )
            .encode(
                x=alt.X(f"{x_col}:N", sort=None, title=x_col, axis=alt.Axis(labelAngle=-40)),
                y=alt.Y(f"{y_col}:Q", title=y_col),
                tooltip=[x_col, y_col],
            )
            .properties(height=320, background=PAPER_BG)
            .configure_view(stroke=BORDER_RULE, fill=PAPER_BG)
            .configure_axis(
                labelFont="IBM Plex Sans",
                titleFont="IBM Plex Sans",
                labelColor=INK_PRIMARY,
                titleColor=INK_PRIMARY,
                gridColor=PAPER_ALT,
                domainColor=BORDER_RULE,
            )
        )
        st.altair_chart(chart, use_container_width=True)
        return

    if chart_type == "bar":
        chart = (
            alt.Chart(plot_df)
            .mark_bar(color=VERMILION, cornerRadius=2)
            .encode(
                x=alt.X(f"{x_col}:N", sort=None, title=x_col, axis=alt.Axis(labelAngle=-30)),
                y=alt.Y(f"{y_col}:Q", title=y_col),
                tooltip=[x_col, y_col],
            )
            .properties(height=320, background=PAPER_BG)
            .configure_view(stroke=BORDER_RULE, fill=PAPER_BG)
            .configure_axis(
                labelFont="IBM Plex Sans",
                titleFont="IBM Plex Sans",
                labelColor=INK_PRIMARY,
                titleColor=INK_PRIMARY,
                gridColor=PAPER_ALT,
                domainColor=BORDER_RULE,
            )
        )
        st.altair_chart(chart, use_container_width=True)


def main() -> None:
    """Streamlit entrypoint for the aggregated Olist NL-to-SQL public demo."""
    st.set_page_config(
        page_title="Olist Retention NL-to-SQL Demo",
        layout="wide",
        initial_sidebar_state="expanded",
    )
    _inject_editorial_css()

    secrets_map = _read_streamlit_secrets()
    cfg = resolve_llm_config(secrets=secrets_map)
    quota_mgr = QuotaManager(
        session_cap=DEFAULT_SESSION_CAP,
        ip_daily_cap=DEFAULT_IP_DAILY_CAP,
        global_daily_cap=DEFAULT_GLOBAL_DAILY_CAP,
    )
    ip_address = _extract_client_ip()

    if "demo_session_count" not in st.session_state:
        st.session_state["demo_session_count"] = 0
    if "active_question" not in st.session_state:
        st.session_state["active_question"] = EXAMPLE_QUESTIONS[0]["question"]
    if "last_result" not in st.session_state:
        st.session_state["last_result"] = None

    st.markdown('<div class="demo-kicker">Zero-PII Public NL-to-SQL Prototype</div>', unsafe_allow_html=True)
    st.markdown('<h1 class="demo-title">Olist Aggregated Retention Explorer</h1>', unsafe_allow_html=True)
    st.markdown(
        '<div class="demo-sub">Ask natural-language analytics questions guarded by '
        '<code>ai/sql_guard.py</code> against read-only pre-aggregated DuckDB tables.</div>',
        unsafe_allow_html=True,
    )

    st.markdown("**Pre-cached Example Questions** *(0 API calls, always available even after quota limits)*")
    cols_top = st.columns(5)
    cols_bot = st.columns(5)
    grid_cols = cols_top + cols_bot
    for idx, ex in enumerate(EXAMPLE_QUESTIONS):
        with grid_cols[idx]:
            if st.button(f"{ex['id']}: {ex['title']}", key=f"ex_btn_{ex['id']}", use_container_width=True):
                st.session_state["active_question"] = ex["question"]
                st.session_state["question_input"] = ex["question"]
                res = answer_demo_question(
                    question=ex["question"],
                    cfg=cfg,
                    quota_mgr=quota_mgr,
                    session_count=int(st.session_state["demo_session_count"]),
                    ip_address=ip_address,
                )
                st.session_state["last_result"] = res

    with st.form("custom_question_form", clear_on_submit=False):
        q_val = st.text_input(
            "Ask a custom question over the 5 aggregated views",
            value=st.session_state["active_question"],
            key="question_input",
            placeholder="e.g., Compare repeat_90d_rate by primary payment type excluding LOW_N",
        )
        submitted = st.form_submit_button("Run Guarded Query", type="primary")

    if submitted:
        st.session_state["active_question"] = q_val
        res = answer_demo_question(
            question=q_val,
            cfg=cfg,
            quota_mgr=quota_mgr,
            session_count=int(st.session_state["demo_session_count"]),
            ip_address=ip_address,
        )
        if res.get("quota_incremented"):
            st.session_state["demo_session_count"] = int(st.session_state["demo_session_count"]) + 1
        st.session_state["last_result"] = res

    if st.session_state["last_result"] is None:
        st.session_state["last_result"] = answer_demo_question(
            question=EXAMPLE_QUESTIONS[0]["question"],
            cfg=cfg,
            quota_mgr=quota_mgr,
            session_count=int(st.session_state["demo_session_count"]),
            ip_address=ip_address,
        )

    counts = quota_mgr.get_counts(
        ip_address=ip_address,
        session_count=int(st.session_state["demo_session_count"]),
    )
    with st.sidebar:
        st.markdown('<div class="demo-kicker">Demo Safeguards</div>', unsafe_allow_html=True)
        st.markdown(
            f'<div class="demo-small-vermilion">Provider: {cfg["LLM_PROVIDER"]} · Model: {cfg["MODEL_NAME"]}</div>',
            unsafe_allow_html=True,
        )
        st.caption(
            f"Read-only DuckDB (`app/data/demo.duckdb`, {len(DEMO_TABLES)} aggregate views) · "
            "No customer_id, order_id, or review text."
        )
        st.markdown("---")
        st.markdown("**Live Query Quotas** *(pre-cached examples use 0 quota)*")
        st.markdown(
            f"- Session: `{counts['session']} / {DEFAULT_SESSION_CAP}`\n"
            f"- Your IP today: `{counts['ip']} / {DEFAULT_IP_DAILY_CAP}`\n"
            f"- Global daily cap: `{counts['global']} / {DEFAULT_GLOBAL_DAILY_CAP}`"
        )
        st.markdown("---")
        with st.expander("Allowed Aggregate Tables", expanded=False):
            st.code(build_demo_schema_context(DEMO_DB_PATH), language="text")

    res = st.session_state["last_result"]
    status = res.get("status", "")
    action = res.get("action", "")
    cache_tag = (
        "CACHE HIT · 0 API CALLS"
        if res.get("cache_hit")
        else ("API CALLED" if res.get("api_called") else "LOCAL / BLOCKED")
    )
    chart_type = res.get("chart", {}).get("chart_type", "table")

    st.markdown(
        f"""
        <div class="demo-meta-row">
            <span class="demo-badge demo-badge-vermilion">STATUS: {status.upper()}</span>
            <span class="demo-badge">ACTION: {action.upper()}</span>
            <span class="demo-badge">{cache_tag}</span>
            <span class="demo-badge">CHART: {chart_type.upper()}</span>
        </div>
        """,
        unsafe_allow_html=True,
    )

    if status == "quota_exceeded":
        st.error(QUOTA_EXCEEDED_MESSAGE)
    elif status in ("refuse", "clarify", "empty"):
        st.warning(res.get("reason") or "Question could not be answered from the aggregated schema.")
    elif status in ("guard_or_exec_error", "parse_error"):
        st.error(f"Blocked or invalid query: {res.get('reason', 'Unknown error')}")

    if res.get("sql"):
        st.markdown(
            '<div class="demo-small-vermilion">Generated Read-Only SQL (enforced by ai/sql_guard.py)</div>',
            unsafe_allow_html=True,
        )
        st.code(res["sql"], language="sql")

    df = res.get("df")
    if isinstance(df, pd.DataFrame):
        left_col, right_col = st.columns([1.05, 1.0])
        with left_col:
            st.markdown(f"**Result Table** ({len(df)} rows)")
            st.dataframe(df, use_container_width=True, hide_index=True)
        with right_col:
            st.markdown("**Deterministic Visualization**")
            _render_chart(df, res.get("chart", {"chart_type": "table"}))

    provider_note = (
        f"Custom uncached questions are sent to the configured LLM provider (currently <code>{cfg['LLM_PROVIDER']}</code> / "
        f"<code>{cfg['MODEL_NAME']}</code>)."
        if cfg["LLM_PROVIDER"] != "mock"
        else "Currently running in offline <code>mock</code> mode (no external API calls); in hosted mode, uncached typed questions are sent to the configured LLM provider."
    )

    st.markdown(
        f"""
        <div class="demo-footer">
            <strong>Data Attribution &amp; License:</strong> Source data is derived from the Kaggle Olist Brazilian E-Commerce dataset,
            licensed under <strong>CC BY-NC-SA 4.0</strong> (non-commercial use only). Pre-aggregated summary tables contain zero PII.<br/>
            <strong>Causal Caveat:</strong> All Olist metrics shown here are <strong>observational only</strong> and cannot establish causal effects.<br/>
            <strong>Privacy &amp; API Notice:</strong> {provider_note} The 10 pre-cached example questions execute locally against read-only DuckDB with zero API calls.
        </div>
        """,
        unsafe_allow_html=True,
    )


if __name__ == "__main__":
    main()
