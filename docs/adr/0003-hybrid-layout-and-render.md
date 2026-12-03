# Hybrid layout-and-render: internal layout tree + flat EmitOutput

Updated 2026-12-03: the names follow the code. `PlacedPerson` is now `Box`, and the `Anchor` and `OwnedPersonSlot` slot types are now one `PersonSlot`.

The tree-view module divides its work into two separate phases.

**Layout** builds a tree of `LayoutNode`s. A `PersonNode` is one person box. A `FamilyNode` is one Couple Tie and one sibship. A `PersonSlot` with no `node` marks the position of a person whose node is in a parent node higher in the tree. Extents go up through the tree through the `LayoutNode.extents` getter. The getter combines the extents of the children with `selfHalfWidth`. The packing algorithm, the ancestor shift rule (ADR-0001), the step-family fan, the Aunts/Uncles placement and the bloodline footprint all use these combined extents.

**Rendering** uses only `EmitOutput`. This is a pair of flat lists with an ID for each item. A `Box` record is one PersonNode with absolute chart coordinates. A `DrawnLine` record is one Tie, Drop, Bar or Leg with absolute end points. The `emit` pass goes through the layout tree one time with an accumulated absolute offset, and makes the output. The renderer knows nothing about ownership, upstream slots or the tree shape. Each SVG element is a top-level sibling, with its stable id as its key.

An upstream slot stays inside the layout. It never shows in the emitted output. So the renderer does not depend on this structural link. The link lets a Family refer to a Person whose box a PersonNode higher in the tree draws.

## Considered options

- **Fully nested (a tree of Blocks only).** Keep the original `Block` tree from start to end. The renderer goes through it directly and emits nested SVG `<g transform>` groups. Rejected:
  - It joins the layout to the rendering.
  - The `external` flag and the `PlacedBlock` and `PersonPlacement` wrappers get into the renderer.
  - The main reason: it breaks the DOM identity of each element whose tree parent changes across structural updates. A re-root, an expansion of the generations or a change in a sibship forces the app to mount boxes again that should stay continuous.
- **Fully flat (no layout tree).** Replace the layout tree with flat absolute coordinates for each Person. The layout algorithm passes positions through return values, not through a tree. Rejected: the layout needs extents that go up through a tree. The packing, the ancestor shift, the step-family space, the Aunts/Uncles placement and the bloodline footprint all use subtree extents. Without a tree, the question "how wide is the subtree with this person at its top?" has no natural place. Each layout function would need a return shape with extents. Or you would build a temporary measurement tree, and then you do the hybrid in practice.
- **Hybrid (chosen).** A layout with a tree shape, where extents go up naturally. A flat render output with an ID for each item, where DOM identity survives structural changes. Each phase has the data structure that fits its work. The emit pass is the seam between them.

## Consequences

- `Block`, `PlacedBlock`, `PersonPlacement`, `external`, `RenderGroup` and `renderChartBlocks` are all gone. `LayoutNode` is the abstract base. A `FamilyNode` holds `PersonSlot`s. A slot with a `node` owns its PersonNode, and a slot without one points upstream.
- Builders make `LayoutNode` subtrees and pass them up. Only the emit pass changes layout-local offsets into absolute chart coordinates.
- The renderer goes through two flat lists. There are no nested SVG groups and no wrappers. A future renderer (Canvas, a debug overlay, an animation engine) can use `EmitOutput` without a change to the layout.
- Animations and transitions become easy. Each rendered element has a stable identity at the top level of the SVG. A new parent in the layout tree is common across root changes. It never changes the DOM element that a transition library animates.
- The concentration of the Aunts/Uncles at depth 1 (ADR-0002) and the bloodline pyramid rule (ADR-0001) do not change. They are decisions about the layout algorithm, and they stay the same after the split.
