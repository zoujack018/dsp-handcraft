# Dyson Sphere Program not working: grey blueprint, idle factory

Why a blueprint is grey, a factory stopped, a lab is idle, Drones and Vessels do not deliver, or Ejectors do not fire.

Web page: https://dspbp.com/en/tips/why-stopped/

## Why isn’t it working?

### Why did my factory stop?

Key number: 100 / 10 / 20

“Lack of material”: one of the inputs is not enough for one cycle.

“Product overflow”: nobody takes the finished items away. A Smelter stops at 100 stored, an Assembler at 10 cycles of output, and a Chemical Plant, Oil Refinery or Particle Collider at 20 cycles.

For a recipe with several products, any one product that is full stops the whole machine. For example, if nobody takes the Hydrogen from Plasma Refining, the refinery stops.

“Insufficient power” slows it in proportion, and below 10% power it stops completely.

### Why did my Mining Machine or Water Pump stop?

Click it and check the status on the panel:

- Product overflow: Items cannot get out: no belt on the output, or the belt is full and not moving. The machine stops once it holds 50.
- No vein: The ore in range is mined out. Dismantle it and place it somewhere else.
- Suspended: Power supply is below 10%. Connect it to the grid, or add more power.

Items leave through a belt connected straight to the output. Sorters cannot connect to a Mining Machine, Water Pump or Oil Extractor. If you need the items right away, click the building and then the product icon on the panel to take them.

The Advanced Mining Machine works differently. It stores items in a slot, like a logistics station, and stops when the slot is full. Take the items away with a belt, or have another logistics station send drones to fetch them.

### What do the three power icons over buildings mean?

There are three kinds of power icons:

- Power Grid disconnected: What it means The building is outside every power coverage area, What to do Add a Tesla Tower
- No power supply within Power Grid: What it means This grid’s sufficiency is below 10% and the building stops, What to do Add power plants or fuel
- Severe power shortage: What it means Sufficiency is between 10% and 50%, What to do Add power plants

Once sufficiency is above 50%, the icon goes away even if power is still short. The building is still slower than at full power.

### What are the warning icons at the top?

The row of icons with numbers at the top of the screen is the alert bar. The number is how many places have that problem. Places and beacons you track are shown here too.

Hover over an icon and a list sorted by type appears below, with lines pointing to each spot. Left-click the icon to keep the list open.

Mining Machines, Assemblers, Matrix Labs, fuel-burning power plants, turrets and the like do not report by default. To watch one, click it and switch “Alarm Off” on its panel to “Alarm On”. After that, problems such as no power, missing materials or no recipe show up at the top. You have to turn this on for each building.

With the alarm on, a Mining Machine only reports power shortage and ore running low. It does not report that its output is blocked. A depleted ore node [shows its own popup](https://dspbp.com/en/tips/recipes/#ore-depleted), with no alarm needed.

Two things alert you without turning anything on: damaged buildings, and building ghosts (placed but not built yet) that lack materials.

The icons above buildings are a different thing. They show even without the alarm on. If they clutter the screen, turn them off by type under “Building warning icon” on the “Gameplay” tab in the settings. Or turn off “Building Alarm” entirely in [Detail Display](https://dspbp.com/en/tips/stars-planets/#detail-display).

### Why is my lab idle?

The Matrix Lab must be set to Research Mode. All labs work on the first item in the queue together; you cannot pick one each.

“Waiting for technology” means the queue is empty or paused, the first tech still needs another tech researched, or the first tech is one the mecha must research itself, such as Drive Engine level 1 or the Dark Fog techs.

“Lack of matrix” means the tech needs a matrix that is missing. Sorters stop at about 10 of each matrix per lab; by hand you can put in up to 100.

Below 10% power it stops.

### How much input does a factory stock up?

Key number: 3 s

It stocks each input for about 3 seconds: as many cycles as it can do in 3 seconds, plus 1, and at least 2.

Examples: for Iron Ingot, an Arc Smelter stocks 4 Iron Ore, a Negentropy Smelter 10.

With Proliferator on speedup it uses the faster speed and stocks a bit more; on extra products it does not change.

A Sorter drops its whole stack in at once, so the real amount can be a bit more.

A Matrix Lab doing research stocks 10 of each matrix. A lab making matrices mostly stocks 6 of each input.

### Why is my Fractionator making nothing?

Hydrogen must be able to go into a Fractionator and also come out. It goes in one port, and whatever did not turn into Deuterium leaves by another. Deuterium comes out of its own third port.

Figure: Top view of a Fractionator: Hydrogen goes in one side port and out the other. A third port on the side outputs only Deuterium.

The whole Fractionator stops if any of these happens: no Hydrogen comes in; the Hydrogen output has no belt or the belt is jammed; nobody takes the Deuterium away; power is below 10%.

If you chain them in a row, send the Hydrogen at the end back to the front or somewhere else. Otherwise it backs up and they all stop, from the last one to the first.

If everything flows and it is just slow, that is normal. Without proliferator, it takes 100 Hydrogen on average to get 1 Deuterium. For the math, see [how much Deuterium one Fractionator makes](https://dspbp.com/en/tips/recipes/#fractionator).

### Why won’t my Logistics Drones deliver?

Both stations must be on the same planet. For the same item, one is set to “Local Provider” and the other to “Local Receiver”. “Depot” does not pair.

The sending station needs a free drone and power: 0.8 MJ per trip, plus 40 kJ per meter.

The provider’s stock must be above (drone capacity − 1) times “Min. Load of Drones”, which is 10% by default. The receiver must still have room in that slot.

The distance must be within “Drone transport range”, which is the whole planet by default.

### Why won’t my Logistics Vessels leave?

Both must be Interstellar Logistics Stations on different planets (the supplier can also be an Orbital Collector). For the same item, one is set to “Remote Provider” and the other to “Remote Receiver”.

The supplying station needs enough available stock to meet the minimum load. The default is 100%, usually a full vessel. If the slot has a lower storage limit, reaching that limit is enough.

The station needs a free vessel and enough power, and the distance must be within “Vessel transport range”.

With the default settings, trips of 12 AU or more require vessel warp to be unlocked and at least 2 Space Warpers at the dispatching station.

With Self-check Pairing or Designated Pairing, tasks with no pairing set get no vessels.

### Why is my Logistics Distributor idle?

Click the Distributor first. The panel tells you what is missing:

- Operation failed: No recipient specified: What to do Choose to deliver to the mecha or to other Distributors
- Operation failed: No item filter specified: What to do Pick an item in the panel
- Active distribution failed: No Logistics Bot: What to do Put in Logistics Bots, up to 10
- Active distribution failed: Power Grid disconnected: What to do Give it power
- Abnormal: Excess items: What to do The Depot has no room. Free up space, or click to take the items out

If there is no message and it still does nothing, check the other end.

Delivering to the mecha: the mecha must be within [Distribution Range](https://dspbp.com/en/tips/stations/#dispenser-range), which is only about one ninth of the planet at the start. The “Logistics” list next to your Inventory must be switched on and include the item. It delivers only when you have less than the lower limit, and takes only when you have more than the upper limit. It does not deliver while you are sailing in space. For setup, see [how to restock your mecha automatically](https://dspbp.com/en/tips/stations/#distributor-mecha-refill).

Delivering to another Distributor: set one to “Provide to other distributors” and the other to “Request from other distributors”. Both need the same item and must be within Distribution Range. The supplying Depot needs the item, and the receiving Depot needs free space. For setup, see [how to move items from one Depot to another](https://dspbp.com/en/tips/stations/#distributor-transfer).

### Why does a mixed belt stop at my station?

A Logistics Station only accepts items that have a slot set and whose slot is not full yet.

If the item at the front of the belt does not qualify, it stops at the input. Nothing behind it can pass, whatever it is. So once one item is full, the others are cut off too.

Fix: give every item on the belt its own slot, and make sure each one has somewhere to go. Put items that tend to pile up on their own belt, or split them off before the station with the [Splitter filter](https://dspbp.com/en/tips/belts/#splitter-filter).

An Interstellar Logistics Station also takes Space Warpers, as long as the Warper slot is not full.

### Why is my Energy Exchanger idle?

A new Exchanger is on standby. Choose “Charge” or “Discharge” in the panel and wait a few seconds for it to start.

If it still does nothing, check by mode:

- Charge: Why it is not working The grid has no spare power
- Charge: Why it is not working No empty Accumulators are coming in
- Charge: Why it is not working Nobody takes the full ones away and 20 have piled up
- Discharge: Why it is not working No Accumulator (full) is coming in
- Discharge: Why it is not working Nobody takes the empty ones away and 20 have piled up
- Discharge: Why it is not working Nothing on the grid is using power

Charging only uses surplus power, and Accumulators on the same grid get it first.

A belt pointing into the Exchanger feeds it, and a belt pointing out takes items away. To keep it running you need both: one belt to bring them in and one to carry the swapped ones off.

### Why is my blueprint greyed out?

The blueprint button in the build bar is grey: you have not researched Mass Construction yet.

The blueprint has more buildings or foundations than Mass Construction allows, so the whole paste turns red. Upgrading Mass Construction raises the limit: level 5 removes the building limit, and level 6 removes the foundation limit too.

Blueprints do not work on gas giants.

One building in red: it hits something else; Matrix Labs or Storage are stacked too high (upgrade Vertical Construction); a belt is too steep without Super Magnetic Field Generator; a miner covers no veins or more than one ore type.

The game does not check whether the buildings in a blueprint are unlocked. [Missing buildings appear as ghosts](https://dspbp.com/en/tips/blueprint-code/#bp-without-items).

### Why are my Construction Drones slow?

How many fly at once depends on the Communication Control tech. How fast they fly depends on the Drone Engine tech.

Flying drones use energy from the Mecha Core. If it runs low they slow down, and if it runs out they stop.

No new drones are sent while the mecha is flying faster than 20 m/s. If you leave the planet, drones that are repairing or flying back are recalled at once, but those already sent to build still fly there and finish.

### Why won’t my ejectors and silos fire?

Key number: 5° ~ 60°

EM-Rail Ejector: no orbit chosen, no Solar Sails, not enough power, the “Target pitch angle” in its panel is not between 5° and 60° (it shows “Pitch Limit”), or another planet blocks the path.

Vertical Launching Silo: when the Dyson sphere has no node or frame that still needs structure, it shows “Idle, No demand”. It also holds fire when only shell surface is left, since shells need Solar Sails.

### My turret has ammo. Why won’t it fire?

First check whether it can hit the enemy at all:

- What it targets: When it cannot hit The Plasma Turret only hits the Upper Air and space. The Gauss Turret, Laser Turret, Implosion Cannon and SR Plasma Turret only hit the ground and Low Air
- Relay Station: When it cannot hit While it flies high, only the Missile Turret and Plasma Turret can hit it. This is off by default, so turn on “Upper Air”
- Too close: When it cannot hit The Implosion Cannon cannot hit within 12 m, and the SR Plasma Turret within 8 m
- Target switches: When it cannot hit One of “Ground”, “Low Air” or “Space” is turned off in the panel
- Power: When it cannot hit Sufficiency is below 10% and the panel says “Insufficient power”

If all of these are fine and the panel says “Searching Enemies”, there is simply no enemy it can hit. For each turret’s range, see [what each turret hits](https://dspbp.com/en/tips/dark-fog/#turrets).

### Why won’t my planetary shield charge or cover the whole planet?

Find what you see and check:

- Shield does not rise: The grid the generator is on has no spare power. Spare power on other grids does not help
- No response right after building: The generator has to charge itself first. “Support” on the panel takes a while to reach 100%
- Only covers one patch: One generator covers only one area. Spread more of them out, at least 36 m apart, up to 80 per planet
- Slows down near full: Normal. Past two thirds it charges slower and slower
- Just got broken through: It waits 6 seconds before it starts recovering

The shield recharges only from spare power on the grid. If your grid makes enough power but has none left over, the shield will not rise at all. Build more power generators.

Click “Fill Ratio” on the panel to switch to “Defense Coverage”. It shows how much of the planet’s surface is covered.
