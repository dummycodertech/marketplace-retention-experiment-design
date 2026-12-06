"""Phase 9: Independent pandas recomputation of the 8 headline numbers + run_metadata.json."""
from __future__ import annotations

import hashlib
import importlib.metadata
import json
import platform
import sys
from datetime import datetime, timezone

import numpy as np
import pandas as pd

from src.config import DATA_RAW_DIR, RESULTS_DIR, SEED


def sha256_file(path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def recompute_headlines_pandas() -> pd.DataFrame:
    """Recompute all 8 headline numbers directly from raw CSVs in pandas (independent of DuckDB)."""
    orders = pd.read_csv(
        DATA_RAW_DIR / "olist_orders_dataset.csv",
        parse_dates=[
            "order_purchase_timestamp",
            "order_delivered_customer_date",
            "order_estimated_delivery_date",
        ],
    )
    customers = pd.read_csv(DATA_RAW_DIR / "olist_customers_dataset.csv")
    items = pd.read_csv(DATA_RAW_DIR / "olist_order_items_dataset.csv")
    products = pd.read_csv(DATA_RAW_DIR / "olist_products_dataset.csv")
    trans = pd.read_csv(DATA_RAW_DIR / "product_category_name_translation.csv")
    reviews = pd.read_csv(
        DATA_RAW_DIR / "olist_order_reviews_dataset.csv",
        parse_dates=["review_creation_date", "review_answer_timestamp"],
    )

    max_purchase_ts = orders["order_purchase_timestamp"].max()

    # Pre-aggregate child tables in pandas
    items_cat = items.merge(products[["product_id", "product_category_name"]], on="product_id", how="left").merge(
        trans, on="product_category_name", how="left"
    )
    items_cat["cat"] = (
        items_cat["product_category_name_english"]
        .fillna(items_cat["product_category_name"])
        .fillna("unknown")
    )
    items_sorted = items_cat.sort_values(
        ["order_id", "price", "product_id", "order_item_id"],
        ascending=[True, False, True, True],
    )
    top_cat = items_sorted.drop_duplicates("order_id", keep="first")[["order_id", "cat"]]
    items_agg = items_cat.groupby("order_id", as_index=False)["price"].sum().rename(
        columns={"price": "order_value"}
    ).merge(top_cat, on="order_id", how="left")

    rev_sorted = reviews.sort_values(
        ["order_id", "review_answer_timestamp", "review_creation_date", "review_id"],
        ascending=[True, False, False, False],
    )
    rev_agg = rev_sorted.drop_duplicates("order_id", keep="first")[["order_id", "review_score"]]

    df = (
        orders.merge(customers[["customer_id", "customer_unique_id"]], on="customer_id", how="inner")
        .merge(items_agg, on="order_id", how="left")
        .merge(rev_agg, on="order_id", how="left")
    )
    df["is_delivered"] = (df["order_status"] == "delivered") & (df["order_delivered_customer_date"].notna())
    delivered = df[df["is_delivered"]].copy()
    delivered["delay_days"] = (
        delivered["order_delivered_customer_date"] - delivered["order_estimated_delivery_date"]
    ).dt.total_seconds() / 86400.0
    delivered["delay_cal_days"] = (
        delivered["order_delivered_customer_date"].dt.normalize()
        - delivered["order_estimated_delivery_date"].dt.normalize()
    ).dt.days

    # First delivered order per customer_unique_id
    first = (
        delivered.sort_values(["order_purchase_timestamp", "order_id"])
        .drop_duplicates("customer_unique_id", keep="first")
        .copy()
    )

    qualifying = df[~df["order_status"].isin(["canceled", "unavailable"])][
        ["customer_unique_id", "order_id", "order_purchase_timestamp"]
    ]
    joined = first[["customer_unique_id", "order_id", "order_delivered_customer_date"]].rename(
        columns={"order_id": "first_order_id", "order_delivered_customer_date": "first_delivery_date"}
    ).merge(qualifying, on="customer_unique_id", how="left")

    post_deliv = joined[
        (joined["order_id"] != joined["first_order_id"])
        & (joined["order_purchase_timestamp"] > joined["first_delivery_date"])
    ].copy()
    post_deliv["days_to_second"] = (
        post_deliv["order_purchase_timestamp"] - post_deliv["first_delivery_date"]
    ).dt.total_seconds() / 86400.0

    second_min = post_deliv.groupby("customer_unique_id", as_index=False)["days_to_second"].min()

    first["elig_90"] = first["order_delivered_customer_date"] + pd.Timedelta(days=90) <= max_purchase_ts
    first["elig_180"] = first["order_delivered_customer_date"] + pd.Timedelta(days=180) <= max_purchase_ts

    rep90_ids = set(post_deliv.loc[post_deliv["days_to_second"] <= 90.0, "customer_unique_id"])
    rep180_ids = set(post_deliv.loc[post_deliv["days_to_second"] <= 180.0, "customer_unique_id"])
    first["rep_90"] = first["customer_unique_id"].isin(rep90_ids).astype(int)
    first["rep_180"] = first["customer_unique_id"].isin(rep180_ids).astype(int)

    # H1: repeat_90d
    e90 = first[first["elig_90"]]
    h1_val = round(float(e90["rep_90"].mean() * 100.0), 4)
    # H2: repeat_180d
    e180 = first[first["elig_180"]]
    h2_val = round(float(e180["rep_180"].mean() * 100.0), 4)
    # H3: median days to second order
    h3_val = round(float(second_min["days_to_second"].median()), 4)
    # H4: late rate
    h4_val = round(float((delivered["delay_days"] > 0).mean() * 100.0), 4)
    # H5: 8+ days late minus early 1-2 star share (pp)
    rev_deliv = delivered[delivered["review_score"].notna()].copy()
    early_low = float((rev_deliv.loc[rev_deliv["delay_cal_days"] < 0, "review_score"] <= 2).mean() * 100.0)
    late8_low = float((rev_deliv.loc[rev_deliv["delay_cal_days"] >= 8, "review_score"] <= 2).mean() * 100.0)
    h5_val = round(late8_low - early_low, 4)
    # H6: 4-5 star minus 1-2 star repeat_90d (pp)
    low_rep = float(e90.loc[e90["review_score"].isin([1, 2]), "rep_90"].mean() * 100.0)
    high_rep = float(e90.loc[e90["review_score"].isin([4, 5]), "rep_90"].mean() * 100.0)
    h6_val = round(high_rep - low_rep, 4)
    # H7: top repeat_90d category (n >= 300)
    cat_grp = e90.groupby("cat")["rep_90"].agg(["count", "mean"])
    cat_top = cat_grp[cat_grp["count"] >= 300].sort_values(["mean", "count"], ascending=False).iloc[0]
    h7_val = round(float(cat_top["mean"] * 100.0), 4)
    # H8: revenue share from 2+ delivered order customers
    cust_val = delivered.groupby("customer_unique_id").agg(
        orders=("order_id", "nunique"), val=("order_value", "sum")
    )
    h8_val = round(float(cust_val.loc[cust_val["orders"] >= 2, "val"].sum() / cust_val["val"].sum() * 100.0), 4)

    sql_headlines = pd.read_csv(RESULTS_DIR / "03_headline_candidates.csv").set_index("candidate_id")
    recomputed = {
        "H1": h1_val,
        "H2": h2_val,
        "H3": h3_val,
        "H4": h4_val,
        "H5": h5_val,
        "H6": h6_val,
        "H7": h7_val,
        "H8": h8_val,
    }

    rows = []
    for cid, pd_val in recomputed.items():
        sql_val = round(float(sql_headlines.loc[cid, "numeric_value"]), 4)
        matched = abs(pd_val - sql_val) <= 0.005
        rows.append(
            {
                "candidate_id": cid,
                "metric_name": str(sql_headlines.loc[cid, "metric_name"]),
                "sql_numeric_value": sql_val,
                "pandas_recomputed_value": pd_val,
                "matched": bool(matched),
            }
        )
    df_out = pd.DataFrame(rows)
    df_out.to_csv(RESULTS_DIR / "09_independent_recomputation.csv", index=False)
    print("--- Independent Pandas Recomputation vs SQL Headlines ---")
    print(df_out.to_string(index=False))
    if not df_out["matched"].all():
        raise AssertionError("Mismatch between SQL headline candidates and pandas recomputation!")
    return df_out


def write_run_metadata() -> None:
    """Write results/run_metadata.json with versions, seed, and raw data hashes."""
    pkgs = [
        "duckdb",
        "pandas",
        "numpy",
        "scipy",
        "statsmodels",
        "matplotlib",
        "nbformat",
        "nbconvert",
        "pytest",
        "pyyaml",
        "python-dotenv",
        "anthropic",
        "requests",
        "kagglehub",
    ]
    versions = {}
    for p in pkgs:
        try:
            versions[p] = importlib.metadata.version(p)
        except importlib.metadata.PackageNotFoundError:
            versions[p] = "NOT_INSTALLED"

    raw_hashes = {}
    for csv_path in sorted(DATA_RAW_DIR.glob("*.csv")):
        raw_hashes[csv_path.name] = {
            "bytes": csv_path.stat().st_size,
            "sha256": sha256_file(csv_path),
        }

    meta = {
        "generated_utc": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "python_version": sys.version.split()[0],
        "platform": platform.platform(),
        "seed": SEED,
        "package_versions": versions,
        "raw_data_hashes": raw_hashes,
    }
    out_path = RESULTS_DIR / "run_metadata.json"
    out_path.write_text(json.dumps(meta, indent=2), encoding="utf-8")
    print(f"Wrote {out_path}")


def run() -> None:
    RESULTS_DIR.mkdir(parents=True, exist_ok=True)
    recompute_headlines_pandas()
    write_run_metadata()


if __name__ == "__main__":
    run()
