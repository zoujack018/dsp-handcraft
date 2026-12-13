# Dyson Sphere Program belts and sorters: throughput, stacking

How much one belt carries, whether a belt can pass over buildings, whether longer sorters are slower, how Pile Sorters and pilers stack and split, and how a Splitter shares and filters.

Web page: https://dspbp.com/en/tips/belts/

## Belts, sorters and pilers

### How do I pick up items from a Conveyor Belt and keep collecting them?

Put down anything you are holding. Stand close to the belt, point at a section carrying items, then hold Ctrl and the left mouse button. Items passing that spot go into your inventory until you release the button.

You can also left-click the belt to open its panel. Hold the left mouse button on the slot showing the passing items to keep collecting them.

If you are holding an item, the same controls put it onto the belt.

Ctrl-click pickup needs room for the whole stack. If the belt carries a stack of 4 and your inventory only has room for 3, the stack stays on the belt.

When you use the belt panel, anything that fits in neither your inventory nor the Logistics List drops on the ground.

### How much can one belt carry?

Key number: 7,200/min

Items per minute on a full belt:

- Conveyor Belt Mk.I: Unstacked 360 /min, Stacked 4 high 1,440 /min
- Conveyor Belt Mk.II: Unstacked 720 /min, Stacked 4 high 2,880 /min
- Conveyor Belt Mk.III: Unstacked 1,800 /min, Stacked 4 high 7,200 /min

Cargo stacks up to 4 high. Stacking comes from Pile Sorters, Automatic Pilers or logistics station output; Sorter Mk.I, Mk.II and Mk.III never stack.

### Are longer sorters slower?

Key number: 360 / 180 / 120

Yes. A sorter can reach 1 to 3 cells, and the longer it is, the longer each round trip takes. Round trips per minute:

- Sorter Mk.I: Length 1 90, Length 2 45, Length 3 30
- Sorter Mk.II: Length 1 180, Length 2 90, Length 3 60
- Sorter Mk.III: Length 1 360, Length 2 180, Length 3 120

How many items a trip moves depends on where it picks: from a machine, 1; from a belt, the whole piece of cargo, so 4 when it is stacked 4 high. Stack the input belt first and the same sorter feeds a machine several times faster.

A Pile Sorter takes several items per trip and is counted separately; see “How much does a pile sorter move per minute?”.

### Can a belt pass over buildings?

Key number: level 2–5.5

Yes. A raised belt in a blueprint can pass over these buildings; the lowest level the belt needs:

- Depot Mk.I: Lowest level 2
- Automatic Piler: Lowest level 2
- Arc Smelter: Lowest level 3
- Single Matrix Lab: Lowest level 3
- Assembling Machine Mk.III: Lowest level about 3.6
- Tesla Tower: Lowest level 4.5
- Chemical Plant: Lowest level 5
- Satellite Substation: Lowest level 5.5

Belts can also pass over sorters.

### Do belts joined end to end connect?

No. Two pieces end to end in the same direction still paste as two pieces, and items do not flow from the first to the second. The blueprint has to say they are linked.

### Does each output of a Splitter get the same amount?

Key number: in turn

Yes. A Splitter hands incoming cargo to its outputs one piece at a time, in turn: a full Mk.III belt split two ways gives 15 pieces of cargo per second on each, three ways gives 10. A stacked piece counts as one.

An output that is blocked is skipped and the others keep taking turns; it gets the next piece as soon as it has room. If every output is blocked, the input belt stops.

A Splitter is never slower than the belt, even a full belt stacked 4 high.

### How does the Splitter filter work?

A filter needs a priority port first. Open the Splitter and left-click a port's circle to make it the priority input or priority output; right-click to undo. There can be one priority input and one priority output.

Priority output: cargo goes to it first, all of it if it can take it; only when it is blocked does cargo go to the other outputs. Priority input: its cargo moves first, and the other inputs get whatever room is left.

A filter can only be set on the priority output: click its circle again and pick an item. Then the chosen item goes only to the filter output, and everything else goes only to the other outputs, taking turns among them.

A full filter output does not overflow to the others: the chosen item waits at the end of the input belt, and everything behind it stops too, whatever it is. The same happens when all the other outputs are full. So when sorting a mixed belt, every output belt must keep flowing.

You can stack Depots on top of a Splitter. When all outputs are full, cargo goes into the depot, and comes back out when an output has room, so it works as a buffer; with a filter set, only the chosen item goes in. Connect only inputs and it loads a belt into the depot; connect only outputs and it unloads the depot onto belts. Cargo coming out of the depot is always single items.

### How do I measure items per minute with a Traffic Monitor?

If the building list for a blueprint from this site includes a Traffic Monitor, it’s already on the output belt. Suppose a row of smelters feeds Iron Ingots onto one belt. To measure the whole row, place a Traffic Monitor after the last smelter and before the belt splits. Connect it to power. A monitor halfway along the row would miss the ingots added farther down.

**Measure one minute of output**

Open the monitor and set Cycle to 60 seconds. Wait a full minute and check the rate at the top right. If the next factory needs 30 ingots per minute, a reading of 29.0 cargos / min leaves you one ingot short that minute. You can measure flow without setting an alarm.

**Choose a minimum delivery rate**

Target flow is the number of items you expect during one cycle. With a 60-second cycle you can enter your per-minute requirement directly. If you need 30 per minute but can tolerate a shortfall of one, set the target to 29.

**Get an alert when deliveries fall short**

Set Condition to ≥, choose green for Pass and red for Fail. In this example 29 items just meet the target, so the reading is green. A count of 28 would turn it red. To hear an alert, enable Speaker alarm.

If you shorten the cycle to 10 seconds, adjust the target too. For 30 items per minute, set a target of 5 every 10 seconds. The top-right display still shows a rate per minute.

A stack of four ingots counts as four. If other items share the belt, select Iron Ingot under Item filter to count only the ingots.

To measure what the smelters can produce at full speed, keep them supplied with ore and make sure the output has somewhere to go. A full storage box can back up the belt and lower the reading.

To spot a supply interruption from a distance, [link a Holo Beacon to the monitor](https://dspbp.com/en/tips/stations/#beacon-monitor).

### Why does a long sorter sometimes have no power?

A sorter's power plug is at the end it picks from. A sorter that takes from a belt into a machine needs the belt end inside a Tesla Tower or Satellite Substation range; one that takes from a machine onto a belt needs the machine end covered. The two ends of a 3-cell sorter are far apart, so place power around the end it picks from.

### How high can the belt at a logistics station port be?

Key number: ≤ 4 m

The belt piece that connects to a building may be at most 4 m from the building's center. A station's port piece is about 2.24 cells from the station center, so it can sit at level 0.5, 1 or 2, but level 2.5 is too far. Within 3 pieces out from the port, belts may rise inside the station's footprint.

### Can a piler stack to 4?

Key number: 1 → 2 → 4

A piler has a high end and a low end. Cargo goes in at the low end and out at the high end, and it stacks each piece onto the one in front: two single items become one 2-high piece, two 2-high pieces become one 4-high piece. The cap is 4, and the rest stays on the second piece: 2 high plus 3 high comes out as 4 high plus 1.

The second piece has to follow right behind the first, nose to tail, so only a full belt stacks. It merges two at a time, so a full belt of single items comes out 2 high, with gaps between pieces; a second piler right after it does almost nothing. Leave one straight belt cell before and after a piler, and do not put it on a raised belt.

The piler itself has no tiers; the 4-high cap is fixed in the code, and the Station Integrated Logistics research only affects stations. Without power, cargo passes through unstacked; with too little power, some of it does.

### How do I unstack cargo back to single items?

Key number: 4 → 2 + 2

Run an Automatic Piler backwards: cargo goes in at the high end and out at the low end, and it splits instead of stacks. Both ends need a belt, one in and one out.

One piler splits one piece of cargo into two, halving the stack: 4 high becomes 2 + 2, 3 high becomes 2 + 1, 2 high becomes 1 + 1, and single items pass through. Proliferator points are shared out too, none are lost.

One piler halves at most, so to take 4-high cargo all the way down to single items, chain two.

Like stacking, it needs power: without power, cargo passes through whole; with too little power, some of it does. With full power it keeps up with a full belt.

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

The usual figures of 600, 300 and 150 count one item per trip. The real rates are much higher, and depend on your Pile Sorter Upgrade level.

Up to level 5 it still makes round trips, so longer is slower. From a machine onto a Mk.III belt, about this many per minute:

- None: Length 1 800, Length 2 480, Length 3 343
- Level 1: Length 1 1,029, Length 2 554, Length 3 379
- Level 3: Length 1 1,350, Length 2 771, Length 3 540
- Level 5: Length 1 1,600, Length 2 960, Length 3 686

From level 6 (the last) it stops making round trips: as soon as one end picks up, the other end puts down, so length no longer matters. The top speed is 120 per second, 7,200 per minute, exactly one full Mk.III belt stacked 4 high. The game calls it picking up and unloading at the same time.

Taking from a belt into a machine (unstacked cargo): about 900 to 1,000 per minute at length 1 and 360 to 550 at length 3; multiply by the stack height when the cargo is stacked. When that item is sparse on the belt, picking is much slower.

### Can one Pile Sorter work as a piler?

Key number: level 6

Yes, once Pile Sorter Upgrade reaches level 6. Put both ends of the Pile Sorter on the same belt, facing backwards: it takes from downstream and puts back upstream.

Why it works: when it puts cargo on a belt, it tops up nearby cargo of the same item to 4 high. What it takes downstream goes back upstream onto passing cargo; once its hand is full it stops taking, and everything that passes is 4 high.

At level 6, on any belt and at lengths 1 to 3, everything comes out 4 high, as much as goes in, without jamming; when first placed it swallows a dozen or so items, leaving a short gap downstream. At level 5 it still makes round trips, and on a Mk.III belt only part of the cargo reaches 4 high. Facing forwards (take upstream, put downstream) hardly stacks.

Compared with an Automatic Piler, which only doubles and needs a full belt: from level 6 one backwards Pile Sorter reaches 4 high on its own, even on a sparse belt.

### How high can a conveyor belt be raised?

Key number: level 8 ~ 48

That is the Vertical Construction research, the same one that sets how high Depots and Labs stack. Its description only names Depots, Storage Tanks and Matrix Labs, but it also sets how high belts can go.

The highest level a belt can reach at each tier (the ground level counts as 0):

- Start: Highest level 8
- Level 1: Highest level 14
- Level 2: Highest level 20
- Level 3: Highest level 26
- Level 4: Highest level 32
- Level 5: Highest level 38
- Level 6 (max): Highest level 48

The Conveyor Belt row of “Vertical Layers” in the Technology Tree shows 9 to 49, because it counts the ground level too.

Dragging a belt too high shows “Max vertical height reached”, followed by “(Upgradable)” until the tech is maxed. When pasting a blueprint, a belt that is too high shows “Out of building range” instead.

### How steep can a conveyor belt be, and how do I make it go straight up?

Key number: 39°

Before you research Super Magnetic Field Generator there is a slope limit; after it there is none, and belts can go straight up. Its prerequisite is Magnetic Levitation, and it uses Electromagnetic Matrices and Energy Matrices.

Without it: a belt dragged by hand can be at most about 39° steep, rising 0.8 m for every 1 m across; a pasted blueprint is stricter, about 37°. In blueprint cells, that is about 0.75 levels per cell by hand and about 0.7 levels per cell in a blueprint, so one level per cell is too steep.

Too steep shows “Slope too steep”, and when dragging by hand it adds “(Need to unlock Super Magnetic Field Generator)”. The Technology Tree also shows the slope limit as “Locked” or “Unlocked”.

One more rule has nothing to do with the tech: when dragging by hand, a belt cannot rise or fall where it turns. A turn sharper than about 37° shows “Can't rise or fall during turn”, even after the research. Make the turn first, then go up on a straight piece. Pasted blueprints do not check this.
