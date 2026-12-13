# Dyson Sphere Program Dark Fog and combat: turrets, ammo, truce

What each turret hits, how much damage ammo does, how to set up a defense, how the Dark Fog level and threat grow, when drops start and what they are for, and how to make a truce.

Web page: https://dspbp.com/en/tips/dark-fog/

## Dark Fog and combat

### How do I set up a defense?

First find which direction the Dark Fog base is. Put turrets on that side, a bit away from your factory.

Early: a row of Gauss Turrets on an ammo belt, with a Battlefield Analysis Base behind them to repair buildings and pick up drops.

Mid game: add Implosion Cannons against groups on the ground and Missile Turrets, plus Signal Towers to widen the missiles’ reach.

Space: Planetary Shield Generators block space damage and keep Relay Stations from landing. Plasma Turrets and Missile Turrets hit enemies in space.

Turrets do not attack Relay Stations by default. Attacking one means open war with the Dark Fog. If you want that, turn it on in the turret settings.

Laser Turrets, SR Plasma Turrets and shields use a lot of power, so keep enough generation.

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

### How does threat build up?

A planetary base watches the planet’s power use and generation; grids nearer the base count more. Attacking near the base also raises it.

A space hive watches the power from the system’s Dyson sphere and swarm; attacking the hive also raises it.

When threat is full, it attacks and threat resets. Dark Fog set to Passive never attacks on its own.

### What do Jammer Towers, Signal Towers and shields do?

Jammer Tower: uses Jamming Capsules and Suppressing Capsules, and slows enemies within 40 m.

Signal Tower: marks nearby ground and space enemies, so Missile Turrets can hit them beyond their own range. Nearby ground enemies attack it first. It has 3000 durability.

A Signal Tower also makes Dark Fog bases within about 100 m grow faster, so do not put it too close to a base.

Planetary Shield Generator: blocks only damage from space, and Relay Stations cannot land in the covered area. Blocking uses power, and it recharges from spare power on the grid. At most 80 per planet.

Battlefield Analysis Base: sends drones to repair damaged buildings (and, after Auto Reconstruction Marking, rebuild destroyed ones), picks up nearby drops, and sends combat drones.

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

Only within build range: around the mecha, or around a base. The switch is on by default and can be turned off in the mecha panel and the base window.

Without the tech you can fix it yourself: place the same building over the ghost by hand, or paste a blueprint over it.

### When Dark Fog destroys a building, how much of what is inside is left?

Key number: 50%

Only part of it, dropped on the ground. Unlike dismantling, nothing goes back to your Inventory.

Logistics Stations: each slot drops 40%–60% of its items. Logistics Drones, Logistics Vessels and Space Warpers parked in the station drop the same way.

Depots: each slot has a half chance to drop all of it and a half chance to lose all of it. The Battlefield Analysis Base’s storage works the same.

Everything on a belt drops. What is inside Assemblers, Smelters, Matrix Labs, Storage Tanks and the like is almost all lost.

Dropped items do not vanish, so you can go and pick them up. A ghost of the building is left in place; after you research Auto Reconstruction Marking, a Battlefield Analysis Base rebuilds it from that.

### What stops a destroyed Dark Fog ground base from growing back?

Key number: 2 min

Only filling in its crater removes it. Destroying the core leaves a crater (Core Driller) that never goes away by itself, and the base is still there.

Left alone, it grows back: after about 2 minutes, the Relay Station above the base pours matter into the crater until the core rises again. This happens even with nothing else left around it, and later Relay Stations can also take over the crater.

Clear it out first: destroy every remaining Dark Fog building of that base and kill all its units. Until then, Foundation cannot cover about 11 m around the crater, and the button tooltip says “Buildings Not Fully Destroyed” or “Units Remain”.

Three ways to fill it: brush Foundation over it or click “Refill Core Driller” (100,000 Soil Pile plus a ring around it); build a Geothermal Power Station on it; or paste a blueprint with “Refill Core Driller” turned on.

Doing this within the first hour earns the achievement Strangle in the Cradle.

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

### How many fighter squadrons can the mecha carry, and how many slots each?

Key number: 8 × 12

Ground and space each go up to 8 squadrons of 12 slots. You start with none; it all comes from tech.

Researching “Prototype” gives 1 ground squadron, and “Corvette” gives 1 space squadron, each with 4 slots. “Ground Squadron Expansion” and “Space Fleet Expansion” then add slots and squadrons, 7 levels each.

Space squadron positions have sizes: a small one holds a Corvette and counts as 1 slot, a large one holds a Destroyer and counts as 4. Ships past the slot count are not loaded.

“Ground Squadron Expansion” also adds slots to the Battlefield Analysis Base’s squadrons.

In the Combat Interface, left-click the ground to send the ground squadrons in command there. It must be within 100 m of the mecha. Right-click cancels the dispatch.

### How long does turret Supernova last, and what happens afterward?

Supernova charges first, then boosts firepower for a 5-second burst. The turret returns to normal fire afterward, but must finish its cooldown before Supernova can be activated again.

The three stages of Supernova:

- Charging: Duration About 4 s, Turret state Stops firing
- Burst: Duration 5 s, Turret state Boosted firepower
- Cooldown: Duration About 10 s, Turret state Normal fire; cannot reactivate

Power demand rises during charging. During the burst, working power demand is 6 times normal. Leave enough spare power before activating several turrets together.

Supernova switches off if power satisfaction drops below 30%. Running out of ammunition also interrupts it on turrets that need ammo, so prepare both power and ammunition first.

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

### How do I get more Dark Fog drops?

Research Vein Utilization to raise drop amounts. Higher-level bases drop more at once.

Items you have not unlocked drop at only 40%; Dark Fog materials count as locked until their first drop.

A higher resource multiplier in new game settings raises normal item drops (up to 2x), but not Dark Fog materials.

### Why won’t Core Elements drop?

Besides a level 24 base, you first need the Antimatter Fuel Rod unlocked (Controlled Annihilation Reaction).

After the first drop this check no longer applies.

### How do Dark Fog techs appear?

Digital Analog Computation, Matter Recombination, Negentropy Recursion, High-Density Controlled Annihilation and Dark Fog Lens are hidden techs. Each appears once you have its Dark Fog material.

One drop is enough. A drop counts even if you never pick it up.

### What do Dark Fog techs unlock?

Digital Analog Computation: Self-evolution Lab, 3x speed.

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

Keep “Consumable Inventory items” on under “Manual Research (Icarus)” (on by default in a new game), and keep enough core energy. While one of these is first in the queue, all labs stop until the mecha finishes it.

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
