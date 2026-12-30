"""Chronological tennis ratings in service-point probability units."""

from collections import defaultdict


class PointRatings:
    """Track parallel short, long and court-specific opponent-adjusted ratings."""

    surfaces = ("Hard", "Clay", "Grass")

    def __init__(self):
        self.ratings = defaultdict(lambda: [0.0] * 5)

    def decay(self):
        for name, row in self.ratings.items():
            self.ratings[name] = [v * 0.9 for v in row]

    def observe(self, names, surface, probabilities):
        # A match is one observation. Each residual compares both players'
        # service-point win rates so playing in faster conditions tends to cancel.
        if not all(0 <= p <= 1 for p in probabilities):
            return
        a, b = [self.ratings[name] for name in names]
        steps = [(0, 0.1), (1, 0.025)]
        if surface in self.surfaces:
            steps.append((2 + self.surfaces.index(surface), 0.05))
        for i, gain in steps:
            error = probabilities[0] - probabilities[1] - (a[i] - b[i])
            shift = gain * max(-0.24, min(0.24, error))
            a[i] += shift
            b[i] -= shift
