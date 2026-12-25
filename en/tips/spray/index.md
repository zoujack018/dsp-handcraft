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

### What does each Proliferator tier need?

To make a higher tier, you need the tier below it as an ingredient. All can be made in an Assembler.

- Proliferator Mk.I: Coal ×1
- Proliferator Mk.II: Proliferator Mk.I ×2, Diamond ×1
- Proliferator Mk.III: Proliferator Mk.II ×2, Carbon Nanotube ×1

One unsprayed Proliferator can spray 12 times (Mk.I), 24 times (Mk.II) or 60 times (Mk.III) ([more if you spray the Proliferator itself](https://dspbp.com/en/tips/spray/#spray-usage)). A higher tier has a [bigger effect](https://dspbp.com/en/tips/spray/#spray-effects) but also uses more power, so check you have enough before you switch.

When switching tiers, [use up or take out](https://dspbp.com/en/tips/spray/#spray-change-tier) the old stock in the Spray Coater first.

### With Proliferator, does a factory speed up or make extra products? Where do I switch?

Recipes that can make extra products default to “Extra products”. To use “Production Speedup” instead, open the factory’s window and click the switch next to “Extra products”.

[Speedup-only recipes](https://dspbp.com/en/tips/spray/#spray-speed-only) use speedup automatically, and the switch can’t be clicked.

Changing the recipe in the window goes back to the default. Click again if you want speedup.

This choice carries over when you copy and paste settings, and in blueprints too. With stacked labs, changing one changes the whole stack.

### Which recipes only take speedup?

Building upgrade recipes: Assembling Machine Mk.II, Mk.III, Re-composing Assembler, Plane Smelter, Negentropy Smelter, Quantum Chemical Plant, Self-evolution Lab, Conveyor Belt Mk.II and Mk.III, Sorter Mk.II and Mk.III, Pile Sorter, Interstellar Logistics Station, Orbital Collector, Satellite Substation, Wireless Power Tower, Signal Tower.

Antimatter (Mass-energy Storage), Antimatter Fuel Rod, Strange Annihilation Fuel Rod.

X-ray Cracking, Reformed Refinement.

Deuterium: both the one from the Miniature Particle Collider and the one from the Fractionator.

### What do the Spray Coater window numbers mean?

Click a Spray Coater. The window shows these:

- Status text at the top: “Working” means it is spraying. For the others, [see this entry](https://dspbp.com/en/tips/spray/#sprayer-idle).
- Power and percentage: How much power it is using now. The percentage is the Sufficiency of this grid. Below 100% means not enough power.
- Cargo icon: The cargo passing under the coater right now. The arrows on the icon show which Proliferator tier was sprayed on the cargo. Click it with empty hands to take the cargo into your inventory.
- Supply tank: Which Proliferator is inside. Hold Proliferator and click it to [load by hand](https://dspbp.com/en/tips/spray/#spray-hand-fill).
- Reserves: How many sprays are left. Spraying 1 item uses one spray, and a stack of 4 counts as 4.
- Extra Products: How much more output the current Proliferator gives.
- Production Speedup: How much faster the current Proliferator makes factories.
- Energy Consumption: How much more power factories use with sprayed materials.

“Extra Products” and “Production Speedup” are the figures for two different modes. [A factory uses only one of them](https://dspbp.com/en/tips/spray/#spray-mode-switch), never both. When reserves are empty, all three percentages are 0.

### Is a Spray Coater stuck on “Idle” broken?

Not necessarily. “Idle” only means it is not spraying at this moment.

Open the Spray Coater window and check against this:

- Reserves are 0: No Proliferator is coming in. Check whether the Proliferator belt above has cargo, and whether it is Proliferator.
- No cargo icon: No cargo is passing on the belt for now. It sprays when cargo arrives.
- Cargo already has the same number of arrows or more: [Sprayed items are not sprayed again](https://dspbp.com/en/tips/spray/#spray-recoat). Leave it.

Red text “No Proliferator infeed” means no Proliferator belt is connected. If you load it by hand, it still sprays as long as reserves are not 0 and it has enough power.

“No cargo infeed” means there is no belt connected underneath. Lay the belt back under it, or dismantle the coater and place it on the belt again.

“Insufficient power” and “Suspended” mean it lacks power, and cargo will [slip past unsprayed](https://dspbp.com/en/tips/spray/#sprayer-low-power).

### Why does a Spray Coater miss items even with Proliferator in stock?

Check the Sufficiency of its Power Grid first. A power shortage slows spraying, but the belt keeps moving at normal speed, so some cargo can pass before it is sprayed.

At 10% Sufficiency or less, the Spray Coater does not spray at all. Slightly above 10% only lets it operate; it can still miss cargo on a full belt.

Cargo also passes through when Proliferator runs out. The Spray Coater does not stop the belt to wait for a refill.

Restore the power supply, then check that Proliferator arrives continuously. Adding more Proliferator will not fix missed spraying caused by insufficient power.

### Can one Spray Coater keep up with a fully stacked Mk.III belt?

Yes. A Spray Coater has no tier or speed cap of its own. It sprays as fast as the belt moves, and a whole cargo stack at once. You don’t need two in a row.

With full power, one coater can spray as much as the belt can carry:

- Conveyor Belt Mk.I (yellow): Unstacked 360 items/min, 4-high stacks 1440 items/min
- Conveyor Belt Mk.II (green): Unstacked 720 items/min, 4-high stacks 2880 items/min
- Conveyor Belt Mk.III (blue): Unstacked 1800 items/min, 4-high stacks 7200 items/min

With four-high stacks, sprays are used per item, so usage is four times as high too. Your Proliferator supply has to keep up.

### Can I load a Spray Coater by hand without a Proliferator belt?

Yes. Open the coater’s window and, with Proliferator in your hand, click the tank that shows the supply. Hold the button to keep adding.

It stops accepting once the supply reaches 600. With unsprayed Proliferator that is 50 of Mk.I, 25 of Mk.II or 10 of Mk.III. Sprayed ones give more sprays each, so fewer fit. When it runs out, spraying stops and cargo passes through as usual.

A coater holds only one kind at a time. You can’t add a different one until the current one is used up or taken out. Click the tank with an empty hand to take it back. Any leftover smaller than one item is deleted.

### I switched to a higher-tier Proliferator. Why is cargo still sprayed with the old one?

The old Proliferator stored in the Spray Coater isn’t used up yet. While any is left, it won’t take another tier. It switches only once it’s empty.

It usually holds about 600 sprays, or up to about 700 when the Proliferator belt is stacked. Going by 600, with full power and an unstacked belt kept full of cargo, that lasts about 100 seconds on a yellow belt and about 20 seconds on a blue belt. Old Proliferator queued ahead on the supply belt gets used up too.

If you don’t want to wait, open the coater’s window and hold the supply tank with an empty hand to take the old one out. Or dismantle the coater and rebuild it, and the whole Proliferators inside go back to your inventory. Clear the old ones off the supply belt too, or they get sucked in again.

### Can spray coaters be stacked?

Yes. Several Spray Coaters can stack in one cell, each riding the belt on its own level with the proliferator belt crossing one level above it. A coater cannot float: there must be a belt or another coater below it. Coaters can also ride raised belts.

The proliferator belt just has to cross over the cell behind the coater. A dead end that reaches over that cell from one side and stops there also works.

### When does the extra product from Proliferator come out?

Only when its bar fills up. Open the factory window. Besides the normal production progress, there is an extra products progress bar. Each time it fills, you get one extra portion, then it starts over.

How many cycles it takes to fill depends on the tier sprayed on the ingredients:

- Proliferator Mk.I: Cycles per extra portion 8
- Proliferator Mk.II: Cycles per extra portion 5
- Proliferator Mk.III: Cycles per extra portion 4

If the ingredients are sprayed differently, [the lowest one counts](https://dspbp.com/en/tips/spray/#proliferator). One portion is what the recipe makes in one cycle. For recipes with two products, such as Refined Oil and Hydrogen from Plasma Refining, you get extra of both. X-ray Cracking and Mass-energy Storage [can only be made faster](https://dspbp.com/en/tips/spray/#spray-speed-only), with no extra products.

If sprayed materials run out, the partly filled bar is kept. Changing the recipe resets it. The number with “/ min” in the window already includes the extra output.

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

### Does sprayed cargo stay sprayed after going into a Depot or station?

Yes. Proliferator Points travel with the cargo. They stay through Depots and logistics stations, and after Drones or Vessels deliver it elsewhere.

But sprayed and unsprayed items in the same slot blend evenly, and you can’t tell them apart:

- All sprayed with Mk.III: Comes out as Mk.III
- Half Mk.III, half unsprayed: Comes out as Mk.II
- 1 part Mk.III, 3 parts unsprayed: Comes out as Mk.I

If the mix drops too low, run it through another Spray Coater at the output to bring it back up. Respraying costs the same as spraying unsprayed cargo: one spray per item.

### Does Hydrogen coming out of a Fractionator need spraying again?

No. Hydrogen that didn’t turn into Deuterium comes out with its original spray. It keeps its tier no matter how many times it loops.

Only the new Hydrogen added to the loop needs spraying. Put the Spray Coater after the new and returning Hydrogen merge. The returning Hydrogen passes through and uses no Proliferator, and the new Hydrogen gets sprayed.

If new Hydrogen enters the tower without passing a coater, it mixes with the sprayed Hydrogen and the fractionation chance drops.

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

### Does spraying buildings or Combat Drones help?

Spraying does nothing if you use them directly. A building loses its Proliferator Points when you place it. Combat Drones don’t get any stronger when you put them in a fleet of your mecha or a Battlefield Analysis Base.

It does help when they are ingredients. For example, you can use sprayed lower-tier belts to make higher-tier ones. Recipes that upgrade a building [can only be made faster](https://dspbp.com/en/tips/spray/#spray-speed-only). They give no extra products.

A few other things benefit directly from spraying: [Accumulators](https://dspbp.com/en/tips/spray/#exchanger-proliferator) charge and discharge faster in an Energy Exchanger, [Foundation](https://dspbp.com/en/tips/basics/#foundation-sand) costs less Soil Pile, ammo gives more shots, and [fuel and Graviton Lenses](https://dspbp.com/en/tips/spray/#spray-fuel) benefit too.

### How much does Proliferator speed up Energy Exchanger charging and discharging?

Spraying Accumulators lets an Energy Exchanger charge and discharge faster. It does not increase the total energy an Accumulator can store.

Charging and discharging power increases by Proliferator tier:

- Proliferator Mk.I: Power increase 25%
- Proliferator Mk.II: Power increase 50%
- Proliferator Mk.III: Power increase 100%

Charging uses the coating on the empty Accumulator; discharging uses the coating on the full one. Spray empty Accumulators first to benefit at both ends.

The coating survives both charging and discharging. The same Accumulators can circulate without being sprayed again each cycle.

Charging still needs enough surplus grid power, and discharging needs enough demand. Spraying raises the power limit.
