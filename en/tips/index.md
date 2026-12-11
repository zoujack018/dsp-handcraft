# Dyson Sphere Program known game mechanics

Game mechanics collected while building the [DSP Blueprint Generator](https://dspbp.com/en/). Useful when making blueprints.

Web page: https://dspbp.com/en/tips/

## Beginner questions

### What should I use for early power?

Key number: 2.16 MW

Wind Turbine: burns no fuel and works the same day and night. Each one makes 300 kW times the wind energy utilization.

Solar Panel: burns no fuel. Each one makes 360 kW times the light energy utilization. It makes nothing at night. Extra power can be stored in Accumulators.

Thermal Power Plant: 2.16 MW each. It needs fuel all the time. Coal, Crude Oil, Fire Ice, Refined Oil and Hydrogen all work.

Tip: place Wind Turbines first. Add Thermal Power Plants once you have Coal. Once you have silicon, build Solar Panels with Accumulators.

Thermal power runs short later on. One Miniature Particle Collider uses 12 MW, as much as 5.6 Thermal Power Plants. 100 Negentropy Smelters need 288 MW, about 134 Thermal Power Plants. Later, switch to Mini Fusion Power Plants (15 MW) and Artificial Stars (72 MW). Or build a Dyson sphere and collect power with Ray Receivers.

### Can I upgrade buildings in place?

Yes, no need to dismantle. Open "Upgrade Mode" in the build menu and click. The building is swapped for the next tier on the spot. Recipes and connections stay.

These can be upgraded: Conveyor Belts, Sorters, Assembling Machines, Smelters, Chemical Plants, Matrix Labs. Mining Machines, Depots and Logistics Stations cannot.

Each upgrade takes 1 new building from your Inventory. The old building goes back to your Inventory.

You can box-select a whole area. For Conveyor Belts, hold Shift to upgrade a whole belt at once.

### Where do dismantled items go?

The building and everything inside it go back to your Inventory. Half-finished materials in a factory are returned too.

What does not fit in your Inventory goes to the matching slot in the Logistics List. If that is full too, it drops on the ground. Items on the ground do not vanish (Dark Fog drops do). Walk close and you pick them up.

Depots and Logistics Stations often hold a lot. A pop-up asks before you dismantle them. Tip: free up Inventory space before dismantling.

### Why is the building red and cannot be placed?

"Collide with other object": it hits another building or belt. This is the most common one.

"Out of building range": you are too far from the mecha. Move closer. "Foundation required": the ground is water or a low spot. Lay Foundation first.

"Lack Item": you do not have this building. Placing by hand only checks your Inventory, not tech.

Some buildings need a minimum gap. Power poles, Wind Turbines and Logistics Stations all report an error when too close. A Mining Machine needs ore under it. A Water Pump must sit on water.

"Conveyor Belt can't be directly connected...": a belt cannot feed a factory directly. Put a Sorter between them.

### What is Foundation for?

Foundation levels the ground. To build on water or in a low spot, lay Foundation first.

On land you can build without it. The building flattens high ground by itself and gives you the Soil Pile it digs up.

Foundation can also be painted and decorated. Terrain can be restored, and the Foundation you used is returned.

Tip: only lay Foundation when you expand onto water or low ground, or when you want it to look nice.

### How much Soil Pile do Foundation and filling a Dark Fog base pit cost?

Key number: 100,000

It depends on the height difference. Cutting high ground gives Soil Pile back; filling low ground costs it. For the same height, cutting gives back 2 times what filling costs.

The bigger the height difference, the wider the ring around it that gets leveled too. So laying Foundation on water or in a deep pit costs a lot of Soil Pile.

Filling the pit left by a Dark Fog ground base (the Core Driller): 100,000 Soil Pile, plus the soil to level a ring around it. The “Refill Core Driller” button’s tooltip shows how much.

Spraying Foundation with Proliferator saves Soil Pile (inferred, not tested): with all Mk.III Foundation, filling costs only 80%, and a pit only 80,000.

Restore Terrain gets no discount. The Foundation used comes back, but without Proliferator.

### Why does my Sorter not pick anything up?

Click the Sorter and read its status. "Waiting for cargo": there is nothing to pick up. "Idle": the machine on the other side has enough input for now. "Waiting to unload": it cannot put the item down. For example the belt is jammed or the box is full.

From a factory, a Sorter only takes finished products. It cannot take out the inputs you put in. When feeding a factory, it only takes the items that factory is missing.

With a filter set, it takes only that one item. The direction is fixed when you place it. Whichever end you drag from is where it takes, and the other end is where it puts.

Below 10% power it does not move.

### What if my Inventory is full?

What does not fit goes to the matching slot in the Logistics List first. If that is full too, it drops on the ground.

Research "Inventory Capacity" for more slots. The Logistics List only exists after you research "Distribution Logistics System".

Put a Logistics Distributor on top of a Depot, load Logistics Bots, and pick an item. Then, in "Logistics" next to your Inventory, set a request range for that item. If you have too little, it is sent to you. If you have too much, it is taken away.

Tip: near home, set up a Depot on "Collect all types". When your Inventory is full, lower the limit and let the Logistics Bots collect it.

### What do Provider, Receiver and Depot mean?

"Provider": other stations can take items from here. "Receiver": items are brought in from other stations, up to the limit set on the slider. "Depot": Logistics Drones and Interstellar Logistics Vessels both ignore it. It only stores items.

Each slot of an interstellar station has two sets. The local set is for Logistics Drones. The interstellar set is for Interstellar Logistics Vessels. They do not affect each other. For example, "Remote Receiver + Local Provider" means vessels bring items in, then Logistics Drones spread them around the planet.

Conveyor Belts ignore these three settings. You can feed any slot that is not full, and take from any slot.

### How do I fly to another planet?

"Drive Engine" level 1 allows low flight. Level 2 allows going into space.

After takeoff, climb. At about 50 m height with some speed, you enter Cruise Mode. Aim the crosshair at a planet and you will land on it.

In Cruise Mode, only speeding up, slowing down and turning use core energy. Steady flight uses none. Better fuel refills energy faster: Hydrogen Fuel Rod 3 times, Deuteron Fuel Rod 4 times, Antimatter Fuel Rod 6 times.

Tip: fill the fuel before takeoff and turn on "Auto Fuel Replenish".

### What is the best fuel for the mecha?

Key number: 12×

Better fuel refills core energy faster. Counting Coal as 1x:

- Coal: Refill 1x
- Energy Shard: Refill 1.2x
- Fire Ice: Refill 1.4x
- Energetic Graphite: Refill 1.5x
- Hydrogen: Refill 2x
- Full Accumulator: Refill 2x
- Proliferator Mk.III: Refill 2.5x
- Hydrogen Fuel Rod: Refill 3x
- Crystal Explosive Unit: Refill 3x
- Deuteron Fuel Rod: Refill 4x
- Antimatter Fuel Rod: Refill 6x
- Strange Annihilation Fuel Rod: Refill 12x

Log, Plant Fuel, Organic Crystal, Diamond, Graphene and Carbon Nanotube are below 1x, slower than Coal.

A used-up Accumulator comes back empty. While Energy Shard burns, hand-crafting is also 1.5x faster. Fuel sprayed with proliferator is a bit faster still.

### How fast can the mecha go, and how much energy can it store?

Key number: 5 ly/s

Walking: 6 m/s at the start, 16 m/s at “Mechanical Frame” level 8 (max).

Flying: up to 1000 m/s, and 2000 m/s at “Drive Engine” level 3.

Warp: Drive Engine level 4 allows it, up to 12 AU/s. From level 5 each level adds 3 AU/s, up to level 100 with 300 AU/s, which is 5 ly/s.

Core energy: 120 MJ at the start. “Mecha Core” levels 1 to 5 raise it to 200, 400, 800, 1600 and 3200 MJ. From level 6 each level adds another 2.4 GJ.

Energy from fuel: 800 kW at the start (times the fuel multiplier). “Energy Circuit” level 4 gives 1.6 MW, level 5 gives 2.4 MW, then each level adds 1 MW.

### How do I fly to another star system?

Key number: 1 warper / jump

You need “Drive Engine” level 4 to warp. Level 5 makes warp faster.

Pick a target in the Starmap and set “Navigate”. Arrows then guide you in space. The game has no autopilot, so you fly yourself.

First fly away from the planet, far enough above the ground to warp. Each warp uses 1 Space Warper. The mecha’s warper slot holds up to 20. Turn on auto-refill and it tops up from your inventory.

Starting a warp and warping both use a lot of core energy. When the core is nearly empty, you drop out of warp. Fill the fuel before you go.

Warp is slower close to a star or a planet. If you fly straight at a planet and get close, you drop out of warp.

The Starmap shows about how long the trip takes.

### Why can’t I warp after upgrading the Drive Engine?

Key number: 16 MJ × AU

To start a warp, you need 16 MJ of core energy for each 1 AU/s of max warp speed. If not, you get “Mecha energy too low. Can’t warp.”

12 AU/s needs 192 MJ. Each Drive Engine level adds 3 AU/s, so the bar rises by 48 MJ. At max, 300 AU/s needs 4.8 GJ.

Drive Engine level 4 needs Mecha Core level 4 (1.6 GJ) first, so when you first can warp, you have plenty.

If you keep raising the Drive Engine but not the Mecha Core, warp stops working: with core level 4, from Drive Engine level 34 even a full core is not enough; with core level 5, from level 67. Max speed needs core level 6.

A core that is not full can also fall below the bar. Warping drains energy the whole time: about 38 MW at 12 AU/s, about 960 MW at 300 AU/s.

### What if my mecha is destroyed?

You can load a save. Or spend Metadata and pick one of two options: "Redeploy" returns you to the starting planet and drops everything you carry where you died. "Reassemble" revives you on the spot and keeps your items. It costs double.

The first revival costs Metadata worth 6 Electromagnetic Matrices (12 for Reassemble). Later ones cost more and more.

If you do not have enough Metadata, you can choose "Continue in Sandbox Mode". But this save can no longer earn Metadata or achievements.

### How do I defend against Dark Fog first?

The Gauss Turret uses bullets. You can build it right on a Conveyor Belt, and one belt can feed a whole row of turrets. The Laser Turret needs no ammo, but it uses a lot of power.

The Battlefield Analysis Base sends combat drones to guard your base. After you research Auto Reconstruction Marking, it also rebuilds destroyed buildings by itself.

The Planetary Shield Generator only blocks damage coming from space. For targets in space, use Missile Turrets and Plasma Turrets.

Tip: at the start, place a few Gauss Turrets on the side nearest a Dark Fog base and feed them bullets by belt. Place a Battlefield Analysis Base early. A Signal Tower makes nearby Dark Fog build units faster, so think before you place one.

## Recipes and output

### How do I work out what one machine makes per minute?

Key number: × 1.5

First read the recipe: how many items in how many seconds, converted to per minute. The time on the recipe is for a 1x machine.

Then multiply by the machine speed: Assembling Machine Mk.I 0.75, Mk.II 1, Mk.III 1.5, Re-composing Assembler 3; Arc Smelter 1, Plane Smelter 2, Negentropy Smelter 3; Chemical Plant 1, Quantum Chemical Plant 2; Matrix Lab 1, Self-evolution Lab 3.

Example: Circuit Board makes 2 in 1 second, so 120 per minute at 1x. An Assembling Machine Mk.III makes 180 per minute, a Re-composing Assembler 360.

For what every recipe makes per minute on each machine, see the [Recipe speed table](https://dspbp.com/en/recipes/).

### How fast is each machine?

Key number: 0.75 / 1 / 1.5 / 3

Speed counts 1x as the base. Power is at full load:

Smelters: 
- Arc Smelter: Speed 1x, Power 0.36 MW
- Plane Smelter: Speed 2x, Power 1.44 MW
- Negentropy Smelter: Speed 3x, Power 2.88 MW

Assemblers: 
- Assembling Machine Mk.I: Speed 0.75x, Power 0.27 MW
- Assembling Machine Mk.II: Speed 1x, Power 0.54 MW
- Assembling Machine Mk.III: Speed 1.5x, Power 1.08 MW
- Re-composing Assembler: Speed 3x, Power 2.7 MW

Chemical plants: 
- Chemical Plant: Speed 1x, Power 0.72 MW
- Quantum Chemical Plant: Speed 2x, Power 2.16 MW

Labs: 
- Matrix Lab: Speed 1x, Power 0.48 MW
- Self-evolution Lab: Speed 3x, Power 1.92 MW

One Negentropy Smelter does the work of 3 Arc Smelters, but uses as much power as 8.

Proliferator adds power use, for speedup and extra products alike: 1.3 times for Mk.I, 1.7 for Mk.II, 2.5 for Mk.III. A Negentropy Smelter on Mk.III uses 7.2 MW.

### How many machines do I need for a given rate per minute?

Divide the amount you want by what one machine makes per minute. If there is a remainder, add one more machine.

Example: 360 Circuit Boards per minute, and one Assembling Machine Mk.III makes 180, so 2 machines.

Example: Steel takes 3 seconds per item, so one Arc Smelter makes 20 per minute and uses 60 Iron Ingots. One Arc Smelter making Iron Ingots feeds it exactly.

To get every step of a whole line at once, use the [Production Calculator](https://dspbp.com/en/calc/).

### How many matrices does one lab make per minute?

Key number: 20 / 10 / 7.5 / 6 / 5 / 4

Per lab per minute:

- Electromagnetic Matrix: Matrix Lab 20, Self-evolution Lab 60
- Energy Matrix: Matrix Lab 10, Self-evolution Lab 30
- Structure Matrix: Matrix Lab 7.5, Self-evolution Lab 22.5
- Information Matrix: Matrix Lab 6, Self-evolution Lab 18
- Gravity Matrix: Matrix Lab 5, Self-evolution Lab 15
- Universe Matrix: Matrix Lab 4, Self-evolution Lab 12

Spray the inputs with Proliferator Mk.III in speed mode to double it again.

### How do I research faster?

Build more labs and keep them fully powered. With low power, research slows in proportion, and below 10% it stops.

Upgrade “Research Speed”. Every lab gets faster with no extra power, but matrices are used up faster, so your matrix output must keep up.

Spray the matrices with Proliferator: 12.5% to 25% more research, and the extra costs no matrices.

In a stack of labs, all matrices enter through the bottom lab, so the bottom sorter must be fast enough.

The mecha can research too. It counts as one more lab and uses core energy.

For research, a Self-evolution Lab is no faster than a Matrix Lab and uses 4 times the power (from the game code). Its 3x speed only helps when making matrices.

You can also buy a tech directly with Metadata, but only with Metadata collected in other saves. After you buy one, this save cannot earn 7 achievements (see the Achievements group).

“Research Speed” adds 60 hash per second to every lab per level: 60 at the start, 240 at level 3, then 60 more per level, with no level cap.

### How many matrices does it take to finish the game?

Key number: about 50,000

Only the techs needed to research “Mission Completed !”: 16,650 Electromagnetic Matrix, 14,050 Energy, 7,750 Structure, 2,750 Information, 5,500 Gravity and 4,000 Universe, about 50,000 in total.

“Mission Completed !” alone takes 4,000 Universe Matrix.

The three most expensive on the way: Universe Matrix, Dirac Inversion Mechanism and Planetary Ionosphere Utilization, 8,000 to 10,000 matrices each.

Every lab tech in the Technologies tab, with Dyson Sphere Stress System at level 6: 88,810 Electromagnetic, 87,850 Energy, 57,120 Structure, 44,350 Information, 41,100 Gravity and 4,000 Universe, about 320,000 in total.

These leave out the techs in the Upgrades tab.

Extra research from sprayed matrices costs no matrices, so with everything sprayed with Mk.III you need about 80% of the above (inferred).

Worked out from the game data, not tested in game.

### How much does a miner mine per minute?

Key number: 30 / 60

A Mining Machine mines 30 per minute from each ore vein it covers, an Advanced Mining Machine 60, then times the Mining Speed bonus. Cover 3 veins and it is 3 times.

Only one kind of ore may be in range. If the output is blocked, it slows down and stops.

Each item mined takes a little from the reserve. A vein that runs out disappears, and only then does the machine slow down, as it covers fewer veins. If you chose infinite resources at the start, it never runs out.

An Oil Extractor’s output follows the oil left in the ground. It drops as the oil is pumped, and stops dropping at 0.1 per second.

An Advanced Mining Machine lets you set its mining speed in its window, from 100% upward. Power use grows with the square of the speed: 2× speed uses about 4× the power.

“Vein Utilization” adds 10% mining speed per level, and each item mined takes 0.94 times as much from the reserve. It has no level cap.

### What if the ore runs out?

A vein that reaches 0 disappears. A miner keeps mining the other veins it covers, and stops only when all are gone. In settings you can choose when the vein depletion warning appears.

Research Vein Utilization: each mining takes less from the reserve, and mining is faster. At a high enough level it takes nothing.

The farther from the birth system, the more ore. You can also mine in other systems and bring it back with interstellar logistics.

Pick Infinite for the resource multiplier when you start a new game, and ore never runs out. Water Pumps and Orbital Collectors never run out anyway, and Oil Extractors never pump dry.

## From hand-built to mass production

### What is balancing and how do I calculate it?

Balancing means each step feeds the next one exactly: nothing stalls for lack of input, and nothing backs up and blocks.

First decide how much you want per minute at the end, then work backwards to see how many machines each step needs. If there is a remainder, add one more machine.

Example: for 60 Electromagnetic Matrices per minute, work back to how many assemblers, how many smelters, and how much iron and copper ore per minute. The [production calculator](https://dspbp.com/en/calc/) does the whole line in one go.

The extra machine will idle a bit. That is fine. Send any surplus to a storage or a logistics station to keep.

### How do I use the Statistics Panel to see what is short?

Key number: P

Press P to open the Statistics Panel and go to the Production tab. Each item has a row with a Production Rate and a Consumption Rate.

From 1 minute up to 100 hours, the numbers are the average per minute over that span. Only Total shows the overall count.

If production plus imports is below consumption, that item is short. Sort by Consumption Descending and compare from the top down.

Each row has buttons for Raw Material Statistics and Product Statistics. Raw materials keeps only its direct ingredients in the list, one step up; if it has several recipes, the ingredients of all of them are listed. Products works the same way downward. Click again to clear.

Each row also shows how many of that item you have right now: in boxes, stations, on belts and inside machines, plus your inventory when you are inside the chosen area. Hover to see where.

Reference Rate is worked out from the buildings you have at full speed. Machines not on a power grid are left out, and a power shortage does not lower it.

Proliferator: once a machine has used sprayed input, it counts as sprayed from then on, at the best proliferator you have unlocked; speedup or extra products follows the current setting.

If the real rate is far below the Reference Rate, machines are waiting for input, their output is blocked, power is short, or the Reference Rate counts more proliferator than you use.

The stock count and Reference Rate are worked out when you open the panel or change the area, and then stay put. Left-click the refresh button next to them to work them out again, right-click to keep them live.

At the top you can pick the area: the entire star cluster, the local planet, or any one star system or planet.

Import Rate and Export Rate are what Logistics Vessels unload and load there. For a star system only ships from other systems count; for the entire star cluster both are 0.

### How do I go from hand-built to mass production?

1. Hand-build a small working line first, and unlock the techs you need.

2. Balance it in the calculator and decide how much you want per minute.

3. Turn it into a blueprint and paste it many times. Mass Construction level 1 unlocks blueprints, and the [blueprint generator](https://dspbp.com/en/) can lay out a whole line for you.

4. Collect and send items through logistics stations. Move goods from other planets with Interstellar Logistics Stations and Logistics Vessels.

5. Grow power with it: replace wind and thermal power with solar and fusion, and build a Dyson sphere later.

6. Research the build techs so you can build faster (see the next entry).

### How do I build faster?

“Communication Control”: more Construction Drones. From level 3, one drone can build up to 4 things in one trip.

“Drone Engine”: drones fly faster.

Drones use core energy on every leg. Upgrade “Energy Circuit” and “Mecha Core” so they can fly longer. The mecha sends no new drones while it is flying.

“Mass Construction”: level 1 unlocks blueprints. Later levels let one blueprint hold more buildings. Level 5 has no building limit, and level 6 has no foundation limit.

You can paste a blueprint even if you lack some buildings. Once they are in your inventory, they are supplied to ghosts within 80 m of the mecha automatically.

A Battlefield Analysis Base builds too. It uses the buildings in its own storage and its own drones to build nearby ghosts and repair damaged buildings. After you research Auto Reconstruction Marking, it also rebuilds destroyed ones.

### How many Construction Drones can I have, and how fast are they?

Key number: 258 drones

“Communication Control”: 3 drones at the start. Levels 1, 2, 4 and 5 add 1, 2, 3 and 3 drones, so 12 at level 5. From level 7 each level adds 3, up to level 88 with 258 drones.

Things built per trip: 1 at the start, 2 at Communication Control level 3, 4 at level 6.

“Drone Engine”: 6 m/s at the start, 18 m/s at level 5, then each level adds 3 m/s, up to level 24 with 75 m/s.

A drone uses 9 kJ of core energy per meter flown, and 60 kJ per takeoff.

“Mass Construction” levels 1 to 4: one blueprint holds up to 150, 300, 900 and 3600 buildings, and 1200, 2400, 7200 and 28800 foundations. Level 5 has no building limit (foundations 45000), and level 6 has no foundation limit either.

## Proliferator

### How does proliferator have to be sprayed to work?

Key number: 12 / 24 / 60

Every input of a machine must be sprayed for any bonus. If inputs are sprayed at different grades, the lowest counts; if one input is not sprayed at all, there is no bonus, and the sprayed inputs are still used up. Products come out unsprayed, so each stage's inputs need spraying again. One proliferator item sprays 12 times for Mk.I, 24 for Mk.II and 60 for Mk.III.

A Spray Coater sits on a straight belt: the 3 cells it covers cannot turn or change height, and one more cell on each side must continue in the same direction, so the nearest turn or height change is 2 cells away.

### What do speedup and extra products add?

Key number: +100% / +25%

Speed: Mk.I is 25% faster, Mk.II 50%, Mk.III twice as fast. Inputs and outputs both speed up.

Extra products: inputs stay the same, outputs go up 12.5%, 20% and 25%, and speed stays the same.

Both use more power: 1.3 times for Mk.I, 1.7 times for Mk.II, 2.5 times for Mk.III.

### How many items does one proliferator spray?

Key number: 75 sprays

Sprays per proliferator: Mk.I 12, Mk.II 24, Mk.III 60.

A proliferator that was itself sprayed with the same grade goes further: 13, 28 and 75.

Cargo stacked 4 high counts as 4.

A single-layer full Conveyor Belt Mk.III carries 1,800 per minute. With sprayed Mk.III that uses about 24 proliferator per minute; stacked 4 high, about 96.

### Speed or extra products: which one?

Mk.III speed: the same output with half the machines.

Mk.III extra products: the same output with 20% fewer inputs, and the whole line upstream shrinks with it.

Short on space or machines? Pick speed. Inputs hard to make? Pick extra products.

### Which recipes only take speedup?

Building upgrade recipes: Assembling Machine Mk.II, Mk.III, Re-composing Assembler, Plane Smelter, Negentropy Smelter, Quantum Chemical Plant, Self-evolution Lab, Conveyor Belt Mk.II and Mk.III, Sorter Mk.II and Mk.III, Pile Sorter, Interstellar Logistics Station, Orbital Collector, Satellite Substation, Wireless Power Tower, Signal Tower.

Antimatter (Mass-energy Storage), Antimatter Fuel Rod, Strange Annihilation Fuel Rod.

X-ray Cracking, Reformed Refinement.

Deuterium: both the one from the Miniature Particle Collider and the one from the Fractionator.

### Does a coater spray an item twice?

Sprayed with the same or a higher grade: it is not sprayed again and no proliferator is used.

Sprayed with a lower grade: it is sprayed again at the higher grade and uses proliferator as usual.

So with two Spray Coaters of the same grade in a row on one belt, the second one mostly sits idle.

### Does spraying fuel help?

Fuel that can take extra products (Coal, Refined Oil, Hydrogen, Deuteron Fuel Rod and so on): sprayed, it gives 12.5%, 20% or 25% more power and burns at the same speed.

Antimatter Fuel Rod and Strange Annihilation Fuel Rod can only be sped up: power and burn speed both multiply by 1.25, 1.5 or 2.

A Graviton Lens in a Ray Receiver, sprayed with Mk.III: Critical Photons double, and one lens still lasts 10 minutes.

Antimatter and Strange Annihilation Fuel Rods only burn faster with more power when sprayed; each rod still holds the same total energy.

### Does spraying matrices help research?

Key number: +25%

Yes. A lab researching with sprayed matrices uses the same number of matrices but gets 12.5%, 20% or 25% more research (Mk.I, Mk.II, Mk.III).

Power use goes up too, as with any sprayed factory.

### Should Space Warpers be sprayed?

No. Ships and the mecha ignore proliferator on warpers, so spraying them is wasted.

## Why isn’t it working?

### Why is my blueprint greyed out?

The blueprint button in the build bar is grey: you have not researched Mass Construction yet.

The blueprint has more buildings or foundations than Mass Construction allows, so the whole paste turns red. Upgrading Mass Construction raises the limit, and the last two levels remove it.

Blueprints do not work on gas giants.

One building in red: it hits something else; Matrix Labs or Storage are stacked too high (upgrade Vertical Construction); a belt is too steep without Super Magnetic Field Generator; a miner has no ore under it; an Orbital Collector is not on the equator.

The game does not check whether the buildings in a blueprint are unlocked. Buildings you do not have are placed as ghosts first, see the blueprint code group.

### Why did my factory stop?

Key number: 100 / 10 / 20

“Lack of material”: one of the inputs is not enough for one cycle.

“Product overflow”: nobody takes the finished items away. A Smelter stops at 100 stored, an Assembler at 10 cycles of output, and a Chemical Plant, Oil Refinery or Particle Collider at 20 cycles.

For a recipe with several products, any one product that is full stops the whole machine. For example, if nobody takes the Hydrogen from Plasma Refining, the refinery stops.

“Insufficient power” slows it in proportion, and below 10% power it stops completely.

### How much input does a factory stock up?

Key number: 3 s

It stocks each input for about 3 seconds: as many cycles as it can do in 3 seconds, plus 1, and at least 2.

Examples (approximate): for Iron Ingot, an Arc Smelter stocks 4 Iron Ore, a Negentropy Smelter 10.

With Proliferator on speedup it uses the faster speed and stocks a bit more; on extra products it does not change.

A Sorter drops its whole stack in at once, so the real amount can be a bit more.

A Matrix Lab doing research stocks 10 of each matrix. A lab making matrices mostly stocks 6 of each input.

### Why is my lab idle?

The Matrix Lab must be set to research mode. All labs work on the first item in the queue together; you cannot pick one each.

“Waiting for technology” means the queue is empty, paused, or the first tech still needs another tech researched.

“Lack of matrix” means the tech needs a matrix that is missing. A lab holds at most 10 of each matrix.

Below 10% power it stops.

### Why won’t my Logistics Drones deliver?

Both stations must be on the same planet. For the same item, one is set to “Local Provider” and the other to “Local Receiver”. “Depot” does not pair.

The sending station needs a free drone and power: 0.8 MJ per trip, plus 40 kJ per meter.

The provider’s stock must be above (drone capacity − 1) times “Min. Load of Drones”, which is 10% by default. The receiver must still have room in that slot.

The distance must be within “Drone transport range”, which is the whole planet by default.

### Why won’t my Logistics Vessels leave?

Both must be Interstellar Logistics Stations on different planets. For the same item, one is set to “Remote Provider” and the other to “Remote Receiver”.

The provider’s stock must be above vessel capacity times “Min. Load of Vessels”. It is 100% by default, so a vessel leaves only when it can be filled.

The station needs a free vessel and enough power, and the distance must be within “Vessel transport range”.

Beyond 12 AU the vessel must warp if “Warpers required” is ticked (it is by default). Warp must be researched, and the station needs at least 2 Space Warpers. If it is not ticked, there is no warp and the vessels fly slowly.

With Self-check Pairing or Designated Pairing, tasks with no pairing set get no vessels.

### Why are my Construction Drones slow?

How many fly at once depends on the Communication Control tech. How fast they fly depends on the Drone Engine tech.

Flying drones use energy from the Mecha Core. If it runs low they slow down, and if it runs out they stop.

No new drones are sent while the mecha is flying faster than 20 m/s. If you leave the planet, drones that have not finished are recalled.

### Why won’t my ejectors and silos fire?

Key number: 5° ~ 60°

EM-Rail Ejector: no orbit chosen, no Solar Sails, not enough power, the star is not 5° to 60° above the horizon, or another planet blocks the path.

Vertical Launching Silo: when the Dyson sphere has no node or frame that still needs structure, it shows “Idle, No demand”. It also holds fire when only shell surface is left, since shells need Solar Sails.

## Belts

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

### How high can the belt at a logistics station port be?

Key number: ≤ 4 m

The belt piece that connects to a building may be at most 4 m from the building's center. A station's port piece is about 2.24 cells from the station center, so it can sit at level 0.5, 1 or 2, but level 2.5 is too far. Within 3 pieces out from the port, belts may rise inside the station's footprint.

### Do belts joined end to end connect?

No. Two pieces end to end in the same direction still paste as two pieces, and items do not flow from the first to the second. The blueprint has to say they are linked.

### Why does only one merging belt connect?

Each belt that merges in needs its own input slot on that belt piece. If several are written to the same slot, the game keeps only the last one and the rest are cut.

Belts drawn by hand never hit this. Hand-written blueprints and blueprint tools can.

## Sorters

### Are longer sorters slower?

Key number: 360 / 180 / 120

A sorter can reach 1 to 3 cells, and the longer it is, the longer each round trip takes. Counting one item per trip, Sorter Mk.III moves about 360, 180 and 120 per minute at lengths 1, 2 and 3; Mk.II 180, 90 and 60; Mk.I 90, 45 and 30; the Pile Sorter 600, 300 and 150.

When a sorter picks from a belt it takes the whole piece of cargo: if the cargo is stacked 4 high, one trip moves 4 items. Stack the input belt first and the same sorter feeds a machine several times faster.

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

### Why does a long sorter sometimes have no power?

A sorter's power plug is at the end it picks from. A sorter that takes from a belt into a machine needs the belt end inside a Tesla Tower or Satellite Substation range; one that takes from a machine onto a belt needs the machine end covered. The two ends of a 3-cell sorter are far apart, so place power around the end it picks from.

### Why won’t a sorter reach a raised belt?

Key number: 24°

When a blueprint is pasted, the machine end of a sorter snaps to the machine's slot while the belt end stays on its cell; if the line between them is more than 24° off either end's facing, the game will not build it. So a length-1 sorter cannot take from a belt half a level up into an assembler (about 25°). East-west cells narrow away from the equator, so east-west sorters get shorter and steeper, and one that just fits at the equator may fail at higher latitude.

## Piling, spray coaters and fractionators

### Can a piler stack to 4?

Key number: 1 → 2 → 4

One piler only merges two neighboring pieces of cargo into one: single items come out 2 high, 2-high cargo comes out 4 high, so one piler never goes straight to 4; the second piece has to follow right behind, which only happens on a full belt. Two pilers back to back on the same belt type: the second one does almost nothing. Leave one straight belt cell before and after a piler, and do not put it on a raised belt.

The piler itself has no tiers; the 4-high cap is fixed in the code, and the Station Integrated Logistics research only affects stations. An unpowered or underpowered piler lets cargo pass through unstacked.

### Can spray coaters be stacked?

Yes. Several Spray Coaters can stack in one cell, each riding the belt on its own level with the proliferator belt crossing one level above it. A coater cannot float: there must be a belt or another coater below it. Coaters can also ride raised belts.

The proliferator belt just has to cross over the cell behind the coater. A dead end that reaches over that cell from one side and stops there also works.

### How much Deuterium does one Fractionator make?

Key number: 2%

The conversion chance depends on the proliferator:

- None: Chance 1%
- Mk.I: Chance 1.25%
- Mk.II: Chance 1.5%
- Mk.III: Chance 2%

Hydrogen flows through one Fractionator at up to about a fully stacked Mk.III belt, roughly 7,200 per minute, so with Mk.III one Fractionator makes about 144 Deuterium per minute. A 60-tower array makes about 8,640 per minute, exactly 60 × 7,200 × 2%.

For the proliferator that feeds the coaters in an array, set that station slot to Demand: Logistics Drones and Interstellar Logistics Vessels do not deliver into a Supply slot.

The bottom row of a Fractionator’s window is the running total of products over items processed since it was built, which is its actual conversion rate.

### How does a traffic monitor count?

The Traffic Monitor counts items: one piece of cargo stacked 4 high counts as 4, so a fully stacked Mk.III belt reads 7,200 per minute. It can be set to count only one item.

A blueprint does not store which belt a monitor watches. When built, it attaches to the nearest belt node within 1 m and within 0.3 m of the line it faces. So put the monitor in the same cell as the belt piece, at the same height, facing along the belt.

## Power

### How far do power towers reach?

Key number: 8 / 21 cells

What counts is whether the building's center is within range, not whether its edge touches it. A Tesla Tower powers buildings whose center is up to about 8 cells away, a Satellite Substation about 21 cells (the official figures are 10 m and 26 m). Two Tesla Towers 17 cells apart still connect; at 18 cells they do not (officially 22 m).

A Tesla Tower fits into the 1-cell gap between two assemblers in the same row, from Assembling Machine Mk.I to the Re-composing Assembler.

### Does better fuel give more power?

Key number: 2.16 MW

No. A Thermal Power Plant has a fixed power output; the fuel only decides how long it burns. The energy bonus in the item description applies only to the mecha. Only fuel that has itself been sprayed with proliferator raises the plant's output (Mk.III adds 25%).

### How much power does one Energy Exchanger put out?

Key number: 54 MW

Discharging and charging are both 54 MW per exchanger.

A full Accumulator holds 540 MJ, so when discharging, each exchanger takes in 6 full ones and puts out 6 empty ones per minute.

There is one port on each side, and any port can be in or out. The 45 MW you see online is from an old version.

### Can power buildings work as poles?

Yes, they join the grid by themselves. How far they connect and power:

- Thermal Power Plant: Connect 11.75 m, Power 4.5 m
- Mini Fusion Power Plant: Connect 11.75 m, Power 4.5 m
- Artificial Star: Connect 15 m, Power 5 m
- Energy Exchanger: Connect 15.5 m, Power 7 m
- Wind Turbine: Connect 16.5 m, Power 7.7 m

Solar Panels and Accumulators join the grid too, but do not power other buildings.

### How close can wind turbines be?

Key number: 10.5 m

Two Wind Turbines need at least 10.5 m between centers, about 8.4 cells. Pasting and placing by hand both check it.

Two Geothermal Power Stations need at least 12 m. Other poles and power buildings need at least 3.5 m apart.

Each Wind Turbine makes 300 kW, times the planet's wind energy ratio.

### How much power does each generator make?

Key number: 72 MW

Full output per building:

- Wind Turbine: Each 0.3 MW
- Solar Panel: Each 0.36 MW
- Thermal Power Plant: Each 2.16 MW
- Mini Fusion Power Plant: Each 15 MW
- Artificial Star: Each 72 MW
- Artificial Star on Strange Annihilation Fuel Rods: Each 144 MW

A Wind Turbine is also multiplied by the planet’s wind power ratio, and a Solar Panel by its Solar Energy Ratio.

Spraying fuel with proliferator adds more, see the Proliferator group.

A Geothermal Power Station depends on where it sits: 0.1 to 1.3 times on lava, 3 to 6 times on a Dark Fog crater. See the next question.

### Where can a Geothermal Power Station go, and where does it make the most power?

Key number: 1.3x / 6x

Only two places: on the lava of a Lava planet, or on the crater (Core Driller) left when a Dark Fog Planetary Base is destroyed. Anywhere else says “Must be built on lava”.

On lava: 0.1 to 1.3 times its base output. The lower the ground around it, the more; nearby high ground or Foundation lowers it (inferred). Dark Fog buildings nearby also lower it, and right next to one it makes nothing.

On a crater: 3 to 6 times, more for higher-level bases; a level 30 crater gives 6 times. It works on any planet (inferred), one station per crater.

Before you can build on a crater, clear the rest of that base: all its Dark Fog buildings and units. Building on it fills the crater, so the base will not grow back.

While placing, the cursor shows “Geothermal: xx%”. That is the multiplier, so pick the spot with the biggest number. Keep two stations at least 12 m apart.

### How much energy does each fuel give?

Key number: 2.7 MJ

Energy in one of each fuel:

Chemical fuels: 
- Plant Fuel: Energy each 0.5 MJ
- Log: Energy each 1.5 MJ
- Organic Crystal: Energy each 1.8 MJ
- Coal: Energy each 2.7 MJ
- Energy Shard: Energy each 3.6 MJ
- Crude Oil: Energy each 4.05 MJ
- Refined Oil: Energy each 4.5 MJ
- Fire Ice: Energy each 4.8 MJ
- Energetic Graphite: Energy each 6.75 MJ
- Hydrogen, Deuterium: Energy each 9 MJ

Fuel rods: 
- Hydrogen Fuel Rod: Energy each 54 MJ
- Deuteron Fuel Rod: Energy each 600 MJ
- Antimatter Fuel Rod: Energy each 7,200 MJ
- Strange Annihilation Fuel Rod: Energy each 72,000 MJ

One Thermal Power Plant burns per minute: 60 Coal, 36 Refined Oil, about 34 Fire Ice, 18 Hydrogen, 3 Hydrogen Fuel Rods.

A Thermal Power Plant burns all the chemical fuels above (Hydrogen Fuel Rod included). A Mini Fusion Power Plant burns only Deuteron Fuel Rods. An Artificial Star burns only Antimatter and Strange Annihilation Fuel Rods.

### How much power does each building use?

Key number: 12 MW

Power each building uses while working:

Assemblers: 
- Assembling Machine Mk.I: Power 0.27 MW
- Assembling Machine Mk.II: Power 0.54 MW
- Assembling Machine Mk.III: Power 1.08 MW
- Re-composing Assembler: Power 2.7 MW

Smelters: 
- Arc Smelter: Power 0.36 MW
- Plane Smelter: Power 1.44 MW
- Negentropy Smelter: Power 2.88 MW

Chemicals and refining: 
- Chemical Plant: Power 0.72 MW
- Quantum Chemical Plant: Power 2.16 MW
- Oil Refinery: Power 0.96 MW
- Fractionator: Power 0.72 MW

Mining and pumping: 
- Mining Machine: Power 0.42 MW
- Advanced Mining Machine: Power 2.94 MW
- Oil Extractor: Power 0.84 MW
- Water Pump: Power 0.3 MW

Labs and collider: 
- Matrix Lab: Power 0.48 MW
- Self-evolution Lab: Power 1.92 MW
- Miniature Particle Collider: Power 12 MW

The Advanced Mining Machine figure is at 100% mining speed. Idle buildings use much less. Proliferator adds more.

### Luminosity or Solar Energy Ratio: what is the difference?

Key number: 360 kW × %

The Solar Energy Ratio is in the planet info and drives Solar Panels: each makes 360 kW times it. It is higher closer to the star.

A Solar Panel only makes full power facing the star. Tilted away it makes less, facing away nothing. Around a whole planet it averages about 55% of full power.

Luminosity is in the star info and drives the Dyson sphere: power from solar sails, nodes, frames and shells is multiplied by it. High-luminosity stars are good for Dyson spheres.

A Ray Receiver takes power from the Dyson sphere, so it also follows the star’s luminosity.

Luminosity shows for any star you click, no tech needed. Photon Receivers in Dark Fog hives drain a little of the Dyson sphere’s power. A hive without them takes nothing.

### Does an Artificial Star save fuel at low demand?

Yes. Fuel burns by the power actually delivered, not by full output.

### Does a Thermal Power Plant burn fuel when wind and solar are enough?

Key number: shared

Yes. Every generator on the grid runs at the same share of its output. Wind and solar do not go first with thermal only filling the gap.

If the grid uses half of what it can make right now, every generator runs at half: Wind Turbines, Solar Panels and Thermal Power Plants alike.

Example: wind and solar can make 3 MW, one Thermal Power Plant 2.16 MW, and the grid uses about 2.6 MW. The plant runs at half and burns fuel at half its full rate, not zero (inferred from the game code).

Fuel is used by the power actually made, so low output burns slowly. Mini Fusion Power Plants and Artificial Stars work the same way.

While accumulators are not full, spare power charges them first, and the Thermal Power Plant burns more to do it.

To stop it burning, remove it, cut it off the grid, or stop feeding it fuel. We found no setting that puts it last (inferred).

### How much power does an accumulator hold?

Key number: 540 MJ

One full Power Accumulator holds 540 MJ.

You can take a full one off with you, and put it in an Energy Exchanger to charge or discharge.

## Dyson sphere

### How many does an ejector or silo launch per minute?

Key number: 20 / 5

An EM-Rail Ejector launches 20 Solar Sails per minute. With Proliferator on speedup it is 25, 30 and 40 (Mk.I, Mk.II, Mk.III).

A Vertical Launching Silo launches 5 Small Carrier Rockets per minute. Sprayed, it is 6.25, 7.5 and 10.

### Why do Solar Sails disappear?

A Solar Sail has a lifespan and disappears when it runs out. The lifespan comes from the Solar Sail Life tech, and the current value is in the Solar Sail’s item description.

Dyson sphere nodes pull in sails that are about to expire. After 4 minutes they become part of the shell, and no longer disappear.

The lifespan is 90 minutes at the start, and 150 minutes at “Solar Sail Life” level 6 (max).

### Why do Solar Sails take so long to attach to the shell?

Key number: 10/min

Nodes pull sails in one at a time. A node only pulls when both are true: its own structure points are full, and its part of a connected shell is not finished yet.

With frames but no shell, or with nodes not filled by rockets, not a single sail attaches, however many are in orbit.

Each node only fills its own part of the shell and stops when that is done. It does not help other nodes (inferred).

At the start each node pulls at most 10 sails per minute. “Solar Sail Attaching Speed” levels 1 to 6 make it 15, 30, 60, 120, 240 and 360.

So how fast the shell fills depends on how many nodes can pull and on that tech’s level. Launching more sails does not speed it up.

Which orbit a sail is on does not matter (inferred). A pulled sail lands on the shell 4 minutes later; the oldest launched sail goes first.

The “Solar Sail Attaching Speed” shown in the stats is nodes that can pull times the speed per node. It does not check whether enough sails are in orbit.

### How much power does one Solar Sail, one rocket or one shell cell make?

Key number: 36 / 96 / 15 kW

All numbers below are at luminosity 1. Multiply by the star’s luminosity.

Solar Sail: 36 kW each while in orbit.

Rocket: one Small Carrier Rocket adds 1 Structure Point to a node, and each point makes 96 kW. Once the node is full at 30 points (2.88 MW), rockets go to its frames, also 96 kW per point.

Shell: power counts by Cell Point, 15 kW each. Each sail a node pulls in adds 1 Cell Point to the shell.

So a sail drops from 36 kW to 15 kW when it joins the shell, but it no longer expires.

Dark Fog hives in the system have Photon Receivers that drain power: each one cuts the total by 0.03% to 0.07%. The sphere (nodes, frames, shells) loses more than the swarm.

### Why can’t I place a node at a high latitude?

Nodes can only go within the Dyson sphere node latitude limit. It starts at 0°, and the Dyson Sphere Stress System tech raises it.

Past the limit you get “Latitude too high”. Both nodes at the ends of a frame must be within the limit.

Latitude is measured from the equator of that layer itself, so tilting the layer does not get around it. The current limit is in the upgrade info in the tech tree.

### How many photons does a Ray Receiver make?

Key number: 6 / 12

Set to “Photon Generation”, at full power it makes 6 Critical Photons per minute, 12 with a Graviton Lens, and double that if the lens is sprayed with Mk.III.

A new one starts at only 40% speed and takes about 20 minutes to reach full.

The star must be above the horizon, and it stops when the star sets. If the Dyson sphere does not give enough power, it makes less.

The dish sits 4.5 meters above the ground. Belts and Splitters on the ground can pass under it.

### Why are Critical Photons so slow?

A new receiver runs at only 40% speed. It needs 20 minutes at full strength to reach full speed.

When the star sets below the horizon it stops, and its speed falls back. So planets with day and night make fewer.

When the Dyson sphere does not have enough power, every Ray Receiver makes less in proportion. The more receivers, the bigger the sphere must be.

Add a Graviton Lens: photons double, and the receiver keeps working for a while after the star sets (not on Desolus or gas giants). Spray the lens with Mk.III Proliferator to double it again. The Dark Fog Lens gives 4 times.

To use a lens you must first research Planetary Ionosphere Utilization.

“Ray Transmission Efficiency” only makes receivers use less of the Dyson sphere’s power. It does not make more photons.

Tip: build on the side of a tidally locked planet that faces the star. The star never sets, so it runs at full speed all the time.

### What is a Ray Receiver’s efficiency? What level of Ray Transmission Efficiency do I need?

Key number: level 9

With no upgrades: 30% when just built, and 58% once warmed up after about 20 minutes at full strength.

It passes 85% (about 86%) only at “Ray Transmission Efficiency” level 9, fully warmed up. The tech has no cap, and each level raises it more.

Efficiency only sets how much power it takes from the Dyson sphere: for the same output, higher efficiency takes less. Photons and power output do not change.

The “Maximum efficiency” achievement needs 100 receivers at 85% or more, so you need at least level 9.

The receiver’s panel shows its current efficiency.

### Why does the game lag after I build a Dyson sphere?

Solar sails in every system are calculated on the graphics card each frame, even when you are not in that system. The more sails, the heavier it gets (sail count is the main cost, inferred from the game code).

In the Dyson sphere panel, each layer and each orbit has an “In Game” display toggle. Turning off a layer stops drawing its shell. That helps when there are many shells. Turning off an orbit only hides it, and its sails are still calculated.

Build more shells and keep fewer sails in the Dyson cloud: once a sail is absorbed into a shell, it leaves the cloud. Gaps left by sails that expired can be tidied with “Optimize Solar Sails Memory”.

To check whether the Dyson sphere is the cause, look at “Performance” in the statistics panel. There is no graphics setting that turns off the Dyson sphere. Some mods can turn off its rendering.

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

## Buildings, collisions and latitude

### Why does it collide at another latitude?

Key number: 28.8°

Cells on a planet are equally tall north to south, but narrower east to west the farther you go from the equator. The number of cells around the planet drops in latitude bands (on a radius-200 planet: 1,000 at the equator, 800 from 28.8°, 600 from 46.8°, and so on), and cells also narrow within each band. Buildings keep their size, so buildings packed a given number of cells apart east to west end up closer together at high latitude and can collide. Chemical Plants side by side 7 cells apart only fit near the equator; 8 cells apart fit almost anywhere.

A blueprint must also lie entirely within one latitude band, so the taller a blueprint is north to south, the fewer latitudes it can go to: one taller than 50 rows only fits within 28.8° of the equator, 26 to 50 rows up to 46.8°, 16 to 25 rows up to 64.8°, 11 to 15 rows up to 75.6°, and 10 rows or fewer up to 82.8°.

### How tightly can buildings be packed?

Key number: 3 / 4 / 7 cells

Center-to-center distances in cells at the equator: Arc Smelters side by side 3; two assemblers 4, or 3 when an assembler is next to a smelter or a Satellite Substation; Oil Refineries side by side 3; Chemical Plants 7 (6 collides); Matrix Labs 5; Miniature Particle Colliders 9. Two rows of assemblers with only a 1-cell belt aisle between them do not collide. Two Satellite Substations collide even diagonally close, because the top disc is wider than the base. Away from the equator, east-west spacing gets tighter (see the latitude note above).

How high Matrix Labs stack depends on Vertical Construction: levels 1 to 6 allow 5, 7, 9, 11, 13 and 15.

### How big are the buildings' collision boxes?

Key number: 3.04 cells

Build box sizes from the game data, in cells, which are more exact than the footprint drawn on the ground: Assembling Machine 3.04 square, so two assemblers 3 cells apart collide and need 4; Arc Smelter 2.31; Chemical Plant 6.61 × 3.50, and the Quantum Chemical Plant is the same size; Oil Refinery 2.79 × 5.73; Miniature Particle Collider 8.20 × 4.71; Fractionator 3.58 square, about 0.3 cells wider than its 3×3 footprint on each side; logistics stations are a cross 6.37 cells across with empty corners; a Satellite Substation's base is only 2.12 × 2.39, but 6 to 7 m up it has a top disc 5.49 cells square, which is why two substations collide even diagonally close.

### How does the game decide whether a pasted blueprint collides?

Key number: 3.5 m

Every building has a few invisible build boxes. When you paste, the game tests them exactly against other buildings' boxes with no margin, so even a slight overlap counts. Belts are checked only with a small sphere of radius 0.23 m, 0.2 m above each node. Sorters only collide with other sorters, not with belts or the things they connect.

Two distance rules come on top: power facilities (Tesla Towers, Satellite Substations, power plants and so on) need at least 3.5 m between centers, and logistics stations follow the rule above.

### Are upgraded buildings bigger?

No, they are the same size. Plane Smelter and Negentropy Smelter match the Arc Smelter; Assembling Machine Mk.II, Mk.III and Re-composing Assembler match Mk.I; Self-evolution Lab matches the Matrix Lab; Quantum Chemical Plant matches the Chemical Plant.

So when you swap in higher tiers, spacing stays the same as for the basic ones.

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

## Beltless blueprints

### Beltless blueprint not connected?

Key number: √5 m

In a beltless blueprint the sorters link to belts across a gap. Build it once, then dismantle all the belts and paste it again in the same spot; only then do all the sorters connect. If it uses logistics stations, the re-paste leaves a short gap between each station and its belts: fill it in with a belt by hand.

The reason: when a sorter is built, its link to a belt more than √5 m (about 2.2 m) away is dropped; when the belts are pasted again, the new belts redo all their links.

## Seeds and star clusters

### What is a good seed for beginners?

Key number: 10002100

Look at three things: silicon, titanium and a giant in the home system; an O-type star and rare resources within 6 ly; a Neutron Star or Black Hole nearby.

Example: seed 10002100, 64 stars, resource multiplier 1.

Home system: you start on a Mariterra planet. It has no silicon or titanium, but the Lava and Maroonfrost planets in the same system have both. An Ice Giant gives Fire Ice and hydrogen.

Within 6 ly: an O-type star at 3.4 ly (luminosity 2.15), good for a Dyson sphere. Grating Crystal, Kimberlite Ore, Fractal Silicon, Organic Crystal and Stalagmite Crystal are all within 6 ly, plus a sulfuric acid ocean.

A Neutron Star at only 4.5 ly has Unipolar Magnets, needed for Plane Smelters and Particle Containers.

Why 6 ly: Cosmic Exploration level 3 shows reserves within 6 ly, and nearby systems mean short ship trips.

To search with your own conditions, use the [Seed Finder](https://dspbp.com/en/seed/). Rare resources are as the Seed Finder computes them; very rarely the game fails to place a vein.

### Where are Unipolar Magnets?

Key number: ~20 ly

Only in systems with a Neutron Star or Black Hole: their rocky planets always have one.

A 64-star cluster has 1 Neutron Star and 1 Black Hole. The nearest Unipolar Magnet is usually about 20 ly away, and 90% are within 10 to 32 ly.

A 32-star cluster is closer, usually about 14 ly.

The [Seed Finder](https://dspbp.com/en/seed/) shows the nearest one directly.

Neutron Star and Black Hole systems have only 1 rocky planet.

### How far are O-type stars and Black Holes?

Key number: 19 / 25 ly

64-star cluster: 1 Black Hole, 1 Neutron Star, 2 White Dwarfs, 1 to 3 Giants. At least 1 O-type star, mostly 1 to 2. About half of clusters have a Blue Giant.

From the birth star: the nearest O-type star is usually about 19 ly away, White Dwarfs about the same, Black Holes and Neutron Stars usually about 25 ly.

The nearest star to the birth star is always 2 to 3.2 ly away.

The distances come from 3,000 seeds. Some seeds are much closer or much farther.

### What is in the birth system?

The birth star is always a G-type star.

There is one Gas Giant or Ice Giant, and the birth planet is its moon.

The birth planet has no Silicon Ore or Titanium Ore.

The only rare resources possible are Fire Ice (about 60% of seeds) and Stalagmite Crystal (about 1%). No other rare resources.

### Which stars have more rare resources?

The chance of rare resources depends on star type: highest at Red Dwarfs (M-type), Giants, White Dwarfs, Neutron Stars and Black Holes; O-type next; G, F and B lowest.

The rocky planets of a White Dwarf always have Kimberlite Ore, Fractal Silicon and Grating Crystal.

Organic Crystal only appears on ocean planets, so look at ordinary stars. There is none near White Dwarfs, Neutron Stars or Black Holes.

### What does the resource multiplier change?

The resource multiplier only changes how much ore there is. Stars, planets and which ores appear stay the same.

The farther a system is from the birth star, the more ore it has: beyond 16 ly about 2.7 times the birth system, beyond 32 ly about 7 times (worked out from the game code).

At 0.1x (very scarce), Gas Giant output is multiplied by another 0.8.

### How many collectors fit on a gas giant?

Key number: 40

At most 40. There is no count limit; the spacing between collectors sets it.

Gas giants farther from the birth star yield more: about 1.8 times the home system at 32 ly.

## Stars and planets

### What kinds of stars are there?

Ordinary stars come in 7 types, from cool to hot: M, K, G, F, A, B, O.

Giants are Red Giant, Yellow Giant, White Giant and Blue Giant. There are also White Dwarfs, Neutron Stars and Black Holes.

A 64-star cluster has about: 20 B-type, 13 G-type (including the birth star), 10 K-type, 5 F-type, 4 M-type, 3 A-type and 2 O-type.

About 2 Giants, mostly Red Giants. About half of clusters have a Blue Giant; Yellow Giants and White Giants are very rare. There are 2 White Dwarfs, 1 Neutron Star and 1 Black Hole.

The farther from the birth star, the hotter the stars: M-type is usually about 6 ly away, O-type usually about 24 ly.

### Which stars have the highest luminosity?

Key number: 0.2 ~ 2.7

The luminosity is in the star info. A Dyson sphere’s power is multiplied by it. The birth star is about 1.

- Blue Giant: Luminosity 1.6–2.7
- O-type: Luminosity 2.0–2.5
- B-type: Luminosity 1.4–2.0
- A-type: Luminosity 1.1–1.4
- F-type: Luminosity about 1.1
- G-type: Luminosity about 1
- K-type: Luminosity about 0.9
- M-type: Luminosity about 0.85
- Red Giant: Luminosity 0.8–1.1
- Neutron Star: Luminosity 0.6–0.8
- White Dwarf: Luminosity 0.3–0.5
- Black Hole: Luminosity about 0.2

A Black Hole is the dimmest: the same Dyson sphere makes only about one fifth of the birth star’s power.

### How big can a Dyson sphere be?

Key number: 4000 m

When you add a layer or an orbit, the radius can only be dragged between the star’s minimum and maximum.

The minimum is usually 4000 m. O-type, B-type, Black Holes and Giants are big themselves, so the minimum is larger. For Giants it can be up to 27,000 m.

The maximum: M, K and G-type about 20,000 m, F-type 26,000–35,000 m, A-type 35,000–47,000 m, B-type 47,000–64,000 m, O-type 64,000–74,000 m.

White Dwarf 20,000–40,000 m, Black Hole 55,000–65,000 m, Neutron Star 65,000–86,000 m, Red Giant 60,000–90,000 m, Blue Giant 160,000–240,000 m.

A shell’s power follows its area: fully covered, a radius twice as big makes about 4× the power. So a Blue Giant is both bright and allows the biggest sphere.

### How many planets does a system have?

The hotter an ordinary star, the more planets: M-type 1–4, K-type 1–5, G, F and A-type 3–5, B-type 4–6, O-type 5–6.

Giants have 1–3, White Dwarfs 1–2, Neutron Stars and Black Holes only 1. The birth system always has 4.

These counts include moons. Moons only orbit Gas Giants and Ice Giants, and are always rocky.

A planet with 2 or more moons says “Plural Satellites” in its info.

### What does distance from the star decide?

Close to the star it is hot: mostly Lava and Sulfuria, plus hot deserts like Scorchedia and Gobi.

Far away it is cold: mostly Glacieon and Icefrostia, plus cold deserts like Geloterra, Maroonfrost and Desolus.

In the habitable zone in between you find ocean-type planets: Prairiea, Savanna, Aquatica, Tropicana, Sakura Ocean, Crimsonis and Pandora Swamp.

A 64-star cluster usually has 20–24 ocean-type planets, mostly next to G, K, M and F-type stars. Giants have almost none; White Dwarfs, Neutron Stars and Black Holes have none.

Mariterra is only ever the birth planet. Sulfuria has a Sulfuric Acid ocean. There is no Sulfuria in the birth system.

### Short on silicon, titanium or crude oil: which planets should I look on?

Each planet type has a mostly fixed set of ores. The birth planet, Mariterra, has no Silicon Ore or Titanium Ore. Gas giants and ice giants have no ore at all.

Only ocean-type planets have crude oil; no other planet does. Where to look for each:

- Crude oil: Most Tropicana, Sakura Ocean, Next Pandora Swamp, Prairiea
- Silicon Ore: Most Tropicana, Next Halitum, Also a fair amount Gobi, Sakura Ocean, Pandora Swamp
- Titanium Ore: Most Glacieon, Next Lava, Maroonfrost, Also a fair amount Sulfuria, Cyclonius

Short on silicon? A smelter turns 10 Stone into 1 Silicon Ore. The lists above are what a planet type usually has; check the planet details for how much a given planet has.

### Which planets are windy?

Key number: 0 ~ 160%

A Wind Turbine’s power is multiplied by the planet’s Wind Energy Ratio. It depends only on the planet type; all planets of one type are the same.

Windiest: Cyclonius 160%, Scorchedia and Onyxtopia 150%, Icefrostia 130%.

Halitum 110%. Among ocean-type planets, Prairiea, Savanna and Aquatica 110%; Mariterra and the rest 100%.

Gobi and Sulfuria 80%; Lava, Glacieon and Maroonfrost 70%; Geloterra 40%.

Desolus 0%: Wind Turbines make no power there.

### How high can the Solar Energy Ratio go?

Key number: up to 174%

The closer to the star, the higher it is. Past 100% it grows more and more slowly.

Planets next to Giants are highest, 140%–174%; the Neutron Star’s planet is about 145%.

The closest planet of an O or B-type star is about 150%; the brightest in the birth system is usually around 130%.

Next to a White Dwarf it is only 20%–55%; the Black Hole’s planet is 85%–97%.

A moon counts by how far the Giant it orbits is from the star.

### What are “Tidal Locking” and “Horizontal Rotation”?

A few planets rotate in a special way, and the planet info says so.

Tidal Locking Permaday and Permanight: one side always faces the star. On that side Solar Panels always make power, and Ray Receivers never stop. About 2% of rocky planets.

Orbital Resonance 1:2 and 1:4: day and night are much longer than normal. About 1.5% each.

Tidal locking only happens on rocky planets that orbit the star directly and fairly close. Moons never have it.

Horizontal Rotation: the axis lies almost flat, so the two poles take turns facing the star. About 4%. Reverse Rotation: it spins the opposite way to other planets. About 5%.

### How long is a day on a planet?

Key number: about 10 min

The Rotation Period is in the planet info, in seconds.

On most planets a day is 6–18 minutes, and half are around 10 minutes.

Rocky planets next to White Dwarfs, Neutron Stars and Black Holes spin faster.

Solar Panels make no power at night. A faster spin only means day and night switch more often; the average power over a day is the same.

### How far is 1 AU or 1 ly?

Key number: 1 ly = 60 AU

1 AU is 40,000 m. 1 ly is 60 AU, which is 2,400,000 m.

Stars are at least 2 ly apart. The whole cluster is flat, like a plate.

Rocky planets all have a radius of 200 m, so they are the same size. Gas Giants and Ice Giants have a radius of 800 m. You can’t build on them, only put Orbital Collectors in orbit.

### Which Gas Giant has more deuterium?

Key number: 4×

There are two kinds of Gas Giant with the same name. One gives Hydrogen and Deuterium at about 24:1, the other at about 5:1, so 4× as much Deuterium as the first.

The Deuterium-rich kind is only outside the birth system, about a third of Gas Giants. Check the Deuterium line in the planet info to tell them apart.

Ice Giants give Fire Ice and Hydrogen at about 7:3.

## Upgrades

### Where are the upgrades?

The tech tree window has two tabs at the top: “Technologies” and “Upgrades”. Everything you can raise level by level is in the “Upgrades” tab.

Open a tech to see how much each level adds.

### What do the mecha and building upgrades do?

Drive Engine: level 1 low-altitude flight, 2 space, 3 faster flight, 4 warp, 5 faster warp.

Mecha Core: core energy cap and durability. Energy Circuit: energy recovers faster. Mechanical Frame: walk faster. Inventory Capacity: bigger inventory.

Communication Control: more Construction Drones, and at some levels each trip builds more. Drone Engine: drones fly faster.

Mass Construction: level 1 unlocks blueprints, and later levels raise how many buildings one blueprint can hold. Vertical Construction: Matrix Labs, Storage and Storage Tanks stack higher.

### What do the production and logistics upgrades do?

Research Speed: labs research faster. Vein Utilization: mining takes less and goes faster, and more drops in combat mode.

Logistics Carrier Engine: Drones, Distributor drones and Vessels all fly faster, and level 4 lets vessels warp. Logistics Carrier Capacity: one trip carries more, and from level 9 each station slot holds more.

Station Integrated Logistics: how many layers a station stacks when it outputs. The Pile Sorter ones: how many items a Pile Sorter takes at once and how many layers it stacks.

Solar Sail Life, Ray Transmission Efficiency and Solar Sail Attaching Speed are for Dyson spheres. Cosmic Exploration sets how far you can see ore.

### How many Universe Matrices do the endless upgrades take?

Key number: +8,000/level

Endless upgrades only take Universe Matrix and go up to level 10,000. Below, “level N” means the cost to reach that level.

Some go up by the same amount each level: Research Speed level 4 takes 8,000, then 8,000 more each level, 136,000 at level 20. Vein Utilization level 6 takes 4,000, 4,000 more each level. Ray Transmission Efficiency level 8 takes 2,000, 2,000 more each level.

Others grow faster and faster (with the square of the level):

Logistics Carrier Engine: level 7 2,000, level 10 32,000, level 20 392,000.

Kinetic Weapon Damage, Explosive Weapon Damage and Energy Circuit: level 6 4,000, level 10 60,000, level 20 480,000.

Energy Weapon Damage: level 6 6,000, level 10 150,000, level 20 1,350,000.

Combat Drone Damage: level 5 4,000, level 10 214,000, level 20 1,534,000.

Mecha Core: level 6 1,000, level 10 15,000, level 20 120,000. Enhanced Structure: level 6 2,000, level 10 20,000, level 20 135,000.

Energy Shield only becomes endless at level 26, which already takes 462,000.

Worked out from the game data, not tested in game. Sprayed matrices cut the cost somewhat.

### Which upgrades should a new player take first?

Mass Construction level 1: you need it to use blueprints.

Communication Control and Drone Engine: you build faster, so pasting blueprints is faster too.

Drive Engine: level 2 to go to other planets, level 4 to jump between star systems. Energy Circuit and Mecha Core: flying and drones both use core energy.

Once logistics is spread out, upgrade Logistics Carrier Engine and Logistics Carrier Capacity. Keep upgrading Vein Utilization over the long run.

## Defending against the Dark Fog

### What does each turret hit?

Gauss Turret: uses bullets, hits ground and air, 44 m, cheap and low power.

Laser Turret: no ammo, hits ground and air, 40 m, 3 MW while firing, so it uses a lot of power.

Implosion Cannon: uses shells, 12 to 58 m, cannot hit targets that are too close, high damage.

SR Plasma Turret: uses Plasma Capsules, hits ground, 8 to 55 m, 4.2 MW while firing.

Missile Turret: uses missiles, hits ground up to 60 m and space up to 4200 m.

Plasma Turret: uses Plasma Capsules and Antimatter Capsules, hits space only, 6500 m.

### How do I load ammo into turrets?

Sorters cannot put items into a turret. Build the turret right on top of a belt, and it takes ammo from the belt piece under it.

One belt can run through a whole row of turrets. Just put ammo on the belt.

Spray the ammo with Proliferator: each ammo does 12.5%, 20% or 25% more.

A Battlefield Analysis Base does not resupply turrets.

### How much damage does each ammo do?

Key number: 1500

Damage per shot before upgrades, and shots per box or set:

Bullets: 
- Magnum Ammo Box: Damage per shot 7, Shots 30
- Titanium Ammo Box: Damage per shot 16, Shots 30
- Superalloy Ammo Box: Damage per shot 36, Shots 30

Shells: 
- Shell Set: Damage per shot 45, Shots 12
- High-Explosive Shell Set: Damage per shot 100, Shots 12
- Crystal Shell Set: Damage per shot 220, Shots 12

Missiles: 
- Missile Set: Damage per shot 21, Shots 24
- Supersonic Missile Set: Damage per shot 54, Shots 24
- Gravity Missile Set: Damage per shot 120, Shots 24

Capsules: 
- Plasma Capsule: Damage per shot 300, Shots 10
- Antimatter Capsule: Damage per shot 1500, Shots 10

Jamming Capsules and Suppressing Capsules do no damage. Each one can jam 180 times.

Upgrades for Kinetic Weapon Damage, Explosive Weapon Damage and Energy Weapon Damage add damage. Spraying ammo with proliferator gives a few more shots.

The three damage upgrades add 10%, 10%, 20%, 30% and 30% at levels 1 to 5, which doubles the damage in total. From level 6, with no level cap, each level adds another 20%.

### What do Jammer Towers, Signal Towers and shields do?

Jammer Tower: uses Jamming Capsules and Suppressing Capsules, and slows enemies within 40 m.

Signal Tower: marks nearby ground and space enemies, so Missile Turrets can hit them beyond their own range. Nearby ground enemies attack it first. It has 3000 durability.

A Signal Tower also makes Dark Fog bases within about 100 m grow faster, so do not put it too close to a base.

Planetary Shield Generator: blocks only damage from space, and Relay Stations cannot land in the covered area. Blocking uses power, and it recharges from spare power on the grid. At most 80 per planet.

Battlefield Analysis Base: sends drones to repair damaged buildings (and, after Auto Reconstruction Marking, rebuild destroyed ones), picks up nearby drops, and sends combat drones.

### How many fighter squadrons can the mecha carry, and how many slots each?

Key number: 8 × 12

Ground and space each go up to 8 squadrons of 12 slots. You start with none; it all comes from tech.

Researching “Prototype” gives 1 ground squadron, and “Corvette” gives 1 space squadron, each with 4 slots. “Ground Squadron Expansion” and “Space Fleet Expansion” then add slots and squadrons, 7 levels each.

Space squadron positions have sizes: a small one holds a Corvette and counts as 1 slot, a large one holds a Destroyer and counts as 4. Ships past the slot count are not loaded.

“Ground Squadron Expansion” also adds slots to the Battlefield Analysis Base’s squadrons.

In the Combat Interface, left-click the ground to send the ground squadrons in command there. It must be within 100 m of the mecha. Right-click cancels the dispatch.

### How do I set up a defense?

First find which direction the Dark Fog base is. Put turrets on that side, a bit away from your factory.

Early: a row of Gauss Turrets on an ammo belt, with a Battlefield Analysis Base behind them to repair buildings and pick up drops.

Mid game: add Implosion Cannons against groups on the ground and Missile Turrets, plus Signal Towers to widen the missiles’ reach.

Space: Planetary Shield Generators block space damage and keep Relay Stations from landing. Plasma Turrets and Missile Turrets hit enemies in space.

Turrets do not attack Relay Stations by default. Attacking one means open war with the Dark Fog. If you want that, turn it on in the turret settings.

Laser Turrets, SR Plasma Turrets and shields use a lot of power, so keep enough generation.

### When Dark Fog destroys a building, how much of what is inside is left?

Key number: 50%

Only part of it, dropped on the ground. Unlike dismantling, nothing goes back to your Inventory.

Logistics Stations: each slot drops 40%–60% of its items. Logistics Drones, Logistics Vessels and Space Warpers parked in the station drop the same way.

Depots: each slot has a half chance to drop all of it and a half chance to lose all of it. The Battlefield Analysis Base’s storage works the same.

Everything on a belt drops (inferred). What is inside Assemblers, Smelters, Matrix Labs, Storage Tanks and the like is almost all lost.

Dropped items do not vanish, so you can go and pick them up. A ghost of the building is left in place; after you research Auto Reconstruction Marking, a Battlefield Analysis Base rebuilds it from that.

### What does it take for buildings destroyed by the Dark Fog to rebuild themselves?

Key number: 1–30/s

Research Auto Reconstruction Marking first. A destroyed building leaves a ghost in place that keeps its recipe and other settings. Once researched, the mecha and Battlefield Analysis Bases mark these ghosts so drones rebuild them. Without it, drones ignore them.

Auto Reconstruction Marking levels 1–5 mark 1, 3, 6, 15 and 30 per second, nearest first; level 6 marks everything in range at once. Level 1 needs only Electromagnetic Matrix.

Rebuilding still takes 1 of that building, from the mecha inventory or the base storage. A base without power does nothing.

Only within build range: around the mecha, or around a base. The switch is on by default and can be turned off in the mecha panel and the base window.

Without the tech you can fix it yourself: place the same building over the ghost by hand, or paste a blueprint over it (inferred).

### What stops a destroyed Dark Fog ground base from growing back?

Key number: 2 min

Only filling in its crater removes it. Destroying the core leaves a crater (Core Driller) that never goes away by itself, and the base is still there.

Left alone, it grows back: after about 2 minutes, the Relay Station above the base pours matter into the crater until the core rises again. This happens even with nothing else left around it, and later Relay Stations can also take over the crater.

Clear it out first: destroy every remaining Dark Fog building of that base and kill all its units. Until then, Foundation cannot cover about 11 m around the crater, and the button tooltip says “Buildings Not Fully Destroyed” or “Units Remain”.

Three ways to fill it: brush Foundation over it or click “Refill Core Driller” (100,000 Soil Pile plus a ring around it); build a Geothermal Power Station on it; or paste a blueprint with “Refill Core Driller” turned on.

Doing this within the first hour earns the achievement Strangle in the Cradle.

## Tech and Dark Fog

### What do the Dark Fog settings mean?

Enemy Forces is on by default in a new game. Turn it off and there is no Dark Fog. Once the game starts you cannot change the settings, except Aggressiveness, which you can change with the Dark Fog Communicator by spending Metadata.

Aggressiveness has six levels. Dummy never attacks. Passive only fights back when you hit it. Torpid, Normal, Sharp and Rampage attack on their own: the higher the level, the faster the threat fills and the more often they come.

Initial Level 0 ~ 10: the level of nests and bases at the start. Initial Growth and Initial Occupation: how much the nests have grown at the start, and how many star systems already have nests. Max Density: the most space nests per star system.

Growth Speed: how fast nests build and spread. Power Threat Factor and Combat Threat Factor: how much threat you add by using power and by fighting. Combat Experience Factor: how fast they gain experience when hit.

### How should a new player set Dark Fog?

Do not want a war: turn off Enemy Forces. Want to fight them yourself but not be attacked: set Aggressiveness to Passive.

Want to fight but afraid of it being hard: Aggressiveness Torpid, Initial Level 0, Initial Occupation 50%, Growth Speed 50%, all three factors 50%. Difficulty is about 0.31 (the default is 1).

The lower the difficulty, the less the Metadata multiplier gains. Maxing out the difficulty adds another 100%.

### Which Dark Fog setting is hardest?

Key number: 1 ~ 10

Difficulty is 1 by default and 10 with everything maxed.

Max out just one setting: Initial Level 10 or Combat Experience Factor 1000% is hardest, both 1.5. Next are Rampage, Power Threat Factor 1000% and Combat Threat Factor 1000%, all 1.375. Max Density 3x is 1.36 and Initial Occupation 200% is 1.27.

Aggressiveness and the two threat factors multiply with each other. When they are raised together, Aggressiveness matters most: with everything maxed, dropping only Rampage back to Normal takes difficulty from 10 to 7.

A warning pops up when difficulty goes above 6.

### What happens with Environmental Hazards on?

Chosen when you start a new game. Off by default. When on, the mecha takes damage from the environment: hitting the ground fast, sitting in water, sulfuric acid or lava, sinking into a gas giant’s clouds, or flying into a star.

Only the speed straight into the ground counts. The starting health survives about 1267 m/s. A hard landing also hurts buildings within 16 m.

The Energy Shield uses 8 times as much energy to block environmental damage.

The Metadata multiplier goes up, by at most 100%. With 1x resources and default Dark Fog settings, it goes from 200% to 260%.

### What does Vegetation Destruction do?

On by default: when the mecha walks or flies into trees, it knocks them down.

When off, the mecha no longer breaks vegetation, and weapons do only one tenth of the damage to it. It does not change the Metadata multiplier.

### Where is the Dark Fog Communicator?

Only saves with Dark Fog on have one. It is a fixed object orbiting the star of your home system, a bit farther out than the outermost planet. It is not an item.

After the prologue, Space Navigation marks it. Fly within 500 m and press [E] Interact to open it.

### What can the Dark Fog Communicator do?

Key number: 15 ~ 180

It spends Metadata from Universe Matrix to change Aggressiveness, one level at a time, with no limit on how often.

Metadata for each step:

- Dummy ↔ Passive: Raise 15, Lower 60
- Passive ↔ Torpid: Raise 15, Lower 120
- Torpid ↔ Normal: Raise 30, Lower 180
- Normal ↔ Sharp: Raise 60, Lower 180
- Sharp ↔ Rampage: Raise 60, Lower 180

After lowering, the Metadata Output Multiplier stays lower for good. Raising it again does not bring it back. Example: on Normal with 1x resources, the multiplier drops from 200% to 175%.

### How do I make Dark Fog stop attacking?

Buy a Truce with Metadata in the Communicator. During a Truce, all Dark Fog in the cluster counts as Passive, and attackers fall back.

Time bought per 6 Metadata (on Normal):

- Electromagnetic Matrix: Minutes 1
- Energy Matrix: Minutes 2
- Structure Matrix: Minutes 5
- Information Matrix: Minutes 15
- Gravity Matrix: Minutes 30
- Universe Matrix: Minutes 60

Torpid doubles them, Sharp divides by 1.5, Rampage divides by 2.

You can put in at most 600 at once, and the time adds up. On Dummy or Passive there is nothing to buy.

When time runs out, the old Aggressiveness comes back. Click Tear Up to end it early. Metadata is not refunded.

### Does changing Aggressiveness affect achievements?

Metadata spent at the Communicator does not count as using Metadata, so it does not block achievements.

But 6 achievements need Valid Difficulty of at least 1: A Penny Saved, Strangle in the Cradle, Peace & Love, In the Spotlight, War has Changed and Won’t Lie Low. If lowering Aggressiveness puts difficulty below 1, you cannot get them.

### When do Dark Fog materials start dropping?

Key number: 3 / 12 / 15 / 18 / 21 / 24

Only moving Dark Fog ground units drop items when killed. Dark Fog ground buildings drop only Soil Pile, and space units drop nothing.

The base must be high enough level. Each kill rolls 3 times. Chance per roll:

- Energy Shard: From base level 3, Chance per roll 1.2%
- Dark Fog Matrix: From base level 12, Chance per roll 1%
- Matter Recombinator: From base level 15, Chance per roll 0.8%
- Silicon-based Neuron: From base level 18, Chance per roll 0.9%
- Negentropy Singularity: From base level 21, Chance per roll 0.6%
- Core Element: From base level 24, Chance per roll 0.65%

Grating Crystal drops from level 15; Unipolar Magnets and Antimatter Fuel Rods also from level 24, Quantum Chips from level 21.

### How long until Dark Fog drops disappear?

Key number: 10 ~ 110 s

Dark Fog drops vanish if you do not pick them up: at most 110 s, sooner the more drops lie around, at least 10 s.

It counts the piles in the whole cluster at the moment of the drop: 110 s with none, 90 s with up to 25, only 30 s with two or three hundred. Soil Pile gets half.

Drops already flying to you no longer vanish. If your Inventory and Logistics List are both full, what does not fit drops again and lasts only 30 s.

Items spilled by dismantling or by a destroyed building do not vanish, but they do count as piles.

Tip: do not leave unwanted items lying around, so Dark Fog drops last longer. Auto pickup only takes Soil Pile and items set to Auto Pickup in the “Pickup / Drop Filter”.

### Why won’t Core Elements drop?

Besides a level 24 base, you first need the Antimatter Fuel Rod unlocked (Controlled Annihilation Reaction).

After the first drop this check no longer applies.

### How do Dark Fog techs appear?

Digital Analog Computation, Matter Recombination, Negentropy Recursion and High-Density Controlled Annihilation are hidden techs. Each appears once you have its Dark Fog material.

One drop is enough. By the game code, a drop counts even if you never pick it up.

### What do Dark Fog techs unlock?

Digital Analog Computation: Self-evolution Lab, 3x speed.

Matter Recombination: Re-composing Assembler, 3x speed.

Negentropy Recursion: Negentropy Smelter, 3x speed.

High-Density Controlled Annihilation: Strange Annihilation Fuel Rod. These techs cannot be bought with Metadata; you have to research them.

### What do Dark Fog buildings cost?

Re-composing Assembler: 1 Assembling Machine Mk.III, 10 Matter Recombinators, 30 Energy Shards, 4 Quantum Chips.

Self-evolution Lab: 1 Matrix Lab, 10 Silicon-based Neurons, 20 Dark Fog Matrices, 4 Quantum Chips.

Negentropy Smelter: 1 Plane Smelter, 10 Negentropy Singularities, 30 Energy Shards, 4 Quantum Chips.

Strange Annihilation Fuel Rod: 8 Antimatter Fuel Rods, 1 Core Element, 2 Strange Matter, 1 Frame Material.

### What are Dark Fog materials used for?

Mostly for three 3x buildings: the Self-evolution Lab, Re-composing Assembler and Negentropy Smelter (materials in the previous entry).

Dark Fog Matrices also make the Dark Fog Lens: in a Ray Receiver it makes 4 times the Critical Photons of no lens.

Core Elements make Strange Annihilation Fuel Rods. One holds 72 GJ, 10 times an Antimatter Fuel Rod.

Energy Shards work as fuel: put them in the mecha’s fuel slot. Hand-crafting is 1.5 times faster with them.

Ammo does not use Dark Fog materials.

You can also trade Universe Matrix Metadata for them: 1 Metadata gives 20 Dark Fog Matrices, or 60 Energy Shards, or 10 of any other Dark Fog material. This counts as using Metadata, so this save cannot earn 7 achievements.

### How do I get more Dark Fog drops?

Research Vein Utilization to raise drop amounts. Higher-level bases drop more at once.

Items you have not unlocked drop at only 40%; Dark Fog materials count as locked until their first drop.

A higher resource multiplier in new game settings raises normal item drops (up to 2x), but not Dark Fog materials.

### How does Dark Fog level up?

Key number: Max 30

Dark Fog gains experience only when it is attacked, by turrets or by the mecha.

Experience is shared with other bases on the planet and the space hive, and spreads to other systems, less the farther away.

The cap is level 30. A new game can start Dark Fog at level 0 to 10.

### How does threat build up?

A planetary base watches the planet’s power use and generation; grids nearer the base count more. Attacking near the base also raises it.

A space hive watches the power from the system’s Dyson sphere and swarm; attacking the hive also raises it.

When threat is full, it attacks and threat resets. Dark Fog set to Passive never attacks on its own.

### Does a Seed have an attack?

Key number: 18000 hp

No. A Seed is a ship built by a Dark Fog space hive. It goes to other systems to build new hives, or to bring back hives that were destroyed.

It has no weapons. It does not attack you and never lands on a planet.

It has 18000 hp (more at higher levels). The mecha and your space fleet can shoot it down. If it is destroyed on the way, it never arrives.

When a Seed is about to arrive at a system where you have buildings, “An Approaching Seed” pops up.

### What does each Cosmic Exploration level show?

Key number: 6 ly

Level 1: the veins on your current planet, plus planets where you have built factories.

Level 2: all reserves in your current system.

Level 3: systems within 6 ly of the mecha, not of the birth star.

Level 4: the whole cluster. Wherever a level shows reserves, it shows rare resources too.

### How is Metadata earned?

From the average matrix output per minute over the last hour, times the cluster’s Metadata multiplier.

Several saves on the same cluster address only count the best one.

Metadata made in a cluster can only rebuild Icarus in that game. Start a new game on another cluster address to spend it on techs or turn it into matrices.

Saves that used sandbox mode make no Metadata.

### How is the Metadata multiplier set?

Key number: 400% ~ 40%

From the resource multiplier:

- 0.1x: Metadata multiplier 400%
- 0.5x: Metadata multiplier 200%
- 1x: Metadata multiplier 100%
- 2x: Metadata multiplier 80%
- Infinite: Metadata multiplier 40%

With Dark Fog on, difficulty adds more, and maximum difficulty adds another 100%.

A save keeps the lowest multiplier it ever had. Lowering aggression with the Dark Fog Communicator lowers it for good.

### What does the Dark Fog Lens do?

Key number: × 4

It is made from 1 Graviton Lens and 12 Dark Fog Matrices.

In a Ray Receiver it makes 4 times the Critical Photons of no lens; a normal Graviton Lens makes 2 times.

Both lenses last 10 minutes each.

## Achievements

### When can a save not earn achievements at all?

When it becomes a Sandbox Mode save: you chose Sandbox when creating it, you clicked “Continue in Sandbox Mode” after the mecha was destroyed, or you ticked “Activate Sandbox Tools” when loading. There is no way back.

When you did not build the save yourself: playing someone else’s save, switching accounts, or copying a save between platforms.

When the save has recorded an “abnormality”. It mostly comes from mods that change data, edited blueprints (for example a miner speed above the limit) or console commands. Once written into the save it does not go away. Load an earlier save.

Very old saves (created before September 2021) and saves where you clicked “Remove all achievement data” have achievement detection turned off. Click “Enable detection” in the achievement panel to turn it back on.

### Can I still earn achievements after using Metadata?

Key number: 7

Most of them, yes. Only 7 are blocked: One giant leap for mankind!, Mission accomplished, x0.5 Resource (or less) completion, Didn’t break a sweat!, Mission impossible!, Strangle in the Cradle and Won’t Lie Low.

These count as using Metadata: buying a tech with Metadata, and extracting matrices or Dark Fog materials from Metadata. Only this one save is affected.

These do not count: changing Aggressiveness or buying a Truce at the Dark Fog Communicator, and reviving the mecha with Metadata.

### Which achievements need difficulty 1.0?

Key number: 6

6 of them: A Penny Saved, Strangle in the Cradle, Peace & Love, In the Spotlight, War has Changed and Won’t Lie Low. All need Dark Fog on.

With every Dark Fog setting at its default, difficulty is exactly 1.0. If you lower any setting when creating the save, these 6 are gone for good.

Lowering Aggressiveness later at the Dark Fog Communicator does the same, and raising it back does not restore them.

“You Started It” needs the Dark Fog to destroy you while Aggressiveness is Passive, and Passive puts difficulty below 1. So it cannot be earned in the same save as the 6 above.

### Which achievements are only checked at the moment of finishing the game?

They are checked once, when you finish researching “Mission Completed !”: Memento!, Mission accomplished, x0.5 Resource (or less) completion, the 25-hour and 10-hour completions, Solar Sail? No thank you!, Environmentalist, Alien Mineral Protection Act, A Penny Saved, Peace & Love and War has Changed.

If the save is in Sandbox Mode, has an abnormality or has detection turned off at that moment, you can never earn them.

Memento!: do not dismantle the Mecha Capsule by hand. Environmentalist: you cannot use a single Foundation. Foundations inside blueprints and filling in a Dark Fog base crater both count.

Solar Sail? No thank you!: no Solar Sail may ever enter orbit, so build the Dyson sphere with rockets only. Alien Mineral Protection Act: neither the mecha nor miners may mine rare veins.

War has Changed: you must never have built a Gauss Turret, Laser Turret, Implosion Cannon, Plasma Turret, Missile Turret, Jammer Tower or SR Plasma Turret. Signal Towers, shields and Battlefield Analysis Bases are fine. Peace & Love: do not destroy Dark Fog buildings. Destroying Dark Fog units is fine.

### How are the timed achievements timed?

They use in-game time. Saving and loading do not reset it, and it does not run while paused.

Within the first hour: One giant leap for mankind! (land on another rocky planet), Strangle in the Cradle (destroy a Dark Fog ground base, then fill in the crater or build a Geothermal Power Station on it), Won’t Lie Low (get the Dark Fog nest in your starting system to attack you).

25-hour and 10-hour completions: the resource multiplier must be 1x or lower. Infinite does not count.

None of these allow Metadata, so you cannot buy techs to speed up.

### Why does achievement progress vanish when I load a save?

Many cumulative achievements only count the current save, and loading starts from 0 again. Examples: launching 100,000 Solar Sails, uploading Universe Matrices, total power used. Finish them in one save.

Some need things to happen “at the same time”: 20 veins buried at once, 100 Ray Receivers at 85% efficiency or more receiving at once (raise “Ray Transmission Efficiency” first), 40 Laser Turrets firing at one target at once.

The achievement itself is stored on your account and syncs to Steam once earned. It does not follow the save.

### How do I get a few of the obscure achievements?

Let there be light!: have 4 artificial stars burning at once. Build one at the south pole and one at the north pole of your home planet (within about 11° of the pole), one on a Glacieon planet, and one on the side of a tidally locked planet that faces away from the star.

Before our time: fly to another star system without warping, and land there, before “Drive Engine” level 4. Even the nearest star is 2 to 3 light-years away and the trip takes dozens of minutes, so bring plenty of fuel.

Where no coal has gone before: from takeoff until landing on another planet, burn only coal in the fuel slot.

Low battery: stay on the ground with energy below 5% for 3 minutes. Space junk: run out of both fuel and energy in space, with no fuel in your inventory either.

I can see my house from here!: without entering flight, stand on top of a building 40 m high.

## Blueprint code

### What parts make up a blueprint code?

Key number: H4sI

It starts with BLUEPRINT:, then a run of comma-separated header fields: format version, icon layout, 5 icons, save time, game version, name and more. Version 0.10.35 saves format version 1, followed by the author and a description.

Inside one pair of double quotes is Base64 of gzip-compressed building data, so it always starts with H4sI.

After the last double quote comes a 32-digit hexadecimal checksum.

The save time is in .NET ticks: counted from year 1, adding 1 every 100 nanoseconds.

### How is the checksum computed?

It is a hash of all the text before the last double quote.

It is the game's own modified MD5: two of the starting values differ from standard MD5, so an off-the-shelf MD5 library gives the wrong result.

The game checks it first and errors out on a mismatch. So after you change the name, description or building data, recompute the checksum.

### How is the binary data laid out?

Little-endian.

It starts with 7 int32 values: version, cursor position x and y, cursor area, width and height of the selection, main area index.

Then 1 byte for the number of areas, and 14 bytes per area: index, parent area, latitude anchor, cells around the planet divided by 5, offset, width and height. Large blueprints that span latitudes are put together from several areas.

Then an int32 for the number of buildings, followed by the buildings one by one.

### What is stored in one building record?

It starts with an int32 that sets the format: -101 and -102 are the new formats from 0.10.31 (-102 adds a string after the parameters, used by Holographic Beacons), -100 is from 0.10.30, and other numbers are older formats.

Then the index, item ID, model index and area. Position x and y are in cells (east, north), z is in levels (one level is 4/3 m). Rotation is in degrees: 0 is north, 90 is east. In the new formats only sorters store the positions of both ends.

Then the links: the index and slot number of the building connected on the output and input side (-1 means not connected), the recipe ID and the filter item ID.

Last the parameters: a count (int16) followed by that many int32. Logistics stations always have 2,048.

The code we use to read and write blueprints is in src/vendor/codec of the [source code](https://github.com/zoujack018/dsp-handcraft), open source under GPL-3.0.

### Where do Dyson sphere blueprints go?

Dyson sphere blueprints start with DYBP:, factory blueprints with BLUEPRINT:. They are not interchangeable.

Paste them in the Dyson sphere editor: single shell layer, all shell layers, Dyson swarm orbits and the whole sphere each have their own paste button.

If the clipboard holds the wrong type, that paste button is greyed out.

### Can a blueprint be mirrored?

No. A pasted blueprint can only turn by 90° (180° for large multi-latitude blueprints); the game has no mirror or flip.

To change the belt or building tiers of a whole blueprint, use the [Blueprint Viewer](https://dspbp.com/en/viewer/): paste the blueprint code and swap tiers for logistics stations, belts, sorters, smelters, assemblers, chemical plants, labs and proliferator across the whole blueprint.

One-click adjust has three settings: highest (Dark Fog), highest and lowest. Then click Copy blueprint and paste it back into the game.

The viewer also shows what the blueprint makes per minute, what has to be brought in, which buildings to prepare and how much power it uses.

### Can I paste a blueprint with buildings I don’t have?

Yes. Buildings you have are used directly, and the ones you don’t are placed as green ghosts.

Once you have that building in your inventory, the mecha fills nearby ghosts automatically, and Construction Drones build them. It does not refill while the mecha is flying in space.

You can also hold the left mouse button on a ghost to build it by hand.
