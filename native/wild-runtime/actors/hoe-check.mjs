import assert from 'node:assert/strict';

// Three objects are supplied by the caller; no Three import or I/O here.
export function checkHoe(parts, hoe, tool) {
  assert.ok(Array.isArray(parts) && hoe && tool && tool.length === 16, 'invalid hoe control');
  const eps = 2e-5,
    identity = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  const mul = (a, b) => {
    const o = new Float64Array(16);
    for (let c = 0; c < 4; c++)
      for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
    return o;
  };
  const equal = (a, b) =>
    a.length === b.length &&
    Array.from(a).every(
      (v, i) =>
        Number.isFinite(v) &&
        Number.isFinite(b[i]) &&
        Math.abs(v - b[i]) <= eps * Math.max(1, Math.abs(v), Math.abs(b[i])),
    );
  const attrs = (array, attr, width) => {
    if (!attr || !array || attr.count * width !== array.length) return false;
    const read = ['getX', 'getY', 'getZ', 'getW'];
    for (let i = 0; i < attr.count; i++)
      for (let k = 0; k < width; k++) {
        let x = attr[read[k]](i),
          y = array[i * width + k];
        if (
          !Number.isFinite(x) ||
          !Number.isFinite(y) ||
          Math.abs(x - y) > eps * Math.max(1, Math.abs(x), Math.abs(y))
        )
          return false;
      }
    return true;
  };
  const indices = (array, attr) => {
    if (!attr || !array || attr.count !== array.length) return false;
    for (let i = 0; i < attr.count; i++) if (attr.getX(i) !== array[i]) return false;
    return true;
  };
  const meshes = [],
    stack = [{node: hoe, local: identity, root: true}],
    seen = new Set();
  while (stack.length) {
    const {node, local, root} = stack.pop();
    assert.ok(node && !seen.has(node), 'invalid Three hierarchy');
    seen.add(node);
    assert.ok(node.matrix?.elements?.length === 16, 'missing local matrix');
    const current = root ? local : mul(local, node.matrix.elements);
    if (node.isMesh) {
      assert.ok(node.geometry && node.matrixWorld?.elements?.length === 16, 'missing mesh data');
      meshes.push({node, local: current});
    }
    const children = node.children ?? [];
    for (let i = children.length - 1; i >= 0; i--)
      stack.push({node: children[i], local: current, root: false});
  }
  assert.equal(parts.length, meshes.length, 'hoe primitive count');
  const remaining = new Set(meshes.map((_, i) => i));
  for (const [index, part] of parts.entries()) {
    assert.ok(part.local?.length === 16, `part ${index}: missing local`);
    let match = -1;
    for (const i of remaining) {
      const {node, local} = meshes[i],
        g = node.geometry,
        uv = g.getAttribute('uv');
      if (
        equal(part.local, local) &&
        attrs(part.positions, g.getAttribute('position'), 3) &&
        attrs(part.normals, g.getAttribute('normal'), 3) &&
        ((part.uv == null && !uv) || (part.uv != null && attrs(part.uv, uv, 2))) &&
        indices(part.indices, g.index)
      ) {
        match = i;
        break;
      }
    }
    assert.notEqual(match, -1, `part ${index}: geometry or relative transform differs`);
    const expectedWorld = mul(tool, part.local),
      actualWorld = meshes[match].node.matrixWorld.elements;
    assert.ok(equal(expectedWorld, actualWorld), `part ${index}: world transform differs`);
    remaining.delete(match);
  }
  assert.equal(remaining.size, 0, 'unmatched Three mesh');
  return true;
}
