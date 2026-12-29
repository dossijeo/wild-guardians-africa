#pragma once
#include <string>
#include <string_view>

namespace wild::hud::micro {
enum class CardPhase { Offer, Pending, Success, Expired, Silent, Mature, Water, Farmer, Missing, Limit, Full, Short, Interrupted };
enum class HintPath { Collect, Catch, Scatter, Brush, Rub, Swirl, Gather, Pull, Hold, Guide };
struct Phrase {
    std::string es,en;
    const std::string &operator()(bool english) const { return english ? en : es; }
};
struct CardText {
    std::string_view type,effect;
    HintPath path;
    Phrase title, instruction, success;
};
// The key is stable across catalog reordering. Shared strings are owned once
// because both HUD implementations take std::string by const reference.
inline const CardText cardTexts[] = {
    {"seeds","M",HintPath::Collect,{"Semillas sueltas","Loose seeds"},
        {"Desliza sobre las semillas.","Swipe over the seeds."},{"¡Semillas recogidas!","Seeds collected!"}},
    {"fireflies","D",HintPath::Collect,{"Luciérnagas","Fireflies"},
        {"Une las luces con el dedo.","Connect the lights with your finger."},{"¡Luz reunida!","Lights gathered!"}},
    {"birds","M",HintPath::Scatter,{"Pájaros hambrientos","Hungry birds"},
        {"Desliza para espantarlos.","Swipe to scare them away."},{"¡Cosecha a salvo!","Crop safe!"}},
    {"butterflies","G",HintPath::Collect,{"Mariposas","Butterflies"},
        {"Pasa por las mariposas.","Swipe over the butterflies."},{"¡Flor polinizada!","Flower pollinated!"}},
    {"beetle","M",HintPath::Catch,{"Escarabajo dorado","Golden beetle"},
        {"Toca el escarabajo.","Tap the beetle."},{"¡Tesoro encontrado!","Treasure found!"}},
    {"locusts","G",HintPath::Scatter,{"Langostas","Locusts"},
        {"Barre la plaga hacia fuera.","Sweep the locusts away."},{"¡Brote despejado!","Sprout cleared!"}},
    {"termites","M",HintPath::Brush,{"Termitas en la empalizada","Termites on the fence"},
        {"Desliza sobre las termitas.","Swipe over the termites."},{"¡Madera limpia!","Wood cleaned!"}},
    {"raincloud","W",HintPath::Gather,{"Nubes de lluvia","Rain clouds"},
        {"Arrastra las nubes al cultivo.","Drag the clouds to the crop."},{"¡Cultivo regado!","Crop watered!"}},
    {"fire","M",HintPath::Rub,{"Fuego en el surco","Fire in the furrow"},
        {"Frota las llamas.","Rub the flames."},{"¡Fuego apagado!","Fire out!"}},
    {"storm","W",HintPath::Rub,{"Tormenta","Storm"},
        {"Frota la nube oscura.","Rub the dark cloud."},{"¡Lluvia aprovechada!","Rain collected!"}},
    {"feather","D",HintPath::Catch,{"Pluma del guardián","Guardian's feather"},
        {"Toca la pluma.","Tap the feather."},{"¡Pluma recuperada!","Feather recovered!"}},
    {"dew","W",HintPath::Catch,{"Gotas de rocío","Dewdrops"},
        {"Toca las gotas.","Tap the drops."},{"¡Rocío recogido!","Dew collected!"}},
    {"flower","G",HintPath::Hold,{"Flor cerrada","Closed flower"},
        {"Mantén pulsada la flor.","Press and hold the flower."},{"¡Ha florecido!","It's blooming!"}},
    {"spirit","D",HintPath::Catch,{"Espíritu errante","Wandering spirit"},
        {"Toca el espíritu.","Tap the spirit."},{"¡Espíritu liberado!","Spirit freed!"}},
    {"goldenleaves","M",HintPath::Collect,{"Hojas doradas","Golden leaves"},
        {"Desliza sobre las hojas.","Swipe over the leaves."},{"¡Oro entre las hojas!","Gold in the leaves!"}},
    {"star","D",HintPath::Catch,{"Estrella fugaz","Shooting star"},
        {"Toca la estrella.","Tap the star."},{"¡Estrella atrapada!","Star caught!"}},
    {"pollen","G",HintPath::Gather,{"Polen disperso","Scattered pollen"},
        {"Arrastra el polen a la flor.","Drag the pollen to the flower."},{"¡Polen reunido!","Pollen gathered!"}},
    {"rainbow","D",HintPath::Gather,{"Arcoíris roto","Broken rainbow"},
        {"Lleva los colores al arco.","Drag the colors to the arc."},{"¡Arco completo!","Rainbow restored!"}},
    {"rareseed","G",HintPath::Catch,{"Semilla rara","Rare seed"},
        {"Toca la semilla brillante.","Tap the glowing seed."},{"¡Brote fortalecido!","Sprout strengthened!"}},
    {"weeds","G",HintPath::Pull,{"Malas hierbas","Weeds"},
        {"Tira de las hierbas hacia arriba.","Pull the weeds up."},{"¡Raíces despejadas!","Roots cleared!"}},
    {"ants","M",HintPath::Brush,{"Hormigas","Ants"},
        {"Barre la hilera de hormigas.","Sweep away the line of ants."},{"¡Surco despejado!","Furrow cleared!"}},
    {"burrow","M",HintPath::Catch,{"Madrigueras","Burrows"},
        {"Toca los agujeros.","Tap the holes."},{"¡Terreno nivelado!","Ground leveled!"}},
    {"dustdevil","G",HintPath::Swirl,{"Remolino de polvo","Dust devil"},
        {"Dibuja círculos en el polvo.","Draw circles in the dust."},{"¡Vuelve la luz!","Light restored!"}},
    {"fog","G",HintPath::Rub,{"Niebla espesa","Thick fog"},
        {"Frota la niebla.","Rub the fog away."},{"¡Niebla despejada!","Fog cleared!"}},
    {"pathleaves","M",HintPath::Brush,{"Hojas en el sendero","Leaves on the path"},
        {"Barre las hojas del camino.","Sweep the leaves off the path."},{"¡Camino limpio!","Path cleared!"}},
    {"spores","G",HintPath::Scatter,{"Esporas","Spores"},
        {"Desliza para dispersarlas.","Swipe to scatter them."},{"¡Hojas limpias!","Leaves cleaned!"}},
    {"debris","M",HintPath::Brush,{"Escombros","Debris"},
        {"Barre los restos del surco.","Sweep the debris out of the furrow."},{"¡Restos recogidos!","Debris collected!"}},
    {"web","G",HintPath::Rub,{"Telarañas","Cobwebs"},
        {"Frota los hilos.","Rub the strands away."},{"¡Tallo libre!","Stem freed!"}},
    {"insects","G",HintPath::Scatter,{"Insectos","Insects"},
        {"Desliza para ahuyentarlos.","Swipe to chase them away."},{"¡Planta despejada!","Plant cleared!"}},
    {"grain","M",HintPath::Gather,{"Grano derramado","Spilled grain"},
        {"Arrastra el grano al saco.","Drag the grain to the sack."},{"¡Saco lleno!","Sack filled!"}},
    {"snake","M",HintPath::Guide,{"Serpiente","Snake"},
        {"Arrastra la cabeza fuera del círculo.","Drag the head out of the circle."},{"¡Serpiente a salvo!","Snake safe!"}},
    {"thornseeds","G",HintPath::Brush,{"Abrojos","Burrs"},
        {"Barre las semillas espinosas.","Sweep away the prickly seeds."},{"¡Suelo despejado!","Soil cleared!"}},
    {"hail","W",HintPath::Brush,{"Granizo","Hail"},
        {"Barre el granizo de las hojas.","Sweep the hail off the leaves."},{"¡Hielo aprovechado!","Ice collected!"}},
    {"vortex","D",HintPath::Swirl,{"Vórtice oscuro","Dark vortex"},
        {"Traza círculos en el vórtice.","Draw circles in the vortex."},{"¡Energía liberada!","Energy released!"}},
    {"gust","G",HintPath::Brush,{"Ráfaga de viento","Gust of wind"},
        {"Barre las ráfagas hacia fuera.","Sweep the gusts away."},{"¡El tallo se endereza!","Stem straightened!"}},
    {"branch","M",HintPath::Brush,{"Rama caída","Fallen branch"},
        {"Desliza la rama a un lado.","Swipe the branch aside."},{"¡Rama retirada!","Branch removed!"}},
    {"lightning","D",HintPath::Rub,{"Rayos","Lightning"},
        {"Frota los destellos.","Rub the flashes."},{"¡Energía capturada!","Energy captured!"}},
    {"heat","G",HintPath::Rub,{"Calor intenso","Heat wave"},
        {"Frota las ondas de calor.","Rub the heat waves."},{"¡Brote aliviado!","Sprout cooled!"}},
    {"fallingdebris","M",HintPath::Brush,{"Desprendimiento","Rockslide"},
        {"Barre las rocas del cultivo.","Sweep the rocks off the crop."},{"¡Parcela despejada!","Plot cleared!"}},
    {"smoke","G",HintPath::Rub,{"Humo","Smoke"},
        {"Frota el humo.","Rub the smoke away."},{"¡Aire limpio!","Air cleared!"}},
};
static_assert(sizeof(cardTexts)/sizeof(cardTexts[0])==40);
inline const CardText *cardText(std::string_view type) {
    for (const auto &row:cardTexts) if (row.type==type) return &row;
    return nullptr;
}
inline const char *prompt(bool en) { return en?"Prefer to press and hold?":"¿Prefieres mantener pulsado?"; }
inline const char *enableLabel(bool en) { return en?"Enable":"Activar"; }
inline const char *keepLabel(bool en) { return en?"Keep gestures":"Seguir con gestos"; }
inline const Phrase holdInstruction{"Mantén pulsado para completar","Press and hold to complete"};
inline const Phrase readyLabel{"Activar","Activate"};
inline const Phrase noPenalty{"Sin penalización","No penalty"};
inline const Phrase confirming{"Confirmando...","Confirming..."};
inline const Phrase &benefit(std::string_view effect, bool success) {
    static const Phrase coin{"+1 moneda","+1 coin"}, awakening{"+1 Despertar","+1 Awakening"};
    static const Phrase water{"1 riego","1 watering"}, watered{"1 riego aplicado","Crop watered once"};
    static const Phrase growth{"5 s de crecimiento","5 s of growth"}, grown{"5 s de crecimiento ganados","5 s of growth gained"};
    if (effect=="D") return awakening;
    if (effect=="W") return success?watered:water;
    if (effect=="G") return success?grown:growth;
    return coin;
}
inline const Phrase &exitText(CardPhase p) {
    static const Phrase time{"Se acabó el tiempo","Time's up"}, full{"Despertar ya está completo","Awakening is already full"};
    static const Phrase mature{"La planta ya ha madurado","The crop has already matured"};
    static const Phrase water{"Ahora necesita agua","The crop needs water now"};
    static const Phrase farmer{"Ya se encargó el granjero","A farmer already took care of it"};
    static const Phrase missing{"El objetivo ya no está disponible","The target is no longer available"};
    static const Phrase cap{"Ya alcanzaste el límite de hoy","You've reached today's limit"};
    static const Phrase shortTime{"Ya no quedan 5 s de crecimiento","Less than 5 s of growth left"};
    switch (p) {
    case CardPhase::Expired:return time;
    case CardPhase::Mature:return mature;
    case CardPhase::Water:return water;
    case CardPhase::Farmer:return farmer;
    case CardPhase::Limit:return cap;
    case CardPhase::Full:return full;
    case CardPhase::Short:return shortTime;
    default:return missing;
    }
}
} // namespace wild::hud::micro
