#!/usr/bin/env python3
"""Load S3 source tables, score _ML tables, publish results under Demo/."""

import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent


def run(script):
    print(f"== {script}", flush=True)
    subprocess.check_call([sys.executable, str(HERE / script)])


def main():
    run("load_s3.py")
    run("score_ml.py")
    run("publish_s3.py")


if __name__ == "__main__":
    main()
