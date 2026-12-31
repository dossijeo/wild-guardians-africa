cmake_minimum_required(VERSION 3.21)
if(CMAKE_CURRENT_SOURCE_DIR STREQUAL CMAKE_SOURCE_DIR)
  project(WildShaders LANGUAGES NONE)
endif()

if(WILD_VULKAN_RUNTIME)
  set(WILD_SHADER_FORMATS SPIRV)
  find_program(WILD_SHADERCROSS NAMES shadercross REQUIRED NO_CMAKE_FIND_ROOT_PATH)
elseif(CMAKE_CURRENT_SOURCE_DIR STREQUAL CMAKE_SOURCE_DIR OR WILD_OFFLINE_SHADERS)
  set(WILD_SHADER_FORMATS "DXBC;DXIL;SPIRV;MSL;WGSL" CACHE STRING "Offline Wild Renderer targets")
  find_program(WILD_SHADERCROSS NAMES shadercross REQUIRED)
  if("WGSL" IN_LIST WILD_SHADER_FORMATS)
    find_program(WILD_TINT NAMES tint REQUIRED)
  endif()
  set(supported DXBC DXIL SPIRV MSL WGSL)
  foreach(format IN LISTS WILD_SHADER_FORMATS)
    if(NOT format IN_LIST supported)
      message(FATAL_ERROR "Unsupported Wild shader format '${format}'")
    endif()
  endforeach()
  if(NOT WILD_SHADER_FORMATS)
    message(FATAL_ERROR "Select at least one Wild shader format")
  endif()
  list(REMOVE_DUPLICATES WILD_SHADER_FORMATS)
else()
  set(WILD_SHADER_FORMATS "")
endif()
if(NOT WILD_VULKAN_RUNTIME AND NOT CMAKE_CURRENT_SOURCE_DIR STREQUAL CMAKE_SOURCE_DIR)
  add_executable(wild-fxc compile-dxbc.cpp)
  target_compile_features(wild-fxc PRIVATE cxx_std_17)
  target_link_libraries(wild-fxc PRIVATE d3dcompiler)
  if(MINGW)
    target_link_options(wild-fxc PRIVATE -static)
  endif()
endif()
set(art "${CMAKE_CURRENT_BINARY_DIR}/generated")
file(MAKE_DIRECTORY "${art}")

function(wild_module module source)
  set(input "${CMAKE_CURRENT_SOURCE_DIR}/${source}")
  set(products)
  cmake_parse_arguments(ENT "" "" "VS;PS;CS" ${ARGN})
  foreach(entry IN LISTS ENT_VS ENT_PS ENT_CS)
    if(entry IN_LIST ENT_VS)
      set(stage vertex)
    elseif(entry IN_LIST ENT_CS)
      set(stage compute)
    else()
      set(stage fragment)
    endif()
    set(stem "${art}/${module}-${entry}")
    if(TARGET wild-fxc)
      if(stage STREQUAL vertex)
        set(profile vs_5_1)
      elseif(stage STREQUAL compute)
        set(profile cs_5_1)
      else()
        set(profile ps_5_1)
      endif()
      set(blob "${stem}.runtime.dxbc")
      add_custom_command(OUTPUT "${blob}"
        COMMAND wild-fxc "${input}" "${entry}" "${profile}" "${blob}"
        DEPENDS wild-fxc "${input}" VERBATIM)
      set_property(DIRECTORY APPEND PROPERTY WILD_DXBC_FILES "${blob}")
    endif()
    foreach(format IN LISTS WILD_SHADER_FORMATS)
      if(format STREQUAL WGSL)
        # Tint needs only the statically used resources. Keeping unused SDL
        # registers here can alias sampler and texture bindings in WGSL.
        add_custom_command(OUTPUT "${stem}.wgsl"
          BYPRODUCTS "${stem}.web.spv"
          COMMAND "${WILD_SHADERCROSS}" "${input}" -s HLSL -d SPIRV -c -t "${stage}"
                  -e "${entry}" -o "${stem}.web.spv"
          COMMAND "${WILD_TINT}" -f wgsl -o "${stem}.wgsl" "${stem}.web.spv"
          COMMAND "${CMAKE_COMMAND}" "-DSOURCE=${stem}.wgsl" "-DSTAGE=${stage}"
                  -P "${CMAKE_CURRENT_SOURCE_DIR}/check-wgsl.cmake"
          DEPENDS "${input}" "${WILD_SHADERCROSS}" "${WILD_TINT}"
                  "${CMAKE_CURRENT_SOURCE_DIR}/check-wgsl.cmake" VERBATIM)
        list(APPEND products "${stem}.wgsl")
      else()
        string(TOLOWER "${format}" suffix)
        if(format STREQUAL SPIRV)
          set(suffix spv)
          set_property(DIRECTORY APPEND PROPERTY WILD_SPIRV_FILES "${stem}.spv")
        endif()
        add_custom_command(OUTPUT "${stem}.${suffix}"
          COMMAND "${WILD_SHADERCROSS}" "${input}" -s HLSL -d "${format}"
                  -t "${stage}" -e "${entry}" -o "${stem}.${suffix}"
          DEPENDS "${input}" "${WILD_SHADERCROSS}" VERBATIM)
        list(APPEND products "${stem}.${suffix}")
      endif()
    endforeach()
  endforeach()
  add_custom_target(wild-shaders-${module} DEPENDS ${products})
  add_dependencies(wild-shaders wild-shaders-${module})
endfunction()

add_custom_target(wild-shaders ALL)
wild_module(geometry geometry.hlsl CS selectCS)
wild_module(world world.hlsl
  VS screenVS terrainVS propVS virtualPropVS virtualSceneryVS actorVS speakingVS defenseVS shadowVS residentShadowVS
  PS skyPS terrainPS propPS cropPS actorPS defensePS waterPS sunPS resetSunPS shadowPS screenPS spatialPS)
wild_module(menu menu.hlsl
  VS meshVS groundVS glowVS screenVS PS meshPS groundPS glowPS platePS)
wild_module(ui ui.hlsl VS vs_main PS ps_main pencil_ps)
wild_module(vortex vortex.hlsl VS vortexVS PS vortexPS)
wild_module(loading loading.hlsl
  VS screenVS groundVS plantVS bridgeVS sparkleVS PS skyPS groundPS plantPS sparklePS screenPS)
wild_module(labs labs.hlsl
  VS meshVS groundVS screenVS particleVS PS meshPS groundPS screenPS particlePS)

if(NOT CMAKE_CURRENT_SOURCE_DIR STREQUAL CMAKE_SOURCE_DIR)
  if(WILD_VULKAN_RUNTIME)
    get_property(binaries DIRECTORY PROPERTY WILD_SPIRV_FILES)
    set(package spirv)
  else()
    get_property(binaries DIRECTORY PROPERTY WILD_DXBC_FILES)
    set(package dxbc)
  endif()
  list(JOIN binaries "\n" entries)
  file(GENERATE OUTPUT "${art}/${package}.txt" CONTENT "${entries}\n")
  add_custom_command(OUTPUT "${art}/wild-${package}.cpp"
    COMMAND "${CMAKE_COMMAND}" "-DLIST=${art}/${package}.txt" "-DOUTPUT=${art}/wild-${package}.cpp"
            -P "${CMAKE_CURRENT_SOURCE_DIR}/pack.cmake"
    DEPENDS ${binaries} "${art}/${package}.txt" "${CMAKE_CURRENT_SOURCE_DIR}/pack.cmake" VERBATIM)
  add_library(wild-${package} STATIC "${art}/wild-${package}.cpp")
  target_compile_features(wild-${package} PRIVATE cxx_std_17)
endif()
