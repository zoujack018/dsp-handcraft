# Dyson Sphere Program: new game settings and your home system

Choose resource and Dark Fog settings, explore your home system and find ore. Then see how to finish with ordinary materials and which steps each rare resource can save.

Web page: https://dspbp.com/en/tips/new-game/

## New game

### What does the resource multiplier change?

The resource multiplier only changes how much ore there is. Stars, planets and which ores appear stay the same.

The farther a system is from the birth star, the more ore it has: beyond 16 ly about 2.7 times the birth system, beyond 32 ly about 7 times.

At 0.1x (very scarce), Gas Giant output is multiplied by another 0.8.

### How should a new player set Dark Fog?

Do not want a war: turn off Enemy Forces. Want to fight them yourself but not be attacked: set Aggressiveness to Passive.

Want to fight but afraid of it being hard: Aggressiveness Torpid, Initial Level 0, Initial Occupation 50%, Growth Speed 50%, all three factors 50%. Difficulty is about 0.31 (the default is 1).

The lower the difficulty, the less the Metadata multiplier gains. Maxing out the difficulty adds another 100%.

### What is in the birth system?

The birth star is always a G-type star.

There is one Gas Giant or Ice Giant, and the birth planet is its moon.

The starting planet has no silicon or titanium veins. You can sometimes pick up a little Titanium Ore by gathering rocks.

The only rare resources possible are Fire Ice (about 60% of seeds) and Stalagmite Crystal (about 1%). No other rare resources.

### What do the Dark Fog settings mean?

Enemy Forces is on by default in a new game. Turn it off and there is no Dark Fog. Once the game starts you cannot change the settings, except Aggressiveness, which you can change with the Dark Fog Communicator by spending Metadata.

Aggressiveness has six levels. Dummy never attacks. Passive only fights back when you hit it. Torpid, Normal, Sharp and Rampage attack on their own: the higher the level, the faster the threat fills and the more often they come.

Initial Level sets the starting level of hives and bases (0–10). Initial Growth sets how far hives have developed. Initial Occupation affects how many systems start with hives. Max Density affects both the hive limit per system and the chance of starting with a hive.

Growth Speed: how fast nests build and spread. Power Threat Factor and Combat Threat Factor: how much threat you add by using power and by fighting. Combat Experience Factor: how fast they gain experience when hit.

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

### What happens with Environmental Hazards on?

Chosen when you start a new game. Off by default. When on, the mecha takes damage from the environment: hitting the ground fast, sitting in water, sulfuric acid or lava, sinking into a gas giant’s clouds, or flying into a star.

Only the speed straight into the ground counts. The starting health survives about 1267 m/s. A hard landing also hurts buildings within 16 m.

The Energy Shield uses 8 times as much energy to block environmental damage.

The Metadata multiplier goes up, by at most 100%. With 1x resources and default Dark Fog settings, it goes from 200% to 260%.

### What does Vegetation Destruction do?

On by default: when the mecha walks or flies into trees, it knocks them down.

When off, the mecha no longer breaks vegetation, and weapons do only one tenth of the damage to it. It does not change the Metadata multiplier.

### Which Dark Fog setting is hardest?

Key number: 1 ~ 10

Difficulty is 1 by default and 10 with everything maxed.

Max out just one setting: Initial Level 10 or Combat Experience Factor 1000% is hardest, both 1.5. Next are Rampage, Power Threat Factor 1000% and Combat Threat Factor 1000%, all 1.375. Max Density 3x is 1.36 and Initial Occupation 200% is 1.27.

Aggressiveness and the two threat factors multiply with each other. When they are raised together, Aggressiveness matters most: with everything maxed, dropping only Rampage back to Normal takes difficulty from 10 to 7.

A warning pops up when difficulty goes above 6.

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

A 64-star cluster has 1 Neutron Star and 1 Black Hole. The nearest Unipolar Magnet is usually about 20 ly away, and 90% are within 10 to 32 ly.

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

Organic Crystal only appears on ocean planets, so look at ordinary stars. There is none near White Dwarfs, Neutron Stars or Black Holes.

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
