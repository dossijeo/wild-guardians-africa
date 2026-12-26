# Inspect the actual generated dependency closure, including order-only edges.
# Build tools may use Node. Only the legacy host and its staging are forbidden.
foreach(root IN ITEMS all wild-campaign-app wild-legacy-control)
  execute_process(COMMAND "${NINJA}" -C "${BUILD_DIR}" -t graph "${root}"
                  RESULT_VARIABLE result OUTPUT_VARIABLE graph ERROR_VARIABLE error)
  if(NOT result STREQUAL "0")
    message(FATAL_ERROR "Cannot inspect ${root} (${result}) ${error}")
  endif()
  if(root STREQUAL "wild-legacy-control")
    # Positive control so a change of graph format cannot silently pass.
    string(FIND "${graph}" "label=\"wild-live\"" live)
    if(live EQUAL -1)
      message(FATAL_ERROR "Missing wild-live in explicit comparison target")
    endif()
  else()
    string(FIND "${graph}" "wild-campaign-app.exe\"" app)
    if(app EQUAL -1)
      message(FATAL_ERROR "Missing embedded campaign executable in ${root}")
    endif()
    foreach(forbidden IN ITEMS "label=\"wild-live\"" "label=\"wild-live-receipt-check\""
                               "wild-native.exe\"" "node.exe\"" "stage-clock-validation.cjs\"")
      string(FIND "${graph}" "${forbidden}" seen)
      if(NOT seen EQUAL -1)
        message(FATAL_ERROR "${root} depends on legacy host input ${forbidden}")
      endif()
    endforeach()
  endif()
endforeach()
