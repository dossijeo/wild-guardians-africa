// Wild Virtual Geometry. Byte-address buffers match SDL's raw SRV/UAV views.
// Each workgroup owns a disjoint range, so no frame counters need clearing.
ByteAddressBuffer clusters : register(t0, space0);
ByteAddressBuffer transforms : register(t1, space0);
RWByteAddressBuffer draws : register(u0, space1);
RWByteAddressBuffer compact : register(u1, space1);
cbuffer Selection : register(b0, space2) {
    float4 planes[6];
    float4 eyeScale; // xyz eye, w focal length in pixels / pixel tolerance
    uint firstCluster, clusterCount, firstTransform, transformCount;
    uint firstDraw, firstOutput, tiles;
    float padding; // maximum displacement in world units
};

float4 place(float4 sphere, float4 origin, float2 rotation, float stretch, float scale) {
    float3 p = sphere.xyz * origin.w;
    p.x *= stretch;
    p.xz = float2(dot(p.xz, rotation), dot(p.xz, float2(-rotation.y,rotation.x)));
    return float4(p + origin.xyz, sphere.w * scale);
}
bool tooLarge(float4 sphere, float error, float scale) {
    float nearest = max(length(sphere.xyz - eyeScale.xyz) - sphere.w, .0001);
    // A refinement boundary must use the same sphere on both sides.
    // The test stays monotone with distance and retains the near threshold.
    const float ramp = saturate((nearest - 7.5) * (1.0 / 22.5));
    return error * (eyeScale.w * scale) > nearest * (1.0 + 1.0 * ramp);
}
bool selected(uint offset, float4 origin, float4 detail) {
    float2 rotation = float2(cos(detail.x), sin(detail.x));
    float scale = origin.w * max(1.0, detail.z);
    float4 sphere = place(asfloat(clusters.Load4(offset)), origin, rotation, detail.z, scale);
    float4 center4 = float4(sphere.xyz, 1);
    // CULT V4 can swing an organ beyond either undeformed meshlet. The
    // placement's optional spell displacement still applies independently.
    float edge = -sphere.w - padding - (detail.w <= -131072.0 ? 3.0 : 0.0);
    if (dot(planes[0], center4) < edge || dot(planes[1], center4) < edge ||
        dot(planes[2], center4) < edge || dot(planes[3], center4) < edge ||
        dot(planes[4], center4) < edge || dot(planes[5], center4) < edge)
        return false;
    float2 errors = asfloat(clusters.Load2(offset + 48));
    float4 finer = place(asfloat(clusters.Load4(offset + 16)), origin, rotation, detail.z, scale);
    float4 parent = place(asfloat(clusters.Load4(offset + 32)), origin, rotation, detail.z, scale);
    return !tooLarge(finer, errors.x, scale) && tooLarge(parent, errors.y, scale);
}
void writeDraw(uint command, uint offset, uint count, uint base) {
    uint2 span = clusters.Load2(offset + 56);
    // High bit requests a per-draw vertex binding instead of firstInstance.
    uint address = 20 * ((firstDraw & 0x7fffffffu) + command);
    draws.Store4(address, uint4(span.y, count, span.x, 0));
    draws.Store(address + 16, (firstDraw & 0x80000000u) != 0 ? 0u : base);
}

void smallBatch(uint index) {
    if (index < clusterCount) {
        uint offset = (firstCluster + index) * 64;
        uint base = firstOutput + index * transformCount;
        uint count = 0;
        if (transformCount == 0) {
            count = selected(offset, float4(0,0,0,1), float4(0,0,1,0)) ? 1 : 0;
        } else {
            [loop] for (uint i = 0; i < transformCount; ++i) {
                uint address = 32 * (firstTransform + i);
                float4 origin = asfloat(transforms.Load4(address));
                float4 detail = asfloat(transforms.Load4(address + 16));
                if (selected(offset, origin, detail))
                    compact.Store(4 * (base + count++), firstTransform + i);
            }
        }
        writeDraw(index, offset, count, base);
    }
}

groupshared uint mask;
void largeBatch(uint3 group, uint lane) {
    // One tile covers at most 256 instances. A mask gives deterministic
    // ordering even on hardware with a different SIMD width.
    uint offset = (firstCluster + group.x) * 64;
    uint start = group.y * 256;
    uint base = firstOutput + group.x * transformCount + start;
    uint count = 0;
    [loop] for (uint j = 0; j < min(256u, transformCount); j += 32) {
        uint i = start + j;
        if (lane == 0) mask = 0;
        GroupMemoryBarrierWithGroupSync();
        bool keep = false;
        float4 origin = 0, detail = 0;
        if (i + lane < transformCount) {
            uint address = 32 * (firstTransform + i + lane);
            origin = asfloat(transforms.Load4(address));
            detail = asfloat(transforms.Load4(address + 16));
            keep = selected(offset, origin, detail);
            if (keep) InterlockedOr(mask, 1u << lane);
        }
        GroupMemoryBarrierWithGroupSync();
        uint bits = mask;
        if (keep) {
            uint slot = base + count + countbits(bits & ((1u << lane) - 1));
            compact.Store(4 * slot, firstTransform + i + lane);
        }
        count += countbits(bits);
        GroupMemoryBarrierWithGroupSync();
    }
    if (lane == 0) writeDraw(group.x * tiles + group.y, offset, count, base);
}

[numthreads(32, 1, 1)]
void selectCS(uint3 group : SV_GroupID, uint lane : SV_GroupIndex) {
    if (transformCount > 8)
        largeBatch(group, lane);
    else
        smallBatch(group.x * 32 + lane);
}
