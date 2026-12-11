# Dyson Sphere Program belts and sorters: throughput, stacking

How much one belt carries, whether a belt can pass over buildings, why a merging belt connects one side, whether longer sorters are slower, and how high Pile Sorters and pilers stack.

Web page: https://dspbp.com/en/tips/belts/

## Belts, sorters and pilers

### How much can one belt carry?

Key number: 7,200/min

With single-layer cargo, Conveyor Belt Mk.III moves 30 items per second (1,800 per minute), Mk.II 12 per second (720) and Mk.I 6 per second (360). Cargo stacks up to 4 high, so a fully stacked Mk.III belt carries 7,200 per minute.

Stacking comes from Pile Sorters, Automatic Pilers or logistics station output; Sorter Mk.I, Mk.II and Mk.III always put single items on the belt.

### Can a belt pass over buildings?

Key number: level 3+

Yes. A raised belt in a blueprint can pass over these buildings, at these lowest heights:

- Arc Smelter: Lowest level 3
- Single Matrix Lab: Lowest level 3
- Chemical Plant: Lowest level 3
- Chemical Plant, tall-tower end: Lowest level 5
- Assembling Machine Mk.III: Lowest level about 3.6
- Tesla Tower: Lowest level 4.5
- Depot Mk.I: Lowest level 2
- Automatic Piler cell and the next cell downstream: Lowest level 2
- Automatic Piler upstream cell: Lowest level 1

A Satellite Substation has a top disc wider than its base: right above it you need level 5.5, and the ring 2 cells from its center sits under the disc, so belts there can go no higher than level 4. Belts can also pass over sorters.

### Do belts joined end to end connect?

No. Two pieces end to end in the same direction still paste as two pieces, and items do not flow from the first to the second. The blueprint has to say they are linked.

### Why does only one merging belt connect?

Each belt that merges in needs its own input slot on that belt piece. If several are written to the same slot, the game keeps only the last one and the rest are cut.

Belts drawn by hand never hit this. Hand-written blueprints and blueprint tools can.

### How high can the belt at a logistics station port be?

Key number: ≤ 4 m

The belt piece that connects to a building may be at most 4 m from the building's center. A station's port piece is about 2.24 cells from the station center, so it can sit at level 0.5, 1 or 2, but level 2.5 is too far. Within 3 pieces out from the port, belts may rise inside the station's footprint.

### Are longer sorters slower?

Key number: 360 / 180 / 120

A sorter can reach 1 to 3 cells, and the longer it is, the longer each round trip takes. Counting one item per trip, Sorter Mk.III moves about 360, 180 and 120 per minute at lengths 1, 2 and 3; Mk.II 180, 90 and 60; Mk.I 90, 45 and 30; the Pile Sorter 600, 300 and 150.

When a sorter picks from a belt it takes the whole piece of cargo: if the cargo is stacked 4 high, one trip moves 4 items. Stack the input belt first and the same sorter feeds a machine several times faster.

### Why won’t a sorter reach a raised belt?

Key number: 24°

When a blueprint is pasted, the machine end of a sorter snaps to the machine's slot while the belt end stays on its cell; if the line between them is more than 24° off either end's facing, the game will not build it. So a length-1 sorter cannot take from a belt half a level up into an assembler (about 25°). East-west cells narrow away from the equator, so east-west sorters get shorter and steeper, and one that just fits at the equator may fail at higher latitude.

### Why does a long sorter sometimes have no power?

A sorter's power plug is at the end it picks from. A sorter that takes from a belt into a machine needs the belt end inside a Tesla Tower or Satellite Substation range; one that takes from a machine onto a belt needs the machine end covered. The two ends of a 3-cell sorter are far apart, so place power around the end it picks from.

### How high does a Pile Sorter stack items on a belt?

Key number: 4 high

That depends on the Pile Sorter Upgrade research:

- None: Stack height 1, Mk.III belt per minute 1,800
- Level 1: Stack height 2, Mk.III belt per minute 3,600
- Level 3: Stack height 3, Mk.III belt per minute 5,400
- Level 5: Stack height 4, Mk.III belt per minute 7,200

When it drops an item, it also tops up nearby cargo of the same item to that height.

How high a logistics station stacks its output is a different research, Station Integrated Logistics, and has nothing to do with Pile Sorters.

### How much does a pile sorter move per minute?

The usual figures of 600, 300 and 150 are nominal, counting one item per trip; the real rates are much higher. From a building onto a Mk.III belt, at lengths 1, 2 and 3, per minute: about 800, 480 and 343 with no Pile Sorter Upgrade; 1,029, 554 and 379 at level 1; 1,350, 771 and 540 at level 3; 1,600, 960 and 686 at level 5; and about 7,200 at level 6, which moves both ways and no longer depends on length.

From a full belt into a building, with single-layer cargo, at lengths 1, 2 and 3 per minute: about 899, 513 and 359 at levels 0 and 1, and 1,027, 719 and 553 at levels 4 and 5; multiply by 2 or 4 when the cargo is stacked 2 or 4 high. When that item is sparse on the belt, picking is much slower.

### Can a piler stack to 4?

Key number: 1 → 2 → 4

One piler only merges two neighboring pieces of cargo into one: single items come out 2 high, 2-high cargo comes out 4 high, so one piler never goes straight to 4; the second piece has to follow right behind, which only happens on a full belt. Two pilers back to back on the same belt type: the second one does almost nothing. Leave one straight belt cell before and after a piler, and do not put it on a raised belt.

The piler itself has no tiers; the 4-high cap is fixed in the code, and the Station Integrated Logistics research only affects stations. An unpowered or underpowered piler lets cargo pass through unstacked.

### How does a traffic monitor count?

The Traffic Monitor counts items: one piece of cargo stacked 4 high counts as 4, so a fully stacked Mk.III belt reads 7,200 per minute. It can be set to count only one item.

A blueprint does not store which belt a monitor watches. When built, it attaches to the nearest belt node within 1 m and within 0.3 m of the line it faces. So put the monitor in the same cell as the belt piece, at the same height, facing along the belt.
