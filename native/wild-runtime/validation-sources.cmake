# Build input snapshot for WILD_LIVE_VALIDATION_SOURCE_ROOT, including sparse checkouts.
# Run from the native repository with a new, absolute output path.
cmake_minimum_required(VERSION 3.21)
if(NOT IS_ABSOLUTE "${OUTPUT}" OR EXISTS "${OUTPUT}" OR IS_SYMLINK "${OUTPUT}")
  message(FATAL_ERROR "OUTPUT must be a new absolute directory")
endif()
find_package(Git REQUIRED)
get_filename_component(repo "${CMAKE_CURRENT_LIST_DIR}/../.." ABSOLUTE)
execute_process(COMMAND "${GIT_EXECUTABLE}" -C "${repo}" rev-parse --verify "HEAD^{commit}"
  OUTPUT_VARIABLE revision OUTPUT_STRIP_TRAILING_WHITESPACE COMMAND_ERROR_IS_FATAL ANY)
file(MAKE_DIRECTORY "${OUTPUT}")
set(archive "${OUTPUT}/source.tar")
# Keep the rule graph and its data at one immutable revision. Tools and runtime
# entry points remain build inputs, as for any --source-root invocation.
execute_process(COMMAND "${GIT_EXECUTABLE}" -C "${repo}" archive --format=tar -o "${archive}" "${revision}" --
  src package.json package-lock.json "public/*.json" "public/i18n/*.js" "content/*.json"
  public/content/guardian/recovery/recovery.bin public/content/guardian/ragdoll-fallback/falls.bin
  public/content/character-preview/warthog/preview.glb public/content/character-preview/lion/preview.glb
  public/content/character-preview/buffalo/preview.glb public/content/character-preview/rhino/preview.glb
  public/content/character-preview/hyena/preview.glb
  COMMAND_ERROR_IS_FATAL ANY)
file(ARCHIVE_EXTRACT INPUT "${archive}" DESTINATION "${OUTPUT}")
file(REMOVE "${archive}")
file(WRITE "${OUTPUT}/revision.txt" "${revision}\n")
message(STATUS "Validation sources from ${revision} in ${OUTPUT}")
