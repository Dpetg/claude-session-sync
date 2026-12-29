"""変更履歴のテスト: python3 tests/test_changelog.py
plugin.json の版が CHANGELOG.md と CHANGELOG.ja.md の両方にあり、2 つの版の並びがそろっていること。"""
import sys, pathlib
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent / ".github/scripts"))
import release_notes as rn

ver = rn.plugin_version()
en, ja = rn.sections("CHANGELOG.md"), rn.sections("CHANGELOG.ja.md")
key = lambda v: tuple(int(x) for x in v.split("."))
for name, secs in (("CHANGELOG.md", en), ("CHANGELOG.ja.md", ja)):
    vs = [v for v, _d, _b in secs]
    assert vs, name
    assert vs[0] == ver, "{} のいちばん上の版 {} が plugin.json の版 {} と違います。新しい版の節を足してください".format(name, vs[0], ver)
    assert vs == sorted(vs, key=key, reverse=True) and len(set(vs)) == len(vs), "{} の版が新しい順に並んでいません: {}".format(name, vs)
    assert all(d for _v, d, _b in secs), "{} に日付の無い版があります".format(name)
    assert all(b for _v, _d, b in secs), "{} に中身の無い版があります".format(name)
assert [(v, d) for v, d, _b in en] == [(v, d) for v, d, _b in ja], "CHANGELOG.md と CHANGELOG.ja.md の版・日付が違います"
body = rn.notes(ver)
assert body.strip() and "---" in body
print("OK")
