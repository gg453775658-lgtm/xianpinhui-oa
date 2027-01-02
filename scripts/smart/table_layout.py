"""Infer visual bands, not a business table schema. Preserve original OCR observations."""


def vertical_overlap(a, b):
    return max(0, min(a[1] + a[3], b[1] + b[3]) - max(a[1], b[1]))


def table_layout(observations):
    # Low confidence is never silently discarded. Each visual band contains source indices.
    bands = []
    unresolved = []
    positions = sorted(
        range(len(observations)),
        key=lambda i: (observations[i]["regionXYWH"][1], observations[i]["regionXYWH"][0], i)
    )
    for index in positions:
        box = observations[index]["regionXYWH"]
        compatible = []
        partial_overlap = False
        for group in bands:
            # Compare against all members; do not chain through tall spanning fragments.
            relations = []
            for old in group:
                other = observations[old]["regionXYWH"]
                overlap = vertical_overlap(box, other)
                relations.append(overlap * 2 >= max(box[3], other[3]))
                partial_overlap |= overlap > 0
            if all(relations):
                compatible.append(group)
        if len(compatible) == 1:
            compatible[0].append(index)
        elif len(compatible) > 1 or partial_overlap:
            unresolved.append(index)
        else:
            bands.append([index])
    rows = []
    for group in bands:
        group.sort(key=lambda i: (observations[i]["regionXYWH"][0], i))
        boxes = [observations[i]["regionXYWH"] for i in group]
        x, y = min(b[0] for b in boxes), min(b[1] for b in boxes)
        right, bottom = max(b[0]+b[2] for b in boxes), max(b[1]+b[3] for b in boxes)
        warnings = []
        if any(a[0]+a[2] > b[0] for a,b in zip(boxes,boxes[1:])):
            warnings.append("OVERLAPPING_FRAGMENTS_REQUIRE_MANUAL")
        rows.append({
            "observationIndexes": group, "regionXYWH": [x, y, right-x, bottom-y],
            "warnings": warnings, "requiresHumanReview": True,
        })
    return {
        "version": "visual-table-bands-v1",
        "rows": rows,
        "unresolvedObservationIndexes": unresolved,
        "requiresHumanReview": True,
        "columnSchema": None,
    }
