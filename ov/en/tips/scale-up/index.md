# Dyson Sphere Program mass production: balancing, building fast

How to balance a line, how to read the Statistics Panel, how to go from hand-built to mass production, and how to build faster.

Web page: https://dspbp.com/en/tips/scale-up/

## Balancing and scaling up

### How do I go from hand-built to mass production?

1. Hand-build a small working line first, and unlock the techs you need.

2. Balance it in the calculator and decide how much you want per minute.

3. Turn it into a blueprint and paste it many times. Mass Construction level 1 unlocks blueprints, and the [blueprint generator](https://dspbp.com/en/) can lay out a whole line for you.

4. Collect and send items through logistics stations. Move goods from other planets with Interstellar Logistics Stations and Logistics Vessels.

5. Grow power with it: replace wind and thermal power with solar and fusion, and build a Dyson sphere later.

6. Research [construction upgrades](https://dspbp.com/en/tips/scale-up/#build-faster) to build lines faster.

### What is balancing and how do I calculate it?

Balancing means each step feeds the next one exactly: nothing stalls for lack of input, and nothing backs up and blocks.

First decide how much you want per minute at the end, then work backwards to see how many machines each step needs. If there is a remainder, add one more machine.

Example: for 60 Electromagnetic Matrices per minute, work back to how many assemblers, how many smelters, and how much iron and copper ore per minute. The [production calculator](https://dspbp.com/en/calc/) does the whole line in one go.

The extra machine will idle a bit. That is fine. Send any surplus to a storage or a logistics station to keep.

### How do I use the Statistics Panel to see what is short?

Key number: P

Press P to open the Statistics Panel and go to the Production tab. Each item has a row with a Production Rate and a Consumption Rate.

From 1 minute up to 100 hours, the numbers are the average per minute over that span. Only Total shows the overall count.

If production plus imports is below consumption, that item is short. Sort by Consumption Descending and compare from the top down.

Each row has buttons for Raw Material Statistics and Product Statistics. Raw materials keeps only its direct ingredients in the list, one step up; if it has several recipes, the ingredients of all of them are listed. Products works the same way downward. Click again to clear.

Each row also shows how many of that item you have right now: in boxes, stations, on belts and inside machines, plus your inventory when you are inside the chosen area. Hover to see where.

Reference Rate is worked out from the buildings you have at full speed. Machines not on a power grid are left out, and a power shortage does not lower it.

Proliferator: once a machine has used sprayed input, it counts as sprayed from then on, at the best proliferator you have unlocked; speedup or extra products follows the current setting.

If the real rate is far below the Reference Rate, machines are waiting for input, their output is blocked, power is short, or the Reference Rate counts more proliferator than you use.

The stock count and Reference Rate are worked out when you open the panel or change the area, and then stay put. Left-click the refresh button next to them to work them out again, right-click to keep them live.

At the top you can pick the area: the entire star cluster, the local planet, or any one star system or planet.

Import Rate and Export Rate are what Logistics Vessels unload and load there. For a star system only ships from other systems count; for the entire star cluster both are 0.

### Which planet makes or uses an item?

Press P (default) to open the Statistics Panel. On the “Production” tab, find the item and hover over its “Reference Rate” numbers. To see who makes it, hover over the production number. To see who uses it, hover over the consumption number.

The popup lists buildings by type: which building makes or uses it, how many there are, and how much per minute.

Then move your mouse onto one building type’s row. It goes on to list which planets those buildings are on, with each planet’s share. More than 8 planets means you have to page through.

To search every planet, first set the range at the top to the entire star cluster. Buildings that are off the power grid or use Proliferator are counted separately in the popup.

### How do I open the Dashboard and add charts?

Press Shift+P (default) to open it. It starts empty. You add things to it from the panels around the game.

Open the panel of the thing you want to watch (not the Dashboard). It has a small button with no text:

- Popup Menu: Click it and choose “Add … to Dashboard”.

Where you can add charts from:

- An item’s row on the “Production” tab of the Statistics Panel: Its production and consumption, or stock
- Power, research and Dyson Sphere tabs of the Statistics Panel: Power, research progress, Dyson Sphere
- Panel of an Assembler, Depot or other building: That one facility
- Mining Machine panel: The vein it is mining
- Planet panel on the star map: That planet’s resources and logistics

After you add one, the Dashboard opens right away by default. If you do not want the interruption, turn off “Auto open Dashboard after adding it” in the same menu.

Hold the left button to drag charts into place. Hover over a chart and a menu button appears, where you can change size and style, lock the position or close it.

### How do I limit how much a Depot stores?

Open the Depot and drag the storage limit slider in the panel down, so only a few slots are open to automatic input. For example, with 2 slots open, at most 200 Iron Ingots are stored automatically. Once full, the Depot takes no more.

Depot Mk.I has 30 slots and Depot Mk.II has 60. In a stack of Depots, set each level separately.

Items a Distributor takes back from the mecha ignore this limit. See [this entry](https://dspbp.com/en/tips/stations/#storage-limit-delivery).

### How do I build faster?

“Communication Control”: more Construction Drones. One drone builds 2 things per trip from level 3, and 4 from level 6.

“Drone Engine”: drones fly faster.

Drones use core energy on every leg. Upgrade “Energy Circuit” and “Mecha Core” so they can fly longer. The mecha sends no new drones while it is flying faster than 20 m/s.

“Mass Construction”: level 1 unlocks blueprints. Later levels let one blueprint hold more buildings. Level 5 has no building limit, and level 6 has no foundation limit.

You can paste a blueprint even if you lack some buildings. Once they are in your inventory, they are supplied to ghosts within 80 m of the mecha automatically.

A Battlefield Analysis Base builds too. It uses the buildings in its own storage and its own drones to build nearby ghosts and repair damaged buildings. After you research Auto Reconstruction Marking, it also rebuilds destroyed ones.

### Can I set many machines to one recipe?

Yes, without opening each one. Set up one machine, point at it and press the comma key (,) to copy its settings. Then point at other machines and press the period key (.) to paste, one press per machine. The copy button in the panel works too.

For machines you have not placed yet, it is even easier. Shift-click a set-up machine and you hold the same building, with its recipe and Sorters. Lay the belts first, then place it. A Sorter whose other end has nothing to connect to will not appear.

You need to be fairly close to copy or paste. The keys do nothing from too far away. A recipe only pastes onto the same kind of machine. For example, all tiers of Assemblers can paste to each other. Sorter filters copy the same way. When you replace a recipe, the items inside the machine are returned to you.

### How do I copy a finished production line to another spot?

Use a blueprint. Research “Mass Construction” level 1 first. Then press Ctrl+C (or click “Create Blueprint” on the build bar), left click once to start the box, move to the opposite corner and click again.

Press Enter to go straight to paste mode, then click where you want it. Machine recipes and Sorter filters come along, so you don’t set them again. To reuse it later, save it to the Blueprint Library.

Box selection has no distance limit. How many buildings one blueprint can hold depends on your “Mass Construction” level. Level 1 allows 150. See [the cap at each level](https://dspbp.com/en/tips/scale-up/#drone-upgrades).

### How do I upgrade a whole area of low-tier buildings straight to the top tier?

Press U for Upgrade Mode, pick box select (F2), then hold the left button and sweep over them. They upgrade together. By default it goes up one tier.

To go up several tiers at once, press the Up arrow key before you sweep. One press means two tiers, two presses mean three.

Anything that would pass the top tier stops there. Sorters and Assemblers have a 4th tier (Pile Sorter, Re-composing Assembler). To take a level 1 building only to level 3, press once.

The setting is remembered, so check it the next time you enter Upgrade Mode. From the default, one press of the Down arrow key turns it into downgrading.

New buildings come only from your inventory. Items in the Logistics List don’t count. If your inventory lacks the target tier, the building stays as it is. The old one comes back to you. You can’t upgrade anything more than 80 m from the mecha.

### How do I dismantle a large area at once?

Press X for Dismantle Mode, pick box select (F2), then hold the left button and sweep over it. Press + and - to resize the box.

To remove only some things, uncheck the rest in the dismantle panel. For Sorters only, uncheck “Facilities” and “Belts”. It doesn’t work the other way: removing a machine always removes its Sorters too.

To remove just a long run of Belt, use single select (F1) and hold Shift while you click. The whole connected segment goes.

With default settings, box select skips logistics stations and Advanced Mining Machines. Click those one by one. If your inventory can’t hold what is inside a Depot or Storage Tank, box select stops there, so free up space first. You can’t dismantle anything more than 80 m from the mecha.

### How many Construction Drones can I have, and how fast are they?

Key number: 258 drones

How many Construction Drones you have depends on “Communication Control”:

- Start: Drones 3
- Level 1: Drones 4
- Level 2: Drones 6
- Level 4: Drones 9
- Level 5: Drones 12

Levels 3 and 6 add no drones; they add things built per trip. From level 7 each level adds 3, up to level 88 with 258 drones.

Things built per trip: 1 at the start, 2 at Communication Control level 3, 4 at level 6.

“Drone Engine”: 6 m/s at the start, 18 m/s at level 5, then each level adds 3 m/s, up to level 24 with 75 m/s.

A drone uses 9 kJ of core energy per meter flown.

How much one blueprint can hold depends on “Mass Construction”:

- Level 1: Buildings 150, Foundations 1,200
- Level 2: Buildings 300, Foundations 2,400
- Level 3: Buildings 900, Foundations 7,200
- Level 4: Buildings 3,600, Foundations 28,800
- Level 5: Buildings no limit, Foundations 45,000
- Level 6: Buildings no limit, Foundations no limit

### What are the green and blue numbers on screen?

Green is the frame rate. It decides how smooth things look. Blue is the logic tick rate. It decides how fast time passes in the game.

Blue is normally 60 (unless you changed the [simulation speed](https://dspbp.com/en/tips/scale-up/#sim-speed) in deep space). If it drops to 30, the whole game runs at half speed. In the same real minute, factories make half as much, and vessels and research get half as far.

Press Shift+F12 (default) to show or hide them. Even when off, they appear on their own if green drops below 20 and blue drops below 54 at the same time.

Move your mouse over the two numbers and a gear button appears next to them:

- FPS Balance: Click it to get a green slider and a blue slider. When frames drop, make the green slider longer for a smoother picture, or make the blue slider longer for a faster factory. This only divides your computer’s power between the two. It does not make your computer faster.

To find out what is slowing things down, see [the performance test](https://dspbp.com/en/tips/scale-up/#perf-panel).

### My big factory lags. How do I find the cause?

Press P (default) to open the Statistics Panel and click the “Performance” tab. The CPU column lists where each frame’s time goes. The percentage after each is its share of the total.

First look at “Up to … UPS” at the top. Above 60 means the processor can still handle more. Below 60 means the game will slow down.

Then see which entry takes the most:

- Sorters: Too many Sorters
- Conveyor Belts: Belts too long or too many
- Factory Facilities: Too many Assemblers, smelters, Matrix Labs, Mining Machines and so on
- Logistics Transport: Too many drones and vessels
- Power System: Too many buildings generating and using power
- Dyson Sphere: Dyson Sphere and Dyson Swarm
- Update: The graphics side, not factory calculation

The “GPU” column lists which things on screen are most numerous. It counts only once, when you open the panel. To keep it updating, click “Real-time” in that column. Leaving it on can be heavy on the processor. It stops by itself when you close the Statistics Panel.

The “Saving Test” on the page really saves the game, and overwrites the save used by “Resume from where you left”.

### Should I change the logic thread count?

Usually not. Leave “Logic Frame Thread Count” on “Default”. Default is the number the game recommends based on your processor.

The recommended thread count is written next to the slider. If you changed it before and want to go back, drag the slider all the way left to “Default”.

“Single thread” uses only one thread for the factory, so the other cores of your processor go unused.

A warning may appear below: busy waiting consumes excessive CPU resources. Busy waiting means processor cores keep running while they have nothing to do. If you see this warning, open the advanced settings and choose “Auto”. It replaces busy waiting with another way of waiting.

### Can I speed up the game to wait less?

Yes, but only in deep space, far from every star. Once you are more than 1.5 ly from every star, you are in outer space. You usually need to warp out there.

Press Shift+F12 (default) to show the frame rate display. “Simulation Speed” and plus and minus buttons appear on screen. The mouse is locked while flying, so press Tab (default) first to free it. The minimum is 0.1x, and the usual maximum is 4x. At 4x the plus button turns gray. Hold the backslash key (\) and click it to add 0.5 per click, up to 8x.

This speeds up the whole game. Factories on every planet, research and vessels all speed up together. If your computer cannot keep up, the real speed is lower than what you set.

Fly back near any star and the speed returns to 1x by itself.
