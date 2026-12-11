# Dyson Sphere Program mass production: balancing, building fast

How to balance a line, how to read the Statistics Panel, how to go from hand-built to mass production, and how to build faster.

Web page: https://dspbp.com/en/tips/scale-up/

## Balancing and scaling up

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

### How do I go from hand-built to mass production?

1. Hand-build a small working line first, and unlock the techs you need.

2. Balance it in the calculator and decide how much you want per minute.

3. Turn it into a blueprint and paste it many times. Mass Construction level 1 unlocks blueprints, and the [blueprint generator](https://dspbp.com/en/) can lay out a whole line for you.

4. Collect and send items through logistics stations. Move goods from other planets with Interstellar Logistics Stations and Logistics Vessels.

5. Grow power with it: replace wind and thermal power with solar and fusion, and build a Dyson sphere later.

6. Research the build techs so you can build faster (see the next entry).

### How do I build faster?

“Communication Control”: more Construction Drones. From level 3, one drone can build up to 4 things in one trip.

“Drone Engine”: drones fly faster.

Drones use core energy on every leg. Upgrade “Energy Circuit” and “Mecha Core” so they can fly longer. The mecha sends no new drones while it is flying.

“Mass Construction”: level 1 unlocks blueprints. Later levels let one blueprint hold more buildings. Level 5 has no building limit, and level 6 has no foundation limit.

You can paste a blueprint even if you lack some buildings. Once they are in your inventory, they are supplied to ghosts within 80 m of the mecha automatically.

A Battlefield Analysis Base builds too. It uses the buildings in its own storage and its own drones to build nearby ghosts and repair damaged buildings. After you research Auto Reconstruction Marking, it also rebuilds destroyed ones.

### How many Construction Drones can I have, and how fast are they?

Key number: 258 drones

“Communication Control”: 3 drones at the start. Levels 1, 2, 4 and 5 add 1, 2, 3 and 3 drones, so 12 at level 5. From level 7 each level adds 3, up to level 88 with 258 drones.

Things built per trip: 1 at the start, 2 at Communication Control level 3, 4 at level 6.

“Drone Engine”: 6 m/s at the start, 18 m/s at level 5, then each level adds 3 m/s, up to level 24 with 75 m/s.

A drone uses 9 kJ of core energy per meter flown, and 60 kJ per takeoff.

“Mass Construction” levels 1 to 4: one blueprint holds up to 150, 300, 900 and 3600 buildings, and 1200, 2400, 7200 and 28800 foundations. Level 5 has no building limit (foundations 45000), and level 6 has no foundation limit either.
