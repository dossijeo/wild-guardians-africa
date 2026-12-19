// Three r180 keeps each RenderObject on its material's dispose list. Geometry
// disposal only invalidates attributes, so long-lived shared materials retain
// every retired mesh, shadow pass and uniform set from the campaign.
export function installGeometryRetirement(renderer) {
  const objects = renderer._objects;
  const create = objects.createRenderObject;
  objects.createRenderObject = function (...args) {
    const draw = create.apply(this, args);
    draw.geometry.removeEventListener('dispose', draw.onGeometryDispose);
    // Use Three's own eviction path. The next use of a disposed geometry
    // creates fresh bindings, without disposing any shared material.
    draw.onGeometryDispose = draw.onMaterialDispose;
    draw.geometry.addEventListener('dispose', draw.onGeometryDispose);
    const replace = draw.setGeometry;
    draw.setGeometry = function (geometry) {
      this.geometry.removeEventListener('dispose', this.onGeometryDispose);
      replace.call(this, geometry);
      geometry.addEventListener('dispose', this.onGeometryDispose);
    };
    return draw;
  };
}
