"""Shared configuration, paths, constants, and seed for olist-retention-experimentation."""
from __future__ import annotations

from pathlib import Path

PROJECT_ROOT: Path = Path(__file__).resolve().parent.parent
DATA_DIR: Path = PROJECT_ROOT / "data"
DATA_RAW_DIR: Path = DATA_DIR / "raw"
DB_PATH: Path = DATA_DIR / "olist.duckdb"
SQL_DIR: Path = PROJECT_ROOT / "sql"
RESULTS_DIR: Path = PROJECT_ROOT / "results"
FIGURES_DIR: Path = PROJECT_ROOT / "figures"
TABLEAU_DIR: Path = PROJECT_ROOT / "tableau"
DOCS_DIR: Path = PROJECT_ROOT / "docs"
NOTEBOOKS_DIR: Path = PROJECT_ROOT / "notebooks"

SEED: int = 20260101

OLIST_TABLES: dict[str, str] = {
    "raw_customers": "olist_customers_dataset.csv",
    "raw_geolocation": "olist_geolocation_dataset.csv",
    "raw_order_items": "olist_order_items_dataset.csv",
    "raw_order_payments": "olist_order_payments_dataset.csv",
    "raw_order_reviews": "olist_order_reviews_dataset.csv",
    "raw_orders": "olist_orders_dataset.csv",
    "raw_products": "olist_products_dataset.csv",
    "raw_sellers": "olist_sellers_dataset.csv",
    "raw_product_category_name_translation": "product_category_name_translation.csv",
}

OLIST_DATASET_SLUG: str = "olistbr/brazilian-ecommerce"
OLIST_SOURCE_URL: str = "https://www.kaggle.com/datasets/olistbr/brazilian-ecommerce"
OLIST_LICENSE: str = "CC BY-NC-SA 4.0"

HILLSTROM_FILENAME: str = (
    "Kevin_Hillstrom_MineThatData_E-MailAnalytics_DataMiningChallenge_2008.03.20.csv"
)
HILLSTROM_URL: str = (
    "http://www.minethatdata.com/"
    "Kevin_Hillstrom_MineThatData_E-MailAnalytics_DataMiningChallenge_2008.03.20.csv"
)
HILLSTROM_LICENSE: str = "Public challenge dataset (Kevin Hillstrom / MineThatData)"
