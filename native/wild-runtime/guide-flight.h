#pragma once
#include "world-scene.h"
#include <algorithm>
#include <cmath>
namespace wild {
inline constexpr float guideGap = 2.55f, guideLift = 2.54f;
// Lower right corner of the placement overlay in viewport fractions.
struct GuideInset {
    float right=0, bottom=0, header=0, rail=0;
    bool opposite=false;
};
template<class Actions>
GuideInset guideInset(const Actions &actions) {
    const auto hint = actions.guideBounds();
    const int w = actions.width, h = actions.height;
    const float header = actions.headerBottom()+3;
    const float right=(hint.x+hint.w+3)/std::max(1,w), bottom=(hint.y+hint.h+3)/std::max(1,h);
    const float rail=(actions.rect(17).x-5)/std::max(1,w);
    // Pick a shoulder on acquisition. The confirmation row can extend
    // past the centre in a short landscape window.
    // A few pixels between the button and the marker still leave the
    // guide buried in the grass. Keep clearance for takeoff on short screens.
    const bool opposite=actions.lowerHint() && w>=h && rail>.69f && bottom<.445f &&
                        (right>.5f || (bottom<.405f && .5f-right < .25f*(rail-.5f)));
    return {right,bottom,header/std::max(1,h),rail,opposite};
}
// Camera-relative flight for a HUD target. The portrait pass stays in
// front of the world even when a building crosses the line of sight.
struct GuideMenuPose {
    float yaw = 0, bank = 0, reach = 0, magic = 1;
};
struct GuideFlight {
    float x, y, z, yaw, scale, time, weight;
    float targetX, targetY, targetZ;
    float tilt = 0;
    float viewerLift = 0;
};
template <class Vec> Vec guideAim(const GuideFlight &f) {
    const float c = std::cos(f.yaw), s = std::sin(f.yaw);
    const float dx = f.targetX - f.x, dz = f.targetZ - f.z;
    return {(dx * c - dz * s) / f.scale, (f.targetY - f.y) / f.scale, (dx * s + dz * c) / f.scale};
}
inline constexpr float guideSize = 4.08f, guideRadius = .60f * guideSize;
inline float guideFit(float headroom, float lateral, float cp, float sp, float tanX, float tanY,
                      float distance, GuideInset hud) {
    constexpr float size=guideSize, gap=guideGap, lift=guideLift;
    const float top = guideLift * (cp + sp * tanY) + guideRadius * std::sqrt(1 + tanY * tanY);
    const float edge = guideGap + guideLift * sp * tanX + guideRadius * std::sqrt(1 + tanX * tanX);
    // Keep an off-screen guide at a legible size when the player looks away.
    float fit = std::clamp(std::min(headroom / top, lateral / edge), .10f, 1.f);
    // Keep the face to the right of the controls or below the hint.
    // Use the centred site for the budget so a manual pan cannot shrink
    // the guide out of sight. Scale gap and height with the pointing pose.
    if (hud.right>0 && hud.bottom>0) {
        const float sideRoom=std::max(0.f,1-2*hud.right)*tanX;
        const float below=std::max(0.f,1-2*hud.bottom)*tanY;
        const float rightFit=distance*sideRoom/(gap+lift*sp*sideRoom+.24f*size);
        const float lowerFit=distance*below/(lift*(cp+sp*below)+.52f*size);
        if (hud.opposite) {
            const float room=std::max(0.f,2*hud.rail-1)*tanX;
            const float railFit=distance*room/(gap+lift*sp*room+.38f*size);
            fit=std::min(fit,std::max(.075f,railFit));
            // In a narrower window the buttons can reach the same
            // column as the face. Keep the arm, fit under the row.
            if (hud.right>.5f) {
                const float margin = (2*hud.rail-1)*(gap-.17f*size)/(gap+lift*sp*room+.38f*size) - (2*hud.right-1);
                const float u = std::clamp(std::min(margin/.055f,(.25f-hud.header)/.015f),0.f,1.f);
                const float belowRow = std::min(fit,std::max(.075f,lowerFit));
                fit = belowRow + (fit-belowRow)*u*u*(3-2*u);
            }
        } else fit=std::min(fit,std::max({.075f,rightFit,lowerFit}));
        if (hud.header>0) {
            const float topRoom=std::max(0.f,1-2*hud.header)*tanY;
            const float headerFit=distance*topRoom/(lift*(cp+sp*topRoom)+.52f*size);
            fit=std::min(fit,std::max(.1f,headerFit));
        }
    }
    return fit;
}
// Use the same lateral offset when testing a roof and sampling the ground.
inline float guideSide(float fit, float distance, float sp, float tanX, GuideInset hud) {
    const float gap=guideGap*fit;
    if (!hud.opposite) return gap;
    if (hud.right<=.5f || hud.rail<=.69f) return -gap;
    const float face=guideSize*fit;
    const float depth=distance-guideLift*fit*sp;
    const float low=depth*tanX*(2*hud.right-1)+.17f*face;
    const float high=(depth-.40f*face*sp)*tanX*(2*hud.rail-1)-.17f*face;
    return -std::max(gap,std::min(low,high));
}
template <class Camera, class Rect, class Height>
GuideFlight guideFlight(float tx, float ty, float tz, const Camera &cam, int w, int h, const Rect &portrait,
                        float age, float elapsed, bool reduced, Height heightAt, float framing = 0.f, GuideInset hud = {}) {
    const float pitch = std::clamp(cam.pitch, .08f, 1.48f);
    const float cp = std::cos(pitch), sp = std::sin(pitch), sy = std::sin(cam.yaw), cy = std::cos(cam.yaw);
    const float ex = cam.x + cam.distance * cp * sy, ey = cam.y + cam.distance * sp,
                ez = cam.z + cam.distance * cp * cy;
    const float angle = std::atan2(ex - tx, ez - tz);
    const float rightX = std::cos(angle), rightZ = -std::sin(angle);
    // Fit the whole gesture, not only its centre. Scale the gap, height
    // and arc together so that the hand still aims at the unchanged target.
    // The target may be off centre during a camera pan.
    const float tanY = std::tan(worldHalfFov);
    const float tanX = tanY * std::max(1, w) / std::max(1, h);
    const float along = (tx - cam.x) * sy + (tz - cam.z) * cy;
    const float targetDepth = cam.distance - along * cp - (ty - cam.y) * sp;
    const float targetUp = (ty - cam.y) * cp - along * sp;
    const float targetSide = (tx - cam.x) * cy - (tz - cam.z) * sy;
    constexpr float size = guideSize, lift = guideLift, arc = 1.65f;
    // Allow the portrait half-height plus room for the halo and head motion.
    constexpr float radius = guideRadius;
    const float headroom = targetDepth * tanY - targetUp;
    const float lateral = targetDepth * tanX - std::abs(targetSide);
    const float fit = guideFit(headroom,lateral,cp,sp,tanX,tanY,cam.distance,hud);
    const float sideGap = guideSide(fit,cam.distance,sp,tanX,hud);
    const float endX = tx - sideGap * rightX, endZ = tz - sideGap * rightZ;
    const float endY = std::max(ty, heightAt(endX, endZ)) + lift * fit;
    auto smooth = [](float v) {
        v = std::clamp(v, 0.f, 1.f);
        return v * v * (3 - 2 * v);
    };
    const float u = reduced ? 1.f : smooth(age / .85f);
    const float depth = std::min(cam.distance * .42f, 9.f);
    const float pixel = 2 * depth * tanY / std::max(1, h);
    const float side = (portrait.x + .5f * portrait.w - .5f * w) * pixel;
    const float up = (.5f * h - portrait.y - .5f * portrait.h) * pixel;
    const float startX = ex - depth * sy * cp + side * cy - up * sy * sp;
    const float startY = ey - depth * sp + up * cp;
    const float startZ = ez - depth * cy * cp - side * sy - up * cy * sp;
    // Clear the hint early, then ease back onto the pointing line.
    const float wide = smooth((float(w)/std::max(1,h)-.85f)/.35f);
    // Pass the confirmation button early and ease back before the rail.
    const float adjust = hud.opposite ? smooth((.525f-hud.right)/.025f)*smooth((hud.right-.35f)/.08f) : 0.f;
    const float reach = (hud.opposite?3.35f:2.55f) + adjust *
        (9.6f/(1.f+45.f*u*u) - 1.53f);
    const float lead = hud.right>0 ? wide*std::max(0.f,-side)*u*(1-u)*reach : 0.f;
    float x = startX + (endX - startX) * u + cy*lead;
    float z = startZ + (endZ - startZ) * u - sy*lead;
    // Bound the parabolic rise by the clearance of the straight line
    // at both ends. The minimum of lerp(a,b,u)/(4*u*(1-u)) is
    // (sqrt(a)+sqrt(b))²/4. This avoids clipping the trajectory mid-flight.
    const float rise = cp + sp * tanY;
    const float initial = portrait.h * pixel / 1.12f;
    const float startRoom = depth * tanY - up - initial * .60f / std::cos(worldHalfFov);
    const float endRoom = headroom - (endY - ty) * rise - fit * radius / std::cos(worldHalfFov);
    const float sum = std::sqrt(std::max(0.f, startRoom)) + std::sqrt(std::max(0.f, endRoom));
    float peak = std::min(arc * fit, .25f * sum * sum / rise);
    // Seen from above, rising brings the whole silhouette closer. Apply
    // the bound to the lateral and lower planes during automatic framing.
    if (framing > 0) {
        const float freePeak = peak;
        const float sideStart = depth * tanX - std::abs(side) - initial * .48f;
        const float sideEnd = lateral - std::abs(sideGap) - (endY - ty) * sp * tanX - size * fit * .48f;
        const float room = std::sqrt(std::max(0.f, sideStart)) + std::sqrt(std::max(0.f, sideEnd));
        // Leave a small rounding margin at the lateral tangent.
        peak = std::min(peak, .2499f * room * room / (sp * tanX));
        if (sp * tanY > cp) {
            const float bottomStart = depth * tanY + up - initial * .55f;
            const float bottomEnd = targetDepth * tanY + targetUp -
                                    (endY - ty) * (sp * tanY - cp) - size * fit * .55f;
            const float lower = std::sqrt(std::max(0.f, bottomStart)) + std::sqrt(std::max(0.f, bottomEnd));
            peak = std::min(peak, .25f * lower * lower / (sp * tanY - cp));
        }
        peak += (freePeak - peak) * (1.f - framing);
    }
    const float crowded = std::max(wide*smooth((hud.bottom-.35f)/.065f),
                                   smooth((hud.right-.41f)/.08f)*smooth((hud.bottom-.25f)/.08f));
    peak *= 1.f - (hud.opposite?.98f:.8f)*std::max(crowded,smooth((hud.header-.14f)/.04f));
    float y = startY + (endY - startY) * u + peak * 4 * u * (1 - u);
    const float scale = initial * (1 - u) + size * fit * u;
    const float align = reduced ? 0.f : 1 - smooth(age / .3f);
    // In low windows, pass below the confirmation row and then between
    // the row and the action column. Work in the camera plane so the
    // arc still meets the original portrait and the terrain sample.
    if (hud.opposite && hud.right>.46f && hud.rail>.69f && u<1.f) {
        const float endAlong=(endX-cam.x)*sy+(endZ-cam.z)*cy;
        const float endSide=(endX-cam.x)*cy-(endZ-cam.z)*sy;
        const float finalDepth=cam.distance-endAlong*cp-(endY-cam.y)*sp;
        const float corridor=smooth((.10f*cam.distance-std::abs(targetSide))/std::max(.01f,.06f*cam.distance))*
                             smooth((finalDepth-.25f*cam.distance)/std::max(.01f,.25f*cam.distance));
        const float sideAt=side*(1-u)+endSide*u+lead;
        const float depthAt=depth*(1-u)+finalDepth*u-peak*4*u*(1-u)*sp;
        const float width=depthAt*tanX;
        const float low=width*(2*hud.right-1)+.17f*scale;
        const float high=(depthAt-.4f*scale*sp)*tanX*(2*hud.rail-1)-.17f*scale;
        const float arrive=endSide*depthAt/std::max(.1f,finalDepth);
        const float safe=std::clamp(arrive,std::min(low,high),high);
        const float start=side*depthAt/std::max(.1f,depth);
        const float pass=smooth(age/.48f);
        const float shift=(start+(safe-start)*pass-sideAt+(arrive-safe)*smooth((age-.68f)/.17f))
                         *smooth((hud.right-.48f)/.02f);
        // The portrait faces the screen at launch. Its forehead stays
        // higher than an upright guide's until the root tilt has eased out.
        float faceY=up*(1-u)+((endY-cam.y)*cp-endAlong*sp)*u+(peak*4*u*(1-u)+.39f*scale)*cp;
        if (align>0) faceY+=.39f*scale*(std::cos(pitch*(1-align))-cp);
        // Keep clearance for the near edge as the face turns toward the camera.
        if (age<.44f) faceY+=.07f*scale*sp*smooth(age/.15f)*(1-smooth((age-.30f)/.14f));
        const float under=(depthAt-.39f*scale*sp)*tanY*(1-2*hud.bottom);
        const float down=std::max(0.f,faceY-under)*smooth((hud.right-.46f)/.02f)*smooth(u/.003f)*(1-smooth((age-.4f)/.40f));
        x+=corridor*(cy*shift+sy*sp*down);
        z+=corridor*(cy*sp*down-sy*shift);
        y-=corridor*cp*down;
    }
    // Start parallel to the portrait plane, including from steep overhead views.
    // Turn toward the viewer before the arm starts to reach.
    const float yaw = std::atan2(ex - x, ez - z);
    // Fly away from the viewer, turning in the direction of travel.
    // The camera-relative angle settles before the arm fully extends.
    const float turn = reduced ? 0.f : (side > 0 ? -1.f : 1.f) * 2.67f *
        smooth((age-.16f)/.20f) * (1-smooth((age-.38f)/.40f));
    // Look up on the return from a glance when a high orbit would
    // show mostly the crown. Measure from eye level, even on a slope.
    float viewerLift = 0;
    const float dy = ey-y-.28f*scale;
    if (!reduced && age>.48f && dy>0) {
        const float dx=ex-x, dz=ez-z;
        const float elevation=dy/std::sqrt(std::max(.0001f,dx*dx+dy*dy+dz*dz));
        viewerLift=.32f*smooth((elevation-.63f)/.30f)*smooth((age-.48f)/.42f);
    }
    return {x,
            y,
            z,
            yaw + align * std::remainder(cam.yaw - yaw, 6.2831853f) + turn,
            scale,
            reduced ? 0.f : elapsed,
            reduced ? 1.f : smooth((age - .3f) / .6f),
            tx,
            ty,
            tz,
            pitch * align,
            viewerLift};
}
} // namespace wild
