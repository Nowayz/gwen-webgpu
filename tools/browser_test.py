"""Drives the demos in headless Chrome with real mouse and keyboard events and checks what the GUI did.

Requires: pip install playwright pillow, Chrome (set CHROME to its path), and `npm install` for three.js.
Run: python3 tools/browser_test.py            compare screenshots against test/screenshots
     python3 tools/browser_test.py --update   rewrite the screenshot baselines

Screenshot baselines depend on the machine's fonts and GPU; they are made with headless Chrome's
software WebGPU adapter (the flags in tools/browser.py) and are meant for that setup.
"""
import sys, asyncio, os, base64, io
from playwright.async_api import async_playwright
from PIL import Image, ImageChops
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from browser import ROOT, CHROME, ARGS, OUT as SHOTS, server as serve

BASELINES = os.path.join(ROOT, "test", "screenshots")
UPDATE = "--update" in sys.argv
os.makedirs(BASELINES, exist_ok=True)
OY = 34  # height of the HTML bar above the canvas
fails = []
def check(name, cond, detail=""):
    print(("PASS " if cond else "FAIL ") + name + (f"  [{detail}]" if detail and not cond else ""))
    if not cond: fails.append(name)

def compare(name, png):
    """Compares a screenshot with its baseline: at most 0.3% of pixels may differ by more than a little."""
    path = os.path.join(BASELINES, name + ".png")
    open(os.path.join(SHOTS, name + ".png"), "wb").write(png)
    if UPDATE or not os.path.exists(path):
        open(path, "wb").write(png)
        print(f"     (baseline {'updated' if UPDATE else 'created'}: {name})")
        return
    a, b = Image.open(io.BytesIO(png)).convert("RGB"), Image.open(path).convert("RGB")
    if a.size != b.size:
        return check(f"screenshot {name} matches baseline", False, f"size {a.size} != {b.size}")
    diff = ImageChops.difference(a, b).convert("L").point(lambda v: 255 if v > 24 else 0)
    bad = sum(1 for v in diff.getdata() if v)
    ratio = bad / (a.size[0] * a.size[1])
    if ratio > 0.003: diff.save(os.path.join(SHOTS, name + "-diff.png"))
    check(f"screenshot {name} matches baseline", ratio <= 0.003, f"{bad} pixels differ ({ratio:.2%}); see tools/out/{name}-diff.png")

async def main():
    with serve() as base:
        async with async_playwright() as p:
            b = await p.chromium.launch(executable_path=CHROME, headless=True, args=ARGS)
            pg = await (await b.new_context(viewport={"width": 1024, "height": 768})).new_page()
            errors = []
            pg.on("pageerror", lambda e: errors.append(str(e)))
            pg.on("console", lambda m: errors.append(m.text) if m.type == "error" and "404" not in m.text else None)
            await pg.goto(base + "/demo/index.html")
            await pg.wait_for_function("globalThis.app && !canvas._layoutWanted", timeout=30000)
            await pg.add_script_tag(path=os.path.join(ROOT, "tools", "snap.js"))
            await pg.evaluate("""() => { globalThis.log = []; app.hooks.onPrint = t => log.push(t);
                globalThis.at = c => { const p = c.localPosToCanvas(0, 0); return [p.x + c.width / 2, p.y + c.height / 2]; };
                globalThis.find = (root, pred) => { if (pred(root)) return root; for (const c of root.children) { const f = find(c, pred); if (f) return f; } return null; };
                globalThis.rendered = 0; host.onFrame = (h, r) => { if (r) rendered++; }; }""")
            ev = pg.evaluate
            async def click(x, y, **kw): await pg.mouse.click(x, y + OY, **kw); await pg.wait_for_timeout(120)
            async def center(expr): return await ev(f"at({expr})")
            async def click_c(expr, **kw):
                x, y = await center(expr); await click(x, y, **kw)

            # --- navigation through the collapsible list by clicking
            await click_c("find(app.list, c => c.name === 'Button')")
            await pg.wait_for_function("!canvas._layoutWanted", timeout=10000)
            check("click list entry switches page", await ev("app.currentName") == "Button")

            # --- button press / down / up events, hover state
            await click_c("app.pages.Button.getChildren()[0]")
            log = await ev("log.splice(0)")
            check("button onDown/onPress/onUp fire in order", [l.split(' (')[0] for l in log[-3:]] == ["Button Down", "Button Pressed", "Button Up"], str(log))
            x, y = await center("app.pages.Button.getChildren()[0]")
            await pg.mouse.move(x, y + OY); await pg.wait_for_timeout(80)
            check("hover tracked", await ev("app.pages.Button.getChildren()[0].isHovered"))
            await click_c("app.pages.Button.getChildren()[3]")
            check("toggle button toggles", await ev("app.pages.Button.getChildren()[3].toggleState") is True)
            await click_c("app.pages.Button.getChildren()[4]"); log = await ev("log.splice(0)")
            check("disabled button ignores clicks", not any("Pressed" in l for l in log), str(log))
            # tooltip
            x, y = await center("app.pages.Button.getChildren()[5]")
            await pg.mouse.move(x, y + OY); await pg.mouse.move(x + 2, y + OY + 1); await pg.wait_for_timeout(150)
            check("tooltip waits before showing", not await ev("G.ToolTip.active"))
            await pg.wait_for_timeout(600)
            check("tooltip activates on hover", await ev("G.ToolTip.active"))
            # accelerator
            await pg.keyboard.press("Control+b"); await pg.wait_for_timeout(100); log = await ev("log.splice(0)")
            check("accelerator Ctrl+B presses button", "Accelerated press" in log, str(log))

            # --- text box: focus, typing, caret keys, selection, clipboard
            await ev("app.select('TextBox')"); await pg.wait_for_timeout(200)
            tb = "app.pages.TextBox.getChildren().find(c => c instanceof G.TextBox)"
            await click_c(tb)
            check("click focuses text box", await ev(f"{tb}.hasFocus"))
            await pg.keyboard.press("Control+a"); await pg.keyboard.type("Hello WebGPU"); await pg.wait_for_timeout(100)
            check("select all + typing replaces text", await ev(f"{tb}.text") == "Hello WebGPU", await ev(f"{tb}.text"))
            await pg.keyboard.press("Home"); await pg.keyboard.press("Delete"); await pg.keyboard.press("End"); await pg.keyboard.press("Backspace"); await pg.keyboard.type("!")
            await pg.wait_for_timeout(100)
            check("home/delete/end/backspace edit correctly", await ev(f"{tb}.text") == "ello WebGP!", await ev(f"{tb}.text"))
            await pg.keyboard.press("Shift+Home"); await pg.wait_for_timeout(60)
            check("shift+home selects", await ev(f"{tb}.selection") == "ello WebGP!", await ev(f"{tb}.selection"))
            await pg.keyboard.press("Control+c"); await pg.keyboard.press("End"); await pg.keyboard.press("Control+v"); await pg.wait_for_timeout(150)
            check("copy / paste through clipboard events", await ev(f"{tb}.text") == "ello WebGP!ello WebGP!", await ev(f"{tb}.text"))
            # Key repeat is the system's own: each repeated keydown moves once, and nothing moves in between.
            before = await ev(f"{tb}.cursorPos")
            await pg.keyboard.down("ArrowLeft"); await pg.wait_for_timeout(700)
            check("a held key waits for the system's repeat", await ev(f"{tb}.cursorPos") == before - 1, str(await ev(f"{tb}.cursorPos")))
            for _ in range(6): await pg.keyboard.down("ArrowLeft")
            await pg.keyboard.up("ArrowLeft")
            check("held key repeats", await ev(f"{tb}.cursorPos") == before - 7, str(await ev(f"{tb}.cursorPos")))
            await pg.keyboard.press("Tab"); await pg.wait_for_timeout(100)
            check("tab moves focus to next text box", await ev(f"G.State.keyboardFocus !== {tb} && G.State.keyboardFocus instanceof G.TextBox"))
            num = "app.pages.TextBox.getChildren().find(c => c instanceof G.TextBoxNumeric)"
            await click_c(num); await pg.keyboard.press("Control+a"); await pg.keyboard.type("12ab.5.7-"); await pg.wait_for_timeout(100)
            check("numeric box filters input", await ev(f"{num}.text") == "12.57", await ev(f"{num}.text"))
            # drag selection with the mouse
            box = await ev(f"(() => {{ const p = {tb}.localPosToCanvas(0,0); return [p.x, p.y, {tb}.width, {tb}.height]; }})()")
            await pg.mouse.move(box[0] + 6, box[1] + 10 + OY); await pg.mouse.down(); await pg.mouse.move(box[0] + 60, box[1] + 10 + OY, steps=4); await pg.mouse.up(); await pg.wait_for_timeout(100)
            check("mouse drag selects text", len(await ev(f"{tb}.selection")) > 3, await ev(f"{tb}.selection"))

            # --- multiline editing
            await ev("app.select('LabelMultiline')"); await pg.wait_for_timeout(200)
            ml = "app.pages.LabelMultiline.getChildren().find(c => c instanceof G.TextBoxMultiline)"
            await click_c(ml); await pg.keyboard.press("Control+a"); await pg.keyboard.type("one"); await pg.keyboard.press("Enter"); await pg.keyboard.type("two"); await pg.wait_for_timeout(120)
            check("multiline return inserts newline", await ev(f"{ml}.text") == "one\ntwo", repr(await ev(f"{ml}.text")))
            await pg.keyboard.press("ArrowUp"); await pg.keyboard.type("X"); await pg.wait_for_timeout(100)
            check("arrow up moves to previous line", await ev(f"{ml}.text") == "oneX\ntwo", repr(await ev(f"{ml}.text")))

            # --- sliders: drag knob, click track, keyboard
            await ev("app.select('Slider')"); await pg.wait_for_timeout(200)
            sl = "app.pages.Slider.getChildren()[0]"
            x, y = await center(f"{sl}._bar")
            await pg.mouse.move(x, y + OY); await pg.mouse.down(); await pg.mouse.move(x + 60, y + OY, steps=5); await pg.mouse.up(); await pg.wait_for_timeout(100)
            v = await ev(f"{sl}.value")
            check("dragging slider knob changes value", 60 < v < 80, str(v))
            notch = "app.pages.Slider.getChildren()[1]"
            p0 = await ev(f"(() => {{ const p = {notch}.localPosToCanvas(0,0); return [p.x, p.y]; }})()")
            await click(p0[0] + 100, p0[1] + 10)
            v = await ev(f"{notch}.value")
            check("clicking notched slider snaps to notch", abs(v / 10 - round(v / 10)) < 1e-6 and v > 50, str(v))

            # --- check box, radio, numeric up/down
            await ev("app.select('Checkbox')"); await pg.wait_for_timeout(150)
            await click_c("app.pages.Checkbox.getChildren()[0]")
            check("check box checks", await ev("app.pages.Checkbox.getChildren()[0].checked") is True)
            await click_c("app.pages.Checkbox.getChildren()[1].label")
            check("clicking label toggles labelled check box", await ev("app.pages.Checkbox.getChildren()[1].checked") is True)
            await ev("app.select('RadioButton')"); await pg.wait_for_timeout(150)
            rc = "app.pages.RadioButton.getChildren()[0]"
            await click_c(f"{rc}.children[1].radioButton"); await click_c(f"{rc}.children[2].radioButton")
            check("radio buttons are exclusive", await ev(f"{rc}.children.map(c => c.checked)") == [False, False, True, False], str(await ev(f"{rc}.children.map(c => c.checked)")))
            await ev("app.select('Numeric')"); await pg.wait_for_timeout(150)
            n = "app.pages.Numeric.getChildren()[0]"
            await click_c(f"find({n}, c => c.up === true)"); await click_c(f"find({n}, c => c.up === true)"); await click_c(f"find({n}, c => c.up === false)")
            check("numeric up/down buttons step", await ev(f"{n}.value") == 51, str(await ev(f"{n}.value")))

            # --- combo box
            await ev("app.select('ComboBox')"); await pg.wait_for_timeout(150)
            cb = "app.pages.ComboBox.getChildren()[0]"
            await click_c(cb)
            check("combo opens its list", await ev(f"{cb}.isMenuOpen"))
            await click_c(f"{cb}.items[3]")
            check("picking an item selects it and closes the list", await ev(f"[{cb}.selectedItem.text, {cb}.isMenuOpen, {cb}.text]") == ["Four Legs", False, "Four Legs"])
            await pg.keyboard.press("ArrowDown"); await pg.wait_for_timeout(80)
            check("arrow key changes combo selection", await ev(f"{cb}.text") == "Five Birds", await ev(f"{cb}.text"))
            await click_c(cb); await click(600, 400)
            check("clicking elsewhere closes menus", not await ev(f"{cb}.isMenuOpen"))

            # --- menu strip, submenus, context menu
            await ev("app.select('MenuStrip')"); await pg.wait_for_timeout(150)
            strip = "app.pages.MenuStrip.getChildren().find(c => c instanceof G.MenuStrip)"
            await click_c(f"{strip}.items[0]")
            check("menu title opens menu", await ev(f"{strip}.items[0].isMenuOpen"))
            x, y = await center(f"{strip}.items[2]"); await pg.mouse.move(x, y + OY); await pg.wait_for_timeout(120)
            check("hovering another title switches menus", await ev(f"[{strip}.items[0].isMenuOpen, {strip}.items[2].isMenuOpen]") == [False, True])
            x, y = await center(f"{strip}.items[2].menu.items[1]"); await pg.mouse.move(x, y + OY); await pg.wait_for_timeout(150)
            check("hovering item opens submenu", await ev(f"{strip}.items[2].menu.items[1].isMenuOpen"))
            await ev("log.splice(0)")
            await click_c(f"{strip}.items[2].menu.items[1].menu.items[0]"); log = await ev("log.splice(0)")
            check("choosing submenu item fires and closes all", log == ["Menu Selected: Two.One"] and not await ev(f"{strip}.isMenuOpen"), str(log))
            await pg.keyboard.press("Control+q"); await pg.wait_for_timeout(100); log = await ev("log.splice(0)")
            check("menu accelerator Ctrl+Q", log == ["Menu Selected: Quit"], str(log))
            await click(500, 300, button="right")
            check("right click opens context menu", await ev("canvas.children.at(-1) instanceof G.Menu && !canvas.children.at(-1).hidden"))
            await click_c("canvas.children.at(-1).items[1]"); log = await ev("log.splice(0)")
            check("context menu item fires", log == ["Menu Selected: Copy"], str(log))
            await pg.wait_for_timeout(100)
            check("delete-on-close menu is destroyed", await ev("!(canvas.children.at(-1) instanceof G.Menu && canvas.children.at(-1).deleteOnClose)"))

            # --- list box (virtualised): click, shift-click range, keyboard, wheel, thumb drag
            await ev("app.select('ListBox')"); await pg.wait_for_timeout(200)
            lb = "app.pages.ListBox.getChildren()[0]"
            await click_c(f"{lb}.controlForRow({lb}.rows[2])")
            check("clicking a row selects it", await ev(f"{lb}.selectedRows.map(r => r.getText(0))") == ["Yellow"])
            await pg.keyboard.down("Shift"); await click_c(f"{lb}.controlForRow({lb}.rows[4])"); await pg.keyboard.up("Shift")
            check("shift-click selects a range", await ev(f"{lb}.selectedRows.map(r => r.getText(0))") == ["Yellow", "Orange", "Brown"], str(await ev(f"{lb}.selectedRows.map(r => r.getText(0))")))
            await pg.keyboard.down("Control"); await click_c(f"{lb}.controlForRow({lb}.rows[3])"); await pg.keyboard.up("Control")
            check("ctrl-click toggles one row", await ev(f"{lb}.selectedRows.map(r => r.getText(0))") == ["Yellow", "Brown"], str(await ev(f"{lb}.selectedRows.map(r => r.getText(0))")))
            await click_c(f"{lb}.controlForRow({lb}.rows[2])"); await pg.keyboard.press("ArrowDown"); await pg.keyboard.press("ArrowDown"); await pg.wait_for_timeout(80)
            check("arrow keys move list selection", await ev(f"{lb}.selectedRow.getText(0)") == "Brown", await ev(f"{lb}.selectedRow.getText(0)"))
            await ev(f"{lb}.scrollToTop()"); await pg.wait_for_timeout(80)
            x, y = await center(lb); await pg.mouse.move(x, y + OY); await pg.mouse.wheel(0, 200); await pg.wait_for_timeout(120)
            check("mouse wheel scrolls list", await ev(f"{lb}._body.scrollY") > 0)
            await ev(f"{lb}.scrollToTop()"); await pg.wait_for_timeout(80)
            x, y = await center(f"{lb}._body.verticalScrollBar.bar")
            await pg.mouse.move(x, y + OY); await pg.mouse.down(); await pg.mouse.move(x, y + OY + 40, steps=4); await pg.mouse.up(); await pg.wait_for_timeout(100)
            check("dragging scroll thumb scrolls", await ev(f"{lb}._body.verticalScrollBar.scrolledAmount") > 0.3, str(await ev(f"{lb}._body.verticalScrollBar.scrolledAmount")))

            # --- window: open, drag, resize, z-order, close, modal
            await ev("app.select('Window')"); await pg.wait_for_timeout(150)
            await click_c("app.pages.Window.getChildren()[0]"); await click_c("app.pages.Window.getChildren()[0]")
            wins = "canvas.children.filter(c => c instanceof G.WindowControl && /^Window \\d/.test(c.title))"
            check("two windows opened", await ev(f"{wins}.length") == 2)
            w0 = f"{wins}.find(w => w.title === 'Window 1')"
            pos = await ev(f"[{w0}.x, {w0}.y, {w0}.width, {w0}.height]")
            await pg.mouse.move(pos[0] + 40, pos[1] + 12 + OY); await pg.mouse.down(); await pg.mouse.move(pos[0] + 140, pos[1] + 62 + OY, steps=5); await pg.mouse.up(); await pg.wait_for_timeout(100)
            now = await ev(f"[{w0}.x, {w0}.y, {w0}.isOnTop]")
            check("dragging title bar moves window and raises it", now == [pos[0] + 100, pos[1] + 50, True], str(now))
            pos = await ev(f"[{w0}.x, {w0}.y, {w0}.width, {w0}.height]")
            await pg.mouse.move(pos[0] + pos[2] - 2, pos[1] + pos[3] - 2 + OY); await pg.mouse.down(); await pg.mouse.move(pos[0] + pos[2] + 48, pos[1] + pos[3] + 28 + OY, steps=5); await pg.mouse.up(); await pg.wait_for_timeout(100)
            size = await ev(f"[{w0}.width, {w0}.height]")
            check("dragging corner resizes window", size == [pos[2] + 50, pos[3] + 30], str(size))
            await click_c(f"find({w0}, c => c.name === 'closeButton')"); await pg.wait_for_timeout(150)
            check("close button destroys delete-on-close window", await ev(f"{wins}.length") == 1)
            await click_c("app.pages.Window.getChildren()[1]"); await pg.wait_for_timeout(120)
            await ev("log.splice(0)")
            x, y = await center("app.pages.Window.getChildren()[0]"); await click(x, y)
            check("modal window blocks clicks behind it", await ev(f"{wins}.length") == 1 and await ev("canvas.children.some(c => c instanceof G.Modal)"), str(await ev(f"{wins}.length")))
            await click_c("find(canvas.children.find(c => c instanceof G.Modal), c => c.name === 'closeButton')"); await pg.wait_for_timeout(150)
            check("closing modal window removes the blocker", not await ev("canvas.children.some(c => c instanceof G.Modal)"))
            await ev(f"{wins}.forEach(w => w.closeButtonPressed())"); await pg.wait_for_timeout(100)

            # --- tree
            await ev("app.select('TreeControl')"); await pg.wait_for_timeout(200)
            tree = "app.pages.TreeControl.getChildren()[0]"
            await click_c(f"{tree}.childNodes[0].button")
            check("clicking a tree node selects it", await ev(f"{tree}.childNodes[0].selected"))
            await click_c(f"{tree}.childNodes[2].button")
            check("selecting another node deselects the first", await ev(f"[{tree}.childNodes[0].selected, {tree}.childNodes[2].selected]") == [False, True])
            await click_c(f"{tree}.childNodes[1]._toggle")
            check("toggle button collapses node", not await ev(f"{tree}.childNodes[1].isOpen"))

            # --- tabs: switch, drag to reorder
            await ev("app.select('TabControl')"); await pg.wait_for_timeout(200)
            tabs = "app.pages.TabControl.getChildren().find(c => c instanceof G.TabControl)"
            await click_c(f"{tabs}.getTab(1)")
            check("clicking a tab shows its page", await ev(f"[{tabs}.currentButton.text, {tabs}.getTab(1).page.visible, {tabs}.getTab(0).page.visible]") == ["Controls", True, False])
            a = await center(f"{tabs}.getTab(0)"); c = await center(f"{tabs}.getTab(2)")
            await pg.mouse.move(a[0], a[1] + OY); await pg.mouse.down(); await pg.mouse.move(a[0] + 12, a[1] + OY, steps=3); await pg.mouse.move(c[0] + 8, c[1] + OY, steps=6); await pg.wait_for_timeout(80)
            dragging = await ev("!!G.DragAndDrop.currentPackage")
            # the dragged tab is hidden while in flight, so the others have closed up: see what is under the cursor now
            under = await ev(f"(() => {{ const s = {tabs}.tabStrip, m = G.Input.mousePosition, p = s.canvasPosToLocal(m.x, m.y), c = s.getControlAt(p.x, p.y); return [c.text, c.canvasPosToLocal(m.x, m.y).x > c.width / 2, G.DragAndDrop.hoveredControl === s, !!s._dropMarker]; }})()")
            await pg.mouse.up(); await pg.wait_for_timeout(150)
            order = await ev(f"{tabs}.tabStrip.buttons.map(b => b.text)")
            i = order.index("Home"); neighbour = order[i - 1] if under[1] else order[i + 1]
            check("dragging a tab reorders it next to the tab it was dropped on", dragging and under[2] and under[3] and neighbour == under[0] and order[0] == "Controls", f"{dragging} {under} {order}")
            check("drop marker is removed after the drop", not await ev(f"!!{tabs}.tabStrip._dropMarker") and not await ev(f"{tabs}.getTab(0).hidden"))

            # --- docking: drag a docked tab to the right edge to split it off into a new dock
            dock = "app.pages.TabControl.getChildren().find(c => c instanceof G.DockBase)"
            a = await center(f"{dock}.leftDock.tabControl.getTab(1)")
            d = await ev(f"(() => {{ const p = {dock}.localPosToCanvas(0,0); return [p.x, p.y, {dock}.width, {dock}.height]; }})()")
            await pg.mouse.move(a[0], a[1] + OY); await pg.mouse.down(); await pg.mouse.move(a[0] + 10, a[1] + OY - 10, steps=3)
            await pg.mouse.move(d[0] + d[2] - 12, d[1] + d[3] / 2 + OY, steps=6); await pg.wait_for_timeout(80)
            hover = await ev(f"[{dock}._drawHover, {dock}._hoverRect.w > 0]")
            await pg.mouse.up(); await pg.wait_for_timeout(200)
            res = await ev(f"[{dock}.leftDock.tabControl.tabCount, {dock}._docks.get(G.Pos.Right)?.tabControl.tabCount ?? 0, {dock}._docks.get(G.Pos.Right)?.tabControl.currentButton?.text]")
            check("dragging a tab to a dock edge creates a new docked group", hover == [True, True] and res == [1, 1, "Dock B"], f"{hover} {res}")
            # and drag the whole group back by its title bar
            a = await center(f"{dock}.rightDock.tabControl._titleBar")
            l = await center(f"{dock}.leftDock")
            await pg.mouse.move(a[0], a[1] + OY); await pg.mouse.down(); await pg.mouse.move(a[0] - 10, a[1] + OY + 4, steps=3)
            await pg.mouse.move(l[0], l[1] + OY, steps=6); await pg.wait_for_timeout(80); await pg.mouse.up(); await pg.wait_for_timeout(200)
            res = await ev(f"[{dock}.leftDock.tabControl.tabCount, {dock}._docks.get(G.Pos.Right).hidden]")
            check("dragging a dock's title bar merges it into another dock and hides the empty one", res == [2, True], str(res))

            # --- properties: edit text, checkbox, splitter drag
            await ev("app.select('Properties')"); await pg.wait_for_timeout(200)
            props = "app.pages.Properties.getChildren()[0]"
            await ev("log.splice(0)")
            await click_c(f"{props}.rows[0].property.textBox"); await pg.keyboard.type("Ada"); await pg.wait_for_timeout(100); log = await ev("log.splice(0)")
            check("editing a property fires onChange", log[-1:] == ["Property 'First Name' changed to 'Ada'"], str(log))
            sw = await ev(f"{props}.splitWidth")
            x, y = await center(f"{props}._splitter")
            await pg.mouse.move(x, y + OY); await pg.mouse.down(); await pg.mouse.move(x + 30, y + OY, steps=4); await pg.mouse.up(); await pg.wait_for_timeout(100)
            check("dragging the properties splitter resizes the name column", await ev(f"[{props}.splitWidth, {props}.rows[0].label.width]") == [sw + 30, sw + 30], str(await ev(f"[{props}.splitWidth, {props}.rows[0].label.width]")))

            # --- colour pickers
            await ev("app.select('ColorPicker')"); await pg.wait_for_timeout(250)
            hsv = "app.pages.ColorPicker.getChildren()[1]"
            p0 = await ev(f"(() => {{ const b = {hsv}._lerpBox, p = b.localPosToCanvas(0,0); return [p.x, p.y, b.width, b.height]; }})()")
            await click(p0[0] + p0[2] - 1, p0[1] + 1)
            col = await ev(f"(() => {{ const c = {hsv}.color; return [c.r, c.g, c.b]; }})()")
            check("clicking the top-right of the HSV square picks the pure hue", col[0] >= 250 and col[2] <= 8, str(col))
            await click(p0[0] + 2, p0[1] + p0[3] - 2)
            col = await ev(f"(() => {{ const c = {hsv}.color; return [c.r, c.g, c.b]; }})()")
            check("clicking the bottom of the HSV square picks black", max(col) < 12, str(col))

            # --- page control animation
            await ev("app.select('PageControl')"); await pg.wait_for_timeout(200)
            pc = "app.pages.PageControl.getChildren()[0]"
            await click_c(f"{pc}.nextButton"); await pg.wait_for_timeout(500)
            check("next page slides in and settles", await ev(f"[{pc}.pageNumber, {pc}.currentPage.x, {pc}.getPage(0).hidden, {pc}.label.text]") == [1, 0, True, "Page 2 of 4"], str(await ev(f"[{pc}.pageNumber, {pc}.currentPage.x, {pc}.getPage(0).hidden, {pc}.label.text]")))

            # --- keyboard: menu bar from the keyboard, Escape closing levels
            await ev("app.select('MenuStrip')"); await pg.wait_for_timeout(150)
            await click(700, 420); await pg.wait_for_timeout(80)
            await pg.keyboard.press("Alt"); await pg.wait_for_timeout(80)
            check("Alt activates the menu bar", await ev(f"G.State.keyboardFocus === {strip} && {strip}.highlighted === {strip}.items[0]"))
            await pg.keyboard.press("ArrowRight"); await pg.keyboard.press("ArrowDown"); await pg.wait_for_timeout(80)
            check("arrows move along the bar and open a menu", await ev(f"{strip}.items[1].isMenuOpen && G.State.keyboardFocus === {strip}.items[1].menu"))
            await pg.keyboard.press("ArrowLeft"); await pg.wait_for_timeout(60)
            check("left switches to the previous menu", await ev(f"{strip}.items[0].isMenuOpen && !{strip}.items[1].isMenuOpen"))
            await pg.keyboard.press("Escape"); await pg.wait_for_timeout(60)
            check("Escape closes the menu and returns to the bar", await ev(f"!{strip}.isMenuOpen && G.State.keyboardFocus === {strip}"))
            await pg.keyboard.press("Escape"); await pg.wait_for_timeout(60)
            check("a second Escape leaves the bar", await ev(f"G.State.keyboardFocus !== {strip} && !{strip}.highlighted"))
            await ev("log.splice(0)"); await pg.keyboard.press("F10"); await pg.keyboard.press("Enter"); await pg.keyboard.press("ArrowUp"); await pg.keyboard.press("Enter"); await pg.wait_for_timeout(100)
            log = await ev("log.splice(0)")
            check("F10, Return, Up, Return chooses the last item of the first menu", log == ["Menu Selected: Quit"], str(log))

            # --- combo box keys
            await ev("app.select('ComboBox')"); await pg.wait_for_timeout(150)
            await click_c(cb); await pg.keyboard.press("Escape"); await pg.wait_for_timeout(60)
            check("Escape closes the combo list and keeps the focus", await ev(f"!{cb}.isMenuOpen && G.State.keyboardFocus === {cb}"))
            await pg.keyboard.press("Alt+ArrowDown"); await pg.wait_for_timeout(60)
            check("Alt+Down opens the combo list", await ev(f"{cb}.isMenuOpen"))
            await pg.keyboard.press("ArrowUp"); await pg.keyboard.press("Enter"); await pg.wait_for_timeout(80)
            check("arrows and Return pick from the open list", await ev(f"[{cb}.isMenuOpen, {cb}.text]") == [False, "Four Legs"], str(await ev(f"[{cb}.isMenuOpen, {cb}.text]")))
            await pg.keyboard.type("s"); await pg.wait_for_timeout(60)
            check("typing selects by first letter", await ev(f"{cb}.text") == "Six Six Six", await ev(f"{cb}.text"))

            # --- text editing: undo, word movement, double and triple click
            await ev("app.select('TextBox')"); await pg.wait_for_timeout(150)
            await click_c(tb); await pg.keyboard.press("Control+a"); await pg.keyboard.type("alpha beta gamma"); await pg.wait_for_timeout(60)
            await pg.keyboard.press("Control+z"); await pg.wait_for_timeout(60)
            check("Ctrl+Z undoes the last word", await ev(f"{tb}.text") == "alpha beta ", repr(await ev(f"{tb}.text")))
            await pg.keyboard.press("Control+Shift+z"); await pg.wait_for_timeout(60)
            check("Ctrl+Shift+Z redoes", await ev(f"{tb}.text") == "alpha beta gamma", repr(await ev(f"{tb}.text")))
            await pg.keyboard.press("End"); await pg.keyboard.press("Control+ArrowLeft"); await pg.keyboard.press("Control+ArrowLeft"); await pg.wait_for_timeout(60)
            check("Ctrl+Left jumps by words", await ev(f"{tb}.cursorPos") == 6, str(await ev(f"{tb}.cursorPos")))
            await pg.keyboard.press("Control+Backspace"); await pg.wait_for_timeout(60)
            check("Ctrl+Backspace deletes a word", await ev(f"{tb}.text") == "beta gamma", repr(await ev(f"{tb}.text")))
            p0 = await ev(f"(() => {{ const t = {tb}; const c = t.getCharacterPosition(7); const p = t.localPosToCanvas(c.x, c.y + c.h / 2); return [p.x, p.y]; }})()")
            await pg.mouse.dblclick(p0[0], p0[1] + OY); await pg.wait_for_timeout(60)
            check("double-click selects a word", await ev(f"{tb}.selection") == "gamma", repr(await ev(f"{tb}.selection")))
            await pg.mouse.click(p0[0], p0[1] + OY, click_count=3); await pg.wait_for_timeout(60)
            check("triple-click selects the line", await ev(f"{tb}.selection") == "beta gamma", repr(await ev(f"{tb}.selection")))

            # --- modal window: Tab stays inside, Escape closes it
            await ev("app.select('Window')"); await pg.wait_for_timeout(150)
            await click_c("app.pages.Window.getChildren()[1]"); await pg.wait_for_timeout(120)
            for _ in range(3): await pg.keyboard.press("Tab")
            await pg.wait_for_timeout(60)
            check("Tab stays inside the modal window", await ev("canvas.children.find(c => c instanceof G.Modal).contains(G.State.keyboardFocus)"))
            await pg.keyboard.press("Escape"); await pg.wait_for_timeout(150)
            check("Escape closes the modal window", not await ev("canvas.children.some(c => c instanceof G.Modal)"))

            # --- shift+wheel scrolls sideways
            await ev("app.select('ScrollControl')"); await pg.wait_for_timeout(150)
            sc = "app.pages.ScrollControl.getChildren()[0]"
            x, y = await center(sc); await pg.mouse.move(x, y + OY)
            await pg.keyboard.down("Shift"); await pg.mouse.wheel(0, 120); await pg.keyboard.up("Shift"); await pg.wait_for_timeout(100)
            check("Shift+wheel scrolls horizontally", await ev(f"[{sc}.scrollX > 0, {sc}.scrollY === 0]") == [True, True], str(await ev(f"[{sc}.scrollX, {sc}.scrollY]")))
            await pg.mouse.wheel(120, 0); await pg.wait_for_timeout(100)
            check("a horizontal wheel scrolls horizontally", await ev(f"{sc}.scrollX") > 60, str(await ev(f"{sc}.scrollX")))

            # --- data grid: sort by header, resize by edge, filter by typing
            await ev("app.select('Data Grid')"); await pg.wait_for_timeout(250)
            grid = "app.pages['Data Grid'].getChildren().find(c => c instanceof G.DataGrid)"
            await click_c(f"{grid}._header.children[3]"); await pg.wait_for_timeout(150)
            check("clicking a header sorts", await ev(f"[{grid}.sortColumn.title, {grid}.sortDirection, {grid}.view[0].size <= {grid}.view[1].size]") == ["Size", 1, True])
            await click_c(f"{grid}._header.children[3]"); await pg.wait_for_timeout(150)
            check("clicking again reverses", await ev(f"[{grid}.sortDirection, {grid}.view[0].size >= {grid}.view[1].size]") == [-1, True])
            e = await ev(f"(() => {{ const h = {grid}._header.children[2], p = h.localPosToCanvas(h.width - 2, h.height / 2); return [p.x, p.y, h.column.w]; }})()")
            await pg.mouse.move(e[0], e[1] + OY); await pg.mouse.down(); await pg.mouse.move(e[0] + 50, e[1] + OY, steps=5); await pg.mouse.up(); await pg.wait_for_timeout(120)
            check("dragging a header edge resizes the column", abs(await ev(f"{grid}.columns[2].w") - (e[2] + 50)) <= 1, str(await ev(f"{grid}.columns[2].w")))
            await click_c("app.pages['Data Grid'].getChildren()[0].children[0]"); await pg.keyboard.type("Shader"); await pg.wait_for_timeout(400)
            check("typing in the search box filters the grid", await ev(f"[{grid}.rowCount, {grid}.view.every(r => r.kind === 'Shader')]") == [20000, True], str(await ev(f"{grid}.rowCount")))

            # --- tweak panel slider, toasts, dialogs, inspector
            await ev("app.select('Tweak Panel')"); await pg.wait_for_timeout(200)
            sl2 = "app.pages['Tweak Panel'].getChildren().find(c => c instanceof G.TweakPanel).controllers[0]._slider"
            p0 = await ev(f"(() => {{ const s = {sl2}, p = s.localPosToCanvas(0, s.height / 2); return [p.x, p.y, s.width]; }})()")
            await click(p0[0] + p0[2] * 0.75, p0[1])
            check("clicking a tweak slider sets the value", abs(await ev("app.pages['Tweak Panel'].getChildren().find(c => c instanceof G.TweakPanel).controllers[0].getValue()") - 3) < 0.1)
            await ev("app.select('Dialogs & Toasts')"); await pg.wait_for_timeout(150)
            await click_c("app.pages['Dialogs & Toasts'].getChildren()[4]"); await pg.wait_for_timeout(300)
            check("a toast appears", await ev("canvas.children.some(c => c.corner && c.children.length > 0)"))
            await ev("log.splice(0)")
            await click_c("app.pages['Dialogs & Toasts'].getChildren()[2]"); await pg.wait_for_timeout(150)
            await pg.keyboard.type("Lights"); await pg.keyboard.press("Enter"); await pg.wait_for_timeout(150)
            check("prompt dialog returns the typed text", (await ev("log.splice(0)")) == ['prompt → "Lights"'])
            await click_c("app.pages['Dialogs & Toasts'].getChildren()[1]"); await pg.wait_for_timeout(150); await pg.keyboard.press("Escape"); await pg.wait_for_timeout(150)
            check("Escape cancels a confirm dialog", (await ev("log.splice(0)")) == ["confirm → false"])
            await pg.keyboard.press("Control+Shift+KeyI"); await pg.wait_for_timeout(150)
            check("Ctrl+Shift+I shows the inspector", await ev("app.inspector.window.visible"))
            await pg.keyboard.press("Control+Shift+KeyI"); await pg.wait_for_timeout(100)

            # --- replay cache: a frame built from cached instances equals one drawn from scratch
            await ev("app.select('Inputs')"); await pg.wait_for_timeout(300)
            # Leave out what changes by itself: the status line, the log, toasts.
            quiet = "app.statusBar.hide(); app.output.clear(); canvas.children.filter(c => c.corner).forEach(c => c.dispose())"
            await ev(quiet); await pg.mouse.move(1000, 700); await pg.wait_for_timeout(200)
            a = await ev("snap()")
            await ev("renderer.replayEnabled = false"); b2 = await ev("snap()"); await ev("renderer.replayEnabled = true; app.statusBar.show()")
            ia, ib = (Image.open(io.BytesIO(base64.b64decode(u.split(",", 1)[1]))).convert("RGB") for u in (a, b2))
            diff = ImageChops.difference(ia, ib).getbbox()
            check("replayed frame is identical to a fully drawn one", diff is None, str(diff))

            # --- scrolling moves what was drawn before instead of drawing it again: the result has to be
            # the same picture, to the pixel, as drawing everything
            await ev("for (let i = 0; i < 150; i++) app.print('line ' + i + ' of a log that is long enough to be cut off at the right edge of the output panel, word after word after word')")
            shifted, wrong = 0, []
            for name, target in [("Data Grid", "find(app.current, c => c instanceof G.DataGrid)._body"), ("Tree View", "find(app.current, c => c instanceof G.TreeView)"), ("Code Editor", "find(app.current, c => c instanceof G.CodeEditor)"), ("ScrollControl", "app.current"), ("Data Grid", "app.output._list")]:
                await ev(f"app.select({name!r})"); await pg.wait_for_timeout(300)
                for step in [1, 7, 63, -5, 400, -33]:
                    r = await ev(f"""(async () => {{ const t = {target}; app.statusBar.hide(); await snap(canvas, renderer, {{ redraw: false }});
                        t.scrollY = Math.max(0, t.scrollY + {step});
                        const a = await snap(canvas, renderer, {{ redraw: false }}), stats = renderer.stats;
                        renderer.replayEnabled = false; const b = await snap(canvas, renderer); renderer.replayEnabled = true;
                        await snap(canvas, renderer, {{ redraw: false }}); app.statusBar.show();
                        return [a === b, stats.replayed, stats.quads]; }})()""")
                    shifted += r[1] > r[2] * 0.5
                    if not r[0]: wrong.append(f"{name} by {step}")
                await ev(f"{target}.scrollY = 0")
            check("a scrolled frame replayed with a shift is identical to a fully drawn one (30 cases)", not wrong, ", ".join(wrong))
            check("and most of such a frame is replayed", shifted >= 20, str(shifted))

            # --- moving a floating window replays its recorded quads at the new position (exact pixels, zero cache rebuild)
            moved_win = await ev("""(async () => {
                app.statusBar.hide();
                const w = new G.WindowControl(canvas); w.title = 'Drag Replay'; w.setBounds(40, 50, 220, 140); w.cacheToTexture = true;
                new G.Button(w).set({ text: 'OK', dock: G.Pos.Top, height: 28 });
                await snap(canvas, renderer);
                await snap(canvas, renderer, { redraw: false });
                w.setPos(190, 140);
                const a = await snap(canvas, renderer, { redraw: false }), stats = { ...renderer.stats };
                renderer.replayEnabled = false; const b = await snap(canvas, renderer); renderer.replayEnabled = true;
                w.dispose(); app.statusBar.show();
                return [a === b, stats.passes, stats.replayed, stats.quads - (canvas.drawBackground ? 1 : 0)];
            })()""")
            check("a moved window replayed with a shift is identical to a fully drawn one", moved_win[0], str(moved_win))
            check("and moving a cached window takes one pass with full replay", moved_win[1] == 1 and moved_win[2] == moved_win[3], str(moved_win))

            # --- the controls for large data, through real input
            await ev("setSkin('dark'); app.select('Code Editor')"); await pg.wait_for_timeout(300)
            ed = "find(app.current, c => c instanceof G.CodeEditor)"
            await ev(f"{ed}.scrollY = 0"); await pg.wait_for_timeout(200)
            x, y = await ev(f"(() => {{ const e = {ed}, row = e.rowFor(1), p = row.localPosToCanvas(e._metrics.gutter + 2, 5); return [p.x, p.y]; }})()")
            await click(x, y)
            check("click puts the caret in the code editor", await ev(f"{ed}.hasFocus && {ed}.caret.line") == 1)
            await pg.keyboard.type("let answer = 42;"); await pg.keyboard.press("Enter"); await pg.wait_for_timeout(150)
            check("typing and Enter edit the text", await ev(f"[{ed}.getLine(1), {ed}.caret.line]") == ["let answer = 42;", 2], str(await ev(f"{ed}.getLine(1)")))
            await pg.keyboard.press("Control+z"); await pg.keyboard.press("Control+z"); await pg.keyboard.press("Control+z"); await pg.keyboard.press("Control+z"); await pg.keyboard.press("Control+z"); await pg.wait_for_timeout(150)
            check("undo takes it back", await ev(f"{ed}.getLine(1)") == "struct Uniforms {", str(await ev(f"{ed}.getLine(1)")))
            await ev(f"{ed}.text = Array.from({{ length: 300000 }}, (_, i) => 'let v' + i + ' = ' + i + '; // line').join('\\n')"); await pg.wait_for_timeout(300)
            took = await ev(f"(async () => {{ const e = {ed}; e.setCaret(299999, 3); await new Promise(requestAnimationFrame); const t = performance.now(); for (let i = 0; i < 30; i++) {{ canvas.inputCharacter('x'); await new Promise(requestAnimationFrame); }} return (performance.now() - t) / 30; }})()")
            check("a keystroke at the end of 300,000 lines is a frame", took < 40, f"{took:.1f} ms per frame")

            await ev("app.select('Timeline')"); await pg.wait_for_timeout(300)
            tl = "find(app.current, c => c instanceof G.Timeline)"
            x, y = await ev(f"at({tl}._lanes)")
            before = await ev(f"{tl}.range")
            await pg.mouse.move(x, y + OY); await pg.mouse.wheel(0, -240); await pg.wait_for_timeout(200)
            after = await ev(f"{tl}.range")
            check("the wheel zooms the timeline about the pointer", (after[1] - after[0]) < (before[1] - before[0]) * 0.8, str(after))
            await pg.mouse.down(); await pg.mouse.move(x - 120, y + OY, steps=4); await pg.mouse.up(); await pg.wait_for_timeout(150)
            check("dragging pans it", (await ev(f"{tl}.range"))[0] > after[0], str(await ev(f"{tl}.range")))
            await ev(f"{tl}.zoomToFit()"); await pg.wait_for_timeout(200)
            check("67,000 spans zoomed out draw as at most a mark per pixel", (await ev("renderer.stats.quads")) < 6000, str(await ev("renderer.stats")))

            await ev("app.select('Pickers')"); await pg.wait_for_timeout(300)
            dd = "find(app.current, c => c instanceof G.DropDown)"
            await click_c(dd)
            check("a click opens the drop-down with a million options", await ev(f"{dd}.isOpen && {dd}._popup.list._body._pool.length < 20"))
            await pg.keyboard.type("mesh_00z"); await pg.wait_for_timeout(600)
            check("typing narrows it to the seven that match", await ev(f"{dd}._popup.list.rowCount") == 7, str(await ev(f"{dd}._popup.list.rowCount")))
            await pg.keyboard.press("ArrowDown"); await pg.keyboard.press("Enter"); await pg.wait_for_timeout(150)
            check("Down and Return choose the second", await ev(f"[{dd}.isOpen, {dd}.text]") == [False, "mesh_00z6"], str(await ev(f"{dd}.text")))
            await pg.keyboard.press("Control+Shift+P"); await pg.wait_for_timeout(200)
            await pg.keyboard.type("tw"); await pg.wait_for_timeout(150); await pg.keyboard.press("Enter"); await pg.wait_for_timeout(150)
            log = await ev("log")
            check("the command palette runs a command found by two letters", "Command: View: Toggle Wireframe" in log, str(log[-3:]))

            await ev("app.select('Variable List')"); await pg.wait_for_timeout(300)
            vl = "find(app.current, c => c instanceof G.VariableList)"
            x, y = await center(vl)
            await pg.mouse.move(x, y + OY)
            jumps = await ev(f"""(async () => {{ const l = {vl}; l.scrollToIndex(1500000); await new Promise(requestAnimationFrame); await new Promise(requestAnimationFrame);
                let worst = 0;
                for (let k = 0; k < 24; k++) {{
                    const row = l.visibleRows.sort((a, b) => l.indexOf(a) - l.indexOf(b))[4], i = l.indexOf(row), before = row.localPosToCanvas(0, 0).y;
                    canvas.inputMouseWheel(k < 12 ? 120 : -120); await new Promise(requestAnimationFrame); await new Promise(requestAnimationFrame);
                    const now = l.rowFor(i); if (now) worst = Math.max(worst, Math.abs(Math.abs(now.localPosToCanvas(0, 0).y - before) - 120));
                }}
                return [worst, l.visibleRange[0]]; }})()""")
            check("rows of a variable-height list move by the wheel step and nothing else, both ways", jumps[0] <= 1 and jumps[1] > 1400000, str(jumps))

            await ev("app.select('Buffer View')"); await pg.wait_for_timeout(300)
            bv = "app.current.innerPanel.children.filter(c => c instanceof G.BufferView)"
            check("selecting in the table selects the same bytes in the hex view", await ev(f"JSON.stringify({bv}[0].selection) === JSON.stringify({bv}[1].selection) && {bv}[1].selection[0] === 64"), str(await ev(f"[{bv}[0].selection, {bv}[1].selection]")))
            await ev("app.select('Tree Grid')"); await pg.wait_for_timeout(300)
            tg = "find(app.current, c => c instanceof G.TreeGrid)"
            took = await ev(f"(async () => {{ const g = {tg}; const t = performance.now(); g.expandAll(); await new Promise(requestAnimationFrame); const n = g.rowCount; g.collapseAll(); await new Promise(requestAnimationFrame); return [n, performance.now() - t]; }})()")
            check("the tree grid opens and closes tens of thousands of rows in frames", took[0] > 40000 and took[1] < 400, str(took))
            await ev("setSkin('textured')")

            # --- carets in right-to-left and mixed text through OpenSlug + Bidi.js
            bidi_check = await ev("""(() => {
                const font = canvas.skin.defaultFont, out = {};
                for (const text of ["שלום עולם", "abc שלום def", "שלום 123 עולם", "مرحبا بالعالم", "Hello مرحبا שלום!"]) {
                    const o = renderer.textOffsets(font, text), w = renderer.measureText(font, text).x;
                    let lo = Infinity, hi = -Infinity;
                    for (const x of o) { if (x < lo) lo = x; if (x > hi) hi = x; }
                    out[text] = [+(lo).toFixed(2), +(hi).toFixed(2), w, o[0] > o[1] || text.startsWith('abc') || text.startsWith('Hello')];
                }
                return out; })()""")
            check("carets in RTL and mixed text stay within OpenSlug layout bounds and follow visual run order", all(v[0] >= -0.5 and abs((int(-(-v[1] // 1)) + 1) - v[2]) <= 1 and v[3] for v in bidi_check.values()), str(bidi_check))
            rtl = await ev("""(() => { const tb = new G.TextBox(canvas); tb.setBounds(300, 300, 200, 22); tb.text = 'שלום abc'; canvas.doThink(); tb.focus(); tb.cursorPos = 0;
                const key = k => { canvas.inputKey(k, true); canvas.inputKey(k, false); return tb.cursorPos; };
                const left = [key(G.Key.Left), key(G.Key.Left)], right = key(G.Key.Right);
                const o = renderer.textOffsets(tb._text.font, tb.text), p = tb._text.localPosToCanvas(o[3] + 0.5, 5);
                canvas.inputMouseMoved(p.x, p.y, 0, 0); canvas.inputMouseButton(0, true); canvas.inputMouseButton(0, false);
                const clicked = tb.cursorPos; tb.dispose(); return [left, right, clicked, o[0] > o[1] && o[1] > o[2]]; })()""")
            check("in right-to-left text the Left key moves the caret left, which is on in the text, and a click finds its letter", rtl == [[1, 2], 1, 3, True], str(rtl))

            # --- the GWEN sheet without its colour
            await ev("setSkin('gray'); app.select('Tree View')"); await pg.mouse.move(1000, 700); await pg.wait_for_timeout(400)
            coloured = await ev("""(() => { const seen = new Set(), found = [];
                const walk = (o, path) => { for (const [k, v] of Object.entries(o)) { if (v instanceof G.Color) { if (v.r !== v.g || v.g !== v.b) found.push(path + k); } else if (v && typeof v === 'object' && !seen.has(v)) { seen.add(v); walk(v, path + k + '.'); } } };
                walk(canvas.skin.colors, ''); return found; })()""")
            check("the gray skin's own colours are grays; what stands for data keeps its colour", coloured and all(c.split('.')[0] in ("toast", "console", "graph") for c in coloured), str(coloured))
            await ev("app.statusBar.hide(); app.output.clear()"); await pg.wait_for_timeout(100)
            gray = Image.open(io.BytesIO(base64.b64decode((await ev("snap()")).split(",", 1)[1]))).convert("RGB")
            red, green, blue = gray.split()
            check("a page drawn in it has no pixel with colour", ImageChops.difference(red, green).getbbox() is None and ImageChops.difference(green, blue).getbbox() is None)
            most = "(() => { const d = canvas.skin.texture.pixels.data; let m = 0; for (let i = 0; i < d.length; i += 4) m = Math.max(m, Math.max(d[i], d[i + 1], d[i + 2]) - Math.min(d[i], d[i + 1], d[i + 2])); return m; })()"
            check("nor has its sheet", await ev(most) == 0, str(await ev(most)))
            # Text in the gray skin can be read: measured in a frame, the darkest and the lightest pixel of a
            # category header and of a list entry, an alternate entry and the selected one.
            weak = await ev("""(async () => {
                const light = v => { const x = v / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; };
                const named = n => find(app.list, c => c.name === n), out = {};
                for (const [name, e] of [['header', find(app.list, c => c.text === 'Basic')], ['entry', named('Button')], ['alternate entry', named('Label')], ['selected entry', named('Tree View')]]) {
                    e.scrollIntoView(); canvas.doThink();
                    const url = await snap(), img = new Image(); img.src = url; await img.decode();
                    const c = new OffscreenCanvas(img.width, img.height).getContext('2d'); c.drawImage(img, 0, 0); const k = img.width / canvas.width;
                    const p = e.localPosToCanvas(0, 0), d = c.getImageData(Math.round(p.x * k) + 2, Math.round(p.y * k) + 2, Math.round(e.width * k) - 4, Math.round(e.height * k) - 4).data;
                    let lo = 255, hi = 0; for (let i = 0; i < d.length; i += 4) { lo = Math.min(lo, d[i]); hi = Math.max(hi, d[i]); }
                    out[name] = +((light(hi) + 0.05) / (light(lo) + 0.05)).toFixed(1);
                }
                find(app.list, c => c.text === 'Basic').scrollIntoView(); canvas.doThink();
                return out; })()""")
            check("text in the gray skin stands out from what it is written on (contrast of 4 or more)", all(v >= 4 for v in weak.values()), str(weak))
            await ev("setSkin('textured'); app.statusBar.show()"); await pg.wait_for_timeout(200)
            check("the skin in colour, loaded from the same file, keeps its colour", await ev(most) > 100, str(await ev(most)))

            # --- screenshots of the new controls in each skin family
            for skin, page in [("dark", "Inputs"), ("light", "Data Grid"), ("dark", "Tweak Panel"), ("gray", "Tweak Panel"), ("light", "Curves & Gradients"), ("textured", "Tree View"), ("dark", "Code Editor"), ("dark", "Timeline"), ("light", "Buffer View"), ("dark", "Tree Grid")]:
                if page == "Code Editor": await ev("(() => { const e = find(app.pages['Code Editor'], c => c instanceof G.CodeEditor); e.text = e.text.length > 5000 ? app.pages['Code Editor'].shader : e.text; })()")
                await ev(f"setSkin('{skin}'); app.select({page!r})"); await pg.mouse.move(1000, 700); await pg.wait_for_timeout(400)
                await ev(quiet); await pg.wait_for_timeout(100)
                url = await ev("snap()")
                compare(f"{skin}-{page.lower().replace(' & ', '-').replace(' ', '-')}", base64.b64decode(url.split(",", 1)[1]))
            await ev("setSkin('textured'); app.statusBar.show()")

            # --- idle: nothing should be laid out or drawn when nothing happens
            await ev("app.select('Button')"); await pg.mouse.move(700, 500); await pg.wait_for_timeout(600)
            idle = await ev("(async () => { rendered = 0; let passes = 0; const t = performance.now(); while (performance.now() - t < 1200) { await new Promise(requestAnimationFrame); passes += canvas.layoutPasses; } return [rendered, passes]; })()")
            check("idle GUI renders at most the 2 fps status tick and never lays out more", idle[0] <= 4 and idle[1] <= 8, str(idle))
            stats = await ev("renderer.stats")
            check("no DOM text overlay is installed", await ev("document.querySelector('.native-text') === null"))
            check("OpenSlug renders glyphs and shapes on the GPU", await ev("!!renderer.openSlug") and stats["slugVertices"] > 0 and stats["slugDrawCalls"] > 0, str(stats))
            await ev("setSkin('dark'); app.select('Data Grid')"); await pg.wait_for_timeout(300)
            flat_stats = await ev("renderer.stats")
            check("FlatSkin Data Grid frame renders exclusively through OpenSlug", flat_stats["slugDrawCalls"] > 0 and flat_stats["slugDrawCalls"] == flat_stats["drawCalls"], str(flat_stats))
            check("spatial batching coalesces FlatSkin Data Grid into minimal draw calls", flat_stats["drawCalls"] <= 4, str(flat_stats))
            check("WebGPURenderer configures an -srgb view format with Super and Weight disabled by default", await ev("renderer.format.endsWith('-srgb') && renderer.openSlug.linearVertexColor && renderer.slugWeight === false && renderer.slugSupersample === false"), str(await ev("[renderer.format, renderer.openSlug.linearVertexColor, renderer.slugWeight, renderer.slugSupersample]")))
            check("OpenSlug text disables Super sampling and optical Weight by default", (flat_stats["slugShaderFlags"] & 0x03) == 0 and flat_stats["backdropCopies"] == 0, str(flat_stats))
            # Verify painter's-order-preserving spatial batching with overlapping shapes, quads, and text,
            # plus replay invalidation when toggling slugWeight.
            batch_order = await ev("""(async () => {
                const d = renderer.device, W = 256, H = 128;
                const fmt = renderer.format.endsWith('-srgb') ? 'rgba8unorm-srgb' : 'rgba8unorm';
                const tex = d.createTexture({ size: [W, H], format: fmt, usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC });
                const font = canvas.skin.defaultFont;
                const prevScale = renderer.scale, prevPr = renderer.pixelRatio;
                renderer.scale = 1; renderer.pixelRatio = 1;
                renderer.output = { view: tex.createView(), texture: tex, width: W, height: H, format: fmt, clearColor: { r: 0, g: 0, b: 0, a: 1 } };
                renderer.begin();
                renderer.setRenderOffset(0, 0);
                renderer.setClipRegion(0, 0, W, H);
                // Layer 0: panel background (blue) + 4 non-overlapping buttons (shape + text interleaved)
                renderer.drawRoundedRect(0, 0, W, H, 0, new G.Color(20, 40, 80, 255));
                for (let k = 0; k < 4; k++) {
                    const bx = 8 + k * 60;
                    renderer.drawRoundedRect(bx, 8, 52, 28, 4, new G.Color(60, 70, 90, 255), new G.Color(120, 140, 170, 255), 1);
                    renderer.setDrawColor(new G.Color(255, 255, 255, 255));
                    renderer.renderText(font, bx + 6, 15, 'B' + k);
                }
                // 4-corner bilinear quad (green-tinted) over panel, then a red crosshair shape ON TOP of the quad
                renderer.drawGradientRect(12, 48, 80, 64, new G.Color(0, 220, 0, 255), new G.Color(0, 220, 40, 255), new G.Color(0, 180, 0, 255), new G.Color(0, 180, 40, 255));
                renderer.setDrawColor(new G.Color(240, 20, 20, 255));
                renderer.drawFilledRect(44, 72, 16, 16);
                // Floating opaque yellow modal overlapping button B0's text, with dark text on top
                renderer.drawRoundedRect(6, 6, 56, 32, 0, new G.Color(250, 220, 30, 255));
                renderer.setDrawColor(new G.Color(15, 15, 15, 255));
                renderer.renderText(font, 14, 15, 'TOP');
                renderer.end();
                const drawCalls = renderer.stats.drawCalls;
                renderer.output = null;
                renderer.scale = prevScale; renderer.pixelRatio = prevPr;
                const bpr = Math.ceil((W * 4) / 256) * 256;
                const buf = d.createBuffer({ size: bpr * H, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
                const enc = d.createCommandEncoder();
                enc.copyTextureToBuffer({ texture: tex }, { buffer: buf, bytesPerRow: bpr }, [W, H]);
                d.queue.submit([enc.finish()]);
                await buf.mapAsync(GPUMapMode.READ);
                const data = new Uint8Array(buf.getMappedRange()).slice();
                buf.unmap(); buf.destroy(); tex.destroy();
                const px = (x, y) => { const o = y * bpr + x * 4; return [data[o], data[o + 1], data[o + 2]]; };
                return {
                    drawCalls,
                    hsvBg: px(24, 60),        // green bilinear quad over blue panel
                    crosshair: px(52, 80),    // red shape over green quad
                    modalBg: px(58, 22),      // yellow modal over button B0
                    b1Bg: px(112, 22),        // untouched button B1 background
                };
            })()""")
            check(
                "spatial batching preserves exact painter's order across overlapping shapes, quads, and text",
                batch_order["drawCalls"] <= 6
                and batch_order["hsvBg"][1] > 170 and batch_order["hsvBg"][0] < 40
                and batch_order["crosshair"][0] > 200 and batch_order["crosshair"][1] < 40
                and batch_order["modalBg"][0] > 200 and batch_order["modalBg"][1] > 180 and batch_order["modalBg"][2] < 60
                and batch_order["b1Bg"][2] > 70,
                str(batch_order),
            )
            # Verify opt-in overlap-safe backdrop layer scheduling (slugWeight = 'auto'): non-overlapping controls
            # coalesce into 1 backdrop copy, while a floating overlay above text creates a separate backdrop layer.
            bd_layers = await ev("""(async () => {
                const prevSkin = document.getElementById('skin').value;
                const prevWeight = renderer.slugWeight;
                const prevSuper = renderer.slugSupersample;
                renderer.slugWeight = 'auto';
                const overlay = new G.Base(canvas); overlay.setBounds(0, 0, 500, 120);
                const bgA = new G.Base(overlay); bgA.setBounds(10, 10, 180, 32); bgA.render = s => { s.renderer.drawColor = new G.Color(47, 50, 55, 255); s.renderer.drawFilledRect(0, 0, 180, 32); };
                const tA = new G.Label(bgA); tA.setBounds(8, 6, 160, 20); tA.text = 'Disabled :D'; tA.textColor = new G.Color(95, 99, 107, 255);
                const bgB = new G.Base(overlay); bgB.setBounds(220, 10, 180, 32); bgB.render = s => { s.renderer.drawColor = new G.Color(255, 255, 255, 255); s.renderer.drawFilledRect(0, 0, 180, 32); };
                const tB = new G.Label(bgB); tB.setBounds(8, 6, 160, 20); tB.text = 'Amber Warn'; tB.textColor = new G.Color(232, 163, 23, 255);
                await snap(canvas, renderer);
                const copiesDisjoint = renderer.stats.backdropCopies;
                const autoFlags = renderer.stats.slugShaderFlags;
                // Add an overlapping floating box directly over tA with its own text on top
                const flt = new G.Base(overlay); flt.setBounds(20, 14, 140, 28); flt.render = s => { s.renderer.drawColor = new G.Color(240, 240, 240, 255); s.renderer.drawFilledRect(0, 0, 140, 28); };
                const tFlt = new G.Label(flt); tFlt.setBounds(8, 4, 120, 20); tFlt.text = 'On Top'; tFlt.textColor = new G.Color(20, 20, 20, 255);
                await snap(canvas, renderer);
                const copiesOverlap = renderer.stats.backdropCopies;
                // Compare backdrop vs adaptive on dark-mode Disabled :D (backdrop must NOT bloat light-on-dark gray!)
                flt.dispose();
                const urlBd = await snap(canvas, renderer);
                const d = renderer.device, el = document.getElementById('gui');
                const fmt = renderer.format.endsWith('-srgb') ? 'rgba8unorm-srgb' : 'rgba8unorm';
                const tex = d.createTexture({ size: [el.width, el.height], format: fmt, usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC });
                // Omit `texture` from output to force single-pass adaptive fallback
                renderer.output = { view: tex.createView(), width: el.width, height: el.height, format: fmt, clearColor: { r: 0.17, g: 0.18, b: 0.21, a: 1 } };
                canvas.redraw(); canvas.doThink(); canvas.renderCanvas();
                const copiesFallback = renderer.stats.backdropCopies;
                renderer.output = null; tex.destroy();
                overlay.dispose();
                renderer.slugWeight = prevWeight;
                renderer.slugSupersample = prevSuper;
                setSkin(prevSkin);
                return { copiesDisjoint, copiesOverlap, copiesFallback, autoFlags, hasUrl: urlBd.startsWith('data:image/png') };
            })()""")
            check("opt-in backdrop scheduler splits layers on text overlap and falls back cleanly without COPY_SRC texture", (bd_layers["autoFlags"] & 0x03) == 0x01 and bd_layers["copiesDisjoint"] >= 1 and bd_layers["copiesOverlap"] >= bd_layers["copiesDisjoint"] + 1 and bd_layers["copiesFallback"] == 0 and bd_layers["hasUrl"], str(bd_layers))
            # Verify renderer pixel snapping: fractional text x snaps identically to integer x,
            # 1px axis-aligned drawLine stays 1px crisp (both H & V), and wide drawRoundedRect borders stay 1px crisp.
            snap_check = await ev("""(async () => {
                const d = renderer.device, W = 256, H = 112;
                const fmt = renderer.format.endsWith('-srgb') ? 'rgba8unorm-srgb' : 'rgba8unorm';
                const tex = d.createTexture({ size: [W, H], format: fmt, usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC });
                const font = canvas.skin.defaultFont;
                const prevScale = renderer.scale, prevPr = renderer.pixelRatio;
                renderer.scale = 1; renderer.pixelRatio = 1;
                renderer.output = { view: tex.createView(), texture: tex, width: W, height: H, format: fmt, clearColor: { r: 1, g: 1, b: 1, a: 1 } };
                renderer.begin();
                renderer.setRenderOffset(0, 0);
                renderer.setClipRegion(0, 0, W, H);
                renderer.setDrawColor(G.Colors.Black);
                renderer.renderText(font, 10, 8, 'Abcdef');
                renderer.renderText(font, 10.4, 28.3, 'Abcdef');
                renderer.drawLine(10, 56, 60, 56, 1, G.Colors.Black);
                renderer.drawLine(80, 42, 80, 72, 1, G.Colors.Black);
                renderer.drawRoundedRect(10, 82, 220, 18, 4, G.Colors.White, G.Colors.Black, 1);
                renderer.end();
                renderer.output = null;
                renderer.scale = prevScale; renderer.pixelRatio = prevPr;
                const bpr = Math.ceil((W * 4) / 256) * 256;
                const buf = d.createBuffer({ size: bpr * H, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
                const enc = d.createCommandEncoder();
                enc.copyTextureToBuffer({ texture: tex }, { buffer: buf, bytesPerRow: bpr }, [W, H]);
                d.queue.submit([enc.finish()]);
                await buf.mapAsync(GPUMapMode.READ);
                const px = new Uint8Array(buf.getMappedRange()).slice();
                buf.unmap(); buf.destroy(); tex.destroy();
                const at = (x, y) => px[y * bpr + x * 4];
                let textDiff = 0;
                for (let dy = 0; dy < 16; dy++) for (let dx = 0; dx < 60; dx++) {
                    if (at(8 + dx, 6 + dy) !== at(8 + dx, 26 + dy)) textDiff++;
                }
                const hCol = [54, 55, 56, 57].map(y => at(35, y));
                const vRow = [78, 79, 80, 81].map(x => at(x, 57));
                const rrTop = [81, 82, 83].map(y => at(120, y));
                const rrBot = [98, 99, 100].map(y => at(120, y));
                const rrLeft = [9, 10, 11].map(x => at(x, 91));
                const rrRight = [228, 229, 230].map(x => at(x, 91));
                return { textDiff, hCol, vRow, rrTop, rrBot, rrLeft, rrRight };
            })()""")
            check("WebGPURenderer snaps fractional text origins, 1px lines, and rounded-rect borders to exact device pixels",
                  snap_check["textDiff"] == 0
                  and snap_check["hCol"].count(0) == 1 and snap_check["hCol"].count(255) == 3
                  and snap_check["vRow"].count(0) == 1 and snap_check["vRow"].count(255) == 3
                  and snap_check["rrTop"] == [255, 0, 255] and snap_check["rrBot"] == [255, 0, 255]
                  and snap_check["rrLeft"] == [255, 0, 255] and snap_check["rrRight"] == [255, 0, 255],
                  str(snap_check))
            await ev("setSkin('textured'); app.select('Button')"); await pg.wait_for_timeout(200)

            # --- a second, independent top-level canvas
            await ev("app.select('Window')"); await pg.wait_for_timeout(150)
            await click_c("app.pages.Window.getChildren()[2]")
            await pg.wait_for_function("[...document.querySelectorAll('canvas')].some(c => c.id !== 'gui' && c.width === 320)", timeout=15000)
            wc = await ev("(() => { const els = [...document.querySelectorAll('canvas')].filter(c => c.id !== 'gui'); return [els.length, els[0]?.style.position, els[0]?.width]; })()")
            check("WindowCanvas opens its own canvas element", wc == [1, "fixed", 320], str(wc))
            box = await ev("(() => { const r = [...document.querySelectorAll('canvas')].find(c => c.id !== 'gui').getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; })()")
            await pg.mouse.move(box[0] + 60, box[1] + 10); await pg.mouse.down(); await pg.mouse.move(box[0] + 110, box[1] + 50, steps=5); await pg.mouse.up(); await pg.wait_for_timeout(120)
            moved = await ev("(() => { const r = [...document.querySelectorAll('canvas')].find(c => c.id !== 'gui').getBoundingClientRect(); return [r.left, r.top]; })()")
            check("dragging its title bar moves the element", moved == [box[0] + 50, box[1] + 40], f"{box} -> {moved}")
            await pg.mouse.click(moved[0] + 320 - 20, moved[1] + 12); await pg.wait_for_timeout(200)
            check("its close button removes the element", await ev("document.querySelectorAll('canvas').length") == 1)

            # --- skin and scale switching
            await ev("app.select('Slider')")
            await pg.select_option("#skin", "simple"); await pg.select_option("#scale", "1.5"); await pg.wait_for_timeout(400)
            check("scale change resizes the logical canvas", await ev("[canvas.width, canvas.scale]") == [683, 1.5], str(await ev("[canvas.width, canvas.scale]")))
            x, y = await center("app.pages.Slider.getChildren()[0]._bar")
            await pg.mouse.move(x * 1.5, y * 1.5 + OY); await pg.mouse.down(); await pg.mouse.move(x * 1.5 + 30, y * 1.5 + OY, steps=4); await pg.mouse.up(); await pg.wait_for_timeout(100)
            check("input is mapped through the GUI scale", await ev("app.pages.Slider.getChildren()[0]._bar.isHovered"))
            url = await ev("snap()"); open(os.path.join(SHOTS, "simple-skin-1.5x.png"), "wb").write(base64.b64decode(url.split(",", 1)[1]))
            await pg.select_option("#skin", "textured"); await pg.select_option("#scale", "1"); await pg.wait_for_timeout(300)
            await ev("app.select('TabControl')"); await pg.wait_for_timeout(300)

            url = await ev("snap()"); open(os.path.join(SHOTS, "textured-skin.png"), "wb").write(base64.b64decode(url.split(",", 1)[1]))
            # --- two buttons held together: the second arrives as pointermove, and neither release may be lost
            await ev("app.select('Slider')"); await pg.wait_for_timeout(200)
            x, y = await center("app.pages.Slider.getChildren()[0]._bar")
            await pg.mouse.move(x, y + OY); await pg.mouse.down(button="left"); await pg.mouse.down(button="right"); await pg.wait_for_timeout(60)
            check("a second button pressed during a drag is seen", await ev("G.Input.isLeftMouseDown && G.Input.isRightMouseDown"))
            await pg.mouse.up(button="left"); await pg.wait_for_timeout(60)
            check("releasing the first of two held buttons ends its drag", await ev("G.State.mouseFocus === null && !G.Input.isLeftMouseDown && G.Input.isRightMouseDown"),
                  str(await ev("[String(G.State.mouseFocus?.constructor.name), G.Input.isLeftMouseDown, G.Input.isRightMouseDown]")))
            await pg.mouse.up(button="right"); await pg.wait_for_timeout(60)
            check("and the last one is released too", await ev("!G.Input.isRightMouseDown"))
            await ev("canvas.closeMenus()")
            # --- a modifier pressed while the canvas did not have the keyboard still counts for the click
            await ev("document.activeElement.blur()"); await pg.keyboard.down("Shift")
            seen = await ev("G.Input.isShiftDown")
            await pg.mouse.move(x, y + OY); await pg.mouse.down(); held = await ev("G.Input.isShiftDown"); await pg.mouse.up(); await pg.keyboard.up("Shift")
            check("Shift held before the canvas had the keyboard counts for the click", (seen, held, await ev("G.Input.isShiftDown")) == (False, True, False), str((seen, held)))
            # --- an element without a layout size keeps its backing store
            sizes = await ev("(() => { const el = host.element, w = el.width; el.style.display = 'none'; host.resize(); host.resize(); const hidden = el.width; el.style.display = ''; host.resize(); return [w, hidden, el.width]; })()")
            check("a hidden canvas keeps its backing store", sizes[0] == sizes[1] == sizes[2], str(sizes))
            await ev("app.select('TabControl')"); await pg.wait_for_timeout(200)
            # --- device loss: the renderer replaces its device and carries on
            old = await ev("(() => { globalThis.oldDevice = renderer.device; renderer.device.destroy(); return true; })()")
            await pg.wait_for_function("renderer.device !== oldDevice && !renderer.deviceLost", timeout=10000)
            await ev("app.select('Button')"); await pg.wait_for_timeout(300)
            url = await ev("snap()")
            img = Image.open(io.BytesIO(base64.b64decode(url.split(",", 1)[1]))).convert("RGB")
            check("after device loss the GUI renders again", len(img.resize((64, 48)).getcolors(4096) or []) > 20)

            check("no page errors", not errors, "; ".join(errors[:5]))
            await b.close()
            await theme_editor_check(p, base)
            await fractional_pixel_ratio(p, base)
            await three_overlay(p, base)
    print(f"\n{len(fails)} failed" if fails else "\nall passed")
    sys.exit(1 if fails else 0)

async def theme_editor_check(p, base):
    """Theme Studio batches into minimal draw calls and invalidates replay when slugWeight toggles."""
    b = await p.chromium.launch(executable_path=CHROME, headless=True, args=ARGS)
    pg = await (await b.new_context(viewport={"width": 1280, "height": 800})).new_page()
    errors = []
    pg.on("pageerror", lambda e: errors.append(str(e)))
    await pg.goto(base + "/demo/theme-editor.html")
    await pg.wait_for_function("globalThis.ready || globalThis.startupError", timeout=60000)
    check("Theme Studio starts cleanly", await pg.evaluate("!!globalThis.ready"), str(await pg.evaluate("String(globalThis.startupError)")))
    await pg.wait_for_timeout(200)
    res = await pg.evaluate("""(() => {
        canvas.redraw(); host.frame();
        const baseStats = { ...renderer.stats };
        // Toggling slugWeight must invalidate replay immediately on the next frame
        renderer.slugWeight = 'auto';
        canvas.redraw(); host.frame();
        const autoStats = { ...renderer.stats };
        renderer.slugWeight = false;
        canvas.redraw(); host.frame();
        const offStats = { ...renderer.stats };
        return { baseStats, autoStats, offStats };
    })()""")
    check("Theme Studio coalesces into minimal draw calls", 1 <= res["baseStats"]["drawCalls"] <= 16 and res["baseStats"]["slugVertices"] > 1000, str(res["baseStats"]))
    check("toggling slugWeight invalidates replay and engages backdrop compositing", (res["autoStats"]["slugShaderFlags"] & 0x01) == 1 and res["autoStats"]["backdropCopies"] >= 1 and res["autoStats"]["drawCalls"] <= 16 and (res["offStats"]["slugShaderFlags"] & 0x01) == 0 and res["offStats"]["backdropCopies"] == 0, str((res["autoStats"], res["offStats"])))
    check("no page errors in Theme Studio", not errors, "; ".join(errors[:3]))
    await b.close()

async def fractional_pixel_ratio(p, base):
    """At a fractional device pixel ratio the backing store matches the device pixels and the GUI's ratio stays put."""
    b = await p.chromium.launch(executable_path=CHROME, headless=True, args=ARGS)
    pg = await (await b.new_context(viewport={"width": 1001, "height": 701}, device_scale_factor=1.5)).new_page()
    await pg.goto(base + "/demo/index.html")
    await pg.wait_for_function("globalThis.app || globalThis.startupError", timeout=60000)
    err = await pg.evaluate("globalThis.startupError ? String(globalThis.startupError) : null")
    check("fractional pixel ratio demo starts", err is None, str(err))
    await pg.wait_for_timeout(300)
    ratios = set()
    for width in (1001, 1000, 937, 1002):
        await pg.set_viewport_size({"width": width, "height": 701}); await pg.wait_for_timeout(250)
        ratios.add(await pg.evaluate("renderer.pixelRatio"))
        exact = await pg.evaluate("(() => { const el = host.element, r = el.getBoundingClientRect(); return [el.width, Math.round(r.width * devicePixelRatio)]; })()")
        check(f"backing store matches the device pixels at width {width}", abs(exact[0] - exact[1]) <= 1, str(exact))
    check("the GUI's pixel ratio stays the display's while the window is resized", ratios == {1.5}, str(ratios))
    fits = await pg.evaluate("canvas.width * canvas.scale * renderer.pixelRatio >= host.element.width - 0.01")
    check("the logical canvas covers the element", fits)
    await b.close()

async def three_overlay(p, base):
    """The three.js overlay: shares the device, draws over three's frame, lets unused input through."""
    if not os.path.exists(os.path.join(ROOT, "node_modules", "three", "build", "three.webgpu.js")):
        print("SKIP three.js overlay (run npm install)")
        return
    b = await p.chromium.launch(executable_path=CHROME, headless=True, args=ARGS)
    pg = await (await b.new_context(viewport={"width": 1000, "height": 700})).new_page()
    errors = []
    pg.on("pageerror", lambda e: errors.append(str(e)))
    await pg.goto(base + "/demo/three.html")
    await pg.wait_for_function("globalThis.ready || globalThis.startupError", timeout=60000)
    check("three.js demo starts", await pg.evaluate("!!globalThis.ready"), str(await pg.evaluate("String(globalThis.startupError)")))
    await pg.wait_for_timeout(500)
    check("GUI and three.js share one GPUDevice", await pg.evaluate("gui.renderer.device === renderer.backend.device"))
    check("three.js overlay uses an -srgb view with Super and Weight disabled by default", await pg.evaluate("gui.renderer.format.endsWith('-srgb') && gui.renderer.openSlug.linearVertexColor && (gui.renderer.stats.slugShaderFlags & 0x03) === 0 && gui.renderer.stats.backdropCopies === 0"), str(await pg.evaluate("[gui.renderer.format, gui.renderer.openSlug.linearVertexColor, gui.renderer.stats.slugShaderFlags, gui.renderer.stats.backdropCopies]")))
    check("three.js overlay coalesces into minimal draw calls", await pg.evaluate("gui.renderer.stats.drawCalls >= 1 && gui.renderer.stats.drawCalls <= 12"), str(await pg.evaluate("gui.renderer.stats")))
    before = await pg.evaluate("camera.position.toArray()")
    await pg.mouse.move(650, 300); await pg.mouse.down(); await pg.mouse.move(760, 330, steps=6); await pg.mouse.up(); await pg.wait_for_timeout(200)
    check("dragging over the scene reaches OrbitControls", await pg.evaluate("camera.position.toArray()") != before)
    # Without damping the camera stops as soon as the drag ends.
    await pg.evaluate("controls.enableDamping = false"); await pg.wait_for_timeout(100)
    before = await pg.evaluate("camera.position.toArray()")
    x, y = await pg.evaluate("(() => { const s = panel.controllers[0]._slider, q = s.localPosToCanvas(s.width / 2, s.height / 2); return [q.x, q.y]; })()")
    await pg.mouse.move(x, y); await pg.mouse.down(); await pg.mouse.move(x + 40, y, steps=5); await pg.mouse.up(); await pg.wait_for_timeout(200)
    check("dragging a GUI slider does not move the camera", await pg.evaluate("camera.position.toArray()") == before)
    check("and changes the bound value", await pg.evaluate("panel.controllers[0].getValue()") > 1.5, str(await pg.evaluate("panel.controllers[0].getValue()")))
    await pg.mouse.move(650, 300); await pg.mouse.wheel(0, 300); await pg.wait_for_timeout(200)
    check("wheel over the scene zooms the camera", await pg.evaluate("camera.position.length()") > 0)
    check("no page errors in the three.js demo", not errors, "; ".join(errors[:3]))
    await b.close()

asyncio.run(main())
