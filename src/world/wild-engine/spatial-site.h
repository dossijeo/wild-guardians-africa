#pragma once
#include <array>
#include <cmath>
#include <cstdint>
#include <utility>
#include <vector>

namespace wild::spatial {
using Point = std::array<double,2>;
using Polygon = std::vector<Point>;
struct Removal { std::int32_t group,gx,gz; };
double distance(Point,Point);
bool overlaps(const Polygon &,const Polygon &);
double clearance(const Polygon &,Point);
// Shorten an already clear segment to its first contact with a closed disc.
bool stopAtDisc(Point from,Point center,double radius,Point &end);
// Approach the closest edge from outside. Reject sources inside the footprint.
bool servicePoint(const Polygon &,Point source,double gap,Point &result);

// Shared by the crop planner, construction tools and tutorial guide. Queries
// use the resident world, never a renderer copy. A proposal does not mutate it.
int solidBarrierAt(double x,double z,double halfX,double halfZ,double yaw,bool gate=false);
bool installBarriers(int count,int passages);
bool removeDefense(int id);
int diskAvailable(float x,float z,double radius);
struct Plot {
    Point at;
    Polygon hull;
    Point low,high;
    std::vector<Removal> remove;
    Plot(Point,Polygon);
    bool dry() const;
    enum class Foundation { Level, FollowGround };
    bool buildable(Foundation foundation=Foundation::Level);
    bool plantable();
    double route(Point entry,Point destination) const;
  private:
    template<class Check> bool samples(double step,double edge,Check accept) const;
    bool collectProps(double radius);
};
} // namespace wild::spatial
