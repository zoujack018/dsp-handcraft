# Dyson Sphere Program Dark Fog and combat: turrets, ammo, truce

What each turret hits, how much damage ammo does, how to set up a defense, how the Dark Fog level and threat grow, when drops start and what they are for, and how to make a truce.

Web page: https://dspbp.com/en/tips/dark-fog/

## Dark Fog and combat

### How do I set up a defense?

First find which direction the Dark Fog base is. Put turrets on that side, a bit away from your factory.

Early: a row of Gauss Turrets on an ammo belt, with a Battlefield Analysis Base behind them to repair buildings and pick up drops.

Mid game: add Implosion Cannons against groups on the ground and Missile Turrets, plus Signal Towers to widen the missiles’ reach.

Space: Planetary Shield Generators block space damage and keep Relay Stations from landing (except ones lured by a Holo Beacon), but only in the area the shield covers. Plasma Turrets and Missile Turrets hit enemies in space.

Turrets do not attack Relay Stations by default. Attacking one means open war with the Dark Fog. If you want that, turn it on in the turret settings.

Laser Turrets, SR Plasma Turrets and shields use a lot of power, so keep enough generation.

### How far do Dark Fog base turrets shoot?

A ground base’s High-energy Laser Tower shoots up to 44 m, and its Plasma Sentry up to 40 m.

So place an Implosion Cannon, Missile Turret or SR Plasma Turret 45 to 55 m from their tower. You can hit it, and it can’t hit your turret. Don’t attack the base with your mecha yourself. Once you do, their towers fire at the mecha even out of range.

But don’t go too close to the base: when Dark Fog Units die within about 55 m of the base core, the base builds units faster and sends more to attack. The higher the Aggressiveness, the larger that area. Hitting the base’s buildings also makes it build faster and send more, from any distance.

How far those two towers shoot by Base Level:

- High-energy Laser Tower: Level 0 range 41 m, Level 30 range 44 m
- Plasma Sentry: Level 0 range 37 m, Level 30 range 40 m

The Implosion Cannon reaches 58 m, the Missile Turret 60 m against ground targets, and the SR Plasma Turret 55 m. For other turrets, see [what each turret hits](https://dspbp.com/en/tips/dark-fog/#turrets).

The Implosion Cannon can’t hit anything within 12 m, and the SR Plasma Turret within 8 m. Attacking a base [raises threat](https://dspbp.com/en/tips/dark-fog/#df-threat), so keep a few extra turrets just for the units that charge at you.

### What does each turret hit?

Gauss Turret: uses bullets, hits ground and air, 44 m, cheap and low power.

Laser Turret: no ammo, hits ground and air, 40 m, 3 MW while firing, so it uses a lot of power.

Implosion Cannon: uses shells, 12 to 58 m, cannot hit targets that are too close, high damage.

SR Plasma Turret: uses Plasma Capsules and Antimatter Capsules, hits ground and air, 8 to 55 m, 4.2 MW while firing.

Missile Turret: uses missiles, hits ground up to 60 m and space up to 4200 m.

Plasma Turret: uses Plasma Capsules and Antimatter Capsules, hits space, 6500 m. It can also hit Relay Stations in the Upper Air, but that is off by default.

### How do I set the turret target buttons?

They decide what this turret shoots and what it shoots first. Each of the four buttons covers one group:

- Ground: Enemies that fight on the ground (Raiders), and Dark Fog ground buildings
- Low Air: Enemies that fly low (Rangers and Guardians)
- Upper Air (Relay Station only): Dark Fog Relay Stations
- Space: Dark Fog in space

Click a button to pick a priority. The icon on the button changes to match. When several groups are in range, the turret shoots in this order:

- High Priority: Shot first.
- Balanced: After High Priority.
- Low Priority: Shot last.
- OFF: Not shot.

A grayed-out button means this turret can’t hit that group. The Jammer Tower only has on and off.

A newly placed turret is set to High Priority for every group it can hit. There are two exceptions. Upper Air is off by default. The Implosion Cannon and SR Plasma Turret have Low Air on Balanced, so they shoot ground targets first.

Only the Missile Turret and Plasma Turret can turn on Upper Air. With it on, they attack Relay Stations. This makes the Dark Fog threat go up a lot, so don’t turn it on early.

To set a row of turrets the same way, set one up and press the comma key to copy it, then press the period key on each of the others to paste. Both are default keys.

### How do I load ammo into turrets?

Sorters cannot put items into a turret. Build the turret right on top of a belt, and it takes ammo from the belt piece under it.

One belt can run through a whole row of turrets. Just put ammo on the belt.

Ammo sprayed with Proliferator Mk.I, Mk.II or Mk.III gives about 10%, 20% or 25% more shots.

A Battlefield Analysis Base does not resupply turrets.

### What do Jammer Towers, Signal Towers and shields do?

Jammer Tower: uses Jamming Capsules and Suppressing Capsules, and slows enemies within 40 m.

Signal Tower: marks nearby ground and space enemies, so Missile Turrets can hit them beyond their own range. Nearby ground enemies attack it first. It has 3000 durability.

A Signal Tower also makes Dark Fog bases within about 100 m grow faster, so do not put it too close to a base.

Planetary Shield Generator: blocks only damage from space, and Relay Stations cannot land in the covered area (except ones lured by a Holo Beacon). Blocking uses power, and it recharges from spare power on the grid. At most 80 per planet.

Battlefield Analysis Base: sends drones to repair damaged buildings (and, after Auto Reconstruction Marking, rebuild destroyed ones), and picks up nearby drops. With Prototypes in its storage, it also sends combat drones.

### What does upgrading the “Planetary Shield” tech do?

Each level makes the shield use less energy to block the same damage. At level 5 (max) the cost is halved, so the energy stored in the shield blocks twice as much.

Energy needed to block 1 damage at each level:

- Not researched: Energy per 1 damage 200 kJ
- Level 1: Energy per 1 damage 182 kJ
- Level 2: Energy per 1 damage 160 kJ
- Level 3: Energy per 1 damage 138 kJ
- Level 4: Energy per 1 damage 118 kJ
- Level 5: Energy per 1 damage 100 kJ

The shield only blocks damage from space. For what else it does, see [Jammer Towers, Signal Towers and shields](https://dspbp.com/en/tips/dark-fog/#defense-support).

### What does it take for buildings destroyed by the Dark Fog to rebuild themselves?

Key number: 1–30/s

Research Auto Reconstruction Marking first. A destroyed building leaves a ghost in place that keeps its recipe and other settings. Once researched, the mecha and Battlefield Analysis Bases mark these ghosts so drones rebuild them. Without it, drones ignore them.

How many it marks per second depends on the Auto Reconstruction Marking level, nearest first:

- Level 1: Per second 1
- Level 2: Per second 3
- Level 3: Per second 6
- Level 4: Per second 15
- Level 5: Per second 30

Level 6 marks everything in range at once. Level 1 needs only Electromagnetic Matrix.

Rebuilding still takes 1 of that building, from the mecha inventory or the base storage. A base without power does nothing.

Only within build range: around the mecha, or around a base. The switch is on by default and can be turned off in the Mecha Panel and the base window.

Without the tech you can fix it yourself: place the same building over the ghost by hand, or paste a blueprint over it.

### Do damaged buildings regain health on their own?

No. Buildings regain no health at all on their own. Construction Drones have to repair them.

The mecha’s drones repair those within its build range, and a Battlefield Analysis Base’s drones repair those within 60 m of it. The repair switch is on by default. It needs no research and costs no buildings or materials.

One drone repairs 36 health per second, faster once you research “Enhanced Structure”. The mecha’s drones use its Core Energy, and the base’s drones use the base’s power.

If nothing is there to repair a spot, stand nearby for a while or put a base next to it. Each level of “Enhanced Structure” also gives buildings and the mecha 4% more max health.

### What does the Analysis Base window do?

The switches and sliders in the window:

Debris Analysis Module:
- Auto Pickup: Picks up drops within 90 m and puts them in the base.

Construction Module:
- Construction Drone: Turns the 12 drones on or off. They build and repair things within 60 m.
- Priority button: Cycles through Balanced, Construction Prioritized and Repair Prioritized.
- Auto Reconstruction Marking: Marks destroyed buildings as ghosts so they can be rebuilt. You need to [research it](https://dspbp.com/en/tips/dark-fog/#auto-reconstruct) first.

Defense Module:
- Combat Drone: When on, drones launch automatically if enemies appear. Turning it off recalls them at once.
- Auto Fleet Replenishment: When a fleet is missing drones, refills it from the base’s storage.

Storage and power:
- Input/Output Partitions: Marks off blue slots for Sorters to deliver into. See below.
- Max. Charging Power: A slider from 1.2 to 12 MW, default 2.4 MW.

The “Combat Drone” part only appears after you unlock any kind of Combat Drone.

With no blue slots, Sorters can put into and take from any slot. With blue slots, Sorters can only deliver into them and can’t take anything out of them. Picked-up drops only go into normal slots.

Mark blue slots if you want to stock the base with spare buildings and drones, and don’t want Sorters to take them out again. You can still use Sorters to carry away what it picks up.

### When Dark Fog destroys a building, how much of what is inside is left?

Key number: 50%

Only part of it, dropped on the ground. Unlike dismantling, nothing goes back to your Inventory.

Logistics Stations: each slot drops 40%–60% of its items. Logistics Drones, Logistics Vessels and Space Warpers parked in the station drop the same way.

Depots: each slot has a half chance to drop all of it and a half chance to lose all of it. The Battlefield Analysis Base’s storage works the same.

Everything on a belt drops. What is inside Assemblers, Smelters, Matrix Labs, Storage Tanks and the like is almost all lost.

Dropped items do not vanish, so you can go and pick them up. A ghost of the building is left in place; after you research Auto Reconstruction Marking, a Battlefield Analysis Base rebuilds it from that.

### How does threat build up?

A planetary base watches the planet’s power use and generation; grids nearer the base count more. Attacking near the base also raises it.

A space hive watches the power from the system’s Dyson sphere and swarm; attacking the hive also raises it.

When threat is full, it attacks and threat resets. Dark Fog set to Passive never attacks on its own.

### What does the Dark Fog threat bar show?

Each row is a Dark Fog Ground Base or space Hive, with its number, level and XP bar.

With the star map closed, the bases on your planet and the Hives in your system are all listed. Other planets and systems are listed only if you have buildings there and the threat is 70% or more.

The status written in a row:

- A percentage and Threat: When it fills up, they send troops to attack. Hover over it to see the exact value. Above 80% the row changes color as a warning.
- Assembling: Threat is full and they are getting ready to move out.
- A number of units coming: A ground base’s troops are on the way. The number is how many are left.
- A number of vessels coming: A space Hive’s fleet is on the way.
- End of Raid: This wave is over.
- Truce and a time (hours:minutes:seconds): You bought a [Truce](https://dspbp.com/en/tips/dark-fog/#df-truce). It shows how much time is left.
- Core Destroyed: Its core has been destroyed.
- Passive, Dummy: The Dark Fog aggressiveness picked when the game was started. At these two it won’t attack on its own.

Hover over a row and a line is drawn to it, so you can find where it is. Click to keep the line. Click again to remove it.

Hovering over a row also shows the Alarm Switch:

- Assaulting Alerts Activated: The starting state. When this base or Hive attacks, you get an on-screen notice and a voice alert.
- Assaulting Alerts Deactivated: Left-click to switch to this. No more notice or voice when it attacks.
- High-Threat Alerts Deactivated: Shift+left-click to switch to this. No notice or voice when it attacks. While you are elsewhere, this base or Hive is not listed here either, even if its threat is very high.

After you turn alerts off, left-click again to turn them back on. Don’t turn alerts off for a base you haven’t destroyed yet.

### What stops a destroyed Dark Fog ground base from growing back?

Key number: 2 min

Only filling in its crater removes it. Destroying the core leaves a crater (Core Driller) that never goes away by itself, and the base is still there.

Left alone, it grows back: after about 2 minutes, the Relay Station above the base pours matter into the crater until the core rises again. This happens even with nothing else left around it, and later Relay Stations can also take over the crater.

Clear it out first: destroy every remaining Dark Fog building of that base and kill all its units. Until then, Foundation cannot cover about 11 m around the crater, and the button tooltip says “Buildings Not Fully Destroyed” or “Units Remain”.

Three ways to fill it: brush Foundation over it or click “Refill Core Driller”; paste a blueprint with “Refill Core Driller” turned on; or build a Geothermal Power Station on it. All but the power station take about 250 Foundation and about 100,000 Soil Pile.

Removing a base within the first hour earns the achievement Strangle in the Cradle. It needs difficulty 1.0 or above and no Metadata spent on techs or on extracting materials. Filling the crater by pasting a blueprint does not count.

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

### How does Dark Fog level up?

Key number: Max 30

Dark Fog gains experience only when it is attacked, by turrets or by the mecha.

Experience is shared with other bases on the planet and the space hive, and spreads to other systems, less the farther away.

The cap is level 30. A new game can start Dark Fog at level 0 to 10.

### How much health do Dark Fog ground units and buildings have?

Raiders, Rangers and Guardians, the three ground units that attack, have only a few dozen to two hundred health. Buildings are much tougher, with hundreds to thousands.

Ground Dark Fog health at level 0 and level 30:

Units:
- Raider: Level 0 55 HP, Level 30 205 HP
- Ranger: Level 0 40 HP, Level 30 160 HP
- Guardian: Level 0 48 HP, Level 30 168 HP

Base buildings:
- Planetary Base: Level 0 2000 HP, Level 30 5600 HP
- Raider Camp: Level 0 1000 HP, Level 30 2800 HP
- Ranger Camp: Level 0 900 HP, Level 30 2550 HP
- Guardian Camp: Level 0 800 HP, Level 30 2300 HP
- High-energy Laser Tower: Level 0 800 HP, Level 30 2600 HP
- Plasma Sentry: Level 0 700 HP, Level 30 2350 HP

Levels in between add the same amount each, and it tops out at level 30. Higher levels are also tougher: every 5 levels, each hit on them does 1 less damage, so 6 less at level 30.

### How much damage does the mecha’s Energy Shield block?

At level 1 it already blocks 2000 damage, more than the mecha’s own 1500 health at the start. While the shield has energy, damage hits the shield first.

Damage a full shield blocks at each level:

- Level 1: Damage blocked 2000 HP
- Level 2: Damage blocked 6000 HP
- Level 3: Damage blocked 10000 HP
- Level 4: Damage blocked 14000 HP
- Level 5: Damage blocked 20000 HP
- Level 10: Damage blocked 70000 HP
- Level 25: Damage blocked 220000 HP

The shield recharges while you fight, using Core Energy. After it is broken, it waits 2.5 seconds before recharging. Better fuel recharges it faster.

For the energy a full charge takes, see [energy to fill the shield](https://dspbp.com/en/tips/upgrades/#mecha-shield-full-energy).

### How long does turret Supernova last, and what happens afterward?

Supernova charges first, then boosts firepower for a 5-second burst. The turret returns to normal fire afterward, but must finish its cooldown before Supernova can be activated again.

The three stages of Supernova:

- Charging: Duration About 4 s, Turret state Stops firing
- Burst: Duration 5 s, Turret state Boosted firepower
- Cooldown: Duration About 10 s, Turret state Normal fire; cannot reactivate

Power demand rises during charging. During the burst, working power demand is 6 times normal. Leave enough spare power before activating several turrets together.

Supernova switches off if the Power Grid’s Sufficiency drops below 30%. Running out of ammunition also interrupts it on turrets that need ammo, so prepare both power and ammunition first.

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

### How many fighter squadrons can the mecha carry, and how many slots each?

Key number: 8 × 12

Ground and space each go up to 8 squadrons of 12 slots. You start with none; it all comes from tech.

Researching “Prototype” gives 1 ground squadron, and “Corvette” gives 1 space squadron, each with 4 slots. “Ground Squadron Expansion” and “Space Fleet Expansion” then add slots and squadrons, 7 levels each.

Space squadron positions have sizes: a small one holds a Corvette and counts as 1 slot, a large one holds a Destroyer and counts as 4. Ships past the slot count are not loaded.

“Ground Squadron Expansion” also adds slots to the Battlefield Analysis Base’s squadrons.

In the Combat Interface, left-click the ground to send the ground squadrons in command there. It must be within 100 m of the mecha. Right-click cancels the dispatch.

### How do the five Combat Drones differ?

The first three are ground units and only work on planets. The Corvette and Destroyer are for space. With no upgrades:

Ground:
- Prototype: Damage per second 14.4, Range 16 m
- Precision Drone: Damage per second 24, Range 42 m
- Attack Drone: Damage per second 30, Range 16 m

Space:
- Corvette: Damage per second 400, Range 1600 m
- Destroyer: Damage per second Cannons 900, main gun 300, Range Cannons 3000, main gun 5000 m

HP differs too: Prototype 150, Precision Drone 200, Attack Drone 240, Corvette 1750, Destroyer 5000.

The Prototype is the weakest. You can replace it once you have the other two. The Precision Drone shoots far and doesn’t need to get close to enemies. The Attack Drone hits hard but has to get within 16 m.

In space, one Destroyer takes 4 slots and a Corvette takes 1. 4 Corvettes do 1600 per second, more than one Destroyer. The Destroyer wins on range. Its main gun only hits enemies in front of the ship.

### How do I launch and recall drones?

First pick a drone type for a squadron in the fleet setup on the Mecha Panel. The Hangar needs ready-made drones. Normally they launch on their own when enemies are spotted near the mecha.

To command them yourself, press Z (default) to open the Combat Interface. The number keys only work there.

Keys in the Combat Interface:

- Number 1~8: Launches that squadron. If it is already out, switches it between Command Mode and Auto Mode.
- Left Ctrl+number: Recalls that squadron. If enemies are still nearby, it goes back out on its own.
- 9: Launches all fleets. If all of them are already out, it switches them all between Command Mode and Auto Mode.
- Left Ctrl+9: Recalls everything.

You can also use the mouse: left-click a fleet button to launch and switch modes, right-click to recall.

Drones you launch by hand are in Command Mode. They follow where you [click on the ground](https://dspbp.com/en/tips/dark-fog/#mecha-fleets) and don’t come back on their own. In Auto Mode, they return after 15 seconds without seeing an enemy. When the mecha leaves the planet and enters Cruise Mode, all ground fleets are recalled.

To command space fleets while on a planet, click “Switch to Space” first.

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

Tip: do not leave unwanted items lying around, so Dark Fog drops last longer. The mecha’s auto pickup only takes Soil Pile and items set to Auto Pickup in the “Pickup / Drop Filter”. A Battlefield Analysis Base with “Auto Pickup” on takes everything nearby that fits in its storage.

### How do I get more Dark Fog drops?

Research Vein Utilization to raise drop amounts. Higher-level bases drop more at once.

Items you have not unlocked only drop once you unlock a recipe that uses them, and then in only 40% of the amount. Dark Fog materials also come in 40% amounts until their first drop.

A higher resource multiplier in new game settings raises normal item drops (up to 2x), but not Dark Fog materials.

### Can I choose where a Dark Fog base lands?

Yes. Place a Holo Beacon where you want it and open it. The window has an icon-only button:

- Advanced Settings: Click it to turn on “Dark Fog Beaconing”.

The next time a Hive in your system sends a Relay Station, it will usually follow the beacon and build a base there.

For the switch to work, the beacon needs power, its visibility has to be at least “Local Planetary System”, and a Hive in your system needs an idle Relay Station. If it isn’t working, “Inert” shows next to the switch.

It doesn’t make the Hive send one right away, so you may have to wait a while. Planetary Shields can’t block a Relay Station that comes because of a beacon. Missile Turrets and Plasma Turrets only attack it with [“Upper Air”](https://dspbp.com/en/tips/dark-fog/#df-turret-priority) on, so leave it off if you want the base to land.

Keep the landing spot clear. There can be no machines such as Smelters or Assemblers within 15 m, and no larger buildings either. There can be no other Dark Fog base within 64 m, and no [unfilled pit left by a Dark Fog base](https://dspbp.com/en/tips/dark-fog/#df-base-regrow) within 52 m.

The cost: on landing, the beacon and buildings within 20 m of it are destroyed, and you don’t get the beacon back. The space Hive’s threat also rises a little, less than 1% on default settings.

### Why won’t Core Elements drop?

Besides a level 24 base, you first need the Antimatter Fuel Rod unlocked (Controlled Annihilation Reaction).

After the first drop this check no longer applies.

### How do Dark Fog techs appear?

Digital Analog Computation, Matter Recombination, Negentropy Recursion, High-Density Controlled Annihilation and Dark Fog Lens are hidden techs. Each appears once you have its Dark Fog material.

One drop is enough. A drop counts even if you never pick it up.

### What do Dark Fog techs unlock?

Digital Analog Computation: Self-evolution Lab, 3x speed for making matrices, no faster for research.

Matter Recombination: Re-composing Assembler, 3x speed.

Negentropy Recursion: Negentropy Smelter, 3x speed.

High-Density Controlled Annihilation: Strange Annihilation Fuel Rod.

Dark Fog Lens: the Dark Fog Lens recipe. These 5 techs cannot be bought with Metadata; the mecha has to research them (see the next entry).

### How many Dark Fog Matrices do the Dark Fog techs take, and how do I research them?

Key number: 5,600

Labs do not research the 5 Dark Fog techs; the mecha has to. Their descriptions end with “Please initiate such research manually.” The mecha takes Dark Fog Matrices straight from your Inventory.

Dark Fog Matrices per tech:

- Matter Recombination: Dark Fog Matrices 600
- Digital Analog Computation: Dark Fog Matrices 800
- Dark Fog Lens: Dark Fog Matrices 1000
- Negentropy Recursion: Dark Fog Matrices 1200
- High-Density Controlled Annihilation: Dark Fog Matrices 2000

All 5 take 5,600. At the start the mecha researches 60 hash per second: Digital Analog Computation takes about 7 minutes, High-Density Controlled Annihilation about 17. “Research Speed” makes it faster.

Keep “Consumable Inventory items” on under “Manual Research (Icarus)” (on by default in a new game), and keep enough core energy. While one of these is first in the queue, labs do no research until the mecha finishes it. Labs making matrices keep working.

### What do Dark Fog buildings cost?

Re-composing Assembler: 1 Assembling Machine Mk.III, 10 Matter Recombinators, 30 Energy Shards, 4 Quantum Chips.

Self-evolution Lab: 1 Matrix Lab, 10 Silicon-based Neurons, 20 Dark Fog Matrices, 4 Quantum Chips.

Negentropy Smelter: 1 Plane Smelter, 10 Negentropy Singularities, 30 Energy Shards, 4 Quantum Chips.

Strange Annihilation Fuel Rod: 8 Antimatter Fuel Rods, 1 Core Element, 2 Strange Matter, 1 Frame Material.

### What are Dark Fog materials used for?

Mostly for three 3x buildings: the Self-evolution Lab (3x only when making matrices), Re-composing Assembler and Negentropy Smelter (materials in the previous entry).

Dark Fog Matrices also make the Dark Fog Lens: in a Ray Receiver it makes 4 times the Critical Photons of no lens.

Core Elements make Strange Annihilation Fuel Rods. One holds 72 GJ, 10 times an Antimatter Fuel Rod.

Energy Shards work as fuel: put them in the mecha’s fuel slot. While one is burning, hand-crafting runs at 1.5 times its normal speed.

Ammo does not use Dark Fog materials.

You can also trade Universe Matrix Metadata for them, but only Metadata from another cluster address: 1 Metadata gives 20 Dark Fog Matrices, or 60 Energy Shards, or 10 Core Elements. Silicon-based Neurons, Matter Recombinators and Negentropy Singularities come as a set: enter 1 and it spends 3 Metadata for 10 of each. Do not enter more than a third of the Metadata you can use, or you will not get all three. This counts as using Metadata, so this save cannot earn 7 achievements.

### What does the Dark Fog Lens do?

Key number: × 4

It is made from 1 Graviton Lens and 12 Dark Fog Matrices.

In a Ray Receiver it makes 4 times the Critical Photons of no lens; a normal Graviton Lens makes 2 times.

Both lenses last 10 minutes each.

### Does a Seed have an attack?

Key number: 18000 hp

No. A Seed is a ship built by a Dark Fog space hive. It goes to other systems to build new hives, or to bring back hives that were destroyed.

It has no weapons. It does not attack you and never lands on a planet.

It has 18000 hp (more at higher levels). The mecha and your space fleet can shoot it down. If it is destroyed on the way, it never arrives.

Hover over a Seed in flight on the Starmap. Check “From” and “To” for its route. If you see “Arrive in”, that time is an estimate for your mecha to reach the Seed’s current position. [The Seed itself](https://dspbp.com/en/tips/new-game/#df-spread) takes about 33 minutes per light-year.

When a Seed is about to arrive at a system where you have buildings, “An Approaching Seed” pops up.
