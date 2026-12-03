"""Fetch MapTap daily scores for a roster and atomically write a JSON snapshot."""
import argparse
import json
import math
import os
import tempfile
from datetime import date, datetime, timezone
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

ENDPOINT = "https://us-central1-jjexperiment-12af6.cloudfunctions.net/getPublicProfile"


def extract_rounds(game):
    """Prefer detailed round data, with older summary rows as a fallback."""
    rounds = {}
    for key in ("rounds", "roundData"):
        for entry in game.get(key) or []:
            if not isinstance(entry, dict):
                continue
            number = entry.get("round", entry.get("roundNumber"))
            place = entry.get("cityName") or entry.get("targetCity") or rounds.get(number, {}).get("place", "")
            points = entry.get("score")
            if (type(number) is not int or not 1 <= number <= 5
                    or not isinstance(place, str)
                    or type(points) not in (int, float) or not 0 <= points <= 100):
                continue
            saved = rounds.setdefault(number, {})
            saved.update(number=number, place=place.strip(), points=points)
            for label, prefixes in (("pin", ("guess", "user")), ("target", ("city",))):
                for prefix in prefixes:
                    lat, lon = entry.get(prefix + "Lat"), entry.get(prefix + "Lng")
                    if (type(lat) in (float, int) and -90 <= lat <= 90
                            and type(lon) in (float, int) and -180 <= lon <= 180):
                        saved[label] = [round(lat, 3), round(lon, 3)]
                        break
            milliseconds = entry.get("timeSpent")
            if type(milliseconds) in (int, float) and math.isfinite(milliseconds) and milliseconds > 0:
                saved["ms"] = milliseconds
            distance = entry.get("distance")
            if type(distance) in (int, float) and math.isfinite(distance) and distance >= 0:
                rounds[number]["km"] = round(distance)
    return [rounds[n] for n in sorted(rounds)]


def daily_scores(profile, nickname):
    result = profile.get("result", {})
    if not result.get("success"):
        raise ValueError(f"{nickname}: {result.get('error', 'profile lookup failed')}")
    user = result["user"]
    history = user["gameHistory"] if "gameHistory" in user else {}
    if not isinstance(history, dict):
        raise ValueError(f"{nickname}: unexpected history format")
    rows = []
    for day, game in sorted(history.items()):
        score = game.get("finalScore")
        if score is None:
            continue
        if (type(score) not in (int, float) or not math.isfinite(score)
                or not 0 <= score <= 1000 or date.fromisoformat(day).isoformat() != day):
            raise ValueError(f"{nickname}: unexpected result on {day}")
        rows.append({"player": user.get("nickname") or nickname, "date": day, "score": score, "rounds": extract_rounds(game)})
    return rows


def fetch(nickname):
    payload = json.dumps({"data": {"nickname": nickname}}).encode()
    req = Request(ENDPOINT, data=payload, headers={"Content-Type": "application/json"})
    with urlopen(req, timeout=30) as response:
        return daily_scores(json.load(response), nickname)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("nickname", nargs="*", help="Every nickname to include in this snapshot")
    parser.add_argument("--output", type=Path, default=Path("scores.json"))
    parser.add_argument("--roster", type=Path, default=Path(__file__).with_name("roster.json"))
    args = parser.parse_args()
    rows = []
    seen = set()
    try:
        names = args.nickname or json.loads(args.roster.read_text())
        if not isinstance(names, list) or not all(isinstance(name, str) for name in names):
            raise ValueError("Roster must contain a list of nicknames")
        players = []
        for name in names:
            key = name.strip().casefold()
            if key and key not in seen:
                seen.add(key)
                results = fetch(name.strip())
                players.append(results[0]["player"] if results else name.strip())
                rows.extend(results)
        if not seen:
            raise ValueError("Supply at least one nickname")
        snapshot = {"updated_at": datetime.now(timezone.utc).isoformat(), "players": players, "scores": rows}
        with tempfile.NamedTemporaryFile(mode="w", dir=args.output.parent, delete=False) as f:
            temp = Path(f.name)
            try:
                if args.output.suffix == ".js":
                    f.write("window.clubData = ")
                json.dump(snapshot, f, separators=(",", ":"))
                f.write("\n")
                f.flush()
                f.close()
                os.replace(temp, args.output)
            finally:
                temp.unlink(missing_ok=True)
    except (HTTPError, URLError, TimeoutError, OSError, ValueError, KeyError, TypeError) as err:
        parser.exit(1, f"Sync failed: {err}\n")
    print(f"Wrote {len(rows)} daily scores to {args.output}")


if __name__ == "__main__":
    main()
