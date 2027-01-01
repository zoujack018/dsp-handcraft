# DSP Blueprint Generator · 戴森球计划蓝图生成器

**English** · [中文](#中文)

Tell it what you want to make and how much per minute, and it lays out a complete production line for [Dyson Sphere Program](https://store.steampowered.com/app/1366540/Dyson_Sphere_Program/) and gives you a blueprint to paste into the game. The layout follows the way players build by hand: every item rides its own belt, machines stand in rows with belt aisles between them, and every sorter sits right next to the belt and the machine it serves. It is built for the buildings you have actually unlocked, at exactly the rate you asked for.

**Open it: https://dspbp.com/en/** · Production calculator: https://dspbp.com/en/calc/ · Blueprint viewer: https://dspbp.com/en/viewer/ · Seed finder: https://dspbp.com/en/seed/

Free and open source. It runs in your browser: no install, no account, no download.

[![A Processor line, 120/min, in the generator's full view](img/readme/hero-en.webp)](https://dspbp.com/en/)

<sub>Processor 120/min with every building at its best tier and proliferator Mk.III, search effort Polished: 20 buildings in 35×19 cells, checks passed. All screenshots are 2560×1440 in dark mode.</sub>

## How to use it

1. Pick one or more target items and a rate per minute on the left. Or start in the calculator and send a line over.
2. In the bar above the drawing (Tech options), choose what your save has unlocked: belt, sorter, smelter, assembler, chemical plant, lab, proliferator, power (Tesla Tower or Satellite Substation) and logistics (belts in and out, storage, or Planetary / Interstellar Logistics Stations).
3. Click Generate blueprint. Before it starts you see how many buildings the line needs, how long the search should take and how much power it draws.
4. Click Copy blueprint. In the game press Ctrl+V, click Paste Blueprint Code on the blueprint panel and place it. You can also save it in the Blueprint Library. Blueprints need the Mass Construction research.

![The whole page: targets on the left, tech options on top, the drawing with its levels on the right](img/readme/app-en.webp)

## Three ways to lay out a line

**Belted.** A handcrafted line with belts between the factories, found by search. Paste it once and it runs. The drawing shows every level: ground belts, elevated belts and half-level ramps, and you can click a belt or a building to see what it carries. With proliferator on, the spray coaters and the belt that feeds them are part of the blueprint; with logistics stations, the stations and their item slots are set up too. Search effort Standard is the default; Polished takes longer and aims for a wide, screen-shaped layout.

![Gravity Matrix 60/min with the page's default buildings, Polished: 99 buildings in 58×52 cells](img/readme/gravity-en.webp)

**Beltless.** All belts are gathered in one block and sorters reach across to the machines, so even big lines are ready in a few seconds. After pasting, remove the belts and paste again in place. The stations and the intermediate belt block can be dragged to another spot before you copy.

![Beltless: Electromagnetic Turbine 300/min](img/readme/beltless-en.webp)

**One station, one item.** A single logistics station feeds one recipe: every input comes from the station and the product goes back into it, and the factories stand in tidy rows. The amount is counted in belts (1 belt = what one belt carries per minute × the station stack). If one station is not enough you get several copies to stack one above another. Items with more kinds of input than one station holds, such as Universe Matrix, get a station on each side. Full load mode finds the most one station can run.

![One station, one item: Electromagnetic Turbine, 1 belt (7200/min)](img/readme/one-station-en.webp)

## Arrays for launching and power

The Consumption tab in the target picker builds fixed arrays instead of a production line: EM-Rail Ejectors, Vertical Launching Silos, Ray Receivers, a ring of Solar Panels, Energy Exchangers, Fractionators for deuterium, Thermal Power Plants, Mini Fusion Power Plants and Artificial Stars by fuel, and Wind Turbines. They follow the same tech options, logistics and latitude settings.

![EM-Rail Ejector array, 1200 sails/min](img/readme/ejector-en.webp)

## Production calculator

https://dspbp.com/en/calc/ works out the ratios: pick targets and rates, and it lists how many of each building you need, how much raw material and roughly how much power. Change building tiers and proliferator for the whole list or row by row; the proliferator menu compares spray strategies (all extra products, all speedup, fewest buildings, least power). Keep several lines on separate pages.

![The calculator: Universe Matrix 60/min](img/readme/calc-en.webp)

Edit opens the whole production chain as a graph: click an intermediate product to bring it in from elsewhere, and switch rare resources on or off on the right.

![External supply graph for Gravity Matrix 60/min](img/readme/calc-graph-en.webp)

Click rows in the list and press Generate blueprint (or Generate beltless blueprint): the generator opens in a new tab with that line filled in. In the generator, the tool menu (click the name at the top left) takes you back to the calculator and brings the generator's targets along as a new page. Tech options are shared by the whole site, so whatever you change in one place applies everywhere.

## Checked before you copy

Every blueprint is checked independently after it is generated: building collisions, belt connections, sorter reach and power coverage. The bar under the drawing says whether the checks passed. If a layout fails, the page says so and you should not paste it.

A few settings worth knowing:

- **Build latitude.** Equator (the default) fits within 23.4° N/S. High latitude leaves more east-west room and fits anywhere within 64.8° N/S, but not the polar caps. Planet fills the parts of the planet you tick, poles included, and joins them into one blueprint.
- **Holo Beacon.** Blueprints with logistics stations include a Holo Beacon that lists the output, recipes, inputs, buildings and power of the line. You can switch it off.
- **Warper slot.** Each Interstellar Logistics Station can keep one slot for space warpers.
- **Aspect ratio.** Cap how elongated the blueprint may get (4:1, 3:1, 2:1 or your own number), or leave it free.
- The same eight languages as the game: English, Chinese, French, German, Japanese, Korean, Spanish and Russian, plus Traditional Chinese (language menu at the top left). Light and dark theme (follows your system until you pick one).

## Offline copy

Download this repository (Code → Download ZIP), unzip it and open `ov/en/index.html` (the original version). The calculator is `ov/en/calc/index.html`. Nothing needs to be installed.

## Privacy

Layouts are computed in your browser. To learn what needs fixing, the page sends a few anonymous records: whether a generation worked or failed, the settings used and how long it took, script errors, and copies, likes and shares. Opening a page also sends one record: how you got here (the site you came from, by domain only), the page before, whether it is a first visit, which day of visiting this is and how many days since the last one, screen and window size, and a rough processor thread count. No IP address or personal data, and nothing when opened offline.

## Recent changes

- **5.2.1** Switching the tech level no longer turns proliferator off: whatever you picked stays. Low tech no longer swaps belts for a lower tier on its own, so every belt is the tier you chose. The sorter option works as before. Other layouts are unchanged. The note about usage data is now one short sentence on each page.
- **5.2.0** New: the [Dyson Sphere Generator](https://dspbp.com/en/sphere/). It opens on a finished Dyson sphere; press Copy Blueprint and paste it into the game's Dyson sphere panel. There are over 500 patterns: multi-layer, single-layer, narrow bands and solar sail swarms, and the narrow bands need only Dyson Sphere Stress System level 1. The page shows how many rockets and sails each one takes and how much power it makes. You can change the colors, the radius and how fast the layers turn against each other, and add your own words or pictures. In DIY you build one sphere from layers and small pieces of different patterns. The blueprint viewer opens Dyson sphere blueprints too. On Planet, a high-latitude block set to its maximum now makes about 10% more and takes over a fifth less time. A line that cannot be laid out now tries other layouts by itself, so some lines that used to fail come out, after a longer wait. Optimize more no longer swaps a steady blueprint for one whose output goes up and down. Pointing at a step in the production graph lights up where its materials come from. There are fewer notices under the blueprint, and when a line cannot be laid out they say why and what to change. The Share button is gone; links shared earlier still open. January has new decorations on a theme of New Year wishes: a 2027 ice sculpture on the left, and on the right a wishing tree, a telescope, paper cranes or a dandelion, a different one each visit. Click them to see what they do; they go away by themselves on February 1. The anonymous usage records now cover Dyson spheres: which patterns came up, were copied or bookmarked, with their colors and settings, but not the words you type or the pictures you add.
- **5.1.5** On a slow connection the faster Rust engine is no longer lost for the whole visit. If it takes more than a minute to download, blueprints use the older engine only until it arrives, then the next one switches over; before, you had to refresh the page. The engine now downloads ahead of the parts few people need, and is not downloaded again after an update that leaves it unchanged. Layouts are unchanged.
- **5.1.4** Shorter waits, most of all for big blueprints. Lines too large to lay out in one piece, and Planet blueprints, now take about a third less time. Other lines that take several seconds are roughly a tenth faster. That is on a 12-thread computer; with fewer threads the gain is smaller. Blueprints stay the same size on average, though some come out arranged a little differently. A few lines can take a second or two longer than before. Until January 1, the side panels show a 2027 sign, fireworks and other New Year pieces; click them. The buttons at the bottom left are lined up.
- **5.1.3** Usage and error reports now go to our own domain, `report.dspbp.com`; the old address could not be reached from mainland China. If the whole generator page crashes, your next visit to it reports which step it was on, what was being generated, and your browser's name and version and operating system. Layouts are unchanged.
- **5.1.2** Redundancy now works on Gravity Matrix lines. These have a dozen or more steps running flat out, so a machine or two was never enough; each of those steps now gets one extra machine in the first layout. On 158 lines we tested, the average wait fell from 5.6 to 4.3 seconds and full rate came about a minute sooner, with blueprints about 3% larger. When a layout has to be redone to steady its output, a few arrangements are tried instead of one. Other products take about as long as before.
- **5.1.1** The Output tab on the right now opens first and draws how much this blueprint makes minute by minute, marking the minute it reaches the full rate. Click a product to see its own line. Below it is the number of each building, compared with the calculator's plan. A new Redundancy switch on the left (on by default) adds a machine or two where a line would keep dipping below its rate, which can take a few seconds longer; turn it off to use exactly the calculator's numbers. Traffic Monitors now get a threshold that suits each blueprint, so on lines we tested the light rarely flickers once the line is running. High-latitude blueprints in two parts now show space utilization and can use Optimize more. You can type how many labs to stack, from 1 to 15. On Planet, click a part to zoom in and copy just that part, and each part shows its size before you generate. Changing levels no longer zooms the drawing back out. Very large blueprints take less time, about a tenth on real ones players asked for.
- **5.1.0** When one blueprint makes several products, materials are now planned for the rate you set for each one: products that compete for the same material get a few extra machines, so far fewer of them run short. Those blueprints are about 5% larger on average and take about 0.3 seconds longer. The Optimize more button works better: with the same 10 extra seconds, blueprints end up about 3% smaller than before. Planet fills the ground better: one side of the equator, pushed to the limit, makes about 2.6% more on average. Every Interstellar Logistics Station now keeps one slot for Space Warpers, and a few stations in the blueprint act as relays: bring warpers to those, and Logistics Drones hand them out to the rest. Every Planet blueprint carries the same Holographic Beacon, so you can line up the next piece with it, or a block you add later. The maximum shown before drawing is also closer to what you get; with Proliferator it used to be too high. Power arrays (wind, solar, thermal, fusion, artificial stars, energy exchangers) and Ray Receivers are now set by how many buildings you want, with the power written underneath. Large high-latitude lines with a thousand or more factories work out more often and take much less time. When no layout reaches the rate you asked for, you get the one that makes the most over a long run, and the page shows that long-run rate. When something can't be laid out or needs fixing, it is marked in red on the plan with the reason next to it; the bottom bar and messages were redone in shorter, plainer words. Most missing translations in English, French, German, Spanish, Japanese, Korean and Russian are filled in. Old /new/ and /old/ addresses take you to the current pages. Settings survive the trip between the calculator and the generator, a batch of wrong numbers on belts, ports, beacons and legends is fixed, and a layout too tall to paste anywhere on a planet is no longer handed to you.
- **5.0.7** New: Planet. Under Build Latitude, pick Planet, tick the parts of the planet you want to fill (north or south side of the equator, high latitudes, poles), and choose what each part makes: a production line, or an array such as artificial stars, silos, ejectors or ray receivers. Drag a part sideways to set its rate. When it is done, copy everything as one blueprint, or click a part to copy just that one. Stand on the equator and point at your feet, and separate pastes line up. Very large blueprints can also be pasted in pieces. High-latitude lines that cross the 46.8° line now stack belts too, and on the lines we tested they take about a fifth less ground. The target picker keeps the game's 14 columns, shows items you can't make in grey, and has the same size on every tab and in every language. A first visit starts with 60 Gravity Matrix a minute. In the seed finder, the wheel zooms the star map right away.
- **5.0.6** Lines that use proliferator need slightly fewer belts and turn less often: the proliferator belts now share out the Spray Coaters again after the layout is stacked, and spare threads try other ways to run the belts and keep the shortest. The ground a line takes stays about the same. In the seed finder, ticking a condition shows the odds right away. The anonymous usage records now also say how much of the ground a blueprint uses and roughly how fast the browser runs the search; the FAQ lists what is collected.
- **5.0.5** Even fewer belts. Once a layout is done, every belt is walked again and shortened, loose ends are cut off, and Spray Coaters and Automatic Pilers move to where they need the least belt. On lines players really asked for, belts drop by about 7%, and by about 10% when the line uses proliferator. Belts turn less often too. The ground a line takes and the time it takes to generate stay about the same. A line that can't be stacked keeps its size and only gets shorter belts.
- **5.0.4** Blueprints use fewer belts: belts are stacked only when the ground saved is worth the extra belts, so lines no longer loop around to save a few tiles. The Belt menu at the top has two new options: No Overlapping Belts and No Automatic Pilers. When the Holographic Beacon is on, every blueprint gets one, including lines without a logistics station and arrays on the Consume tab. Large arrays on the Consume tab and One station, one item layouts grow east to west instead of too tall to paste, and anything still too tall is marked in red. One station, one item can now take materials straight from belts: choose Belts in the Station menu, and every input and output lines up on the left. Spray Coaters no longer touch the top of a nearby Satellite Substation. Beltless layouts come out faster. The page opens faster, no longer waits for slow icons or the visitor counter, and fetches its scripts from a backup copy when the connection stalls. Very large blueprints zoom and drag smoothly in the previewer. German, French, Spanish, Japanese, Korean and Russian pages are fully translated again. The mouse wheel scrolls the page; click a drawing first to zoom it. Hold Shift to pick up to 8 targets at once.
- **5.0.3** Blueprints come out faster and denser: on real lines players asked for, layouts take about a fifth less time and more of the ground goes to machines instead of belts. Lines without a logistics station now lie on their side, wider than tall: all inputs come in on the right, one kind next to the other, and all outputs leave on the left. Each belt label shows what that one belt carries, not the total. Large lines stack belts more often. Click a machine to see icons of what every sorter picks up and drops, right on the belts, with the amounts listed below in the same order. A belt that runs through an Automatic Piler is one line from start to end, and its amounts are no longer counted twice. Drawings with more than a thousand buildings also show item icons at their inputs and outputs. Early-game lines whose layout already has half-level ramps stack belts too.
- **5.0.2** One station, one item: layouts take about a tenth less ground, because two parallel belts between the factory rows now share one row, one on the ground and one half a level up. Items that need more kinds than one station holds, such as Universe Matrix, now work, with a station on each side. The amount you type shows what it makes per minute right next to it. Very large drawings zoom and drag smoothly. On the Consume tab you can type rows × columns for power plants, artificial stars, ejectors, silos, ray receivers and energy exchangers too. Choosing a target turns on every rare resource, and you can switch off the ones you don't have. Side menus stay open when you move to them diagonally. The calculator updates as you type. The seed finder no longer freezes when you tick a condition. Station charging is listed on its own and no longer counted in the rated power. Below the drawing, each letter is explained: which item, which machine, how many. Chemical plants are drawn the way they used to be.
- **5.0.1** The bar under the drawing now shows what a line needs before you build it: how many of each machine, the total and the estimated power. If a line cannot be laid out because belts or sorters are too slow, the page says which one and offers a one-click upgrade. Scrolling over a drawing zooms it; scrolling anywhere else moves the page. Item icons are back at the inputs and outputs of blueprints without logistics stations. The top row lists only the machines the line uses. The light theme gets a white drawing with a blue grid under a starry dark blue header. Drawings fill more of the canvas, and small ones no longer blow up. The calculator lists surplus byproducts such as hydrogen. Menus line up with the button you point at, and each rare ore on the right is one block you can click anywhere. The side columns are a little narrower and the blueprint aspect ratio option is gone. Recipe menus in the calculator show item icons with amounts instead of long names. Pages in other languages no longer have cut-off or overlapping text. The button at the top right shows the version you are on, 5.0.1 or 4.6.4; 4.6.4 is the original interface and now lives at /ov/, and old links go there on their own. A first visit now opens with Universe Matrix at 60 per minute and high-tech machines; settings you saved before stay as they are. New hand-drawn Christmas decorations.
- **5.0.0** The new interface is now the default: dspbp.com opens the new calculator, generator, viewer, seed finder and game notes, and the Old version button at the top right takes you back to the previous look (kept in full under /old/). Ordinary lines now stack belts by default, one on the ground and one half a level up in the same cell, so blueprints are smaller. Very large lines are split into blocks, laid out and joined into one blueprint; if a line cannot fit on one planet the page marks it red and says how much fits. Proliferated lines without a logistics station split the spray belt with four-way splitters. Layout and finishing are faster, and Stop in Keep improving now stops at once. The game notes grew to 384 entries, and all seven other languages are fully translated.
- **4.6.3** Every blueprint is now test-run right after it is drawn. If it falls short of the rate you asked for, the page tries another layout, then one with a little more margin, and if it is still short it tells you what the line really makes. When the sorters cannot keep up, the generator adds a few factories instead of giving up. Fully proliferated lines look tidier: spray coaters sit side by side next to the logistics station, and proliferator belts turn and climb less. Small lines that connect to a logistics station are slightly more compact.
- **4.6.2** Christmas version: click the gift button next to Dark mode to switch to a new look with snow, lights and Santa, on every tool except the seed finder, where the same button just says New version. Click it again to go back; your targets, settings and blueprints come along. After New Year the decorations go away and the button says New version everywhere. Many more interface texts are translated into French, German, Japanese, Korean, Spanish and Russian. The drawing shows the item icon at each product exit.
- **4.6.1** Thermal power plants: columns of three, all facing one way, with as many fuel belts as needed, so 100 MW now fits in one blueprint instead of four. Artificial stars come out as one long row up to 64 cells wide. Arrays on the Consume tab at high latitude stay within 50 rows, and the page says how far north or south each one can be pasted; some fractionator arrays need a few more copies. Some lines where several groups of machines share one material, which used to fail, now work out.
- **4.6.0** Blueprints come out much faster: lines players really asked for now take less than a third of the time on average. The Rust engine is on by default (about 1 MB, downloaded once; the page falls back to the old engine if it cannot load). Big high-latitude lines split across the 46.8° line no longer redo good layouts again and again. Fully proliferated lines at high latitude are more compact, with shorter proliferator belts. Small lines that need two logistics stations work out more often. The estimated time is closer to the real one.
- **4.4.6** Search engines that support IndexNow (Bing and others) are told about updated pages right after each release.
- **4.4.5** Game doc: 7 new tested answers about tech (hidden prerequisites, mecha research, buying tech with Metadata, Dark Fog tech, Vein Utilization, wind turbines on water, delivery package stacks).
- **4.4.4** Game doc topic grid: every cell lines up; questions that do not fit are left out.
- **4.4.3** Game doc is split by topic: the main page is a grid of 16 topics, each topic has its own page, and old question links still work.
- **4.4.2** The generator drops the two round buttons over the drawing (right-click still copies the image or saves the file). Seed finder results show just the seed and a green match mark. Game doc: about 20 new tested answers, with tables drawn as tables, bar charts or lists.
- **4.4.1** Phone layouts for the calculator, generator and seed finder: two pages and a main button in a bottom bar, swipe to switch. The calculator now uses the generator's item names. On slow connections the generator is usable a few seconds sooner. Seed finder: copy just the seed, and a warning when your conditions are too rare to find. Translations caught up in every language.
- **4.4.0** New page header: the five tools sit in one row (calculator, generator, viewer, seed finder, game doc). Seed finder: a new star map with nebulae, realistic stars and planets, and buttons floating on the map; double-click a star to enter its system. High latitude: a blueprint taller than 50 rows is first squeezed to 50 rows; if that does not work it is split into two parts pasted across the 46.8° line. The generator opens faster: consume-page arrays, fractionators, One station one item, Beltless and the cross-line parts load only when you use them. Lines with 500 or more factories suggest One station, one item. New option Rust acceleration in the left panel (off by default): the search runs in Rust and takes about 40% less time; while it is on there is no live preview, and shared links carry the setting. The live preview now shows only the best layout so far, updated at most every 12 seconds. Rules tested in game: power poles at least 3.5 m apart, two sorters reaching a belt from opposite sides may sit closer, and the orbital collector is greyed out (blueprints cannot be used on gas giants).
- **4.3.2** After a layout is generated, the main button becomes "Optimize more": it searches a few more seconds and only swaps in a tighter layout; "Generate again" sits next to it. The drawing bar keeps only "Copy blueprint"; the round buttons at the top right of the drawing copy the picture or save the file, and right-clicking the drawing works too. "Share" at the top right always shares a link. Fixed the dependency view for consume-page arrays.
- **4.3.1** Equator: belt lines are packed tighter again and only fit near the equator. Polished is much faster: it no longer starts over when it cannot reach its target. Fixed two problems you could hit in game: sorters too close together collided, and some buildings at high latitude had no power.
- **4.3.0** Share links are now easy to read (like `?s=60blue-30red`). The generator can share a link with your targets and settings too. New: Traditional Chinese (/zh-hant/). Belts-only blueprints: every entry and exit belt now sticks out one tile past the edge, so you can hook up your own belts easily. Storage-box supply is gone: choose belts only or a logistics station. The calculator's top right has only Share; Game mechanics moved to the bottom left. Share always works: with no blueprint yet, it shares the page link. The viewer can open a blueprint file, and the generator can save the blueprint as a file. More translations for French, German, Spanish, Japanese, Korean and Russian.
- **4.2.0** The search hands its rough layout to the fine search sooner and connects logistics stations faster. New "Tech" button in the generator and viewer: switch all buildings to low, mid or high tech in one click. When a layout fails, the message is clearer and the problem is marked on the drawing. Research labs split into shorter stacks when the sorter is too slow. Calculator: clicking None / Production / Speedup on a row works again. Game mechanics page: 164 answers now, with a box to ask a question.
- **4.1.0** New Game mechanics page (button at the top right of every tool): 127 short answers about how the game works, starting with beginner questions. New recipe speed table: how much each recipe makes per minute in each building. Power towers no longer block the gap left at stations for the proliferator belt. Consume tab: the solar ring now asks for solar energy ratio (%).
- **4.0.9** Big production lines work out more often, and faster. The search no longer settles for a long thin layout, and keeps trying when logistics stations will not connect. The Consume tab packs some arrays tighter and redraws the new buildings.
- **4.0.8** The Consume tab adds accumulators, wireless power towers, orbital collectors, matrix labs (to dig soil) and five turrets. You can type rows × columns, and the page shows what the array gives (power, storage, ammo…).
- **4.0.7** When a page itself hits a script error, it now sends a short anonymous note (what broke and where), so we can fix it.
- **4.0.6** The site now keeps anonymous counts of what works and what fails (no personal information, no IP addresses), so we know what to fix first. Likes are counted on our own server; the total carries over.
- **4.0.5** Pages no longer jump around: in the generator the buttons above the drawing stay put when a blueprint comes out, and the calculator shows up in one piece instead of sliding down while it loads.
- **4.0.4** The generator page opens faster: the item icons in the target picker are only downloaded when you go to pick a target.
- **4.0.3** The blueprint viewer and the seed finder now have a short introduction and questions and answers below the tool, in all eight languages.
- **4.0.2** Share moved to the top right on every page. In the generator and the viewer it downloads a picture of the blueprint. In the calculator it copies a short link (for example `…/calc/?s=1t6001-60`); older links still open. Seed finder star map: smooth zoom.
- **4.0.1** Copy share link in the generator and the calculator: the link carries your targets and settings, and whoever opens it gets the same line filled in. New drawings for the chemical plant, the spray coater (now shows which way the belt runs) and the logistics distributor. Seed finder star map: new background, fullscreen.
- **4.0.0** Two new tools. Blueprint viewer: paste any blueprint string to see its floor plan, output, inputs, building list and power, and swap building tiers across the whole blueprint. Seed finder: enter a seed to see the star map and where the rare resources are, or tick conditions and search for seeds. The name at the top left is now a menu that switches between the four tools. One station, one item: Full load now takes a number of stations. Station hookup fixes for proliferated lines.
- **3.6.10** Tech options are shared across the calculator and the generator (and other tabs). Back to calculator brings the generator's targets back as a new calculator page.
- **3.6.8** One station, one item: when the station runs out of ports, two neighbouring groups share a raw-material belt; new Full load mode.
- **3.6.6, 3.6.7** Lines whose intermediate product has to be split across several belts no longer fail when whole machines do not divide evenly: the producing group gets one or two extra machines.
- **3.6.5, 3.6.9** Connecting logistics stations succeeds more often and takes less time.
- **3.6.2** Build latitude is now Equator or High latitude. One warper slot per Interstellar Logistics Station. Beltless lines fold long intermediate belts and turn the station's top ports east.
- **3.6.0** Build latitude. One station, one item. Consumption arrays for silos, ray receivers, solar panels, energy exchangers, fractionators, fuel power and wind. The calculator's external supply graph.
- **3.5** Holo Beacon in blueprints. Shorter proliferator belts on lines with stations. Consumption tab with the EM-Rail Ejector array.

Something reads wrong, or a blueprint does not paste cleanly? Please [open an issue](https://github.com/zoujack018/dsp-handcraft/issues).

## Credits and license

The calculator's recipe data and layout, and the beltless blueprint generator, come from [DSQ](https://github.com/122474363/DSQ) (Dyson Sphere Program production calculator). Game data comes from [antian369/dsp-calc](https://github.com/antian369/dsp-calc), and the blueprint codec is adapted from [cying314/edit-dspblue-print](https://github.com/cying314/edit-dspblue-print). The Planetary Logistics Station option was contributed by MartinAlfie. Sources and licenses of every third-party file are listed in `data/THIRD_PARTY.md`.

Licensed under GPL-3.0, see `LICENSE`. One exception: the search engine written in Rust (the `rust/` folder and the compiled `dsp-engine.wasm`) is under `rust/LICENSE`. Its source is public: you may read and study it and use it to propose changes to this project, but you may not run, host or redistribute it anywhere other than https://dspbp.com. Third-party parts in it are listed in `rust/NOTICE`.

---

## 中文

选好要做的东西和每分钟产量，自动排出一整条《戴森球计划》产线，复制蓝图代码贴进游戏就能建。排法照玩家手搓的习惯：每种物品走自己的传送带，工厂分行，行与行之间夹着传送带通道，分拣器都紧挨着它服务的带子和工厂。照你存档里已经解锁的建筑、按你要的产量现排一张，不多不少。

**直接用：https://dspbp.com/** · 量产计算器：https://dspbp.com/calc/ · 蓝图预览器：https://dspbp.com/viewer/ · 种子查找器：https://dspbp.com/seed/

免费、开源，在浏览器里算，不用安装、不用注册、不用下载。

[![处理器 120/分，蓝图生成器的大图](img/readme/hero-zh.webp)](https://dspbp.com/)

<sub>处理器 120/分，建筑全选最高级、喷 Mk.III 增产剂，搜索力度「美观」：20 台建筑，35×19 格，检查通过。截图都是 2560×1440、深色模式。</sub>

## 怎么用

1. 左边加目标物品、填每分钟产量，可以加好几个。也可以先在量产计算器里算好再带过来。
2. 图纸上方那排按钮（科技选项）照你存档已经解锁的选：传送带、分拣器、熔炉、制造台、化工厂、研究站、增产剂，供电用电力感应塔还是卫星配电站，原料和成品走传送带、箱子还是行星内 / 星际物流站。
3. 点「生成蓝图」。点之前按钮下面就写着这条线要多少台建筑、预计排多久、用多少电。
4. 点「复制蓝图」。进游戏按 Ctrl+V，在蓝图面板上点「粘贴蓝图代码」，选好位置建造；也可以存进蓝图库以后再用。游戏里要先研究「批量建造」才有蓝图功能。

![整个页面：左边目标和设置，上面科技选项，右边图纸和楼层](img/readme/app-zh.webp)

## 三种排法

**直接生成。** 工厂之间用传送带连好的手搓产线，搜索排布，贴一次就能用。图纸分楼层画：地面的带子、高架的带子、半层的缓坡，点一条带子或一台工厂能看它运什么。喷增产剂时喷涂机和给它送增产剂的带子都在蓝图里；接物流站时站和站里的物品格也都设好。「搜索力度」默认「标准」，「美观」多花些时间，尽量排成和屏幕差不多的横向形状。

![引力矩阵 60/分，网页默认的建筑，搜索力度「美观」：99 台建筑，58×52 格](img/readme/gravity-zh.webp)

**无带生成。** 传送带集中在一块，分拣器隔空接，建筑再多也几秒出图。贴进游戏建好后把传送带拆掉，在原地再贴一次。复制之前，物流站和中间产物带那一块都可以拖到别处。

![无带生成：电磁涡轮 300/分](img/readme/beltless-zh.webp)

**一塔一物。** 一座物流站只供这一道配方：原料全从站里来，产物回站，工厂整整齐齐排成几排。产量按「带」算（1 带 = 传送带每分钟运的 × 站出货叠几层），一座站接不下就分几份上下贴。要的物品一座站放不下时（比如宇宙矩阵），左右各放一座。「满载模式」自动找一座站最多能跑多少。

![一塔一物：电磁涡轮 1 带（7200/分）](img/readme/one-station-zh.webp)

## 发射和发电阵列

换目标的弹窗里「消耗」一页，出的是固定排法的阵列，不是产线：电磁轨道弹射器、垂直发射井、射线接收站、太阳能环、能量枢纽、做重氢的分馏塔，按燃料分的火力发电厂、微型聚变发电站、人造恒星，还有风力涡轮机。科技选项、物流方式、建设纬度照样跟着。

![电磁轨道弹射器阵列，每分钟弹射 1200 张太阳帆](img/readme/ejector-zh.webp)

## 量产计算器

https://dspbp.com/calc/ 专门算配比：选目标和每分钟产量，列出每种设备要几台、要多少原料、大约用多少电。设备型号和增产剂可以整张表换，也可以一行一行单独换；增产剂下拉里直接比几种喷法（全增产、全加速、设备最少、用电最少）。几条线可以分几个页面放。

![量产计算器：宇宙矩阵 60/分](img/readme/calc-zh.webp)

点「调整」把整条产线画成依赖图：点中间产物改成外部供应（不在这条线里做），右边开关珍奇矿。

![外部供应依赖图：引力矩阵 60/分](img/readme/calc-graph-zh.webp)

在清单里点选要做的物品，点「生成蓝图」（或「生成无带蓝图」），蓝图生成器在新标签页里打开、填好这条线；在生成器里点左上角的名字、选「量产计算器」，生成器里的目标会带回计算器、开一个新页面。科技选项全站共用一份，在哪里改，计算器、生成器、别的标签页一起换。

## 贴之前先检查

每张蓝图出来以后都会另外检查一遍：建筑有没有相撞、传送带接没接上、分拣器够不够得着、电有没有供到，底栏写「检查通过」还是有几处要看。没通过的图页面会明说，不建议贴。

几个值得知道的设置：

- **建设纬度。** 默认「赤道」，适合贴在南北纬 23.4° 以内；「高纬度」东西向多留间距，南北纬 64.8° 以内都能贴，极地不行。「全球」勾哪里就铺哪里，两极也行，拼成一张蓝图。
- **全息信标。** 接物流站的蓝图里会放一座全息信标，写着这条线的产出、配方、原料、建筑和用电，不想要可以关。
- **翘曲器格。** 每座星际物流站可以留一格放空间翘曲器。
- **蓝图长宽比。** 可以限制蓝图最长能细长到几比一（4:1、3:1、2:1 或自己填），也可以不限。
- 同游戏的 8 种语言：中文、英文、法文、德文、日文、韩文、西班牙文、俄文，另有繁體中文（左上角的语言菜单）。浅色 / 深色（默认跟系统，点过就记住）。

## 离线使用

在这个仓库点 Code → Download ZIP，解压后打开 `ov/index.html`（4.6.4 那套界面）就行，量产计算器是 `ov/calc/index.html`。不用安装任何东西。

## 隐私

排布全在你自己的浏览器里算。为了知道哪里要改，页面会发几样匿名记录：生成成功还是失败、用的设置、用了多久，页面脚本的报错，还有复制、点赞、分享。打开网页也记一条：从哪来的（只记来源网站的域名）、上一页是哪页、是不是第一次来、来过几天、离上次隔了几天、屏幕和窗口多大、处理器大概几个线程。不记 IP，不收个人信息，离线打开的不发。

## 最近更新

- **5.2.1** 换科技不再把增产剂关掉，选了什么就留着什么。低科技不再自动把传送带换成低一级，选哪档，整张图就是哪档；分拣器「够用时换低一级」照旧。别的排法不变。各页「会收集我的数据吗」改成一句短的。
- **5.2.0** 新增「[戴森球生成器](https://dspbp.com/sphere/)」：打开就有一颗戴森球，点「复制蓝图」贴进游戏的戴森球面板。五百多种图案，分多层、单层、窄带和太阳帆，窄带最低 1 级应力系统就能贴；写着要多少火箭、多少太阳帆、能发多少电。颜色、半径、层与层的转速差都能调，也能放上自己写的字和自己的图。「DIY」里把不同图案的层和小件拼成一颗。蓝图预览器也认戴森球蓝图了。「全球」的高纬度拉满，平均多做一成左右，还少等两成多。排不成的线会自己换几种排法再试，以前排不出来的有些现在能出图，这种要多等一会儿。「继续优化」不再把产量稳的图换成忽高忽低的。工序图上指着一步，会亮出它要的料从哪来。蓝图下面的提示少了，排不出来时写明为什么、怎么改。顶栏的「分享」去掉了，以前分享的链接照样打得开。一月换新装饰，主题是新年愿望：左栏是 2027 冰雕，右栏每次打开从许愿树、望远镜、千纸鹤、蒲公英里出一样，点一下有反应，2 月 1 日自己收起。匿名记录里多了戴森球：出现、复制、收藏了哪种图案，用了什么颜色和配置，不收你写的字和放的图。
- **5.1.5** 网慢的也能用上新引擎。引擎一分钟还没下完的，先用旧的排，下完以后下一张自动换过来，以前要刷新页面才换。引擎先下，不常用的几块代码排在它后面；网站更新了、引擎没变的，不用再下一遍。排出来的图不变。
- **5.1.4** 等得更少，大图最明显：一整张排不下、要切块拼的大产线和「全球」都少等三分之一左右，别的要等好几秒的产线快一成左右。这是 12 线程的电脑，线程少的省得少一些。蓝图平均一样大，有些排法和以前稍有不同；个别产线会比以前多等一两秒。到 1 月 1 日为止，左右两栏换成 2027 灯牌、烟花这些跨年的小摆件，点一下有反应。左下角的按钮重新对齐了。
- **5.1.3** 使用和出错记录改发到自己的域名 `report.dspbp.com`，以前那个地址国内多半打不开。生成器整页崩溃的，下次打开时补报崩在哪一步、当时在排什么，并带上浏览器的名字和版本、系统的名字。排出来的图不变。
- **5.1.2** 「冗余设计」对引力矩阵也管用了：这种产线有十几道工序都正好开满，多放一两台不够，现在头一张就给这些工序各多放一台。试过的 158 道，平均从等 5.6 秒变成 4.3 秒，早一分钟左右满产，图大 3% 左右。产量不稳要再排的，会换几个排法试，不再只试一次。别的产物快慢和以前差不多。
- **5.1.1** 右边先打开「产量」：画出这张图每分钟出多少，标出第几分钟满产；一次出好几种的，点哪种看哪种。下面列每种建筑从原计划的几台到图里的几台。左边多了「冗余设计」，默认开：产量老是一阵多一阵少的，多放一两台，这种要多等几秒；关掉就和量产计算器的台数一样。流速监测器的检测线照每张图自己定，试过的图里，满产以后灯很少再一会红一会绿。高纬度分成南北两块的图，写了空间利用率，也能「继续优化」。研究站叠几层可以自己填，1～15 层。「全球」点一块就放大，进去只复制这一块；没排之前就写着每块多大。看楼层时换一层，不再缩回全图。特别大的图少等一点，玩家真的排过的大图平均少一成左右。
- **5.1.0** 一张图出好几种成品时，每种都按你要的量备料：抢同一种料的多放几台机器，断料的少多了；这种图平均大 5% 左右，多等 0.3 秒左右。「继续优化」更管用：同样多等 10 秒，图比以前再小 3% 左右。「全球」铺得更满：赤道一侧拉满，平均多做 2.6% 左右。每座星际物流站都留一格放翘曲器，图里有几座站当中转：把翘曲器运到这几座，物流运输机会分给别的站。「全球」的每张图都带同一座全息信标：分几次贴，或者以后再加一块，都对着它贴。排之前写的「最多」也估得更准，以前喷增产剂时写高了。发电和射线接收站的阵列改成填几座，下面写着能发多少电。高纬度上千台工厂的大图，排得出的更多，等的时间也短不少。怎么排都不够产量时，给你长时间下来产得最多的那张，页面写的也是长时间的产量。排不出来或者有毛病，图上直接标红，原因写在图旁边；底栏和提示重新做过，字改短改直白。英、法、德、西、日、韩、俄语补齐了大部分没翻译的地方。以前的 /new/、/old/ 地址会自动跳到现在的页面。计算器和生成器来回跳，设置不再丢；带子、接口、信标、图例上写错的数改对了一批；太高、哪里都贴不下的图不再交给你。
- **5.0.7** 新增「全球」。「建设纬度」选「全球」，勾上要铺的地方（赤道南北两侧、南北高纬度、两极），每块各选各的产物：产线，或者人造恒星、发射井、弹射器、射线接收站这类阵列。横着拖一块就能调产量。排完可以一起复制，也可以点哪块复制哪块；站在赤道上指自己脚下，分几次贴也对得齐。特别大的图可以分开粘贴。高纬度跨 46.8° 线的图也叠带了，试过的线占地平均少两成左右。选目标的弹窗照游戏里排 14 列，做不出的物品灰着，换哪一页、哪种语言都一样大。第一次打开默认每分钟 60 个引力矩阵。种子查找器的星图直接滚轮缩放。
- **5.0.6** 喷增产剂的图，传送带和拐弯再少一点：叠好以后，几条增产剂带重新分喂喷涂机，空闲的线程再换几种走法，留下最短的。占地差不多。种子查找器勾上条件，当场就写概率。匿名记录里多了蓝图的利用率，和这台电脑排图快慢的大致范围，收集什么写在常见问题里。
- **5.0.5** 传送带更少。图排好以后，每条带再重走一遍，能短就短，两头多出来的那截收掉，喷涂机和自动集装机挪到最省带的地方。玩家真的排过的线，带子平均少 7% 左右，喷增产剂的少 10% 左右，拐弯也少了。占地和生成用时差不多。叠不了带的图大小不变，只把带子走短。
- **5.0.4** 少铺传送带：省下的地抵不过多铺的带就不叠，不再为省几格地绕圈。顶上「传送带」菜单多了两个选项：禁用叠带、禁用自动集装机。全息信标打开就一定放，不接物流站的图、消耗页的阵列也有。一塔一物、消耗页的大阵列不再排得太高，改成往东西排，整张能贴；还是太高的直接标红。一塔一物能直接接传送带：物流方式选「传送带」，原料从左边进，成品也从左边出。喷涂机不再顶到旁边卫星配电站的顶盘。无带流排得更快。网页打开更快，图标、统计脚本下载慢时不用跟着等；下载卡住时会从备用地址取。预览器里几万个建筑的大图，放大、拖动都不卡。德、法、西、日、韩、俄六种语言的译文补齐。滚轮平常滚页面，在图上点一下才缩放。选目标时按住 Shift 能连选，最多 8 样。
- **5.0.3** 生成更快，图更密：玩家真的排过的线，每题用时平均少两成左右，地面多给工厂、少给带子。不接物流站的图横着排：原料全从右边进，同一种挨在一起；成品全从左边出。带子上的标签写这一条自己运多少，不写总量。大线更容易叠带。点开一台机器，每只分拣器抓什么、放什么直接画成图标，正好压在带子上，下面按同样的顺序写数量。带子经过自动集装机不再断成几段，量也不再算重。一千个建筑以上的图，进出口旁边也有物品图标。前期的线，图里本来就有半层坡的也叠带。
- **5.0.2** 一塔一物省一成左右的地：工厂之间两条平行的带叠成一行，一条在地面，一条高半层。要的物品一座站放不下的（比如宇宙矩阵）现在能排了，左右各一座站。填几条带子，旁边就写每分钟多少个。特别大的图放大、拖动不卡了。消耗页的火电、聚变、人造恒星、弹射器、发射井、射线接收站、能量枢纽也能填几排 × 几列。选了目标，珍奇全部默认开，没有的在右栏关掉。二级菜单斜着移过去不会收。量产计算器边打数字边算。种子查找器勾条件不再卡住。物流站充电单独列一行，不算进额定功耗。图下面写每个字母是什么、用什么机器、几台。化工厂换回原来的画法。
- **5.0.1** 底栏写要建多少：每种机器几台、一共几台、预计功耗，生成前就有。排不出来时，说清是传送带还是分拣器不够快，点一下就升级。鼠标在图上滚轮放大缩小，出了图滚的是页面。不接物流站的蓝图，进出口旁边的物品图标回来了。顶上那排只列这条线用得到的机器。白天的图纸换成白底蓝格，顶栏是深蓝星空。工序图和蓝图铺得更满，小图不会放得过大。量产计算器会写出多余的氢之类的副产物。下拉菜单和格子对齐、每项一样高；右栏的珍奇一样一块，点哪里都能开关。左右两栏收窄了一点，「蓝图长宽比」去掉了。计算器换配方的菜单改用图标加数量，不写一长串名字。外语页面不再截字、叠字。右上角的按钮写现在是哪一版：5.0.1 或 4.6.4；4.6.4 是原来那套界面，搬到 /ov/，老链接会自己跳过去。第一次打开就是白糖每分钟 60、高科技那一档，以前存过的设置不变。圣诞装饰重新画了一套。
- **5.0.0** 新版界面成了默认：打开网站就是新版的计算器、生成器、预览器、种子查找器和游戏资料，右上角「旧版」能切回原来的样子（旧版整套还在 /old/）。普通产线默认叠带，地面一条、半层高一条走同一格，图更小。特别大的线自动切成几块排好再拼成一张；一个星球放不下时标红，写最多能做多少。不接物流站又喷增产剂时，用四向分流器分路。排图和收尾都提速了，「继续优化」点停下马上停。游戏资料扩到 384 条，七种外语的界面文字都补齐了。
- **4.6.3** 出图后自动试跑一遍。产量不够就换一张再排，还不够就多留点余量再排，都不够会写清实际能产多少。分拣器送得慢时自动多放几台工厂，不再只说排不出来。全喷增产剂的图更整齐：喷涂机靠着物流站并排放，增产剂带少拐弯、少抬高。接物流站的小图也紧凑一点。
- **4.6.2** 圣诞新版：点「深色模式」旁边的礼物按钮，换成有雪、彩灯和圣诞老人的新界面，再点一下换回来，目标、设置和蓝图都带过去。种子查找器没有圣诞装饰，按钮写「新版」。过了元旦装饰收起来，按钮都写「新版」。法、德、日、韩、西、俄六种语言补了很多没翻的字。布线图的成品出口也画物品图标。
- **4.6.1** 火力发电厂一列三台、都朝一个方向，燃料带不够就多拉几条，100 MW 从贴四张变成一张。人造恒星 64 格以内排成一长排。消耗页的阵列选高纬度时不超过 50 行，页面写清能贴到南北纬几度；有些分馏塔阵列要多贴几张。几组工厂共用一种料的产线，有些以前排不出来的现在能排出来。
- **4.6.0** 出图快得多：玩家真实排过的产线，平均用时不到原来的三分之一。默认用 Rust 引擎（约 1 MB，只下载一次；下不到时自动换回原来的引擎）。高纬度跨 46.8° 线的大图不再把排好的图反复重排。高纬度全喷增产剂的图更紧凑，增产剂带更短。要两座物流站的小产线更容易排出来。预计用时更准。
- **4.4.6** 每次更新后主动通知支持 IndexNow 的搜索引擎（Bing 等），新内容收录更快。
- **4.4.5** 游戏资料：新增 7 条科技相关的实测问答（隐藏前置、机甲研究、元数据买断、黑雾科技、矿物利用、风电上水、物流清单堆叠）。
- **4.4.4** 游戏资料目录页：每格对齐，放不下的问题不出。
- **4.4.3** 游戏资料按分组拆页：首页是 16 组的格子目录，每组一页，原来的问题链接照样能打开。
- **4.4.2** 生成器图纸右上角的两个圆按钮去掉（右键照样能复制图片、存为文件）。种子查找器找到的种子只写号码和绿色「符合」。游戏资料：约 20 条新的实测问答，表格按内容画成表、条形图或清单。
- **4.4.1** 三个工具有了手机版：底部两页加一个主按钮，左右滑换页。计算器的物品名和生成器统一。网速慢时生成器早几秒能用。种子查找器：可以只复制种子号，条件太难找时会提醒。各语言翻译补齐。
- **4.4.0** 页头改成一排五个工具：量产计算器、蓝图生成器、蓝图预览器、种子查找器、游戏资料。种子查找器星图换新：星云、写实的星和行星，按键浮在星图上，双击星进星系。高纬度：高于 50 行的图先试着压到 50 行，不成就分成两块，跨 46.8° 线贴。生成器打开更快：消耗页阵列、分馏、一塔一物、无带和跨线图那几块用到时才下载。工厂 500 台以上时建议改用一塔一物。左栏新加「Rust 加速」（默认关）：搜索交给 Rust，计算时间少 40% 左右；开着时没有实时预览，分享链接带着这一项。实时预览只画目前最好的一张，最快 12 秒换一次。按实测改了三条规则：电线杆之间至少 3.5 m，从两边伸到同一条带子的分拣器可以挨得更近，轨道采集器灰掉（气态巨星上游戏不能用蓝图）。
- **4.3.2** 出图以后大按钮变成「继续优化」：再搜几秒，排出更紧的才换；旁边是「重新生成」。图纸栏只留「复制蓝图」，图纸右上角的圆按钮可以复制图片、存为文件，在图纸上点右键也行。右上角「分享」一律分享链接。修好消耗页阵列的依赖图。
- **4.3.1** 选赤道时，直接生成的产线排得更紧，只适合贴在赤道附近。美观档快了很多：够不到目标时不再反复重排。修好两处游戏里会碰到的问题：分拣器挨得太近会撞，高纬度有的建筑没通电。
- **4.3.0** 分享链接现在看得懂了（比如 `?s=60blue-30red`）。生成器也能分享带目标和设置的链接。新增繁體中文（/zh-hant/）。普通物流的图：每个进出口都伸到图外多一格，自己的带子好接。去掉了箱子供货：选普通物流或物流站。计算器右上角只留「分享」，「游戏机制」挪到左下角。「分享」随时能点：还没出图时分享这个页面。预览器能直接打开蓝图文件，生成器能把蓝图存成文件。法、德、西、日、韩、俄补了翻译。
- **4.2.0** 搜索更早把草图交给细修，接物流站更快。生成器和预览器顶上加「科技」按钮：一键换成低、中、高科技的建筑。排不出来时提示更直观，图上标出出问题的地方。分拣器太慢时研究站分成几叠。计算器点一行的「无 / 增产 / 加速」修好了。游戏机制页加到 164 条，页末可以提问题。
- **4.1.0** 游戏机制页回来了（每个工具右上角有按钮），共 127 条，最前面是新手常问。新页配方速度表：每个配方在各级机器上每台每分钟出多少。接物流站时，电力感应塔不再挡住给增产剂带留的口。消耗页太阳能环那一项改成填光能利用率（%）。
- **4.0.9** 大产线更容易排出来，也更快：不再拿细长的图交差，物流站接不上时接着搜。消耗页有几种阵列排得更密，新建筑换了画法。
- **4.0.8** 消耗页加了蓄电器、无线输电塔、轨道采集器、研究站（拿来出沙土）和五种炮；可以直接填几排 × 几列，下面写这片有多大用（发电、储电、弹药……）。
- **4.0.7** 页面自己的脚本出错时，会发一条匿名记录（错在哪），好让我们去修。
- **4.0.6** 网站开始记匿名的统计：生成成功还是失败、复制、点赞、分享（不收个人信息、不记 IP），好知道先修什么。点赞改记在自己的服务器上，总数接着算。
- **4.0.5** 页面不再乱跳：生成器出图时图纸上方的按钮不挪位置，计算器网慢时整页一次出来，不再往下滑。
- **4.0.4** 生成器页面打开更快：换目标弹窗里的物品图标改成要用时才下载。
- **4.0.3** 蓝图预览器、种子查找器页面下方加了简介和常见问题（八种语言）。
- **4.0.2** 「分享」统一放到每页右上角：生成器、预览器是下载一张蓝图图片，计算器是复制短链接（比如 `…/calc/?s=1t6001-60`），以前的链接照旧能打开。种子查找器星图能连续缩放。
- **4.0.1** 生成器、计算器加「复制分享链接」：链接带着目标和设置，别人打开就是同一条线。化工厂、喷涂机（看得出带子朝哪边走）、物流配送器换了新画法。种子查找器星图换了背景，能全屏。
- **4.0.0** 两个新工具。蓝图预览器：贴一段蓝图字符串，看平面图、产出、原料、建筑清单和用电，还能整张换建筑等级。种子查找器：填种子看星图和珍奇在哪，或者勾条件找种子。左上角的名字现在是菜单，四个工具互相切换。一塔一物满载模式改成填几座。喷增产剂的线接物流站修了几处。
- **3.6.10** 科技选项在计算器、生成器（还有别的标签页）之间同步；生成器点「返回计算器」，目标带回计算器、开新页面。
- **3.6.8** 一塔一物：站口不够时相邻两组共用一条原料带；新加「满载模式」。
- **3.6.6、3.6.7** 中间产物要拆成几条带、整台数分不匀的线不再排不出来：给生产那组多放一两台。
- **3.6.5、3.6.9** 接物流站更容易接上，也更快。
- **3.6.2** 「建设纬度」改成赤道 / 高纬度两档；每座星际物流站一格翘曲器；无带蓝图的长中间产物带折回、站顶的口往东拐。
- **3.6.0** 「建设纬度」；一塔一物；消耗页加垂直发射井、射线接收站、太阳能板、能量枢纽、分馏塔、燃料发电和风电阵列；量产计算器的外部供应依赖图。
- **3.5** 蓝图里加全息信标；接物流站又喷增产剂的线，增产剂带短了两成多；「消耗」页，先有电磁轨道弹射器阵列。

哪里写得不对、蓝图贴不干净，欢迎[提 issue](https://github.com/zoujack018/dsp-handcraft/issues)。

## 致谢和许可

量产计算器的配方数据和界面、无带蓝图的生成器来自[戴森球计划量产量化计算器（DSQ）](https://github.com/122474363/DSQ)，游戏数据来自 [antian369/dsp-calc](https://github.com/antian369/dsp-calc)，蓝图编解码改自 [cying314/edit-dspblue-print](https://github.com/cying314/edit-dspblue-print)，行星内物流运输站的选项来自 MartinAlfie 的贡献。各文件的来源和许可见 `data/THIRD_PARTY.md`。

本项目以 GPL-3.0 发布，见 `LICENSE`。只有一处例外：Rust 写的搜索引擎（`rust/` 目录和编出来的 `dsp-engine.wasm`）按 `rust/LICENSE`。源码公开：可以阅读、研究，可以用来给本项目提修改；除了 https://dspbp.com，不许在别处运行、托管或分发。里面照别人代码移写的几处见 `rust/NOTICE`。
