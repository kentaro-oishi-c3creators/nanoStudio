---
name: nanostudio-model
description: Generate editable generic mini-block models for nanoStudio as JSON.
---

# nanoStudio model generation

Read [parts](../catalog/blocks.json), [JSON Schema](../schema/model.schema.json), and optionally [an original rover](../samples/rover.json). An assistant with no file access can use the prompt available in the studio. No specific model, service, API key or runtime is required.

1. Use the requested theme, palette and piece budget. Prefer 100 pieces or fewer for first builds. Use original designs.
2. Output a JSON object with version `"1.0"`, a name, blocks, and buildOrder. IDs are unique nonempty strings. Colors use `#RRGGBB`.
3. Place bricks with integer anchor coordinates `[x,y,z]`. X and Y are horizontal, −60 through 60. Z is the layer, from 0 through 60. The anchor is the minimum coordinate in each axis regardless of rotation. All physical dimensions are unspecified. All catalog pieces are one layer high. Flat, sloped and round profiles are visual shapes; placement and support use the rectangular footprint.
4. At 0° or 180° the catalog's width goes along X and depth along Y. At 90° or 270° the dimensions swap. A slope at 0° rises toward positive Y, then turns with the specified rotation. Each covered cell belongs to at most one brick. A brick above Z=0 needs at least one overlapping footprint cell at Z−1.
5. Put every ID in buildOrder exactly once. When placing each raised brick, at least one directly supporting brick must already have been placed. Verify occupancy, support and the order before returning. For edits preserve the IDs of unchanged pieces and recalculate buildOrder.
6. Return JSON only, with no Markdown fence. A valid shape is a digital layout. Real-world dimensions, stud connections and structural integrity remain unverified.
