include(campaign/balance.cmake)
set(TEMPLATES "${CMAKE_CURRENT_BINARY_DIR}/generated/campaign-templates.h")
add_custom_command(OUTPUT "${TEMPLATES}"
  COMMAND "${Python3_EXECUTABLE}" -I "${CMAKE_CURRENT_SOURCE_DIR}/campaign/start-data.py"
    "${WILD_ASSET_ROOT}/public/content/selector.json" "${TEMPLATES}" --balance "${WILD_BALANCE_JSON}"
  DEPENDS campaign/start-data.py "${WILD_BALANCE_JSON}" "${WILD_ASSET_ROOT}/public/content/selector.json" VERBATIM)
include(campaign/tables.cmake)

file(READ "${WILD_BALANCE_JSON}" rules)
string(JSON count LENGTH "${rules}" crops)
math(EXPR last "${count} - 1")
set(crops "")
foreach(i RANGE 0 ${last})
  string(JSON name GET "${rules}" crops ${i} id)
  string(JSON duration GET "${rules}" crops ${i} growth_seconds)
  if(NOT name MATCHES "^[a-z]+$" OR NOT duration GREATER 0)
    message(FATAL_ERROR "Invalid crop in ${WILD_BALANCE_JSON}")
  endif()
  string(APPEND crops "    {\"${name}\", ${duration}},\n")
endforeach()
file(GENERATE OUTPUT "${CMAKE_CURRENT_BINARY_DIR}/generated/crop-rules.inc" CONTENT "${crops}")
set(sites "${CMAKE_CURRENT_BINARY_DIR}/generated/world-sites.h")
set(previews "${CMAKE_CURRENT_SOURCE_DIR}/../../content/manifests/site-previews.json")
set(villages "${WILD_ASSET_ROOT}/public/content/villages.json")
add_custom_command(OUTPUT "${sites}"
  COMMAND "${Python3_EXECUTABLE}" -I "${CMAKE_CURRENT_SOURCE_DIR}/campaign/start-data.py"
    "${WILD_ASSET_ROOT}/public/content/selector.json" "${sites}" --balance "${WILD_BALANCE_JSON}"
    --previews "${previews}" "${villages}"
  DEPENDS campaign/start-data.py "${WILD_BALANCE_JSON}" "${WILD_ASSET_ROOT}/public/content/selector.json"
    "${previews}" "${villages}" VERBATIM)
set(center "${CMAKE_CURRENT_BINARY_DIR}/generated/world-center-geometry.h")
set(footprints "${CMAKE_CURRENT_SOURCE_DIR}/../../content/manifests/center-footprints.json")
add_custom_command(OUTPUT "${center}"
  COMMAND "${Python3_EXECUTABLE}" -I "${CMAKE_CURRENT_SOURCE_DIR}/campaign/start-data.py"
    "${WILD_ASSET_ROOT}/public/content/selector.json" "${center}" --footprints "${footprints}" --villages "${villages}"
  DEPENDS campaign/start-data.py "${footprints}" "${villages}" "${WILD_ASSET_ROOT}/public/content/selector.json" VERBATIM)

add_custom_target(wild-engine-data DEPENDS "${TEMPLATES}" "${WILD_HIRING_DATA}" "${sites}" "${center}"
    "${WILD_BALANCE_JSON}" "${CMAKE_CURRENT_BINARY_DIR}/generated/crop-rules.inc")
