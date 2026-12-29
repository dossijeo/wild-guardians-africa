# Shared host-side motion inputs. No exporter runs on the target.
file(GLOB WILD_ACTOR_SOURCES CONFIGURE_DEPENDS "${CMAKE_CURRENT_SOURCE_DIR}/actors/*.mjs")
set(WILD_MOTION_INPUTS "${WILD_ASSET_ROOT}/package-lock.json")
foreach(species warthog hyena buffalo lion rhino)
  list(APPEND WILD_MOTION_INPUTS
    "${WILD_ASSET_ROOT}/public/content/character-preview/${species}/preview.glb")
endforeach()
set(WILD_ACTIONS_HEADER "${WILD_MOTION_HEADERS}/actions-data.h")
add_custom_command(OUTPUT "${WILD_ACTIONS_HEADER}"
  COMMAND "${NODE_EXECUTABLE}" "${CMAKE_CURRENT_SOURCE_DIR}/animation/export-actions.mjs"
    "${WILD_ASSET_ROOT}" "${WILD_ACTIONS_HEADER}"
  DEPENDS animation/export-actions.mjs "${WILD_ASSET_ROOT}/public/content/animal-actions.json"
  VERBATIM)
set(WILD_IMPACT_HEADER "${WILD_MOTION_HEADERS}/impact-data.h")
add_custom_command(OUTPUT "${WILD_IMPACT_HEADER}"
  COMMAND "${NODE_EXECUTABLE}" "${CMAKE_CURRENT_SOURCE_DIR}/animation/export-impact.mjs"
    "${WILD_BALANCE_JSON}" "${WILD_IMPACT_HEADER}"
  DEPENDS animation/export-impact.mjs "${WILD_BALANCE_JSON}"
  VERBATIM)
set(WILD_RAGDOLL_HEADER "${WILD_MOTION_HEADERS}/ragdoll-data.h")
add_custom_command(OUTPUT "${WILD_RAGDOLL_HEADER}"
  COMMAND "${NODE_EXECUTABLE}" "${CMAKE_CURRENT_SOURCE_DIR}/animation/export-ragdoll.mjs"
    "${WILD_ASSET_ROOT}" "${WILD_RAGDOLL_HEADER}"
  DEPENDS animation/export-ragdoll.mjs "${WILD_ASSET_ROOT}/src/simulation/beast-ragdoll.js"
  VERBATIM)
set(WILD_WALK_HEADER "${WILD_MOTION_HEADERS}/walk-data.h")
add_custom_command(OUTPUT "${WILD_WALK_HEADER}"
  COMMAND "${NODE_EXECUTABLE}" "${CMAKE_CURRENT_SOURCE_DIR}/animation/export-walk.mjs"
    "${WILD_ASSET_ROOT}" "${WILD_WALK_HEADER}"
  DEPENDS animation/export-walk.mjs ${WILD_ACTOR_SOURCES} ${WILD_MOTION_INPUTS}
  VERBATIM)
