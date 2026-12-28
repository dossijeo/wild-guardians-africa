#pragma once
#include <string_view>

namespace wild::campaign::micro {
enum class Category { beneficial, nuisance, emergency };
enum class Period { day, night, any };
enum class Habitat { all, dry, wet, cliffs };
enum class Effect { none, coin, harvestLoss };
struct Definition {
    std::string_view id;
    Category category;
    Period period=Period::day;
    Habitat habitat=Habitat::all;
    double weight=.6;
    int wait=85, duration=7;
    Effect effect=Effect::none;
    bool wood=false;
};

// Only the gameplay properties of an opportunity. Sprite, sound and pointer
// recognizers belong to the display and never supply the economic effect.
inline constexpr Definition catalogue[]={
    {"seeds",Category::beneficial,Period::day,Habitat::all,1.2,55,6,Effect::coin},
    {"fireflies",Category::beneficial,Period::night,Habitat::all,1.,60},
    {"birds",Category::nuisance,Period::day,Habitat::all,.65,80,6,Effect::harvestLoss},
    {"butterflies",Category::beneficial},
    {"beetle",Category::beneficial,Period::day,Habitat::all,.18,160},
    {"locusts",Category::nuisance},
    {"termites",Category::nuisance,Period::day,Habitat::all,.6,85,7,Effect::none,true},
    {"raincloud",Category::beneficial},
    {"fire",Category::emergency,Period::day,Habitat::dry,.08,360},
    {"storm",Category::emergency,Period::any,Habitat::all,.08,360},
    {"feather",Category::beneficial},
    {"dew",Category::beneficial},
    {"flower",Category::beneficial},
    {"spirit",Category::beneficial,Period::night},
    {"goldenleaves",Category::beneficial},
    {"star",Category::beneficial,Period::night,Habitat::all,.18,160},
    {"pollen",Category::beneficial},
    {"rainbow",Category::beneficial,Period::any},
    {"rareseed",Category::beneficial,Period::day,Habitat::all,.18,160},
    {"weeds",Category::nuisance},
    {"ants",Category::nuisance},
    {"burrow",Category::nuisance},
    {"dustdevil",Category::nuisance,Period::day,Habitat::dry},
    {"fog",Category::nuisance,Period::any,Habitat::wet},
    {"pathleaves",Category::nuisance},
    {"spores",Category::nuisance,Period::any},
    {"debris",Category::nuisance},
    {"web",Category::nuisance},
    {"insects",Category::nuisance},
    {"grain",Category::nuisance},
    {"snake",Category::nuisance},
    {"thornseeds",Category::nuisance},
    {"hail",Category::emergency,Period::any,Habitat::all,.07,360},
    {"vortex",Category::emergency,Period::day,Habitat::dry,.07,360},
    {"gust",Category::emergency,Period::day,Habitat::all,.07,360},
    {"branch",Category::emergency,Period::day,Habitat::all,.07,360},
    {"lightning",Category::emergency,Period::any,Habitat::all,.07,360},
    {"heat",Category::emergency,Period::day,Habitat::dry,.07,360},
    {"fallingdebris",Category::emergency,Period::day,Habitat::cliffs,.07,360},
    {"smoke",Category::emergency,Period::any,Habitat::all,.07,360}
};
inline const Definition *find(std::string_view id) {
    for (auto &d:catalogue) if (d.id==id) return &d;
    return nullptr;
}
inline bool compatible(const Definition &d,std::string_view biome,bool night) {
    if ((night && d.period==Period::day) || (!night && d.period==Period::night)) return false;
    if (d.habitat==Habitat::all) return true;
    if (d.habitat==Habitat::cliffs) return biome=="volcanes" || biome=="gran-canon";
    const bool wet=biome=="gran-rio" || biome=="manglares";
    if (d.habitat==Habitat::wet) return wet;
    return biome=="sabana" || biome=="desierto" || biome=="volcanes" || biome=="gran-canon";
}
} // namespace wild::campaign::micro
