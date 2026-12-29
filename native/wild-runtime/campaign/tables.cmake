# Resolve collision geometry and compile the rule tables on the build host.
# Cross targets consume the same headers via WILD_ENGINE_DATA.
set(campaign_root "${CMAKE_CURRENT_LIST_DIR}/../../..")
set(campaign_content "${campaign_root}/content")
set(gate_tool "${campaign_root}/tools/prepare_gate_passages.py")
set(gate_data "${CMAKE_CURRENT_BINARY_DIR}/generated/gate-frames.json")
set(WILD_HIRING_DATA "${CMAKE_CURRENT_BINARY_DIR}/generated/hiring-data.inc")

add_custom_command(OUTPUT "${gate_data}"
  COMMAND "${Python3_EXECUTABLE}" -I "${gate_tool}" --native "${gate_data}"
    --asset-root "${WILD_ASSET_ROOT}" --depfile "${gate_data}.d"
  DEPENDS "${gate_tool}" "${campaign_content}/manifests/gate-leaf-calibration.json"
    "${campaign_content}/manifests/gate-frames-native.json"
    "${WILD_ASSET_ROOT}/public/content/walls.json" "${WILD_ASSET_ROOT}/public/content/worker-actions.json"
  DEPFILE "${gate_data}.d" VERBATIM)

set(table_inputs "")
foreach(input IN ITEMS balance/campaign balance/raid_pressure_candidate balance/raid_pressure_v1
        manifests/animal-actions manifests/farm-actions manifests/worker-actions manifests/worker-recovery
        manifests/worker-locomotion manifests/guide-messages manifests/footsteps)
  list(APPEND table_inputs "${campaign_content}/${input}.json")
endforeach()
set(catalog "${WILD_ASSET_ROOT}/public/i18n/translations.tsv")
add_custom_command(OUTPUT "${WILD_HIRING_DATA}"
  COMMAND "${Python3_EXECUTABLE}" -I "${CMAKE_CURRENT_LIST_DIR}/tables.py"
    "${WILD_BALANCE_JSON}" "${gate_data}" "${campaign_content}" "${catalog}" "${WILD_HIRING_DATA}"
  DEPENDS campaign/tables.py campaign/tables.h.in "${WILD_BALANCE_JSON}" "${gate_data}"
    "${catalog}" ${table_inputs} VERBATIM)
