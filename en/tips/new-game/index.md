# Dyson Sphere Program: new game settings and your home system

Choose resource and Dark Fog settings, explore your home system and find ore. Then see how to finish with ordinary materials and which steps each rare resource can save.

Web page: https://dspbp.com/en/tips/new-game/

## New game

### What does the resource multiplier change?

The resource multiplier changes how much ore each vein holds. It also changes the Metadata multiplier and how many ordinary items the Dark Fog drops. Stars, planets and which ores appear stay the same.

The farther a system is from the birth star, the more ore it has: beyond 16 ly about 2.7 times the birth system, beyond 32 ly about 7 times.

At 0.1x (very scarce), Gas Giant output is multiplied by another 0.8.

### How should a new player set Dark Fog?

Do not want a war: turn off Enemy Forces. Want to fight them yourself but not be attacked: set Aggressiveness to Passive.

Want to fight but afraid of it being hard: Aggressiveness Torpid, Initial Level 0, Initial Growth 50%, Initial Occupation 50%, Growth Speed 50%, all three factors 50%. Difficulty is about 0.31 (the default is 1).

The lower the difficulty, the less the Metadata multiplier gains. Maxing out the difficulty adds another 100%.

### What is in the birth system?

The birth star is always a G-type star.

There is one Gas Giant or Ice Giant, and the birth planet is its moon.

The starting planet has no silicon or titanium veins. The big rocks on the ground sometimes give a little Titanium Ore and Silicon Ore. The small fragments only give Stone.

Machines can collect at most two rare resources in the birth system. About 60% of seeds have Fire Ice, mostly on an Ice Giant. Only about 15% have Fire Ice veins on the ground. [Veins and Ice Giants are collected differently](https://dspbp.com/en/tips/new-game/#solid-vs-orbital-ice). Fewer than 1% of seeds have Stalagmite Crystal.

### What do the Dark Fog settings mean?

Enemy Forces is on by default in a new game. Turn it off and there is no Dark Fog. Once the game starts you cannot change the settings, except Aggressiveness, which you can change with the Dark Fog Communicator by spending Metadata.

Aggressiveness has six levels. Dummy never attacks. Passive only fights back when you hit it. Torpid, Normal, Sharp and Rampage attack on their own: the higher the level, the faster the threat fills and the more often they come.

Initial Level sets the starting level of hives and bases (0–10). Initial Growth sets how far hives have developed. Initial Occupation affects how many systems start with hives. Max Density affects both the hive limit per system and the chance of starting with a hive.

Growth Speed: how fast hives build and spread. Power Threat Factor and Combat Threat Factor: how much threat you add by using power and by fighting. Combat Experience Factor: how fast they gain experience when hit.

### How do I keep the Dark Fog but start with no hives in my home system?

Leave Enemy Forces on and set Initial Occupation to its lowest setting, 1%. Only black hole systems start with Space Hives. Your home system starts with no hives or Planetary Bases.

To start with a hive in space but no base on your home planet, leave Initial Occupation at 100% and set Initial Growth to 0%. The hive starts without a Relay Station deployed to your planet.

Bases can appear later in either case. A [Seed](https://dspbp.com/en/tips/new-game/#df-spread) can establish a hive in an empty system, and hives can send Relay Stations to build bases on planets.

### At 50% Initial Occupation, what are the odds of a hive in my home system?

About three in ten at the default Max Density of 1×. Raise Max Density to 2× and keep Initial Occupation at 50%, and your home system is guaranteed a hive.

Chance of starting with a Space Hive in your home system

- 1×: 25% occupation 13.9%, 50% occupation 29.3%
- 1.5×: 25% occupation 21.6%, 50% occupation 64.6%
- 2×: 25% occupation 29.4%, 50% occupation 100%
- 2.5×: 25% occupation 64.6%, 50% occupation 100%
- 3×: 25% occupation 100%, 50% occupation 100%

We simulated the same 100,000 home systems at each setting. At 75% Initial Occupation or higher, your home system always starts with at least one hive at any density.

### Why are some systems empty at 100% Initial Occupation? How fast does the Dark Fog spread?

100% is the default setting. The game rolls for hives in each system separately, and some get none. At 1× Max Density, about 35 of 64 systems start with a hive on average.

Systems that start with at least one hive

- 1%: Average systems 1
- 25%: Average systems 10.5
- 50%: Average systems 19.9
- 75%: Average systems 28.5
- 100%: Average systems 34.6
- 150%: Average systems 41.8
- 200%: Average systems 49.1

We simulated the same 1,000 clusters at each setting, with 64 stars and 1× Max Density. Even at 200%, some systems can start empty.

The Dark Fog sends [Seeds](https://dspbp.com/en/tips/dark-fog/#df-tinder) to establish hives in other systems. At a cruising speed of 1,200 m/s, a Seed covers 1 ly in 33 min 20 s. Cruising alone takes about 1 hr 40 min for 3 ly or 3 hr 20 min for 6 ly.

There is no fixed time for an empty system to get a hive. Once a Seed is built and fully stocked with matter and energy, it gets a chance to pick a destination every 30 minutes. With no Seeds in flight in the cluster, each ready Seed has a 6.25% chance per attempt. It may skip the nearest system.

The more Seeds in flight, the less likely another one is to leave. At default Growth Speed, one Seed in flight brings the chance down to about 4.38% per attempt. Lowering Growth Speed slows Seed production but leaves cruising speed unchanged.

### Which Dark Fog setting is hardest?

Key number: 1 ~ 10

Difficulty is 1 by default and 10 with everything maxed.

Max out just one setting: Initial Level 10 or Combat Experience Factor 1000% is hardest, both 1.5. Next are Rampage, Power Threat Factor 1000% and Combat Threat Factor 1000%, all 1.375. Max Density 3x is 1.36 and Initial Occupation 200% is 1.27.

Aggressiveness and the two threat factors multiply with each other. When they are raised together, Aggressiveness matters most: with everything maxed, dropping only Rampage back to Normal takes difficulty from 10 to 7.

A warning pops up when difficulty goes above 6, or above 4.5 if Aggressiveness is set to Rampage.

### Should a new game have 32 or 64 stars?

Pick 64 stars for more star systems and more places for Dyson spheres. Pick 32 if you want everything closer together. You can finish the game with either, and both have all seven rare vein types.

Here is the difference:

- Planets: 32 stars about 118, 64 stars about 244
- Black holes / neutron stars: 32 stars 1 each, 64 stars 1 each
- White dwarfs: 32 stars 1, 64 stars 2
- O-type stars: 32 stars usually 1, 64 stars usually 1 to 2
- Nearest O-type star (ly): 32 stars about 16, 64 stars about 19
- Nearest Unipolar Magnet (ly): 32 stars about 14, 64 stars about 19
- Farthest star (ly): 32 stars about 25, 64 stars about 40

The distances and planet counts are typical values. Some seeds differ a lot. Use the [seed finder](https://dspbp.com/en/seed/) to check which seed is good.

### What does each part of the Cluster Address mean?

Press Esc to see the Cluster Address.

Take 12345678-64-Z10-10 as an example:

- 12345678: Cluster Seed. It decides what the star map looks like
- 64: Number of Stars
- A or Z: A means Dark Fog is off, Z means it is on
- Extra E after it: Environmental Hazards are on
- S: Sandbox save. With S, there is no A, Z or E
- Two digits after the letter: Resource Multiplier times 10: 05 is 0.5x, 10 is 1x, 99 is infinite
- Last two digits: Dark Fog difficulty times 10: 10 is difficulty 1. Saves with Dark Fog off and Sandbox saves do not have this part

To let a friend start the same map: in New Game, put the 8 digits into Cluster Seed and pick the same Number of Stars. To get the same ore amounts too, the [resource multiplier](https://dspbp.com/en/tips/new-game/#seed-resource-multiplier) must also match.

For Dark Fog Settings, the address only records the difficulty. Set each option to match by hand.

### What can Sandbox Mode do? Can I turn it off?

In Sandbox Mode you can unlock tech right in the tech tree and teleport to other planets from the starmap. Turn on “Free Item” in the Replicator to get items without materials. Turn up “Fast Build” in Sandbox Tools and buildings are finished as soon as you place them. Both are off by default.

The price: this save cannot get achievements, produces no Metadata and cannot use Metadata.

You cannot turn it off. Once a game is saved with Sandbox Tools, it stays a sandbox save.

You can also turn it on for a normal save: check “Activate Sandbox Tools” when loading. If you only want to try it, do not overwrite your old save. That one stays a normal save.

### What happens with Environmental Hazards on?

Chosen when you start a new game. Off by default. When on, the mecha takes damage from the environment: hitting the ground fast, sitting in water, sulfuric acid or lava, sinking into a gas giant’s clouds, or flying into a star.

Only the speed straight into the ground counts. Below 60 m/s you take no damage, and the starting health survives about 950 m/s. A hard landing also hurts buildings within 16 m.

The Energy Shield uses 8 times as much energy to block environmental damage.

The Metadata multiplier goes up, by at most 100%. With 1x resources and default Dark Fog settings, it goes from 200% to 260%.

### What does Vegetation Destruction do?

On by default: when the mecha walks or flies into trees, it knocks them down.

When off, the mecha no longer breaks vegetation, and weapons do only one tenth of the damage to it. It does not change the Metadata multiplier.

### Can I turn on Dark Fog in an old save?

No. Dark Fog on or off is decided when you start a new save. To fight it, you have to start a new game.

- Cluster Seed, Number of Stars: Cannot change
- Resource Multiplier: Cannot change
- Dark Fog on or off, Initial Level and so on: Cannot change
- Environmental Hazards, Vegetation Destruction: Cannot change
- Aggressiveness: Can change in saves with Dark Fog on: spend Metadata through the Dark Fog Communicator
- Sandbox Tools: Can be turned on when you load. [Once you save with them, you cannot turn them off](https://dspbp.com/en/tips/new-game/#sandbox-mode)
- How many goal hints: Can change: [pick again in game or when loading](https://dspbp.com/en/tips/new-game/#hints-off)

To replay the same star map with Dark Fog, enter the same seed and Number of Stars as before. Turning on Dark Fog makes it a different Cluster Address. The Metadata your old save built up can be used in the new one to [buy tech](https://dspbp.com/en/tips/achievements/#metadata).

### What do I start with? What is in the capsule?

You start with an empty Inventory of 40 slots. The mecha’s Core Energy is full (120 MJ), and you have 3 Construction Drones.

Dismantle the capsule you landed in and you get these:

- Hydrogen Fuel Rod: Count 3
- Iron Ingot: Count 10
- Magnet: Count 10
- Copper Ingot: Count 10

While the capsule is there, you cannot place buildings right next to it.

If you want the “Memento!” achievement, do not dismantle it. Keep it until you finish the game.

### How do I turn goals and the advisor off or on?

Goal hints and the advisor voice are two separate switches. You can change goal hints in game, but not in the “Settings” menu. Move your mouse over the goal panel on the left side of the screen and two buttons appear:

- Gear: Pick a goal hint level again. To turn hints off, pick “Skilled Explorer”.
- Double arrow: Collapses the panel. Use it when the panel is just in your way for now.

If the panel is gone (for example, you picked “Skilled Explorer”), press Esc and click “Save Game” to make a save. Then open “Load Game”, select the save you just made, open the “Game Goals” dropdown, pick a level and click “Load game”.

Who each of the three levels suits:

- Detailed Hints: You often do not know what to do next
- Key Point: You only want a hint at the big steps
- Skilled Explorer: You want no goal hints

Advisor voice: open “Settings” and turn “Advisor tutorial tips” off or on.

To reread tutorials, press G (default) to open the Guidebook.

### What do I get from breaking rocks?

All rocks on the birth planet give Stone. Big rocks may also give Titanium Ore or Silicon Ore.

The birth planet has no titanium or silicon veins. For titanium, look for Bluegrey Stone. It is the biggest kind and always gives Titanium Ore.

What one rock on the birth planet gives:

- Bluegrey Stone: Always gives 12 Stone, 20 Titanium Ore, May give 10 Coal (10%), 5 Kimberlite Ore (6%)
- Domed Greenstone: Always gives 12 Stone, May give 12 Titanium Ore (27%), 8 Silicon Ore (20%), 5 Kimberlite Ore (2%)
- Twin-peaked Greenstone: Always gives 10 Stone, May give 10 Titanium Ore (25%), 6 Silicon Ore (20%), 4 Kimberlite Ore (2%)
- White-veined Stone: Always gives 6 Stone, May give 6 Titanium Ore (15%), 4 Silicon Ore (15%)
- Elongated White-veined Stone: Always gives 5 Stone, May give 5 Titanium Ore (15%), 3 Silicon Ore (15%)
- Small rubble on the ground: Always gives 1 to 2 Stone, May give Nothing

Big rocks come in different sizes, so you may get a bit more or less than the table says.

Drops are fixed when the game starts. Reload and break the same rock again and you get the same result.

### What do trees give on the birth planet?

Mostly Log and Plant Fuel, and your mecha can burn both. Some trees may also drop Organic Crystal, Carbon Nanotube, Coal or Crude Oil.

What one tree gives:

- Greenleaf Elm: Always gives 17 Log, 25 Plant Fuel, May give 6 Organic Crystal (10%), 6 Carbon Nanotube (2%)
- Yellowleaf Elm: Always gives 10 Log, 15 Plant Fuel, May give 5 Organic Crystal (25%)
- Twin-trunk Elm: Always gives 12 Log, 18 Plant Fuel, May give 5 Organic Crystal (10%)
- Broadleaf Privet: Always gives 10 Plant Fuel, May give Nothing
- Narrowleaf Agave: Always gives 6 Plant Fuel, May give Nothing
- Dead Elm: Always gives 9 Log, May give 4 Coal (10%), 2 Crude Oil (5%)

Trees come in different sizes, so you may get a bit more or less than the table says. For Organic Crystal, go for Yellowleaf Elm.

### Why does the star map show Fire Ice when I can’t find a vein?

Ice Giants also supply Fire Ice. Upgrade Cosmic Exploration to level 2 and check the planets in your home system on the star map.

If the star map lists Fire Ice veins, place a Mining Machine on a vein. If it lists Fire Ice as a product of an Ice Giant, use the mecha or an Orbital Collector.

For a first batch, approach the Ice Giant and wait for the mecha to switch from sailing to flying. Click “Manual Collecting Resources on Gas Giant”. Both Fire Ice and Hydrogen go into your inventory.

For automatic collection, research Gas Giants Exploitation and place an Orbital Collector on the Ice Giant’s equator. Each collector costs an entire Interstellar Logistics Station to build.

Power another Interstellar Logistics Station at home and add a vessel. Set Fire Ice to Remote Receiver and make sure the station includes Orbital Collectors.

With 2 Fire Ice you get 2 Graphene and 1 Hydrogen. Keep the Hydrogen moving out. Without Fire Ice, use 3 Energetic Graphite and 1 Sulfuric Acid to make the same 2 Graphene.

### Where are Unipolar Magnets?

Key number: ~20 ly

Only in systems with a Neutron Star or Black Hole: their rocky planets always have one.

A 64-star cluster has 1 Neutron Star and 1 Black Hole. The nearest Unipolar Magnet is usually about 20 ly away, and 80% are within 10 to 32 ly.

A 32-star cluster is closer, usually about 14 ly.

The [Seed Finder](https://dspbp.com/en/seed/) shows the nearest one directly.

Neutron Star and Black Hole systems have only 1 rocky planet.

### How far are O-type stars and Black Holes?

Key number: 19 / 25 ly

64-star cluster: 1 Black Hole, 1 Neutron Star, 2 White Dwarfs, 1 to 3 Giants. At least 1 O-type star, mostly 1 to 2. About half of clusters have a Blue Giant.

From the birth star: the nearest O-type star is usually about 19 ly away, White Dwarfs about the same, Black Holes and Neutron Stars usually about 25 ly.

The nearest star to the birth star is always 2 to 3.2 ly away.

The distances come from 3,000 seeds. Some seeds are much closer or much farther.

### Which stars have more rare resources?

The chance of rare resources depends on star type: highest at Red Dwarfs (M-type), Giants, White Dwarfs, Neutron Stars and Black Holes; O-type next; G, F and B lowest.

The rocky planets of a White Dwarf always have Kimberlite Ore, Fractal Silicon and Grating Crystal.

Organic Crystal is always on Tropicana, Sakura Ocean, Crimsonis, Prairiea, Savanna and Pandora Swamp planets, and sometimes on Onyxtopia. Look at ordinary stars. There is none near White Dwarfs, Neutron Stars or Black Holes.

### How do I finish in my home system with no rare resources?

You can finish with enough ordinary ore. Make blue matrices from Magnetic Coils and Circuit Boards. Combine Hydrogen from oil refining with Energetic Graphite for red matrices. Store Refined Oil for Plastic, Organic Crystals and Sulfuric Acid. If either product backs up, the refinery stops.

Upgrade Cosmic Exploration to level 2. Open the star map and look for Titanium Veins and Silicon Veins in your home system. Visit a planet with titanium first. For small amounts of silicon, smelt 10 Stone into 1 Silicon Ore.

For yellow matrices, [bring back Titanium Ingots yourself](https://dspbp.com/en/tips/upgrades/#yellow-before-stations). Research Polymer Chemical Engineering. Make Organic Crystals from Plastic, Refined Oil and Water in a Chemical Plant. Research High-Strength Crystal, then add Titanium Ingots to make Titanium Crystals. Combine these with Diamonds smelted from Energetic Graphite.

For purple matrices, make Sulfuric Acid from Refined Oil, Stone and Water. Add Energetic Graphite to make Graphene. Combine Graphene with Titanium Ingots for Carbon Nanotubes. Smelt High-purity Silicon into Crystal Silicon. Combine both parts with Plastic to make [Particle Broadband](https://dspbp.com/en/tips/recipes/#purple-no-rare), then add Processors.

Green matrices take Graviton Lenses and Quantum Chips. Make Particle Containers from Electromagnetic Turbines, Copper Ingots and Graphene. Feed the containers, Iron Ingots and Deuterium into a Miniature Particle Collider. Combine the resulting Strange Matter with Diamonds to make Graviton Lenses.

Turn some Hydrogen from oil refining into Deuterium in a collider. Use the rest with Titanium Crystals and Graphene to make Casimir Crystals. Add Titanium Glass to make Plane Filters, then combine those with Processors to make Quantum Chips.

For white matrices, make Photon Combiners from Prisms and Circuit Boards, then add Graphene to make Solar Sails. [Launch the sails and collect Critical Photons](https://dspbp.com/en/tips/upgrades/#swarm-finish) in your home system. Use a collider to make Antimatter and combine it with all five colored matrices. Research “Mission Completed !” to finish.

If Critical Photons come in slowly, [check the swarm’s power](https://dspbp.com/en/tips/dyson/#home-star-white). If ordinary ore runs low, [bring in more from nearby systems](https://dspbp.com/en/tips/upgrades/#early-rare-warp) to keep your existing lines running.

If you have rare resources, check [which steps you can skip at each stage](https://dspbp.com/en/tips/new-game/#beginner-seed) and switch just the line that is short of materials.

### What does each rare resource save on the way to white science?

Follow the [ordinary route](https://dspbp.com/en/tips/new-game/#home-only-finish) for blue, red and your first yellow matrices. If your home system has Fire Ice or Stalagmite Crystal, you can use them for purple science. Once you reach purple science, [import other rare resources](https://dspbp.com/en/tips/upgrades/#early-rare-warp) to ease the shortage that is holding you up.

Standard and rare recipes in research order, without Proliferator.

Yellow matrices · Titanium Crystals and Diamonds:
- Organic Crystal: Standard route Make Plastic, then combine it with Refined Oil and Water to make Organic Crystals, With this resource Mine the crystals directly. Each yellow matrix saves 5 Refined Oil and 2 Energetic Graphite. The Titanium Crystal still needs 3 Titanium Ingots
- Kimberlite Ore: Standard route Smelt Coal into Energetic Graphite, then smelt that into Diamonds, With this resource Smelt 1 Kimberlite Ore directly into 2 Diamonds, enough for 2 yellow matrices. This also saves Coal when making Graviton Lenses

Purple matrices · Particle Broadband and Processors:
- Sulfuric acid ocean: Standard route Make Sulfuric Acid from Refined Oil, Stone and Water, then use it for Graphene, With this resource Draw acid with a Water Pump and skip the Chemical Plants that make acid. The same pumps can supply your Titanium Alloy line
- Fire Ice: Standard route Use 3 Energetic Graphite and 1 Sulfuric Acid to make 2 Graphene, With this resource Use 2 Fire Ice for the same 2 Graphene and skip Sulfuric Acid. You also get 1 Hydrogen. Keep it moving out
- Stalagmite Crystal: Standard route Each purple matrix needs 2 Carbon Nanotubes made from 3 Graphene and 1 Titanium Ingot, With this resource Feed 6 Stalagmite Crystals directly into a Chemical Plant for those 2 Carbon Nanotubes. You can skip Graphene entirely on this line
- Fractal Silicon: Standard route For each purple matrix, smelt 2 High-purity Silicon into 2 Crystal Silicon, With this resource Make 2 Crystal Silicon from 1 Fractal Silicon in an Assembling Machine. You save 2 High-purity Silicon, but still need some for Processors

2 green matrices need 1 Graviton Lens and 1 Quantum Chip:
- Unipolar Magnet: Standard route For the lens, make 2 Particle Containers from Electromagnetic Turbines, Copper Ingots and Graphene, With this resource Use 20 Unipolar Magnets and 4 Copper Ingots. This saves 4 Electromagnetic Turbines and 4 Graphene
- Grating Crystal: Standard route For the chip, use 2 Titanium Crystals to make 2 Casimir Crystals, With this resource Substitute 16 Grating Crystals for the Titanium Crystals. This saves 2 Organic Crystals and 6 Titanium Ingots. Graphene and Hydrogen usage stays the same

White matrices · Solar Sails for Critical Photons:
- Grating Crystal: Standard route For 2 Solar Sails, make 2 Prisms from 3 Glass, then add a Circuit Board to make a Photon Combiner, With this resource Use 1 Grating Crystal in place of the 2 Prisms. Skip both Glass smelting and Prism assembly. You still need the Circuit Board and Graphene

Change just the step that is holding you up. For instance, if you have Stalagmite Crystal for Carbon Nanotubes, you can skip the search for Fire Ice or a sulfuric acid ocean for that line.

The final white matrix recipe still takes all five colored matrices and Antimatter.
