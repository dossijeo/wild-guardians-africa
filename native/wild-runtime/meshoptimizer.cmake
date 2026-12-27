include(FetchContent)
if(POLICY CMP0135)
  cmake_policy(SET CMP0135 NEW)
endif()
set(MESHOPT_INSTALL OFF)
FetchContent_Declare(meshoptimizer
  URL https://codeload.github.com/zeux/meshoptimizer/tar.gz/refs/tags/v1.3
  URL_HASH SHA256=ca4f47d451201593904b9e3067fa54b65db94bc34ab5173864950862b748a145)
FetchContent_MakeAvailable(meshoptimizer)
