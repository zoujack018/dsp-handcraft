# Dyson Sphere Program building spacing, collisions, latitude

Why a blueprint collides at another latitude, how tightly buildings pack, how big collision boxes are, how high Matrix Labs stack, and beltless blueprints.

Web page: https://dspbp.com/en/tips/buildings/

## Buildings, collisions and latitude

### How many Matrix Labs can I stack?

Key number: 3 ~ 15 levels

You can stack 3 at the start. Researching Vertical Construction allows more, up to 15.

Only the lowest lab can take sorters. Feed matrices and inputs from the bottom, and they pass up on their own. Products pass down, and you take them from the bottom.

The whole stack can only do one research or one recipe.

### How many Depots or Storage Tanks can I stack?

Key number: 2 ~ 8 levels

Vertical Construction adds levels. Depots and Storage Tanks stack 2 high at the start, plus 1 per level of the tech. Splitters follow the same limit.

Matrix Labs use the same tech but count separately: 3 at the start, plus 2 per level. How high each level lets you stack:

- Start: Depot, Storage Tank 2, Matrix Lab 3
- Level 1: Depot, Storage Tank 3, Matrix Lab 5
- Level 2: Depot, Storage Tank 4, Matrix Lab 7
- Level 3: Depot, Storage Tank 5, Matrix Lab 9
- Level 4: Depot, Storage Tank 6, Matrix Lab 11
- Level 5: Depot, Storage Tank 7, Matrix Lab 13
- Level 6 (max): Depot, Storage Tank 8, Matrix Lab 15

Going over shows “Max vertical height reached”. When pasting a blueprint, levels above the limit cannot be placed either.

To see the current limit, look at “Vertical Layers” in the Technology Tree: its three rows are Conveyor Belt, Depot / Splitter, and Lab.

### Are upgraded buildings bigger?

No, they are the same size. Plane Smelter and Negentropy Smelter match the Arc Smelter; Assembling Machine Mk.II, Mk.III and Re-composing Assembler match Mk.I; Self-evolution Lab matches the Matrix Lab; Quantum Chemical Plant matches the Chemical Plant.

So when you swap in higher tiers, spacing stays the same as for the basic ones.

### Why does it collide at another latitude?

Key number: 28.8°

Cells on a planet are equally tall north to south, but narrower east to west the farther you go from the equator. The number of cells around the planet drops in latitude bands (on a radius-200 planet: 1,000 at the equator, 800 from 28.8°, 600 from 46.8°, and so on), and cells also narrow within each band. Buildings keep their size, so buildings packed a given number of cells apart east to west end up closer together at high latitude and can collide. Chemical Plants side by side 7 cells apart only fit near the equator; 8 cells apart fit almost anywhere.

Figure: Two Chemical Plants 7 cells apart east to west in the same blueprint: near the equator they fit; at high latitude the cells are narrower east to west, so 7 cells is a shorter distance, the buildings keep their size, and they collide.

A blueprint must also lie entirely within one latitude band, so the taller it is north to south, the fewer latitudes it can go to. How far from the equator a blueprint of each height can go:

- 10 rows or fewer: Farthest latitude 82.8°
- 11 to 15 rows: Farthest latitude 75.6°
- 16 to 25 rows: Farthest latitude 64.8°
- 26 to 50 rows: Farthest latitude 46.8°
- More than 50 rows: Farthest latitude 28.8°

### How tightly can buildings be packed?

Key number: 3 / 4 / 7 cells

The same building side by side, lowest center-to-center distance in cells (at the equator):

- Arc Smelter: Cells apart 3
- Oil Refinery: Cells apart 3
- Assembling Machine Mk.I: Cells apart 4
- Matrix Lab: Cells apart 5
- Chemical Plant: Cells apart 7
- Miniature Particle Collider: Cells apart 9

An assembler next to a smelter or a Satellite Substation needs only 3. Two rows of assemblers with only a 1-cell belt aisle between them do not collide. Two Satellite Substations collide even diagonally close, because the top disc is wider than the base. Away from the equator, east-west spacing gets tighter (see the latitude note above).

How high Matrix Labs stack depends on Vertical Construction: levels 1 to 6 allow 5, 7, 9, 11, 13 and 15.

### Beltless blueprint not connected?

Key number: √5 m

In a beltless blueprint the sorters link to belts across a gap. Build it once, then dismantle all the belts and paste it again in the same spot; only then do all the sorters connect. If it uses logistics stations, the re-paste leaves a short gap between each station and its belts: fill it in with a belt by hand.

The reason: when a sorter is built, its link to a belt more than √5 m (about 2.2 m) away is dropped; when the belts are pasted again, the new belts redo all their links.

### How does the game decide whether a pasted blueprint collides?

Key number: 3.5 m

Every building has a few invisible build boxes. When you paste, the game tests them exactly against other buildings' boxes with no margin, so even a slight overlap counts. Belts are checked only with a small sphere of radius 0.23 m, 0.2 m above each node. Sorters only collide with other sorters, not with belts or the things they connect.

Two distance rules come on top: power facilities (Tesla Towers, Satellite Substations, power plants and so on) need at least 3.5 m between centers, and logistics stations have their own [minimum spacing](https://dspbp.com/en/tips/stations/#station-distance).

### How big are the buildings' collision boxes?

Key number: 3.04 cells

Build box sizes from the game data, in cells, which are more exact than the footprint drawn on the ground: Assembling Machine 3.04 square, so two assemblers 3 cells apart collide and need 4; Arc Smelter 2.31; Chemical Plant 6.61 × 3.50, and the Quantum Chemical Plant is the same size; Oil Refinery 2.79 × 5.73; Miniature Particle Collider 8.20 × 4.71; Fractionator 3.58 square, about 0.3 cells wider than its 3×3 footprint on each side; logistics stations are a cross 6.37 cells across with empty corners; a Satellite Substation's base is only 2.12 × 2.39, but 6 to 7 m up it has a top disc 5.49 cells square, which is why two substations collide even diagonally close.
