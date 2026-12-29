# Reuse the production terrain generator. The C ABI owns global buffers, so
# generateWorld serializes access and copies each chunk before releasing it.
if(NOT DEFINED engine)
  set(engine "${CMAKE_CURRENT_SOURCE_DIR}/../../src/world/wild-engine")
endif()
add_library(wild-spatial STATIC
    "${engine}/spatial-savanna.cpp" "${engine}/lazy-sectors.cpp"
    "${engine}/spatial-route-planner.cpp" "${engine}/spatial-action-planner.cpp"
    "${engine}/spatial-intent-state.cpp" "${engine}/spatial-dynamic-bodies.cpp")
target_sources(wild-spatial PRIVATE world-terrain-state.cpp)
if(WILD_ENGINE_DATA)
  set(terrain_data "${WILD_ENGINE_DATA}")
else()
  set(terrain_data "${CMAKE_CURRENT_BINARY_DIR}/generated")
  target_sources(wild-spatial PRIVATE "${center}")
endif()
set_source_files_properties(world-terrain-state.cpp PROPERTIES INCLUDE_DIRECTORIES "${WILD_JSON_DIR};${terrain_data}")
target_compile_definitions(wild-spatial PRIVATE NOMINMAX)
target_compile_features(wild-spatial PRIVATE cxx_std_17)
if(MINGW)
  target_compile_options(wild-spatial PRIVATE $<$<CONFIG:Release>:-O1>)
endif()
