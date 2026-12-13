# Dyson Sphere Program stations, pairing and Holo Beacons

Set up station outputs, minimum loads and pairings. Use a Holo Beacon to find a factory and follow its output. Check storage, spacing and transport speeds.

Web page: https://dspbp.com/en/tips/stations/

## Logistics stations and storage

### Why is my station’s output belt empty?

Key number: 12 ports

Belts take items directly from a station without sorters. Check that the belt runs away from the station and that the output port has a slot selected. Choosing None stops output at that port.

Figure: The output picker highlights Silicon Ore in slot #2. None is at the bottom and #6 is the Space Warper slot.

Empty your hand and hover where the belt leaves the station. Open the filter menu. The orange #2 selects the second storage slot, Silicon Ore here. For Iron Ore choose #4. Set each port separately.

If the belt stays empty, check the selected slot for stock on hand and the belt for a backup. Items in transit cannot leave yet. Belts can draw from Provider, Receiver and Depot slots.

Planetary and Interstellar Logistics Stations each have 12 ports, one belt per port. The #6 entry here draws from the Interstellar Logistics Station’s Space Warper slot.

### Why won’t Drones fill a Provider slot?

A Provider slot only takes what belts bring in or what you put in by hand. Logistics Drones and Interstellar Logistics Vessels do not deliver into it, and may even carry its items away to other stations that ask for them.

For items delivered from other stations, choose Local Receiver for same-planet trips or Remote Receiver for trips between planets.

### How do I ship between planets?

Build an Interstellar Logistics Station on each of the two planets and give them Logistics Vessels. For the same item, set one to Remote Provider and the other to Remote Receiver.

Planetary Logistics Stations and Logistics Drones only move goods within one planet. For automated deliveries between planets, use vessels.

Research Thruster, Planetary Logistics System, Reinforced Thruster and Interstellar Logistics System. The order follows the recipes: vessels need a Reinforced Thruster, and the Interstellar station needs a Planetary station as an ingredient.

### Can ships leave partly full?

Yes. In Station Settings at the sending station, lower Min. Load of Vessels to as little as 1%. Here it is still 100%. The 10% setting above it is Min. Load of Drones and applies only to trips on the same planet.

Figure: Min. Load of Drones is 10%. Min. Load of Vessels is 100%.

For example, a vessel that carries 1,000 items at a 50% minimum load needs 500 available at the supplying station. If the slot is limited to 300, then 300 is enough.

### How much does a station slot hold?

Key number: 5 × 10,000

Interstellar Logistics Station: 5 slots, up to 10,000 each at the start. “Logistics Carrier Capacity” levels 9 to 13 add 2000 per level, up to 20,000.

Planetary Logistics Station: 4 slots, up to 5,000 each at the start. Levels 9 to 13 add 1000 per level, up to 10,000.

### Why do logistics stations use so much power?

The station charges its battery to power Drone and Vessel trips. A nearly empty battery charges close to the set maximum. A full station draws only idle power between trips.

For example, a station with a full 12.0 GJ battery can draw just 60.0 kW (0.06 MW) on standby.

If you set Max. Charging Power to 60.0 MW, the station can draw up to that much while charging. The draw drops as the battery fills.

Use the actual setting for each station when sizing your grid. For example, three stations limited to 30 MW each can add up to 90 MW of charging demand on top of production.

A drone trip takes 0.8 MJ, plus 40 kJ per meter. A vessel trip takes 6 MJ to start, more the farther it goes, and 100 MJ extra when it warps.

### How many Drones and Vessels can a station hold?

Key number: 100 / 10

Interstellar Logistics Station: 100 Drones and 10 Vessels.

Planetary Logistics Station: 50 Drones and no Vessels.

### How much do Drones and Vessels carry, and how fast do they fly?

Capacity and speed both come from tech upgrades, and they apply to all stations at once.

Speed comes from “Logistics Carrier Engine”:

- Logistics Drone: Start 8 m/s, Engine level 6 22.4 m/s
- Interstellar Logistics Vessel: Start 600 m/s, Engine level 6 1,800 m/s
- Logistics Bot: Start 6 m/s, Engine level 6 10.8 m/s

Load per trip comes from “Logistics Carrier Capacity” (max level 13):

- Logistics Drone: Start 25, Max capacity 200
- Interstellar Logistics Vessel: Start 200, Max capacity 2,000
- Logistics Bot: Start 8, Max capacity 20

A Vessel warps at 3 AU/s at the start and 9 AU/s at Engine level 6. At Capacity level 8 a Drone already carries 100 and a Vessel 1,000.

Logistics Carrier Engine has no level cap from level 7 on. Each level makes Drones, Vessels and Logistics Bots a bit faster again.

Station Integrated Logistics only sets how many layers a station stacks on the belt when it outputs. It does not change what Drones and Vessels carry.

### How do I open the Logistics Control Panel?

Press I by default. The panel lists every logistics station, Orbital Collector and Logistics Distributor in the star cluster, and you can filter and sort them.

Click a station to see its transport, change its settings, set groups, pairing mode and P2P Pairing without flying there.

### How do Storage Tanks and Logistics Distributors connect?

A Storage Tank needs no sorters: belts connect straight to its four sides, and when tanks are stacked, belts connect only to the bottom one. A Logistics Distributor sits on top of a depot (on the topmost one when depots are stacked) and serves that stack.

### How many items fit in one slot?

Key number: 100

Raw ore, smelted materials and most parts: 100.

Gear, Magnet, Circuit Board, Processor, all matrices, Proliferator, Solar Sail, Sorter, Logistics Drone: 200. Conveyor Belt: 300.

Rare ores (Fire Ice, Kimberlite Ore, Fractal Silicon, Grating Crystal, Stalagmite Crystal, Unipolar Magnet) and most buildings: 50.

Liquids (Water, Crude Oil, Refined Oil, Sulfuric Acid, Hydrogen, Deuterium): only 20. Fuel rods: 30.

Foundation 1000, Energy Shard 2000, Dark Fog Matrix 1000, other Dark Fog materials 500.

This number is for inventory and Depot slots. Logistics Stations store by count and ignore it.

### How far does a Logistics Distributor deliver?

Key number: 40°

Not by meters but by how much of the planet it covers, so planet size does not matter.

At the start it reaches about 1/9 of the planet, centered on the distributor.

The “Distribution Range” tech shows angles:

- Start: Angle 40°
- Level 1: Angle 60°
- Level 2: Angle 80°
- Level 3: Angle 110°
- Level 4: Angle 140°
- Level 5: Angle 180°

As a share of the planet: level 1 covers a quarter, 2 a bit under half, 3 about two thirds, 4 about 90%, 5 the whole planet.

The same range applies to deliveries to you and between distributors.

A logistics station’s “Drone transport range” is a different setting.

### Why can a Logistics Distributor return items past a Depot storage limit?

When collecting items from Icarus, a Logistics Distributor ignores the Depot storage limit. Returned items can enter restricted slots if the Depot still has space that accepts them.

Normal deliveries between Logistics Distributors check the receiving Depot storage limit. These are different cases.

For example, with only one slot enabled, Conveyor Belts collected from Icarus can still fill later empty slots. Orders from another Distributor are scheduled against the enabled slots.

To keep items on Icarus, adjust the collection threshold in the logistics list or disable collection from Icarus on the Distributor. Lowering the Depot storage limit does not block this collection.

### How fast does a Storage Tank put fluid on a belt?

Key number: 1,800/min

Each port feeds one belt at that belt's full speed, per minute:

- Conveyor Belt Mk.I: Per minute 360
- Conveyor Belt Mk.II: Per minute 720
- Conveyor Belt Mk.III: Per minute 1,800

It never stacks, and no research changes that; put an Automatic Piler after it to stack. A tank has four ports: belts pointing away take fluid out, belts pointing in bring it in, so four Mk.III belts out give 7,200 per minute.

Filling works the same way: it takes as fast as the belt brings, stacked cargo whole. The panel has separate Input and Output switches.

In a stack of tanks only the bottom one connects to belts. Upper tanks flow down at 120 per second; when filling, the bottom one fills first and then the ones above.

### What else do I need to go to another star system?

Research Gravitational Wave Refraction to make Space Warpers: 1 Graviton Lens makes 1.

Upgrade Logistics Carrier Engine to level 4 so vessels can warp. Put warpers in the station, up to 50.

The mecha needs Drive Engine level 4 to jump between star systems, using 1 warper each time. Going to another planet needs Drive Engine level 2.

### How many warpers does a ship use per trip?

Key number: 2

Warping both ways takes 2 Space Warpers, 1 for each leg.

An Interstellar Logistics Station’s warper slot holds at most 50.

The mecha uses 1 per warp.

### How far before ships warp?

Key number: 12 AU

The default is 12 AU. You can adjust “Warp distance” at the station.

### Why do Space Warpers decrease in an Interstellar Logistics Station slot set to Depot?

Space Warpers in a regular cargo slot automatically refill the station's dedicated warper slot. A decrease in the cargo slot does not necessarily mean vessels have used them; check the dedicated slot first.

This becomes available after Logistics Carrier Engine level 4. The dedicated slot holds up to 50 warpers and refills until it is full or the cargo slot runs out.

Refilling works whether the cargo slot is set to Provider, Receiver or Depot. No belt loop is needed.

Depot does not request deliveries from other stations. To bring in warpers, choose Local Receiver or Remote Receiver.

Refilling between the two slots works even with no vessels installed or no power. Dispatching a vessel still requires the appropriate vessel, energy, and route conditions.

### How do I mark a factory with a Holo Beacon?

When you come back to expand a factory, it can be hard to remember which side of the planet you built it on. Place a Holo Beacon next to the factory so you can spot it by its name and product icon.

**Name the factory**

Connect the beacon to power and open its panel. For a Gravity Matrix factory, change the name at the top to “Gravity Matrix Factory” and select the Gravity Matrix icon on the right. Use the memo to leave yourself a reminder for your next visit.

**Make the marker visible across the planet**

Set Visibility to Local Planet so you can see the marker from the far side of the planet. If several nearby factories make the same item, choose Display Header under Show Detail to tell them apart by name.

**Carry the name and notes over in a blueprint**

A new beacon starts with an empty memo and does not read nearby recipes. A blueprint can carry over the name and notes its author entered. For example, this site’s blueprint generator writes “Gravity Matrix 60/min” for a target of 60 per minute. The title stays the same when the actual output changes.

To include a beacon, choose a Planetary or Interstellar Logistics Station in this site’s generator and enable Holo Beacon. The generator will try to place one and fill in the recipe and materials. If all the output runs along one belt and there’s room, the generator also installs and links a Traffic Monitor.

To find the factory from another planet, choose Local Planetary System or Entire Cluster. The icon appears next to the planet name within that range.

In combat mode, leave Dark Fog Beaconing off when marking a factory. A regular marker does not call in Relays.

### How can a Holo Beacon warn me when a belt stops moving?

The [Traffic Monitor](https://dspbp.com/en/tips/belts/#traffic-monitor) in a blueprint from this site is already linked to the Holo Beacon. Power both devices and look at the ring above the factory. It starts out light gray.

**Link the monitor and the beacon**

For a manual setup, give both devices the same number, for example IP 199. Choose a number from 1 to 999. Set it to 0 to disconnect. If you paste another copy on the same planet, give the new pair a different IP.

**Green on target, red below target**

Wait 60 seconds. The ring turns green if deliveries over the last minute meet the threshold, red if they fall short. The threshold sits a little below the target, so items arriving in batches won’t trigger a false red. You may briefly see red at startup.

If the beacon turns red, check whether the storage box or station at the end of the belt is full. A backed-up belt can stop moving too. If the output is clear, check the machines for missing inputs or power.

To watch for a complete stop, set Target flow to 0 and Condition to “greater than”. One item in the last minute is enough to turn the ring green.

### How high does a logistics station stack items it puts on a belt?

Key number: 1 ~ 4 high

This station outputs one item per belt slot. Outgoing integration count is set to 1 and Up to tech limit is off. Each level of Station Integrated Logistics adds one possible layer, up to four. This setting does not affect Drone or Vessel capacity.

Figure: Outgoing integration count is 1 and Up to tech limit is unchecked.

Stack height at each level:

- None: Stack height 1
- Level 1: Stack height 2
- Level 2: Stack height 3
- Level 3: Stack height 4

All three levels use only Universe Matrices, about 8,000, 16,000 and 24,000. There are hidden prerequisites too: level 1 needs Logistics Carrier Capacity at level 8, level 2 needs it at level 11, and level 3 needs it at its max, level 13.

Each station can be set on its own: its panel has “Outgoing integration count”, with “Up to tech limit” ticked by default so it follows the tech. You can set it lower but not above the tech. Before the research this setting is hidden. When you paste a blueprint whose station is set higher than your tech, it switches to following the tech.

If the slot runs low, the stacks come out short. The Advanced Mining Machine stacks its belt output by the same tech. Space Warpers leave the station one at a time, never stacked.

### Can one station import and collect a byproduct?

Use separate stations for the same item. This Gravity Matrix line from the blueprint generator needs 720 Hydrogen/min and also produces 60 Hydrogen/min from making Graphene with Fire Ice.

Figure: The generator lists 60 Hydrogen/min as a byproduct.

Imported Hydrogen can fill the slot and block the byproduct, stopping Graphene production. Use a Receiver for imported Hydrogen and a separate Provider to send the byproduct to another line.

Alternatively, prioritize the byproduct input on a Splitter and top up with imported Hydrogen. If you reliably reuse all 60 per minute, the external requirement falls to 720 − 60 = 660 Hydrogen/min.

### How do I keep two stations trading only with each other? Which pairing mode should I use?

Set the same item to Remote Provider at one Interstellar Logistics Station and Remote Receiver at the other. Pair the two stations, select Designated Pairing at both ends and remove other matching routes, groups or point-to-point links. Designated Pairing alone can still let a third station trade with them.

**Set up Point-to-Point**

Name both stations. Open Priority Settings and click Configure under Point-to-Point. Search for the other station by name and add it. The counter here still reads 0 pairs.

**Check Interstellar Routes**

Click Routes under Interstellar Routes to see which routes carry this item. Set a planet route in the planet info panel or a planetary system route in the star info panel. Each needs a destination and an item.

**Check the Group panel**

A station can join several groups. One shared number is enough to match. If only A and B should trade, check whether either shares a group with C.

**Choose Designated Pairing**

Open the Behavior menu at the bottom right and choose Designated Pairing to exclude ordinary trips. The default order is point-to-point, planet route, planetary system route, group, then ordinary trips.

How the four modes work

- Priority Pairing: Dispatches Matches first, then ordinary, Ordinary trips from others Yes
- Self-check Pairing: Dispatches Matches only, Ordinary trips from others Yes
- Designated Pairing: Dispatches Matches only, Ordinary trips from others No
- Ignore Pairing: Dispatches Treat trips as ordinary, Ordinary trips from others Yes

To give one station first choice, keep Priority Pairing. With Self-check or Designated Pairing and no matches, the station will not send its own Vessels.

### How close can two logistics stations be?

Key number: 29 m

The game measures the straight-line distance between station centers: at least 29 m when either is an Interstellar Logistics Station, which is about 23.1 cells at the equator (24 cells works, 23 does not), and at least 15 m between two Planetary Logistics Stations. East-west cells narrow away from the equator, so stations side by side east to west need a few extra cells: two Interstellar Logistics Stations 25 cells apart east to west were too close when pasted farther from the equator, and 27 cells apart was fine.

### How much faster does each level of Logistics Carrier Engine make Logistics Drones?

It makes drones fly faster and take off and land faster, so each round trip is shorter and the same drones make more trips per minute. It does not change how much a drone carries; that is Logistics Carrier Capacity.

Flight speed: 8 m/s at the start; levels 1–6 give 9.6, 11.2, 13.6, 16, 19.2 and 22.4 m/s, so level 6 is 2.8 times the start. From level 7 there is no cap, and each level adds 4 m/s.

Take-off and landing: 1.5 s each at the start, about 0.9 s each at level 6.

Trips per minute at level 6: about 2.5 times the start for stations 100 m apart, about 2.7 times for roughly half the planet. The farther apart, the closer it gets to the 2.8 times flight speed.

It also speeds up Logistics Bots, and from level 3 Interstellar Logistics Vessels too.

### How often are ships sent?

By default at most 1 ship per second.

Point-to-point routes send up to 6 per second. Planet routes and planetary system routes send 2 per second.

### Several stations supply the same item. Which one do drones take from first?

Key number: Take turns

Not the nearest, and not the one with the most stock. Any station within “Drone transport range” can be picked, far ones included.

Each station keeps a list of the stations it pairs with, roughly in build order. To send a drone, it goes down the list from where it stopped last time, sends one drone to the first pair that works, and next time starts from the pair after that.

So several providers take turns. Pairs are skipped when stock is below “Min. Load of Drones”, the receiver is full, or the distance is out of range.

Both providers and receivers send drones: a receiver’s drones fly to the provider to pick up the goods.

Interstellar Logistics Vessels do not pick by distance either. Pairs are split into tiers, high to low: Point-to-Point, Interstellar Routes, Group, then the rest. Within a tier they also take turns.

### Do drones carry cargo on the way back?

Yes, whenever they can.

A receiver station sends its own drones to the provider to fetch. On the way out, if the other station also receives something this one provides, with stock above “Min. Load of Drones”, they carry it; otherwise they fly empty.

A provider station’s drone, after unloading, loads anything the other station provides that its home station receives and brings it back. This leg ignores the minimum load: if the other station has stock, it loads.

So when two stations each provide what the other needs, drones fly empty less often.
