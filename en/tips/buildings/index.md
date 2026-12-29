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

Cells on a planet are equally tall north to south, but not equally wide east to west. The farther from the equator, the narrower they get. At certain latitudes the number of cells around the planet drops, so cells are suddenly wide again, and then start to narrow once more. The strip between two of these latitudes is called a band. On a radius-200 planet there are 1,000 cells around the equator, 800 from 28.8°, 600 from 46.8°, and so on. Buildings keep their size, so where cells are narrow, buildings packed a given number of cells apart east to west end up closer together and can collide. Chemical Plants side by side 7 cells apart only fit in the part of each band nearest the equator; 8 cells apart fit anywhere within 75° of the equator.

Figure: Two Chemical Plants 7 cells apart east to west in the same blueprint: near the equator they fit; at some latitudes the cells are narrower east to west, so 7 cells is a shorter distance, the buildings keep their size, and they collide.

A blueprint must also lie entirely within one latitude band, so the taller it is north to south, the fewer latitudes it can go to. One copied across two bands is the exception: paste it across a line between bands, where the two cell counts have the same ratio as where you copied it. The table shows the limit for each height within one band. Wide layouts or closely spaced buildings may need to stay nearer the equator.

- 10 rows or fewer: Farthest latitude 82.8°
- 11 to 15 rows: Farthest latitude 75.6°
- 16 to 25 rows: Farthest latitude 64.8°
- 26 to 50 rows: Farthest latitude 46.8°
- 51 to 161 rows: Farthest latitude 28.8°
- 162 rows or more: Farthest latitude Too tall for one band°

### How many meters is one grid cell?

North to south, one cell is about 1.26 m everywhere. At the equator it is just as wide east to west.

Away from the equator, the east-west direction is split into bands by latitude. Within a band, cells get narrower toward the poles, then suddenly widen past the boundary line. Between 80° south and north, they are roughly 1 m to 1.5 m. See [why it collides at another latitude](https://dspbp.com/en/tips/buildings/#latitude).

This is how big a whole planet is:

- Once around the equator: Cells 1000, Meters about 1258
- Equator to the South or North Pole: Cells 250, Meters about 314

For meter values written in the game, multiply by 0.8 to get roughly the number of cells (north to south, or near the equator): 10 m is about 8 cells, and 80 m is about 64 cells.

### How tightly can buildings be packed?

Key number: 3 / 4 / 7 cells

The same building side by side east to west, not rotated, lowest center-to-center distance in cells (at the equator):

- Arc Smelter: Cells apart 3
- Oil Refinery: Cells apart 3
- Assembling Machine Mk.I: Cells apart 4
- Matrix Lab: Cells apart 5
- Chemical Plant: Cells apart 7
- Miniature Particle Collider: Cells apart 9

An assembler next to a smelter or a Satellite Substation needs only 3. Two rows of assemblers with only a 1-cell belt aisle between them do not collide. Two Satellite Substations collide even diagonally close, because the top disc is wider than the base. Chemical Plants, Oil Refineries and Miniature Particle Colliders are longer one way: in a north-south line, or all turned 90° and placed east to west, they need 4, 6 and 5 cells. Away from the equator, east-west spacing gets tighter at some latitudes (see the latitude note above).

How high Matrix Labs stack depends on Vertical Construction: levels 1 to 6 allow 5, 7, 9, 11, 13 and 15.

### How big an area do Mining Machines cover?

The Advanced Mining Machine covers more, about 4 times the area of a regular Mining Machine.

The range of both miners:

- Mining Machine: Shape Sector, about 86° wide, Size Radius 7.75 m
- Advanced Mining Machine: Shape Rectangle, Size 15.5 out, 12.5 wide m

Both ranges sit on one side of the machine, not centered on it. The Advanced Mining Machine’s area is about 12×10 grid cells at the equator.

One miner can only mine one resource. Its speed goes by how many veins it covers. See [how much a miner mines](https://dspbp.com/en/tips/recipes/#miner-rate).

### How do I turn a miner slightly to cover more veins?

Hold Shift while placing it. The miner stops snapping to the grid, so you can move it anywhere.

While holding Shift, press the rotate key (R by default). Instead of jumping 90° each time, the machine turns slowly and smoothly as long as you hold it. Tap for a tiny turn. The Advanced Mining Machine works the same way.

When it covers the most veins, keep Shift held and click. If you let go, the angle stays but the position jumps back to the grid.

If you changed your keys, look for “Switch grid snap mode (Mining Machine, Tesla Tower, etc.)” in the settings.

### How do I place a Water Pump? Which oceans can it pump?

Put it on the shore: the body end stands on land and the intake end reaches out over the sea. It can’t be placed fully on land or out in the middle of the sea.

If it won’t line up with the shoreline, hold Shift and press the rotate key to turn it a little at a time. Click without letting go of Shift. If you let go, it snaps to the nearest straight direction.

Spots covered or filled with Foundation no longer count as sea. A Water Pump can’t go there.

Only water and Sulfuric Acid oceans can be pumped. Lava and Maroonfrost’s ice lakes can’t. See [which planets to pump on](https://dspbp.com/en/tips/stars-planets/#planet-liquids). For the output of one pump, see [how much a Water Pump pumps](https://dspbp.com/en/tips/recipes/#pump-rate).

### What can I build on a Gas Giant?

Only Orbital Collectors. You can’t build Belts, factories or logistics stations. Ice Giants are the same.

A Gas Giant has no ground, so you can only fly above it. Blueprints don’t work either. You place collectors by hand, one at a time.

Collectors can only go at the equator. And you can’t place a collector on any other kind of planet.

Vessels haul away what they collect. Put Vessels in an Interstellar Logistics Station somewhere else and set the item to “Remote Receiver”. It will send ships to pick it up.

For how many fit, see [collectors on one gas giant](https://dspbp.com/en/tips/stars-planets/#gas-giant-collectors).

### How far from the mecha can I place buildings?

80 m, which is about 64 grid cells at the equator. Beyond that you get “Out of building range”.

Belts, Sorters, Foundation, dismantling and upgrading all use the same distance, and no tech extends it. Placing an Orbital Collector on a Gas Giant is the exception. It reaches about 196 m.

Blueprints are not limited by this. You can paste the ghosts far away first, and drones build them once the mecha gets within 80 m.

### How do I build a whole row at once?

Hold a building, then hold the left button and drag. Release to build. The number in brackets next to your mouse is the count.

One drag makes a row due east-west or north-south. Use these while dragging:

- Change spacing: Equals key widens, minus key narrows. Tab toggles
- Fill an area: Hold Ctrl
- Cancel: Right-click

A row holds up to 15 buildings. Only Tesla Tower, Wind Turbine, Solar Panel, Accumulator and Ray Receiver can fill an area, up to 15 each way. Tesla Towers and Wind Turbines default to one every 10 grid cells.

You cannot drag Splitters, Spray Coaters, Mining Machines, Oil Extractors, logistics stations, Wireless Power Towers, Satellite Substations and the like. If any one in the row is red (including not carrying enough buildings), none of the row gets built. The keys are the default ones.

### Do I have to clear trees and rocks to build?

No. Place the building right on trees and rocks. When it is built, whatever it covers or touches is cleared automatically.

Cleared ones give no materials such as Log or Stone. They only go into “Collected Vegetation”, and you can plant them back later. If you want the materials, harvest them with right-click first, then build.

### A vein blocks my building. What do I do?

Veins block buildings, and the message is “Collide with other object”. Move the building a bit, or bury the ore first.

Press the number key 9 to open “Environment Modification” and select Foundation. One button next to it switches between two modes and shows the mode in use now. Click it to change to the other mode:

- Bury Veins: For burying ore. Brush Foundation over the vein (it uses up Foundation), then build. Newly placed Mining Machines cannot reach buried ore.
- Restore Veins: For bringing it back up. Dismantle the building on top, then brush Foundation over the same spot again.

The ore does not disappear. After burying, click the button back to “Restore Veins”. It does not switch back by itself, and the next Foundation you lay would bury veins too.

### What do the Foundation toolbar buttons do?

Press the number key 9 to open “Environment Modification” and select Foundation. The buttons next to it only have icons. Hover over one to see its name:

- Lay Foundation/without decoration: Only levels the ground. No pattern.
- Lay Foundation/with decoration: Levels and adds a pattern. Click again while selected to pick the pattern. Hover over it and a color button pops up.
- Restore Veins: This is the default. Veins stay on the surface. Lay again over veins you buried and they come back.
- Bury Veins: The same button as “Restore Veins”. Click to switch. Foundation you lay now sinks veins underground, and newly placed Mining Machines cannot reach them. Machines that were already mining them are not affected.
- Preserve Vegetation: Off by default, so trees and rocks are collected wherever you lay. Turn it on and they stay.
- Restore Terrain: Removes Foundation you have laid. See [how to remove it](https://dspbp.com/en/tips/buildings/#foundation-remove).
- Collected Vegetation: Collected trees and rocks are stored here. Click one to plant it back.

While laying, press the equals and minus keys to change the area size, up to 10×10. Hold Shift and drag to lay a straight line exactly east-west or north-south. All three are default keys.

Changing the color or pattern on a tile that already has Foundation costs no more Foundation.

With Sandbox Tools on, “Restore Terrain” and “Collected Vegetation” are hidden and replaced by buttons that act on the whole planet.

### How do I remove Foundation laid by mistake?

Dismantle Mode cannot remove Foundation. Press the number key 9 to open “Environment Modification” and choose this:

- Restore Terrain: Hold the left button and brush over the laid area.

The Foundation you used returns to you. Seas and high or low ground go back to how they were. How much Soil Pile this uses up, or gives back to you, is shown next to your mouse.

Trees and rocks that grew there and were later collected are planted back, as long as “Collected Vegetation” still has the same kind.

You cannot brush the ground under a building or the ring right around it. Dismantle the building first.

Before brushing, check the “Restore Veins / Bury Veins” button. If it now shows “Bury Veins”, the veins you brush sink underground.

In Sandbox Mode with Sandbox Tools on, this brush is not there.

### Beltless blueprint not connected?

Key number: √5 m

In a beltless blueprint the sorters link to belts across a gap. Build it once, then dismantle all the belts and paste it again in the same spot; only then do all the sorters connect. If it uses logistics stations, the re-paste leaves a short gap between each station and its belts: fill it in with a belt by hand.

The reason: when a sorter is built, its link to a belt more than √5 m (about 2.2 m) away is dropped; when the belts are pasted again, the new belts redo all their links.

### How does the game decide whether a pasted blueprint collides?

Key number: 3.5 m

Every building has a few invisible build boxes. When you paste, the game tests them exactly against other buildings' boxes with no margin, so even a slight overlap counts. Belts are checked only with a small sphere of radius 0.23 m, 0.2 m above each node. Within one blueprint, sorters only collide with other sorters, not with belts or buildings. Touching something already built also counts, except the two things they connect.

Some buildings are also checked by the distance between centers. For example, power facilities (Tesla Towers, Satellite Substations, power plants and so on) need at least 3.5 m, two Wind Turbines need at least 10.5 m, and logistics stations have their own [minimum spacing](https://dspbp.com/en/tips/stations/#station-distance).

### How big are the buildings' collision boxes?

Key number: 3.04 cells

Build box sizes from the game data, in cells, which are more exact than the footprint drawn on the ground: Assembling Machine 3.04 square, so two assemblers 3 cells apart collide and need 4; Arc Smelter 2.31; Chemical Plant 6.61 × 3.50, and the Quantum Chemical Plant is the same size; Oil Refinery 2.79 × 5.73; Miniature Particle Collider 8.20 × 4.71; Fractionator 3.58 square, about 0.3 cells wider than its 3×3 footprint on each side; logistics stations are a cross 6.37 cells across with empty corners; a Satellite Substation's base is only 2.12 × 2.39, but 6 to 7 m up it has a top disc 5.49 cells square, which is why two substations collide even diagonally close.
