set(WILD_CAMPAIGN_WASM_DIR "" CACHE PATH "Directory containing campaign physics WASM")
if(WILD_CAMPAIGN_WASM_DIR)
  # This is a private build target. Rebuild the graph on request to pick
  # up changes to modules outside this source tree, without touching engine/.
  add_custom_target(wild-campaign-stage
    COMMAND "${NODE_EXECUTABLE}" "${CMAKE_CURRENT_LIST_DIR}/stage-build.cjs"
            "${WILD_ASSET_ROOT}" "${WILD_CAMPAIGN_WASM_DIR}" "${CMAKE_BINARY_DIR}" "${CMAKE_COMMAND}"
    VERBATIM)
endif()
