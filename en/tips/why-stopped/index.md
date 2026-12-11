# Dyson Sphere Program not working: grey blueprint, idle factory

Why a blueprint is grey, a factory stopped, a lab is idle, Drones and Vessels do not deliver, or Ejectors do not fire.

Web page: https://dspbp.com/en/tips/why-stopped/

## Why isn’t it working?

### Why is my blueprint greyed out?

The blueprint button in the build bar is grey: you have not researched Mass Construction yet.

The blueprint has more buildings or foundations than Mass Construction allows, so the whole paste turns red. Upgrading Mass Construction raises the limit, and the last two levels remove it.

Blueprints do not work on gas giants.

One building in red: it hits something else; Matrix Labs or Storage are stacked too high (upgrade Vertical Construction); a belt is too steep without Super Magnetic Field Generator; a miner has no ore under it; an Orbital Collector is not on the equator.

The game does not check whether the buildings in a blueprint are unlocked. Buildings you do not have are placed as ghosts first, see the [blueprint code group](https://dspbp.com/en/tips/blueprint-code/).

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
