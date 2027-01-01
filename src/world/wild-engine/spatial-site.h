#pragma once
#include <array>
#include <cmath>
#include <cstdint>
#include <utility>
#include <vector>

namespace wild::spatial {
// Read a visual tile on the owner thread without loading navigation sectors.
void sampleBedTile(int cx,int cz,float *samples);
void visitVisualChunk(int cx,int cz,void *context,void (*read)(void *));
using Point = std::array<double,2>;
using Polygon = std::vector<Point>;
struct Removal { std::int32_t group,gx,gz; };
double distance(Point,Point);
bool overlaps(const Polygon &,const Polygon &);
double clearance(const Polygon &,Point);
int buildingAt(Point);
// Shorten an already clear segment to its first contact with a closed disc.
bool stopAtDisc(Point from,Point center,double radius,Point &end);
// Short physical rays ignore pass permissions of the selected navigation profile.
bool lineOfEffect(Point from,Point to,double radius);
// Approach the closest edge from outside. Reject sources inside the footprint.
bool servicePoint(const Polygon &,Point source,double gap,Point &result);

// Shared by the crop planner, construction tools and tutorial guide. Queries
// use the resident world, never a renderer copy. A proposal does not mutate it.
int solidBarrierAt(double x,double z,double halfX,double halfZ,double yaw,bool gate=false);
bool installBarriers(int count,int passages);
bool removeDefense(int id);
int diskAvailable(float x,float z,double radius);
// A group of footprints and terrain pads is accepted or rejected as a unit.
// Query the route graph with all footprints present before spending anything.
struct Foundation {
    std::vector<std::array<float,5>> pads;
    std::vector<Polygon> polygons;
    std::vector<Removal> removed;
    bool overlay() const;
    bool clear(Point at) const;
    double route(Point from,Point to) const;
    bool firstConnected(Point from,const std::vector<Point> &choices,Point &out) const;
    bool reachesAll(Point from,const std::vector<Point> &destinations) const;
    bool apply(bool inspectOnly) const;
};

struct Plot {
    Point at;
    Polygon hull;
    Point low,high;
    std::vector<Removal> remove;
    Plot(Point,Polygon);
    bool dry() const;
    enum class Foundation { Level, FollowGround };
    bool buildable(Foundation foundation=Foundation::Level,const Polygon *wallCore=nullptr);
    bool plantable();
    double route(Point entry,Point destination) const;
  private:
    template<class Check> bool samples(double step,double edge,Check accept) const;
    bool collectProps(double radius);
};
} // namespace wild::spatial
