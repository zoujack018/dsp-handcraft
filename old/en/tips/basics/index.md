# Dyson Sphere Program beginner questions: power, Foundation, fuel

Early power, why a building will not place, a full inventory, mecha fuel, and how to fly to other planets and star systems.

Web page: https://dspbp.com/en/tips/basics/

## Beginner questions

### What should I use for early power?

Key number: 2.16 MW

Wind Turbine: burns no fuel and works the same day and night. Each one makes 300 kW times the Wind Energy Ratio.

Solar Panel: burns no fuel. In full sun each panel makes 360 kW times the Solar Energy Ratio. Panels keep generating for a while after sunset. Store extra power in Accumulators.

Thermal Power Plant: 2.16 MW each. It needs fuel all the time. Coal, Crude Oil, Fire Ice, Refined Oil and Hydrogen all work.

Tip: place Wind Turbines first. Add Thermal Power Plants once you have Coal. Once you have silicon, build Solar Panels with Accumulators.

Thermal power runs short later on. One Miniature Particle Collider uses 12 MW, as much as 5.6 Thermal Power Plants. 100 Negentropy Smelters need 288 MW, about 134 Thermal Power Plants. Later, switch to Mini Fusion Power Plants (15 MW) and Artificial Stars (72 MW). Or build a Dyson sphere and collect power with Ray Receivers.

### Which keys open the inventory and star map?

These are the default keys:

Open panels:
- E: Inventory
- F: Replicator (crafting by hand is here)
- C: Mecha Panel
- T: Tech tree
- P: Statistics Panel (output and power use)
- I: Logistics Control Panel
- M: Planet View
- V: Star map
- H: Detail Display menu
- G: Guidebook

Enter modes:
- B: Build
- X: Dismantle
- U: Upgrade
- Z: Combat (picking up litter is here too)

I only opens after you research one of Planetary Logistics System, Distribution Logistics System or Holo Beacon. U only works once you have unlocked a higher-tier building, such as the Sorter Mk.II.

E and Esc close panels, and you cannot rebind these two. You can change all the other keys above in the settings.

### Why is the building red and cannot be placed?

"Collide with other object": it hits another building or belt. This is the most common one.

"Out of building range": when placing by hand, the spot is usually too far from the mecha. Move closer. When pasting a blueprint, a belt in it is too high. Upgrade Vertical Construction. "Foundation required": the ground is water or a low spot. Lay Foundation first.

"Lack Item": you do not have this building. Placing by hand only checks your Inventory, not tech.

Some buildings need a minimum gap. Power poles, Wind Turbines and Logistics Stations all report an error when too close. A Mining Machine needs veins of a single ore type in range. A Water Pump goes on the shore, with its body on land and its intake over the water.

"Conveyor Belt can't be directly connected...": a belt cannot feed a factory directly. Put a Sorter between them.

### Why does my Sorter not pick anything up?

Click the Sorter and read its status. "Waiting for cargo": there is nothing to pick up. "Idle": the machine on the other side has enough input for now. "Waiting to unload": it cannot put the item down. For example the belt is jammed or the box is full.

From a factory, a Sorter only takes finished products. It cannot take out the inputs you put in. When feeding a factory, it only takes the items that factory is missing.

With a filter set, it takes only that one item. The direction is fixed when you place it. Whichever end you drag from is where it takes, and the other end is where it puts.

Below 10% power it does not move.

### Can I upgrade buildings in place?

Yes, no need to dismantle. Open "Upgrade Mode" in the build menu and click. The building is swapped for the next tier on the spot. Recipes and connections stay.

These can be upgraded: Conveyor Belts, Sorters, Assembling Machines, Smelters, Chemical Plants, Matrix Labs. Mining Machines, Depots and Logistics Stations cannot.

Each upgrade takes 1 new building from your Inventory. The old building goes back to your Inventory.

You can box-select a whole area. For Conveyor Belts, hold Shift to upgrade all connected pieces of the same tier on that belt. Click belts that merge into it separately. For pieces too far from the mecha, move closer and click again.

### What is Foundation for?

Foundation levels the ground. To put a building on water or in a low spot, lay Foundation first (Conveyor Belts do not need it). After “Steel Smelting”, Wind Turbines and Holo Beacons can go on water without it.

On land you can build without it. The building flattens high ground by itself and gives you the Soil Pile it digs up.

Foundation can also be painted and decorated. Terrain can be restored, and the Foundation you used is returned.

Tip: only lay Foundation when you expand onto water or low ground, or when you want it to look nice.

### How do I hide the UI and take screenshots?

Press F11 (default) to hide the UI. The first press hides the interface, the second also hides the mecha, and the third brings them back. Pressing Esc along the way also brings them back.

Press Shift+F11 (default) to enter screenshot mode, then press Enter to take a shot. There you can choose the resolution (the current view, 2 or 4 times that, or a fixed size), adjust the camera angle and lighting, and pause the game to frame your shot. Press Esc or Shift+F11 again to exit.

Pictures are in Documents\Dyson Sphere Program\Screenshot. Click “Explore Screenshots” on the panel to open the folder.

### What if my Inventory is full?

What does not fit goes to the matching slot in the Logistics List first. If that is full too, it drops on the ground.

Research "Inventory Capacity" for more slots. The Logistics List only exists after you research "Distribution Logistics System".

Put a Logistics Distributor on top of a Depot, load Logistics Bots, and pick an item. Then, in "Logistics" next to your Inventory, set a request range for that item. If you have too little, it is sent to you. If you have too much, it is taken away.

Tip: near home, set up a Depot on "Collect all types". When your Inventory is full, add the items you want gone to the Logistics List and lower their upper limit, and the Logistics Bots collect them. Items not on the list are not collected.

### How do I move lots of items to a Depot at once?

What each click does:

- Left-click: Only inventory open Pick up this slot, Depot open too Pick up this slot
- Shift+left-click: Only inventory open Pick up this slot, then click the same item to add more, Depot open too Move this slot to the other side
- Ctrl+left-click an item: Only inventory open Pick up all of that item, Depot open too Move all of that item to the other side
- Ctrl+left-click an empty slot: Only inventory open Sort automatically, Depot open too Sort first, then move everything to the other side
- Right-click: Only inventory open Split. You choose how many to take, Depot open too Split. You choose how many to take
- Ctrl+right-click an item: Only inventory open Take some from the total of that item, Depot open too Take some from the total of that item
- Holding items, right-click an empty slot: Only inventory open Put down 1, Depot open too Put down 1

With a Depot open, items move from the side you click to the other side.

The fastest way to empty a whole Depot: do not open it. Point at it with empty hands and press Ctrl+left-click. Everything inside goes into your inventory. If it is already open, Ctrl+left-click an empty slot in it.

It works the other way too. With a Depot open, Ctrl+left-click an empty slot in your inventory, and your whole inventory is dumped into the Depot. Your hands must be empty first. Whatever does not fit stays where it is.

If you have no empty slot at all, Shift+left-click one slot to move it away first. Then Ctrl+left-click the slot you freed.

### Can I take items without opening panels?

Yes. Point at a building and press Ctrl+left-click (default). With empty hands (no item on your cursor) it takes items out. With items in hand it puts them in. You have to be close enough. Hold the button and move the mouse along a row of the same building. It does them one after another.

What Ctrl+left-click with empty hands gets you:

- Assemblers, smelters and so on: Finished products. Ingredients stay inside
- Mining Machine: Ore that has been mined but not sent out yet
- Depot: Everything inside
- Thermal Power Plant and so on: The fuel inside
- Turrets that use ammo: The ammo inside

Logistics stations are the exception. This does not take cargo out of them. Open the panel to take it.

With a panel open there are two more keys. With empty hands, hold Tab to refill materials from your inventory. Hold ` (the key below Esc) to take the products.

Careful: if you press Tab with empty hands while a Depot panel is open, your whole inventory goes into the Depot, as much as fits.

### Where do dismantled items go?

The building and everything inside it go back to your Inventory. Half-finished materials in a factory are returned too.

What does not fit in your Inventory goes to the matching slot in the Logistics List. If that is full too, it drops on the ground. Items on the ground do not vanish (Dark Fog drops do). To pick them up, walk close, press Z to open the Combat Interface, then aim the mouse at them and hold the left button.

Depots and Logistics Stations often hold a lot. A pop-up asks before you dismantle them. Tip: free up Inventory space before dismantling.

### How do I throw away items I don’t want?

Pick the item up with your mouse and press Delete (default) to throw it out. Thrown items become litter. They stay on the ground and do not vanish on their own, so you [can pick them up again](https://dspbp.com/en/tips/basics/#dismantle-items).

Shift+Delete deletes the item forever. You cannot get it back.

When there is litter, a small panel showing the count as “… littered” appears. It has two buttons:

- Activate Combat Interface: Enter the combat interface and pick litter up yourself.
- Remove all litter: Deletes all litter in the whole universe at once. It happens as soon as you click, with no confirmation.

Think before you delete. Dark Fog drops you have not picked up count as litter too, so they are deleted as well.

### How fast is mining by hand?

You cannot upgrade it. It stays the same from start to finish. How much you mine per minute depends on the ore:

- Coal, Fire Ice: Per minute 120
- Stone: Per minute 80
- Iron, Copper, Silicon, Titanium, Organic Crystal: Per minute 60
- Kimberlite, Fractal Silicon, Grating Crystal, Stalagmite Crystal: Per minute 40
- Unipolar Magnet: Per minute 30

No tech speeds up hand mining. [“Vein Utilization”](https://dspbp.com/en/tips/recipes/#vein-utilization-scope) only affects mining buildings. You cannot mine Crude Oil by hand.

Mining uses 510 kW. Ore you mine by hand also comes out of the vein’s reserves (not when resources are set to infinite).

### How can I craft faster by hand?

The fastest is 4 times the starting speed. Replicator Speed under each condition:

- At the start: Speed 100%
- Research “High-Speed Assembling”: Speed 150%
- Then research “Quantum Printing”: Speed 200%
- Then burn Energy Shards: Speed 300%
- Energy Shards sprayed with Proliferator Mk.III: Speed 400%

100% means the time listed in the recipe. That is already faster than an Assembling Machine Mk.I (0.75×).

Energy Shard is a fuel dropped by the Dark Fog. It only speeds you up while it is burning. When Core Energy runs low, crafting still slows down.

### Which items can’t be crafted by hand?

You cannot craft these by hand. You need a building:

- Smelters: Cannot be hand-crafted Steel, Titanium Alloy, Diamond, Crystal Silicon, Silicon Ore (smelted from Stone)
- Oil Refinery: Cannot be hand-crafted Refined Oil, Hydrogen
- Chemical Plants: Cannot be hand-crafted Plastic, Sulfuric Acid, Graphene, Carbon Nanotube, Explosive Unit, Crystal Explosive Unit
- Miniature Particle Collider: Cannot be hand-crafted Deuterium, Antimatter, Strange Matter
- Assemblers: Cannot be hand-crafted Antimatter Fuel Rod, Antimatter Capsule, Strange Annihilation Fuel Rod
- Matrix Labs: Cannot be hand-crafted Universe Matrix

You cannot hand-craft the Organic Crystal recipe that uses Plastic. You can hand-craft “Organic Crystal (original)”, made from Log, Plant Fuel and Water. Besides the Collider, the Fractionator also makes Deuterium.

When you craft something, missing parts are crafted automatically if they can be made by hand and their recipe is unlocked. If a missing part is on this list, make it in a building first and put it in your Inventory.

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

A used-up Accumulator comes back empty. While Energy Shard burns, hand-crafting also runs at 1.5x its normal speed. Fuel sprayed with proliferator is a bit faster still.

### What if my mecha runs out of fuel?

It first uses the energy left in the core. After that everything gets slower, but you never get completely stuck. The mecha keeps generating energy by itself at 80 kW.

You walk at most 2 m/s (normally 6 m/s at the start). Mining by hand drops to about one sixth of normal speed, and crafting by hand to about a quarter.

You can still cut trees and plants, just slowly. Put the Log and Plant Fuel you get into the fuel chamber and you speed up again. Log restores energy only a little slower than Coal.

If there is a powered [Wireless Power Tower](https://dspbp.com/en/tips/power/#wireless-power-use) nearby, standing next to it also recharges you.

### Does walking use core energy?

Yes. Standing still uses none. At the start, walking uses 500 kW and one jump uses 900 kJ.

At the start, burning Coal plus the mecha’s own generation gives 880 kW. That is enough even while walking.

“Mechanical Frame” makes you walk faster, and it uses more energy too. Fully upgraded you walk 16 m/s and need 1.33 MW. If you have not upgraded “Energy Circuit” by then and only burn Coal, running nonstop slowly drains your energy.

If you changed your look in the mecha editor, its weight affects energy use.

### How does my mecha heal?

No repair needed. It heals by itself after 6 seconds without taking damage.

It restores 90 points per second. Mecha Durability is 1500 at the start, so going from nearly empty to full takes about 17 seconds.

Any damage during those 6 seconds restarts the count. Researching “Mecha Core” raises maximum durability. The healing speed stays the same, so a full heal takes longer.

### How do I defend against Dark Fog first?

The Gauss Turret uses bullets. You can build it right on a Conveyor Belt, and one belt can feed a whole row of turrets. The Laser Turret needs no ammo, but it uses a lot of power.

The Battlefield Analysis Base sends combat drones to guard your base, but you must put Prototypes in its storage first. After you research Auto Reconstruction Marking, it also rebuilds destroyed buildings by itself.

The Planetary Shield Generator only blocks damage coming from space. For targets in space, use Missile Turrets and Plasma Turrets.

Tip: at the start, place a few Gauss Turrets on the side nearest a Dark Fog base and feed them bullets by belt. Place a Battlefield Analysis Base early. A Signal Tower makes nearby Dark Fog build units faster, so think before you place one.

### What if my mecha is destroyed?

You can load a save. Or spend Metadata and pick one of two options: "Redeploy" returns you to the starting planet and drops everything you carry where you died. "Reassemble" revives you on the spot and keeps your items. It costs double.

The first revival costs Metadata worth 6 Electromagnetic Matrices (12 for Reassemble). Later ones cost more and more.

If you do not have enough Metadata, you can choose "Continue in Sandbox Mode". But this save can no longer earn Metadata or achievements.

### What do Provider, Receiver and Depot mean?

"Provider": other stations can take items from here. "Receiver": items are brought in from other stations, up to the limit set on the slider. "Depot": Logistics Drones and Interstellar Logistics Vessels both ignore it. It only stores items.

Each slot of an interstellar station has two sets. The local set is for Logistics Drones. The interstellar set is for Interstellar Logistics Vessels. They do not affect each other. For example, "Remote Receiver + Local Provider" means vessels bring items in, then Logistics Drones spread them around the planet.

Conveyor Belts ignore these three settings. You can feed any slot that is not full, and take from any slot.

### How do I fly to another planet?

"Drive Engine" level 1 allows low flight. Level 2 allows going into space.

After takeoff, climb. At about 50 m height with some speed, you enter Cruise Mode. Aim the crosshair at a planet and hold W to fly there (hold Shift to speed up). You land when you get close.

In Cruise Mode, only speeding up, slowing down and turning use core energy. Steady flight uses none. Better fuel refills energy faster: Hydrogen Fuel Rod 3 times, Deuteron Fuel Rod 4 times, Antimatter Fuel Rod 6 times.

Tip: fill the fuel before takeoff and turn on "Auto Fuel Replenish".

### How do I fly to another star system?

Key number: 1 warper / jump

You need “Drive Engine” level 4 to warp. Level 5 makes warp faster.

Click a target in the Starmap and turn on “Indicator”. Arrows then guide you in space. The game has no autopilot, so you fly yourself.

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

### After loading a save, how do I tell which end of a Sorter has lost its connection?

Click the Sorter and read its status. Even with full power, it can lose its connection at either end.

“Infeed port failed” means the pickup end is disconnected. “Outfeed port failed” means the delivery end is disconnected. “Connection failed” means both ends are disconnected.

For a Sorter feeding an Assembling Machine from a belt, the belt is the infeed and the machine is the outfeed. The ends swap roles when the Sorter takes products out.

The game checks both connections when it loads a save. If a whole row stops, check a few Sorters for the same error, then inspect the belt or buildings on that side.

### How many items fit in one Logistics List slot?

Key number: 2 ~ 10 stacks

The Logistics List sits next to your Inventory. It appears after you research “Distribution Logistics System”. One slot holds several stacks, more than an Inventory slot: 2 stacks at first. Iron Ingots stack to 100, so one slot holds 200.

Stacks per slot by “Inventory Capacity” level:

- Up to level 2: Stacks per slot 2
- Level 3: Stacks per slot 4
- Level 4: Stacks per slot 6
- Level 5: Stacks per slot 8
- Level 6: Stacks per slot 10

Every Inventory Capacity level adds Inventory slots, and levels 3–6 also add 2 stacks per Logistics List slot. At level 6 a slot holds 10 stacks, 1000 Iron Ingots.

Slots: Distribution Logistics System gives 1 column, and Inventory Capacity levels 4 and 7 add 1 more each, up to 3 columns. It has as many rows as your Inventory.

### How fast can the mecha go, and how much energy can it store?

Key number: 5 ly/s

Walking: 6 m/s at the start, 16 m/s at “Mechanical Frame” level 8 (max).

Flying: up to 1000 m/s, and 2000 m/s at “Drive Engine” level 3.

Warp: Drive Engine level 4 allows it, up to 12 AU/s. From level 5 each level adds 3 AU/s, up to level 100 with 300 AU/s, which is 5 ly/s.

Core energy depends on “Mecha Core”:

- Start: Core energy 120 MJ
- Level 1: Core energy 200 MJ
- Level 2: Core energy 400 MJ
- Level 3: Core energy 800 MJ
- Level 4: Core energy 1,600 MJ
- Level 5: Core energy 3,200 MJ

From level 6 each level adds another 2.4 GJ.

Energy from fuel: 800 kW at the start (times the fuel multiplier). “Energy Circuit” level 4 gives 1.6 MW, level 5 gives 2.4 MW, then each level adds 1 MW.

### What happens to the energy left in a fuel rod if I switch fuels early?

Clicking “Residual clearance progress” discards the energy left in the fuel rod currently in use. The mecha keeps the Core Energy it has already gained.

Adding fuel to the chamber lets the current rod keep burning. The button appears when your hand is empty and the next fuel differs in type or spray level.

If you clear an Accumulator (full) while it is in use, you get an empty Accumulator back. The remaining charge is lost.

### How much Soil Pile do Foundation and filling a Dark Fog base pit cost?

Key number: 100,000

It depends on the height difference. Cutting high ground gives Soil Pile back; filling low ground costs it. For the same height, cutting gives back 2 times what filling costs.

The bigger the height difference, the wider the ring around it that gets leveled too. So laying Foundation on water or in a deep pit costs a lot of Soil Pile.

Filling the pit left by a Dark Fog ground base (the Core Driller): 100,000 Soil Pile, plus the soil to level a ring around it. The “Refill Core Driller” button’s tooltip shows how much.

Spraying Foundation with Proliferator saves Soil Pile: with all Mk.III Foundation, filling costs only 80%, and a pit only 80,000.

Restore Terrain gets no discount. The Foundation used comes back, but without Proliferator.
