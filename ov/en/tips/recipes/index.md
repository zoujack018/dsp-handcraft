# Dyson Sphere Program recipes: output per minute, machine count

Use recipe time and machine speed to calculate output per minute and the number of machines you need. Check mining speed, Deuterium output from Fractionators and research speed.

Web page: https://dspbp.com/en/tips/recipes/

## Recipes and output

### How do I work out what one machine makes per minute?

Key number: × 1.5

First read the recipe: how many items in how many seconds, converted to per minute. The time on the recipe is for a 1x machine.

Then multiply by the machine speed: Assembling Machine Mk.I 0.75, Mk.II 1, Mk.III 1.5, Re-composing Assembler 3; Arc Smelter 1, Plane Smelter 2, Negentropy Smelter 3; Chemical Plant 1, Quantum Chemical Plant 2; Matrix Lab 1, Self-evolution Lab 3.

Example: Circuit Board makes 2 in 1 second, so 120 per minute at 1x. An Assembling Machine Mk.III makes 180 per minute, a Re-composing Assembler 360.

For what recipes make per minute on each machine, see the [Recipe speed table](https://dspbp.com/en/recipes/).

### How many machines do I need for a given rate per minute?

Divide the amount you want by what one machine makes per minute. If there is a remainder, add one more machine.

Example: 360 Circuit Boards per minute, and one Assembling Machine Mk.III makes 180, so 2 machines.

Example: Steel takes 3 seconds per item, so one Arc Smelter makes 20 per minute and uses 60 Iron Ingots. One Arc Smelter making Iron Ingots feeds it exactly.

To get every step of a whole line at once, use the [Production Calculator](https://dspbp.com/en/calc/).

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

One Negentropy Smelter does the work of 3 Arc Smelters, but uses as much power as 8. The Self-evolution Lab is 3x only when making matrices. For research it is no faster than a Matrix Lab and uses 4 times the power.

Proliferator adds power use, for speedup and extra products alike: 1.3 times for Mk.I, 1.7 for Mk.II, 2.5 for Mk.III. A Negentropy Smelter on Mk.III uses 7.2 MW.

### How much does a miner mine per minute?

Key number: 30 / 60

A Mining Machine mines 30 per minute from each ore vein it covers, an Advanced Mining Machine 60, then times the Mining Speed bonus. Cover 3 veins and it is 3 times.

Only one kind of ore may be in range. If the output is blocked, it slows down and stops.

Each item mined takes a little from the reserve. A vein that runs out disappears, and only then does the machine slow down, as it covers fewer veins. If you chose infinite resources at the start, it never runs out.

The base oil flow rate is proportional to the remaining reserve, with a minimum of 0.1 per second.

An Advanced Mining Machine lets you set its mining speed in its window, from 100% upward. Power use grows with the square of the speed: 2× speed uses about 4× the power.

“Vein Utilization” adds 10% mining speed per level, and each item mined takes 0.94 times as much from the reserve. It has no level cap.

### How much does a Water Pump pump?

50 per minute. Water and Sulfuric Acid pump at the same rate.

Each level of “Vein Utilization” adds 10%, which is 5 more per minute. Seawater and Sulfuric Acid never run out.

One pump on Sulfuric Acid gives 50 per minute. That beats one basic Chemical Plant making Sulfuric Acid (40 per minute without proliferator), and it needs no materials.

### How much does an Orbital Collector get?

Without “Vein Utilization”, one collector on the birth system’s Gas Giant gets about 200 Hydrogen per minute. On an Ice Giant it gets about 80 Fire Ice.

For other systems, look at the number after “Collectable” in the planet info, such as 0.9660/s. Output for common values without “Vein Utilization”:

- 0.6: Hydrogen on a Gas Giant 96 /min, Fire Ice on an Ice Giant 80 /min
- 0.8: Hydrogen on a Gas Giant 192 /min, Fire Ice on an Ice Giant 176 /min
- 1.0: Hydrogen on a Gas Giant 288 /min, Fire Ice on an Ice Giant 272 /min
- 1.2: Hydrogen on a Gas Giant 384 /min, Fire Ice on an Ice Giant 368 /min
- 1.5: Hydrogen on a Gas Giant 528 /min, Fire Ice on an Ice Giant 512 /min
- 2.0: Hydrogen on a Gas Giant 768 /min, Fire Ice on an Ice Giant 752 /min

The collector burns part of the gas to power itself. The numbers above already subtract that. Deuterium is much scarcer than Hydrogen. On the birth system’s Gas Giant one collector gets only about 8 per minute.

One kind of Gas Giant is very rich in Deuterium. Its planet info shows about one fifth as much Deuterium as Hydrogen. Collecting Hydrogen there gives about 24 more per minute than the table says.

After building it, click the collector. Each slot shows the current rate per minute. Upgrading “Vein Utilization” raises it further.

### How do I research faster?

Build more labs and keep them fully powered. With low power, research slows in proportion, and below 10% it stops.

Upgrade “Research Speed”. Every lab gets faster with no extra power, but matrices are used up faster, so your matrix output must keep up.

Spray the matrices with Proliferator: 12.5% to 25% more research, and the extra costs no matrices.

In a stack of labs, all matrices enter through the bottom lab, so the bottom sorter must be fast enough.

The mecha can research too. It counts as one more lab and uses core energy.

For research, a Self-evolution Lab is no faster than a Matrix Lab and uses 4 times the power. Its 3x speed only helps when making matrices.

You can also buy a tech directly with Metadata, but only with Metadata collected in saves on another cluster address. After you buy one, this save cannot earn 7 achievements (see the [Metadata and achievements group](https://dspbp.com/en/tips/achievements/)).

“Research Speed” adds 60 hash per second to every lab per level: 60 at the start, 240 at level 3, then 60 more per level, with no level cap.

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

### What if the ore runs out?

A vein that reaches 0 disappears. A miner keeps mining the other veins it covers, and stops only when all are gone. Click a miner to open its window and choose when the ore exhaustion warning appears. The choice applies to all miners.

Research Vein Utilization: each mining takes less from the reserve, and mining is faster. At a high enough level it takes nothing.

The farther from the birth system, the more ore. You can also mine in other systems and bring it back with interstellar logistics.

Pick Infinite for the resource multiplier when you start a new game, and ore never runs out. Water Pumps and Orbital Collectors never run out anyway, and Oil Extractors never pump dry.

### What do Stalagmite Crystal and Fractal Silicon save on purple science?

Stalagmite Crystal replaces the Graphene and Titanium Ingot in Carbon Nanotubes. Fractal Silicon replaces the High-purity Silicon in Crystal Silicon. You can switch either recipe independently.

Each Particle Broadband needs 2 Carbon Nanotubes and 2 Crystal Silicon.

- Carbon Nanotube: Standard recipe 3 Graphene and 1 Titanium Ingot in a Chemical Plant, Rare resource recipe 6 Stalagmite Crystals in a Chemical Plant
- Crystal Silicon: Standard recipe 2 High-purity Silicon in a smelter, Rare resource recipe 1 Fractal Silicon in an Assembling Machine

High-Strength Material unlocks both Carbon Nanotube recipes. To make Crystal Silicon from Fractal Silicon, research Particle Control and switch from a smelter to an Assembling Machine.

Feed both components and 1 Plastic into an Assembling Machine to make 1 Particle Broadband. Add 2 Processors to make 1 Information Matrix (purple). The Microcrystalline Components in the Processors still need High-purity Silicon.

### Space Warper: Graviton Lens or Gravity Matrix?

Gravity Matrix (the green matrix) is far better. If you use 1 Graviton Lens directly, you get only 1 Space Warper. If you make the lens into Gravity Matrix first, you get 16. This costs only 1 extra Quantum Chip.

With no Proliferator, 16 Space Warpers need:

- Directly from Graviton Lens: Graviton Lens ×16
- Through Gravity Matrix: Graviton Lens ×1, Quantum Chip ×1

It is faster too. One Assembling Machine Mk.II makes 6 per minute directly, and 48 with Gravity Matrix.

The recipe that uses Gravity Matrix needs the Gravity Matrix research. Until you have that research, make a few Space Warpers from Graviton Lenses. Gravity Matrix is made in a Matrix Lab.

### Which recipes make two products?

There are four, and each one involves Hydrogen. If either product is full, the whole machine stops and the other product stops too.

These are the four recipes:

- Plasma Refining: The two products Refined Oil, Hydrogen
- Graphene (advanced): The two products Graphene, Hydrogen
- X-ray Cracking: The two products Hydrogen, Energetic Graphite
- Mass-energy Storage: The two products Antimatter, Hydrogen

Take both products away, and give both somewhere to be used. If you are only short of one, first check whether the other one is backed up.

Hydrogen piles up most easily. You can [use it up with Reformed Refinement](https://dspbp.com/en/tips/recipes/#reform-refining-hydrogen) or [turn it into Casimir Crystal](https://dspbp.com/en/tips/recipes/#graphene-hydrogen-sink).

### I’m short on Hydrogen. Where do I get it?

Hydrogen has no veins. Early on you rely on the Oil Refinery. Once you research the Orbital Collector, hauling it from a Gas Giant is the easiest, since it needs no input.

These are the ways buildings produce Hydrogen (no upgrades, no Proliferator):

- Orbital Collector (on a Gas Giant): Hydrogen per minute each Depends on the planet, [commonly about 100 to 770](https://dspbp.com/en/tips/recipes/#collector-rate)
- Oil Refinery: Plasma Refining: Hydrogen per minute each 15, plus 30 Refined Oil
- Chemical Plant: Graphene (advanced): Hydrogen per minute each 30, plus 60 Graphene
- Oil Refinery: X-ray Cracking: Hydrogen per minute each Net 15 more, plus 15 Energetic Graphite. Needs Refined Oil as input
- Miniature Particle Collider: Mass-energy Storage: Hydrogen per minute each 60, plus 60 Antimatter

Apart from the collector, the others make something else at the same time, and [if that backs up, Hydrogen stops too](https://dspbp.com/en/tips/recipes/#two-output-recipes). If you only want Hydrogen, build more collectors first. The Orbital Collector needs the Gas Giants Exploitation research.

### How do I use Reformed Refinement when Hydrogen backs up and I still need Refined Oil?

Set one Oil Refinery to Plasma Refining. Feed both its Refined Oil and its Hydrogen to a second refinery running Reformed Refinement. Supply the second refinery with Coal as well.

At full speed without Proliferator, the pair uses 30 Crude Oil and 15 Coal per minute to make 45 Refined Oil. That uses up exactly the Hydrogen the first refinery produces.

To drain stored Hydrogen, run a separate refinery on Reformed Refinement. Start it with 2 Refined Oil and keep feeding it Coal and stored Hydrogen. On a Splitter, set the outlet leading back to the refinery as the priority output. Leave the filter off so surplus oil can flow out the other way.

Each cycle consumes 1 Hydrogen and 1 Coal for a net gain of 1 Refined Oil. Keep using the surplus or the refinery will stall.

Avoid X-ray Cracking here. It takes 2 Hydrogen and returns 3.

### What is X-ray Cracking for?

It turns Refined Oil into Energetic Graphite and some extra Hydrogen. You must give it 2 Hydrogen before it starts. With only Refined Oil it does nothing.

Each cycle uses 1 Refined Oil and 2 Hydrogen and makes 3 Hydrogen and 1 Energetic Graphite. Without proliferator, one Oil Refinery uses 15 Refined Oil per minute and nets 15 Hydrogen and 15 Energetic Graphite.

Loop the Hydrogen output back into its own input and send the extra away. The first time, you need to feed in some Hydrogen from outside. If either Hydrogen or graphite is full, it stops.

Usually not recommended. Save Refined Oil, because Structure Matrix and Information Matrix need it later.

Only run it for a while when you badly need Hydrogen for Energy Matrix. Do not turn it on when Hydrogen is already backing up.

### Where can I use the Hydrogen that backs up when I make Graphene from Fire Ice?

Feed it to a Casimir Crystal line first. Without Proliferator, both recipes use 2 Graphene and 12 Hydrogen per crystal.

Making those 2 Graphene from Fire Ice gives you just 1 Hydrogen. Each crystal can therefore absorb another 11 Hydrogen from elsewhere.

At full speed, one Assembling Machine Mk.III making crystals uses an average of 270 Hydrogen per minute. One Miniature Particle Collider making Deuterium uses 240.

Run separate belts for by-product and imported Hydrogen into a Splitter. Set the by-product belt as the priority input so imports only make up the shortfall.

If crystals back up, Hydrogen consumption stops. Cut imports first, then check how much surplus your Deuterium line can use.

### How much Deuterium does one Fractionator make?

Key number: 2%

The conversion chance depends on the proliferator:

- None: Chance 1%
- Mk.I: Chance 1.25%
- Mk.II: Chance 1.5%
- Mk.III: Chance 2%

Hydrogen flows through one Fractionator at up to about a fully stacked Mk.III belt, roughly 7,200 per minute, so with Mk.III one Fractionator makes about 144 Deuterium per minute. A 60-tower array makes about 8,640 per minute, exactly 60 × 7,200 × 2%.

For the proliferator that feeds the coaters in an array, set that station slot to “Receiver”: Logistics Drones and Interstellar Logistics Vessels do not deliver into a “Provider” slot.

The bottom row of a Fractionator’s window is the running total of products over items processed since it was built, which is its actual conversion rate.

### Which uses less Hydrogen and electricity for Deuterium, a Fractionator or a Miniature Particle Collider?

A Fractionator uses 1 Hydrogen per Deuterium. A Miniature Particle Collider uses 2. Loop the unconverted Hydrogen back to the Fractionator inlet to reuse it.

Without Proliferator, a Fractionator fed by a full single-layer belt draws 0.72 MW on every belt tier. It uses 43.2 MJ each minute. What changes is how much Deuterium it makes in that minute.

Each unit of Hydrogen has a 1% chance of turning into Deuterium on each pass. Conveyor Belts Mk.I, Mk.II and Mk.III carry 6, 12 and 30 Hydrogen per second. A Mk.III belt gives five times the average output of a Mk.I belt, so each Deuterium takes one fifth as much energy.

These figures assume full power, full belts, clear outputs and no Proliferator. Output is a long-term average. Energy figures cover the machines alone.

One Fractionator with a full single-layer belt

- Conveyor Belt Mk.I: Energy per Deuterium 12 MJ, Deuterium 3.6 items/min
- Conveyor Belt Mk.II: Energy per Deuterium 6 MJ, Deuterium 7.2 items/min
- Conveyor Belt Mk.III: Energy per Deuterium 2.4 MJ, Deuterium 18 items/min

At full speed a Miniature Particle Collider makes 120 Deuterium per minute at 6 MJ each. For the same amount of Deuterium, a Fractionator uses twice as much energy on a Mk.I belt, the same on Mk.II and 60% less on Mk.III.

Why does stacking Hydrogen on a Mk.III belt raise the cost per Deuterium again? Above 30 Hydrogen per second, the Fractionator draws more power as throughput rises. Stacking four high gives four times the output, but power draw rises from 0.72 MW to 3.96 MW, a 5.5-fold increase.

One Fractionator with a full Conveyor Belt Mk.III

- One layer: Energy per Deuterium 2.4 MJ, Deuterium 18 items/min
- Two layers: Energy per Deuterium 3 MJ, Deuterium 36 items/min
- Three layers: Energy per Deuterium 3.2 MJ, Deuterium 54 items/min
- Four layers: Energy per Deuterium 3.3 MJ, Deuterium 72 items/min

For the lowest energy cost, keep a single layer flowing on a full Mk.III belt. If space is tight and you need more output per Fractionator, stack Hydrogen four high.

### Are Fractionators still worth running once I have Orbital Collectors?

If all you need is Deuterium, bring it in from a Gas Giant first. If that covers demand, save your factory’s Hydrogen for other uses.

An Orbital Collector keeps collecting Deuterium even when its Hydrogen storage fills up. You can ship just the Deuterium.

Check the planet’s resources. Ice Giants supply Fire Ice and Hydrogen, with no Deuterium.

Run Fractionators to cover a shortfall or to use surplus Hydrogen when you have a use for the Deuterium. Once the Deuterium output fills up, conversion stops.

### How long does it take for oil output to halve? Does a well recover when pumping stops?

At 1× resources and full power with no Vein Utilization upgrades, output halves about every 12 hours of continuous pumping. When pumping stops, output holds steady and does not recover.

Time to reach minimum output from 1.6 Crude Oil per second

- Start: Crude Oil 1.6 items/s
- 12 hours: Crude Oil 0.8 items/s
- 24 hours: Crude Oil 0.4 items/s
- 36 hours: Crude Oil 0.2 items/s
- 48 hours: Crude Oil 0.1 items/s

The base rate bottoms out at 0.1 per second. The well never runs dry. With infinite resources the rate never drops.

With finite resources, open a running Oil Extractor and look for “Output drops by half” to see the estimate at your current settings.

### Which collectors does “Vein Utilization” speed up?

Key number: +10%

Each level adds 10% collection speed, and each item takes less from the reserve. It is not just Mining Machines: Advanced Mining Machines, Oil Extractors and Water Pumps are also 10% faster per level.

Orbital Collectors get it too, and gain more than 10% per level. A collector uses part of the gas it collects to power itself, and that part does not grow, so all the extra is yours. The less a gas giant yields, the bigger the gain.

Mining by hand with the mecha does not get the bonus; it stays at the starting speed.

With Dark Fog on, each level also adds 4% to Dark Fog drops.

### How many matrices does it take to finish the game?

Key number: about 50,000

Counting only “Mission Completed !” and its direct and indirect prerequisites, you need 16,650 Electromagnetic Matrices, 14,050 Energy, 7,750 Structure, 2,750 Information, 5,500 Gravity and 4,000 Universe, about 50,000 in total.

Of these, 4,000 Universe Matrices go to “Mission Completed !” itself. Making the matrices and materials yourself takes additional research, including Information Matrix and High-Strength Lightweight Structure.

The three most expensive on the way: Universe Matrix, Dirac Inversion Mechanism and Planetary Ionosphere Utilization, 8,000 to 10,000 matrices each.

Every lab tech in the Technologies tab, with Dyson Sphere Stress System at level 6: 88,810 Electromagnetic, 87,850 Energy, 57,120 Structure, 44,350 Information, 41,100 Gravity and 4,000 Universe, about 320,000 in total.

These leave out the techs in the Upgrades tab.

Extra research from sprayed matrices costs no matrices, so with everything sprayed with Mk.III you need about 80% of the above.

### What level of Vein Utilization stops ore depletion completely?

Level 390. In a game with finite resources, Mining Machines and Advanced Mining Machines no longer reduce vein reserves when extracting ore at this level.

You do not need to wait until level 390 to keep mining. Each earlier level reduces ore consumption by another 6% compared with the previous level, so deposits last progressively longer.

A consumption rate displayed as zero does not mean depletion has stopped. The display rounds very small values to zero before that happens.

With Infinite Resources selected at game creation, ore reserves are not depleted from the start. Research does not restore deposits that have already disappeared.
