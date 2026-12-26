#pragma once
// Swapchain pixels and atlas UVs, straight-alpha RGBA, painter order.
struct UiVertex {
    float x, y, u, v, r, g, b, a, u0, v0, u1, v1;
};
