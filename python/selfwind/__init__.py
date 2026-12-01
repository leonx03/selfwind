"""Selfwind for pip: the command selfwind starts the JavaScript of Selfwind, which stands in the folder js next to this file."""
import os
import shutil
import subprocess
import sys

NO_NODE = "selfwind needs Node 24 or newer, and no node is on the PATH. Get it from https://nodejs.org"


def main():
    """Runs Selfwind with the node on the PATH and the arguments of this command, and gives its exit code."""
    node = shutil.which("node")
    if node is None:
        print(NO_NODE, file=sys.stderr)
        return 1
    entry = os.path.join(os.path.dirname(__file__), "js", "bin", "selfwind.js")
    child = subprocess.Popen([node, entry] + sys.argv[1:])
    while True:
        try:
            return child.wait()
        except KeyboardInterrupt:
            # Ctrl+C reaches Selfwind too. It ends by itself, and this command waits for that.
            pass
