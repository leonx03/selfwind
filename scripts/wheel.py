"""Makes the package of Selfwind for pip: one wheel file.

    python scripts/wheel.py <folder> [version]

The wheel holds the Python package selfwind: its starter, python/selfwind/__init__.py of this repo, and in the folder js next
to it the package that scripts/build.ts writes. Its entry point names the command selfwind.
With a version the wheel and its package carry that version; without one, the version of package.json.
"""
import base64
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
USAGE = "usage: python scripts/wheel.py <folder> [version]"
VERSION = "(0|[1-9][0-9]*)[.](0|[1-9][0-9]*)[.](0|[1-9][0-9]*)"
WHEEL = "Wheel-Version: 1.0\nGenerator: selfwind scripts/wheel.py\nRoot-Is-Purelib: true\nTag: py3-none-any\n"
ENTRY = "[console_scripts]\nselfwind = selfwind:main\n"


def files_of(package, version):
    """The files of the wheel as (name, bytes), without its RECORD."""
    node = shutil.which("node")
    if node is None:
        raise SystemExit("node is not on the PATH, and scripts/build.ts needs it")
    with open(os.path.join(ROOT, "python", "selfwind", "__init__.py"), "rb") as f:
        files = [("selfwind/__init__.py", f.read())]
    with tempfile.TemporaryDirectory() as tmp:
        js = os.path.join(tmp, "js")
        subprocess.check_call([node, os.path.join(ROOT, "scripts", "build.ts"), js, version], stdout=subprocess.DEVNULL)
        for folder, _, names in os.walk(js):
            for name in names:
                path = os.path.join(folder, name)
                with open(path, "rb") as f:
                    files.append(("selfwind/js/" + os.path.relpath(path, js).replace(os.sep, "/"), f.read()))
    info = "selfwind-%s.dist-info/" % version
    metadata = "Metadata-Version: 2.1\nName: selfwind\nVersion: %s\nSummary: %s\nLicense: %s\nProject-URL: Repository, %s\nRequires-Python: >=3.8\n"
    files.append((info + "METADATA", (metadata % (version, package["description"], package["license"], package["repository"]["url"])).encode()))
    files.append((info + "WHEEL", WHEEL.encode()))
    files.append((info + "entry_points.txt", ENTRY.encode()))
    return files


def main(args):
    if len(args) not in (1, 2) or args[0].startswith("--"):
        print(USAGE, file=sys.stderr)
        return 2
    given = args[1] if len(args) == 2 else None
    if given is not None and not re.fullmatch(VERSION, given):
        print("the version is not three numbers with dots between them: " + given, file=sys.stderr)
        return 1
    with open(os.path.join(ROOT, "package.json"), "rb") as f:
        package = json.load(f)
    version = package["version"] if given is None else given
    if not re.fullmatch("[0-9]+([.][0-9]+)*", package["version"]):
        print("the version of package.json is no version for pip: " + package["version"], file=sys.stderr)
        return 1
    files = files_of(package, version)
    record = "selfwind-%s.dist-info/RECORD" % version
    lines = []
    for name, data in files:
        digest = base64.urlsafe_b64encode(hashlib.sha256(data).digest()).rstrip(b"=").decode()
        lines.append("%s,sha256=%s,%d" % (name, digest, len(data)))
    files.append((record, ("\n".join(lines + [record + ",,"]) + "\n").encode()))
    out = os.path.abspath(args[0])
    os.makedirs(out, exist_ok=True)
    path = os.path.join(out, "selfwind-%s-py3-none-any.whl" % version)
    with zipfile.ZipFile(path, "w") as wheel:
        for name, data in files:
            wheel.writestr(zipfile.ZipInfo(name, (1980, 1, 1, 0, 0, 0)), data, zipfile.ZIP_DEFLATED)
    print("made " + path)
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
