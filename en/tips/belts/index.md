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

### Which keys can I use while laying belts?

While holding a belt, these keys work (default keys):

- ↑, ↓: Raise or lower the end you are laying by one level. Hold to keep changing
- Keypad 0: Reset height to zero, and flatten a tilted belt
- R: Change the path: cycles through two right-angle layouts and a straight line
- Tab: Change how it climbs: go straight up or down near the start. Press again to switch back. You need to research Super Magnetic Field Generator first
- ←, →: Tilt the belt left or right, 15° per press. When pulling from a logistics station it does not tilt, and these two keys [pick cargo](https://dspbp.com/en/tips/belts/#station-belt-pick) instead
- Hold Shift: No snapping: the end you are laying will not stick to building ports or other belts
- Hold Ctrl: Use after raising the belt: the end sits directly above the ground point under your mouse

R and Tab only work after you have clicked the start point and are dragging the belt.

For how high you can go, see [vertical construction](https://dspbp.com/en/tips/belts/#belt-max-height).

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

### Can I reverse a belt without rebuilding?

Yes, but the joints do not reconnect by themselves. Where an end meets another belt, dismantle that joint and lay it again. The middle can stay.

Click the belt to open its panel and press “Reverse path”, and items run backward. But the end that merged into another belt comes apart, and the end that was not connected stays that way. Dismantle one or two pieces at the joint, then drag the belt over and connect it again.

Ports already connected to a building such as a Splitter, Storage Tank or Logistics Station stay connected, and their direction flips. A port that fed a Logistics Station becomes an output and sends out the last item it took in. To send something else, or if nothing ever went in, click it and choose. If both sides of a Piler are reversed, [stacking turns into unstacking](https://dspbp.com/en/tips/belts/#piler-split).

Items on the belt stay there. A few that cannot be put back go to your Inventory. Sorters on the belt do not need to be replaced.

Very long lines (1024 pieces or more) do not have this button.

### How do I put icons and numbers on a belt?

Click the belt segment you want to mark. Its panel has “Memo tag icon”. Left-click it and pick an icon, and that icon shows above this segment.

The number box only appears after you pick an icon. The number you enter shows next to the icon, for example how much this belt should carry per minute. You write the number yourself. The game does not update it to match the real flow.

To use an item’s icon directly, hold that item and click the icon slot. The item goes back to your inventory. Right-click the icon slot to clear it.

Icons and numbers are saved with blueprints. To see the real flow, install a [Traffic Monitor](https://dspbp.com/en/tips/belts/#traffic-monitor).

### How do I clear junk off a belt?

Dismantle the belt pieces where the item is stuck. The items go back to your Inventory. Then rebuild the belt. If there are only a few, you can also [pick them up from the belt](https://dspbp.com/en/tips/belts/#belt-pickup) without dismantling.

It sits there because factories only take what they need. Other items travel to the end of the belt and block everything behind them.

If junk keeps showing up: near the end of the belt, attach a Sorter that moves it into a Depot. Click the Sorter, click “Set filter” and pick the junk item. It then takes only that item, and everything else passes. To cancel, click the clear button next to the filter.

### How much can one belt carry?

Key number: 7,200/min

Items per minute on a full belt:

- Conveyor Belt Mk.I: Unstacked 360 /min, Stacked 4 high 1,440 /min
- Conveyor Belt Mk.II: Unstacked 720 /min, Stacked 4 high 2,880 /min
- Conveyor Belt Mk.III: Unstacked 1,800 /min, Stacked 4 high 7,200 /min

Cargo stacks up to 4 high. To stack cargo, use an Automatic Piler, a Pile Sorter (research Pile Sorter Upgrade first), or let logistics stations and Advanced Mining Machines stack it on output (research Station Integrated Logistics first). Sorter Mk.I, Mk.II and Mk.III never make a stack taller, but they pass on cargo that is already stacked as a whole stack.

### Can I join fast and slow belts?

Yes. Each piece moves at its own tier’s speed, and the slowest stretch limits the whole line.

For example, with one Conveyor Belt Mk.I piece in the middle of a Conveyor Belt Mk.III line, items slow down there. The whole line passes at most 360 per minute (unstacked), the same as a line of all basic belts. Items queue up in front of it.

So to speed up, upgrade the whole line. In [Upgrade Mode](https://dspbp.com/en/tips/basics/#upgrade-in-place), Shift-click a belt to upgrade all connected pieces of the same tier. It stops at a different tier or a Splitter, and branches merging in are not upgraded. Click the remaining parts again, or box-select the whole area.

### Are longer sorters slower?

Key number: 360 / 180 / 120

Yes. A sorter can reach 1 to 3 cells, and the longer it is, the longer each round trip takes. Round trips per minute:

- Sorter Mk.I: Length 1 90, Length 2 45, Length 3 30
- Sorter Mk.II: Length 1 180, Length 2 90, Length 3 60
- Sorter Mk.III: Length 1 360, Length 2 180, Length 3 120

How many items a trip moves depends on where it picks: from a machine, 1; from a belt, the whole piece of cargo, so 4 when it is stacked 4 high. Stack the input belt first and the same sorter feeds a machine several times faster.

A Pile Sorter takes several items per trip and is counted separately; see “How much does a pile sorter move per minute?”.

### What is the popup when placing a Sorter?

After you click the start point and move the mouse toward the other end, a small box appears with two lines. The top one is “Outfeed”, “Infeed”, “Bridge” or “No connection”. The bottom one is how many trips it makes per second:

- Outfeed: Takes from a building and puts onto a belt
- Infeed: Takes from a belt and sends into a building
- Bridge: Both ends are buildings, or both ends are belts
- No connection: The other end is not attached to anything yet
- trip/s: How many trips this Sorter makes per second. [The more grid cells it spans, the smaller the number](https://dspbp.com/en/tips/belts/#sorter-length). Watch it change as you move the mouse

Sometimes there are also a few item icons next to the box. Use them to set a filter right away. The Sorter then only takes the item you pick. The first slot, marked “None”, means no filter. Press Tab or → for the next one, and ← for the previous one (default keys).

Icons appear when the start point is one of these: a factory whose recipe has two or more products, a factory that can run such recipes and has none selected yet, a logistics station with cargo set, a Depot with items in it, or a belt carrying mixed cargo.

### Why does a long sorter sometimes have no power?

A sorter's power plug is at the end it picks from. A sorter that takes from a belt into a machine needs the belt end inside a Tesla Tower or Satellite Substation range; one that takes from a machine onto a belt needs the machine end covered. The two ends of a 3-cell sorter are far apart, so place power around the end it picks from.

### How high can the belt at a logistics station port be?

Key number: ≤ 4 m

When pasting a blueprint, the belt piece that connects to a station may be at most 4 m from the station's center. A station's port piece is about 2.24 cells from the station center, so it can sit at level 0.5, 1 or 2, but level 2.5 is too far. Within 3 pieces out from the port, belts may rise inside the station's footprint. When you drag a belt by hand, the port piece always stays at the same height, even if you raise the belt.

### What are the icons when I pull a belt from a station?

They let you pick which item this port outputs. Choose while dragging from the station port, and you do not have to open the station settings again. The first slot, marked “None”, means no pick yet. The #1 and #2 at the top right of the icons are the station’s slot numbers.

Use these keys to switch (default keys):

- →: Next one
- ←: Previous one
- Keypad numbers: Pick that slot directly. 0 means no pick yet

Tab also picks the next one, but it changes how the belt climbs at the same time. Keypad 0 also resets the belt height to zero.

You can pick a slot that has no item yet. Whatever you put in that slot later is what this belt outputs. Once vessels can warp, the Interstellar Logistics Station icons include the Space Warper too.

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

### Can a Traffic Monitor tell shortage from jam?

First set the condition and target flow (see [measuring line flow](https://dspbp.com/en/tips/belts/#traffic-monitor)). Then set the alarm to “Fail and no cargo”. If it sounds, the flow is too low and the belt has gaps. Check why the upstream cannot keep up.

If the flow is too low but it stays silent, the belt is full. Check what is jammed or taking too slowly downstream. For a belt with mixed cargo, clear the “Item filter” first. With a filter set, other items count as gaps too, so it sounds even when the belt is jammed. Once cleared, it counts all cargo on the belt, so change “Target flow” to the sum of all the items. “Fail and cargo pass” only checks whether there is cargo at the monitor. It also sounds when cargo passes during a shortage, so do not rely on it alone to call it a jam.

The “Speaker alarm” and “Global alarm” dropdowns have these options:

- Fail: Flow does not meet the condition
- Pass: Flow meets the condition
- Cargo pass: Cargo is passing the monitor
- No cargo: No cargo at the monitor. Gaps between items count too
- Fail and cargo pass: Flow does not meet the condition and there is cargo at the monitor
- Fail and no cargo: Flow does not meet the condition and there is a gap in the short stretch around the monitor

The “condition” in the table means the condition and target flow you entered.

The “Speaker alarm” sounds at the monitor and needs power. The “Global alarm” appears in the alert list on screen, and you can see it from other planets too. When you choose it, an extra icon slot appears. Click it to pick an icon, and the list groups alerts by icon.

A newly placed monitor waits for one full Cycle before it starts judging the flow.

### Do belts, Sorters and Splitters use power?

Conveyor Belts and Splitters use no power and keep running during a blackout. Sorters need power.

Power use per unit:

- Conveyor Belt, Splitter: Working 0 kW, Idle 0 kW
- Sorter Mk.I: Working 18 kW, Idle 9 kW
- Sorter Mk.II: Working 36 kW, Idle 9 kW
- Sorter Mk.III: Working 72 kW, Idle 9 kW
- Pile Sorter: Working 144 kW, Idle 9 kW
- Automatic Piler: Working 144 kW, Idle 9 kW
- Traffic Monitor: Working 36 kW

A Sorter only counts as working while it moves items. While it waits for items or cannot unload, it is idle. A Traffic Monitor on a belt always counts as 36 kW. One Sorter uses little, but hundreds of them in a big factory add up.

### Can a piler stack to 4?

Key number: 1 → 2 → 4

A piler has a high end and a low end. Cargo goes in at the low end and out at the high end, and it stacks each piece onto the one in front: two single items become one 2-high piece, two 2-high pieces become one 4-high piece. The cap is 4, and the rest stays on the second piece: 2 high plus 3 high comes out as 4 high plus 1.

The second piece has to follow right behind the first, nose to tail. On a full belt of one item everything stacks; on a belt with gaps, only pieces that touch each other do. It merges two at a time, so a full belt of single items comes out 2 high, with gaps between pieces; a second piler right after it does almost nothing. Leave one straight belt cell before and after a piler, and do not put it on a raised belt.

The piler itself has no tiers; the 4-high cap is fixed in the code, and the Station Integrated Logistics research only affects output from logistics stations and Advanced Mining Machines. Without power, cargo passes through unstacked; with too little power, some of it does.

### How do I unstack cargo back to single items?

Key number: 4 → 2 + 2

Run an Automatic Piler backwards: cargo goes in at the high end and out at the low end, and it splits instead of stacks. Both ends need a belt, one in and one out.

One piler splits one piece of cargo into two, halving the stack: 4 high becomes 2 + 2, 3 high becomes 2 + 1, 2 high becomes 1 + 1, and single items pass through. Proliferator points are shared out too, none are lost.

One piler halves at most, so to take 4-high cargo all the way down to single items, chain two.

Like stacking, it needs power: without power, cargo passes through whole; with too little power, some of it does. Splitting doubles the pieces of cargo, so with the same belt tier in and out, only half of a full stacked belt gets through and the input backs up.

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

Speed tables usually list 600, 300 and 150 (length 1, 2 and 3). The real rates are much higher, and depend on your Pile Sorter Upgrade level.

Up to level 5 it still makes round trips, so longer is slower. From a machine onto a Mk.III belt, about this many per minute:

- None: Length 1 800, Length 2 480, Length 3 343
- Level 1: Length 1 1,029, Length 2 554, Length 3 379
- Level 3: Length 1 1,350, Length 2 771, Length 3 540
- Level 5: Length 1 1,600, Length 2 960, Length 3 686

From level 6 (the last) it stops making round trips: as soon as one end picks up, the other end puts down, so length no longer matters. The top speed is 120 per second, 7,200 per minute, exactly one full Mk.III belt stacked 4 high. The game calls it picking up and unloading at the same time.

Below level 6, taking from a full Mk.III belt into a machine (unstacked cargo): about 900 to 1,000 per minute at length 1 and 360 to 550 at length 3. At level 6 length makes no difference, and it can take everything the belt brings. Multiply by the stack height when the cargo is stacked. When that item is sparse on the belt, picking is much slower.

### Can one Pile Sorter work as a piler?

Key number: level 6

Yes, ideally with Pile Sorter Upgrade at level 6. Levels 1 to 5 also stack, just not as high, and need a sorter of length 1. Without the research it does not stack. Put both ends of the Pile Sorter on the same belt, facing backwards: it takes from downstream and puts back upstream.

Why it works: when it puts cargo on a belt, it tops up nearby cargo of the same item to 4 high. What it takes downstream goes back upstream onto passing cargo; once its hand is full it stops taking, and everything that passes is 4 high.

At level 6, on any belt and at lengths 1 to 3, everything comes out 4 high, as much as goes in, without jamming; when first placed it swallows a dozen or so items, leaving a short gap downstream. At level 5 it still makes round trips, and on a Mk.III belt only part of the cargo reaches 4 high. Facing forwards (take upstream, put downstream) hardly stacks.

Compared with an Automatic Piler, which at most doubles the stack and leaves some cargo unstacked on a belt with gaps: from level 6 one backwards Pile Sorter reaches 4 high on its own, even on a sparse belt.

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
