"""Read the 14 source objects. Writes are allowed only under Demo/."""

import os
from pathlib import Path

import boto3
from botocore.config import Config

BUCKET = os.environ.get("VIKING_S3_BUCKET", "viking-dbx-s3")
REGION = os.environ.get("AWS_DEFAULT_REGION", "cn-northwest-1")
ENDPOINT = os.environ.get(
    "VIKING_S3_ENDPOINT", "https://s3.cn-northwest-1.amazonaws.com.cn"
)
CACHE = Path(os.environ.get("VIKING_S3_CACHE", "/home/ubuntu/viking-s3-cache"))
SOURCE_DIR = CACHE / "source"
ML_DIR = CACHE / "ml"
DEMO_PREFIX = "Demo/"

# S3 object name -> local table name. Source objects stay read-only.
SOURCE_OBJECTS = [
    ("kaptiotravel__itinerary__c.csv", "kaptiotravel__itinerary__c"),
    ("Dim_Lead.csv", "Dim_Lead"),
    ("dim_task_all.csv", "dim_task_all"),
    ("lead_tracking.csv", "lead_tracking"),
    ("fact_aliyun_cdr_detail.csv", "fact_aliyun_cdr_detail"),
    ("fact_customer_journey.csv", "fact_customer_journey"),
    ("fact_wechat_user_interaction.csv", "fact_wechat_user_interaction"),
    ("fact_wecom_customer_action.csv", "fact_wecom_customer_action"),
    ("dim_passenger.csv", "dim_passenger"),
    ("dim_coupon.csv", "dim_coupon"),
    ("payment_application__c.csv", "payment_application__c"),
    ("dim_event.csv", "dim_event"),
    ("complaint_log__c.csv", "complaint_log__c"),
    ("dim_pre_quote.csv", "dim_pre_quote"),
]

# Spec names used by the console, mapped onto the real S3 tables.
SPEC_VIEWS = {
    "kaptiotravel_itinerary_c": "kaptiotravel__itinerary__c",
    "payment_application_c": "payment_application__c",
    "complaint_log_c": "complaint_log__c",
}


def client():
    key = os.environ.get("AWS_ACCESS_KEY_ID", "").strip()
    secret = os.environ.get("AWS_SECRET_ACCESS_KEY", "").strip()
    if not key or not secret:
        raise RuntimeError("Set AWS_ACCESS_KEY_ID and AWS_SECRET_ACCESS_KEY")
    return boto3.client(
        "s3",
        region_name=REGION,
        endpoint_url=ENDPOINT,
        aws_access_key_id=key,
        aws_secret_access_key=secret,
        config=Config(s3={"addressing_style": "virtual"}, retries={"max_attempts": 8}),
    )


def assert_demo_key(key: str) -> None:
    if not key.startswith(DEMO_PREFIX) or key == DEMO_PREFIX:
        raise RuntimeError(f"Refusing to write outside {DEMO_PREFIX}: {key}")
    source_names = {name for name, _ in SOURCE_OBJECTS}
    if key.split("/")[-1] in source_names:
        raise RuntimeError(f"Refusing to overwrite a source object: {key}")


def head_sources(s3=None):
    s3 = s3 or client()
    out = {}
    for key, _table in SOURCE_OBJECTS:
        meta = s3.head_object(Bucket=BUCKET, Key=key)
        out[key] = {
            "etag": meta["ETag"],
            "size": meta["ContentLength"],
            "last_modified": meta["LastModified"].isoformat(),
        }
    return out
