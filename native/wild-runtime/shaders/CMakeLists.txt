cmake_minimum_required(VERSION 3.21)
if(CMAKE_CURRENT_SOURCE_DIR STREQUAL CMAKE_SOURCE_DIR)
  project(WildShaders LANGUAGES NONE)
endif()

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
set(art "${CMAKE_CURRENT_BINARY_DIR}/generated")

# Keep the raw literals used by the SDL renderer as the only editable sources.
function(wild_module module source)
  set(path "${CMAKE_CURRENT_SOURCE_DIR}/../${source}")
  set_property(DIRECTORY APPEND PROPERTY CMAKE_CONFIGURE_DEPENDS "${path}")
  file(READ "${path}" text)
  string(FIND "${text}" "R\"HLSL(" begin)
  string(FIND "${text}" ")HLSL\"" end)
  string(FIND "${text}" "R\"HLSL(" last REVERSE)
  if(begin LESS 0 OR end LESS_EQUAL begin OR NOT last EQUAL begin)
    message(FATAL_ERROR "Expected one HLSL literal in ${source}")
  endif()
  math(EXPR begin "${begin} + 7")
  math(EXPR length "${end} - ${begin}")
  string(SUBSTRING "${text}" ${begin} ${length} hlsl)
  set(input "${art}/${module}.hlsl")
  file(GENERATE OUTPUT "${input}" CONTENT "${hlsl}" NEWLINE_STYLE UNIX)
  set(products)
  cmake_parse_arguments(ENT "" "" "VS;PS" ${ARGN})
  foreach(entry IN LISTS ENT_VS ENT_PS)
    if(entry IN_LIST ENT_VS)
      set(stage vertex)
    else()
      set(stage fragment)
    endif()
    set(stem "${art}/${module}-${entry}")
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
wild_module(world world-shaders.h
  VS screenVS terrainVS propVS actorVS speakingVS defenseVS shadowVS
  PS skyPS terrainPS propPS actorPS defensePS waterPS sunPS shadowPS screenPS)
wild_module(menu menu-shaders.h
  VS meshVS groundVS glowVS screenVS PS meshPS groundPS glowPS platePS)
wild_module(ui ui-renderer.cpp VS vs_main PS ps_main pencil_ps)
wild_module(vortex vortex-shaders.h VS vortexVS PS vortexPS)
wild_module(loading loading-shaders.h
  VS screenVS groundVS plantVS bridgeVS sparkleVS PS skyPS groundPS plantPS sparklePS screenPS)
wild_module(labs labs.cpp
  VS meshVS groundVS screenVS particleVS PS meshPS groundPS screenPS particlePS)
