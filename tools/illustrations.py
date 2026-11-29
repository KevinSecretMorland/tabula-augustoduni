"""Rebuild the README illustrations using the synthetic geometry."""
from pathlib import Path

import matplotlib.pyplot as plt
import numpy as np
from matplotlib.collections import LineCollection

from demo import contour


OUTPUT = Path(__file__).resolve().parents[1] / "docs/images"
BACKGROUND, PANEL, INK, MUTED = "#141d20", "#192528", "#eff2ed", "#afbec0"
GRID, GOLD, CYAN = "#3e5456", "#e4b973", "#76deed"


def figure(title, subtitle):
    fig = plt.figure(figsize=(11, 5.5), facecolor=BACKGROUND)
    fig.text(0.064, 0.91, title, color=INK, fontsize=23, weight="semibold")
    fig.text(0.065, 0.851, subtitle, color=MUTED, fontsize=11)
    return fig


def style(axis, title, xlabel="X · unité synthétique", ylabel="Y · unité synthétique"):
    axis.set_facecolor(PANEL)
    axis.set_title(title, loc="left", color=INK, fontsize=12, pad=12)
    axis.set_xlabel(xlabel, color=MUTED, fontsize=9)
    axis.set_ylabel(ylabel, color=MUTED, fontsize=9)
    axis.tick_params(colors=MUTED, labelsize=8)
    axis.grid(color=GRID, alpha=0.52, linewidth=0.65)
    for spine in axis.spines.values():
        spine.set_color(GRID)


def save(fig, filename, note):
    fig.text(0.064, 0.055, note, color=MUTED, fontsize=9)
    fig.savefig(OUTPUT / filename, dpi=160, facecolor=BACKGROUND)
    plt.close(fig)


fig = figure("Du nuage 3D au profil 2D+", "Coupes successives et analyse locale d’un bord")
ax = fig.add_axes([0.075, 0.18, 0.41, 0.57], projection="3d")
style(ax, "Nuage coloré par couche", "X", "Y")
ax.set_zlabel("Z", color=MUTED, fontsize=9)
for dimension in (ax.xaxis, ax.yaxis, ax.zaxis):
    dimension.set_pane_color((0.1, 0.15, 0.16, 1))
for layer in range(17):
    points = np.array(contour(-1, (layer - 8) * 0.5))
    ax.scatter(*points.T, s=1.5, color=plt.cm.turbo_r(layer / 16), depthshade=False)
ax.set_box_aspect([1, 1, 0.58])
ax.view_init(24, -59)

ax = fig.add_axes([0.57, 0.19, 0.38, 0.56])
style(ax, "Superposition de cinq profils XY")
for layer in range(-2, 3):
    xy = np.array(contour(-1, layer * 0.5))[:91, :2]
    ax.plot(*xy.T, color=plt.cm.turbo_r((layer + 2) / 4), alpha=0.78, linewidth=1.5)
xy = np.array(contour(-1, 0))[29:48, :2]
ax.scatter(*xy.T, color=INK, s=14, zorder=5, label="Voisinage illustré")
ax.legend(loc="upper left", frameon=False, labelcolor=INK, fontsize=8)
ax.set_xlim(-6, 6)
save(fig, "atelier-coupes.png", "Géométrie synthétique · cinq couches fictives pour illustrer le principe 2D+")

fig = figure("Recherche de zones correspondantes", "Une paire de contours synthétiques et ses relations de voisinage")
ax = fig.add_axes([0.075, 0.19, 0.43, 0.56])
style(ax, "Deux fragments séparés dans la vue")
for side, color in [(-1, CYAN), (1, GOLD)]:
    xy = np.array(contour(side, 0))[:, :2]
    xy[:, 0] += side * 9
    ax.scatter(*xy.T, s=8, color=color, alpha=0.95)
    ax.scatter(*xy[26:68].T, s=17, color=color, edgecolors=INK, linewidths=0.4)
ax = fig.add_axes([0.58, 0.19, 0.37, 0.56])
style(ax, "Paires voisines le long du bord")
a, b = [np.array(contour(s, 0))[26:68, :2] + [s * 4, 0] for s in (-1, 1)]
ax.add_collection(LineCollection(list(zip(a[::4], b[::4])), colors=GRID, linewidths=1.1))
for points, color in ((a, CYAN), (b, GOLD)):
    ax.plot(*points.T, color=color, linewidth=1.6)
    ax.scatter(*points.T, s=11, color=color, zorder=4)
ax.set_xlim(-10, 10)
ax.set_ylim(-9, 10)
save(fig, "correspondances.png", "Paires tracées à titre explicatif · aucune prédiction ni mesure sur les scans archéologiques")
