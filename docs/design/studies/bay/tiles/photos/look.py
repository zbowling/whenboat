"""A second, much smaller look at the openings that homes.py's first reading leaves in doubt (README.md). An experiment: it costs a few percent of a reading, and the first one stays as it was.

python3 photos/look.py sheet OUT[@MODEL] [most=40]                                  OUT/look-MODEL.jpg, one small picture for each opening in doubt, and what it is for
python3 photos/look.py read OUT[@MODEL] [with=MODEL] [url=BASE] [key=NAME]          asks about it once, a letter each, and writes the forms again as MODEL-looked

The picture goes to whoever runs the model, like the sheets of the first reading."""
import json, sys, time
from pathlib import Path
import cv2, numpy as np

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE.parent), str(HERE)]
import front, homes, openings, versus

ASK = """Each numbered picture shows part of a house front, flattened. What is inside its yellow corners? Answer with one line for each number: the number and one letter.
d a door, w a window, g a garage door, r an opening without a door in it, such as an arch or a dark porch, x something else, or can't tell.
A window has wall under it. A door or opening starts at a floor or at the top of steps. Answer x unless you can see it."""
ASKED = {"door-high", "door-sill", "door-steps", "door-small", "door-guess", "garage-high", "garage-narrow", "steps-window", "steps-entry", "steps-blind"}
BECOMES = dict(d="door", w="win", g="garage", r="entry")
CELL, SEES, ACROSS = 192, 4.2, 8  # pixels of a picture, the least metres that it shows, and how many stand in a row


def doubts(t):
    """The places on a front to ask about: the box in ruler metres, and the number of the part that was read there, or None at the top of steps that lead nowhere."""
    out = []
    for code, _, p in openings.check(t)[1]:
        if code not in ASKED:
            continue
        low, high, n = p["z0"] + t["foot"], p["z1"] + t["foot"], None
        if code in ("steps-entry", "steps-blind"):
            middle = (p["x0"] + p["x1"]) / 2
            box = [middle - .7, middle + .7, high, min(high + 2.3, t["top"])]
        else:
            n = min(range(len(t["parts"])), key=lambda k: abs(sum(t["parts"][k][1:3]) - p["x0"] - p["x1"]) + abs(sum(t["parts"][k][3:5]) - low - high))
            box = [p["x0"], p["x1"], low, high]
        if all(n is None or n != m for _, m in out):
            out.append((box, n))
    return out


def crop(im, box, tall):
    """The picture around a box, with its corners marked."""
    x0, x1, z0, z1 = box
    half = max(SEES, x1 - x0 + 1.5, z1 - z0 + 1.5) / 2 * front.PX
    u, v = ((x0 + x1) / 2 + front.OVER) * front.PX, (tall + front.OVER - (z0 + z1) / 2) * front.PX
    k = CELL / 2 / half
    im = cv2.warpAffine(im, np.float32([[k, 0, CELL / 2 - k * u], [0, k, CELL / 2 - k * v]]), (CELL, CELL), flags=cv2.INTER_AREA if k < 1 else cv2.INTER_CUBIC, borderValue=(255, 255, 255))
    a, b = (x1 - x0) / 2 * front.PX * k + 3, (z1 - z0) / 2 * front.PX * k + 3
    for p in (-1, 1):
        for q in (-1, 1):
            x, y = round(CELL / 2 + p * a), round(CELL / 2 + q * b)
            cv2.line(im, (x, y), (x - p * 12, y), (0, 255, 255), 2)
            cv2.line(im, (x, y), (x, y - q * 12), (0, 255, 255), 2)
    return im


def sheet(name, *rest):
    facts = dict(a.split("=", 1) for a in rest)
    out, model = versus.side(name)
    homes_ = {(t["sheet"], t["n"]): t for t in json.loads((out / "homes.json").read_text())}
    asked, cells = [], []
    for t in json.loads(homes.file_of(out, "read", model).read_text()):
        im = cv2.imread(str(out / f"home-{t['sheet']}-{t['n']}.png"))
        for box, n in doubts(t):
            cell = crop(im, box, homes_[t["sheet"], t["n"]]["tall"])
            cv2.rectangle(cell, (0, 0), (34, 22), (0, 255, 255), -1)
            cv2.putText(cell, str(len(asked) + 1), (3, 17), cv2.FONT_HERSHEY_SIMPLEX, .6, (0, 0, 0), 2, cv2.LINE_AA)
            asked.append(dict(home=[t["sheet"], t["n"]], box=[round(v, 2) for v in box], part=n))
            cells.append(cell)
    most = int(facts.get("most", 40))
    if len(asked) > most:
        print(f"{len(asked) - most} more openings are in doubt than the {most} on the sheet")
    asked, cells = asked[:most], cells[:most]
    homes.file_of(out, "look", model).write_text(json.dumps(asked) + "\n")
    picture = homes.file_of(out, "look", model).with_suffix(".jpg")
    if cells:
        cells += [np.full_like(cells[0], 255)] * (-len(cells) % ACROSS if len(cells) > ACROSS else 0)
        cv2.imwrite(str(picture), np.vstack([np.hstack(cells[k:k + ACROSS]) for k in range(0, len(cells), ACROSS)]), [cv2.IMWRITE_JPEG_QUALITY, 88])
    print(len(asked), "openings in doubt on", picture)
    return out, model, asked, picture


def told(forms, asked, answer, out, tall):
    """The forms with what the second look saw. What it couldn't tell stays as it was."""
    forms, seen = json.loads(json.dumps(forms)), {}
    for line in answer.splitlines():
        words = line.replace(".", " ").replace(":", " ").split()
        if len(words) == 2 and words[0].isdigit() and words[1].lower() in (*BECOMES, "x"):
            seen[int(words[0])] = words[1].lower()
    by, changed = {(t["sheet"], t["n"]): t for t in forms}, 0
    for k, q in enumerate(asked, 1):
        kind = BECOMES.get(seen.get(k))
        if not kind:
            continue
        t, n = by[tuple(q["home"])], q["part"]
        was = t["parts"][n] if n is not None else None
        if was is None and kind in ("win", "garage"):
            continue
        t["sure"] = sorted({*t.get("sure", []), n if was else len(t["parts"])})
        color = []
        if kind in ("door", "garage"):
            color = was[5:6] if was and len(was) > 5 else [paint(out, t, q["box"], tall[tuple(q["home"])])]
        x0, x1, z0, z1 = q["box"]
        new = [kind, *(was[1:5] if was else (x0, x1, z0, z1)), *color]
        if was:
            t["parts"][n] = new
        else:
            t["parts"].append(new)
        if kind == "door":
            t["door"] = "seen"
        changed += 1
    return forms, seen, changed


def paint(out, t, box, tall):
    """The color in the middle of a box."""
    im = cv2.imread(str(out / f"home-{t['sheet']}-{t['n']}.png"))
    x0, x1, z0, z1 = box
    u, v = [int((x + front.OVER) * front.PX) for x in (x0 + (x1 - x0) * .3, x1 - (x1 - x0) * .3)], [int((tall + front.OVER - z) * front.PX) for z in (z1 - (z1 - z0) * .3, z0 + (z1 - z0) * .3)]
    some = im[max(0, v[0]):v[1] + 1, max(0, u[0]):u[1] + 1].reshape(-1, 3)
    return "".join(f"{int(c):02x}" for c in np.median(some, 0)[::-1]) if len(some) else "6b5a4a"


def read(name, *rest):
    facts = dict(a.split("=", 1) for a in rest)
    out, model, asked, picture = sheet(name, *(a for a in rest if a.startswith("most=")))
    if not asked:
        return
    who, began = facts.get("with", model), time.time()
    answer, used = homes.ask_server(picture, who, facts["url"], facts.get("key"), ASK) if "url" in facts else homes.ask(picture, who, ASK)
    forms = json.loads(homes.file_of(out, "read", model).read_text())
    tall = {(t["sheet"], t["n"]): t["tall"] for t in json.loads((out / "homes.json").read_text())}
    forms, seen, changed = told(forms, asked, answer, out, tall)
    name, first = f"{model}-looked", json.loads(homes.file_of(out, "cost", model).read_text())
    homes.file_of(out, "read", name).write_text("[\n" + ",\n".join(json.dumps(t) for t in forms) + "\n]\n")
    extra = sum(used.get(k) or 0 for k in homes.KEYS)
    cost = first | dict(model=name, tokens=(first.get("tokens") or 0) + extra, dollars=None if None in (first.get("dollars"), used.get("dollars")) else round(first["dollars"] + used["dollars"], 4),
                        look=dict(asked=len(asked), answered=len(seen), changed=changed, tokens=extra, dollars=used.get("dollars"), seconds=round(time.time() - began, 1)))
    homes.file_of(out, "cost", name).write_text(json.dumps(cost) + "\n")
    print(json.dumps(cost["look"]), " ".join(f"{k}{v}" for k, v in seen.items()))
    homes.place(out, name)


if __name__ == "__main__":
    if len(sys.argv) < 3:
        sys.exit(__doc__)
    dict(sheet=sheet, read=read)[sys.argv[1]](*sys.argv[2:])
