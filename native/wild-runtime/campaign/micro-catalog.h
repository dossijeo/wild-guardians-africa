#pragma once
#include <string_view>

namespace wild::campaign::micro {
enum class Category { beneficial, nuisance, emergency };
enum class Period { day, night, any };
enum class Habitat { all, dry, wet, cliffs };
enum class Effect { coin, awakening, growth, water };
enum class Family { Collect, Catch, Scatter, Brush, Rub, Swirl, Gather, Pull, Hold, Guide };
inline constexpr const char *code(Effect e) {
    switch (e) {
    case Effect::coin:return "M";
    case Effect::awakening:return "D";
    case Effect::growth:return "G";
    case Effect::water:return "W";
    }
    return "";
}
inline constexpr int amount(Effect e) { return e==Effect::growth?5:1; }
struct Definition {
    std::string_view id;
    Category category;
    Period period=Period::day;
    Habitat habitat=Habitat::all;
    double weight=.6;
    int wait=85, duration=7;
    Effect effect=Effect::coin;
    Family family=Family::Collect;
    bool wood=false;
};

// Only the gameplay properties of an opportunity. Sprite, sound and pointer
// recognizers belong to the display and never supply the economic effect.
inline constexpr Definition catalogue[]={
    {"seeds",Category::beneficial,Period::day,Habitat::all,1.2,55,10,Effect::coin,Family::Collect},
    {"fireflies",Category::beneficial,Period::night,Habitat::all,1.,60,12,Effect::awakening,Family::Collect},
    {"birds",Category::nuisance,Period::day,Habitat::all,.65,80,10,Effect::coin,Family::Scatter},
    {"butterflies",Category::beneficial,Period::day,Habitat::all,.6,85,10,Effect::growth,Family::Collect},
    {"beetle",Category::beneficial,Period::day,Habitat::all,.18,160,8,Effect::coin,Family::Catch},
    {"locusts",Category::nuisance,Period::day,Habitat::all,.6,85,12,Effect::growth,Family::Scatter},
    {"termites",Category::nuisance,Period::day,Habitat::all,.6,85,12,Effect::coin,Family::Brush,true},
    {"raincloud",Category::beneficial,Period::day,Habitat::all,.6,85,12,Effect::water,Family::Gather},
    {"fire",Category::emergency,Period::day,Habitat::dry,.08,360,10,Effect::coin,Family::Rub},
    {"storm",Category::emergency,Period::any,Habitat::all,.08,360,10,Effect::water,Family::Rub},
    {"feather",Category::beneficial,Period::day,Habitat::all,.6,85,8,Effect::awakening,Family::Catch},
    {"dew",Category::beneficial,Period::day,Habitat::all,.6,85,10,Effect::water,Family::Catch},
    {"flower",Category::beneficial,Period::day,Habitat::all,.6,85,10,Effect::growth,Family::Hold},
    {"spirit",Category::beneficial,Period::night,Habitat::all,.6,85,8,Effect::awakening,Family::Catch},
    {"goldenleaves",Category::beneficial,Period::day,Habitat::all,.6,85,10,Effect::coin,Family::Collect},
    {"star",Category::beneficial,Period::night,Habitat::all,.18,160,8,Effect::awakening,Family::Catch},
    {"pollen",Category::beneficial,Period::day,Habitat::all,.6,85,12,Effect::growth,Family::Gather},
    {"rainbow",Category::beneficial,Period::any,Habitat::all,.6,85,12,Effect::awakening,Family::Gather},
    {"rareseed",Category::beneficial,Period::day,Habitat::all,.18,160,8,Effect::growth,Family::Catch},
    {"weeds",Category::nuisance,Period::day,Habitat::all,.6,85,12,Effect::growth,Family::Pull},
    {"ants",Category::nuisance,Period::day,Habitat::all,.6,85,12,Effect::coin,Family::Brush},
    {"burrow",Category::nuisance,Period::day,Habitat::all,.6,85,10,Effect::coin,Family::Catch},
    {"dustdevil",Category::nuisance,Period::day,Habitat::dry,.6,85,12,Effect::growth,Family::Swirl},
    {"fog",Category::nuisance,Period::any,Habitat::wet,.6,85,10,Effect::growth,Family::Rub},
    {"pathleaves",Category::nuisance,Period::day,Habitat::all,.6,85,10,Effect::coin,Family::Brush},
    {"spores",Category::nuisance,Period::any,Habitat::all,.6,85,12,Effect::growth,Family::Scatter},
    {"debris",Category::nuisance,Period::day,Habitat::all,.6,85,10,Effect::coin,Family::Brush},
    {"web",Category::nuisance,Period::day,Habitat::all,.6,85,10,Effect::growth,Family::Rub},
    {"insects",Category::nuisance,Period::day,Habitat::all,.6,85,12,Effect::growth,Family::Scatter},
    {"grain",Category::nuisance,Period::day,Habitat::all,.6,85,12,Effect::coin,Family::Gather},
    {"snake",Category::nuisance,Period::day,Habitat::all,.6,85,12,Effect::coin,Family::Guide},
    {"thornseeds",Category::nuisance,Period::day,Habitat::all,.6,85,10,Effect::growth,Family::Brush},
    {"hail",Category::emergency,Period::any,Habitat::all,.07,360,12,Effect::water,Family::Brush},
    {"vortex",Category::emergency,Period::day,Habitat::dry,.07,360,12,Effect::awakening,Family::Swirl},
    {"gust",Category::emergency,Period::day,Habitat::all,.07,360,10,Effect::growth,Family::Brush},
    {"branch",Category::emergency,Period::day,Habitat::all,.07,360,8,Effect::coin,Family::Brush},
    {"lightning",Category::emergency,Period::any,Habitat::all,.07,360,10,Effect::awakening,Family::Rub},
    {"heat",Category::emergency,Period::day,Habitat::dry,.07,360,10,Effect::growth,Family::Rub},
    {"fallingdebris",Category::emergency,Period::day,Habitat::cliffs,.07,360,10,Effect::coin,Family::Brush},
    {"smoke",Category::emergency,Period::any,Habitat::all,.07,360,10,Effect::growth,Family::Rub}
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
