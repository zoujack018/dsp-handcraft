# Dyson Sphere Program recipes: output per minute, machine count

How much one machine makes per minute, how many machines you need, how much a Mining Machine mines, how much Deuterium a Fractionator makes, and how to research faster.

Web page: https://dspbp.com/en/tips/recipes/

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

### Which collectors does “Vein Utilization” speed up?

Key number: +10%

Each level adds 10% collection speed, and each item takes less from the reserve. It is not just Mining Machines: Advanced Mining Machines, Oil Extractors and Water Pumps are also 10% faster per level.

Orbital Collectors get it too, and gain more than 10% per level. A collector uses part of the gas it collects to power itself, and that part does not grow, so all the extra is yours. The less a gas giant yields, the bigger the gain.

Mining by hand with the mecha does not get the bonus; it stays at the starting speed (inferred).

With Dark Fog on, each level also adds 4% to Dark Fog drops.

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

You can also buy a tech directly with Metadata, but only with Metadata collected in saves on another cluster address. After you buy one, this save cannot earn 7 achievements (see the [Metadata and achievements group](https://dspbp.com/en/tips/achievements/)).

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
