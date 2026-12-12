#!/usr/bin/env python3
"""Extract and fingerprint the two unusual CWI SGFs from a pinned archive mirror."""
import argparse
import hashlib
import json
import re
import tarfile
from pathlib import Path

SOURCE_REPOSITORY = "dltldhs03-code/baduk-ai-lab"
SOURCE_COMMIT = "8c806a387a94b105cfbe04a59bae94b0a729cfbe"
SOURCE_PATH = "data/raw/cwi-pro-games.tgz"
SOURCE_GIT_BLOB = "483ec7664f6c0a772a59ddb5d631efd7bdb703bc"
TARGETS = {
    "1975-triple-ko": "triple_ko_4.sgf",
    "1993-eternal-life": "eternal_life_2.sgf",
}
MOVE_RE = re.compile(rb";([BW])\\[([a-s]{2})?\\]")

def sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()

def move_sequence(data: bytes):
    return [(m.group(1).decode("ascii"), (m.group(2) or b"").decode("ascii")) for m in MOVE_RE.finditer(data)]

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--archive", required=True)
    parser.add_argument("--output-dir", required=True)
    args = parser.parse_args()
    archive_path = Path(args.archive)
    output_dir = Path(args.output_dir)
    output_dir.mkdir(parents=True, exist_ok=True)
    archive_bytes = archive_path.read_bytes()
    extracted = {}
    with tarfile.open(archive_path, "r:gz") as tar:
        members = [m for m in tar.getmembers() if m.isfile()]
        for case_id, filename in TARGETS.items():
            matches = [m for m in members if m.name.replace("\\\\", "/").endswith("/unusual/" + filename) or m.name.replace("\\\\", "/") == "unusual/" + filename]
            if len(matches) != 1:
                raise SystemExit(f"{filename}: expected exactly one archive member, found {len(matches)}")
            stream = tar.extractfile(matches[0])
            if stream is None:
                raise SystemExit(f"could not read archive member {matches[0].name}")
            data = stream.read()
            out = output_dir / filename
            out.write_bytes(data)
            extracted[case_id] = {
                "archiveMember": matches[0].name,
                "savedFile": str(out),
                "byteLength": len(data),
                "sha256": sha256(data),
                "moveCount": len(move_sequence(data)),
                "moves": move_sequence(data),
            }

    root = Path(__file__).resolve().parents[1]
    fixture_paths = {
        "1975-triple-ko": root / "test/fixtures/kato-masao-cho-chikun-triple-ko-1975.sgf",
        "1993-eternal-life": root / "test/fixtures/rin-kaiho-komatsu-hideki-eternal-ko-1993.sgf",
    }
    for case_id, fixture in fixture_paths.items():
        project_bytes = fixture.read_bytes()
        project_moves = move_sequence(project_bytes)
        source_moves = extracted[case_id]["moves"]
        extracted[case_id]["projectFixtureByteLength"] = len(project_bytes)
        extracted[case_id]["projectFixtureSha256"] = sha256(project_bytes)
        extracted[case_id]["byteIdenticalToProjectFixture"] = project_bytes == (output_dir / TARGETS[case_id]).read_bytes()
        extracted[case_id]["moveSequenceIdenticalToProjectFixture"] = source_moves == project_moves
        extracted[case_id].pop("moves")

    report = {
        "schemaVersion": 1,
        "source": {
            "kind": "third-party GitHub mirror of CWI professional-game archive",
            "repository": SOURCE_REPOSITORY,
            "commit": SOURCE_COMMIT,
            "path": SOURCE_PATH,
            "gitBlobSha": SOURCE_GIT_BLOB,
            "archiveByteLength": len(archive_bytes),
            "archiveSha256": sha256(archive_bytes),
            "importantLimitation": "This is a third-party archived copy described by its repository as downloaded from CWI. It is not a direct download from CWI and does not prove byte identity with the current CWI server file.",
        },
        "files": extracted,
    }
    (output_dir / "cwi-archive-extraction-report.json").write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\\n", encoding="utf-8")
    print(json.dumps(report, ensure_ascii=False, indent=2))

if __name__ == "__main__":
    main()
