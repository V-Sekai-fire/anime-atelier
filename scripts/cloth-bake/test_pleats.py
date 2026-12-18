# SPDX-FileCopyrightText: 2026 chibifire
# SPDX-License-Identifier: MIT
"""Run with the NeDO Metal Python environment."""

import unittest
import numpy as np
import mlx.core as mx
from garment import constraints, pleat_gradient


class PleatTests(unittest.TestCase):
    def test_gradient(self):
        # Oblique hinge with nonzero moment about both ends plus a stitch.
        p = np.array(
            [
                [0.028, 0.009, 0.011],
                [-0.021, 0.019, -0.002],
                [0, 0, 0],
                [0.002, 0.024, -0.004],
            ],
            np.float32,
        )
        for sign in [-1, 1]:
            fold = [0, 1, 2, 3, sign * 1.6, 0.85]
            stitch = [0, 1, 0.049, 1.75]
            data = dict(folds=[fold], tacks=[stitch])
            gradient = pleat_gradient(p, *constraints(data, len(p)))
            actual = np.asarray(gradient(mx.array(p)))
            k = 0.006 * 0.85**2 * np.linalg.norm(p[3] - p[2])

            def energy(points):
                a, b, c, d = points
                axis = (d - c) / np.linalg.norm(d - c)
                first = np.cross(c - a, d - a)
                second = np.cross(d - b, c - b)
                angle = np.arctan2(axis @ np.cross(first, second), first @ second)
                return (
                    0.5 * k * (angle - fold[4]) ** 2
                    + 0.5 * stitch[3] * (np.linalg.norm(a - b) - stitch[2]) ** 2
                )

            expected = np.empty_like(p)
            for index in np.ndindex(p.shape):
                delta = np.zeros_like(p, dtype=float)
                delta[index] = 1.0e-7
                expected[index] = (energy(p + delta) - energy(p - delta)) / 2.0e-7
            np.testing.assert_allclose(actual, expected, atol=2.0e-6, rtol=0.001)
            np.testing.assert_allclose(actual.sum(axis=0), 0, atol=1.0e-7)
            np.testing.assert_allclose(np.cross(p, actual).sum(axis=0), 0, atol=1.0e-7)

    def test_fold_only_tack_only_and_invalid_mesh(self):
        p = np.array([[1, 0, 0], [-1, 0, 0], [0, 0, 0], [0, 1, 0]], np.float32)
        for data in [dict(folds=[[0, 1, 2, 3, 0, 1]]), dict(tacks=[[0, 1, 2, 5]])]:
            gradient = pleat_gradient(p, *constraints(data, 4))
            np.testing.assert_allclose(
                np.asarray(gradient(mx.array(p))), 0, atol=1.0e-7
            )
            self.assertTrue(np.isfinite(np.asarray(gradient(mx.zeros((4, 3))))).all())
        for row in [[0, 1, 2, 4, 0, 1], [1, 1, 2, 3, 0, 1], [0, 1, 2, 3, np.nan, 1]]:
            with self.assertRaises(ValueError):
                constraints(dict(folds=[row]), 4)


if __name__ == "__main__":
    unittest.main()
