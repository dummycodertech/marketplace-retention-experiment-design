"""Phase 4: Statistical modeling for Olist delay-review OLS and repeat_90d logistic regression."""
from __future__ import annotations

import duckdb
import numpy as np
import pandas as pd
import statsmodels.api as sm
import statsmodels.formula.api as smf
from statsmodels.stats.outliers_influence import variance_inflation_factor
from statsmodels.stats.proportion import proportion_confint

from src.config import DB_PATH, RESULTS_DIR, SEED


def roc_auc_rank(y_true: np.ndarray, y_score: np.ndarray) -> float:
    """Compute ROC-AUC using the exact Mann-Whitney U rank formula (ties averaged)."""
    y_true = np.asarray(y_true, dtype=int)
    y_score = np.asarray(y_score, dtype=float)
    n_pos = int(np.sum(y_true == 1))
    n_neg = int(np.sum(y_true == 0))
    if n_pos == 0 or n_neg == 0:
        return float("nan")
    ranks = pd.Series(y_score).rank(method="average").to_numpy()
    sum_pos_ranks = float(np.sum(ranks[y_true == 1]))
    return (sum_pos_ranks - n_pos * (n_pos + 1) / 2.0) / (n_pos * n_neg)


def stratified_k_fold_indices(y: np.ndarray, k: int = 5, seed: int = SEED) -> np.ndarray:
    """Assign each observation to a stratified fold 0..k-1 deterministically."""
    rng = np.random.default_rng(seed)
    folds = np.empty(len(y), dtype=int)
    for cls in (0, 1):
        idx = np.where(y == cls)[0]
        rng.shuffle(idx)
        for pos, fold_idx in enumerate(np.array_split(idx, k)):
            folds[fold_idx] = pos
    return folds


def run_delay_review_ols(con: duckdb.DuckDBPyConnection) -> tuple[pd.DataFrame, pd.DataFrame]:
    """Fit OLS of review_score on delay_days and is_late with category fixed effects and HC3 SEs."""
    df = con.execute(
        """
        SELECT
            review_score::DOUBLE AS review_score,
            delay_days::DOUBLE AS delay_days,
            CASE WHEN is_late THEN 1.0 ELSE 0.0 END AS is_late,
            delay_bucket,
            COALESCE(order_category, 'unknown') AS order_category
        FROM v_orders_enriched
        WHERE is_delivered = TRUE
          AND review_score IS NOT NULL
          AND delay_days IS NOT NULL
        """
    ).fetchdf()

    # Model A: continuous delay_days + category FE
    mod_a = smf.ols("review_score ~ delay_days + C(order_category)", data=df).fit(
        cov_type="HC3"
    )
    ci_a = mod_a.conf_int().loc["delay_days"]

    # Model B: binary is_late + category FE
    mod_b = smf.ols("review_score ~ is_late + C(order_category)", data=df).fit(
        cov_type="HC3"
    )
    ci_b = mod_b.conf_int().loc["is_late"]

    ols_rows = [
        {
            "model": "OLS_review_on_delay_days_cat_FE",
            "term": "delay_days",
            "coef": float(mod_a.params["delay_days"]),
            "hc3_se": float(mod_a.bse["delay_days"]),
            "t_stat": float(mod_a.tvalues["delay_days"]),
            "p_value": float(mod_a.pvalues["delay_days"]),
            "ci_95_low": float(ci_a[0]),
            "ci_95_high": float(ci_a[1]),
            "n": int(mod_a.nobs),
            "r_squared": float(mod_a.rsquared),
            "adj_r_squared": float(mod_a.rsquared_adj),
        },
        {
            "model": "OLS_review_on_is_late_cat_FE",
            "term": "is_late",
            "coef": float(mod_b.params["is_late"]),
            "hc3_se": float(mod_b.bse["is_late"]),
            "t_stat": float(mod_b.tvalues["is_late"]),
            "p_value": float(mod_b.pvalues["is_late"]),
            "ci_95_low": float(ci_b[0]),
            "ci_95_high": float(ci_b[1]),
            "n": int(mod_b.nobs),
            "r_squared": float(mod_b.rsquared),
            "adj_r_squared": float(mod_b.rsquared_adj),
        },
    ]
    df_ols = pd.DataFrame(ols_rows)

    # Wilson 95% intervals for 1-2 star review share by delay bucket
    bucket_order = ["early", "on time", "1-3 days late", "4-7 days late", "8+ days late"]
    wilson_rows: list[dict[str, object]] = []
    for b in bucket_order:
        sub = df[df["delay_bucket"] == b]
        n = int(len(sub))
        k = int((sub["review_score"] <= 2).sum())
        share = k / n if n > 0 else float("nan")
        ci_low, ci_high = proportion_confint(k, n, alpha=0.05, method="wilson")
        wilson_rows.append(
            {
                "delay_bucket": b,
                "n": n,
                "low_star_count": k,
                "mean_review_score": float(sub["review_score"].mean()),
                "share_1_2_star": float(share),
                "wilson_ci_low": float(ci_low),
                "wilson_ci_high": float(ci_high),
                "LOW_N": n < 100,
            }
        )
    df_wilson = pd.DataFrame(wilson_rows)
    return df_ols, df_wilson


def prepare_repeat_modeling_frame(con: duckdb.DuckDBPyConnection) -> pd.DataFrame:
    """Prepare complete-case eligible_90d first-order customer modeling dataset."""
    df = con.execute(
        """
        SELECT
            customer_unique_id,
            repeat_90d::INT AS repeat_90d,
            CASE WHEN is_late THEN 1.0 ELSE 0.0 END AS is_late,
            delay_days::DOUBLE AS delay_days,
            review_score::DOUBLE AS review_score,
            freight_ratio::DOUBLE AS freight_ratio,
            order_value::DOUBLE AS order_value,
            COALESCE(primary_payment_type, 'other') AS primary_payment_type,
            max_installments::DOUBLE AS max_installments,
            COALESCE(order_category, 'unknown') AS order_category,
            COALESCE(customer_state, 'other') AS customer_state
        FROM v_customer_first_orders
        WHERE eligible_90d = TRUE
          AND review_score IS NOT NULL
          AND freight_ratio IS NOT NULL
          AND order_value IS NOT NULL
          AND max_installments IS NOT NULL
          AND delay_days IS NOT NULL
        """
    ).fetchdf()

    # Group rare categories (keep top 10 + 'other') and states (keep top 8 + 'other')
    top10_cats = set(df["order_category"].value_counts().head(10).index.tolist())
    top8_states = set(df["customer_state"].value_counts().head(8).index.tolist())
    df["cat_group"] = np.where(df["order_category"].isin(top10_cats), df["order_category"], "other")
    df["state_group"] = np.where(df["customer_state"].isin(top8_states), df["customer_state"], "other")

    # Collapse not_defined / rare payment types (<50 rows) to avoid separation
    pay_counts = df["primary_payment_type"].value_counts()
    rare_pays = set(pay_counts[pay_counts < 50].index.tolist())
    if rare_pays:
        df["payment_group"] = np.where(
            df["primary_payment_type"].isin(rare_pays), "other", df["primary_payment_type"]
        )
    else:
        df["payment_group"] = df["primary_payment_type"]

    df["log_order_value"] = np.log1p(df["order_value"])

    for col in ["delay_days", "review_score", "freight_ratio", "log_order_value", "max_installments"]:
        sd = df[col].std(ddof=0)
        df[f"z_{col}"] = (df[col] - df[col].mean()) / (sd if sd > 0 else 1.0)

    return df


def build_design_matrix(df: pd.DataFrame, delay_col: str) -> pd.DataFrame:
    """Create design matrix with intercept, numeric predictors, and reference-coded dummies."""
    num_cols = [delay_col, "z_review_score", "z_freight_ratio", "z_log_order_value", "z_max_installments"]
    X_num = df[num_cols].astype(float)

    pay_dummies = pd.get_dummies(df["payment_group"], prefix="pay", dtype=float)
    if "pay_credit_card" in pay_dummies.columns:
        pay_dummies = pay_dummies.drop(columns=["pay_credit_card"])
    else:
        pay_dummies = pay_dummies.iloc[:, 1:]

    cat_dummies = pd.get_dummies(df["cat_group"], prefix="cat", dtype=float)
    if "cat_other" in cat_dummies.columns:
        cat_dummies = cat_dummies.drop(columns=["cat_other"])
    else:
        cat_dummies = cat_dummies.iloc[:, 1:]

    state_dummies = pd.get_dummies(df["state_group"], prefix="state", dtype=float)
    if "state_SP" in state_dummies.columns:
        state_dummies = state_dummies.drop(columns=["state_SP"])
    elif "state_other" in state_dummies.columns:
        state_dummies = state_dummies.drop(columns=["state_other"])
    else:
        state_dummies = state_dummies.iloc[:, 1:]

    X = pd.concat([X_num, pay_dummies, cat_dummies, state_dummies], axis=1)
    X = sm.add_constant(X, has_constant="add")
    return X


def fit_logit_with_diagnostics(
    df: pd.DataFrame, delay_col: str, model_label: str
) -> tuple[pd.DataFrame, dict[str, object]]:
    """Fit statsmodels GLM Binomial with HC3 SEs, compute VIFs, separation checks, and 5-fold CV AUC."""
    y = df["repeat_90d"].to_numpy(dtype=int)
    X = build_design_matrix(df, delay_col=delay_col)

    glm = sm.GLM(y, X, family=sm.families.Binomial()).fit(cov_type="HC3")
    ci = glm.conf_int()

    # VIF on predictors (excluding intercept)
    X_no_const = X.drop(columns=["const"])
    X_vals = X_no_const.to_numpy(dtype=float)
    vifs: dict[str, float] = {"const": float("nan")}
    for i, col in enumerate(X_no_const.columns):
        vifs[col] = float(variance_inflation_factor(X_vals, i))

    # Separation check: zero-event categorical levels & extreme predicted probabilities
    pred_probs = np.asarray(glm.predict(X), dtype=float)
    zero_event_cells: list[str] = []
    for col in ["payment_group", "cat_group", "state_group"]:
        grp = df.groupby(col)["repeat_90d"].agg(["count", "sum"])
        zeros = grp[grp["sum"] == 0].index.tolist()
        for z in zeros:
            zero_event_cells.append(f"{col}={z}(n={int(grp.loc[z, 'count'])})")

    # 5-fold stratified CV ROC-AUC (descriptive check only)
    folds = stratified_k_fold_indices(y, k=5, seed=SEED)
    oof_preds = np.empty(len(y), dtype=float)
    fold_aucs: list[float] = []
    for f in range(5):
        train_mask = folds != f
        val_mask = folds == f
        fold_glm = sm.GLM(y[train_mask], X.iloc[train_mask], family=sm.families.Binomial()).fit()
        val_p = np.asarray(fold_glm.predict(X.iloc[val_mask]), dtype=float)
        oof_preds[val_mask] = val_p
        fold_aucs.append(roc_auc_rank(y[val_mask], val_p))

    oof_auc = roc_auc_rank(y, oof_preds)

    coef_rows: list[dict[str, object]] = []
    for term in X.columns:
        coef = float(glm.params[term])
        se = float(glm.bse[term])
        c_low = float(ci.loc[term, 0])
        c_high = float(ci.loc[term, 1])
        coef_rows.append(
            {
                "model": model_label,
                "term": term,
                "log_odds": coef,
                "hc3_se": se,
                "z_stat": float(glm.tvalues[term]),
                "p_value": float(glm.pvalues[term]),
                "odds_ratio": float(np.exp(coef)),
                "or_ci_95_low": float(np.exp(c_low)),
                "or_ci_95_high": float(np.exp(c_high)),
                "vif": vifs.get(term, float("nan")),
                "n": int(len(df)),
                "events": int(y.sum()),
            }
        )

    diag = {
        "model": model_label,
        "n": int(len(df)),
        "events": int(y.sum()),
        "event_rate_pct": round(float(y.mean() * 100.0), 4),
        "converged": bool(glm.converged),
        "llf": round(float(glm.llf), 4),
        "aic": round(float(glm.aic), 4),
        "max_vif": round(float(np.nanmax(list(vifs.values()))), 4),
        "min_pred_prob": round(float(pred_probs.min()), 6),
        "max_pred_prob": round(float(pred_probs.max()), 6),
        "zero_event_cells": "; ".join(zero_event_cells) if zero_event_cells else "NONE",
        "cv_5fold_oof_auc": round(float(oof_auc), 4),
        "cv_5fold_mean_auc": round(float(np.mean(fold_aucs)), 4),
        "cv_5fold_sd_auc": round(float(np.std(fold_aucs, ddof=1)), 4),
    }
    return pd.DataFrame(coef_rows), diag


def run() -> None:
    """Execute Phase 4 OLS and logistic regression models and save results/04_*.csv."""
    RESULTS_DIR.mkdir(parents=True, exist_ok=True)
    con = duckdb.connect(str(DB_PATH), read_only=True)
    try:
        df_ols, df_wilson = run_delay_review_ols(con)
        df_rep = prepare_repeat_modeling_frame(con)
    finally:
        con.close()

    df_logit_late, diag_late = fit_logit_with_diagnostics(
        df_rep, delay_col="is_late", model_label="Logit_repeat90d_is_late"
    )
    df_logit_days, diag_days = fit_logit_with_diagnostics(
        df_rep, delay_col="z_delay_days", model_label="Logit_repeat90d_z_delay_days"
    )
    df_diag = pd.DataFrame([diag_late, diag_days])

    df_ols.to_csv(RESULTS_DIR / "04_ols_delay_review.csv", index=False)
    df_wilson.to_csv(RESULTS_DIR / "04_delay_bucket_wilson.csv", index=False)
    df_logit_late.to_csv(RESULTS_DIR / "04_logit_repeat_is_late.csv", index=False)
    df_logit_days.to_csv(RESULTS_DIR / "04_logit_repeat_delay_days.csv", index=False)
    df_diag.to_csv(RESULTS_DIR / "04_logit_diagnostics.csv", index=False)

    print("--- OLS Delay -> Review Score (Category FE, HC3 SE) ---")
    print(df_ols.to_string(index=False))
    print("\n--- Delay Bucket 1-2 Star Share (Wilson 95% CI) ---")
    print(df_wilson.to_string(index=False))
    print("\n--- Logistic Regression Diagnostics (Associational Only) ---")
    print(df_diag.to_string(index=False))
    print("\n--- Key Odds Ratios (Model 1: is_late) ---")
    print(
        df_logit_late[df_logit_late["term"] != "const"][
            ["term", "odds_ratio", "or_ci_95_low", "or_ci_95_high", "p_value", "vif"]
        ].head(12).to_string(index=False)
    )


if __name__ == "__main__":
    run()
