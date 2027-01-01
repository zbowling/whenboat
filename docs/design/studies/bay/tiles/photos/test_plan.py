"""Checks plan.py on a queue made up here: python3 photos/test_plan.py. Order, one claim a job, forgotten claims and the token limit."""
import json, os, subprocess, sys, tempfile, time
from pathlib import Path

HERE = Path(__file__).resolve().parent


def ask(*args):
    r = subprocess.run([sys.executable, HERE / "plan.py", *map(str, args)], capture_output=True, text=True)
    return r.stdout.strip() or r.stderr.strip()


with tempfile.TemporaryDirectory() as tmp:
    queue = Path(tmp)
    for name, state, priority, photos in (("low", "open", 10, [1]), ("high", "returned", 90, [1]), ("blind", "open", 95, []), ("done", "accepted", 99, [1]), ("middle", "open", 50, [1])):
        (queue / name).mkdir()
        (queue / name / "job.json").write_text(json.dumps(dict(name=name, state=state, priority=priority, photos=photos, history=[])))
    swarm = [subprocess.Popen([sys.executable, HERE / "plan.py", "next", queue, f"by=agent {k}"], stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True) for k in range(6)]
    assert sorted(p.communicate()[0].strip() for p in swarm) == ["", "", "", "high", "low", "middle"]
    old = time.time() - 3 * 3600
    os.utime(queue / "low" / "claim", (old, old))
    assert ask("next", queue, "by=x") == "low", "a forgotten claim"
    for name in ("high", "low", "middle"):
        ask("free", queue, name)
    ask("rank", queue, "low", 100)
    assert ask("next", queue, "by=x") == "low", "a pinned job"
    ask("run", queue, "tokens=500000")
    assert ask("next", queue, "by=x") == "high"
    assert "this run is done" in ask("next", queue, "by=x"), "two under way and a third don't fit"
    ask("free", queue, "low"), ask("free", queue, "high")
    ask("run", queue, "tokens=250000")
    swarm = [subprocess.Popen([sys.executable, HERE / "plan.py", "next", queue, f"by=agent {k}"], stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True) for k in range(6)]
    assert sorted(p.communicate()[0].strip() for p in swarm) == ["", "", "", "", "", "low"], "only one fits, however many ask at once"
    ask("free", queue, "low"), ask("run", queue, "tokens=500000")
    told = json.loads((queue / "done" / "job.json").read_text())
    (queue / "done" / "job.json").write_text(json.dumps(dict(told, spent=[dict(at=time.time(), by="x", tokens=300000)])))
    assert "300,000 tokens spent" in ask("next", queue, "by=x")
    ask("run", queue, "tokens=250000")
    (queue / "done" / "job.json").write_text(json.dumps(dict(told, spent=[dict(at=time.time(), by="x", tokens=None)])))
    assert "240,000 tokens spent" in ask("next", queue, "by=x"), "a drawing without a count takes what is usual"
print("queue: ok")
