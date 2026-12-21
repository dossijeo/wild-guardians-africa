cmake_minimum_required(VERSION 3.21)
project(WildNative LANGUAGES CXX)

if(NOT WIN32)
  message(FATAL_ERROR "Wild Native requires Windows and Direct3D 12")
endif()

find_package(SDL3 3.4 CONFIG REQUIRED COMPONENTS SDL3-shared)
include(CTest)

set(WILD_ASSET_ROOT "" CACHE PATH "Wild Guardians repository containing public and node_modules/sharp")
if(NOT EXISTS "${WILD_ASSET_ROOT}/public/content/menu.json")
  message(FATAL_ERROR "Set WILD_ASSET_ROOT to the Wild Guardians repository")
endif()
find_program(NODE_EXECUTABLE NAMES node REQUIRED)
file(READ "${WILD_ASSET_ROOT}/public/content/menu.json" WILD_MENU_MANIFEST)
set_property(DIRECTORY APPEND PROPERTY CMAKE_CONFIGURE_DEPENDS "${WILD_ASSET_ROOT}/public/content/menu.json")
string(JSON WILD_TOTEM GET "${WILD_MENU_MANIFEST}" totem)
if(NOT WILD_TOTEM MATCHES "^/assets/[a-zA-Z0-9._-]+[.]glb$")
  message(FATAL_ERROR "Invalid totem path in menu manifest")
endif()
set(WILD_PACKAGE "${CMAKE_CURRENT_BINARY_DIR}/generated/wild-menu.wgn")
add_custom_command(OUTPUT "${WILD_PACKAGE}"
  COMMAND "${NODE_EXECUTABLE}" "${CMAKE_CURRENT_SOURCE_DIR}/convert-assets.cjs" "${WILD_ASSET_ROOT}" "${WILD_PACKAGE}"
  DEPENDS "${CMAKE_CURRENT_SOURCE_DIR}/convert-assets.cjs"
    "${WILD_ASSET_ROOT}/public/content/menu.json" "${WILD_ASSET_ROOT}/public${WILD_TOTEM}"
    "${WILD_ASSET_ROOT}/public/menu/art/sanctuary-ground-v1.webp"
    "${WILD_ASSET_ROOT}/public/menu/art/sanctuary-valley-v1.png"
    "${WILD_ASSET_ROOT}/public/menu/art/sanctuary-foreground-v1.png"
  VERBATIM)
set(WILD_RUNTIME_DIR "${CMAKE_CURRENT_BINARY_DIR}/bin/$<CONFIG>")
add_custom_target(wild-assets
  COMMAND ${CMAKE_COMMAND} -E make_directory "${WILD_RUNTIME_DIR}"
  COMMAND ${CMAKE_COMMAND} -E copy_if_different "${WILD_PACKAGE}" "${WILD_RUNTIME_DIR}/wild-menu.wgn"
  DEPENDS "${WILD_PACKAGE}" VERBATIM)
add_executable(wild-native main.cpp assets.h menu-shaders.h menu-renderer.h)
set_target_properties(wild-native PROPERTIES RUNTIME_OUTPUT_DIRECTORY "${WILD_RUNTIME_DIR}")
add_dependencies(wild-native wild-assets)
target_compile_features(wild-native PRIVATE cxx_std_17)
target_link_libraries(wild-native PRIVATE SDL3::SDL3-shared d3dcompiler)
if(MINGW)
  target_link_options(wild-native PRIVATE -static-libgcc -static-libstdc++)
endif()
add_custom_command(TARGET wild-native POST_BUILD
  COMMAND ${CMAKE_COMMAND} -E copy_if_different
    $<TARGET_FILE:SDL3::SDL3-shared> $<TARGET_FILE_DIR:wild-native>
  VERBATIM)
if(BUILD_TESTING)
  add_test(NAME wild-native-smoke COMMAND wild-native --smoke)
  set_tests_properties(wild-native-smoke PROPERTIES TIMEOUT 30)
endif()
