#pragma once
#include <string_view>

namespace wild::receiver {
// Half-extents and roof heights of house:* in wild-labs.wgl. The emitter
// and the descent use the same metre scale as the placed mesh.
struct House { float width, depth, roof; };
inline House house(std::string_view culture) {
    if (culture=="suajili") return {4.311f,3.551f,8.f};
    if (culture=="etiope") return {4.678f,3.546f,7.917f};
    if (culture=="mapungubwe") return {4.155f,2.039f,2.481f};
    if (culture=="saheliana") return {6.002f,5.415f,9.f};
    if (culture=="musgum") return {3.757f,2.957f,5.393f};
    return {4,3,6};
}
inline const char *material(std::string_view name) {
    if (name=="zarzas" || name=="empalizada" || name=="reforzado") return "receiver-wood";
    if (name=="adobe") return "receiver-adobe";
    if (name=="piedra") return "receiver-stone";
    return nullptr;
}
// Atelier strikes begin .42 s into the authored 3.1/3.3 second timelines.
inline double lifetime(std::string_view name) {
    if (name=="receiver-block") return .9;
    if (name=="receiver-wood") return 2.68;
    if (name=="receiver-adobe" || name=="receiver-stone") return 2.88;
    return 0;
}
inline constexpr double debrisLife = 5.7;
} // namespace wild::receiver
