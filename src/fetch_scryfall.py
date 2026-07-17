"""Download Scryfall Oracle Cards bulk data into data/oracle-cards.json."""

import json
import sys
from pathlib import Path

import requests

BULK_DATA_URL = "https://api.scryfall.com/bulk-data"
DATA_DIR = Path(__file__).resolve().parent.parent / "data"


def get_oracle_cards_url() -> str:
    """Query the Scryfall bulk-data index for the Oracle Cards download URI."""
    resp = requests.get(BULK_DATA_URL, timeout=30)
    resp.raise_for_status()
    for entry in resp.json()["data"]:
        if entry["type"] == "oracle_cards":
            return entry["download_uri"]
    raise RuntimeError("oracle_cards entry not found in Scryfall bulk-data index")


def download(dest: Path | None = None, force: bool = False) -> Path:
    dest = dest or DATA_DIR / "oracle-cards.json"
    if dest.exists() and not force:
        print(f"  {dest} already exists, skipping (use --force to re-download)")
        return dest

    dest.parent.mkdir(parents=True, exist_ok=True)
    url = get_oracle_cards_url()
    print(f"  Downloading Oracle Cards from {url} ...")
    resp = requests.get(url, timeout=300, stream=True)
    resp.raise_for_status()

    size = 0
    with open(dest, "wb") as f:
        for chunk in resp.iter_content(chunk_size=1 << 20):
            f.write(chunk)
            size += len(chunk)
    print(f"  Saved {dest} ({size / 1e6:.1f} MB)")

    cards = json.loads(dest.read_text(encoding="utf-8"))
    print(f"  Total cards in file: {len(cards)}")
    return dest


if __name__ == "__main__":
    force = "--force" in sys.argv
    download(force=force)
