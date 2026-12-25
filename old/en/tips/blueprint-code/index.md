# How to import a blueprint in Dyson Sphere Program

Paste a factory blueprint code into Share Code in the Blueprint Library. Follow the screenshots to save and place it, and learn why Ctrl+V can bring up an older blueprint.

Web page: https://dspbp.com/en/tips/blueprint-code/

## Using blueprints

### How do I import a blueprint code from a website? Why does Ctrl+V bring up an old blueprint?

1. Open the Blueprint Library. After researching Mass Construction, copy the entire blueprint code, return to the game and press the letter O or the number 0. Ctrl+V also opens the library if the in-game blueprint clipboard is empty. If it already holds a blueprint, Ctrl+V enters blueprint paste mode. To import a code from the web, use Paste in step 3.

2. Create an empty blueprint. Click the paper with a plus sign immediately to the right of the scissors at the top left. Its tooltip says New Empty Blueprint. The book with a plus sign creates a New Blueprint Book.

3. Paste the code. Click the empty blueprint once. In the Share Code row on the right, click Paste, between Copy and Facility Only. Paste imports the icons and description too. Choose Facility Only to keep the existing ones.

4. Save the blueprint. Check the Components count (or Foundations for a foundation-only blueprint), then click Save Changes at the bottom right. Saving over an existing blueprint replaces its contents.

5. Use the blueprint. Double-click the saved blueprint and choose where to build it on the planet.

### Can I paste a blueprint with buildings I don’t have?

Yes. Buildings you have are used directly and appear as green ghosts. The ones you don’t have are placed as white ghosts.

Once you have that building in your inventory, the mecha fills nearby ghosts automatically, and Construction Drones build them. It does not refill while the mecha is flying in space.

You can also hold the left mouse button on a ghost to build it by hand.

### Can a blueprint be mirrored?

No. A pasted blueprint can only turn by 90°; the game has no mirror or flip. Large blueprints that span latitude bands ignore the rotate keys: the game turns them to fit the hemisphere under your cursor. The exception is one centered on the equator band with the same number of bands on each side, which turns 180° per key press.

To change the belt or building tiers of a whole blueprint, use the [Blueprint Viewer](https://dspbp.com/en/viewer/): paste the blueprint code and swap tiers for logistics stations, belts, sorters, smelters, assemblers, chemical plants, labs and proliferator across the whole blueprint.

The Tech menu has four settings: Low tech, Mid tech, High tech and High tech (Dark Fog). Then click Copy blueprint and paste it back into the game.

The viewer also shows what the blueprint makes per minute, what has to be brought in, which buildings to prepare and how much power it uses.

### Where do Dyson sphere blueprints go?

Dyson sphere blueprints start with DYBP:, factory blueprints with BLUEPRINT:. They are not interchangeable.

Paste them in the Dyson sphere editor: single shell layer, all shell layers, Dyson swarm orbits and the whole sphere each have their own paste button.

If the clipboard holds the wrong type, that paste button is greyed out.

### What if a blueprint uses a locked recipe?

It still pastes, but the locked recipe isn’t set. The machine is empty once built and doesn’t produce. After you research it, open the machine and pick the recipe yourself.

What counts is the moment the ghost gets built. If you finish the research while it is still a ghost, the recipe is right once built.

Three other things are also cut down to your current tech:

- A station slot limit higher than you can set: Lowered to the highest you can set now.
- A station stack count higher than you have researched: Changed to follow your tech limit.
- A Ray Receiver set to “Photon Generation” when you haven’t researched “Dirac Inversion Mechanism”: Becomes “Power Generation”.

Missing buildings are another matter: they are [placed as ghosts first](https://dspbp.com/en/tips/blueprint-code/#bp-without-items). Things that need tech, such as stacking too high or belts too steep, are [marked red](https://dspbp.com/en/tips/why-stopped/#bp-grey).

### A few spots of my blueprint collide. Can I paste the rest?

Yes. After clicking gives an error, hold Shift and press Enter. The buildings with no problem are placed and the ones marked red are skipped. Pasting this way does not lay the blueprint’s Foundation.

To see what’s wrong first, hold Ctrl to show only the buildings with errors, or Shift to show only the good ones.

Once you fix the problem, press Enter to check again. If it passes, the whole blueprint is placed. If the blueprint needs Foundation, first lay it with the key shown on screen.

If you are over the “Mass Construction” building limit, you can’t skip past it this way.

### What does the blueprint panel do?

After you change anything on the panel, click “Save Changes”. If you don’t, the change is not saved.

Name and icons:
- Thumbnail Text: The name the blueprint shows in the library. A name longer than 60 characters can’t be saved.
- Icons on the thumbnail: Click to pick an icon, right-click to remove it. You can also choose how many and how they are laid out.
- Author, Blueprint Description: Write what you like. Both are inside the blueprint code, so other people who get the code can see them. The description holds up to 2000 characters.
- Version: Filled in by you, such as which revision this is.
- New Attribute: Your own note fields, up to 20.
- Creation Version: Which game version the blueprint was made with. “Creation Time” next to it is when it was made.

What’s in the blueprint:
- Components, Foundations: The count in the blueprint and your current limit. Red means over the limit, so upgrade “Mass Construction”.
- Building icons and numbers: How many of each building you need. A red number means your Inventory is short. Right-click the icon to remove all buildings of that kind from the blueprint. Left-click it while pasting to mark that building with another color.
- Prepare Materials: [Makes a list](https://dspbp.com/en/tips/blueprint-code/#bp-checklist) from the buildings and counts in the blueprint.

Sharing and saving:
- Share Code: “Copy” gets the whole blueprint code to send to others. The short text in the box is only the start. The byte count after it is the length of the whole code.
- Paste, Facility Only: Replaces this blueprint’s content with the code you just copied. It applies after saving. “Facility Only” keeps the original name, icons and description.
- Path: Where it is saved and its file name. Change the path to move the blueprint to another blueprint book or to rename the file.

### Can I list the buildings a paste needs?

Yes. Click “Prepare Materials” on the blueprint panel. A list pops up with how many of each building the blueprint needs, Foundation included. The list is named after the blueprint’s Thumbnail Text.

Each item has two numbers: how many are in your Inventory and how many you need (hover to see “Held/Planned”). The color changes once you have enough. Items in the Logistics List don’t count as held.

To paste several copies, click the “Plan Multiplier” numbers on the list, and the amounts needed are multiplied. Picking both 2 and 3 gives 6 times.

The list window has “Pin Window” so you can read it while you craft. You can keep up to 8 lists. You can also make one from the Inventory window without a blueprint and add items yourself.

### Do logistics station settings carry over in a blueprint?

Most of them do. What each slot holds, Provider or Receiver, its storage limit, and which item each belt port outputs are all pasted as they were.

Charging power, maximum Drone and Vessel range, minimum load, warp distance, warpers required and outgoing integration count come along too.

The goods, Drones, Vessels and Space Warpers in the station are not created from nothing. If the original had auto-replenish on for Drones or Vessels, the new station takes them from your inventory when built.

Interstellar Logistics Station groups and pairing settings and station names don’t carry over. Set them yourself after pasting.

### Where are blueprints saved, and how do I back them up?

In the Dyson Sphere Program\Blueprint folder inside Documents. You can also open the current folder straight from the Blueprint Library.

Each blueprint is a .txt file containing its Blueprint code. Each subfolder is a blueprint book.

To back up, copy the whole Blueprint folder. On a new computer, put it back in the same place and open the Blueprint Library to see it.

Blueprints are not in your game saves, so backing up saves doesn’t include them. All saves share the same Blueprint Library.

## Appendix · Blueprint code format

### What parts make up a blueprint code?

Key number: H4sI

It starts with BLUEPRINT:, then a run of comma-separated header fields: format version, icon layout, 5 icons, save time, game version, name and more. Version 0.10.35 saves format version 1, followed by the author and a description.

Inside one pair of double quotes is Base64 of gzip-compressed building data, so it always starts with H4sI.

After the last double quote comes a 32-digit hexadecimal checksum.

The save time is in .NET ticks: counted from year 1, adding 1 every 100 nanoseconds.

### How is the checksum computed?

It is a hash of all the text before the last double quote.

It is the game's own modified MD5: 2 of the 4 starting values and 8 of the 64 constants differ from standard MD5, so an off-the-shelf MD5 library gives the wrong result. Letters in the result must be uppercase.

The game checks it first and errors out on a mismatch. So after you change the name, description or building data, recompute the checksum.

### How is the binary data laid out?

Little-endian.

It starts with 7 int32 values: version, cursor position x and y, cursor area, width and height of the selection, main area index.

Then 1 byte for the number of areas, and 14 bytes per area: index, parent area, column of the alignment point in the parent area (counted from 0), cells around the planet divided by 5, column of the same point in this area, rows from the south edge of the parent area north to the south edge of this one (negative means south), width and height. Large blueprints that span latitudes are put together from several areas.

Then an int32 for the number of buildings, followed by the buildings one by one. If the version at the start is 2 (what 0.10.35 saves), 1 int32 (currently 1) and 1 byte come after the buildings: 0 means no Foundation, 1 means Foundation data follows. Without these 5 bytes the game cannot load the blueprint.

### What is stored in one building record?

It starts with an int32 that sets the format: -101 is the new format from 0.10.31. Version 0.10.35 saves -102, which adds 1 int32 after the parameters of every building; if it is above 0, a string follows (the name and notes of a Holo Beacon, also repeated on buildings listed after the beacon). -100 is from 0.10.30, and other numbers are older formats.

Then the index, item ID, model index and area. Position x and y are in cells (east, north), z is in levels (one level is 4/3 m). Rotation is in degrees: 0 is north, 90 is east. In the new formats only sorters store the positions of both ends.

Then the links: the index and slot number of the building connected on the output and input side (-1 means not connected), the recipe ID and the filter item ID.

Last the parameters: a count (int16) followed by that many int32. Logistics stations always have 2,048.

The code we use to read and write blueprints is in src/vendor/codec of the [source code](https://github.com/zoujack018/dsp-handcraft), open source under GPL-3.0.
