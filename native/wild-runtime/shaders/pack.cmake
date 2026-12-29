cmake_minimum_required(VERSION 3.21)
file(STRINGS "${LIST}" shaders)
set(cpp "#include <cstring>\n#include <cstddef>\nnamespace wild::shaders {\n")
set(table "")
foreach(path IN LISTS shaders)
  get_filename_component(key "${path}" NAME_WE)
  if(NOT key MATCHES "^([a-z]+)-([A-Za-z0-9_]+)$")
    message(FATAL_ERROR "Unexpected shader filename ${key}")
  endif()
  set(module "${CMAKE_MATCH_1}")
  set(entry "${CMAKE_MATCH_2}")
  set(symbol "${module}_${entry}")
  file(READ "${path}" hex HEX)
  if(path MATCHES "[.]spv$")
    file(SIZE "${path}" length)
    math(EXPR remainder "${length} % 4")
    if(NOT hex MATCHES "^03022307" OR remainder OR length LESS 20)
      message(FATAL_ERROR "Invalid SPIR-V module in ${path}")
    endif()
  elseif(NOT hex MATCHES "^44584243")
    message(FATAL_ERROR "Missing DXBC signature in ${path}")
  endif()
  string(REGEX REPLACE "(..)" "0x\\1," bytes "${hex}")
  string(APPEND cpp "alignas(16) static constexpr unsigned char ${symbol}[] = {${bytes}};\n")
  string(APPEND table "{\"${module}\",\"${entry}\",${symbol},sizeof(${symbol})},\n")
endforeach()
string(APPEND cpp "
struct Binary { const char *module, *entry; const unsigned char *bytes; std::size_t count; };
static constexpr Binary shaders[] = {
${table}};
const unsigned char *find(const char *module, const char *entry, std::size_t &size) noexcept {
    for (const auto &s : shaders) {
        if (!std::strcmp(module,s.module) && !std::strcmp(entry,s.entry)) {
            size = s.count;
            return s.bytes;
        }
    }
    size = 0;
    return nullptr;
}
}
")
file(WRITE "${OUTPUT}" "${cpp}")
