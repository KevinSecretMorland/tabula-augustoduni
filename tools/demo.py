"""Generate a pair of synthetic contours for local use in Tabula."""
from argparse import ArgumentParser
from math import cos, pi, sin
from pathlib import Path


def fracture(y, z):
    return 2.6 * sin(y * 0.21) + 1.7 * cos(y * 0.41) + 0.15 * z * sin(y * 0.15)


def contour(side, z):
    seam = [(fracture(y, z) + side * 0.15, y, z) for y in (-18 + i * 0.4 for i in range(91))]
    bottom, top = seam[0][0], seam[-1][0]
    outer = []
    for i in range(1, 113):
        angle = pi * i / 113
        fraction = (1 - cos(angle)) / 2
        y = -18 * cos(angle)
        x = (1 - fraction) * bottom + fraction * top + side * 35 * sin(angle) ** 0.65
        outer.append((x, y, z))
    return seam + outer[::-1]


def main():
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("output", nargs="?", type=Path, default=Path("demo-output"))
    args = parser.parse_args()
    args.output.mkdir(parents=True, exist_ok=True)
    for name, side in (("fragment-demo-A", -1), ("fragment-demo-B", 1)):
        with (args.output / f"{name}.xyz").open("w", encoding="ascii") as output:
            for layer in range(17):
                for x, y, z in contour(side, (layer - 8) * 0.5):
                    output.write(f"{x:.6f} {y:.6f} {z:.6f}\n")
    print(f"Deux nuages synthétiques créés dans {args.output.resolve()}.")


if __name__ == "__main__":
    main()
