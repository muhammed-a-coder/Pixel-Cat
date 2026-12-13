# 🐈 Pixel Cat

**A pixel cat that lives on your Windows desktop.** It walks along the bottom of your screen, chases a fish you can throw, sleeps at night, naps in the day, and gets annoyed if you poke it.

Every pixel is drawn in code, and the window is invisible to your mouse except on the cat and the fish.

**Not building it yourself? [Download the latest .exe](https://github.com/muhammed-a-coder/Pixel-Cat/releases/latest).**

---

## ⚡ Quick Start

Requires **Node.js 18+**.

```bash
git clone https://github.com/muhammed-a-coder/Pixel-Cat.git
cd Pixel-Cat
npm install
npm start
```

The cat appears on the bottom edge of your screen, above the taskbar.

**Keys:** `1`-`5` switch the look. Left click pets it, right click pokes it. Drag the fish to hold it, let go to throw it. The tray icon has the looks and Quit.

**Build the .exe.** After `npm install`, one command:

```bash
npm run dist
```

The exe lands in `dist/` as `Pixel-Cat-1.0.0.exe`. Double click it and the cat is on your screen, no terminal needed.

It is unsigned, so Windows shows a SmartScreen warning the first time: click **More info**, then **Run anyway**.

---

## 🧭 What It Does

1. **Stands on the desktop.** The window is the display's work area, the rectangle Windows leaves after the taskbar wherever you docked it, and the cat stands on the bottom edge of it. It never takes focus and stays out of the taskbar. By default it is a normal window, not a top-most one: open another window over that part of the screen and the cat is hidden behind it, and you cannot click it through that window. That is on purpose. If you want it floating above everything, tick **Always on top** in the tray menu.
2. **Lets the mouse through.** Every transparent pixel is click-through, so the window is there without being in the way. The cursor only lands on the cat's body and on the fish: the renderer hit-tests the exact pixels it just painted and turns the window interactive only while the cursor is on them.
3. **Walks.** When nothing is happening it idles, then wanders left or right along the bottom with a four-frame walk cycle, a body bob and a swaying tail.
4. **Chases the fish.** Drag the fish and hold it: the cat runs at it and paws at it, but never eats it out of your hand. Throw the fish and the cat runs to where it is going to land, then catches it. A new fish appears a moment later so the toy is never lost.
5. **Sleeps at night.** From 22:00 to 07:00 it is curled up asleep, with little Zs drifting up.
6. **Naps in the day.** Every two to seven minutes it takes a nap of about ten minutes, then gets up by itself.
7. **Gets annoyed.** Pet it or poke it while it sleeps and each one counts. Five and it wakes up. Leave it alone for six seconds and it settles back down.
8. **Comes in five looks.** Ginger Tabby, Tuxedo, Cream Calico, Shadow and Snow, from the tray menu or the number keys.

---

## 🛠️ Built With

- Electron (transparent frameless window, tray menu with the looks and an always-on-top toggle, and mouse ignoring for the click-through)
- Plain JavaScript, HTML and canvas (no framework, no build step, no API keys, no accounts)
- Node's built-in test runner (the 24 tests, no test framework)
- A headless Chrome script for the screenshots and the art sheet

---

## 📝 Notes

- **Windows is untested.** It was built and run on Linux: the 24 tests pass with `npm test`, and the Electron shell boots under a virtual display and reports its work area, its window bounds and a live frame of its own window. The Windows-only parts (transparent window compositing, mouse forwarding, the tray icon, a real taskbar and a second monitor) have not run on real Windows yet.
- **Size.** `PET_SCALE=4 npm start` makes the cat bigger. The default is 2 and the ceiling is 12.
- **Not on top of your apps.** The pet is a normal desktop window. True "under the icons, above the wallpaper" placement needs the window reparented into the Windows desktop (`WorkerW`), which this app does not do, so anything covering that part of the screen hides the cat. Use the tray's **Always on top** checkbox when you do want it floating.
- **The art is data.** Each frame is an index map into palette slots, so a look is just a colour table. Another animal later means new frames, not new code.

---

## 📄 License

MIT License with Attribution. Reuse is fine, but you must give visible credit to [muhammed-a-coder](https://github.com/muhammed-a-coder). See [LICENSE](LICENSE).

**Author:** [Muhammed Azzouz Ali](https://github.com/muhammed-a-coder)
