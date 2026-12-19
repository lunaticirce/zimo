"""Build the single-file game from the public sources and the portable guest."""
import base64
import hashlib
import json
from pathlib import Path

SRC = Path(__file__).resolve().parent
ROOT = SRC.parent


def read(name):
    return (SRC / name).read_text(encoding="utf-8")


def inject(text, marker, value):
    if text.count(marker) != 1:
        raise ValueError(f"Expected one {marker!r} placeholder")
    return text.replace(marker, value)


def build():
    packs = [json.loads(read(f"solo-{letter}.json")) for letter in "abc"]
    data = ("const PACKS=" + json.dumps(packs, ensure_ascii=False)
            + ";\nconst EXTRA=" + read("extra.json") + ";\n" + read("bag.js"))
    peer = read("vendor/peerjs.min.js").split("//# sourceMappingURL=")[0]
    scripts = ("game.js", "round.js", "relay.js", "net.js", "tea.js")
    app = "\n;\n".join(read(name) for name in scripts)
    digest = hashlib.sha256((ROOT / "zimo-mcp-v3.zip").read_bytes()).hexdigest()
    app = inject(app, "@SEAT_SHA256@", digest)
    if any("</script" in code.lower() for code in (peer, data, app)):
        raise ValueError("Embedded code or puzzle data would close a script tag")

    font = base64.b64encode((SRC / "ink.woff2").read_bytes()).decode("ascii")
    css = inject(read("game.css") + read("tea.css"), "@FONT@", font)
    notices = read("OFL.txt") + "\n" + read("vendor/peerjs-LICENSE.txt")
    page = read("table.html")
    for marker, body in (
        ("/*STYLE*/", css),
        ("<!--BACKDROP-->", read("scene.svg")),
        ("<!--HOST-->", read("host.svg")),
        ("/*PEER*/", peer),
        ("/*DATA*/", data),
        ("/*APP*/", app),
        ("</html>", "<!--\n" + notices + "\n-->\n</html>"),
    ):
        page = inject(page, marker, body)
    (ROOT / "index.html").write_bytes(page.encode("utf-8"))
    print("Built index.html with guest SHA-256", digest)


if __name__ == "__main__":
    build()
