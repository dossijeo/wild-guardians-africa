#include "world-camera.h"
#include "terrain-pipeline.h"
#include <iostream>
#include <stdexcept>
#include <limits>
void check(bool v, const char *s) {
    if (!v)
        throw std::runtime_error(s);
}
#include "world-camera-motion.h"
#include "webgpu/camera-solids.h"
#include "world-guide.h"
static void canyonZoom() {
    struct Mesh { const void *vertices; size_t vertexCount; };
    for (int slot : {2,3,4}) {
        // LOD0 bounds and a zoom path through a solid part of each canyon rock.
        const float top = slot == 2 ? 24.f : slot == 3 ? 27.f : 15.f;
        const float x = slot == 2 ? 11.958f : slot == 3 ? 8.019f : 11.259f;
        const float z = slot == 2 ? 10.215f : slot == 3 ? 8.572f : 6.753f;
        const float verts[][8] = {{-x,0,-z},{x,top,z}};
        const std::vector<Mesh> meshes{{verts,2}};
        for (int biome : {0,4}) {
            WorldFrame frame{};
            frame.biome=biome;
            frame.chunks.resize(1);
            frame.chunks[0].props.push_back({0,0,0,1,0,0,slot});
            frame.cameraObstacles.add("prop:"+std::to_string(slot),verts,2,32,biome);
            wild::render::BiomeProps rows;
            check(rows.assignChunks(frame.chunks),"canyon prop rows");
            wild::webgpu::CameraSolids web;
            web.page(biome,slot,meshes,rows);
            check(web.rocks[0].props.size()==(biome==4 ? 1u : 0u),"web retained wrong biome");
            WorldCamera orbit{slot==4 ? 6.17f : .37f,0,-8.63512f,0,.4107963f,20};
            const int tick=slot==2 ? 1 : slot==3 ? 4 : 5;
            for (int k=0;k<tick;++k) wild::zoomCamera(orbit,1.f);
            wild::liftCamera(orbit,[](float,float){return 0.f;});
            auto display=orbit, browser=orbit;
            wild::clearCameraEye(display,frame,1920,1080);
            web.present(browser,biome,frame.items,1920,1080);
            auto eye=[](const WorldCamera &c){return c.y+c.distance*std::sin(c.pitch);};
            check(std::abs(eye(display)-eye(browser))<.0001f,"canyon backend mismatch");
            if (biome==4) {
                check(eye(display)>top+.2f && eye(orbit)<top,"zoom inside canyon rock");
                if (slot==2) {
                    check(eye(display)-top>z,"mesa top fills the viewport");
                    auto aimed=orbit;
                    aimed.x=0; aimed.z=-orbit.distance*std::cos(orbit.pitch);
                    auto reset=aimed;
                    wild::clearCameraEye(aimed,frame,1920,1080);
                    web.present(reset,biome,frame.items,1920,1080);
                    check(eye(aimed)-top>z && std::abs(eye(aimed)-eye(reset))<.0001f,"mesa focus");
                }
                for (float yaw : {0.f,1.21f,-2.4f}) {
                    auto &p=frame.chunks[0].props[0];
                    p.yaw=yaw;
                    const float sn=std::sin(yaw),cs=std::cos(yaw);
                    const float gx=orbit.x*cs-19*sn, gz=-orbit.x*sn-19*cs;
                    WorldCamera cam{0,0,0,yaw,.4107963f,21};
                    wild::render::CameraFocus focus;
                    auto plan=[&](bool guide,bool reduced) {
                        focus.start(cam,gx,gz,reduced,guide);
                        focus.clearSight(cam,0,frame.cameraObstacles,frame.biome,frame.chunks,frame.items);
                    };
                    plan(false,false);
                    check(!focus.lift,"non-guide camera moved");
                    cam.yaw=yaw+3.14159265f;
                    plan(true,false);
                    check(!focus.lift,"rock behind target changed focus");
                    cam.yaw=yaw;
                    plan(true,false);
                    const float tilt=focus.lift;
                    check(tilt>0,"canyon marker hidden");
                    if (!yaw) {
                        auto alt=focus;alt.lift=0;
                        alt.clearSight(cam,0,web.catalog,frame.biome,web.rocks,frame.items);
                        check(alt.lift==tilt,"retained web props missed canyon focus");
                    }
                    auto interrupted=cam;
                    focus.advance(interrupted,.1f);
                    check(interrupted.pitch>cam.pitch && interrupted.pitch<cam.pitch+tilt,"guide pitch jumped");
                    focus.cancel();
                    check(!focus.moving() && !focus.framing && !focus.lift,"guide kept manual pitch");
                    for (bool reduced : {false,true}) {
                        plan(true,reduced);
                        auto view=cam;
                        for (int k=0;k<(reduced?1:40);++k) focus.advance(view,.016f);
                        check(view.x==gx && view.z==gz && view.yaw==yaw && view.distance==cam.distance &&
                              view.pitch==cam.pitch+tilt,"guide lost destination");
                        const float edge=19-z;
                        check(view.distance*std::cos(view.pitch)<edge ||
                              std::tan(view.pitch)*edge>top,"blocked marker after guide pan");
                    }
                    p.yaw=0;
                }
                float last=eye(display);
                for (int i=1;i<=800;++i) {
                    display=orbit;
                    display.x+=.05f*i;
                    wild::clearCameraEye(display,frame,1920,1080);
                    check(eye(display)<=last+.0001f && last-eye(display)<.1f,"abrupt canyon release");
                    last=eye(display);
                }
                check(last==eye(orbit),"canyon orbit not restored");
            } else check(eye(display)==eye(orbit),"savanna tree lifted camera");
        }
    }
}
static void canyonGuide() {
    // First centre of the Swahili village. A rotated spire hides both
    // the marker and the guide at the end of the original automatic pan.
    WorldFrame frame{};
    frame.biome=4;
    frame.chunks.resize(1);
    frame.chunks[0].props.push_back({11.679867f,28.631575f,40.266788f,.837034f,5.382602f,7.174215f,3});
    frame.cameraObstacles.props[3]={8.019f,8.572f,27.f};
    WorldCamera cam{0,0,0,1.114f,.64f,65};
    auto plan=[&]() {
        wild::render::CameraFocus focus;
        focus.start(cam,-27.914009f,20.295039f,false,true);
        focus.clearSight(cam,3.708148f,frame.cameraObstacles,frame.biome,frame.chunks,frame.items);
        return cam.pitch+focus.lift;
    };
    check(std::abs(plan()-.92264f)<.001f,"spire occluded first centre");
    cam.pitch=1.1f;
    check(plan()==cam.pitch,"clear high view moved");
    cam.pitch=.64f;
    cam.distance=25;
    check(plan()==cam.pitch,"rock beyond camera moved guide view");
}
static void villageSight() {
    WorldFrame frame{};
    auto &catalog=frame.cameraObstacles;
    // Suajili B and C. Compact support points preserve the measured roof bounds.
    const float tower[][3]={{2.320f,0,1.596f},{.11243f,8.70321f,.34618f}};
    const float home[][3]={{4.31103f,0,3.55135f},{3.17847f,8,3.28084f}};
    catalog.add("unit:suajili-05",tower,2,sizeof(tower[0]));
    catalog.add("house:suajili",home,2,sizeof(home[0]));
    auto plan=[&](float x,float z,float yaw,float pitch,bool guide=true,bool reduced=false,
                  float distance=25,int width=1280,int height=720) {
        WorldCamera cam{60,0,0,yaw,pitch,distance};
        wild::render::CameraFocus focus;
        focus.start(cam,x,z,reduced,guide);
        focus.clearSight(cam,6.991f,catalog,frame.biome,frame.chunks,frame.items,width,height);
        if (reduced) focus.advance(cam,0);
        else for (int i=0;i<7;++i) focus.advance(cam,.1f);
        check(cam.x==x && cam.z==z && cam.yaw==yaw && cam.distance==distance,"village orbit drift");
        return cam.pitch;
    };
    frame.items.push_back({"unit:suajili-05",72.389f,7.003f,-3.802f});
    check(plan(83,0,-1.914f,.41f)>.79f,"tower hides guide");
    check(plan(83,0,-1.914f,.72f)==.72f,"empty tower corner");
    check(plan(83,0,-1.914f,.41f,false)==.41f,"manual tower focus");
    frame.items.push_back({"house:suajili",83,7.003f,0});
    check(plan(82.5f,7.5f,3.08f,.41f,true,true)>1.11f,"house hides planting site");
    check(plan(82.5f,7.5f,3.08f,1.1f)==1.1f,"empty roof corner");
    check(plan(82.5f,7.5f,.5f,.72f)==.72f,"clear planting view");
    for (bool reduced : {false,true}) {
        const float side=plan(82.5f,7.5f,-2.268928f,.41f,true,reduced);
        check(side>.72f && side<.76f,"house hides guide beside clear planting marker");
    }
    for (bool reduced : {false,true}) {
        auto near=[&](float d){return plan(82.5f,7.5f,-2.3561945f,.41f,true,reduced,d);};
        check(near(14)>.72f && std::abs(near(15.99f)-near(16))<.01f,"roof cut at medium zoom");
        check(plan(82.5f,7.5f,-2.3561945f,.41f,false,reduced,14)==.41f,"manual zoom changed");
    }
    check(plan(83,0,0,.41f)==.41f,"own house");
    frame.items.clear();
    frame.items.push_back({"house:suajili",0,7.003f,26});
    auto &item=frame.items.back();
    item.yaw=1.57079633f;
    check(plan(0,0,0,.41f)==.41f,"clear distant roof");
    item.scaleX=5;
    check(plan(0,0,0,.41f)>.41f,"rotated long roof");
    item.mesh="crop:test";
    frame.chunks.resize(1);
    frame.chunks[0].props.push_back({0,7,10,1,0,0,3});
    catalog.props[3]={2,2,20};
    frame.biome=0;
    check(plan(0,0,0,.41f)==.41f,"savanna vegetation used canyon bounds");
}
static void obstacleCamera() {
    WorldFrame frame{};
    auto &catalog = frame.cameraObstacles;
    const float roof[][3] = {{-3, 0, -.5f}, {3, 6, .5f}};
    const float stone[][3] = {{-.8f, 0, -.9f}, {.8f, 3, .9f}};
    for (auto name : {"house:test", "unit:test", "crop:test"})
        catalog.add(name, roof, 2, sizeof(roof[0]));
    for (auto name : {"prop:10", "prop:11", "prop:12", "prop:17", "prop:18", "prop:19"})
        catalog.add(name, stone, 2, sizeof(stone[0]));
    WorldCamera camera{0,0,0,0,.101f,8};
    auto base = [&] { wild::liftCamera(camera, [](float,float) { return 0.f; }); };
    auto eye = [&] {
        base();
        auto display = camera;
        wild::clearCameraEye(display, frame, 1920, 1080);
        wild::WorldScene scene{};
        float vp[16];
        check(wild::worldView(display.x,display.y,display.z,display.yaw,display.pitch,display.distance,
                              1920,1080,scene,vp), "valid camera after clearance");
        float x, y;
        check(wild::worldNdc(vp,camera.x,camera.y,camera.z,x,y) && std::abs(x)<.001f &&
              std::abs(y)<(display.pitch == 1.48f ? .26f : .001f), "focus stays in frame");
        check(std::abs(scene.eyeNight[2] - camera.z - camera.distance*std::cos(std::min(camera.pitch,1.48f))) < .0001f,
              "lift preserves eye footprint");
        return scene.eyeNight[1];
    };
    float groundEye = eye();
    float z = 8*std::cos(.101f);
    frame.items.push_back({"unit:test", 0, .1f, z});
    check(eye() > 6.3f && camera.distance == 8 && camera.pitch == .101f, "village roof");
    frame.items[0].mesh = "house:test";
    frame.items[0].yaw = 1.57079633f;
    frame.items[0].scaleX = 2;
    frame.items[0].z = z + 5.95f;
    check(eye() > 6.3f, "rotated scaled center");
    frame.items[0].mesh = "crop:test";
    check(eye() == groundEye && camera.distance == 8, "released on replacement");
    frame.chunks.resize(1);
    auto &props = frame.chunks.front().props;
    for (int i : {10,11,12,17,18,19}) {
        props = {{0,.2f,z,1.5f,.7f,0,i}};
        frame.biome = i == 19 ? 2 : 0;
        check(eye() > 4.9f, "rock or landmark");
    }
    frame.biome = 0;
    check(eye() == groundEye, "basin ignored");
    props[0].slot = 10;
    frame.items.push_back({"house:test", 0, 0, z});
    check(eye() > 6.2f && eye() < 6.5f, "overlap uses maximum");
    float last = eye();
    for (int i = 1; i <= 200; ++i) {
        camera.x = i*.05f;
        const float h = eye();
        check(h <= last + .0001f && last-h < .085f, "continuous release on pan");
        last = h;
    }
    check(last == groundEye && camera.distance == 8, "full recovery after pan");
    camera = {0,0,0,0,1.5058f,4};
    frame.items.back().z = 0;
    check(eye() > 6.2f && camera.pitch == 1.5058f && camera.distance == 4, "vertical clamp");
    frame.items.clear();
    props.clear();
    base();
    const float y = camera.y;
    check(eye() > 0 && camera.y == y && camera.distance == 4, "vertical recovery");
}
int main() {
    try {
        villageSight();
        obstacleCamera();
        canyonZoom();
        canyonGuide();
        for (auto wh : {std::pair<int, int>{1280, 720}, {390, 844}, {740, 360}})
            for (float yaw : {0.f, 1.f})
                for (float pitch : {0.f, 1.48f, -1.50f, 3.f}) {
                    wild::WorldScene s{};
                    s.eyeNight[3] = .4f;
                    float m[16];
                    check(wild::worldView(2, 3, 4, yaw, pitch, 25, wh.first, wh.second, s, m), "view");
                    float cx = m[0] * 2 + m[4] * 3 + m[8] * 4 + m[12],
                          cy = m[1] * 2 + m[5] * 3 + m[9] * 4 + m[13],
                          w = m[3] * 2 + m[7] * 3 + m[11] * 4 + m[15];
                    check(std::abs(cx) < 1e-4 && std::abs(cy) < 1e-4 && w > 0, "target projection");
                    check(s.eyeNight[3] == .4f, "night preserved");
                }
        wild::WorldScene s{};
        s.eyeNight[0] = 42;
        float m[16] = {};
        check(!wild::worldView(0, 0, 0, 0, 0, 10, 0, 1, s, m) && s.eyeNight[0] == 42, "invalid viewport");
        check(!wild::worldView(0, 0, 0, std::numeric_limits<float>::quiet_NaN(), 0, 1, 1, 1, s, m), "nan");
        auto d = wild::terrain::description(SDL_GPU_TEXTUREFORMAT_B8G8R8A8_UNORM);
        check(d.info.vertex_input_state.vertex_buffer_descriptions == &d.buffer &&
                  d.info.vertex_input_state.vertex_attributes == d.attrs && d.buffer.pitch == 52,
              "buffer");
        const unsigned offsets[] = {0, 12, 24, 32, 44};
        for (int i = 0; i < 5; i++)
            check(d.attrs[i].offset == offsets[i] && d.attrs[i].location == unsigned(i), "attribute");
        check(d.info.depth_stencil_state.enable_depth_test && d.info.depth_stencil_state.enable_depth_write &&
                  d.info.depth_stencil_state.compare_op == SDL_GPU_COMPAREOP_LESS &&
                  d.info.rasterizer_state.enable_depth_clip,
              "depth");
        std::cout << "PASS world camera and terrain description\n";
        return 0;
    } catch (const std::exception &e) {
        std::cerr << e.what() << '\n';
        return 1;
    }
}
