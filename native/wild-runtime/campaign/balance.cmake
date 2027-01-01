# Resolve authoring data on the host. A cross build consumes the exact
# artifact next to the headers it imports, never a second set of defaults.
include_guard(DIRECTORY)
if(WILD_ENGINE_DATA)
  set(WILD_BALANCE_JSON "${WILD_ENGINE_DATA}/balance.json")
  if(NOT EXISTS "${WILD_BALANCE_JSON}")
    message(FATAL_ERROR "Build wild-engine-data before cross compilation: missing ${WILD_BALANCE_JSON}")
  endif()
else()
  set(WILD_BALANCE_JSON "${CMAKE_CURRENT_BINARY_DIR}/generated/balance.json")
  get_filename_component(balance_source "${CMAKE_CURRENT_LIST_DIR}/../../.." ABSOLUTE)
  set(balance_generator "${balance_source}/tools/generate_balance.py")
  set(balance_inputs "${balance_source}/content/balance/balance_confirmado.json"
                     "${balance_source}/content/balance/player_revisions.json")
  find_package(Python3 3.8 REQUIRED COMPONENTS Interpreter)
  set_property(DIRECTORY APPEND PROPERTY CMAKE_CONFIGURE_DEPENDS "${balance_generator}" ${balance_inputs})
  execute_process(COMMAND "${Python3_EXECUTABLE}" -I "${balance_generator}" --json "${WILD_BALANCE_JSON}"
                  COMMAND_ERROR_IS_FATAL ANY)
endif()
set_property(DIRECTORY APPEND PROPERTY CMAKE_CONFIGURE_DEPENDS "${WILD_BALANCE_JSON}")
