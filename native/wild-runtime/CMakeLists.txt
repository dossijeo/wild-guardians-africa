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
set(WILD_UI_PACKAGE "${CMAKE_CURRENT_BINARY_DIR}/generated/wild-ui.wgu")
set(WILD_UI_CONVERTER "${CMAKE_CURRENT_SOURCE_DIR}/convert-ui.cjs")
set(WILD_UI_LOCK "${CMAKE_CURRENT_SOURCE_DIR}/package-lock.json")
if(NOT EXISTS "${WILD_UI_CONVERTER}")
  message(FATAL_ERROR "Falta convert-ui.cjs del módulo de atlas")
endif()
execute_process(COMMAND "${NODE_EXECUTABLE}" "${WILD_UI_CONVERTER}" --inputs "${WILD_ASSET_ROOT}"
  RESULT_VARIABLE WILD_UI_INPUTS_STATUS OUTPUT_VARIABLE WILD_UI_INPUTS_JSON ERROR_VARIABLE WILD_UI_INPUTS_ERROR)
if(NOT WILD_UI_INPUTS_STATUS EQUAL 0)
  message(FATAL_ERROR "No se pudieron obtener dependencias del atlas: ${WILD_UI_INPUTS_ERROR}")
endif()
string(JSON WILD_UI_INPUTS_COUNT LENGTH "${WILD_UI_INPUTS_JSON}")
set(WILD_UI_INPUTS)
if(WILD_UI_INPUTS_COUNT GREATER 0)
  math(EXPR WILD_UI_INPUTS_LAST "${WILD_UI_INPUTS_COUNT}-1")
  foreach(I RANGE 0 ${WILD_UI_INPUTS_LAST})
    string(JSON WILD_UI_INPUT GET "${WILD_UI_INPUTS_JSON}" ${I})
    file(TO_CMAKE_PATH "${WILD_UI_INPUT}" WILD_UI_INPUT_CMAKE)
    list(APPEND WILD_UI_INPUTS "${WILD_UI_INPUT_CMAKE}")
  endforeach()
endif()
set_property(DIRECTORY APPEND PROPERTY CMAKE_CONFIGURE_DEPENDS "${WILD_UI_CONVERTER}" "${WILD_UI_LOCK}" ${WILD_UI_INPUTS})
add_custom_command(OUTPUT "${WILD_UI_PACKAGE}"
  COMMAND ${CMAKE_COMMAND} -E make_directory "${CMAKE_CURRENT_BINARY_DIR}/generated"
  COMMAND "${NODE_EXECUTABLE}" "${WILD_UI_CONVERTER}" "${WILD_ASSET_ROOT}" "${WILD_UI_PACKAGE}"
  DEPENDS "${WILD_UI_CONVERTER}" "${WILD_UI_LOCK}" ${WILD_UI_INPUTS} VERBATIM)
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
  COMMAND ${CMAKE_COMMAND} -E copy_if_different "${WILD_UI_PACKAGE}" "${WILD_RUNTIME_DIR}/wild-ui.wgu"
  DEPENDS "${WILD_PACKAGE}" "${WILD_UI_PACKAGE}" VERBATIM)
add_executable(wild-native main.cpp assets.h menu-shaders.h menu-renderer.h wild-ui.h wild-menu.h ui-renderer.h ui-renderer.cpp)
set_target_properties(wild-native PROPERTIES RUNTIME_OUTPUT_DIRECTORY "${WILD_RUNTIME_DIR}")
add_dependencies(wild-native wild-assets)
target_compile_features(wild-native PRIVATE cxx_std_17)
if(MSVC)
  target_compile_options(wild-native PRIVATE /utf-8)
endif()
target_link_libraries(wild-native PRIVATE SDL3::SDL3-shared d3dcompiler)
if(MINGW)
  target_link_options(wild-native PRIVATE -static-libgcc -static-libstdc++)
endif()
add_custom_target(wild-sdl
  COMMAND ${CMAKE_COMMAND} -E make_directory "${WILD_RUNTIME_DIR}"
  COMMAND ${CMAKE_COMMAND} -E copy_if_different
    $<TARGET_FILE:SDL3::SDL3-shared> "${WILD_RUNTIME_DIR}"
  VERBATIM)
add_dependencies(wild-native wild-sdl)
if(BUILD_TESTING)
  add_executable(wild-journey-test journey-test.cpp)
  target_compile_features(wild-journey-test PRIVATE cxx_std_17)
  if(MINGW)
    target_link_options(wild-journey-test PRIVATE -static-libgcc -static-libstdc++)
  endif()
  add_test(NAME wild-journey-test COMMAND wild-journey-test)
  add_executable(wild-menu-test wild-menu-test.cpp)
  set_target_properties(wild-menu-test PROPERTIES RUNTIME_OUTPUT_DIRECTORY "${WILD_RUNTIME_DIR}")
  target_compile_features(wild-menu-test PRIVATE cxx_std_17)
  target_link_libraries(wild-menu-test PRIVATE SDL3::SDL3-shared)
  if(MSVC)
    target_compile_options(wild-menu-test PRIVATE /utf-8)
  endif()
  if(MINGW)
    target_link_options(wild-menu-test PRIVATE -static-libgcc -static-libstdc++)
  endif()
  add_dependencies(wild-menu-test wild-sdl)
  add_test(NAME wild-menu-test COMMAND wild-menu-test)
  set_tests_properties(wild-menu-test PROPERTIES TIMEOUT 30)
  add_test(NAME wild-native-smoke COMMAND wild-native --smoke)
  set_tests_properties(wild-native-smoke PROPERTIES TIMEOUT 30 RESOURCE_LOCK wild-native-gpu)
  add_test(NAME wild-native-smoke-input COMMAND wild-native --smoke-input)
  set_tests_properties(wild-native-smoke-input PROPERTIES TIMEOUT 30 RESOURCE_LOCK wild-native-gpu)
endif()
