import json
import unittest
from pathlib import Path


FIXTURE = Path(__file__).with_name("synthetic_point_count.geojson")
EXPECTED_COUNTS = {"west": 3, "east": 2}


def strictly_contains(ring, point):
    """Ray-cast a point against the fixture's axis-aligned rectangular rings."""
    x, y = point
    inside = False
    for index in range(len(ring) - 1):
        x1, y1 = ring[index]
        x2, y2 = ring[index + 1]
        if (y1 > y) != (y2 > y):
            crossing_x = x1 + (y - y1) * (x2 - x1) / (y2 - y1)
            if x < crossing_x:
                inside = not inside
    return inside


class FixtureTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        with FIXTURE.open(encoding="utf-8") as source:
            cls.features = json.load(source)["features"]
        cls.polygons = {
            feature["properties"]["polygon_id"]: feature
            for feature in cls.features
            if feature["geometry"]["type"] == "Polygon"
        }
        cls.points = [
            feature
            for feature in cls.features
            if feature["geometry"]["type"] == "Point"
        ]

    def test_feature_inventory_and_hand_counted_expectations(self):
        self.assertEqual(set(self.polygons), set(EXPECTED_COUNTS))
        self.assertEqual(len(self.points), 9)
        self.assertEqual(
            {
                polygon_id: feature["properties"]["expected_point_count"]
                for polygon_id, feature in self.polygons.items()
            },
            EXPECTED_COUNTS,
        )

    def test_point_counts_match_independent_geometry_computation(self):
        computed = {}
        for polygon_id, feature in self.polygons.items():
            outer_ring = feature["geometry"]["coordinates"][0]
            computed[polygon_id] = sum(
                strictly_contains(outer_ring, point["geometry"]["coordinates"])
                for point in self.points
            )
        self.assertEqual(computed, EXPECTED_COUNTS)

    def test_four_outside_points_are_not_counted(self):
        counted_point_ids = {
            point["properties"]["point_id"]
            for feature in self.polygons.values()
            for point in self.points
            if strictly_contains(
                feature["geometry"]["coordinates"][0],
                point["geometry"]["coordinates"],
            )
        }
        self.assertEqual(
            counted_point_ids,
            {"west-1", "west-2", "west-3", "east-1", "east-2"},
        )


if __name__ == "__main__":
    unittest.main()
