# Dyson Sphere Program proliferator: speedup, extra products, uses

How to spray proliferator so it works, whether spray coaters stack, what speedup and extra products add, how many items one spray covers, and whether fuel, matrices and Space Warpers need it.

Web page: https://dspbp.com/en/tips/spray/

## Proliferator

### How do I apply Proliferator?

Key number: 12 / 24 / 60

Every ingredient needs a spray bonus for the machine to benefit. If ingredients have different spray levels, the lowest counts; if one ingredient is entirely unsprayed, there is no bonus, and the sprayed ingredients are still used up. Products come out unsprayed, so each stage's inputs need spraying again. One proliferator item sprays 12 times for Mk.I, 24 for Mk.II and 60 for Mk.III.

A Spray Coater sits on a straight belt: the 3 cells it covers cannot turn or change height, and one more cell on each side must continue in the same direction, so the nearest turn or height change is 2 cells away.

### Speed or extra products: which one?

Key number: 1.5×

Mk.III speed: this group needs half the machines. Mk.III extra products: 25% more output, so this group needs 20% fewer machines, and every machine upstream of it also drops 20%.

So it depends on how big the upstream is: when all the machines upstream add up to more than this many times the group’s own unsprayed count, extra products saves more machines; otherwise pick speed:

- Proliferator Mk.I: Pick extra products when upstream is × the group 0.8
- Proliferator Mk.II: Pick extra products when upstream is × the group 1
- Proliferator Mk.III: Pick extra products when upstream is × the group 1.5

Groups near the raw ore have a small upstream, so they take speed; groups further down the line have a big upstream and take extra products.

That is how the calculator’s “Fewest machines” works: start from all extra products, try switching one group at a time to speed, keep the switch if the total machine count drops, and stop when no switch helps. Miners are not counted; raw ore is free.

“Least power” also tries one group at a time, but compares total power, and also tries not spraying: sprayed machines use more power (2.5× for Mk.III), so when the machines saved do not make up for it, that group goes unsprayed.

### How much Proliferator does a line need per minute?

Key number: 75 sprays

Add up the items that need spraying each minute and divide by the number of sprays per Proliferator. A stack of 4 takes 4 sprays. Skip items already sprayed with the same or a higher grade.

Sprays per Proliferator

- Proliferator Mk.I: Sprays 12, If itself sprayed with the same grade 13
- Proliferator Mk.II: Sprays 24, If itself sprayed with the same grade 28
- Proliferator Mk.III: Sprays 60, If itself sprayed with the same grade 75

Take a line making 500 Circuit Boards per minute with Proliferator Mk.III. Select Extra products for every stage that uses sprayed inputs.

If you only spray the final inputs, you need 400 Iron Ingots and 200 Copper Ingots per minute. That takes 600 sprays. At 60 sprays each, you use 10 Proliferators per minute.

If you also use Extra products for smelting, spray another 320 Iron Ore and 160 Copper Ore per minute. The ingots still need spraying even if the ore was sprayed. The whole line takes 1,080 sprays, or 18 Proliferators per minute.

If the Mk.III you supply has itself been sprayed with Mk.III, each one gives 75 sprays. The two setups then average 8 and 14.4 Proliferators per minute, respectively. Count the cost of spraying the Proliferator itself separately.

A full single-layer Conveyor Belt Mk.III carries 1,800 items per minute. Spraying all of them takes 24 pre-sprayed Mk.III Proliferators per minute, or 96 with stacks of 4.

### What do speedup and extra products add?

Key number: +100% / +25%

When sprayed inputs go into a machine, it can use them for speed or for extra products. How much each adds:

- Mk.I: Speedup 25%, Extra products 12.5%, Power 1.3×
- Mk.II: Speedup 50%, Extra products 20%, Power 1.7×
- Mk.III: Speedup 100%, Extra products 25%, Power 2.5×

Speed: inputs and outputs both speed up. Extra products: inputs stay the same, outputs go up, speed stays the same. Power is that many times the unsprayed power either way.

### Which recipes only take speedup?

Building upgrade recipes: Assembling Machine Mk.II, Mk.III, Re-composing Assembler, Plane Smelter, Negentropy Smelter, Quantum Chemical Plant, Self-evolution Lab, Conveyor Belt Mk.II and Mk.III, Sorter Mk.II and Mk.III, Pile Sorter, Interstellar Logistics Station, Orbital Collector, Satellite Substation, Wireless Power Tower, Signal Tower.

Antimatter (Mass-energy Storage), Antimatter Fuel Rod, Strange Annihilation Fuel Rod.

X-ray Cracking, Reformed Refinement.

Deuterium: both the one from the Miniature Particle Collider and the one from the Fractionator.

### Why does a Spray Coater miss items even with Proliferator in stock?

Check the power satisfaction of its grid first. A power shortage slows spraying, but the belt keeps moving at normal speed, so some cargo can pass before it is sprayed.

At 10% power satisfaction or less, the Spray Coater does not spray at all. Slightly above 10% only lets it operate; it can still miss cargo on a full belt.

Cargo also passes through when Proliferator runs out. The Spray Coater does not stop the belt to wait for a refill.

Restore the power supply, then check that Proliferator arrives continuously. Adding more Proliferator will not fix missed spraying caused by insufficient power.

### Does a coater spray an item twice?

Sprayed with the same or a higher grade: it is not sprayed again and no proliferator is used.

Sprayed with a lower grade: it is sprayed again at the higher grade and uses proliferator as usual.

So with two Spray Coaters of the same grade in a row on one belt, the second one mostly sits idle.

### What happens when sprayed and unsprayed items of the same ingredient mix in a factory?

The machine averages the spray effect across its stock of that ingredient. It does not pick sprayed items first. Mixing in unsprayed items can lower the bonus without removing it entirely.

At the start of each production cycle, the machine checks all of that ingredient currently inside it:

- 2 sprayed with Mk.III, 2 unsprayed: Spray effect this cycle Mk.II
- 1 sprayed with Mk.III, 3 unsprayed: Spray effect this cycle Mk.I
- 1 sprayed with Mk.III, 4 unsprayed: Spray effect this cycle None

For a recipe with several ingredients, the lowest ingredient bonus wins. The examples above apply only if every other ingredient has at least that spray level.

Items arriving after a cycle starts do not change its bonus. The next cycle checks again. To keep the highest bonus, spray every ingredient before it enters the machine.

### Can spray coaters be stacked?

Yes. Several Spray Coaters can stack in one cell, each riding the belt on its own level with the proliferator belt crossing one level above it. A coater cannot float: there must be a belt or another coater below it. Coaters can also ride raised belts.

The proliferator belt just has to cross over the cell behind the coater. A dead end that reaches over that cell from one side and stops there also works.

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

### Do sprayed ingredients give bonuses when hand-crafting?

No. Sprayed ingredients do not speed up hand-crafting or produce extra items. Material use and output still follow the base recipe.

Ingredients lose their spray coating when committed to the crafting queue. Process them in a factory to use their Proliferator bonus.

Hand-crafted products are also unsprayed. Spray them again if the next production step needs a bonus.

Burning Energy Shards in the mecha can speed up hand-crafting. That is a fuel effect, separate from spraying the crafting ingredients.

### How much does Proliferator speed up Energy Exchanger charging and discharging?

Spraying Accumulators lets an Energy Exchanger charge and discharge faster. It does not increase the total energy an Accumulator can store.

Charging and discharging power increases by Proliferator tier:

- Proliferator Mk.I: Power increase 25%
- Proliferator Mk.II: Power increase 50%
- Proliferator Mk.III: Power increase 100%

Charging uses the coating on the empty Accumulator; discharging uses the coating on the full one. Spray empty Accumulators first to benefit at both ends.

The coating survives both charging and discharging. The same Accumulators can circulate without being sprayed again each cycle.

Charging still needs enough surplus grid power, and discharging needs enough demand. Spraying raises the power limit.
