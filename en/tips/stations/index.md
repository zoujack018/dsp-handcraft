# Dyson Sphere Program logistics stations: spacing, storage

How close two stations can be, how much a slot holds, how far and how fast Drones and Vessels go, and how to set routes and pairing.

Web page: https://dspbp.com/en/tips/stations/

## Logistics stations and storage

### How close can two logistics stations be?

Key number: 29 m

The game measures the straight-line distance between station centers: at least 29 m when either is an Interstellar Logistics Station, which is about 23.1 cells at the equator (24 cells works, 23 does not), and at least 15 m between two Planetary Logistics Stations. East-west cells narrow away from the equator, so stations side by side east to west need a few extra cells: two Interstellar Logistics Stations 25 cells apart east to west were too close when pasted farther from the equator, and 27 cells apart was fine.

### Can one station import and collect a byproduct?

Better not. Say the line uses Hydrogen and Graphene (advanced) also makes Hydrogen as a byproduct. If both belts go to the Hydrogen slot of the same station, imported Hydrogen fills the slot, the byproduct can no longer go in, and the machines making it stop. Put supply and demand in two different stations.

### Can a sorter take items straight from a logistics station?

Key number: 12 ports

No. Neither the Interstellar nor the Planetary Logistics Station has sorter slots; items go in and out only through the 12 ports around its sides, one belt per port.

### How do Storage Tanks and Logistics Distributors connect?

A Storage Tank needs no sorters: belts connect straight to its four sides, and when tanks are stacked, belts connect only to the bottom one. A Logistics Distributor sits on top of a depot (on the topmost one when depots are stacked) and serves that stack.

### How far does a Logistics Distributor deliver?

Key number: 40°

Not by meters but by how much of the planet it covers, so planet size does not matter.

At the start it reaches about 1/9 of the planet, centered on the distributor.

“Distribution Range” levels: 1 covers a quarter of the planet, 2 a bit under half, 3 about two thirds, 4 about 90%, 5 the whole planet (the fractions are worked out from the angles).

The tech shows angles: 40° at the start, then 60°, 80°, 110°, 140° and 180° after levels 1 to 5.

The same range applies to deliveries to you and between distributors.

A logistics station’s “Drone transport range” is a different setting.

### How much does a station slot hold?

Key number: 5 × 10,000

Interstellar Logistics Station: 5 slots, up to 10,000 each at the start. “Logistics Carrier Capacity” levels 9 to 13 add 2000 per level, up to 20,000.

Planetary Logistics Station: 4 slots, up to 5,000 each at the start. Levels 9 to 13 add 1000 per level, up to 10,000.

### How many items fit in one slot?

Key number: 100

Raw ore, smelted materials and most parts: 100.

Gear, Magnet, Circuit Board, Processor, all matrices, Proliferator, Solar Sail, Sorter, Logistics Drone: 200. Conveyor Belt: 300.

Rare ores (Fire Ice, Kimberlite Ore, Fractal Silicon, Grating Crystal, Stalagmite Crystal, Unipolar Magnet) and most buildings: 50.

Liquids (Water, Crude Oil, Refined Oil, Sulfuric Acid, Hydrogen, Deuterium): only 20. Fuel rods: 30.

Foundation 1000, Energy Shard 2000, Dark Fog Matrix 1000, other Dark Fog materials 500.

This number is for inventory and Depot slots. Logistics Stations store by count and ignore it.

### Why won’t drones fill a supply slot?

A Supply slot only takes what belts bring in or what you put in by hand. Logistics Drones and Interstellar Logistics Vessels do not deliver into it, and may even carry its items away to other stations that ask for them.

For items delivered from other stations, set the slot to Demand. That holds for local and interstellar alike.

### Several stations supply the same item. Which one do drones take from first?

Key number: Take turns

Not the nearest, and not the one with the most stock. Any station within “Drone transport range” can be picked, far ones included.

Each station keeps a list of the stations it pairs with, roughly in build order. To send a drone, it goes down the list from where it stopped last time, sends one drone to the first pair that works, and next time starts from the pair after that.

So several providers take turns (inferred from the game code). Pairs are skipped when stock is below “Min. Load of Drones”, the receiver is full, or the distance is out of range.

Both providers and receivers send drones: a receiver’s drones fly to the provider to pick up the goods.

Interstellar Logistics Vessels do not pick by distance either. Pairs are split into tiers, high to low: Point-to-Point, Interstellar Routes, Group, then the rest. Within a tier they also take turns.

### How many warpers does a ship use per trip?

Key number: 2

2: it takes 2 from the station when it leaves, 1 for the way out and 1 for the way back.

With fewer than 2 in the station, routes that need warp get no ships.

An Interstellar Logistics Station’s warper slot holds at most 50.

The mecha uses 1 per warp.

### How far before ships warp?

Key number: 12 AU

A station’s warp distance defaults to 12 AU. Ships warp, and use warpers, only beyond it.

### How often are ships sent?

By default at most 1 ship per second.

Point-to-point routes send up to 6 per second. Planet routes and planetary system routes send 2 per second.

### Can ships leave before they are full?

Yes. Lower the minimum load from the default 100%, down to 1%.

A ship leaves once the supplying station holds more than ship capacity times that percentage.

### Why do logistics stations use so much power?

A station first charges its own battery, and every Drone or Vessel trip takes power out of it.

The emptier the battery, the closer charging gets to the set power. When it is full, only standby power is used.

Set the charging power in the station panel. The minimum is half of the default, and the maximum is 5 times.

A drone trip takes 0.8 MJ, plus 40 kJ per meter. A vessel trip takes 6 MJ to start, more the farther it goes, and 100 MJ extra when it warps.

### How many Drones and Vessels can a station hold?

Key number: 100 / 10

Interstellar Logistics Station: 100 Drones and 10 Vessels.

Planetary Logistics Station: 50 Drones and no Vessels.

### How much do Drones and Vessels carry, and how fast do they fly?

Capacity and speed both come from tech upgrades, and they apply to all stations at once.

Logistics Drone: 8 m/s and 25 items per trip at the start. After “Logistics Carrier Engine” level 6 it flies 22.4 m/s. “Logistics Carrier Capacity” level 8 carries 100 per trip, level 13 carries 200.

Interstellar Logistics Vessel: at the start it flies 600 m/s, warps at 3 AU/s and carries 200 per trip. After Logistics Carrier Engine level 6 it is 1800 m/s and 9 AU/s. Capacity level 8 carries 1000, level 13 carries 2000.

Logistics Bot (from the Logistics Distributor): 6 m/s and 8 items per trip at the start. After Logistics Carrier Engine level 6 it flies 10.8 m/s, and Capacity level 7 carries 20.

Logistics Carrier Engine has no level cap from level 7 on. Each level makes Drones, Vessels and Logistics Bots a bit faster again.

Station Integrated Logistics only sets how many layers a station stacks on the belt when it outputs. It does not change what Drones and Vessels carry.

### How much faster does each level of Logistics Carrier Engine make Logistics Drones?

It makes drones fly faster and take off and land faster, so each round trip is shorter and the same drones make more trips per minute. It does not change how much a drone carries; that is Logistics Carrier Capacity.

Flight speed: 8 m/s at the start; levels 1–6 give 9.6, 11.2, 13.6, 16, 19.2 and 22.4 m/s, so level 6 is 2.8 times the start. From level 7 there is no cap, and each level adds 4 m/s.

Take-off and landing: 1.5 s each at the start, about 0.9 s each at level 6.

Trips per minute at level 6: about 2.5 times the start for stations 100 m apart, about 2.7 times for roughly half the planet. The farther apart, the closer it gets to the 2.8 times flight speed.

It also speeds up Logistics Bots, and from level 3 Interstellar Logistics Vessels too.

### Do drones carry cargo on the way back?

Yes, whenever they can.

A receiver station sends its own drones to the provider to fetch. On the way out, if the other station also receives something this one provides, with stock above “Min. Load of Drones”, they carry it; otherwise they fly empty.

A provider station’s drone, after unloading, loads anything the other station provides that its home station receives and brings it back. This leg ignores the minimum load: if the other station has stock, it loads.

So when two stations each provide what the other needs, drones fly empty less often.

### How do I send goods to another planet?

Build an Interstellar Logistics Station on each of the two planets and give them Logistics Vessels. For the same item, set one to Remote Provider and the other to Remote Receiver.

Planetary Logistics Stations and Logistics Drones only move goods within one planet. To cross planets you need vessels.

Research Thruster, Planetary Logistics System, Reinforced Thruster and Interstellar Logistics System. The order follows the recipes (inferred): vessels need a Reinforced Thruster, and the Interstellar station needs a Planetary station as an ingredient.

### What else do I need to go to another star system?

Research Gravitational Wave Refraction to make Space Warpers: 1 Graviton Lens makes 1.

Upgrade Logistics Carrier Engine to level 4 so vessels can warp. Put warpers in the station, up to 50.

The mecha needs Drive Engine level 4 to jump between star systems, using 1 warper each time. Going to another planet needs Drive Engine level 2.

### How do I open the Logistics Control Panel?

Press I by default. The panel lists every logistics station, Orbital Collector and Logistics Distributor in the star cluster, and you can filter and sort them.

Click a station to see its transport, change its settings, set groups, pairing mode and P2P Pairing without flying there.

### How do I set up a dedicated route?

Name two Interstellar stations, then add “P2P Pairing” to them in the station panel or the Logistics Control Panel.

Set both stations to Designated Pairing. Then these two only run the paired route, and other stations will not pull goods from them (inferred from the game code).

Pairing goes from high to low: P2P, Interstellar route (Planet Route before Planetary System Route), group, ordinary. A lower layer is served only when the higher one is satisfied.

Set a Planet Route in the “Route” tab of the planet info, and a Planetary System Route in the star info. Both need a target and an item.

### What do the four pairing modes mean?

Priority Pairing: the default for Interstellar stations. It does all four layers, in order.

Self-check Pairing: it only does tasks that have a pairing. Other stations can still use it as an ordinary station.

Designated Pairing: it only does tasks that have a pairing. Other stations will not do ordinary transport with it either.

Ignore Pairing: it ignores every pairing and treats all tasks as ordinary.
