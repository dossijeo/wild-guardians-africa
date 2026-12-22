// Project each skin palette into parent-relative vertical rows; parentInverse[13]
// is intentionally omitted and must be applied once by the caller.
// An inverted affine matrix may round its homogeneous unit by one ulp.
function affine(m, o) {
  return m[o + 3] === 0 && m[o + 7] === 0 && m[o + 11] === 0 && Math.abs(m[o + 15] - 1) <= 1e-12;
}
export function createGroundRows(asset) {
  const skins = asset?.skeleton?.skins;
  if (!Array.isArray(skins)) throw TypeError('Invalid physics skins');
  const sizes = skins.map((s) => {
    if (!s || !Array.isArray(s.joints) || !s.joints.length) throw TypeError('Invalid physics skin');
    return s.joints.length;
  });
  const rows = sizes.map((n) => new Float64Array(n * 4));
  function update(palettes, parentInverse) {
    if (
      !Array.isArray(palettes) ||
      palettes.length !== sizes.length ||
      !(parentInverse instanceof Float64Array) ||
      parentInverse.length !== 16
    )
      throw TypeError('Invalid ground matrices');
    for (let k = 0; k < 16; k++)
      if (!Number.isFinite(parentInverse[k])) throw RangeError('Nonfinite parent matrix');
    if (!affine(parentInverse, 0)) throw RangeError('Nonaffine parent matrix');
    for (let s = 0; s < sizes.length; s++) {
      const palette = palettes[s];
      if (!(palette instanceof Float64Array) || palette.length !== sizes[s] * 16)
        throw TypeError('Invalid physics palette');
      for (let r = 0; r < rows.length; r++)
        if (palette.buffer === rows[r].buffer || parentInverse.buffer === rows[r].buffer)
          throw TypeError('Ground rows alias input');
      for (let j = 0; j < sizes[s]; j++) {
        const o = j * 16;
        for (let k = 0; k < 16; k++)
          if (!Number.isFinite(palette[o + k])) throw RangeError('Nonfinite palette matrix');
        if (!affine(palette, o)) throw RangeError('Nonaffine palette matrix');
      }
    }
    const a = parentInverse[1],
      b = parentInverse[5],
      c = parentInverse[9];
    for (let s = 0; s < sizes.length; s++) {
      const palette = palettes[s],
        out = rows[s];
      for (let j = 0; j < sizes[s]; j++) {
        const o = j * 16,
          r = j * 4;
        out[r] = a * palette[o] + b * palette[o + 1] + c * palette[o + 2];
        out[r + 1] = a * palette[o + 4] + b * palette[o + 5] + c * palette[o + 6];
        out[r + 2] = a * palette[o + 8] + b * palette[o + 9] + c * palette[o + 10];
        out[r + 3] = a * palette[o + 12] + b * palette[o + 13] + c * palette[o + 14];
      }
    }
    return rows;
  }
  return {update};
}
