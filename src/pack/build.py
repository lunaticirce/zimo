"""Bundle the guest, self-test the ZIP offline, then replace the published file."""
import hashlib
import os
from pathlib import Path
import subprocess
import tempfile
import zipfile

PACK = Path(__file__).resolve().parent
ROOT = PACK.parent.parent
TARGET = ROOT / "zimo-mcp-v2.zip"


def build(tmp):
    out = tmp / "bundle"
    subprocess.run(["node", "pack.cjs", str(out)], cwd=PACK, check=True)
    sources = [PACK / "README.md", out / "server.cjs", PACK / "check.cjs",
               out / "THIRD-PARTY.txt"]
    archive = tmp / TARGET.name
    with zipfile.ZipFile(archive, "w") as z:
        for source in sources:
            if source.is_symlink() or not source.is_file():
                raise ValueError(f"Missing or linked file: {source.name}")
            # Stable names, dates and permissions across working trees.
            info = zipfile.ZipInfo("zimo-mcp/" + source.name, (2026, 12, 18, 0, 0, 0))
            info.create_system = 3
            info.external_attr = 0o100644 << 16
            z.writestr(info, source.read_bytes(), compress_type=zipfile.ZIP_DEFLATED,
                       compresslevel=9)

    with zipfile.ZipFile(archive) as z:
        z.extractall(tmp)
    result = subprocess.run(["node", "check.cjs"], cwd=tmp / "zimo-mcp",
                            env={k: os.environ[k] for k in ("PATH", "SystemRoot") if k in os.environ},
                            stdout=subprocess.PIPE, check=True, timeout=15)
    if "自检通过" not in result.stdout.decode("utf-8"):
        raise RuntimeError("Guest self-test failed")
    archive.replace(TARGET)
    print("Guest self-test passed")
    print(hashlib.sha256(TARGET.read_bytes()).hexdigest(), TARGET.name)


if __name__ == "__main__":
    with tempfile.TemporaryDirectory(dir=ROOT) as temp:
        build(Path(temp))
