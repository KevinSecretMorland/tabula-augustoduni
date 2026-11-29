from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parent


def prepare_catalog():
    """Initialize an empty local catalogue on a fresh checkout."""
    directory = ROOT / "clouds"
    directory.mkdir(exist_ok=True)
    for name, default in (("catalog.json", "[]\n"), ("z-spacing.json", "{}\n")):
        try:
            with (directory / name).open("x", encoding="utf-8") as file:
                file.write(default)
        except FileExistsError:
            pass


if __name__ == "__main__":
    prepare_catalog()
    print("Tabula · http://127.0.0.1:8766", flush=True)
    handler = partial(SimpleHTTPRequestHandler, directory=str(ROOT))
    ThreadingHTTPServer(("127.0.0.1", 8766), handler).serve_forever()
