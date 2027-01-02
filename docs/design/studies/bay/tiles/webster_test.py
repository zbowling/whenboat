"""Exercise each storefront on a rectangular lot without the scan files."""
import numpy as np
import shapely as sh
import shapes, webster


def check():
    assert len(webster.SHOPS) == 38
    for seed, (x, y, side, width, depth, height, model) in webster.SHOPS.items():
        lot = sh.box(x - depth/2, y - width/2, x + depth/2, y + width/2)
        site = dict(seed=seed, middle=(x, y), outline=lot, base=6, roof=(.7, .7, .7))
        mesh = shapes.Mesh()
        # Seeds repeat across the Bay.
        assert not webster.draw(mesh, dict(site, middle=(x + 20, y)))
        assert not mesh.p
        assert webster.draw(mesh, site)
        p = np.concatenate(mesh.p)
        assert np.isfinite(p).all() and len(p) % 3 == 0, model.__name__
        assert len(p) < 3 * 6000, model.__name__
        assert np.ptp(p[:, 1]) >= width * .9, model.__name__
        assert np.ptp(p[:, 0]) >= depth * .9, model.__name__


if __name__ == "__main__":
    check()
