"""CHANGELOG.md / CHANGELOG.ja.md から、ある版の節を取り出してリリースの本文にする。
python3 .github/scripts/release_notes.py            # plugin.json の版
python3 .github/scripts/release_notes.py 0.27.0     # 版を指定"""
import json, re, sys, pathlib

ROOT = pathlib.Path(__file__).resolve().parents[2]
PLUGIN = ROOT / "plugins/session-sync/.claude-plugin/plugin.json"
HEAD = re.compile(r"^## \[(\d+\.\d+\.\d+)\](?: - (\d{4}-\d{2}-\d{2}))?\s*$")


def plugin_version():
    return json.loads(PLUGIN.read_text(encoding="utf-8"))["version"]


def sections(name):
    """{版: 本文} を、ファイルに書かれた順の list で返す: [(版, 日付, 本文)]"""
    out, cur = [], None
    for line in (ROOT / name).read_text(encoding="utf-8").splitlines():
        m = HEAD.match(line)
        if m:
            cur = [m.group(1), m.group(2), []]
            out.append(cur)
        elif line.startswith("## "):
            cur = None
        elif cur is not None:
            cur[2].append(line)
    return [(v, d, "\n".join(b).strip()) for v, d, b in out]


def notes(version):
    parts = []
    for name in ("CHANGELOG.md", "CHANGELOG.ja.md"):
        body = next((b for v, _d, b in sections(name) if v == version), None)
        if body is None:
            raise SystemExit("{} に {} の節がありません".format(name, version))
        parts.append(body)
    return "{}\n\n---\n\n{}\n".format(parts[0], parts[1])


if __name__ == "__main__":
    sys.stdout.write(notes(sys.argv[1] if len(sys.argv) > 1 else plugin_version()))
